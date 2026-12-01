import { Gasto } from '@/core/models';
import { GastoProgramado } from '@/core/models/gasto-programado.model';

/** Gasto que se repite cada mes y todavía no está programado. */
export interface SugerenciaRecurrente {
    clave: string;
    conceptoId: string;
    conceptoNombre: string;
    categoriaId: string;
    categoriaNombre: string;
    cuentaId: string;
    cuentaNombre: string;
    formaPagoId: string;
    formaPagoNombre: string;
    proveedorId: string | null;
    proveedorNombre: string | null;
    importe: number;
    diaDelMes: number;
    meses: number;
    proximaFecha: Date;
}

const MESES_MINIMOS = 3;
const VARIACION_IMPORTE_MAX = 0.2;

/**
 * Busca conceptos que aparecen una vez al mes, con importe parecido, en al menos 3 meses
 * distintos (suscripciones, recibos, alquiler…). Las compras frecuentes (varias al mes) o de
 * importe muy variable no cuentan. Se excluyen los conceptos que ya tienen un gasto programado.
 */
export function detectarGastosRecurrentes(gastos: Gasto[], programados: GastoProgramado[], hoy = new Date()): SugerenciaRecurrente[] {
    const yaProgramados = new Set(programados.map((p) => p.conceptoId));
    const porConcepto = new Map<string, Gasto[]>();
    for (const g of gastos) {
        if (!g.conceptoId || yaProgramados.has(g.conceptoId)) continue;
        const lista = porConcepto.get(g.conceptoId) ?? [];
        lista.push(g);
        porConcepto.set(g.conceptoId, lista);
    }

    const sugerencias: SugerenciaRecurrente[] = [];
    for (const [conceptoId, lista] of porConcepto) {
        const meses = new Set(lista.map((g) => g.fecha.slice(0, 7)));
        // Una vez al mes (se tolera un mes con un cargo de más, p. ej. un ajuste).
        if (meses.size < MESES_MINIMOS || lista.length > meses.size + 1) continue;

        const importes = lista.map((g) => g.importe);
        const mediana = calcularMediana(importes);
        if (importes.some((i) => Math.abs(i - mediana) > mediana * VARIACION_IMPORTE_MAX)) continue;

        const ordenados = [...lista].sort((a, b) => b.fecha.localeCompare(a.fecha));
        const ultimo = ordenados[0];
        const dia = Math.round(calcularMediana(lista.map((g) => Number(g.fecha.slice(8, 10)))));

        sugerencias.push({
            clave: conceptoId,
            conceptoId,
            conceptoNombre: ultimo.conceptoNombre,
            categoriaId: ultimo.categoriaId,
            categoriaNombre: ultimo.categoriaNombre,
            cuentaId: ultimo.cuentaId,
            cuentaNombre: ultimo.cuentaNombre,
            formaPagoId: ultimo.formaPagoId,
            formaPagoNombre: ultimo.formaPagoNombre,
            proveedorId: ultimo.proveedorId ?? null,
            proveedorNombre: ultimo.proveedorNombre ?? null,
            importe: Math.round(ultimo.importe * 100) / 100,
            diaDelMes: dia,
            meses: meses.size,
            proximaFecha: proximaFechaMensual(dia, ultimo.fecha, hoy)
        });
    }

    return sugerencias.sort((a, b) => b.importe - a.importe);
}

/** Próximo cargo: este mes si aún no se ha cobrado y no ha pasado el día; si no, el mes que viene. */
function proximaFechaMensual(dia: number, ultimaFecha: string, hoy: Date): Date {
    const mesActual = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`;
    const yaCobradoEsteMes = ultimaFecha.startsWith(mesActual);
    const candidata = fechaConDia(hoy.getFullYear(), hoy.getMonth(), dia);
    if (!yaCobradoEsteMes && candidata >= inicioDelDia(hoy)) return candidata;
    return fechaConDia(hoy.getFullYear(), hoy.getMonth() + 1, dia);
}

function fechaConDia(anio: number, mes: number, dia: number): Date {
    const ultimoDia = new Date(anio, mes + 1, 0).getDate();
    return new Date(anio, mes, Math.min(dia, ultimoDia));
}

function inicioDelDia(fecha: Date): Date {
    return new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
}

function calcularMediana(valores: number[]): number {
    const v = [...valores].sort((a, b) => a - b);
    const m = Math.floor(v.length / 2);
    return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** Cargo mensual que ha subido de precio respecto a lo que se venía pagando. */
export interface SubidaPrecio {
    /** Identifica esta subida concreta (concepto + nuevo importe) para poder descartarla. */
    clave: string;
    conceptoId: string;
    conceptoNombre: string;
    proveedorNombre: string | null;
    importeAnterior: number;
    importeNuevo: number;
    fecha: string;
    variacion: number;
    /** Gasto programado del mismo concepto, si lo hay, para proponer actualizar su importe. */
    programadoId: string | null;
    programadoImporte: number | null;
}

const COBROS_PREVIOS_MINIMOS = 2;
const ESTABILIDAD_PREVIA = 0.05;
const SUBIDA_MINIMA_RELATIVA = 0.03;
const SUBIDA_MINIMA_EUROS = 0.5;
const DIAS_VIGENCIA_SUBIDA = 60;

/**
 * Suscripciones y recibos que han subido: un concepto que se cobra una vez al mes, con importe estable
 * en los cobros anteriores (±5 %), cuyo último cobro supera esa referencia en al menos un 3 % y 0,50 €.
 * Solo cuenta si el último cobro es reciente; incluye los conceptos que ya están programados.
 */
export function detectarSubidasPrecio(gastos: Gasto[], programados: GastoProgramado[], hoy = new Date()): SubidaPrecio[] {
    const programadoPorConcepto = new Map(programados.filter((p) => p.activo).map((p) => [p.conceptoId, p]));
    const porConcepto = new Map<string, Gasto[]>();
    for (const g of gastos) {
        if (!g.conceptoId) continue;
        const lista = porConcepto.get(g.conceptoId) ?? [];
        lista.push(g);
        porConcepto.set(g.conceptoId, lista);
    }

    const limite = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - DIAS_VIGENCIA_SUBIDA);
    const subidas: SubidaPrecio[] = [];
    for (const [conceptoId, lista] of porConcepto) {
        const meses = new Set(lista.map((g) => g.fecha.slice(0, 7)));
        // Patrón mensual: como mucho un cargo por mes (se tolera uno de más).
        if (meses.size < COBROS_PREVIOS_MINIMOS + 1 || lista.length > meses.size + 1) continue;

        const ordenados = [...lista].sort((a, b) => a.fecha.localeCompare(b.fecha));
        const ultimo = ordenados[ordenados.length - 1];
        if (new Date(ultimo.fecha) < limite) continue;

        const previos = ordenados.slice(0, -1).map((g) => g.importe);
        const referencia = calcularMediana(previos);
        if (referencia <= 0 || previos.some((i) => Math.abs(i - referencia) > referencia * ESTABILIDAD_PREVIA)) continue;

        const diferencia = ultimo.importe - referencia;
        if (diferencia < SUBIDA_MINIMA_EUROS || diferencia / referencia < SUBIDA_MINIMA_RELATIVA) continue;

        const programado = programadoPorConcepto.get(conceptoId) ?? null;
        subidas.push({
            clave: `${conceptoId}:${ultimo.importe.toFixed(2)}`,
            conceptoId,
            conceptoNombre: ultimo.conceptoNombre,
            proveedorNombre: ultimo.proveedorNombre ?? null,
            importeAnterior: Math.round(referencia * 100) / 100,
            importeNuevo: Math.round(ultimo.importe * 100) / 100,
            fecha: ultimo.fecha,
            variacion: diferencia / referencia,
            programadoId: programado?.id ?? null,
            programadoImporte: programado?.importe ?? null
        });
    }
    return subidas.sort((a, b) => b.importeNuevo - b.importeAnterior - (a.importeNuevo - a.importeAnterior));
}
