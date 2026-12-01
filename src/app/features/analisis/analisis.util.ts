import { esCategoriaInversion } from '@/shared/utils/prevision.util';

/** Lo mínimo que necesita el análisis de un gasto o ingreso. */
export interface MovimientoAnalisis {
    id: string;
    importe: number;
    fecha: string;
    conceptoNombre: string;
    categoriaNombre: string;
    conceptoId?: string;
    categoriaId?: string;
    cuentaId?: string;
    cuentaNombre?: string;
    proveedorNombre?: string | null;
    clienteNombre?: string | null;
}

export type PeriodoAnalisis = '3m' | '6m' | '12m' | '24m' | 'anio' | 'anioAnterior' | 'personalizado';
/** Con qué se compara: el tramo inmediatamente anterior o el mismo tramo un año antes. */
export type ModoComparacion = 'anterior' | 'anioAnterior';

export interface RangoAnalisis {
    desde: Date;
    hasta: Date;
    /** Meses que abarca el rango; el periodo de comparación se desplaza esta cantidad hacia atrás. */
    meses: number;
}

export interface MesClave {
    /** 'yyyy-MM' */
    clave: string;
    anio: number;
    mes: number; // 1-12
    etiqueta: string;
}

export interface MesAnalisis extends MesClave {
    ingresos: number;
    gastos: number;
    ahorro: number;
    acumulado: number;
}

export interface CategoriaAnalisis {
    nombre: string;
    total: number;
    n: number;
    /** Total de la misma categoría en el periodo de comparación (0 si no hubo). */
    anterior: number;
}

export const SIN_CATEGORIA = 'Sin categoría';
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export function rangoDePeriodo(periodo: PeriodoAnalisis, hoy = new Date()): RangoAnalisis {
    const y = hoy.getFullYear();
    const m = hoy.getMonth();
    const fin = new Date(y, m, hoy.getDate());
    switch (periodo) {
        case '3m':
            return { desde: new Date(y, m - 2, 1), hasta: fin, meses: 3 };
        case '6m':
            return { desde: new Date(y, m - 5, 1), hasta: fin, meses: 6 };
        case '12m':
            return { desde: new Date(y, m - 11, 1), hasta: fin, meses: 12 };
        case '24m':
            return { desde: new Date(y, m - 23, 1), hasta: fin, meses: 24 };
        case 'anio':
            return { desde: new Date(y, 0, 1), hasta: fin, meses: 12 };
        case 'anioAnterior':
            return { desde: new Date(y - 1, 0, 1), hasta: new Date(y - 1, 11, 31), meses: 12 };
        case 'personalizado':
            return { desde: new Date(y, m, 1), hasta: fin, meses: 1 };
    }
}

/** Rango libre; `meses` es el número de meses naturales que toca. */
export function rangoPersonalizado(desde: Date, hasta: Date): RangoAnalisis {
    const a = new Date(desde.getFullYear(), desde.getMonth(), desde.getDate());
    const b = new Date(hasta.getFullYear(), hasta.getMonth(), hasta.getDate());
    return { desde: a, hasta: b, meses: (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth() + 1 };
}

export function diasDelRango(rango: Pick<RangoAnalisis, 'desde' | 'hasta'>): number {
    return Math.round((rango.hasta.getTime() - rango.desde.getTime()) / 86_400_000) + 1;
}

/** Resta meses conservando el día; si no existe (31 de abril) se queda en el último día del mes. */
export function restarMeses(fecha: Date, meses: number): Date {
    const destino = new Date(fecha.getFullYear(), fecha.getMonth() - meses, 1);
    const ultimoDia = new Date(destino.getFullYear(), destino.getMonth() + 1, 0).getDate();
    destino.setDate(Math.min(fecha.getDate(), ultimoDia));
    return destino;
}

/** Mismo tramo, desplazado hacia atrás: así un año en curso se compara con el mismo tramo del año anterior. */
export function rangoAnterior(rango: RangoAnalisis): RangoAnalisis {
    return { desde: restarMeses(rango.desde, rango.meses), hasta: restarMeses(rango.hasta, rango.meses), meses: rango.meses };
}

/**
 * Periodo de comparación. "anterior": los mismos meses justo antes (en un rango libre que no empieza el día 1,
 * los mismos días justo antes). "anioAnterior": el mismo tramo un año antes, para quitar la estacionalidad.
 */
export function rangoComparacion(rango: RangoAnalisis, modo: ModoComparacion, personalizado = false): RangoAnalisis {
    if (modo === 'anioAnterior') return { desde: restarMeses(rango.desde, 12), hasta: restarMeses(rango.hasta, 12), meses: rango.meses };
    if (personalizado) {
        const dias = diasDelRango(rango);
        const hasta = new Date(rango.desde.getFullYear(), rango.desde.getMonth(), rango.desde.getDate() - 1);
        return { desde: new Date(hasta.getFullYear(), hasta.getMonth(), hasta.getDate() - dias + 1), hasta, meses: rango.meses };
    }
    return rangoAnterior(rango);
}

/**
 * 'yyyy-MM' del movimiento en hora local. Si la fecha trae zona (Z o +02:00) se convierte, igual que hace
 * el pipe `date` al mostrarla; si no, se toma tal cual (un "2026-10-01T00:00:00" es 1 de octubre).
 */
export function claveMes(fecha: string): string {
    if (/(?:[zZ]|[+-]\d\d:?\d\d)$/.test(fecha)) {
        const d = new Date(fecha);
        if (!Number.isNaN(d.getTime())) return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    }
    return fecha.slice(0, 7);
}

export function mesesEntre(desde: Date, hasta: Date): MesClave[] {
    const meses: MesClave[] = [];
    const cursor = new Date(desde.getFullYear(), desde.getMonth(), 1);
    const fin = new Date(hasta.getFullYear(), hasta.getMonth(), 1);
    const variosAnios = desde.getFullYear() !== hasta.getFullYear();
    while (cursor <= fin) {
        const anio = cursor.getFullYear();
        const mes = cursor.getMonth() + 1;
        meses.push({
            clave: `${anio}-${String(mes).padStart(2, '0')}`,
            anio,
            mes,
            etiqueta: variosAnios ? `${MESES_CORTOS[mes - 1]} ${String(anio).slice(2)}` : MESES_CORTOS[mes - 1]
        });
        cursor.setMonth(cursor.getMonth() + 1);
    }
    return meses;
}

/** Compra/venta de inversiones mueve dinero entre cuenta y cartera: no es gasto ni ingreso (mismo criterio que el dashboard). */
export function sinInversiones<T extends MovimientoAnalisis>(movimientos: T[]): T[] {
    return movimientos.filter((m) => !esCategoriaInversion(m.categoriaNombre));
}

export function sumar(movimientos: MovimientoAnalisis[]): number {
    return movimientos.reduce((t, m) => t + m.importe, 0);
}

export function agregarPorMes(meses: MesClave[], gastos: MovimientoAnalisis[], ingresos: MovimientoAnalisis[]): MesAnalisis[] {
    const g = new Map<string, number>();
    const i = new Map<string, number>();
    for (const m of gastos) g.set(claveMes(m.fecha), (g.get(claveMes(m.fecha)) ?? 0) + m.importe);
    for (const m of ingresos) i.set(claveMes(m.fecha), (i.get(claveMes(m.fecha)) ?? 0) + m.importe);
    let acumulado = 0;
    return meses.map((mes) => {
        const ingresosMes = i.get(mes.clave) ?? 0;
        const gastosMes = g.get(mes.clave) ?? 0;
        const ahorro = ingresosMes - gastosMes;
        acumulado += ahorro;
        return { ...mes, ingresos: ingresosMes, gastos: gastosMes, ahorro, acumulado };
    });
}

export function porCategoria(gastos: MovimientoAnalisis[], anteriores: MovimientoAnalisis[] = []): CategoriaAnalisis[] {
    const grupos = new Map<string, CategoriaAnalisis>();
    const grupo = (nombre: string) => {
        const clave = nombre || SIN_CATEGORIA;
        let c = grupos.get(clave);
        if (!c) grupos.set(clave, (c = { nombre: clave, total: 0, n: 0, anterior: 0 }));
        return c;
    };
    for (const m of gastos) {
        const c = grupo(m.categoriaNombre);
        c.total += m.importe;
        c.n++;
    }
    for (const m of anteriores) {
        const clave = m.categoriaNombre || SIN_CATEGORIA;
        // Solo se compara lo que existe en el periodo actual; las categorías desaparecidas no se listan.
        const c = grupos.get(clave);
        if (c) c.anterior += m.importe;
    }
    return [...grupos.values()].sort((a, b) => b.total - a.total);
}

/** Matriz categoría × mes para el gráfico apilado; lo que no está en `categorias` cae en `otras`. */
export function categoriasPorMes(meses: MesClave[], gastos: MovimientoAnalisis[], categorias: string[]): { porCategoria: Map<string, number[]>; otras: number[] } {
    const indice = new Map(meses.map((m, idx) => [m.clave, idx]));
    const porCat = new Map(categorias.map((c) => [c, meses.map(() => 0)]));
    const otras = meses.map(() => 0);
    for (const m of gastos) {
        const idx = indice.get(claveMes(m.fecha));
        if (idx === undefined) continue;
        const fila = porCat.get(m.categoriaNombre || SIN_CATEGORIA) ?? otras;
        fila[idx] += m.importe;
    }
    return { porCategoria: porCat, otras };
}

/** Variación relativa; null cuando no hay base con la que comparar. */
export function variacion(actual: number, anterior: number): number | null {
    if (!anterior) return null;
    return (actual - anterior) / Math.abs(anterior);
}
