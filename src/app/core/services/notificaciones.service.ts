import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Result } from '@/core/models/common.model';
import { DashboardCompleto, MovimientoProgramado } from '@/core/models/dashboard.model';
import { estadosPresupuesto } from './planificacion.service';
import { BandejaBancoService } from './bandeja-banco.service';
import { fechaIsoLocal, finDeMes, inicioDeMes } from '@/shared/utils/prevision.util';

/** Respuesta de GET /notificaciones: los avisos ya calculados en el servidor. */
interface DatosNotificaciones {
    presupuestos: DashboardCompleto['presupuestos'];
    gastadoMes: DashboardCompleto['gastadoMes'];
    /** Cargos de gastos programados de hoy (desde las 00:00) y mañana. */
    cargos: MovimientoProgramado[];
    /** Cuentas que quedan en negativo con lo programado en los próximos 30 días. */
    saldos: { cuentaId: string; nombre: string; saldoActual: number; minimo: number; primerNegativo: string }[];
    subidas: { clave: string; conceptoNombre: string; importeAnterior: number; importeNuevo: number; variacion: number }[];
}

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
const CLAVE_DESCARTADAS = 'kash_notificaciones_descartadas';
/** Leídas y descartadas en el servidor, compartidas entre los dispositivos del usuario. */
const API_ESTADO = `${environment.apiUrl}/notificaciones/estado`;
const MAX_LEIDAS = 300;
const DIAS_AVISO_RESUMEN = 7;
/** Al volver a la pestaña, solo se recalcula si ha pasado este tiempo. */
const MINIMO_ENTRE_RECARGAS_MS = 15 * 60_000;
const ORDEN: Record<SeveridadNotificacion, number> = { danger: 0, warn: 1, info: 2 };
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/**
 * Avisos dentro de la app (los datos los calcula GET /notificaciones en el servidor): presupuestos al 80/100 %,
 * cargos programados de hoy y mañana, cuentas que quedarían en negativo, movimientos del banco por revisar,
 * subidas de precio y el resumen del mes cerrado. Lo leído se guarda en este navegador.
 */
@Injectable({ providedIn: 'root' })
export class NotificacionesService {
    private readonly http = inject(HttpClient);
    private readonly bandeja = inject(BandejaBancoService);

    /** Todas las calculadas; la campana enseña solo las no descartadas (`notificaciones`). */
    private readonly todas = signal<Notificacion[]>([]);
    readonly cargando = signal(false);
    private readonly leidas = signal<Set<string>>(leerIds(CLAVE_LEIDAS));
    /**
     * Descartadas por el usuario: no vuelven a salir. Como el id depende de la situación (mes, nivel, día…), si la
     * situación cambia (p. ej. el presupuesto pasa del 80 % al 100 %) es otro aviso y sí aparece.
     */
    private readonly descartadas = signal<Set<string>>(leerIds(CLAVE_DESCARTADAS));

    readonly notificaciones = computed(() => this.todas().filter((n) => !this.descartadas().has(n.id)));
    readonly hayLeidas = computed(() => this.notificaciones().some((n) => this.leidas().has(n.id)));
    private ultimaCarga = 0;
    private enCurso: Promise<void> | null = null;

    readonly noLeidas = computed(() => this.notificaciones().filter((n) => !this.leidas().has(n.id)).length);

    esLeida(id: string): boolean {
        return this.leidas().has(id);
    }

    marcarLeida(id: string): void {
        if (this.leidas().has(id)) return;
        this.guardarLeidas(new Set([...this.leidas(), id]));
        this.enviar('leidas', [id]);
    }

    marcarTodasLeidas(): void {
        const nuevas = this.notificaciones().filter((n) => !this.leidas().has(n.id)).map((n) => n.id);
        if (!nuevas.length) return;
        this.guardarLeidas(new Set([...this.leidas(), ...nuevas]));
        this.enviar('leidas', nuevas);
    }

    /** Quita el aviso de la lista (y cuenta como leído) en todos los dispositivos. */
    descartar(id: string): void {
        this.guardarLeidas(new Set([...this.leidas(), id]));
        this.guardarDescartadas(new Set([...this.descartadas(), id]));
        this.enviar('descartadas', [id]);
    }

    /** Quita de la lista todo lo ya leído, dejando solo lo pendiente. */
    descartarLeidas(): void {
        const leidas = this.notificaciones().filter((n) => this.leidas().has(n.id)).map((n) => n.id);
        if (!leidas.length) return;
        this.guardarDescartadas(new Set([...this.descartadas(), ...leidas]));
        this.enviar('descartadas', leidas);
    }

    /** Recalcula si han pasado más de 15 minutos desde la última vez (al volver a la pestaña). */
    refrescarSiCaducado(): void {
        if (Date.now() - this.ultimaCarga > MINIMO_ENTRE_RECARGAS_MS) this.refrescar();
    }

    /** Sin `forzar` reutiliza la bandeja del banco si se acaba de cargar; el botón de actualizar la relee. */
    refrescar(forzar = false): Promise<void> {
        if (this.enCurso) return this.enCurso;
        this.cargando.set(true);
        this.enCurso = Promise.all([this.calcular(forzar), this.pedirEstado()])
            .then(([lista, servidor]) => {
                this.todas.set(lista.sort((a, b) => ORDEN[a.severidad] - ORDEN[b.severidad]));
                this.ultimaCarga = Date.now();
                const vigentes = new Set(lista.map((n) => n.id));
                this.guardarLeidas(this.combinar('leidas', this.leidas(), servidor?.leidas, vigentes));
                this.guardarDescartadas(this.combinar('descartadas', this.descartadas(), servidor?.descartadas, vigentes));
            })
            .finally(() => {
                this.cargando.set(false);
                this.enCurso = null;
            });
        return this.enCurso;
    }

    /** Al cerrar sesión: el estado de leídas/descartadas es de esa cuenta (en el servidor sigue guardado). */
    limpiar(cerrandoSesion = false): void {
        this.todas.set([]);
        this.ultimaCarga = 0;
        if (!cerrandoSesion) return;
        this.guardarLeidas(new Set());
        this.guardarDescartadas(new Set());
    }

    /**
     * Une lo de este navegador con lo del servidor, quedándose solo con los avisos que existen ahora (para no crecer
     * sin límite). Lo que solo estaba aquí (hecho sin conexión, o de antes de sincronizar) se sube al servidor.
     */
    private combinar(tipo: 'leidas' | 'descartadas', local: Set<string>, servidor: string[] | undefined, vigentes: Set<string>): Set<string> {
        const aqui = [...local].filter((id) => vigentes.has(id));
        if (!servidor) return new Set(aqui);
        const remoto = new Set(servidor.filter((id) => vigentes.has(id)));
        const pendientes = aqui.filter((id) => !remoto.has(id));
        if (pendientes.length) this.enviar(tipo, pendientes);
        return new Set([...aqui, ...remoto]);
    }

    /** null si falla: se sigue con lo guardado en este navegador. */
    private async pedirEstado(): Promise<{ leidas: string[]; descartadas: string[] } | null> {
        try {
            return await firstValueFrom(this.http.get<{ leidas: string[]; descartadas: string[] }>(`${API_ESTADO}`));
        } catch {
            return null;
        }
    }

    /** Guarda en el servidor sin esperar; si falla, queda en este navegador y se sube en la siguiente recarga. */
    private enviar(tipo: 'leidas' | 'descartadas', claves: string[]): void {
        firstValueFrom(this.http.post(`${API_ESTADO}/${tipo}`, { claves })).catch(() => undefined);
    }

    private async calcular(forzar: boolean): Promise<Notificacion[]> {
        // Una petición con todo lo calculado en el servidor; la bandeja del banco ya la comparten menú y dashboard.
        // Si una de las dos falla, lo que sale de la otra sigue avisando.
        const [datos] = await Promise.allSettled([this.pedirDatos(), this.bandeja.cargar(forzar)]);
        const lista = [...this.banco()];
        if (datos.status === 'fulfilled') {
            const d = datos.value;
            lista.push(...this.presupuestos(d), ...this.programados(d), ...this.saldos(d), ...this.subidas(d));
        }
        return [...lista, ...this.resumen()];
    }

    private async pedirDatos(): Promise<DatosNotificaciones> {
        const params = new HttpParams().set('hoy', fechaIsoLocal(new Date()));
        return (await firstValueFrom(this.http.get<Result<DatosNotificaciones>>(`${environment.apiUrl}/notificaciones`, { params }))).value;
    }

    private presupuestos(d: DatosNotificaciones): Notificacion[] {
        const hoy = new Date();
        const mes = fechaIsoLocal(hoy).slice(0, 7);
        // Lo del banco por revisar cuenta ya en lo gastado, como en el dashboard y la página de presupuestos.
        return estadosPresupuesto(d.presupuestos, d.gastadoMes, this.bandeja.totales(inicioDeMes(hoy), finDeMes(hoy)).gastosPorCategoria)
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

    private programados(d: DatosNotificaciones): Notificacion[] {
        const hoy = fechaIsoLocal(new Date());
        const ahora = Date.now();
        // El servidor manda los de hoy desde las 00:00; los que ya han pasado no se avisan.
        return d.cargos
            .map((m) => ({ ...m, fecha: new Date(m.fecha) }))
            .filter((m) => m.fecha.getTime() > ahora)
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

    private saldos(d: DatosNotificaciones): Notificacion[] {
        return d.saldos
            .map((c) => ({ ...c, primerNegativo: new Date(c.primerNegativo) }))
            .map((c) => {
                const ya = c.saldoActual < 0;
                return {
                    id: `saldo:${c.cuentaId}:${fechaIsoLocal(c.primerNegativo)}`,
                    tipo: 'saldo' as const,
                    severidad: 'danger' as const,
                    titulo: ya ? `${c.nombre} está en negativo` : `${c.nombre} quedaría en negativo`,
                    mensaje: ya
                        ? `Saldo actual ${euros(c.saldoActual)}.`
                        : `El ${c.primerNegativo.toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}, con lo programado, bajaría a ${euros(c.minimo)}.`,
                    ruta: '/cuentas'
                };
            });
    }

    private banco(): Notificacion[] {
        const n = this.bandeja.porRevisar();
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

    private subidas(d: DatosNotificaciones): Notificacion[] {
        return d.subidas.map((s) => ({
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
        this.leidas.set(guardarIds(CLAVE_LEIDAS, leidas));
    }

    private guardarDescartadas(descartadas: Set<string>): void {
        this.descartadas.set(guardarIds(CLAVE_DESCARTADAS, descartadas));
    }
}

/** Se guardan en este navegador; sin almacenamiento (modo privado), duran lo que la visita. */
function leerIds(clave: string): Set<string> {
    try {
        return new Set(JSON.parse(localStorage.getItem(clave) ?? '[]'));
    } catch {
        return new Set();
    }
}

function guardarIds(clave: string, ids: Set<string>): Set<string> {
    const lista = [...ids].slice(-MAX_LEIDAS);
    try {
        localStorage.setItem(clave, JSON.stringify(lista));
    } catch {
        // sin almacenamiento
    }
    return new Set(lista);
}

function euros(v: number): string {
    return `${v.toLocaleString('es-ES', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} €`;
}
