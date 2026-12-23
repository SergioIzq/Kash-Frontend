import { ChangeDetectionStrategy, Component, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { MessageService } from 'primeng/api';
import { BancaService, CandidatoBanco, ConservarDuplicado, MovimientoBancoResumen } from '@/core/services/api/banca.service';
import { HideAmountPipe } from '@/shared/pipes/hide-amount.pipe';
import { PanelSkeletonComponent } from '@/shared/components/panel-skeleton.component';

/**
 * "Buscar en el banco": enlaza un gasto o ingreso apuntado a mano con su movimiento ya leído del banco. Si ese
 * movimiento ya tiene otro en Kash, el usuario elige cuál de los dos conservar.
 */
@Component({
    selector: 'app-buscar-en-banco',
    standalone: true,
    imports: [CommonModule, DialogModule, ButtonModule, HideAmountPipe, PanelSkeletonComponent],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <p-dialog [visible]="visible()" (visibleChange)="visible.set($event)" [modal]="true" [header]="duplicado() ? 'Está dos veces en Kash' : 'Buscar en el banco'" [style]="{ width: '36rem', maxWidth: '95vw' }">
            @if (movimiento(); as m) {
                @if (duplicado(); as c) {
                    <p class="text-sm text-600 mt-0">Ese movimiento del banco ya tiene otro {{ m.tipo }} en Kash. Elige cuál conservar: el otro irá a la papelera.</p>
                    <div class="flex flex-col gap-2">
                        <ng-container *ngTemplateOutlet="opcion; context: { $implicit: m, titulo: 'El que apuntaste a mano', conservar: 'apuntado' }" />
                        <ng-container *ngTemplateOutlet="opcion; context: { $implicit: c.duplicado, titulo: 'El que ya estaba enlazado con el banco', conservar: 'existente' }" />
                    </div>
                } @else {
                    <p class="text-sm text-600 mt-0">
                        Apuntado: <strong>{{ m.descripcion }}</strong> · {{ m.fecha | date: 'd MMM yyyy' }} · {{ m.importe | hideAmount: 'currency' }} · {{ m.cuentaNombre }}
                    </p>
                    @if (cargando()) {
                        <app-panel-skeleton tipo="tabla" [filas]="3" etiqueta="Buscando movimientos del banco" />
                    } @else if (error()) {
                        <p class="text-sm">No se han podido buscar los movimientos. <p-button label="Reintentar" [text]="true" size="small" (onClick)="buscar(m)" /></p>
                    } @else {
                        @for (c of candidatos(); track c.id) {
                            <div class="flex items-center gap-3 py-2 border-bottom-1 surface-border">
                                <div class="flex-1 min-w-0">
                                    <div class="font-medium text-900 truncate" [title]="c.descripcion">{{ c.descripcion }}</div>
                                    <div class="text-xs text-500">
                                        {{ c.fecha | date: 'd MMM yyyy' }}
                                        @if (c.importe !== m.importe) { <span class="kash-chip kash-chip-warn ml-1">Importe distinto</span> }
                                        @if (c.duplicado) { <span class="kash-chip kash-chip-warn ml-1"><i class="pi pi-copy"></i>Ya está en Kash</span> }
                                    </div>
                                </div>
                                <span class="font-semibold whitespace-nowrap" [class.text-orange-500]="c.importe !== m.importe">{{ c.importe | hideAmount: 'currency' }}</span>
                                <p-button label="Es este" size="small" [outlined]="true" [loading]="enlazando() === c.id" [disabled]="!!enlazando()" [ariaLabel]="'Es este: ' + c.descripcion" (onClick)="elegir(c)" />
                            </div>
                        } @empty {
                            <p class="text-sm text-600">No hay movimientos parecidos en esta cuenta del banco. Si sabes que está bien, márcalo como verificado y no se volverá a avisar.</p>
                            <p-button label="Ya está verificado" icon="pi pi-check" size="small" (onClick)="verificar.emit(m); visible.set(false)" />
                        }
                        @if (hayImporteDistinto()) {
                            <p class="text-xs text-500 mb-0">Al enlazar, Kash mantiene el importe que apuntaste. Si el bueno es el del banco, edítalo después.</p>
                        }
                    }
                }
            }
            <ng-template #footer>
                @if (duplicado()) { <p-button label="Volver" [text]="true" severity="secondary" [disabled]="!!enlazando()" (onClick)="duplicado.set(null)" /> }
                <p-button label="Cerrar" [text]="true" severity="secondary" (onClick)="visible.set(false)" />
            </ng-template>
        </p-dialog>

        <ng-template #opcion let-x let-titulo="titulo" let-conservar="conservar">
            <div class="border-round p-3 flex flex-wrap items-center gap-3" style="border: 1px solid var(--p-content-border-color)">
                <div class="flex-1 min-w-0">
                    <div class="text-xs text-500">{{ titulo }}</div>
                    <div class="font-medium text-900 truncate">{{ x.descripcion }}</div>
                    <div class="text-xs text-500">{{ x.fecha | date: 'd MMM yyyy' }} · {{ x.cuentaNombre }} · {{ x.importe | hideAmount: 'currency' }}</div>
                </div>
                <p-button label="Conservar este" size="small" [outlined]="true" [loading]="enlazando() === conservar" [disabled]="!!enlazando()" [ariaLabel]="'Conservar: ' + titulo" (onClick)="enlazar(duplicado()!, conservar)" />
            </div>
        </ng-template>
    `
})
export class BuscarEnBancoComponent {
    private readonly banca = inject(BancaService);
    private readonly messages = inject(MessageService);

    readonly visible = model(false);
    /** Gasto o ingreso del aviso. */
    readonly movimiento = input<MovimientoBancoResumen | null>(null);
    /** Id del movimiento del banco enlazado, para que la página recargue. */
    readonly hecho = output<string>();
    /** Sin candidatos, el usuario lo da por verificado. */
    readonly verificar = output<MovimientoBancoResumen>();

    readonly candidatos = signal<CandidatoBanco[]>([]);
    readonly cargando = signal(false);
    readonly error = signal(false);
    /** Candidato elegido que ya tiene otro movimiento en Kash. */
    readonly duplicado = signal<CandidatoBanco | null>(null);
    /** Botón en curso: id del candidato o cuál se conserva. */
    readonly enlazando = signal<string | null>(null);

    constructor() {
        effect(() => {
            const m = this.movimiento();
            if (this.visible() && m) untracked(() => this.buscar(m));
        });
    }

    hayImporteDistinto(): boolean {
        return this.candidatos().some((c) => c.importe !== this.movimiento()?.importe);
    }

    async buscar(m: MovimientoBancoResumen): Promise<void> {
        this.duplicado.set(null);
        this.candidatos.set([]);
        this.error.set(false);
        this.cargando.set(true);
        try {
            const candidatos = await this.banca.candidatos(m);
            // Si entretanto se ha abierto otro movimiento, esta respuesta ya no vale.
            if (this.movimiento()?.id === m.id) this.candidatos.set(candidatos);
        } catch {
            if (this.movimiento()?.id === m.id) this.error.set(true);
        } finally {
            if (this.movimiento()?.id === m.id) this.cargando.set(false);
        }
    }

    elegir(c: CandidatoBanco): void {
        if (c.duplicado) this.duplicado.set(c);
        else void this.enlazar(c);
    }

    async enlazar(c: CandidatoBanco, conservar?: ConservarDuplicado): Promise<void> {
        const m = this.movimiento();
        if (!m || this.enlazando()) return;
        this.enlazando.set(conservar ?? c.id);
        try {
            await this.banca.enlazar(m, c.id, conservar);
            this.messages.add({ severity: 'success', summary: 'Confirmado por el banco', detail: conservar ? 'El otro está en la papelera.' : `${m.descripcion} queda enlazado con el movimiento del banco.` });
            this.hecho.emit(c.id);
            this.visible.set(false);
        } catch {
            // El interceptor HTTP ya muestra el error; se refresca por si los candidatos han cambiado.
            void this.buscar(m);
        } finally {
            this.enlazando.set(null);
        }
    }
}
