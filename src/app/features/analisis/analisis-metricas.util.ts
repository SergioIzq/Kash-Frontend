import { MesClave, MovimientoAnalisis, SIN_CATEGORIA, categoriasPorMes, claveMes, porCategoria } from './analisis.util';

/** Fecha del movimiento en hora local (mismo criterio que `claveMes`). */
export function fechaLocal(fecha: string): Date {
    if (/(?:[zZ]|[+-]\d\d:?\d\d)$/.test(fecha)) {
        const d = new Date(fecha);
        if (!Number.isNaN(d.getTime())) return new Date(d.getFullYear(), d.getMonth(), d.getDate());
    }
    const [a, m, d] = fecha.slice(0, 10).split('-').map(Number);
    return new Date(a, m - 1, d);
}

export function mediana(valores: number[]): number {
    if (!valores.length) return 0;
    const v = [...valores].sort((a, b) => a - b);
    const m = Math.floor(v.length / 2);
    return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** Coeficiente de variación (desviación típica / media); null si no hay datos suficientes o la media es 0. */
export function coeficienteVariacion(valores: number[]): number | null {
    if (valores.length < 2) return null;
    const media = valores.reduce((t, v) => t + v, 0) / valores.length;
    if (!media) return null;
    const varianza = valores.reduce((t, v) => t + (v - media) ** 2, 0) / valores.length;
    return Math.sqrt(varianza) / Math.abs(media);
}

/** Pendiente de la recta de mínimos cuadrados relativa a la media: 0,05 = sube un 5 % de su media cada mes. */
export function pendienteRelativa(serie: number[]): number | null {
    const n = serie.length;
    if (n < 3) return null;
    const media = serie.reduce((t, v) => t + v, 0) / n;
    if (!media) return null;
    const mx = (n - 1) / 2;
    let num = 0;
    let den = 0;
    serie.forEach((y, x) => {
        num += (x - mx) * (y - media);
        den += (x - mx) ** 2;
    });
    return num / den / media;
}

const claveConcepto = (m: MovimientoAnalisis) => m.conceptoId || m.conceptoNombre;

/**
 * Conceptos de gasto fijo: aparecen en al menos el 60 % de los meses (mínimo 3), como mucho una vez al mes
 * (se tolera una de más) y con importe estable (variación ≤ 25 %). Alquiler, recibos, suscripciones, cuotas…
 */
export function conceptosFijos(gastos: MovimientoAnalisis[], numMeses: number): Set<string> {
    const grupos = new Map<string, MovimientoAnalisis[]>();
    for (const g of gastos) {
        const k = claveConcepto(g);
        const lista = grupos.get(k) ?? [];
        lista.push(g);
        grupos.set(k, lista);
    }
    const minimoMeses = Math.max(3, Math.ceil(numMeses * 0.6));
    const fijos = new Set<string>();
    for (const [k, lista] of grupos) {
        const meses = new Set(lista.map((g) => claveMes(g.fecha)));
        if (meses.size < minimoMeses || lista.length > meses.size + 1) continue;
        const cv = coeficienteVariacion(lista.map((g) => g.importe));
        if (cv !== null && cv > 0.25) continue;
        fijos.add(k);
    }
    return fijos;
}

export function esFijo(m: MovimientoAnalisis, fijos: Set<string>): boolean {
    return fijos.has(claveConcepto(m));
}

export function fijoVariablePorMes(meses: MesClave[], gastos: MovimientoAnalisis[], fijos: Set<string>): { fijo: number[]; variable: number[] } {
    const indice = new Map(meses.map((m, i) => [m.clave, i]));
    const fijo = meses.map(() => 0);
    const variable = meses.map(() => 0);
    for (const g of gastos) {
        const i = indice.get(claveMes(g.fecha));
        if (i === undefined) continue;
        (esFijo(g, fijos) ? fijo : variable)[i] += g.importe;
    }
    return { fijo, variable };
}

export const DIAS_SEMANA = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

/** Gasto medio de cada día de la semana (lunes primero): total de ese día / veces que cae en el rango. */
export function gastoPorDiaSemana(gastos: MovimientoAnalisis[], desde: Date, hasta: Date): number[] {
    const totales = new Array(7).fill(0);
    const apariciones = new Array(7).fill(0);
    for (let d = new Date(desde.getFullYear(), desde.getMonth(), desde.getDate()); d <= hasta; d.setDate(d.getDate() + 1)) apariciones[(d.getDay() + 6) % 7]++;
    for (const g of gastos) totales[(fechaLocal(g.fecha).getDay() + 6) % 7] += g.importe;
    return totales.map((t, i) => (apariciones[i] ? t / apariciones[i] : 0));
}

/** Reparto por tramo del mes (días 1-10, 11-20, 21-fin): ¿se dispara el gasto a final de mes? */
export function gastoPorTramoMes(gastos: MovimientoAnalisis[]): [number, number, number] {
    const tramos: [number, number, number] = [0, 0, 0];
    for (const g of gastos) {
        const dia = fechaLocal(g.fecha).getDate();
        tramos[dia <= 10 ? 0 : dia <= 20 ? 1 : 2] += g.importe;
    }
    return tramos;
}

export function diasSinGasto(gastos: MovimientoAnalisis[], desde: Date, hasta: Date): number {
    const conGasto = new Set(gastos.map((g) => fechaLocal(g.fecha).getTime()));
    let n = 0;
    for (let d = new Date(desde.getFullYear(), desde.getMonth(), desde.getDate()); d <= hasta; d.setDate(d.getDate() + 1)) {
        if (!conGasto.has(d.getTime())) n++;
    }
    return n;
}

export interface Agrupado {
    nombre: string;
    total: number;
    n: number;
    ticketMedio: number;
    /** Total del mismo grupo en el periodo de comparación. */
    anterior: number;
}

export function agrupar(movimientos: MovimientoAnalisis[], anteriores: MovimientoAnalisis[], clave: (m: MovimientoAnalisis) => string): Agrupado[] {
    const grupos = new Map<string, Agrupado>();
    for (const m of movimientos) {
        const k = clave(m) || SIN_CATEGORIA;
        const g = grupos.get(k) ?? { nombre: k, total: 0, n: 0, ticketMedio: 0, anterior: 0 };
        g.total += m.importe;
        g.n++;
        grupos.set(k, g);
    }
    for (const m of anteriores) {
        const g = grupos.get(clave(m) || SIN_CATEGORIA);
        if (g) g.anterior += m.importe;
    }
    for (const g of grupos.values()) g.ticketMedio = g.total / g.n;
    return [...grupos.values()].sort((a, b) => b.total - a.total);
}

/** Comercio: el proveedor si lo hay; si no, el concepto. */
export const claveComercio = (m: MovimientoAnalisis) => m.proveedorNombre || m.conceptoNombre;
/** Origen de un ingreso: el cliente si lo hay; si no, la categoría. */
export const claveOrigen = (m: MovimientoAnalisis) => m.clienteNombre || m.categoriaNombre;

export interface TendenciaCategoria {
    nombre: string;
    serie: number[];
    total: number;
    /** Cuánto de su media sube (o baja) cada mes. */
    pendiente: number | null;
}

/** Evolución mensual de las categorías con más gasto, ordenadas por cuánto cambian. */
export function tendenciasCategorias(meses: MesClave[], gastos: MovimientoAnalisis[], maximo = 10): TendenciaCategoria[] {
    const top = porCategoria(gastos)
        .slice(0, maximo)
        .map((c) => c.nombre);
    const { porCategoria: matriz } = categoriasPorMes(meses, gastos, top);
    return top
        .map((nombre) => {
            const serie = matriz.get(nombre)!;
            return { nombre, serie, total: serie.reduce((t, v) => t + v, 0), pendiente: pendienteRelativa(serie) };
        })
        .sort((a, b) => Math.abs(b.pendiente ?? 0) - Math.abs(a.pendiente ?? 0));
}

/** Puntos de un sparkline SVG (ancho × alto). */
export function puntosSparkline(serie: number[], ancho: number, alto: number): string {
    if (!serie.length) return '';
    const max = Math.max(...serie, 0);
    const min = Math.min(...serie, 0);
    const rango = max - min || 1;
    const paso = serie.length > 1 ? ancho / (serie.length - 1) : 0;
    return serie.map((v, i) => `${(i * paso).toFixed(1)},${(alto - ((v - min) / rango) * alto).toFixed(1)}`).join(' ');
}

export type FormatoColumna = 'texto' | 'euros' | 'porcentaje';

export interface ColumnaExcel {
    titulo: string;
    formato?: FormatoColumna;
}

const FORMATOS_EXCEL: Record<FormatoColumna, string | undefined> = {
    texto: undefined,
    euros: '#,##0.00 "€";-#,##0.00 "€"',
    porcentaje: '0.0%'
};

/**
 * Libro .xlsx de una hoja: cabecera en negrita y fija, autofiltro y formato numérico por columna.
 * ExcelJS se carga bajo demanda para no engordar el bundle inicial.
 * Los porcentajes se esperan como fracción (0,25 = 25 %).
 */
export async function aExcel(hoja: string, columnas: ColumnaExcel[], filas: (string | number)[][]): Promise<Blob> {
    const { Workbook } = await import('exceljs');
    const libro = new Workbook();
    libro.creator = 'Kash';
    libro.created = new Date();
    const ws = libro.addWorksheet(hoja.slice(0, 31), { views: [{ state: 'frozen', ySplit: 1 }] });

    ws.columns = columnas.map((c, i) => {
        const numFmt = FORMATOS_EXCEL[c.formato ?? 'texto'];
        const largo = Math.max(c.titulo.length, ...filas.map((f) => (typeof f[i] === 'number' ? 12 : String(f[i] ?? '').length)));
        return { header: c.titulo, width: Math.min(Math.max(largo + 2, 10), 45), style: numFmt ? { numFmt } : {} };
    });
    filas.forEach((f) => ws.addRow(f));

    const cabecera = ws.getRow(1);
    cabecera.font = { bold: true };
    cabecera.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFEFEC' } };
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columnas.length } };

    const buffer = await libro.xlsx.writeBuffer();
    return new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
