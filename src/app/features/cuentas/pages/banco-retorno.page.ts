import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { SelectModule } from 'primeng/select';
import { firstValueFrom } from 'rxjs';
import { BancaService, ConexionBancaria } from '@/core/services/api/banca.service';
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

    estado = signal<'conectando' | 'listo' | 'error'>('conectando');
    error = signal('');
    conexion = signal<ConexionBancaria | null>(null);
    cuentasKash = signal<{ id: string; nombre: string }[]>([]);
    guardando = signal(false);
    vinculos: Record<string, string | null> = {};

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
