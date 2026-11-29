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
