import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';
import { rxMethod } from '@ngrx/signals/rxjs-interop';
import { pipe, switchMap, tap, firstValueFrom, Subscription, of, map } from 'rxjs';
import { tapResponse } from '@ngrx/operators';
import { InversionService } from '@/core/services/api/inversion.service';
import { MarketDataService, CotizacionActivo, fuentePrecio, normalizarMoneda, tickerTipoCambio } from '../services/market-data.service';
import { RealtimeMarketDataService } from '../services/realtime-market-data.service';
import { PortfolioPerformanceService, RendimientoPeriodo, PortfolioChartData, PeriodoKey } from '../services/portfolio-performance.service';
import { Inversion, InversionCreate, InversionConPrecio, ResumenPortfolio, BrokerFormat, ImportarExtractoResult } from '@/core/models/inversion.model';
import { HttpErrorLike } from '@/core/models/error-response.model';

interface InversionesState {
    inversiones: Inversion[];
    cotizaciones: Record<string, CotizacionActivo>;
    /** Tipos de cambio por ticker de Yahoo (USDEUR=X → 0,86…). */
    tiposCambio: Record<string, number>;
    rendimientos: RendimientoPeriodo[];
    chartData: PortfolioChartData | null;
    selectedPeriodo: PeriodoKey;
    loading: boolean;
    pricesLoading: boolean;
    rendimientosLoading: boolean;
    chartLoading: boolean;
    importing: boolean;
    wsConnected: boolean;
    error: string | null;
    lastUpdated: number | null;
    lastPricesUpdated: number | null;
    /** Última carga de precios por REST (al entrar o con "Actualizar precios"); el WebSocket no lo cambia. */
    preciosCargadosEn: number | null;
}

/**
 * Tickers con cotización de mercado, sin repetir. Cada compra es una fila (p. ej. una aportación mensual
 * al mismo ETF), así que sin deduplicar se pedía el mismo precio a Yahoo una vez por compra.
 */
function tickersDeMercado(inversiones: Inversion[]): string[] {
    return [...new Set(
        inversiones
            .filter((inv) => inv.tipo !== 'mercado_privado' && inv.ticker)
            .map((inv) => inv.ticker.toUpperCase())
    )];
}

/**
 * Factor para pasar el precio de mercado (en la moneda en la que cotiza) a la moneda de la inversión.
 * Algunos ETF que compras en euros cotizan en USD en Yahoo (VHYA.L, PHYMF…): sin convertir, su valor
 * se sumaba como si fueran euros. Devuelve null si aún no se tiene el tipo de cambio.
 */
function factorCambio(monedaCotizacion: string | undefined, monedaInversion: string | undefined, tiposCambio: Record<string, number>): number | null {
    const desde = (monedaCotizacion ?? '').toUpperCase();
    const hasta = (monedaInversion ?? '').toUpperCase();
    if (!desde || !hasta || desde === hasta) return 1;
    return tiposCambio[tickerTipoCambio(desde, hasta)] ?? null;
}

/** Pares de divisas que hacen falta para valorar las posiciones con las cotizaciones dadas. */
function paresNecesarios(inversiones: Inversion[], cotizaciones: Record<string, CotizacionActivo>): string[] {
    const pares = new Set<string>();
    for (const inv of inversiones) {
        const desde = cotizaciones[inv.ticker?.toUpperCase()]?.moneda?.toUpperCase();
        const hasta = inv.moneda?.toUpperCase();
        if (desde && hasta && desde !== hasta) pares.add(tickerTipoCambio(desde, hasta));
    }
    return [...pares];
}

/** KPIs del portfolio a partir de unas posiciones (en vivo o una foto fija). */
export function calcularResumen(posiciones: InversionConPrecio[]): ResumenPortfolio {
    const conPrecio = posiciones.filter((p) => p.valorActual !== null);

    const valorTotal = conPrecio.reduce((s, p) => s + (p.valorActual ?? 0), 0);
    const valorInvertido = posiciones.reduce((s, p) => s + p.valorInvertido, 0);
    const valorInvertidoConPrecio = conPrecio.reduce((s, p) => s + p.valorInvertido, 0);
    const gananciaAbsoluta = valorTotal - valorInvertidoConPrecio;
    const gananciaPorcentaje = valorInvertidoConPrecio > 0 ? (gananciaAbsoluta / valorInvertidoConPrecio) * 100 : 0;
    const variacion24hAbsoluta = conPrecio.reduce((s, p) => s + (p.variacion24hAbsoluta ?? 0), 0);
    const variacion24hPorcentaje = valorTotal - variacion24hAbsoluta > 0
        ? (variacion24hAbsoluta / (valorTotal - variacion24hAbsoluta)) * 100
        : 0;

    return {
        valorTotal,
        valorInvertido,
        gananciaAbsoluta,
        gananciaPorcentaje,
        variacion24hAbsoluta,
        variacion24hPorcentaje,
        cantidadPosiciones: posiciones.length
    };
}

const initialState: InversionesState = {
    inversiones: [],
    cotizaciones: {},
    tiposCambio: {},
    rendimientos: [],
    chartData: null,
    selectedPeriodo: '1M',
    loading: false,
    pricesLoading: false,
    rendimientosLoading: false,
    chartLoading: false,
    importing: false,
    wsConnected: false,
    error: null,
    lastUpdated: null,
    lastPricesUpdated: null,
    preciosCargadosEn: null
};

export const InversionesStore = signalStore(
    { providedIn: 'root' },
    withState(initialState),

    withComputed((store) => ({
        /** Inversiones enriquecidas con datos de mercado */
        inversionesConPrecio: computed((): InversionConPrecio[] => {
            const inversiones = store.inversiones();
            const cotizaciones = store.cotizaciones();
            const tiposCambio = store.tiposCambio();
            const pricesLoading = store.pricesLoading();

            return inversiones.map((inv) => {
                const cot = cotizaciones[inv.ticker.toUpperCase()];
                const valorInvertido = inv.cantidad * inv.precioCompra;
                const factor = cot ? factorCambio(cot.moneda, inv.moneda, tiposCambio) : null;

                if (!cot || factor === null) {
                    // No hay precio de mercado todavía
                    const sinPrecio = inv.tipo === 'mercado_privado';
                    return {
                        ...inv,
                        precioActual: null,
                        valorActual: null,
                        valorInvertido,
                        gananciaAbsoluta: null,
                        gananciaPorcentaje: null,
                        variacion24h: null,
                        variacion24hAbsoluta: null,
                        cargandoPrecio: !sinPrecio && pricesLoading,
                        ultimaActualizacion: null
                    };
                }

                const precioActual = cot.precioActual * factor;
                const valorActual = inv.cantidad * precioActual;
                const gananciaAbsoluta = valorActual - valorInvertido;
                const gananciaPorcentaje = ((precioActual - inv.precioCompra) / inv.precioCompra) * 100;

                return {
                    ...inv,
                    precioActual,
                    valorActual,
                    valorInvertido,
                    gananciaAbsoluta,
                    gananciaPorcentaje,
                    variacion24h: cot.variacion24h,
                    variacion24hAbsoluta: cot.variacion24hAbsoluta * factor * inv.cantidad,
                    cargandoPrecio: false,
                    ultimaActualizacion: cot.ultimaActualizacion
                };
            });
        }),

        /**
         * Para la gráfica: precio actual y factor de cambio por ticker, ya en la moneda de la inversión
         * (el histórico de Yahoo viene en la moneda de cotización).
         */
        preciosParaGrafica: computed((): { precios: Record<string, number>; factores: Record<string, number> } => {
            const cotizaciones = store.cotizaciones();
            const tiposCambio = store.tiposCambio();
            const precios: Record<string, number> = {};
            const factores: Record<string, number> = {};
            for (const inv of store.inversiones()) {
                const ticker = inv.ticker?.toUpperCase();
                const cot = ticker ? cotizaciones[ticker] : undefined;
                if (!cot || ticker in factores) continue;
                const factor = factorCambio(cot.moneda, inv.moneda, tiposCambio);
                if (factor === null) continue;
                factores[ticker] = factor;
                precios[ticker] = cot.precioActual * factor;
            }
            return { precios, factores };
        }),

        hasData: computed(() => store.inversiones().length > 0)
    })),

    withComputed((store) => ({
        /** Resumen del portfolio (KPIs) */
        resumenPortfolio: computed((): ResumenPortfolio => calcularResumen(store.inversionesConPrecio()))
    })),

    withMethods((store, inversionService = inject(InversionService), marketDataService = inject(MarketDataService), realtimeService = inject(RealtimeMarketDataService), performanceService = inject(PortfolioPerformanceService)) => {
        let rtSub: Subscription | null = null;
        let connSub: Subscription | null = null;

        return ({
        loadInversiones: rxMethod<void>(
            pipe(
                tap(() => patchState(store, { loading: true, error: null })),
                switchMap(() =>
                    inversionService.getAllInversiones().pipe(
                        tapResponse({
                            next: (inversiones) => {
                                patchState(store, { inversiones, loading: false, lastUpdated: Date.now() });
                            },
                            error: (err: HttpErrorLike) =>
                                patchState(store, { loading: false, error: err.userMessage || 'Error al cargar inversiones' })
                        })
                    )
                )
            )
        ),

        refreshPrices: rxMethod<void>(
            pipe(
                switchMap(() => {
                    const tickers = tickersDeMercado(store.inversiones());
                    if (!tickers.length) return [[]];
                    patchState(store, { pricesLoading: true });

                    return marketDataService.getCotizaciones(tickers).pipe(
                        // Con las cotizaciones se sabe en qué moneda viene cada una: se piden solo los tipos de cambio necesarios.
                        switchMap((lista) => {
                            const cotizaciones: Record<string, CotizacionActivo> = {};
                            for (const c of lista) cotizaciones[c.ticker.toUpperCase()] = c;
                            const pares = paresNecesarios(store.inversiones(), cotizaciones);
                            if (!pares.length) return of({ cotizaciones, cambios: [] as CotizacionActivo[] });
                            return marketDataService.getCotizaciones(pares).pipe(map((cambios) => ({ cotizaciones, cambios })));
                        }),
                        tapResponse({
                            next: ({ cotizaciones, cambios }) => {
                                const tiposCambio = { ...store.tiposCambio() };
                                for (const c of cambios) tiposCambio[c.ticker.toUpperCase()] = c.precioActual;
                                patchState(store, {
                                    cotizaciones,
                                    tiposCambio,
                                    pricesLoading: false,
                                    lastPricesUpdated: Date.now(),
                                    preciosCargadosEn: Date.now()
                                });
                            },
                            error: () => patchState(store, { pricesLoading: false })
                        })
                    );
                })
            )
        ),

        loadRendimientos: rxMethod<void>(
            pipe(
                tap(() => patchState(store, { rendimientosLoading: true })),
                switchMap(() => {
                    const inversiones = store.inversiones().filter((inv) => inv.tipo !== 'mercado_privado');
                    const { precios: preciosActuales, factores } = store.preciosParaGrafica();

                    if (!inversiones.length || !Object.keys(preciosActuales).length) {
                        patchState(store, { rendimientosLoading: false });
                        return [[]];
                    }

                    return performanceService.getAllRendimientos(inversiones, preciosActuales, factores).pipe(
                        tapResponse({
                            next: (rendimientos) => patchState(store, { rendimientos, rendimientosLoading: false }),
                            error: () => patchState(store, { rendimientosLoading: false })
                        })
                    );
                })
            )
        ),

        selectPeriodoAndLoadChart: rxMethod<PeriodoKey>(
            pipe(
                tap((periodo) => patchState(store, { selectedPeriodo: periodo, chartLoading: true })),
                switchMap((periodo) => {
                    const inversiones = store.inversiones().filter((inv) => inv.tipo !== 'mercado_privado');
                    const { precios: preciosActuales, factores } = store.preciosParaGrafica();

                    if (!inversiones.length || !Object.keys(preciosActuales).length) {
                        console.warn('[Portfolio] Gráfica no pedida: faltan inversiones de mercado o precios', { inversiones: inversiones.length, precios: Object.keys(preciosActuales) });
                        patchState(store, { chartLoading: false });
                        return [null];
                    }

                    return performanceService.getChartData(periodo, inversiones, preciosActuales, factores).pipe(
                        tapResponse({
                            next: (chartData) => patchState(store, { chartData, chartLoading: false }),
                            error: () => patchState(store, { chartLoading: false })
                        })
                    );
                })
            )
        ),

        async createInversion(inversion: InversionCreate): Promise<string> {
            const tempId = `temp_${Date.now()}`;
            const tempInversion: Inversion = {
                id: tempId,
                usuarioId: '',
                ...inversion
            };

            patchState(store, { inversiones: [tempInversion, ...store.inversiones()], error: null });

            try {
                const newId = await firstValueFrom(inversionService.create(inversion));
                patchState(store, {
                    inversiones: store.inversiones().map((i) => (i.id === tempId ? { ...tempInversion, id: newId } : i)),
                    lastUpdated: Date.now()
                });
                return newId;
            } catch (err) {
                patchState(store, {
                    inversiones: store.inversiones().filter((i) => i.id !== tempId),
                    error: (err as HttpErrorLike).userMessage ||'Error al crear inversión'
                });
                throw err;
            }
        },

        async updateInversion(payload: { id: string; inversion: Partial<Inversion> }): Promise<void> {
            const { id, inversion } = payload;
            const anterior = store.inversiones().find((i) => i.id === id);
            patchState(store, {
                inversiones: store.inversiones().map((i) => (i.id === id ? { ...i, ...inversion } : i)),
                loading: true,
                error: null
            });

            try {
                await firstValueFrom(inversionService.update(id, inversion));
                patchState(store, { loading: false, lastUpdated: Date.now() });
            } catch (err) {
                if (anterior) {
                    patchState(store, { inversiones: store.inversiones().map((i) => (i.id === id ? anterior : i)) });
                }
                patchState(store, { loading: false, error: (err as HttpErrorLike).userMessage || 'Error al actualizar inversión' });
                throw err;
            }
        },

        async deleteInversion(id: string): Promise<void> {
            const anterior = store.inversiones();
            patchState(store, { inversiones: anterior.filter((i) => i.id !== id) });

            try {
                await firstValueFrom(inversionService.delete(id));
                patchState(store, { lastUpdated: Date.now() });
            } catch (err) {
                patchState(store, { inversiones: anterior, error: (err as HttpErrorLike).userMessage || 'Error al eliminar inversión' });
                throw err;
            }
        },

        async importarExtracto(brokerFormat: BrokerFormat, file: File): Promise<ImportarExtractoResult> {
            patchState(store, { importing: true, error: null });
            try {
                const result = await firstValueFrom(inversionService.importarExtracto(brokerFormat, file));
                // Reload persisted inversiones so newly imported ones appear
                const inversiones = await firstValueFrom(inversionService.getAllInversiones());
                patchState(store, { inversiones, importing: false, lastUpdated: Date.now() });
                return result;
            } catch (err) {
                patchState(store, { importing: false, error: (err as HttpErrorLike).userMessage || 'Error al importar el extracto' });
                throw err;
            }
        },

        /** Inicia la conexión WebSocket de tiempo real para los tickers del portfolio. */
        startRealtime(): void {
            // Se escucha la fuente de precio de cada ticker (PHYMF → PPFB.DE…) y cada tick se guarda bajo el ticker propio.
            const tickerPorFuente: Record<string, string> = {};
            for (const t of tickersDeMercado(store.inversiones())) tickerPorFuente[fuentePrecio(t)] = t;
            const tickers = Object.keys(tickerPorFuente);
            if (!tickers.length) return;

            // Desuscribirse si ya había una conexión previa
            rtSub?.unsubscribe();
            connSub?.unsubscribe();

            // Estado de conexión
            connSub = realtimeService.connected$.subscribe((connected) => {
                patchState(store, { wsConnected: connected });
            });

            // Actualizaciones de precio en tiempo real
            rtSub = realtimeService.suscribir(tickers).subscribe((cotizacion) => {
                const ticker = tickerPorFuente[cotizacion.ticker] ?? cotizacion.ticker;
                const current = { ...store.cotizaciones() };
                const prev = current[ticker];
                // El WebSocket manda los valores de Londres en peniques, igual que el REST: se normalizan igual.
                const { factor, moneda } = cotizacion.moneda
                    ? normalizarMoneda(cotizacion.moneda)
                    : { factor: 1, moneda: prev?.moneda ?? '' };
                current[ticker] = {
                    ticker,
                    nombre:              cotizacion.nombre  ?? prev?.nombre  ?? ticker,
                    precioActual:        cotizacion.precioActual * factor,
                    moneda,
                    variacion24h:        cotizacion.variacion24h,
                    variacion24hAbsoluta: cotizacion.variacion24hAbsoluta * factor,
                    ultimaActualizacion: cotizacion.ultimaActualizacion
                };
                patchState(store, { cotizaciones: current, lastPricesUpdated: Date.now() });
            });
        },

        /** Detiene la conexión WebSocket. */
        stopRealtime(): void {
            rtSub?.unsubscribe();
            connSub?.unsubscribe();
            rtSub = null;
            connSub = null;
            patchState(store, { wsConnected: false });
        },

        clearError(): void {
            patchState(store, { error: null });
        }
    });
    })
);
