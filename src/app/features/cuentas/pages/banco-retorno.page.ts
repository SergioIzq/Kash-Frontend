import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { EmptyStateComponent } from '@/shared/components/empty-state.component';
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
    imports: [EmptyStateComponent, CommonModule, FormsModule, RouterModule, ButtonModule, SelectModule, HideAmountPipe],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <div class="card max-w-3xl mx-auto">
            @if (estado() === 'conectando') {
                <div class="kash-empty">
                    <i class="pi pi-spin pi-spinner text-3xl text-primary"></i>
                    <p class="font-semibold m-0">Conectando con tu banco…</p>
                </div>
            } @else if (estado() === 'error') {
                <app-empty-state icon="pi pi-times" titulo="No se pudo conectar el banco" [descripcion]="error()">
                    <p-button label="Volver a Cuentas" icon="pi pi-arrow-left" routerLink="/cuentas" />
                </app-empty-state>
            } @else if (conexion(); as c) {
                <h2 class="text-xl font-bold mt-0 mb-1 flex items-center gap-2"><i class="pi pi-check-circle text-green-500"></i> {{ c.banco }} conectado</h2>
                <p class="text-600 mt-0 mb-4">Elige con qué cuenta de Kash se corresponde cada cuenta del banco, o crea una nueva. Solo se importarán los movimientos de las cuentas vinculadas, y cada cuenta vinculada toma el saldo real del banco.</p>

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
                        <p-select [options]="opcionesCuenta()" optionLabel="nombre" optionValue="id" [(ngModel)]="vinculos[cb.cuentaBancoId]" [showClear]="true" placeholder="No importar" styleClass="w-full" appendTo="body" />
                    </div>
                }

                <div class="flex flex-wrap items-end justify-between gap-3 mt-4">
                    <div class="min-w-[16rem]">
                        <label for="importarDesde" class="text-sm font-medium block mb-1">Importar movimientos desde</label>
                        <p-select inputId="importarDesde" [options]="opcionesDesde" optionLabel="label" optionValue="dias" [(ngModel)]="diasDesde" styleClass="w-full" appendTo="body" />
                        <small class="text-500 block mt-1">Automático: solo lo nuevo en las cuentas que ya llevas en Kash; 90 días en las nuevas.</small>
                    </div>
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
    /** Las cuentas de Kash más la opción de crear una nueva con el nombre del banco. */
    opcionesCuenta = computed(() => [{ id: NUEVA, nombre: '+ Crear cuenta nueva' }, ...this.cuentasKash()]);
    guardando = signal(false);
    cargandoSincronizacion = signal(false);
    sincronizacion = signal<SincronizacionBancaria | null>(null);
    sincronizacionPausada = signal(false);
    errorConsultaSincronizacion = signal<string | null>(null);
    vinculos: Record<string, string | null> = {};
    readonly opcionesDesde = [
        { label: 'Automático (recomendado)', dias: null },
        { label: 'Solo desde hoy', dias: 0 },
        { label: 'Últimos 30 días', dias: 30 },
        { label: 'Últimos 90 días', dias: 90 }
    ];
    diasDesde: number | null = null;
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
            // Propuesta: la ya vinculada, una con nombre parecido al del banco o, si no hay, crear una nueva.
            for (const cb of conexion.cuentas) {
                this.vinculos[cb.cuentaBancoId] = cb.cuentaKashId ?? kash.find((k) => k.nombre.toLowerCase().includes(conexion.banco.toLowerCase()))?.id ?? NUEVA;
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

    private importarDesde(): string | null {
        return this.diasDesde === null ? null : haceDias(this.diasDesde);
    }

    async guardar(): Promise<void> {
        const c = this.conexion();
        if (!c) return;
        this.guardando.set(true);
        try {
            // Secuencial: así dos cuentas nuevas del mismo banco no chocan con el mismo nombre.
            const usados = new Set(this.cuentasKash().map((k) => k.nombre.toLowerCase()));
            for (const cb of c.cuentas) {
                let destino = this.vinculos[cb.cuentaBancoId] ?? null;
                if (destino === NUEVA) {
                    const nombre = nombreLibre(cb.nombre?.trim() || `${c.banco} ${cb.ibanEnmascarado?.slice(-4) ?? ''}`.trim(), c.banco, usados);
                    // Saldo 0: la primera lectura lo fija con el real del banco.
                    destino = (await firstValueFrom(this.cuentaService.create(nombre, 0))).value;
                }
                if (destino !== cb.cuentaKashId) await this.banca.vincularCuenta(cb.cuentaBancoId, destino, this.importarDesde());
            }
            // Leer ya: fija los saldos y llena la bandeja sin esperar a la sincronización automática.
            if (c.cuentas.some((cb) => this.vinculos[cb.cuentaBancoId])) await this.banca.sincronizar(c.id).catch(() => undefined);
            this.router.navigate(['/cuentas']);
        } finally {
            this.guardando.set(false);
        }
    }
}

const NUEVA = '__nueva__';

/** yyyy-MM-dd local de hace n días. */
function haceDias(n: number): string {
    const d = new Date();
    d.setDate(d.getDate() - n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Nombre que no choque con las cuentas existentes (los movimientos se asignan por nombre). */
function nombreLibre(base: string, banco: string, usados: Set<string>): string {
    let nombre = base;
    if (usados.has(nombre.toLowerCase())) nombre = `${base} (${banco})`;
    for (let i = 2; usados.has(nombre.toLowerCase()); i++) nombre = `${base} (${banco}) ${i}`;
    usados.add(nombre.toLowerCase());
    return nombre;
}
