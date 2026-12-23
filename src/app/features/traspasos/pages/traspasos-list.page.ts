import { SwipeEliminarDirective } from '@/shared/directives/swipe-eliminar.directive';
import { alArrastrarParaRecargar } from '@/layout/service/pull-to-refresh.service';
import { alPulsarNuevo } from '@/layout/service/accion-nuevo.service';
import { hayDialogoAbierto } from '@/layout/service/atajos.service';
import { Component, inject, ChangeDetectionStrategy, ViewChild, HostListener } from '@angular/core';
import { EmptyStateComponent } from '@/shared/components/empty-state.component';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { ToastModule } from 'primeng/toast';
import { Table, TableModule } from 'primeng/table';
import { ToolbarModule } from 'primeng/toolbar';
import { InputIconModule } from 'primeng/inputicon';
import { IconFieldModule } from 'primeng/iconfield';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';
import { TraspasosStore } from '../stores/traspasos.store';
import { Traspaso, TraspasoCreate } from '@/core/models/traspaso.model';
import { BasePageComponent, BasePageTemplateComponent, HelpGlossaryComponent, GlossaryConfig, ListLazyLoadEvent } from '@sergioizq/ngx-crud-ui';
import { DataViewModule } from 'primeng/dataview';
import { TooltipModule } from 'primeng/tooltip';
import { LayoutService } from '@/layout/service/layout.service';
import { debounceTime, distinctUntilChanged, Subject } from 'rxjs';
import { TraspasoFormModalComponent } from '../components/traspaso-form-modal.component';
import { HideAmountPipe } from '@/shared/pipes/hide-amount.pipe';
import { DeshacerService } from '@/shared/components/deshacer-toast.component';
import { firstValueFrom } from 'rxjs';
import { TraspasoService } from '@/core/services/api/traspaso.service';

@Component({
    selector: 'app-traspasos-list-page',
    standalone: true,
    imports: [SwipeEliminarDirective, EmptyStateComponent, CommonModule, FormsModule, ButtonModule, InputTextModule, ToastModule, TableModule, ToolbarModule, InputIconModule, IconFieldModule, SkeletonModule, TagModule, DataViewModule, TooltipModule, BasePageTemplateComponent, TraspasoFormModalComponent, HelpGlossaryComponent, HideAmountPipe],
    changeDetection: ChangeDetectionStrategy.OnPush,
    styles: [`
        /* Toolbar responsive en móvil */
        @media screen and (max-width: 768px) {
            :host ::ng-deep .p-toolbar {
                flex-direction: column !important;
                align-items: stretch !important;
            }
            
            :host ::ng-deep .p-toolbar-group-start,
            :host ::ng-deep .p-toolbar-group-end {
                width: 100% !important;
                justify-content: center !important;
            }
            
            :host ::ng-deep .p-toolbar-group-start {
                margin-bottom: 0.5rem;
            }
        }
    `],
    template: `
        <ngxc-base-page-template [loading]="traspasosStore.loading() && traspasosStore.traspasos().length === 0" [skeletonType]="'table'">
            <div class="card surface-ground px-2 py-3 md:px-6 md:py-5 lg:px-8">
                <div class="surface-card shadow-2 border-round p-4 md:p-6">

                    <p-toolbar styleClass="mb-4 gap-2 p-3 md:p-4">
                        <ng-template #start>
                            @if (!layout.isMobileView()) {
                                <p-button label="Nuevo traspaso" icon="pi pi-plus" (onClick)="openNew()" />
                            }
                        </ng-template>

                        <ng-template #end>
                            <ngxc-help-glossary [config]="glossary" class="mr-2" />
                            <p-button icon="pi pi-refresh" severity="secondary" [text]="true" [rounded]="true" (onClick)="refreshTable()" pTooltip="Actualizar" ariaLabel="Actualizar" />
                        </ng-template>
                    </p-toolbar>

                    @if (!layout.isMobileView()) {
                    <p-table
                        #dt
                        [value]="traspasosStore.traspasos()"
                        [loading]="traspasosStore.loading()"
                        [lazy]="true"
                        (onLazyLoad)="onLazyLoad($event)"
                        [paginator]="true"
                        [rows]="pageSize"
                        [totalRecords]="traspasosStore.totalRecords()"
                        [showCurrentPageReport]="true"
                        currentPageReportTemplate="Mostrando {first} a {last} de {totalRecords} traspasos"
                        [rowsPerPageOptions]="[10, 25, 50]"
                        [tableStyle]="{ 'min-width': '44rem' }"
                        styleClass="kash-table"
                        [rowHover]="true"
                        dataKey="id"
                    >
                        <ng-template #caption>
                            <div class="flex flex-col md:flex-row items-center justify-between gap-3 py-2">
                                <h5 class="m-0 font-semibold text-lg">Traspasos entre cuentas</h5>
                                <p-iconfield class="w-full md:w-auto">
                                    <p-inputicon styleClass="pi pi-search" />
                                    <input pInputText type="text" [(ngModel)]="searchTerm" (input)="onSearchChange($event)" placeholder="Buscar traspasos..." class="w-full md:w-72" />
                                </p-iconfield>
                            </div>
                        </ng-template>

                        <ng-template #header>
                            <tr>
                                <th pSortableColumn="fecha" style="width: 7rem">Fecha <p-sortIcon field="fecha" /></th>
                                <th>Movimiento</th>
                                <th pSortableColumn="importe" class="text-right" style="width: 9rem">Importe <p-sortIcon field="importe" /></th>
                                <th style="width: 6rem"><span class="sr-only">Acciones</span></th>
                            </tr>
                        </ng-template>

                        <ng-template #body let-traspaso>
                            <tr class="cursor-pointer" (click)="editTraspaso(traspaso)">
                                <td class="whitespace-nowrap">
                                    <div class="font-medium text-900">{{ traspaso.fecha | date: 'd MMM' }}</div>
                                    <div class="text-xs text-500">{{ traspaso.fecha | date: 'yyyy' }}</div>
                                </td>
                                <td>
                                    <div class="flex flex-col gap-1 min-w-0">
                                        <div class="flex flex-wrap items-center gap-2 font-semibold text-900">
                                            <span>{{ traspaso.cuentaOrigenNombre }}</span>
                                            <i class="pi pi-arrow-right text-500 text-xs"></i>
                                            <span>{{ traspaso.cuentaDestinoNombre }}</span>
                                        </div>
                                        @if (traspaso.descripcion) {
                                            <span class="text-sm text-500">{{ traspaso.descripcion }}</span>
                                        }
                                    </div>
                                </td>
                                <td class="text-right whitespace-nowrap">
                                    <span class="font-semibold text-blue-500">{{ traspaso.importe | hideAmount:'currency' }}</span>
                                </td>
                                <td class="text-right">
                                    <div class="kash-row-actions">
                                        <p-button icon="pi pi-pencil" severity="secondary" [text]="true" [rounded]="true" ariaLabel="Editar" pTooltip="Editar" tooltipPosition="top" (click)="$event.stopPropagation(); editTraspaso(traspaso)" />
                                        <p-button icon="pi pi-trash" severity="danger" [text]="true" [rounded]="true" ariaLabel="Eliminar" pTooltip="Eliminar" tooltipPosition="top" (click)="$event.stopPropagation(); deleteTraspaso(traspaso)" />
                                    </div>
                                </td>
                            </tr>
                        </ng-template>

                        <ng-template #loadingbody>
                            <tr>
                                <td><p-skeleton width="3.5rem" /></td>
                                <td><div class="flex flex-col gap-2"><p-skeleton width="60%" /><p-skeleton width="40%" height=".8rem" /></div></td>
                                <td><p-skeleton width="5rem" styleClass="ml-auto" /></td>
                                <td></td>
                            </tr>
                        </ng-template>

                        <ng-template #emptymessage>
                            <tr><td colspan="4"><ng-container *ngTemplateOutlet="vacio" /></td></tr>
                        </ng-template>
                    </p-table>
                    } @else {
                    <p-dataView
                        styleClass="kash-mobile-dataview"
                        [value]="traspasosStore.traspasos()"
                        [lazy]="true"
                        (onLazyLoad)="onLazyLoad($event)"
                        [rows]="pageSize"
                        [totalRecords]="traspasosStore.totalRecords()"
                        [paginator]="true"
                        [loading]="traspasosStore.loading()"
                        [showCurrentPageReport]="true"
                        currentPageReportTemplate="{first}-{last} de {totalRecords}"
                    >
                        <ng-template #header>
                            <p-iconfield>
                                <p-inputicon styleClass="pi pi-search" />
                                <input pInputText type="text" [(ngModel)]="searchTerm" (input)="onSearchChange($event)" placeholder="Buscar traspasos..." class="w-full" />
                            </p-iconfield>
                        </ng-template>

                        <ng-template #list let-traspasos>
                            <div class="kash-list">
                                @for (traspaso of traspasos; track traspaso.id) {
                                    <div class="kash-list-item" role="button" tabindex="0" (click)="editTraspaso(traspaso)" (keydown.enter)="editTraspaso(traspaso)" (kashSwipeEliminar)="deleteTraspaso(traspaso)">
                                        <div class="kash-list-icon kash-list-icon-traspaso"><i class="pi pi-arrow-right-arrow-left"></i></div>
                                        <div class="flex-1 min-w-0">
                                            <div class="font-semibold text-900 truncate">{{ traspaso.cuentaOrigenNombre }} → {{ traspaso.cuentaDestinoNombre }}</div>
                                            <div class="text-xs text-500 truncate">{{ traspaso.fecha | date: 'd MMM yyyy' }}@if (traspaso.descripcion) { · {{ traspaso.descripcion }} }</div>
                                        </div>
                                        <div class="flex items-center gap-1">
                                            <span class="font-semibold text-blue-500 whitespace-nowrap">{{ traspaso.importe | hideAmount:'currency' }}</span>
                                            <p-button icon="pi pi-trash" severity="danger" [text]="true" [rounded]="true" size="small" ariaLabel="Eliminar" (click)="$event.stopPropagation(); deleteTraspaso(traspaso)" />
                                        </div>
                                    </div>
                                }
                            </div>
                        </ng-template>

                        <ng-template #empty>
                            <ng-container *ngTemplateOutlet="vacio" />
                        </ng-template>
                    </p-dataView>
                    }

                    <ng-template #vacio>
                        <app-empty-state icon="pi pi-arrow-right-arrow-left" titulo="No hay traspasos" descripcion="Mueve dinero entre tus cuentas sin que cuente como gasto ni ingreso.">
                            <p-button label="Nuevo traspaso" icon="pi pi-plus" (onClick)="openNew()" />
                        </app-empty-state>
                    </ng-template>

                    @if (layout.isMobileView()) {
                        <p-button class="kash-fab" icon="pi pi-plus" [rounded]="true" ariaLabel="Nuevo traspaso" (onClick)="openNew()" />
                    }
                </div>
            </div>
        </ngxc-base-page-template>

        <!-- Modal de Formulario -->
        <app-traspaso-form-modal [visible]="traspasoDialog" [traspaso]="currentTraspaso" (save)="saveTraspaso($event)" (cancel)="hideDialog()" />
    `
})
export class TraspasosListPage extends BasePageComponent {
    /** Móvil (app instalada): tirar hacia abajo desde arriba recarga la lista. */
    private readonly recargaTactil = alArrastrarParaRecargar(() => this.refreshTable(false));
    private readonly nuevoTactil = alPulsarNuevo(() => this.openNew());

    traspasosStore = inject(TraspasosStore);
    protected readonly layout = inject(LayoutService);
    private readonly deshacer = inject(DeshacerService);
    private readonly traspasoService = inject(TraspasoService);

    protected override loadingSignal = this.traspasosStore.loading;
    protected override skeletonType = 'table' as const;

    readonly glossary: GlossaryConfig = {
        title: 'Glosario · Traspasos',
        intro: 'Esta pantalla gestiona <strong>traspasos</strong>: movimientos de dinero entre dos cuentas propias. Un traspaso <strong>resta</strong> el importe de la cuenta origen y lo <strong>suma</strong> a la cuenta destino, sin considerarse ingreso ni gasto.',
        sections: [
            {
                title: 'Botones y acciones',
                rows: [
                    { icon: 'pi pi-plus', color: '#22c55e', term: 'Nuevo Traspaso', def: 'Abre el formulario para mover dinero entre dos cuentas: fecha, importe, cuenta origen, cuenta destino y descripción.' },
                    { icon: 'pi pi-search', color: '#6366f1', term: 'Buscar', def: 'Filtra la tabla de traspasos.' },
                    { icon: 'pi pi-refresh', color: '#64748b', term: 'Actualizar', def: 'Vuelve a cargar la lista de traspasos desde el servidor.' },
                    { icon: 'pi pi-pencil', color: '#f59e0b', term: 'Editar', def: 'Modifica los datos del traspaso seleccionado.' },
                    { icon: 'pi pi-trash', color: '#ef4444', term: 'Eliminar', def: 'Borra el traspaso al momento; durante unos segundos puedes pulsar «Deshacer» para recuperarlo. Los saldos de ambas cuentas se recalculan.' },
                ]
            },
            {
                title: 'Columnas de la tabla',
                rows: [
                    { icon: 'pi pi-calendar', color: '#6366f1', term: 'Fecha', def: 'Día en que se realizó el traspaso.' },
                    { icon: 'pi pi-arrow-right', color: '#64748b', term: 'Movimiento', def: 'Cuenta de origen → cuenta de destino. Debajo aparece la descripción si la hubiera.' },
                    { icon: 'pi pi-euro', color: '#3b82f6', term: 'Importe', def: 'Cantidad transferida entre las cuentas.' },
                    { icon: 'pi pi-pencil', color: '#64748b', term: 'Fila', def: 'Haz clic en una fila para editarla. Editar y eliminar aparecen al pasar el ratón.' },
                ]
            }
        ]
    };

    @ViewChild('dt') dt!: Table;

    private searchSubject = new Subject<string>();

    pageSize: number = 10;
    pageNumber: number = 1;
    searchTerm: string = '';
    sortColumn: string = 'fecha';
    sortOrder: string = 'desc';

    // Propiedades del modal
    traspasoDialog: boolean = false;
    currentTraspaso: Partial<Traspaso> | null = null;

    constructor() {
        super();
        this.searchSubject.pipe(debounceTime(500), distinctUntilChanged()).subscribe((searchValue) => {
            this.searchTerm = searchValue;
            this.pageNumber = 1;
            this.reloadTraspasos();
        });
    }

    onLazyLoad(event: ListLazyLoadEvent) {
        const first = event.first ?? 0;
        const rows = event.rows ?? this.pageSize;
        this.pageNumber = rows ? first / rows + 1 : 1;
        this.pageSize = rows;

        if (event.sortField) {
            this.sortColumn = Array.isArray(event.sortField) ? event.sortField[0] : event.sortField;
            this.sortOrder = event.sortOrder === 1 ? 'asc' : 'desc';
        }

        this.reloadTraspasos();
    }

    onSearchChange(event: Event) {
        const value = (event.target as HTMLInputElement).value;
        this.searchSubject.next(value);
    }

    private reloadTraspasos() {
        this.traspasosStore.loadTraspasosPaginated({
            page: this.pageNumber,
            pageSize: this.pageSize,
            searchTerm: this.searchTerm || undefined,
            sortColumn: this.sortColumn || undefined,
            sortOrder: this.sortOrder || undefined
        });
    }

    /** @param avisar false al arrastrar para recargar: ese gesto ya tiene su propio indicador. */
    refreshTable(avisar = true) {
        this.pageNumber = 1;
        this.searchTerm = '';
        this.reloadTraspasos();
        if (avisar) this.showInfo('Datos actualizados', 'Actualización');
    }

    /** Atajo: N abre el alta (igual que en Gastos e Ingresos). */
    @HostListener('document:keydown', ['$event'])
    onAtajoNuevo(event: KeyboardEvent) {
        const escribiendo = (event.target as HTMLElement | null)?.closest('input, textarea, select, [contenteditable="true"]');
        if (event.key.toLowerCase() === 'n' && !event.ctrlKey && !event.metaKey && !event.altKey && !escribiendo && !this.traspasoDialog && !hayDialogoAbierto()) {
            event.preventDefault();
            this.openNew();
        }
    }

    openNew() {
        this.currentTraspaso = null;
        this.traspasoDialog = true;
    }

    editTraspaso(traspaso: Traspaso) {
        this.currentTraspaso = { ...traspaso };
        this.traspasoDialog = true;
    }

    hideDialog() {
        this.traspasoDialog = false;
        this.currentTraspaso = null;
    }

    // El formulario solo se cierra cuando el servidor confirma (el interceptor HTTP ya muestra el error).
    async saveTraspaso(traspaso: Partial<Traspaso>) {
        try {
            if (traspaso.id) {
                await this.traspasosStore.updateTraspaso({ id: traspaso.id, traspaso });
                this.showSuccess('Traspaso actualizado correctamente');
            } else {
                const traspasoCreate: TraspasoCreate = {
                    cuentaOrigenId: traspaso.cuentaOrigenId!,
                    cuentaDestinoId: traspaso.cuentaDestinoId!,
                    importe: traspaso.importe!,
                    fecha: traspaso.fecha!,
                    descripcion: traspaso.descripcion
                };
                await this.traspasosStore.createTraspaso(traspasoCreate);
                this.showSuccess('Traspaso creado correctamente');
            }
            this.hideDialog();
        } catch {
            // El formulario sigue abierto para reintentar.
        }
    }

    /** Borra sin pedir confirmación y ofrece "Deshacer" unos segundos (el backend lo guarda 30 días en la papelera). */
    deleteTraspaso(traspaso: Traspaso) {
        this.traspasosStore.deleteTraspaso(traspaso.id).then(
            () =>
                this.deshacer.ofrecer(`Traspaso de ${traspaso.cuentaOrigenNombre} a ${traspaso.cuentaDestinoNombre} eliminado`, async () => {
                    await firstValueFrom(this.traspasoService.restaurar(traspaso.id));
                    this.recargarTrasRestaurar();
                }),
            () => undefined // el interceptor HTTP ya muestra el error
        );
    }

    private recargarTrasRestaurar() {
        this.reloadTraspasos();
    }
}
