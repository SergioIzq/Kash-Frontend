import { Component, ChangeDetectionStrategy, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { EmptyStateComponent } from '@/shared/components/empty-state.component';
import { MessageService } from 'primeng/api';
import { BasePageTemplateComponent } from '@sergioizq/ngx-crud-ui';
import { MovimientoExtraService, SaldoPersona } from '@/core/services/api/movimiento-extra.service';
import { HideAmountPipe } from '@/shared/pipes/hide-amount.pipe';
import { AvisoService } from '@/core/services/aviso.service';

/** Lo que cada persona te debe por gastos compartidos, y liquidarlo cuando te paga. */
@Component({
    selector: 'app-compartidos-page',
    standalone: true,
    imports: [CommonModule, ButtonModule, RouterModule, EmptyStateComponent, BasePageTemplateComponent, HideAmountPipe],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <ngxc-base-page-template [loading]="cargando() && saldos().length === 0" [skeletonType]="'table'">
            <div class="card">
                <div class="flex items-center gap-3 mb-2">
                    <i class="pi pi-users text-primary text-2xl"></i>
                    <span class="font-bold text-2xl">Gastos compartidos</span>
                </div>
                <p class="text-500 mt-0 mb-4">
                    Al registrar un gasto, elige la persona e indica su parte (por ejemplo, la mitad de una cena). Aquí ves cuánto te debe cada una; cuando te pague, márcalo como liquidado.
                </p>

                @if (errorCarga()) {
                    <div class="surface-50 border-round p-3 mb-4 text-sm"><i class="pi pi-exclamation-triangle text-orange-500 mr-2"></i>{{ errorCarga() }}</div>
                }

                @if (saldos().length > 0) {
                    <div class="text-sm text-600 mb-3">Te deben en total <strong>{{ total() | hideAmount:'currency' }}</strong>.</div>
                }

                <div class="flex flex-col gap-2">
                    @for (s of saldos(); track s.personaId) {
                        <div class="flex flex-wrap items-center justify-between gap-3 p-3 border-1 surface-border border-round-lg">
                            <div>
                                <div class="font-semibold">{{ s.personaNombre || 'Persona' }}</div>
                                <div class="text-xs text-500">{{ s.numeroGastos }} gasto(s) sin liquidar</div>
                            </div>
                            <div class="flex items-center gap-3">
                                <span class="text-xl font-bold text-primary">{{ s.pendiente | hideAmount:'currency' }}</span>
                                <p-button label="Liquidar" icon="pi pi-check" size="small" [outlined]="true" [loading]="liquidando() === s.personaId" (onClick)="liquidar(s)" />
                            </div>
                        </div>
                    } @empty {
                        @if (!cargando()) {
                            <app-empty-state icon="pi pi-users" titulo="Nadie te debe nada" descripcion="Cuando pagues algo a medias, marca en el gasto la parte de la otra persona y aparecerá aquí hasta que te la devuelva.">
                                <p-button label="Ir a gastos" icon="pi pi-arrow-right" iconPos="right" [outlined]="true" routerLink="/gastos" />
                            </app-empty-state>
                        }
                    }
                </div>
            </div>
        </ngxc-base-page-template>
    `
})
export class CompartidosPage {
    private readonly extras = inject(MovimientoExtraService);
    private readonly avisos = inject(AvisoService);
    private readonly messageService = inject(MessageService);

    saldos = signal<SaldoPersona[]>([]);
    cargando = signal(true);
    errorCarga = signal<string | null>(null);
    liquidando = signal<string | null>(null);
    total = computed(() => this.saldos().reduce((t, s) => t + s.pendiente, 0));

    constructor() {
        this.cargar();
    }

    async cargar(): Promise<void> {
        this.cargando.set(true);
        try {
            this.saldos.set(await firstValueFrom(this.extras.saldosPersonas()));
            this.errorCarga.set(null);
        } catch {
            this.errorCarga.set('No se pudieron cargar los saldos. Si acabas de actualizar la app, puede que el servidor aún no tenga esta función.');
        } finally {
            this.cargando.set(false);
        }
    }

    liquidar(s: SaldoPersona): void {
        this.avisos.confirmar({
            message: `¿${s.personaNombre} te ha pagado los ${s.pendiente.toLocaleString('es-ES', { style: 'currency', currency: 'EUR' })}? Se marcarán sus ${s.numeroGastos} gasto(s) como liquidados.`,
            header: 'Liquidar deuda',
            icon: 'pi pi-check-circle',
            acceptLabel: 'Sí, liquidar',
            rejectLabel: 'Cancelar',
            accept: async () => {
                this.liquidando.set(s.personaId);
                try {
                    await firstValueFrom(this.extras.liquidar(s.personaId));
                    this.extras.invalidar();
                    this.messageService.add({ severity: 'success', summary: 'Gastos compartidos', detail: `Deuda con ${s.personaNombre} liquidada`, life: 2500 });
                    await this.cargar();
                } catch {
                    // El interceptor HTTP ya muestra el error.
                } finally {
                    this.liquidando.set(null);
                }
            }
        });
    }
}
