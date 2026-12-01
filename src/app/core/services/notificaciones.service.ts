import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Result } from '@/core/models/common.model';
import { PlanificacionService } from './planificacion.service';
import { fechaIsoLocal } from '@/shared/utils/prevision.util';

export type TipoNotificacion = 'presupuesto' | 'programado' | 'saldo' | 'banco' | 'subida' | 'resumen';
export type SeveridadNotificacion = 'info' | 'warn' | 'danger';

export interface Notificacion {
    /** Determinista: la misma situación conserva el id (y su estado de leída); si cambia, avisa de nuevo. */
    id: string;
    tipo: TipoNotificacion;
    severidad: SeveridadNotificacion;
    titulo: string;
    mensaje: string;
    ruta: string;
}

const CLAVE_LEIDAS = 'kash_notificaciones_leidas';
const MAX_LEIDAS = 300;
const DIAS_PREVISION = 30;
const DIAS_AVISO_RESUMEN = 7;
/** Al volver a la pestaña, solo se recalcula si ha pasado este tiempo. */
const MINIMO_ENTRE_RECARGAS_MS = 15 * 60_000;
const ORDEN: Record<SeveridadNotificacion, number> = { danger: 0, warn: 1, info: 2 };
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/**
 * Avisos dentro de la app, calculados en el cliente con los datos que ya existen: presupuestos al 80/100 %,
 * cargos programados de hoy y mañana, cuentas que quedarían en negativo, movimientos del banco por revisar,
 * subidas de precio y el resumen del mes cerrado. Lo leído se guarda en este navegador.
 */
@Injectable({ providedIn: 'root' })
export class NotificacionesService {
    private readonly planificacion = inject(PlanificacionService);
    private readonly http = inject(HttpClient);

    readonly notificaciones = signal<Notificacion[]>([]);
    readonly cargando = signal(false);
    private readonly leidas = signal<Set<string>>(leerLeidas());
    private ultimaCarga = 0;
    private enCurso: Promise<void> | null = null;

    readonly noLeidas = computed(() => this.notificaciones().filter((n) => !this.leidas().has(n.id)).length);

    esLeida(id: string): boolean {
        return this.leidas().has(id);
    }

    marcarLeida(id: string): void {
        if (this.leidas().has(id)) return;
        this.guardarLeidas(new Set([...this.leidas(), id]));
    }

    marcarTodasLeidas(): void {
        this.guardarLeidas(new Set([...this.leidas(), ...this.notificaciones().map((n) => n.id)]));
    }

    /** Recalcula si han pasado más de 15 minutos desde la última vez (al volver a la pestaña). */
    refrescarSiCaducado(): void {
        if (Date.now() - this.ultimaCarga > MINIMO_ENTRE_RECARGAS_MS) this.refrescar();
    }

    refrescar(): Promise<void> {
        if (this.enCurso) return this.enCurso;
        this.cargando.set(true);
        this.planificacion.invalidar();
        this.enCurso = this.calcular()
            .then((lista) => {
                this.notificaciones.set(lista.sort((a, b) => ORDEN[a.severidad] - ORDEN[b.severidad]));
                this.ultimaCarga = Date.now();
                // Se olvidan las leídas que ya no existen, para no crecer sin límite.
                const vigentes = new Set(lista.map((n) => n.id));
                const leidas = [...this.leidas()].filter((id) => vigentes.has(id));
                if (leidas.length !== this.leidas().size) this.guardarLeidas(new Set(leidas));
            })
            .finally(() => {
                this.cargando.set(false);
                this.enCurso = null;
            });
        return this.enCurso;
    }

    limpiar(): void {
        this.notificaciones.set([]);
        this.ultimaCarga = 0;
    }

    private async calcular(): Promise<Notificacion[]> {
        // Cada fuente es independiente: si una falla, las demás siguen avisando.
        const fuentes = await Promise.allSettled([this.presupuestos(), this.programados(), this.saldos(), this.banco(), this.subidas()]);
        const lista = fuentes.flatMap((f) => (f.status === 'fulfilled' ? f.value : []));
        return [...lista, ...this.resumen()];
    }

    private async presupuestos(): Promise<Notificacion[]> {
        const mes = fechaIsoLocal(new Date()).slice(0, 7);
        return (await this.planificacion.resumenPresupuestos())
            .filter((e) => e.nivel === 'aviso' || e.nivel === 'superado')
            .map((e) => ({
                id: `pres:${e.categoriaId}:${mes}:${e.nivel}`,
                tipo: 'presupuesto' as const,
                severidad: e.nivel === 'superado' ? ('danger' as const) : ('warn' as const),
                titulo: e.nivel === 'superado' ? `Presupuesto superado: ${e.categoriaNombre}` : `${e.categoriaNombre} al ${Math.round((e.porcentaje ?? 0) * 100)} %`,
                mensaje: `Llevas ${euros(e.gastado)} de ${euros(e.limite ?? 0)} este mes.`,
                ruta: '/presupuestos'
            }));
    }

    private async programados(): Promise<Notificacion[]> {
        const hoy = fechaIsoLocal(new Date());
        return (await this.planificacion.proximosProgramados(1))
            .filter((m) => m.tipo === 'gasto')
            .map((m) => {
                const dia = fechaIsoLocal(m.fecha);
                return {
                    id: `prog:${m.concepto}:${dia}`,
                    tipo: 'programado' as const,
                    severidad: 'info' as const,
                    titulo: `${dia === hoy ? 'Hoy' : 'Mañana'} se cobra ${m.concepto}`,
                    mensaje: `Cargo programado de ${euros(m.importe)}.`,
                    ruta: '/gastos-programados'
                };
            });
    }

    private async saldos(): Promise<Notificacion[]> {
        return (await this.planificacion.previsionSaldos(DIAS_PREVISION))
            .filter((c) => c.primerNegativo)
            .map((c) => {
                const ya = c.saldoActual < 0;
                return {
                    id: `saldo:${c.cuentaId}:${fechaIsoLocal(c.primerNegativo!)}`,
                    tipo: 'saldo' as const,
                    severidad: 'danger' as const,
                    titulo: ya ? `${c.nombre} está en negativo` : `${c.nombre} quedaría en negativo`,
                    mensaje: ya
                        ? `Saldo actual ${euros(c.saldoActual)}.`
                        : `El ${c.primerNegativo!.toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}, con lo programado, bajaría a ${euros(c.minimo)}.`,
                    ruta: '/cuentas'
                };
            });
    }

    private async banco(): Promise<Notificacion[]> {
        // Sin aviso global de error: sin banco conectado este endpoint puede fallar y no debe molestar.
        const headers = new HttpHeaders({ 'X-Skip-Global-Error': '1' });
        const respuesta = await firstValueFrom(this.http.get<Result<unknown[]>>(`${environment.apiUrl}/banca/pendientes`, { headers }));
        const n = respuesta?.value?.length ?? 0;
        if (!n) return [];
        return [
            {
                id: `banco:${fechaIsoLocal(new Date())}:${n}`,
                tipo: 'banco',
                severidad: 'info',
                titulo: n === 1 ? '1 movimiento del banco por revisar' : `${n} movimientos del banco por revisar`,
                mensaje: 'Confírmalos para que cuenten en tus gastos e ingresos.',
                ruta: '/movimientos/banco'
            }
        ];
    }

    private async subidas(): Promise<Notificacion[]> {
        return (await this.planificacion.subidasDePrecio()).map((s) => ({
            id: `subida:${s.clave}`,
            tipo: 'subida' as const,
            severidad: 'warn' as const,
            titulo: `${s.conceptoNombre} ha subido de precio`,
            mensaje: `De ${euros(s.importeAnterior)} a ${euros(s.importeNuevo)} (+${Math.round(s.variacion * 100)} %).`,
            ruta: '/gastos-programados'
        }));
    }

    private resumen(): Notificacion[] {
        const hoy = new Date();
        if (hoy.getDate() > DIAS_AVISO_RESUMEN) return [];
        const anterior = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1);
        return [
            {
                id: `resumen:${fechaIsoLocal(anterior).slice(0, 7)}`,
                tipo: 'resumen',
                severidad: 'info',
                titulo: `Tu resumen de ${MESES[anterior.getMonth()]} está listo`,
                mensaje: 'En qué gastaste más, cuánto ahorraste y cómo fueron tus presupuestos.',
                ruta: '/resumen-mensual'
            }
        ];
    }

    private guardarLeidas(leidas: Set<string>): void {
        const lista = [...leidas].slice(-MAX_LEIDAS);
        this.leidas.set(new Set(lista));
        try {
            localStorage.setItem(CLAVE_LEIDAS, JSON.stringify(lista));
        } catch {
            // Sin almacenamiento: el estado de leídas dura lo que la visita.
        }
    }
}

function leerLeidas(): Set<string> {
    try {
        return new Set(JSON.parse(localStorage.getItem(CLAVE_LEIDAS) ?? '[]'));
    } catch {
        return new Set();
    }
}

function euros(v: number): string {
    return `${v.toLocaleString('es-ES', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} €`;
}
