import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { SelectModule } from 'primeng/select';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import { BancaService, ConexionBancaria, SincronizacionBancaria } from '@/core/services/api/banca.service';
import { CuentaService } from '@/core/services/api/cuenta.service';
import { HideAmountPipe } from '@/shared/pipes/hide-amount.pipe';

/**
 * Vuelta desde la web del banco (redirect URL de Enable Banking): completa la conexión con el `code`/`state`
 * recibidos y deja vincular cada cuenta del banco con una cuenta de Kash.
 */
@Component({
    selector: 'app-banco-retorno-page',
    standalone: true,
    imports: [CommonModule, FormsModule, RouterModule, ButtonModule, SelectModule, HideAmountPipe],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <div class="card max-w-3xl mx-auto">
            @if (estado() === 'conectando') {
                <div class="kash-empty">
                    <i class="pi pi-spin pi-spinner text-3xl text-primary"></i>
                    <p class="font-semibold m-0">Conectando con tu banco…</p>
                </div>
            } @else if (estado() === 'error') {
                <div class="kash-empty">
                    <div class="kash-empty-icon"><i class="pi pi-times"></i></div>
                    <p class="text-900 font-semibold text-lg m-0">No se pudo conectar el banco</p>
                    <p class="text-500 m-0">{{ error() }}</p>
                    <p-button label="Volver a Cuentas" icon="pi pi-arrow-left" routerLink="/cuentas" class="mt-2" />
                </div>
            } @else if (conexion(); as c) {
                <h2 class="text-xl font-bold mt-0 mb-1 flex items-center gap-2"><i class="pi pi-check-circle text-green-500"></i> {{ c.banco }} conectado</h2>
                <p class="text-600 mt-0 mb-4">Elige con qué cuenta de Kash se corresponde cada cuenta del banco. Solo se importarán los movimientos de las cuentas vinculadas.</p>

                @if (cargandoSincronizacion()) {
                    <div class="flex items-center gap-2 text-500 text-sm mb-3">
                        <i class="pi pi-spin pi-spinner"></i> Esperando la primera sincronización de saldos y movimientos…
                    </div>
                } @else if (errorConsultaSincronizacion()) {
                    <div class="text-red-500 text-sm mb-3" role="alert">
                        {{ errorConsultaSincronizacion() }}
                        <p-button label="Reintentar consulta" icon="pi pi-refresh" [text]="true" size="small" (onClick)="consultarSincronizacion()" />
                    </div>
                } @else if (sincronizacion(); as sync) {
                    @if (sync.estado === 'pendiente' || sync.estado === 'en_curso') {
                        @if (sincronizacionPausada()) {
                            <div class="text-500 text-sm mb-3">
                                Pausamos las consultas automáticas para no saturar. El trabajo sigue en el servidor.
                                <p-button label="Comprobar estado" icon="pi pi-refresh" [text]="true" size="small" (onClick)="consultarSincronizacion()" />
                            </div>
                        } @else {
                            <div class="flex items-center gap-2 text-primary text-sm mb-3">
                                <i class="pi pi-spin pi-spinner"></i> Sincronizando por primera vez… Los saldos y movimientos aparecerán al terminar.
                            </div>
                        }
                    } @else if (sync.estado === 'completada') {
                        <div class="text-green-600 text-sm mb-3" role="status">
                            Primera sincronización completada. {{ sync.nuevos }} movimiento(s) nuevo(s) para revisar.
                        </div>
                    } @else {
                        <div class="text-red-500 text-sm mb-3" role="alert">
                            No se pudo completar la primera sincronización: {{ sync.error || 'Error desconocido.' }}
                        </div>
                    }
                }

                @for (cb of c.cuentas; track cb.cuentaBancoId) {
                    <div class="kash-banco-cuenta">
                        <div class="min-w-0">
                            <div class="font-medium truncate">{{ cb.nombre }}</div>
                            <div class="text-xs text-500">{{ cb.ibanEnmascarado }}</div>
                        </div>
                        <div class="text-right font-semibold">{{ cb.saldoBanco | hideAmount: 'currency' }}</div>
                        <p-select [options]="cuentasKash()" optionLabel="nombre" optionValue="id" [(ngModel)]="vinculos[cb.cuentaBancoId]" [showClear]="true" placeholder="No importar" styleClass="w-full" appendTo="body" />
                    </div>
                }

                <div class="flex justify-end gap-2 mt-4">
                    <p-button label="Guardar" icon="pi pi-check" [loading]="guardando()" (onClick)="guardar()" />
                </div>
            }
        </div>
    `
})
export class BancoRetornoPage {
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly banca = inject(BancaService);
    private readonly cuentaService = inject(CuentaService);
    private readonly destroyRef = inject(DestroyRef);

    estado = signal<'conectando' | 'listo' | 'error'>('conectando');
    error = signal('');
    conexion = signal<ConexionBancaria | null>(null);
    cuentasKash = signal<{ id: string; nombre: string }[]>([]);
    guardando = signal(false);
    cargandoSincronizacion = signal(false);
    sincronizacion = signal<SincronizacionBancaria | null>(null);
    sincronizacionPausada = signal(false);
    errorConsultaSincronizacion = signal<string | null>(null);
    vinculos: Record<string, string | null> = {};
    private consultaEnCurso = false;

    constructor() {
        this.completar();
    }

    private async completar(): Promise<void> {
        const q = this.route.snapshot.queryParamMap;
        const code = q.get('code');
        const state = q.get('state');
        if (q.get('error') || !code || !state) {
            this.fallar(q.get('error_description') || (q.get('error') ? 'Has cancelado la autorización en el banco.' : 'Faltan datos en la respuesta del banco.'));
            return;
        }
        try {
            const [conexion, cuentas] = await Promise.all([this.banca.completarConexion(code, state), firstValueFrom(this.cuentaService.getCuentas(1, 1000))]);
            const kash = (cuentas.items ?? []).map((c) => ({ id: c.id, nombre: c.nombre }));
            this.cuentasKash.set(kash);
            // Propuesta: la cuenta de Kash ya vinculada o, si no, una con nombre parecido al del banco.
            for (const cb of conexion.cuentas) {
                this.vinculos[cb.cuentaBancoId] = cb.cuentaKashId ?? kash.find((k) => k.nombre.toLowerCase().includes(conexion.banco.toLowerCase()))?.id ?? null;
            }
            this.conexion.set(conexion);
            this.estado.set('listo');
            this.consultarSincronizacion();
            // Quita code/state de la URL para que no se reutilicen al recargar.
            this.router.navigate([], { queryParams: {}, replaceUrl: true });
        } catch (err) {
            this.fallar((err as { userMessage?: string })?.userMessage || 'El permiso ha caducado o ya se usó. Vuelve a intentarlo desde Cuentas.');
        }
    }

    private fallar(mensaje: string): void {
        this.error.set(mensaje);
        this.estado.set('error');
    }

    consultarSincronizacion(): void {
        const conexion = this.conexion();
        if (!conexion || this.consultaEnCurso) return;
        this.consultaEnCurso = true;
        this.cargandoSincronizacion.set(true);
        this.errorConsultaSincronizacion.set(null);
        this.banca.estadoSincronizacion(conexion.id).then((estado) => {
            if (this.destroyRef.destroyed) return;
            this.recibirEstadoSincronizacion(conexion, estado);
        }).catch((error: unknown) => {
            if (!this.destroyRef.destroyed) {
                this.errorConsultaSincronizacion.set(this.mensajeError(error));
                this.cargandoSincronizacion.set(false);
            }
        }).finally(() => {
            this.consultaEnCurso = false;
        });
    }

    private recibirEstadoSincronizacion(conexion: ConexionBancaria, estado: SincronizacionBancaria): void {
        this.sincronizacion.set(estado);
        this.cargandoSincronizacion.set(false);
        if (estado.estado === 'pendiente' || estado.estado === 'en_curso') {
            this.sincronizacionPausada.set(false);
            this.banca.vigilarSincronizacion(conexion.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
                next: (actualizado) => {
                    this.sincronizacion.set(actualizado);
                    if (actualizado.estado === 'completada' || actualizado.estado === 'fallida') this.sincronizacionPausada.set(false);
                    if (actualizado.estado === 'completada') void this.refrescarConexion(conexion.id);
                },
                error: (error: unknown) => {
                    this.sincronizacionPausada.set(true);
                    this.errorConsultaSincronizacion.set(this.mensajeError(error));
                },
                complete: () => {
                    const actual = this.sincronizacion();
                    if (actual?.estado === 'pendiente' || actual?.estado === 'en_curso') this.sincronizacionPausada.set(true);
                }
            });
        } else if (estado.estado === 'completada') {
            this.sincronizacionPausada.set(false);
            void this.refrescarConexion(conexion.id);
        } else {
            this.sincronizacionPausada.set(false);
        }
    }

    private async refrescarConexion(conexionId: string): Promise<void> {
        try {
            const conexiones = await this.banca.conexiones();
            if (this.destroyRef.destroyed) return;
            const actualizada = conexiones.find((item) => item.id === conexionId);
            if (actualizada) this.conexion.set(actualizada);
        } catch (error) {
            if (!this.destroyRef.destroyed) this.errorConsultaSincronizacion.set(this.mensajeError(error));
        }
    }

    private mensajeError(error: unknown): string {
        const err = error as { userMessage?: string; message?: string };
        return err.userMessage || err.message || 'No se pudo consultar el estado de la primera sincronización.';
    }

    async guardar(): Promise<void> {
        const c = this.conexion();
        if (!c) return;
        this.guardando.set(true);
        try {
            await Promise.all(c.cuentas.filter((cb) => (this.vinculos[cb.cuentaBancoId] ?? null) !== cb.cuentaKashId).map((cb) => this.banca.vincularCuenta(cb.cuentaBancoId, this.vinculos[cb.cuentaBancoId] ?? null)));
            this.router.navigate(['/cuentas']);
        } finally {
            this.guardando.set(false);
        }
    }
}
