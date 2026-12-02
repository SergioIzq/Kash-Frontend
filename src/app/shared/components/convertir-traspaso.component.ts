import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { SelectModule } from 'primeng/select';
import { CheckboxModule } from 'primeng/checkbox';
import { MessageService } from 'primeng/api';
import { BancaService } from '@/core/services/api/banca.service';
import { CuentaService } from '@/core/services/api/cuenta.service';
import { HideAmountPipe } from '@/shared/pipes/hide-amount.pipe';

/** Lo que se convierte: un pendiente del banco o un gasto/ingreso ya creado. */
export interface MovimientoATraspaso {
    origen: 'pendiente' | 'movimiento';
    id: string;
    tipo: 'gasto' | 'ingreso';
    descripcion: string;
    importe: number;
    cuentaNombre: string;
    /** Cuenta que Kash cree que es la otra (por su nombre en la descripción). */
    cuentaSugeridaId?: string | null;
}

/**
 * "Es un traspaso": convierte un movimiento en traspaso con otra cuenta tuya (p. ej. la nómina que pasas de
 * BBVA a Trade Republic), para que no cuente como gasto ni como ingreso.
 */
@Component({
    selector: 'app-convertir-traspaso',
    standalone: true,
    imports: [CommonModule, FormsModule, DialogModule, ButtonModule, SelectModule, CheckboxModule, HideAmountPipe],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <p-dialog [visible]="visible()" (visibleChange)="visible.set($event)" [modal]="true" header="Es un traspaso entre tus cuentas" [style]="{ width: '30rem', maxWidth: '95vw' }">
            @if (movimiento(); as m) {
                <p class="text-sm text-600 mt-0">
                    <strong>{{ m.descripcion }}</strong> · {{ m.tipo === 'gasto' ? '−' : '+' }}{{ m.importe | hideAmount: 'currency' }}
                    <br />
                    Dejará de contar como {{ m.tipo }}: será un traspaso {{ m.tipo === 'gasto' ? 'de ' + m.cuentaNombre + ' a' : 'a ' + m.cuentaNombre + ' desde' }} la cuenta que elijas.
                </p>
                <label for="cuentaTraspaso" class="text-sm font-semibold block mb-1">{{ m.tipo === 'gasto' ? 'Cuenta de destino' : 'Cuenta de origen' }}</label>
                <p-select inputId="cuentaTraspaso" [options]="opciones()" optionLabel="nombre" optionValue="id" [(ngModel)]="cuentaId" placeholder="Elige la cuenta" styleClass="w-full" appendTo="body" />
                <label class="flex items-start gap-2 mt-3 text-sm">
                    <p-checkbox [binary]="true" [(ngModel)]="otroLadoIncluido" />
                    <span>
                        El saldo de esa cuenta ya incluye este dinero
                        <span class="text-500 block text-xs">Márcalo si ya lo apuntaste allí o si su saldo es el real de hoy. Si no, Kash {{ m.tipo === 'gasto' ? 'se lo suma' : 'se lo resta' }}.</span>
                    </span>
                </label>
            }
            <ng-template #footer>
                <p-button label="Cancelar" [text]="true" severity="secondary" (onClick)="visible.set(false)" />
                <p-button label="Convertir en traspaso" icon="pi pi-arrow-right-arrow-left" [loading]="guardando()" [disabled]="!cuentaId" (onClick)="convertir()" />
            </ng-template>
        </p-dialog>
    `
})
export class ConvertirTraspasoComponent {
    private readonly banca = inject(BancaService);
    private readonly cuentaService = inject(CuentaService);
    private readonly messages = inject(MessageService);

    readonly visible = model(false);
    readonly movimiento = input<MovimientoATraspaso | null>(null);
    /** Se emite tras convertirlo, para que la página lo quite o recargue. */
    readonly hecho = output<MovimientoATraspaso>();

    private cuentas = signal<{ id: string; nombre: string }[]>([]);
    /** Todas menos la del propio movimiento. */
    opciones = computed(() => this.cuentas().filter((c) => c.nombre !== this.movimiento()?.cuentaNombre));
    cuentaId: string | null = null;
    otroLadoIncluido = false;
    guardando = signal(false);

    constructor() {
        effect(() => {
            const m = this.movimiento();
            if (!this.visible() || !m) return;
            untracked(() => {
                this.cuentaId = m.cuentaSugeridaId ?? null;
                this.otroLadoIncluido = false;
                if (!this.cuentas().length) {
                    firstValueFrom(this.cuentaService.getCuentas(1, 1000))
                        .then((p) => this.cuentas.set((p.items ?? []).map((c) => ({ id: c.id, nombre: c.nombre }))))
                        .catch(() => undefined);
                }
            });
        });
    }

    async convertir(): Promise<void> {
        const m = this.movimiento();
        if (!m || !this.cuentaId) return;
        this.guardando.set(true);
        try {
            if (m.origen === 'pendiente') {
                await this.banca.traspasoUnLado(m.id, this.cuentaId, this.otroLadoIncluido);
            } else {
                await this.banca.convertirEnTraspaso(m.tipo, m.id, this.cuentaId, this.otroLadoIncluido);
            }
            const otra = this.cuentas().find((c) => c.id === this.cuentaId)?.nombre ?? 'la otra cuenta';
            this.messages.add({ severity: 'success', summary: 'Traspaso creado', detail: `Ya no cuenta como ${m.tipo}: es un traspaso ${m.tipo === 'gasto' ? 'a' : 'desde'} ${otra}.` });
            this.hecho.emit(m);
            this.visible.set(false);
        } catch {
            // El interceptor HTTP ya muestra el error; el diálogo sigue abierto.
        } finally {
            this.guardando.set(false);
        }
    }
}
