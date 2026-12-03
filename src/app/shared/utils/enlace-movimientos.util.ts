import { ParamMap } from '@angular/router';

/**
 * Enlaces "con contexto" a Gastos / Ingresos: desde cualquier cifra (un presupuesto, una categoría del análisis,
 * una cuenta…) se llega a los movimientos que la forman, ya filtrados.
 * Los filtros van por nombre porque así filtra la tabla de Movimientos (en el navegador, sobre el periodo cargado).
 */
export interface FiltrosMovimientos {
    categoria?: string | null;
    cuenta?: string | null;
    /** Rango de fechas incluido. Sin él, el mes en curso. */
    desde?: Date | null;
    hasta?: Date | null;
}

const PARAMS = ['categoria', 'cuenta', 'desde', 'hasta'] as const;

/** `queryParams` para `[routerLink]="'/gastos'" [queryParams]="..."`. */
export function paramsMovimientos(f: FiltrosMovimientos): Record<string, string> {
    const q: Record<string, string> = {};
    if (f.categoria) q['categoria'] = f.categoria;
    if (f.cuenta) q['cuenta'] = f.cuenta;
    if (f.desde && f.hasta) {
        q['desde'] = isoLocal(f.desde);
        q['hasta'] = isoLocal(f.hasta);
    }
    return q;
}

/** Primer y último día del mes (`mes` 1-12), para enlazar a un mes concreto. */
export function rangoMes(anio: number, mes: number): { desde: Date; hasta: Date } {
    return { desde: new Date(anio, mes - 1, 1), hasta: new Date(anio, mes, 0) };
}

/** Lee los filtros de la URL; null si el enlace no trae ninguno. */
export function leerFiltrosMovimientos(params: ParamMap): FiltrosMovimientos | null {
    if (!PARAMS.some((p) => params.has(p))) return null;
    const fecha = (p: string) => {
        const v = params.get(p);
        const d = v ? new Date(`${v}T00:00:00`) : null;
        return d && !isNaN(d.getTime()) ? d : null;
    };
    return { categoria: params.get('categoria'), cuenta: params.get('cuenta'), desde: fecha('desde'), hasta: fecha('hasta') };
}

/** Para quitar los filtros de la URL una vez aplicados (quedan en los chips de la pantalla). */
export const SIN_FILTROS_MOVIMIENTOS: Record<(typeof PARAMS)[number], null> = { categoria: null, cuenta: null, desde: null, hasta: null };

function isoLocal(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
