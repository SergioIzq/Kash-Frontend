import { Cuenta } from '@/core/models/cuenta.model';
import { GastoProgramado } from '@/core/models/gasto-programado.model';
import { IngresoProgramado } from '@/core/models/ingreso-programado.model';
import { TraspasoProgramado } from '@/core/models/traspaso-programado.model';
import { ocurrenciasEnRango } from './prevision.util';

export interface MovimientoProyectado {
    fecha: Date;
    concepto: string;
    /** Positivo entra en la cuenta, negativo sale. */
    importe: number;
    tipo: 'gasto' | 'ingreso' | 'traspaso' | 'interes';
}

export interface ProyeccionCuenta {
    cuentaId: string;
    nombre: string;
    saldoActual: number;
    saldoFinal: number;
    minimo: number;
    fechaMinimo: Date;
    /** Primer día en que el saldo queda por debajo de cero (null si no ocurre en el horizonte). */
    primerNegativo: Date | null;
    /** Saldo al cierre de cada día, del día 0 (hoy) al último del horizonte. */
    serie: number[];
    movimientos: MovimientoProyectado[];
}

/** Fracción del año que cubre cada ejecución, para el interés de una cuenta remunerada. */
const FRACCION_ANIO: Record<string, number> = { DIARIO: 1 / 365, SEMANAL: 7 / 365, MENSUAL: 1 / 12, ANUAL: 1 };

function inicioDia(fecha: Date): Date {
    return new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
}

function indiceDia(desde: Date, fecha: Date): number {
    return Math.round((inicioDia(fecha).getTime() - inicioDia(desde).getTime()) / 86_400_000);
}

/**
 * Proyecta el saldo de cada cuenta día a día con los gastos, ingresos y traspasos programados activos.
 * Los ingresos con interés anual (cuentas remuneradas) se calculan sobre el saldo previsto ese día.
 * No incluye gastos no programados: es el escenario "solo lo que ya está comprometido".
 */
export function proyectarSaldos(
    cuentas: Pick<Cuenta, 'id' | 'nombre' | 'saldo'>[],
    gastos: GastoProgramado[],
    ingresos: IngresoProgramado[],
    traspasos: TraspasoProgramado[],
    dias: number,
    hoy = new Date()
): ProyeccionCuenta[] {
    const hasta = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + dias, 23, 59, 59);
    const porCuenta = new Map<string, MovimientoProyectado[]>(cuentas.map((c) => [c.id, []]));
    const anadir = (cuentaId: string, m: MovimientoProyectado) => porCuenta.get(cuentaId)?.push(m);
    // Las remuneradas se resuelven después, con el saldo del momento.
    const intereses: { cuentaId: string; fecha: Date; tasa: number; concepto: string }[] = [];

    for (const g of gastos.filter((x) => x.activo)) {
        for (const fecha of ocurrenciasEnRango(g.fechaEjecucion, g.frecuencia, hoy, hasta)) {
            anadir(g.cuentaId, { fecha, concepto: g.conceptoNombre || g.descripcion || 'Gasto programado', importe: -g.importe, tipo: 'gasto' });
        }
    }
    for (const i of ingresos.filter((x) => x.activo)) {
        for (const fecha of ocurrenciasEnRango(i.fechaEjecucion, i.frecuencia, hoy, hasta)) {
            const concepto = i.conceptoNombre || i.descripcion || 'Ingreso programado';
            if (i.interesAnual) intereses.push({ cuentaId: i.cuentaId, fecha, tasa: (i.interesAnual / 100) * (FRACCION_ANIO[i.frecuencia] ?? 1 / 12), concepto });
            else anadir(i.cuentaId, { fecha, concepto, importe: i.importe, tipo: 'ingreso' });
        }
    }
    for (const t of traspasos.filter((x) => x.activo)) {
        for (const fecha of ocurrenciasEnRango(t.fechaEjecucion, t.frecuencia, hoy, hasta)) {
            anadir(t.cuentaOrigenId, { fecha, concepto: `Traspaso a ${t.cuentaDestinoNombre}`, importe: -t.importe, tipo: 'traspaso' });
            anadir(t.cuentaDestinoId, { fecha, concepto: `Traspaso desde ${t.cuentaOrigenNombre}`, importe: t.importe, tipo: 'traspaso' });
        }
    }

    return cuentas.map((cuenta) => {
        const movimientos = porCuenta.get(cuenta.id)!;
        const deltas = new Array(dias + 1).fill(0);
        for (const m of movimientos) {
            const idx = indiceDia(hoy, m.fecha);
            if (idx >= 0 && idx <= dias) deltas[idx] += m.importe;
        }
        const interesesCuenta = intereses.filter((x) => x.cuentaId === cuenta.id).map((x) => ({ ...x, idx: indiceDia(hoy, x.fecha) }));

        const serie: number[] = [];
        let saldo = cuenta.saldo || 0;
        for (let d = 0; d <= dias; d++) {
            saldo += deltas[d];
            for (const x of interesesCuenta.filter((y) => y.idx === d)) {
                const importe = Math.max(0, Math.round(saldo * x.tasa * 100) / 100);
                saldo += importe;
                movimientos.push({ fecha: x.fecha, concepto: x.concepto, importe, tipo: 'interes' });
            }
            serie.push(Math.round(saldo * 100) / 100);
        }

        let minimo = serie[0];
        let idxMin = 0;
        let idxNegativo = -1;
        serie.forEach((v, d) => {
            if (v < minimo) {
                minimo = v;
                idxMin = d;
            }
            if (idxNegativo < 0 && v < 0) idxNegativo = d;
        });
        const diaN = (d: number) => new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + d);

        return {
            cuentaId: cuenta.id,
            nombre: cuenta.nombre,
            saldoActual: cuenta.saldo || 0,
            saldoFinal: serie[serie.length - 1],
            minimo,
            fechaMinimo: diaN(idxMin),
            primerNegativo: idxNegativo >= 0 ? diaN(idxNegativo) : null,
            serie,
            movimientos: movimientos.sort((a, b) => a.fecha.getTime() - b.fecha.getTime())
        };
    });
}
