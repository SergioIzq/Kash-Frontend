import { ChangeDetectionStrategy, Component, DestroyRef, inject, output, signal } from '@angular/core';
import { PanelSkeletonComponent } from '@/shared/components/panel-skeleton.component';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { SelectModule } from 'primeng/select';
import { DialogModule } from 'primeng/dialog';
import { TooltipModule } from 'primeng/tooltip';
import { MessageService } from 'primeng/api';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, firstValueFrom, timer } from 'rxjs';
import { BancaService, BancoDisponible, ConexionBancaria, ConfiguracionBanca, CuentaBancaria, SincronizacionBancaria } from '@/core/services/api/banca.service';
import { CuentaService } from '@/core/services/api/cuenta.service';
import { HideAmountPipe } from '@/shared/pipes/hide-amount.pipe';
import { AvisoService } from '@/core/services/aviso.service';

/** Diferencia a partir de la cual el saldo de Kash y el del banco "no cuadran". */
const TOLERANCIA = 0.01;
const COOLDOWN_SINCRONIZACION_MS = 15 * 60 * 1000;

/** Cuentas: bancos conectados por open banking, saldo real frente al de Kash y alta de nuevas conexiones. */
@Component({
    selector: 'app-bancos-conectados',
    standalone: true,
    imports: [PanelSkeletonComponent, CommonModule, FormsModule, RouterModule, ButtonModule, SelectModule, DialogModule, TooltipModule, HideAmountPipe],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <div class="kash-bancos mb-4">
            <div class="flex items-center justify-between gap-2 mb-3">
                <h5 class="m-0 font-semibold text-lg flex items-center gap-2"><i class="pi pi-building-columns text-primary"></i> Bancos conectados</h5>
                @if (config()?.configurada) {
                    <p-button label="Conectar banco" icon="pi pi-link" size="small" (onClick)="abrirDialogo()" />
                }
            </div>

            @if (cargando()) {
                <app-panel-skeleton tipo="filas" [filas]="2" etiqueta="Cargando bancos conectados" />
            } @else if (!config()?.configurada) {
                <div class="text-sm text-600 flex flex-wrap items-center gap-2">
                    Lee el saldo y los movimientos de tu banco automáticamente.
                    <a routerLink="/auth/my-profile" class="text-primary font-medium">Configúralo en Mi perfil →</a>
                </div>
            } @else if (!conexiones().length) {
                <div class="text-sm text-600">Aún no has conectado ningún banco.</div>
            } @else {
                @for (c of conexiones(); track c.id) {
                    <div class="kash-banco">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <div class="flex items-center gap-2">
                                <strong>{{ c.banco }}</strong>
                                <span class="kash-estado" [attr.data-estado]="c.estado">{{ textoEstado(c) }}</span>
                            </div>
                            <div class="flex items-center gap-1">
                                <span class="text-xs text-500 mr-2">
                                    @if (c.ultimaSincronizacion) { Actualizado {{ c.ultimaSincronizacion | date: 'd MMM, HH:mm' }} }
                                </span>
                                @if (c.estado === 'caduca_pronto' || c.estado === 'caducada') {
                                    <p-button label="Renovar permiso" icon="pi pi-refresh" size="small" [outlined]="true" (onClick)="conectar(c.banco)" />
                                } @else {
                                    <p-button icon="pi pi-sync" severity="secondary" [text]="true" [rounded]="true" size="small" ariaLabel="Sincronizar ahora" pTooltip="Sincronizar ahora" [loading]="trabajosActivos().has(c.id) && !seguimientosPausados().has(c.id)" [disabled]="trabajosActivos().has(c.id) || enCooldown(c.id)" (onClick)="sincronizar(c)" />
                                }
                                <p-button icon="pi pi-times" severity="secondary" [text]="true" [rounded]="true" size="small" ariaLabel="Desconectar banco" pTooltip="Desconectar" (onClick)="desconectar(c)" />
                            </div>
                        </div>
                        @if (trabajosActivos().has(c.id)) {
                            @if (seguimientosPausados().has(c.id)) {
                                <div class="flex flex-wrap items-center gap-2 mt-1">
                                    <small class="text-500">El banco sigue procesando. Pausamos las consultas automáticas; el estado no se ha perdido.</small>
                                    <p-button label="Comprobar estado" icon="pi pi-refresh" [text]="true" size="small" (onClick)="reanudarSincronizacion(c)" />
                                </div>
                            } @else {
                                <small class="text-500 block mt-1">Sincronizando saldos y movimientos…</small>
                            }
                        }
                        @if (enCooldown(c.id)) {
                            <small class="text-500 block mt-1">Podrás volver a sincronizar a las {{ cooldowns()[c.id] | date: 'HH:mm' }}.</small>
                        }
                        @if (erroresSincronizacion()[c.id]; as error) {
                            <small class="text-red-500 block mt-1">{{ error }}</small>
                        }
                        @if (c.error) {
                            <small class="text-red-500 block mt-1">{{ c.error }}</small>
                        }

                        @for (cb of c.cuentas; track cb.cuentaBancoId) {
                            <div class="kash-banco-cuenta">
                                <div class="min-w-0">
                                    <div class="font-medium truncate">{{ cb.nombre }}</div>
                                    <div class="text-xs text-500">{{ cb.ibanEnmascarado }}</div>
                                </div>
                                <div class="text-right">
                                    <div class="text-xs text-500">Banco</div>
                                    <div class="font-semibold">{{ cb.saldoBanco | hideAmount: 'currency' }}</div>
                                </div>
                                <div>
                                    <p-select [options]="cuentasKash()" optionLabel="nombre" optionValue="id" [ngModel]="cb.cuentaKashId" (ngModelChange)="vincular(cb, $event)" [showClear]="true" placeholder="Vincular con…" styleClass="w-full" appendTo="body" size="small" />
                                </div>
                                <div class="text-right">
                                    @if (cb.cuentaKashId && cb.saldoKash != null && cb.saldoBanco != null) {
                                        @if (cuadra(cb)) {
                                            <span class="kash-dash-ok text-sm justify-end"><i class="pi pi-check-circle"></i> Cuadra</span>
                                        } @else {
                                            @if (!cb.saldoFijado) {
                                                <div class="text-xs text-500 mb-1">Tu saldo en Kash no coincide con el del banco</div>
                                                <p-button label="Usar el del banco" size="small" [text]="true" [loading]="ajustando() === cb.cuentaBancoId" (onClick)="usarSaldoBanco(cb)" pTooltip="Pone en Kash el saldo real del banco, sin crear movimientos" />
                                            }
                                            <button type="button" class="kash-descuadre" (click)="conciliar.emit({ cuentaKashId: cb.cuentaKashId, saldoBanco: cb.saldoBanco, cuentaBancoId: cb.cuentaBancoId })" pTooltip="Revisar y ajustar en Kash">
                                                {{ cb.saldoBanco - cb.saldoKash > 0 ? '+' : '' }}{{ cb.saldoBanco - cb.saldoKash | hideAmount: 'currency' }}
                                            </button>
                                        }
                                    } @else if (!cb.cuentaKashId) {
                                        <span class="text-xs text-500">Sin vincular: sus movimientos no se importan. Al vincularla, Kash toma su saldo real del banco.</span>
                                    }
                                </div>
                            </div>
                        }
                    </div>
                }
                <a routerLink="/movimientos/banco" class="text-primary text-sm font-medium inline-flex items-center gap-1 mt-1"><i class="pi pi-inbox"></i> Revisar movimientos nuevos del banco</a>
            }
        </div>

        <p-dialog header="Conectar banco" [visible]="dialogo()" (visibleChange)="dialogo.set($event)" [modal]="true" [style]="{ width: '28rem', maxWidth: '95vw' }">
            <p class="text-sm text-600 mt-0">Te llevaremos a la web de tu banco para que autorices el acceso de <strong>solo lectura</strong>. Después volverás a Kash.</p>
            <p-select [options]="bancos()" optionLabel="nombre" optionValue="nombre" [(ngModel)]="bancoElegido" [filter]="true" filterBy="nombre" placeholder="Elige tu banco" styleClass="w-full" appendTo="body" [loading]="cargandoBancos()" />
            <ng-template #footer>
                <p-button label="Cancelar" severity="secondary" [text]="true" (onClick)="dialogo.set(false)" />
                <p-button label="Ir al banco" icon="pi pi-external-link" [disabled]="!bancoElegido" [loading]="redirigiendo()" (onClick)="conectar(bancoElegido!)" />
            </ng-template>
        </p-dialog>
    `
})
export class BancosConectadosComponent {
    private readonly banca = inject(BancaService);
    private readonly cuentaService = inject(CuentaService);
    private readonly messages = inject(MessageService);
    private readonly avisos = inject(AvisoService);
    private readonly destroyRef = inject(DestroyRef);

    /** Abre la conciliación de la cuenta de Kash con el saldo del banco ya relleno. */
    /** Se emite al poner el saldo del banco en una cuenta de Kash, para que la página recargue sus saldos. */
    readonly saldoAjustado = output<void>();
    ajustando = signal<string | null>(null);

    async usarSaldoBanco(cb: CuentaBancaria): Promise<void> {
        this.ajustando.set(cb.cuentaBancoId);
        try {
            await this.banca.ajustarSaldo(cb.cuentaBancoId);
            this.conexiones.set(await this.banca.conexiones());
            this.saldoAjustado.emit();
        } catch {
            // El interceptor HTTP ya muestra el error.
        } finally {
            this.ajustando.set(null);
        }
    }

    readonly conciliar = output<{ cuentaKashId: string; saldoBanco: number; cuentaBancoId: string }>();

    config = signal<ConfiguracionBanca | null>(null);
    conexiones = signal<ConexionBancaria[]>([]);
    cuentasKash = signal<{ id: string; nombre: string }[]>([]);
    cargando = signal(true);
    trabajosActivos = signal<Set<string>>(new Set());
    seguimientosPausados = signal<Set<string>>(new Set());
    erroresSincronizacion = signal<Record<string, string>>({});
    cooldowns = signal<Record<string, number>>({});
    private readonly seguimientos = new Set<string>();
    private readonly notificarAlCompletar = new Set<string>();

    dialogo = signal(false);
    bancos = signal<BancoDisponible[]>([]);
    cargandoBancos = signal(false);
    redirigiendo = signal(false);
    bancoElegido: string | null = null;

    constructor() {
        this.cargar();
    }

    async cargar(): Promise<void> {
        try {
            const config = await this.banca.configuracion();
            this.config.set(config);
            if (config.configurada) {
                const [conexiones, cuentas] = await Promise.all([this.banca.conexiones(), firstValueFrom(this.cuentaService.getCuentas(1, 1000))]);
                this.conexiones.set(conexiones);
                this.cuentasKash.set((cuentas.items ?? []).map((c) => ({ id: c.id, nombre: c.nombre })));
                conexiones.forEach((conexion) => this.reanudarSincronizacion(conexion));
            }
        } catch {
            // Backend sin estos endpoints todavía: la sección se queda en su estado inicial.
        } finally {
            this.cargando.set(false);
        }
    }

    textoEstado(c: ConexionBancaria): string {
        const dias = Math.max(0, Math.ceil((new Date(c.validaHasta).getTime() - Date.now()) / 86_400_000));
        return { activa: 'Activa', caduca_pronto: `Caduca en ${dias} días`, caducada: 'Permiso caducado', error: 'Error al sincronizar' }[c.estado];
    }

    cuadra(cb: CuentaBancaria): boolean {
        return Math.abs((cb.saldoBanco ?? 0) - (cb.saldoKash ?? 0)) < TOLERANCIA;
    }

    enCooldown(conexionId: string): boolean {
        return (this.cooldowns()[conexionId] ?? 0) > Date.now();
    }

    abrirDialogo(): void {
        this.dialogo.set(true);
        if (this.bancos().length) return;
        this.cargandoBancos.set(true);
        this.banca
            .bancos('ES')
            .then((b) => this.bancos.set(b))
            .catch(() => undefined)
            .finally(() => this.cargandoBancos.set(false));
    }

    /** Pide al backend la URL de autorización del banco y sale de Kash hacia ella; se vuelve a /cuentas/banco/retorno. */
    async conectar(banco: string): Promise<void> {
        this.redirigiendo.set(true);
        try {
            const { urlAutorizacion } = await this.banca.iniciarConexion(banco, 'ES');
            window.location.href = urlAutorizacion;
        } catch {
            this.redirigiendo.set(false);
        }
    }

    async sincronizar(c: ConexionBancaria): Promise<void> {
        if (this.trabajosActivos().has(c.id) || this.enCooldown(c.id)) return;
        this.erroresSincronizacion.update((errores) => {
            const siguientes = { ...errores };
            delete siguientes[c.id];
            return siguientes;
        });
        this.marcarTrabajoActivo(c.id, true);
        this.notificarAlCompletar.add(c.id);
        try {
            const estado = await this.banca.sincronizar(c.id);
            if (this.destroyRef.destroyed) return;
            this.recibirEstadoSincronizacion(c, estado, true);
        } catch (error) {
            if (this.destroyRef.destroyed) return;
            this.notificarAlCompletar.delete(c.id);
            this.marcarTrabajoActivo(c.id, false);
            const detalle = this.detalleError(error);
            this.erroresSincronizacion.update((errores) => ({ ...errores, [c.id]: detalle.mensaje }));
            if (detalle.status === 429 && detalle.codigo === 'Banca.SincronizacionReciente') {
                const hasta = Date.now() + COOLDOWN_SINCRONIZACION_MS;
                this.cooldowns.update((cooldowns) => ({ ...cooldowns, [c.id]: hasta }));
                timer(COOLDOWN_SINCRONIZACION_MS).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
                    this.cooldowns.update((cooldowns) => {
                        const siguientes = { ...cooldowns };
                        delete siguientes[c.id];
                        return siguientes;
                    });
                });
            }
        }
    }

    reanudarSincronizacion(c: ConexionBancaria): void {
        this.erroresSincronizacion.update((errores) => {
            const siguientes = { ...errores };
            delete siguientes[c.id];
            return siguientes;
        });
        this.banca.estadoSincronizacion(c.id).then((estado) => {
            if (!this.destroyRef.destroyed) this.recibirEstadoSincronizacion(c, estado, false);
        }).catch((error) => {
            if (!this.destroyRef.destroyed) {
                const detalle = this.detalleError(error);
                this.erroresSincronizacion.update((errores) => ({ ...errores, [c.id]: detalle.mensaje }));
            }
        });
    }

    private recibirEstadoSincronizacion(c: ConexionBancaria, estado: SincronizacionBancaria, notificar: boolean): void {
        if (estado.estado === 'pendiente' || estado.estado === 'en_curso') {
            this.marcarTrabajoActivo(c.id, true);
            this.marcarSeguimientoPausado(c.id, false);
            this.erroresSincronizacion.update((errores) => {
                const siguientes = { ...errores };
                delete siguientes[c.id];
                return siguientes;
            });
            if (this.seguimientos.has(c.id)) return;
            this.seguimientos.add(c.id);
            this.banca.vigilarSincronizacion(c.id).pipe(
                takeUntilDestroyed(this.destroyRef),
                finalize(() => this.seguimientos.delete(c.id))
            ).subscribe({
                next: (actualizado) => {
                    if (actualizado.estado === 'pendiente' || actualizado.estado === 'en_curso') return;
                    this.marcarTrabajoActivo(c.id, false);
                    this.marcarSeguimientoPausado(c.id, false);
                    if (actualizado.estado === 'completada') {
                        this.erroresSincronizacion.update((errores) => {
                            const siguientes = { ...errores };
                            delete siguientes[c.id];
                            return siguientes;
                        });
                        void this.refrescarTrasSincronizacion(c, actualizado, this.tomarNotificacion(c.id, notificar));
                    } else {
                        const mensaje = actualizado.error || 'No se pudo completar la sincronización.';
                        this.erroresSincronizacion.update((errores) => ({ ...errores, [c.id]: mensaje }));
                        if (this.tomarNotificacion(c.id, notificar)) this.messages.add({ severity: 'error', summary: c.banco, detail: mensaje });
                    }
                },
                error: (error: unknown) => {
                    this.marcarSeguimientoPausado(c.id, true);
                    const detalle = this.detalleError(error);
                    this.erroresSincronizacion.update((errores) => ({ ...errores, [c.id]: detalle.mensaje }));
                },
                complete: () => {
                    if (this.trabajosActivos().has(c.id)) this.marcarSeguimientoPausado(c.id, true);
                }
            });
            return;
        }

        if (estado.estado === 'completada') {
            this.marcarTrabajoActivo(c.id, false);
            this.marcarSeguimientoPausado(c.id, false);
            if (this.tomarNotificacion(c.id, notificar)) void this.refrescarTrasSincronizacion(c, estado, true);
        } else {
            this.marcarTrabajoActivo(c.id, false);
            this.marcarSeguimientoPausado(c.id, false);
            const mensaje = estado.error || 'No se pudo completar la sincronización.';
            this.erroresSincronizacion.update((errores) => ({ ...errores, [c.id]: mensaje }));
            if (this.tomarNotificacion(c.id, notificar)) this.messages.add({ severity: 'error', summary: c.banco, detail: mensaje });
        }
    }

    private tomarNotificacion(conexionId: string, notificar: boolean): boolean {
        const debeNotificar = notificar || this.notificarAlCompletar.has(conexionId);
        this.notificarAlCompletar.delete(conexionId);
        return debeNotificar;
    }

    private async refrescarTrasSincronizacion(c: ConexionBancaria, estado: SincronizacionBancaria, notificar: boolean): Promise<void> {
        try {
            this.conexiones.set(await this.banca.conexiones());
            if (notificar) {
                const nuevos = estado.nuevos;
                this.messages.add({
                    severity: nuevos ? 'success' : 'info',
                    summary: c.banco,
                    detail: nuevos ? `${nuevos} movimiento(s) nuevo(s) para revisar` : 'No hay movimientos nuevos'
                });
            }
        } catch (error) {
            const detalle = this.detalleError(error);
            this.erroresSincronizacion.update((errores) => ({ ...errores, [c.id]: detalle.mensaje }));
        }
    }

    private marcarTrabajoActivo(conexionId: string, activo: boolean): void {
        this.trabajosActivos.update((actuales) => {
            const siguientes = new Set(actuales);
            if (activo) siguientes.add(conexionId);
            else siguientes.delete(conexionId);
            return siguientes;
        });
    }

    private marcarSeguimientoPausado(conexionId: string, pausado: boolean): void {
        this.seguimientosPausados.update((actuales) => {
            const siguientes = new Set(actuales);
            if (pausado) siguientes.add(conexionId);
            else siguientes.delete(conexionId);
            return siguientes;
        });
    }

    private detalleError(error: unknown): { status: number | undefined; codigo: string | undefined; mensaje: string } {
        const err = error as {
            status?: number;
            userMessage?: string;
            message?: string;
            error?: { code?: string; error?: { code?: string; message?: string } };
        };
        return {
            status: err.status,
            codigo: err.error?.error?.code ?? err.error?.code,
            mensaje: err.userMessage || err.error?.error?.message || err.message || 'No se pudo iniciar o consultar la sincronización.'
        };
    }

    async vincular(cb: CuentaBancaria, cuentaKashId: string | null): Promise<void> {
        await this.banca.vincularCuenta(cb.cuentaBancoId, cuentaKashId ?? null);
        this.conexiones.set(await this.banca.conexiones());
    }

    desconectar(c: ConexionBancaria): void {
        this.avisos.confirmar({
            header: `Desconectar ${c.banco}`,
            message: 'Kash dejará de leer este banco y se borrarán sus movimientos pendientes de revisar. Los gastos e ingresos ya creados no se tocan.',
            icon: 'pi pi-exclamation-triangle',
            acceptLabel: 'Desconectar',
            rejectLabel: 'Cancelar',
            acceptButtonStyleClass: 'p-button-danger',
            accept: async () => {
                await this.banca.desconectar(c.id);
                this.conexiones.update((lista) => lista.filter((x) => x.id !== c.id));
            }
        });
    }
}
