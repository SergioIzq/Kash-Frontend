import { SwipeEliminarDirective } from '@/shared/directives/swipe-eliminar.directive';
import { alArrastrarParaRecargar } from '@/layout/service/pull-to-refresh.service';
import { alPulsarNuevo } from '@/layout/service/accion-nuevo.service';
import { Component, inject, ChangeDetectionStrategy, ViewChild } from '@angular/core';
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
import { IngresosProgramadosStore } from '../stores/ingresos-programados.store';
import { IngresoProgramado } from '@/core/models/ingreso-programado.model';
import { BasePageComponent, BasePageTemplateComponent, ListLazyLoadEvent, HelpGlossaryComponent, GlossaryConfig } from '@sergioizq/ngx-crud-ui';
import { DataViewModule } from 'primeng/dataview';
import { TooltipModule } from 'primeng/tooltip';
import { LayoutService } from '@/layout/service/layout.service';
import { debounceTime, distinctUntilChanged, Subject } from 'rxjs';
import { IngresoProgramadoFormModalComponent } from '../components/ingreso-programado-form-modal.component';
import { HideAmountPipe } from '@/shared/pipes/hide-amount.pipe';
import { ActivatedRoute, Router } from '@angular/router';

@Component({
    selector: 'app-ingresos-programados-list-page',
    standalone: true,
    imports: [SwipeEliminarDirective, EmptyStateComponent, CommonModule, FormsModule, ButtonModule, InputTextModule, ToastModule, TableModule, ToolbarModule, InputIconModule, IconFieldModule, SkeletonModule, TagModule, DataViewModule, TooltipModule, BasePageTemplateComponent, IngresoProgramadoFormModalComponent, HelpGlossaryComponent, HideAmountPipe],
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
        <ngxc-base-page-template [loading]="ingresosStore.loading() && ingresosStore.ingresosProgramados().length === 0" [skeletonType]="'table'">
            <div class="card surface-ground px-2 py-3 md:px-6 md:py-5 lg:px-8">
                <div class="surface-card shadow-2 border-round p-4 md:p-6">

                    <p-toolbar styleClass="mb-4 gap-2 p-3 md:p-4">
                        <ng-template #start>
                            @if (!layout.isMobileView()) {
                                <p-button label="Nuevo ingreso programado" icon="pi pi-plus" (onClick)="openNew()" />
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
                        [value]="ingresosStore.ingresosProgramados()"
                        [loading]="ingresosStore.loading()"
                        [lazy]="true"
                        (onLazyLoad)="onLazyLoad($event)"
                        [paginator]="true"
                        [rows]="pageSize"
                        [totalRecords]="ingresosStore.totalRecords()"
                        [showCurrentPageReport]="true"
                        currentPageReportTemplate="Mostrando {first} a {last} de {totalRecords} ingresos programados"
                        [rowsPerPageOptions]="[10, 25, 50]"
                        [tableStyle]="{ 'min-width': '52rem' }"
                        styleClass="kash-table"
                        [rowHover]="true"
                        dataKey="id"
                    >
                        <ng-template #caption>
                            <div class="flex flex-col md:flex-row items-center justify-between gap-3 py-2">
                                <h5 class="m-0 font-semibold text-lg">Ingresos programados</h5>
                                <p-iconfield class="w-full md:w-auto">
                                    <p-inputicon styleClass="pi pi-search" />
                                    <input pInputText type="text" [(ngModel)]="searchTerm" (input)="onSearchChange($event)" placeholder="Buscar ingresos programados..." class="w-full md:w-72" />
                                </p-iconfield>
                            </div>
                        </ng-template>

                        <ng-template #header>
                            <tr>
                                <th>Concepto</th>
                                <th pSortableColumn="frecuencia" style="width: 9rem">Frecuencia <p-sortIcon field="frecuencia" /></th>
                                <th pSortableColumn="fechaEjecucion" style="width: 11rem">Próxima <p-sortIcon field="fechaEjecucion" /></th>
                                <th pSortableColumn="activo" style="width: 8rem">Estado <p-sortIcon field="activo" /></th>
                                <th pSortableColumn="importe" class="text-right" style="width: 9rem">Importe <p-sortIcon field="importe" /></th>
                                <th style="width: 6rem"><span class="sr-only">Acciones</span></th>
                            </tr>
                        </ng-template>

                        <ng-template #body let-ingreso>
                            <tr class="cursor-pointer" [class.opacity-60]="!ingreso.activo" (click)="editIngreso(ingreso)">
                                <td>
                                    <div class="flex flex-col gap-1 min-w-0">
                                        <span class="font-semibold text-900">{{ ingreso.conceptoNombre || 'Sin concepto' }}</span>
                                        <span class="text-sm text-500">{{ ingreso.clienteNombre }}@if (ingreso.clienteNombre && ingreso.cuentaNombre) { · }{{ ingreso.cuentaNombre }}</span>
                                    </div>
                                </td>
                                <td><p-tag [value]="ingreso.frecuencia | titlecase" [severity]="getFrecuenciaSeverity(ingreso.frecuencia)" [rounded]="true" /></td>
                                <td class="whitespace-nowrap">
                                    <div class="font-medium text-900">{{ ingreso.fechaEjecucion | date: 'd MMM yyyy' }}</div>
                                    <div class="text-xs text-500">{{ ingreso.fechaEjecucion | date: 'HH:mm' }}</div>
                                </td>
                                <td>
                                    <span class="kash-status" [class.kash-status-on]="ingreso.activo">{{ ingreso.activo ? 'Activo' : 'Pausado' }}</span>
                                </td>
                                <td class="text-right whitespace-nowrap">
                                    @if (ingreso.interesAnual != null) {
                                        <span class="font-semibold text-green-500" pTooltip="Cuenta remunerada: se calcula sobre el saldo en cada ejecución">{{ ingreso.interesAnual | number: '1.0-2' }} % TAE</span>
                                    } @else {
                                        <span class="font-semibold text-green-500">+ {{ ingreso.importe | hideAmount:'currency' }}</span>
                                    }
                                </td>
                                <td class="text-right">
                                    <div class="kash-row-actions">
                                        <p-button icon="pi pi-pencil" severity="secondary" [text]="true" [rounded]="true" ariaLabel="Editar" pTooltip="Editar" tooltipPosition="top" (click)="$event.stopPropagation(); editIngreso(ingreso)" />
                                        <p-button icon="pi pi-trash" severity="danger" [text]="true" [rounded]="true" ariaLabel="Eliminar" pTooltip="Eliminar" tooltipPosition="top" (click)="$event.stopPropagation(); deleteIngreso(ingreso)" />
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
                        [value]="ingresosStore.ingresosProgramados()"
                        [lazy]="true"
                        (onLazyLoad)="onLazyLoad($event)"
                        [rows]="pageSize"
                        [totalRecords]="ingresosStore.totalRecords()"
                        [paginator]="true"
                        [loading]="ingresosStore.loading()"
                        [showCurrentPageReport]="true"
                        currentPageReportTemplate="{first}-{last} de {totalRecords}"
                    >
                        <ng-template #header>
                            <p-iconfield>
                                <p-inputicon styleClass="pi pi-search" />
                                <input pInputText type="text" [(ngModel)]="searchTerm" (input)="onSearchChange($event)" placeholder="Buscar ingresos programados..." class="w-full" />
                            </p-iconfield>
                        </ng-template>

                        <ng-template #list let-ingresos>
                            <div class="kash-list">
                                @for (ingreso of ingresos; track ingreso.id) {
                                    <div class="kash-list-item" [class.opacity-60]="!ingreso.activo" role="button" tabindex="0" (click)="editIngreso(ingreso)" (keydown.enter)="editIngreso(ingreso)" (kashSwipeEliminar)="deleteIngreso(ingreso)">
                                        <div class="kash-list-icon kash-list-icon-ingreso"><i class="pi pi-sync"></i></div>
                                        <div class="flex-1 min-w-0">
                                            <div class="font-semibold text-900 truncate">{{ ingreso.conceptoNombre || 'Sin concepto' }}</div>
                                            <div class="text-xs text-500 truncate">{{ ingreso.frecuencia | titlecase }} · próxima {{ ingreso.fechaEjecucion | date: 'd MMM' }}@if (!ingreso.activo) { · pausado }</div>
                                        </div>
                                        <div class="flex items-center gap-1">
                                            @if (ingreso.interesAnual != null) {
                                                <span class="font-semibold text-green-500 whitespace-nowrap">{{ ingreso.interesAnual | number: '1.0-2' }} % TAE</span>
                                            } @else {
                                                <span class="font-semibold text-green-500 whitespace-nowrap">+ {{ ingreso.importe | hideAmount:'currency' }}</span>
                                            }
                                            <p-button icon="pi pi-trash" severity="danger" [text]="true" [rounded]="true" size="small" ariaLabel="Eliminar" (click)="$event.stopPropagation(); deleteIngreso(ingreso)" />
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
                        <app-empty-state icon="pi pi-sync" titulo="No hay ingresos programados" descripcion="Programa los ingresos que se repiten (nómina, alquileres cobrados…) y se registrarán solos.">
                            <p-button label="Nuevo ingreso programado" icon="pi pi-plus" (onClick)="openNew()" />
                        </app-empty-state>
                    </ng-template>

                    @if (layout.isMobileView()) {
                        <p-button class="kash-fab" icon="pi pi-plus" [rounded]="true" ariaLabel="Nuevo ingreso programado" (onClick)="openNew()" />
                    }
                </div>
            </div>
        </ngxc-base-page-template>

        <!-- Modal de Formulario -->
        <app-ingreso-programado-form-modal [visible]="ingresoDialog" [ingresoProgramado]="currentIngreso" (save)="saveIngreso($event)" (cancel)="hideDialog()" />
    `
})
export class IngresosProgramadosListPage extends BasePageComponent {
    /** Móvil (app instalada): tirar hacia abajo desde arriba recarga la lista. */
    private readonly recargaTactil = alArrastrarParaRecargar(() => this.refreshTable(false));
    private readonly nuevoTactil = alPulsarNuevo(() => this.openNew());

    ingresosStore = inject(IngresosProgramadosStore);
    protected readonly layout = inject(LayoutService);

    protected override loadingSignal = this.ingresosStore.loading;
    protected override skeletonType = 'table' as const;

    readonly glossary: GlossaryConfig = {
        title: 'Glosario · Ingresos Programados',
        intro: 'Programaciones automáticas para registrar ingresos recurrentes.',
        sections: [
            {
                title: 'Acciones',
                rows: [
                    { term: 'Nuevo Ingreso Programado', def: 'Abre el formulario para crear una programación.' },
                    { term: 'Actualizar', def: 'Recarga el listado con los datos más recientes.' }
                ]
            },
            {
                title: 'Columnas',
                rows: [
                    { term: 'Concepto', def: 'Concepto del movimiento programado; debajo, el tercero y la cuenta.' },
                    { term: 'Importe', def: 'Valor del ingreso programado.' },
                    { term: 'Frecuencia', def: 'Periodicidad con la que se ejecuta.' },
                    { term: 'Próxima Ejecución', def: 'Fecha y hora estimada de la siguiente ejecución.' },
                    { term: 'Estado', def: 'Activo (punto verde) o Pausado (gris). Las programaciones pausadas se muestran atenuadas y no se ejecutan.' },
                    { term: 'Acciones', def: 'Permite editar o eliminar la programación.' }
                ]
            }
        ]
    };

    @ViewChild('dt') dt!: Table;

    private searchSubject = new Subject<string>();

    pageSize: number = 10;
    pageNumber: number = 1;
    searchTerm: string = '';
    sortColumn: string = 'fechaEjecucion';
    sortOrder: string = 'asc';

    // Propiedades del modal
    ingresoDialog: boolean = false;
    currentIngreso: Partial<IngresoProgramado> | null = null;

    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);

    constructor() {
        super();
        // Desde Cuentas → "Remunerar": abre el alta ya preparada como cuenta remunerada.
        const q = this.route.snapshot.queryParamMap;
        const cuentaId = q.get('remunerar');
        if (cuentaId) {
            this.currentIngreso = { cuentaId, cuentaNombre: q.get('cuenta') ?? '', conceptoNombre: 'Intereses', categoriaNombre: 'Intereses', interesAnual: null };
            this.ingresoDialog = true;
            this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
        }
        this.searchSubject.pipe(debounceTime(500), distinctUntilChanged()).subscribe((searchValue) => {
            this.searchTerm = searchValue;
            this.pageNumber = 1;
            this.reloadIngresos();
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

        this.reloadIngresos();
    }

    onSearchChange(event: Event) {
        const value = (event.target as HTMLInputElement).value;
        this.searchSubject.next(value);
    }

    private reloadIngresos() {
        this.ingresosStore.loadIngresosProgramadosPaginated({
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
        this.reloadIngresos();
        if (avisar) this.showInfo('Datos actualizados', 'Actualización');
    }

    openNew() {
        this.currentIngreso = null;
        this.ingresoDialog = true;
    }

    editIngreso(ingreso: IngresoProgramado) {
        this.currentIngreso = { ...ingreso };
        this.ingresoDialog = true;
    }

    hideDialog() {
        this.ingresoDialog = false;
        this.currentIngreso = null;
    }

    // El formulario solo se cierra cuando el servidor confirma (el interceptor HTTP ya muestra el error).
    async saveIngreso(ingreso: Partial<IngresoProgramado>) {
        try {
            if (ingreso.id) {
                await this.ingresosStore.update(ingreso.id, ingreso);
                this.showSuccess('Ingreso programado actualizado correctamente');
            } else {
                await this.ingresosStore.createIngreso(ingreso);
                this.showSuccess('Ingreso programado creado correctamente');
            }
            this.hideDialog();
        } catch {
            // El formulario sigue abierto para reintentar.
        }
    }

    deleteIngreso(ingreso: IngresoProgramado) {
        this.confirmAction(
            `¿Estás seguro de eliminar este ingreso programado?`,
            () =>
                this.ingresosStore.deleteIngreso(ingreso.id).then(
                    () => this.showSuccess('Ingreso programado eliminado correctamente'),
                    () => undefined // el interceptor HTTP ya muestra el error
                ),
            {
                header: 'Confirmar eliminación',
                acceptLabel: 'Sí, eliminar',
                rejectLabel: 'Cancelar'
            }
        );
    }

    getFrecuenciaSeverity(frecuencia: string): 'success' | 'info' | 'warn' | 'danger' {
        switch (frecuencia) {
            case 'DIARIO':
                return 'danger';
            case 'SEMANAL':
                return 'warn';
            case 'MENSUAL':
                return 'info';
            case 'ANUAL':
                return 'success';
            default:
                return 'info';
        }
    }
}
