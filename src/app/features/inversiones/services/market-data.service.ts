import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, forkJoin, of } from 'rxjs';
import { map, catchError } from 'rxjs/operators';

export interface CotizacionActivo {
    ticker: string;
    nombre: string;
    precioActual: number;
    moneda: string;
    /** Variación porcentual respecto al cierre anterior (≈ 24h en días hábiles) */
    variacion24h: number;
    variacion24hAbsoluta: number;
    ultimaActualizacion: Date;
}

// ── Yahoo Finance v8 chart endpoint ────────────────────────────────────────
// Se usa un proxy para evitar errores CORS:
//   - Desarrollo: proxy.conf.json (/v8/finance/chart → query2.finance.yahoo.com)
//   - Producción con nginx:
//       location /v8/finance/chart/ {
//           proxy_pass https://query2.finance.yahoo.com/v8/finance/chart/;
//           proxy_set_header Host query2.finance.yahoo.com;
//       }
//
// Tickers soportados:
//   Acciones / ETFs:   AAPL · MSFT · NVDA · SPY · QQQ · IWDA.AS
//   Criptomonedas:     BTC-USD · ETH-USD · SOL-USD · BNB-USD
//   Bonos (ETF proxy): TLT · IEF · AGG
// ───────────────────────────────────────────────────────────────────────────

interface YahooChartMeta {
    currency: string;
    symbol: string;
    shortName?: string;
    longName?: string;
    regularMarketPrice: number;
    previousClose?: number;
    chartPreviousClose?: number;
    regularMarketChangePercent?: number;
}

interface YahooChartResponse {
    chart: {
        result: Array<{ meta: YahooChartMeta }> | null;
        error: unknown;
    };
}

/**
 * Yahoo da los valores de Londres en peniques (GBp / GBX). Devuelve el factor para pasar a la moneda
 * "entera" y su código ISO, para que los tipos de cambio funcionen con GBP.
 */
export function normalizarMoneda(moneda: string | undefined | null): { factor: number; moneda: string } {
    if (moneda === 'GBp' || moneda === 'GBX') return { factor: 0.01, moneda: 'GBP' };
    return { factor: 1, moneda: (moneda ?? '').toUpperCase() };
}

/**
 * El importador de Trade Republic traduce cada ISIN al primer ticker que encuentra Yahoo, y a veces es
 * una cotización mala: otra bolsa, en otra divisa, o un mercado OTC sin volumen con precios de hace días.
 * Aquí se mantiene el ticker que trae el bróker (así cada importación mensual encaja sin tocar nada)
 * y el precio se toma del mismo producto en Xetra, en euros, que es lo más parecido a lo que muestra TR.
 */
const FUENTE_PRECIO: Record<string, string> = {
    // iShares Physical Gold ETC (IE00B4ND3602): PHYMF es OTC de EE. UU., en USD y ~13 % por encima del real.
    PHYMF: 'PPFB.DE',
    // Vanguard FTSE All-World High Dividend Yield Acc (IE00BK5BR626): Londres en USD → Xetra en EUR.
    'VHYA.L': 'VGWE.DE',
    // iShares Core S&P 500 Acc (IE00B5BMR087): Milán → Xetra, mismo precio en EUR y más volumen.
    'CSSPX.MI': 'SXR8.DE'
};

/** Ticker de Yahoo del que se toma el precio de una posición (el suyo, salvo que tenga una fuente mejor). */
export function fuentePrecio(ticker: string): string {
    const t = ticker.toUpperCase();
    return FUENTE_PRECIO[t] ?? t;
}

/** Ticker de Yahoo del tipo de cambio de `desde` a `hasta`, p. ej. USDEUR=X. */
export function tickerTipoCambio(desde: string, hasta: string): string {
    return `${desde}${hasta}=X`;
}

/**
 * Servicio de datos de mercado en tiempo real.
 * Fuente: Yahoo Finance API pública (sin API key).
 *
 * Para activos de tipo "mercado_privado" no se llama a la API
 * — el precio debe actualizarse manualmente.
 */
@Injectable({
    providedIn: 'root'
})
export class MarketDataService {
    private readonly http = inject(HttpClient);

    // Ruta del proxy configurado en proxy.conf.json (desarrollo) o nginx (producción)
    private readonly yahooChartUrl = '/v8/finance/chart';

    /**
     * Obtiene la cotización actual de varios tickers en paralelo.
     * Los tickers no reconocidos o con errores devuelven `null` en su posición.
     */
    getCotizaciones(tickers: string[]): Observable<CotizacionActivo[]> {
        tickers = [...new Set(tickers.map((t) => t.toUpperCase()))];
        if (!tickers.length) return of([]);

        const calls: Observable<CotizacionActivo | null>[] = tickers.map((ticker) =>
            this.getCotizacion(ticker)
        );

        return forkJoin(calls).pipe(
            map((results) => results.filter((r): r is CotizacionActivo => r !== null))
        );
    }

    /** Obtiene la cotización de un único ticker */
    getCotizacion(ticker: string): Observable<CotizacionActivo | null> {
        const url = `${this.yahooChartUrl}/${encodeURIComponent(fuentePrecio(ticker))}?interval=1d&range=1d`;

        return this.http.get<YahooChartResponse>(url).pipe(
            map((response) => {
                const result = response?.chart?.result?.[0];
                if (!result) return null;

                const meta = result.meta;
                const prev = meta.chartPreviousClose ?? meta.previousClose ?? meta.regularMarketPrice;
                const varPct = meta.regularMarketChangePercent
                    ?? ((meta.regularMarketPrice - prev) / prev) * 100;
                const { factor, moneda } = normalizarMoneda(meta.currency);
                const varAbs = (meta.regularMarketPrice - prev) * factor;

                return {
                    // El ticker pedido, no meta.symbol: Yahoo responde a USDEUR=X como "EUR=X" y no casaría.
                    ticker: ticker.toUpperCase(),
                    nombre: meta.shortName ?? meta.longName ?? meta.symbol,
                    precioActual: meta.regularMarketPrice * factor,
                    moneda,
                    variacion24h: varPct,
                    variacion24hAbsoluta: varAbs,
                    ultimaActualizacion: new Date()
                } satisfies CotizacionActivo;
            }),
            catchError(() => of(null))
        );
    }
}
