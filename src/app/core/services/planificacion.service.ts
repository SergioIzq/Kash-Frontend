import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Gasto } from '@/core/models';
import { GastoService } from '@/core/services/api/gasto.service';
import { CuentaService } from '@/core/services/api/cuenta.service';
import { GastoProgramadoService } from '@/core/services/api/gasto-programado.service';
import { IngresoProgramadoService } from '@/core/services/api/ingreso-programado.service';
import { PresupuestoCategoria, PresupuestoService } from '@/core/services/api/presupuesto.service';
import { TraspasoProgramadoService } from '@/core/services/api/traspaso-programado.service';
import { BandejaBancoService } from '@/core/services/bandeja-banco.service';
import { detectarGastosRecurrentes, detectarSubidasPrecio, SubidaPrecio, SugerenciaRecurrente } from '@/shared/utils/recurrentes.util';
import { ProyeccionCuenta, proyectarSaldos } from '@/shared/utils/prevision-saldo.util';
import { esCategoriaInversion, fechaIsoLocal, finDeMes, inicioDeMes, ocurrenciasEnRango } from '@/shared/utils/prevision.util';

export type NivelPresupuesto = 'ok' | 'aviso' | 'superado' | 'sin-limite';

export interface EstadoPresupuesto {
    categoriaId: string;
    categoriaNombre: string;
    presupuestoId: string | null;
    limite: number | null;
    gastado: number;
    /** Parte de lo gastado que viene del banco y aún está por revisar (ya incluida en gastado). */
    provisional: number;
    /** Porcentaje gastado del límite (null si la categoría no tiene límite). */
    porcentaje: number | null;
    nivel: NivelPresupuesto;
}

export interface MovimientoPrevisto {
    fecha: Date;
    tipo: 'gasto' | 'ingreso';
    concepto: string;
    importe: number;
    /** Compra/venta de inversiones: mueve el saldo de la cuenta, pero no es gasto ni ingreso. */
    inversion?: boolean;
}

export interface PrevisionMes {
    saldoActual: number;
    ingresosPrevistos: number;
    gastosPrevistos: number;
    saldoPrevisto: number;
    movimientos: MovimientoPrevisto[];
}

export interface VariacionCategoria {
    categoriaNombre: string;
    actual: number;
    media: number;
    variacion: number;
}

export interface ResumenMensual {
    totalMes: number;
    mediaMismoPeriodo: number;
    /** Variación frente a la media de los mismos días de los 3 meses anteriores (0,12 = +12 %). */
    variacion: number | null;
    subidas: VariacionCategoria[];
    mayores: { concepto: string; importe: number; fecha: string }[];
}

const UMBRAL_AVISO = 0.8;
const MESES_COMPARACION = 3;
const SUBIDA_MINIMA_PORCENTAJE = 0.15;
const SUBIDA_MINIMA_EUROS = 20;
const VIGENCIA_CACHE_MS = 60_000;
const MESES_HISTORIAL_RECURRENTES = 4;
const MESES_HISTORIAL_SUBIDAS = 6;
const LIMITE_FILAS = 1000;

/**
 * Presupuestos del mes, detección de gastos recurrentes y previsión de saldo, calculados
 * en el cliente con los endpoints existentes (gastos por periodo, programados, cuentas).
 * Guarda los resultados un minuto para que dashboard y formularios no repitan peticiones.
 */
@Injectable({ providedIn: 'root' })
export class PlanificacionService {
    private readonly gastoService = inject(GastoService);
    private readonly cuentaService = inject(CuentaService);
    private readonly gastoProgramadoService = inject(GastoProgramadoService);
    private readonly ingresoProgramadoService = inject(IngresoProgramadoService);
    private readonly presupuestoService = inject(PresupuestoService);
    private readonly traspasoProgramadoService = inject(TraspasoProgramadoService);
    private readonly bandeja = inject(BandejaBancoService);

    private cachePresupuestos: { hasta: number; datos: Promise<EstadoPresupuesto[]> } | null = null;

    /** Tras crear/editar gastos o presupuestos, para que el siguiente cálculo sea fresco. */
    invalidar(): void {
        this.cachePresupuestos = null;
    }

    resumenPresupuestos(): Promise<EstadoPresupuesto[]> {
        if (!this.cachePresupuestos || this.cachePresupuestos.hasta < Date.now()) {
            const datos = this.calcularPresupuestos();
            this.cachePresupuestos = { hasta: Date.now() + VIGENCIA_CACHE_MS, datos };
            datos.catch(() => (this.cachePresupuestos = null));
        }
        return this.cachePresupuestos.datos;
    }

    async estadoCategoria(categoriaId: string): Promise<EstadoPresupuesto | null> {
        const resumen = await this.resumenPresupuestos();
        return resumen.find((e) => e.categoriaId === categoriaId && e.limite != null) ?? null;
    }

    async guardarPresupuesto(estado: Pick<EstadoPresupuesto, 'categoriaId' | 'presupuestoId'>, importe: number | null): Promise<void> {
        if (!importe || importe <= 0) {
            if (estado.presupuestoId) await firstValueFrom(this.presupuestoService.delete(estado.presupuestoId));
        } else if (estado.presupuestoId) {
            await firstValueFrom(this.presupuestoService.update(estado.presupuestoId, importe));
        } else {
            await firstValueFrom(this.presupuestoService.create(estado.categoriaId, importe));
        }
        this.invalidar();
    }

    async sugerenciasRecurrentes(): Promise<SugerenciaRecurrente[]> {
        const hoy = new Date();
        const desde = new Date(hoy.getFullYear(), hoy.getMonth() - (MESES_HISTORIAL_RECURRENTES - 1), 1);
        const [gastos, programados] = await Promise.all([
            this.gastosEntre(desde, hoy),
            firstValueFrom(this.gastoProgramadoService.getGastosProgramados(1, LIMITE_FILAS)).then((p) => p.items ?? [])
        ]);
        return detectarGastosRecurrentes(gastos, programados, hoy);
    }

    /** Suscripciones y recibos mensuales cuyo último cobro ha subido respecto a los anteriores. */
    async subidasDePrecio(): Promise<SubidaPrecio[]> {
        const hoy = new Date();
        const desde = new Date(hoy.getFullYear(), hoy.getMonth() - (MESES_HISTORIAL_SUBIDAS - 1), 1);
        const [gastos, programados] = await Promise.all([
            this.gastosEntre(desde, hoy),
            firstValueFrom(this.gastoProgramadoService.getGastosProgramados(1, LIMITE_FILAS)).then((p) => p.items ?? [])
        ]);
        return detectarSubidasPrecio(gastos, programados, hoy);
    }

    /** Saldo previsto de cada cuenta en los próximos `dias`, solo con lo programado. */
    async previsionSaldos(dias: number): Promise<ProyeccionCuenta[]> {
        const [cuentas, gastos, ingresos, traspasos] = await Promise.all([
            firstValueFrom(this.cuentaService.getCuentas(1, LIMITE_FILAS)).then((p) => p.items ?? []),
            firstValueFrom(this.gastoProgramadoService.getGastosProgramados(1, LIMITE_FILAS)).then((p) => p.items ?? []),
            firstValueFrom(this.ingresoProgramadoService.getIngresosProgramados(1, LIMITE_FILAS)).then((p) => p.items ?? []),
            firstValueFrom(this.traspasoProgramadoService.getTraspasosProgramados(1, LIMITE_FILAS)).then((p) => p.items ?? [])
        ]);
        return proyectarSaldos(cuentas, gastos, ingresos, traspasos, dias);
    }

    /**
     * Compara lo gastado este mes hasta hoy con los mismos días de los 3 meses anteriores
     * (comparar con meses completos haría que a principio de mes todo pareciera bajar).
     */
    async resumenMensual(): Promise<ResumenMensual> {
        const hoy = new Date();
        const diaHoy = hoy.getDate();
        const desde = new Date(hoy.getFullYear(), hoy.getMonth() - MESES_COMPARACION, 1);
        const gastos = (await this.gastosEntre(desde, hoy)).filter((g) => !esCategoriaInversion(g.categoriaNombre));

        const mesDe = (fecha: string) => fecha.slice(0, 7);
        const mesActual = fechaIsoLocal(hoy).slice(0, 7);
        const delMes = gastos.filter((g) => mesDe(g.fecha) === mesActual);
        const anteriores = gastos.filter((g) => mesDe(g.fecha) !== mesActual && Number(g.fecha.slice(8, 10)) <= diaHoy);

        const sumaPor = (lista: Gasto[]) => {
            const mapa = new Map<string, number>();
            for (const g of lista) mapa.set(g.categoriaNombre || 'Sin categoría', (mapa.get(g.categoriaNombre || 'Sin categoría') ?? 0) + g.importe);
            return mapa;
        };
        const actualPorCategoria = sumaPor(delMes);
        const anteriorPorCategoria = sumaPor(anteriores);

        const subidas: VariacionCategoria[] = [];
        for (const [categoriaNombre, actual] of actualPorCategoria) {
            const media = (anteriorPorCategoria.get(categoriaNombre) ?? 0) / MESES_COMPARACION;
            if (media > 0 && actual - media >= SUBIDA_MINIMA_EUROS && (actual - media) / media >= SUBIDA_MINIMA_PORCENTAJE) {
                subidas.push({ categoriaNombre, actual, media, variacion: (actual - media) / media });
            }
        }

        const totalMes = delMes.reduce((t, g) => t + g.importe, 0);
        const mediaMismoPeriodo = anteriores.reduce((t, g) => t + g.importe, 0) / MESES_COMPARACION;
        return {
            totalMes,
            mediaMismoPeriodo,
            variacion: mediaMismoPeriodo > 0 ? (totalMes - mediaMismoPeriodo) / mediaMismoPeriodo : null,
            subidas: subidas.sort((a, b) => b.actual - b.media - (a.actual - a.media)).slice(0, 3),
            mayores: [...delMes]
                .sort((a, b) => b.importe - a.importe)
                .slice(0, 3)
                .map((g) => ({ concepto: g.conceptoNombre, importe: g.importe, fecha: g.fecha }))
        };
    }

    /** Gastos e ingresos programados que se ejecutarán en los próximos días (avisos). */
    async proximosProgramados(dias = 7): Promise<MovimientoPrevisto[]> {
        const ahora = new Date();
        const hasta = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() + dias, 23, 59, 59);
        return this.movimientosProgramados(ahora, hasta);
    }

    /** Saldo de todas las cuentas más lo que queda por cobrar/pagar de programados este mes. */
    async previsionFinDeMes(): Promise<PrevisionMes> {
        const ahora = new Date();
        const hasta = finDeMes(ahora);
        const [cuentas, movimientos] = await Promise.all([
            firstValueFrom(this.cuentaService.getCuentas(1, LIMITE_FILAS)).then((p) => p.items ?? []),
            this.movimientosProgramados(ahora, hasta)
        ]);

        const saldoActual = cuentas.reduce((total, c) => total + (c.saldo || 0), 0);
        const suma = (tipo: 'gasto' | 'ingreso', soloConsumo: boolean) =>
            movimientos.filter((m) => m.tipo === tipo && !(soloConsumo && m.inversion)).reduce((t, m) => t + m.importe, 0);
        // El saldo previsto cuenta todo lo que entra y sale de las cuentas; los previstos (margen del mes) no
        // cuentan las inversiones, igual que el dashboard no las cuenta una vez ejecutadas.
        const saldoPrevisto = saldoActual + suma('ingreso', false) - suma('gasto', false);
        return { saldoActual, ingresosPrevistos: suma('ingreso', true), gastosPrevistos: suma('gasto', true), saldoPrevisto, movimientos };
    }

    private async movimientosProgramados(desde: Date, hasta: Date): Promise<MovimientoPrevisto[]> {
        const ahora = desde;
        const [gastosProg, ingresosProg] = await Promise.all([
            firstValueFrom(this.gastoProgramadoService.getGastosProgramados(1, LIMITE_FILAS)).then((p) => p.items ?? []),
            firstValueFrom(this.ingresoProgramadoService.getIngresosProgramados(1, LIMITE_FILAS)).then((p) => p.items ?? [])
        ]);

        const movimientos: MovimientoPrevisto[] = [];
        for (const g of gastosProg.filter((x) => x.activo)) {
            for (const fecha of ocurrenciasEnRango(g.fechaEjecucion, g.frecuencia, ahora, hasta)) {
                movimientos.push({ fecha, tipo: 'gasto', concepto: g.conceptoNombre || g.descripcion || 'Gasto programado', importe: g.importe, inversion: esCategoriaInversion(g.categoriaNombre) });
            }
        }
        for (const i of ingresosProg.filter((x) => x.activo)) {
            for (const fecha of ocurrenciasEnRango(i.fechaEjecucion, i.frecuencia, ahora, hasta)) {
                movimientos.push({ fecha, tipo: 'ingreso', concepto: i.conceptoNombre || i.descripcion || 'Ingreso programado', importe: i.importe, inversion: esCategoriaInversion(i.categoriaNombre) });
            }
        }
        return movimientos.sort((a, b) => a.fecha.getTime() - b.fecha.getTime());
    }

    private async calcularPresupuestos(): Promise<EstadoPresupuesto[]> {
        const ahora = new Date();
        const [gastos, presupuestos] = await Promise.all([
            this.gastosEntre(inicioDeMes(ahora), finDeMes(ahora)),
            firstValueFrom(this.presupuestoService.getAll()),
            this.bandeja.cargar().catch(() => undefined)
        ]);

        const porCategoria = new Map<string, { nombre: string; gastado: number }>();
        for (const g of gastos) {
            if (!g.categoriaId) continue;
            const actual = porCategoria.get(g.categoriaId) ?? { nombre: g.categoriaNombre, gastado: 0 };
            actual.gastado += g.importe;
            porCategoria.set(g.categoriaId, actual);
        }

        // Lo que está en la bandeja del banco cuenta ya, con la categoría que propone Kash.
        // ponytail: se cruza por nombre; una categoría propuesta que aún no existe no suma en ningún presupuesto.
        const idPorNombre = new Map<string, string>();
        for (const p of presupuestos) idPorNombre.set(p.categoriaNombre.toLowerCase(), p.categoriaId);
        for (const [id, c] of porCategoria) idPorNombre.set(c.nombre.toLowerCase(), id);
        const provisionalPorId = new Map<string, number>();
        for (const [nombre, importe] of this.bandeja.totales(inicioDeMes(ahora), finDeMes(ahora)).gastosPorCategoria) {
            const id = idPorNombre.get(nombre);
            if (!id) continue;
            provisionalPorId.set(id, (provisionalPorId.get(id) ?? 0) + importe);
            const actual = porCategoria.get(id) ?? { nombre: presupuestos.find((p) => p.categoriaId === id)?.categoriaNombre ?? nombre, gastado: 0 };
            actual.gastado += importe;
            porCategoria.set(id, actual);
        }

        const estados: EstadoPresupuesto[] = presupuestos.map((p: PresupuestoCategoria) => {
            const gastado = porCategoria.get(p.categoriaId)?.gastado ?? 0;
            porCategoria.delete(p.categoriaId);
            const porcentaje = gastado / p.importeMensual;
            return {
                categoriaId: p.categoriaId,
                categoriaNombre: p.categoriaNombre,
                presupuestoId: p.id,
                limite: p.importeMensual,
                gastado,
                provisional: provisionalPorId.get(p.categoriaId) ?? 0,
                porcentaje,
                nivel: porcentaje >= 1 ? 'superado' : porcentaje >= UMBRAL_AVISO ? 'aviso' : 'ok'
            };
        });

        // Categorías con gasto este mes pero sin límite: se listan para poder ponérselo.
        for (const [categoriaId, { nombre, gastado }] of porCategoria) {
            estados.push({ categoriaId, categoriaNombre: nombre, presupuestoId: null, limite: null, gastado, provisional: provisionalPorId.get(categoriaId) ?? 0, porcentaje: null, nivel: 'sin-limite' });
        }

        const orden: Record<NivelPresupuesto, number> = { superado: 0, aviso: 1, ok: 2, 'sin-limite': 3 };
        return estados.sort((a, b) => orden[a.nivel] - orden[b.nivel] || (b.porcentaje ?? 0) - (a.porcentaje ?? 0) || b.gastado - a.gastado);
    }

    private async gastosEntre(desde: Date, hasta: Date): Promise<Gasto[]> {
        const respuesta = await firstValueFrom(this.gastoService.getGastosPorPeriodo(fechaIsoLocal(desde), fechaIsoLocal(hasta)));
        return respuesta.pagina?.items ?? [];
    }
}
