import { SwipeEliminarDirective } from '@/shared/directives/swipe-eliminar.directive';
import { alArrastrarParaRecargar } from '@/layout/service/pull-to-refresh.service';
import { alPulsarNuevo } from '@/layout/service/accion-nuevo.service';
import { ChangeDetectorRef, Component, inject, ChangeDetectionStrategy, ViewChild, signal } from '@angular/core';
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
import { GastosProgramadosStore } from '../stores/gastos-programados.store';
import { GastoProgramado } from '@/core/models/gasto-programado.model';
import { BasePageComponent, BasePageTemplateComponent, ListLazyLoadEvent, HelpGlossaryComponent, GlossaryConfig } from '@sergioizq/ngx-crud-ui';
import { DataViewModule } from 'primeng/dataview';
import { TooltipModule } from 'primeng/tooltip';
import { LayoutService } from '@/layout/service/layout.service';
import { debounceTime, distinctUntilChanged, Subject } from 'rxjs';
import { GastoProgramadoFormModalComponent } from '../components/gasto-programado-form-modal.component';
import { HideAmountPipe } from '@/shared/pipes/hide-amount.pipe';
import { SugerenciasRecurrentesComponent } from '../components/sugerencias-recurrentes.component';
import { GastoProgramadoService } from '@/core/services/api/gasto-programado.service';
import { firstValueFrom } from 'rxjs';
import { Router } from '@angular/router';

@Component({
    selector: 'app-gastos-programados-list-page',
    standalone: true,
    imports: [SwipeEliminarDirective, EmptyStateComponent, CommonModule, FormsModule, ButtonModule, InputTextModule, ToastModule, TableModule, ToolbarModule, InputIconModule, IconFieldModule, SkeletonModule, TagModule, DataViewModule, TooltipModule, BasePageTemplateComponent, GastoProgramadoFormModalComponent, HelpGlossaryComponent, HideAmountPipe, SugerenciasRecurrentesComponent],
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
        <ngxc-base-page-template [loading]="gastosStore.loading() && gastosStore.gastosProgramados().length === 0" [skeletonType]="'table'">
            <div class="card surface-ground px-2 py-3 md:px-6 md:py-5 lg:px-8">
                <div class="surface-card shadow-2 border-round p-4 md:p-6">

                    <p-toolbar styleClass="mb-4 gap-2 p-3 md:p-4">
                        <ng-template #start>
                            @if (!layout.isMobileView()) {
                                <p-button label="Nuevo gasto programado" icon="pi pi-plus" (onClick)="openNew()" />
                            }
                        </ng-template>

                        <ng-template #end>
                            <ngxc-help-glossary [config]="glossary" class="mr-2" />
                            <p-button icon="pi pi-refresh" severity="secondary" [text]="true" [rounded]="true" (onClick)="refreshTable()" pTooltip="Actualizar" ariaLabel="Actualizar" />
                        </ng-template>
                    </p-toolbar>

                    <app-sugerencias-recurrentes [refresco]="refrescoSugerencias()" (programar)="programarSugerencia($event)" (actualizar)="actualizarImporte($event)" />
                    @if (!layout.isMobileView()) {
                    <p-table
                        #dt
                        [value]="gastosStore.gastosProgramados()"
                        [loading]="gastosStore.loading()"
                        [lazy]="true"
                        (onLazyLoad)="onLazyLoad($event)"
                        [paginator]="true"
                        [rows]="pageSize"
                        [totalRecords]="gastosStore.totalRecords()"
                        [showCurrentPageReport]="true"
                        currentPageReportTemplate="Mostrando {first} a {last} de {totalRecords} gastos programados"
                        [rowsPerPageOptions]="[10, 25, 50]"
                        [tableStyle]="{ 'min-width': '52rem' }"
                        styleClass="kash-table"
                        [rowHover]="true"
                        dataKey="id"
                    >
                        <ng-template #caption>
                            <div class="flex flex-col md:flex-row items-center justify-between gap-3 py-2">
                                <h5 class="m-0 font-semibold text-lg">Gastos programados</h5>
                                <p-iconfield class="w-full md:w-auto">
                                    <p-inputicon styleClass="pi pi-search" />
                                    <input pInputText type="text" [(ngModel)]="searchTerm" (input)="onSearchChange($event)" placeholder="Buscar gastos programados..." class="w-full md:w-72" />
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

                        <ng-template #body let-gasto>
                            <tr class="cursor-pointer" [class.opacity-60]="!gasto.activo" (click)="editGasto(gasto)">
                                <td>
                                    <div class="flex flex-col gap-1 min-w-0">
                                        <span class="font-semibold text-900">{{ gasto.conceptoNombre || 'Sin concepto' }}</span>
                                        <span class="text-sm text-500">{{ gasto.proveedorNombre }}@if (gasto.proveedorNombre && gasto.cuentaNombre) { · }{{ gasto.cuentaNombre }}</span>
                                    </div>
                                </td>
                                <td><p-tag [value]="gasto.frecuencia | titlecase" [severity]="getFrecuenciaSeverity(gasto.frecuencia)" [rounded]="true" /></td>
                                <td class="whitespace-nowrap">
                                    <div class="font-medium text-900">{{ gasto.fechaEjecucion | date: 'd MMM yyyy' }}</div>
                                    <div class="text-xs text-500">{{ gasto.fechaEjecucion | date: 'HH:mm' }}</div>
                                </td>
                                <td>
                                    <span class="kash-status" [class.kash-status-on]="gasto.activo">{{ gasto.activo ? 'Activo' : 'Pausado' }}</span>
                                </td>
                                <td class="text-right whitespace-nowrap">
                                    <span class="font-semibold text-red-500">- {{ gasto.importe | hideAmount:'currency' }}</span>
                                </td>
                                <td class="text-right">
                                    <div class="kash-row-actions">
                                        <p-button icon="pi pi-pencil" severity="secondary" [text]="true" [rounded]="true" ariaLabel="Editar" pTooltip="Editar" tooltipPosition="top" (click)="$event.stopPropagation(); editGasto(gasto)" />
                                        <p-button icon="pi pi-trash" severity="danger" [text]="true" [rounded]="true" ariaLabel="Eliminar" pTooltip="Eliminar" tooltipPosition="top" (click)="$event.stopPropagation(); deleteGasto(gasto)" />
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
                        [value]="gastosStore.gastosProgramados()"
                        [lazy]="true"
                        (onLazyLoad)="onLazyLoad($event)"
                        [rows]="pageSize"
                        [totalRecords]="gastosStore.totalRecords()"
                        [paginator]="true"
                        [loading]="gastosStore.loading()"
                        [showCurrentPageReport]="true"
                        currentPageReportTemplate="{first}-{last} de {totalRecords}"
                    >
                        <ng-template #header>
                            <p-iconfield>
                                <p-inputicon styleClass="pi pi-search" />
                                <input pInputText type="text" [(ngModel)]="searchTerm" (input)="onSearchChange($event)" placeholder="Buscar gastos programados..." class="w-full" />
                            </p-iconfield>
                        </ng-template>

                        <ng-template #list let-gastos>
                            <div class="kash-list">
                                @for (gasto of gastos; track gasto.id) {
                                    <div class="kash-list-item" [class.opacity-60]="!gasto.activo" role="button" tabindex="0" (click)="editGasto(gasto)" (keydown.enter)="editGasto(gasto)" (kashSwipeEliminar)="deleteGasto(gasto)">
                                        <div class="kash-list-icon kash-list-icon-gasto"><i class="pi pi-sync"></i></div>
                                        <div class="flex-1 min-w-0">
                                            <div class="font-semibold text-900 truncate">{{ gasto.conceptoNombre || 'Sin concepto' }}</div>
                                            <div class="text-xs text-500 truncate">{{ gasto.frecuencia | titlecase }} · próxima {{ gasto.fechaEjecucion | date: 'd MMM' }}@if (!gasto.activo) { · pausado }</div>
                                        </div>
                                        <div class="flex items-center gap-1">
                                            <span class="font-semibold text-red-500 whitespace-nowrap">- {{ gasto.importe | hideAmount:'currency' }}</span>
                                            <p-button icon="pi pi-trash" severity="danger" [text]="true" [rounded]="true" size="small" ariaLabel="Eliminar" (click)="$event.stopPropagation(); deleteGasto(gasto)" />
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
                        <app-empty-state icon="pi pi-sync" titulo="No hay gastos programados" descripcion="Programa los gastos que se repiten (alquiler, suscripciones…) y se registrarán solos.">
                            <p-button label="Nuevo gasto programado" icon="pi pi-plus" (onClick)="openNew()" />
                        </app-empty-state>
                    </ng-template>

                    @if (layout.isMobileView()) {
                        <p-button class="kash-fab" icon="pi pi-plus" [rounded]="true" ariaLabel="Nuevo gasto programado" (onClick)="openNew()" />
                    }
                </div>
            </div>
        </ngxc-base-page-template>

        <!-- Modal de Formulario -->
        <app-gasto-programado-form-modal [visible]="gastoDialog" [gastoProgramado]="currentGasto" (save)="saveGasto($event)" (cancel)="hideDialog()" />
    `
})
export class GastosProgramadosListPage extends BasePageComponent {
    /** Móvil (app instalada): tirar hacia abajo desde arriba recarga la lista. */
    private readonly recargaTactil = alArrastrarParaRecargar(() => this.refreshTable(false));
    private readonly nuevoTactil = alPulsarNuevo(() => this.openNew());

    gastosStore = inject(GastosProgramadosStore);
    protected readonly layout = inject(LayoutService);
    private readonly gastoProgramadoService = inject(GastoProgramadoService);
    private readonly cdr = inject(ChangeDetectorRef);

    protected override loadingSignal = this.gastosStore.loading;
    protected override skeletonType = 'table' as const;

    readonly glossary: GlossaryConfig = {
        title: 'Glosario · Gastos Programados',
        intro: 'Programaciones automáticas para registrar gastos recurrentes.',
        sections: [
            {
                title: 'Acciones',
                rows: [
                    { term: 'Nuevo Gasto Programado', def: 'Abre el formulario para crear una programación.' },
                    { term: 'Actualizar', def: 'Recarga el listado con los datos más recientes.' }
                ]
            },
            {
                title: 'Columnas',
                rows: [
                    { term: 'Concepto', def: 'Concepto del movimiento programado; debajo, el tercero y la cuenta.' },
                    { term: 'Importe', def: 'Valor del gasto programado.' },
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
    gastoDialog: boolean = false;
    /** Se incrementa al guardar para recalcular las sugerencias de gastos recurrentes. */
    refrescoSugerencias = signal(0);
    currentGasto: Partial<GastoProgramado> | null = null;

    constructor() {
        super();
        // "Hacer recurrente" desde un gasto: llega con el alta ya rellena (estado de la navegación, no la URL).
        const programar = inject(Router).currentNavigation()?.extras.state?.['programar'] as Partial<GastoProgramado> | undefined;
        if (programar) this.programarSugerencia(programar);

        this.searchSubject.pipe(debounceTime(500), distinctUntilChanged()).subscribe((searchValue) => {
            this.searchTerm = searchValue;
            this.pageNumber = 1;
            this.reloadGastos();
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

        this.reloadGastos();
    }

    onSearchChange(event: Event) {
        const value = (event.target as HTMLInputElement).value;
        this.searchSubject.next(value);
    }

    private reloadGastos() {
        this.gastosStore.loadGastosProgramadosPaginated({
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
        this.reloadGastos();
        if (avisar) this.showInfo('Datos actualizados', 'Actualización');
    }

    /** Abre el alta con los datos de una sugerencia de gasto recurrente. */
    programarSugerencia(prefill: Partial<GastoProgramado>) {
        this.currentGasto = prefill;
        this.gastoDialog = true;
    }

    /** Subida de precio detectada: abre el programado con el importe nuevo para revisarlo y guardar. */
    async actualizarImporte({ programadoId, importe }: { programadoId: string; importe: number }) {
        try {
            const programado = await firstValueFrom(this.gastoProgramadoService.getById(programadoId));
            this.currentGasto = { ...programado, importe };
            this.gastoDialog = true;
            this.cdr.markForCheck();
        } catch {
            // El interceptor HTTP ya avisa del error.
        }
    }

    openNew() {
        this.currentGasto = null;
        this.gastoDialog = true;
    }

    editGasto(gasto: GastoProgramado) {
        this.currentGasto = { ...gasto };
        this.gastoDialog = true;
    }

    hideDialog() {
        this.gastoDialog = false;
        this.currentGasto = null;
    }

    // El formulario solo se cierra cuando el servidor confirma (el interceptor HTTP ya muestra el error).
    async saveGasto(gasto: Partial<GastoProgramado>) {
        try {
            if (gasto.id) {
                await this.gastosStore.update(gasto.id, gasto);
                this.showSuccess('Gasto programado actualizado correctamente');
            } else {
                await this.gastosStore.createGasto(gasto);
                this.showSuccess('Gasto programado creado correctamente');
                this.refrescoSugerencias.update((v) => v + 1);
            }
            this.hideDialog();
        } catch {
            // El formulario sigue abierto para reintentar.
        }
    }

    deleteGasto(gasto: GastoProgramado) {
        this.confirmAction(
            `¿Estás seguro de eliminar este gasto programado?`,
            () =>
                this.gastosStore.deleteGasto(gasto.id).then(
                    () => this.showSuccess('Gasto programado eliminado correctamente'),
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
