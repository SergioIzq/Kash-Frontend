import { SwipeEliminarDirective } from '@/shared/directives/swipe-eliminar.directive';
import { alArrastrarParaRecargar } from '@/layout/service/pull-to-refresh.service';
import { Component, inject, ChangeDetectionStrategy, ViewChild, signal, computed, effect } from '@angular/core';
import { EmptyStateComponent } from '@/shared/components/empty-state.component';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { MessageService } from 'primeng/api';
import { Table, TableModule, TableLazyLoadEvent } from 'primeng/table';
import { ToolbarModule } from 'primeng/toolbar';
import { InputIconModule } from 'primeng/inputicon';
import { IconFieldModule } from 'primeng/iconfield';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';
import { TraspasosProgramadosStore } from '../stores/traspasos-programados.store';
import { TraspasoProgramado, TraspasoProgramadoCreate } from '@/core/models/traspaso-programado.model';
import { BasePageTemplateComponent, HelpGlossaryComponent, GlossaryConfig } from '@sergioizq/ngx-crud-ui';
import { DataViewModule } from 'primeng/dataview';
import { LayoutService } from '@/layout/service/layout.service';
import { debounceTime, distinctUntilChanged, Subject } from 'rxjs';
import { TraspasoProgramadoFormModalComponent } from '../components/traspaso-programado-form-modal.component';
import { HideAmountPipe } from '@/shared/pipes/hide-amount.pipe';
import { AvisoService } from '@/core/services/aviso.service';

@Component({
    selector: 'app-traspasos-programados-list-page',
    standalone: true,
    imports: [SwipeEliminarDirective, EmptyStateComponent,
        CommonModule,
        FormsModule,
        ButtonModule,
        InputTextModule,
        TableModule,
        ToolbarModule,
        InputIconModule,
        IconFieldModule,
        SkeletonModule,
        TagModule,
        TooltipModule,
        DataViewModule,
        BasePageTemplateComponent,
        TraspasoProgramadoFormModalComponent,
        HelpGlossaryComponent,
        HideAmountPipe
    ],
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
        <ngxc-base-page-template [loading]="traspasosStore.loading() && !traspasosStore.hasData()" [skeletonType]="'table'">
            <div class="card surface-ground px-2 py-3 md:px-6 md:py-5 lg:px-8">
                <div class="surface-card shadow-2 border-round p-4 md:p-6">

                    <p-toolbar styleClass="mb-4 gap-2 p-3 md:p-4">
                        <ng-template #start>
                            @if (!layout.isMobileView()) {
                                <p-button label="Nuevo traspaso programado" icon="pi pi-plus" (onClick)="openNew()" />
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
                        [rows]="pageSize()"
                        [totalRecords]="traspasosStore.totalRecords()"
                        [showCurrentPageReport]="true"
                        currentPageReportTemplate="Mostrando {first} a {last} de {totalRecords} traspasos programados"
                        [rowsPerPageOptions]="[10, 25, 50]"
                        [tableStyle]="{ 'min-width': '52rem' }"
                        styleClass="kash-table"
                        [rowHover]="true"
                        dataKey="id"
                    >
                        <ng-template #caption>
                            <div class="flex flex-col md:flex-row items-center justify-between gap-3 py-2">
                                <h5 class="m-0 font-semibold text-lg">Traspasos programados</h5>
                                <p-iconfield class="w-full md:w-auto">
                                    <p-inputicon styleClass="pi pi-search" />
                                    <input pInputText type="text" [ngModel]="searchTerm()" (ngModelChange)="onSearchChange($event)" placeholder="Buscar traspasos programados..." class="w-full md:w-72" />
                                </p-iconfield>
                            </div>
                        </ng-template>

                        <ng-template #header>
                            <tr>
                                <th>Movimiento</th>
                                <th pSortableColumn="frecuencia" style="width: 9rem">Frecuencia <p-sortIcon field="frecuencia" /></th>
                                <th pSortableColumn="fechaEjecucion" style="width: 11rem">Próxima <p-sortIcon field="fechaEjecucion" /></th>
                                <th pSortableColumn="activo" style="width: 8rem">Estado <p-sortIcon field="activo" /></th>
                                <th pSortableColumn="importe" class="text-right" style="width: 9rem">Importe <p-sortIcon field="importe" /></th>
                                <th style="width: 6rem"><span class="sr-only">Acciones</span></th>
                            </tr>
                        </ng-template>

                        <ng-template #body let-traspaso>
                            <tr class="cursor-pointer" [class.opacity-60]="!traspaso.activo" (click)="editTraspaso(traspaso)">
                                <td>
                                    <div class="flex flex-col gap-1 min-w-0">
                                        <span class="font-semibold text-900 flex flex-wrap items-center gap-2">{{ traspaso.cuentaOrigenNombre }} <i class="pi pi-arrow-right text-500 text-xs"></i> {{ traspaso.cuentaDestinoNombre }}</span>
                                        @if (traspaso.descripcion) { <span class="text-sm text-500">{{ traspaso.descripcion }}</span> }
                                    </div>
                                </td>
                                <td><p-tag [value]="traspaso.frecuencia | titlecase" [severity]="getFrecuenciaSeverity(traspaso.frecuencia)" [rounded]="true" /></td>
                                <td class="whitespace-nowrap">
                                    <div class="font-medium text-900">{{ traspaso.fechaEjecucion | date: 'd MMM yyyy' }}</div>
                                    <div class="text-xs text-500">{{ traspaso.fechaEjecucion | date: 'HH:mm' }}</div>
                                </td>
                                <td>
                                    <span class="kash-status" [class.kash-status-on]="traspaso.activo">{{ traspaso.activo ? 'Activo' : 'Pausado' }}</span>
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
                                <td><div class="flex flex-col gap-2"><p-skeleton width="60%" /><p-skeleton width="40%" height=".8rem" /></div></td>
                                <td><p-skeleton width="5rem" height="1.4rem" borderRadius="1rem" /></td>
                                <td><p-skeleton width="6rem" /></td>
                                <td><p-skeleton width="4rem" /></td>
                                <td><p-skeleton width="5rem" styleClass="ml-auto" /></td>
                                <td></td>
                            </tr>
                        </ng-template>

                        <ng-template #emptymessage>
                            <tr><td colspan="6"><ng-container *ngTemplateOutlet="vacio" /></td></tr>
                        </ng-template>
                    </p-table>
                    } @else {
                    <p-dataView
                        styleClass="kash-mobile-dataview"
                        [value]="traspasosStore.traspasos()"
                        [lazy]="true"
                        (onLazyLoad)="onLazyLoad($event)"
                        [rows]="pageSize()"
                        [totalRecords]="traspasosStore.totalRecords()"
                        [paginator]="true"
                        [loading]="traspasosStore.loading()"
                        [showCurrentPageReport]="true"
                        currentPageReportTemplate="{first}-{last} de {totalRecords}"
                    >
                        <ng-template #header>
                            <p-iconfield>
                                <p-inputicon styleClass="pi pi-search" />
                                <input pInputText type="text" [ngModel]="searchTerm()" (ngModelChange)="onSearchChange($event)" placeholder="Buscar traspasos programados..." class="w-full" />
                            </p-iconfield>
                        </ng-template>

                        <ng-template #list let-traspasos>
                            <div class="kash-list">
                                @for (traspaso of traspasos; track traspaso.id) {
                                    <div class="kash-list-item" [class.opacity-60]="!traspaso.activo" role="button" tabindex="0" (click)="editTraspaso(traspaso)" (keydown.enter)="editTraspaso(traspaso)" (kashSwipeEliminar)="deleteTraspaso(traspaso)">
                                        <div class="kash-list-icon kash-list-icon-traspaso"><i class="pi pi-sync"></i></div>
                                        <div class="flex-1 min-w-0">
                                            <div class="font-semibold text-900 truncate">{{ traspaso.cuentaOrigenNombre }} → {{ traspaso.cuentaDestinoNombre }}</div>
                                            <div class="text-xs text-500 truncate">{{ traspaso.frecuencia | titlecase }} · próxima {{ traspaso.fechaEjecucion | date: 'd MMM' }}@if (!traspaso.activo) { · pausado }</div>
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
                        <app-empty-state icon="pi pi-sync" titulo="No hay traspasos programados" descripcion="Programa los traspasos que se repiten (ahorro mensual, aportaciones…) y se harán solos.">
                            <p-button label="Nuevo traspaso programado" icon="pi pi-plus" (onClick)="openNew()" />
                        </app-empty-state>
                    </ng-template>

                    @if (layout.isMobileView()) {
                        <p-button class="kash-fab" icon="pi pi-plus" [rounded]="true" ariaLabel="Nuevo traspaso programado" (onClick)="openNew()" />
                    }
                </div>
            </div>
        </ngxc-base-page-template>

        <!-- Modal de Formulario -->
        <app-traspaso-programado-form-modal [visible]="dialog()" [traspasoProgramado]="currentTraspaso()" (save)="saveTraspaso($event)" (cancel)="hideDialog()" />
    `
})
export class TraspasosProgramadosListPage {
    /** Móvil (app instalada): tirar hacia abajo desde arriba recarga la lista. */
    private readonly recargaTactil = alArrastrarParaRecargar(() => this.refreshTable());

    traspasosStore = inject(TraspasosProgramadosStore);
    protected readonly layout = inject(LayoutService);
    private messageService = inject(MessageService);
    private readonly avisos = inject(AvisoService);

    @ViewChild('dt') dt!: Table;

    private searchSubject = new Subject<string>();

    // Signals para estado del componente
    pageSize = signal(10);
    pageNumber = signal(1);
    searchTerm = signal('');
    sortColumn = signal('fechaEjecucion');
    sortOrder = signal('desc');

    // Signals para el modal
    dialog = signal(false);
    currentTraspaso = signal<Partial<TraspasoProgramado> | null>(null);

    // Computed para el título del modal
    dialogTitle = computed(() => 
        this.currentTraspaso() ? 'Editar Traspaso Programado' : 'Nuevo Traspaso Programado'
    );

    readonly glossary: GlossaryConfig = {
        title: 'Glosario · Traspasos Programados',
        intro: 'Programaciones automáticas para mover dinero entre cuentas.',
        sections: [
            {
                title: 'Acciones',
                rows: [
                    { term: 'Nuevo Traspaso Programado', def: 'Abre el formulario para crear una programación.' },
                    { term: 'Actualizar', def: 'Recarga el listado con los datos más recientes.' }
                ]
            },
            {
                title: 'Columnas',
                rows: [
                    { term: 'Movimiento', def: 'Cuenta de origen → cuenta de destino del traspaso, con la descripción debajo.' },
                    { term: 'Importe', def: 'Cantidad a transferir en cada ejecución.' },
                    { term: 'Frecuencia', def: 'Periodicidad con la que se ejecuta.' },
                    { term: 'Próxima Ejecución', def: 'Fecha y hora estimada de la siguiente ejecución.' },
                    { term: 'Estado', def: 'Activo (punto verde) o Pausado (gris). Las programaciones pausadas se muestran atenuadas y no se ejecutan.' },
                    { term: 'Acciones', def: 'Permite editar o eliminar la programación.' }
                ]
            }
        ]
    };

    constructor() {
        // Detectar sincronización instantánea
        effect(() => {
            const syncing = this.traspasosStore.isSyncing();
            const lastUpdate = this.traspasosStore.lastUpdated();
            
            if (syncing && lastUpdate > 0) {
            }
        });

        // Debounce para búsqueda
        this.searchSubject
            .pipe(debounceTime(500), distinctUntilChanged())
            .subscribe((searchValue) => {
                this.searchTerm.set(searchValue);
                this.pageNumber.set(1);
                this.reloadTraspasos();
            });

        // Carga inicial
        this.reloadTraspasos();
    }

    onLazyLoad(event: TableLazyLoadEvent) {
        this.pageNumber.set((event.first! / event.rows!) + 1);
        this.pageSize.set(event.rows!);
        
        if (event.sortField) {
            this.sortColumn.set(event.sortField as string);
            this.sortOrder.set(event.sortOrder === 1 ? 'asc' : 'desc');
        }
        
        this.reloadTraspasos();
    }

    onSearchChange(value: string) {
        this.searchSubject.next(value);
    }

    reloadTraspasos() {
        this.traspasosStore.loadTraspasosProgramadosPaginated({
            page: this.pageNumber(),
            pageSize: this.pageSize(),
            searchTerm: this.searchTerm(),
            sortColumn: this.sortColumn(),
            sortOrder: this.sortOrder()
        });
    }

    refreshTable() {
        this.traspasosStore.clearCache();
        this.reloadTraspasos();
        this.messageService.add({
            severity: 'info',
            summary: 'Actualizado',
            detail: 'Lista de traspasos programados actualizada'
        });
    }

    openNew() {
        this.currentTraspaso.set(null);
        this.dialog.set(true);
    }

    editTraspaso(traspaso: TraspasoProgramado) {
        this.currentTraspaso.set({ ...traspaso });
        this.dialog.set(true);
    }

    hideDialog() {
        this.dialog.set(false);
        this.currentTraspaso.set(null);
    }

    // El formulario solo se cierra cuando el servidor confirma (el interceptor HTTP ya muestra el error).
    async saveTraspaso(traspaso: Partial<TraspasoProgramado>) {
        try {
            if (traspaso.id) {
                const { id, ...updateData } = traspaso;
                await this.traspasosStore.updateTraspaso({ id, traspaso: updateData });
                this.messageService.add({ severity: 'success', summary: 'Actualizado', detail: 'Traspaso programado actualizado correctamente' });
            } else {
                await this.traspasosStore.createTraspaso(traspaso as unknown as TraspasoProgramadoCreate);
                this.messageService.add({ severity: 'success', summary: 'Creado', detail: 'Traspaso programado creado correctamente' });
            }
            this.hideDialog();
        } catch {
            // El formulario sigue abierto para reintentar.
        }
    }

    deleteTraspaso(traspaso: TraspasoProgramado) {
        this.avisos.confirmar({
            message: `¿Está seguro de eliminar el traspaso programado de ${traspaso.cuentaOrigenNombre} a ${traspaso.cuentaDestinoNombre}?`,
            header: 'Confirmar Eliminación',
            icon: 'pi pi-exclamation-triangle',
            acceptLabel: 'Sí, eliminar',
            rejectLabel: 'Cancelar',
            acceptButtonStyleClass: 'p-button-danger',
            accept: () =>
                this.traspasosStore.deleteTraspaso(traspaso.id).then(
                    () =>
                        this.messageService.add({
                            severity: 'success',
                            summary: 'Eliminado',
                            detail: 'Traspaso programado eliminado correctamente'
                        }),
                    () => undefined // el interceptor HTTP ya muestra el error
                )
        });
    }

    getFrecuenciaSeverity(frecuencia: string): 'success' | 'info' | 'warn' | 'danger' {
        const severityMap: Record<string, 'success' | 'info' | 'warn' | 'danger'> = {
            'DIARIO': 'danger',
            'SEMANAL': 'warn',
            'MENSUAL': 'info',
            'ANUAL': 'success'
        };
        return severityMap[frecuencia] || 'info';
    }
}
