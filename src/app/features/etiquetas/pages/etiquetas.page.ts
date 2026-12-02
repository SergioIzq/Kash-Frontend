import { Component, ChangeDetectionStrategy, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { EmptyStateComponent } from '@/shared/components/empty-state.component';
import { firstValueFrom } from 'rxjs';
import { BasePageTemplateComponent } from '@sergioizq/ngx-crud-ui';
import { EtiquetaResumen, MovimientoExtraService } from '@/core/services/api/movimiento-extra.service';
import { HideAmountPipe } from '@/shared/pipes/hide-amount.pipe';

/** Cuánto se ha gastado con cada etiqueta (un viaje, una reforma…), sumando todas las categorías. */
@Component({
    selector: 'app-etiquetas-page',
    standalone: true,
    imports: [CommonModule, RouterModule, ButtonModule, EmptyStateComponent, BasePageTemplateComponent, HideAmountPipe],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <ngxc-base-page-template [loading]="cargando() && etiquetas().length === 0" [skeletonType]="'table'">
            <div class="card">
                <div class="flex items-center gap-3 mb-2">
                    <i class="pi pi-hashtag text-primary text-2xl"></i>
                    <span class="font-bold text-2xl">Etiquetas</span>
                </div>
                <p class="text-500 mt-0 mb-4">Añade etiquetas a tus gastos (en el formulario, sección «Más opciones») para saber cuánto te costó algo que abarca varias categorías, como «vacaciones-2026» o «reforma».</p>

                @if (errorCarga()) {
                    <div class="surface-50 border-round p-3 mb-4 text-sm"><i class="pi pi-exclamation-triangle text-orange-500 mr-2"></i>{{ errorCarga() }}</div>
                }

                <div class="flex flex-col gap-3">
                    @for (e of etiquetas(); track e.etiqueta) {
                        <div>
                            <div class="flex justify-between text-sm mb-1">
                                <span class="font-semibold">#{{ e.etiqueta }} <span class="text-500 font-normal">· {{ e.numeroGastos }} gasto(s)</span></span>
                                <span class="font-bold">{{ e.total | hideAmount:'currency' }}</span>
                            </div>
                            <div class="h-2 border-round surface-200 overflow-hidden">
                                <div class="h-full bg-primary border-round" [style.width.%]="(e.total / maximo()) * 100"></div>
                            </div>
                        </div>
                    } @empty {
                        @if (!cargando()) {
                            <app-empty-state icon="pi pi-hashtag" titulo="Todavía no hay etiquetas" descripcion="Etiqueta tus gastos (#viaje, #boda, #reforma…) desde «Más opciones» del formulario y aquí verás cuánto llevas en cada una.">
                                <p-button label="Ir a gastos" icon="pi pi-arrow-right" iconPos="right" [outlined]="true" routerLink="/gastos" />
                            </app-empty-state>
                        }
                    }
                </div>
            </div>
        </ngxc-base-page-template>
    `
})
export class EtiquetasPage {
    private readonly extras = inject(MovimientoExtraService);

    etiquetas = signal<EtiquetaResumen[]>([]);
    cargando = signal(true);
    errorCarga = signal<string | null>(null);
    maximo = computed(() => Math.max(1, ...this.etiquetas().map((e) => e.total)));

    constructor() {
        firstValueFrom(this.extras.etiquetas())
            .then((lista) => this.etiquetas.set(lista))
            .catch(() => this.errorCarga.set('No se pudieron cargar las etiquetas. Si acabas de actualizar la app, puede que el servidor aún no tenga esta función.'))
            .finally(() => this.cargando.set(false));
    }
}
