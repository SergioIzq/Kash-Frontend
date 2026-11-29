import { Component, inject, ChangeDetectionStrategy, signal, computed, effect, ViewChild, OnDestroy, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Subject, firstValueFrom } from 'rxjs';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { ToastModule } from 'primeng/toast';
import { Table, TableModule } from 'primeng/table';
import { ToolbarModule } from 'primeng/toolbar';
import { TagModule } from 'primeng/tag';
import { InputIconModule } from 'primeng/inputicon';
import { IconFieldModule } from 'primeng/iconfield';
import { SkeletonModule } from 'primeng/skeleton';
import { DatePickerModule } from 'primeng/datepicker';
import { SelectButtonModule } from 'primeng/selectbutton';
import { SelectModule } from 'primeng/select';
import { InputNumberModule } from 'primeng/inputnumber';
import { IngresosStore } from '../stores/ingresos.store';
import { Ingreso, IngresoCreate } from '@/core/models';
import { HttpErrorLike } from '@/core/models/error-response.model';
import { IngresoFormModalComponent } from '../components/ingreso-form-modal.component';
import { BasePageComponent, BasePageTemplateComponent, HelpGlossaryComponent, GlossaryConfig, ListLazyLoadEvent } from '@sergioizq/ngx-crud-ui';
import { DataViewModule } from 'primeng/dataview';
import { LayoutService } from '@/layout/service/layout.service';
import { TransaccionesHabitualesChipsComponent, TransaccionHabitualSeleccionada, ExportarExcelDialogComponent, ExportarExcelFiltros } from '@/shared/components';
import { IngresoService } from '@/core/services/api/ingreso.service';
import { HideAmountPipe } from '@/shared/pipes/hide-amount.pipe';
import { calcularRangoFecha, FiltroPeriodoRapido } from '@/shared/utils/rango-fecha.util';
import { guardarPreferencias, leerPreferencias, valoresUnicos } from '@/shared/utils/preferencias-listado.util';

const CLAVE_PREFERENCIAS = 'kash_ingresos_listado';

@Component({
    selector: 'app-ingresos-list-page',
    standalone: true,
    imports: [
        CommonModule,
        FormsModule,
        ButtonModule,
        InputTextModule,
        ToastModule,
        TableModule,
        ToolbarModule,
        TagModule,
        InputIconModule,
        IconFieldModule,
        SkeletonModule,
        DataViewModule,
        DatePickerModule,
        SelectButtonModule,
        SelectModule,
        InputNumberModule,
        IngresoFormModalComponent,
        BasePageTemplateComponent,
        HelpGlossaryComponent,
        TransaccionesHabitualesChipsComponent,
        ExportarExcelDialogComponent,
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
        <ngxc-base-page-template [loading]="vista() === 'historial' && ingresosStore.loading() && ingresosStore.ingresos().length === 0" [skeletonType]="'table'">
            <div class="card surface-ground px-4 py-5 md:px-6 lg:px-8">
                <div class="surface-card shadow-2 border-round p-6">
                    <app-transacciones-habituales-chips tipo="ingreso" [refresco]="habitualesRefresco()" (seleccionar)="onHabitualSeleccionado($event)" />

                    <p-toolbar styleClass="mb-6 gap-2 p-6">
                        <ng-template #start>
                            <p-button label="Nuevo Ingreso" icon="pi pi-plus" severity="secondary" class="mr-2" (onClick)="openNew()" />
                        </ng-template>

                        <ng-template #end>
                            <ngxc-help-glossary [config]="glossary" class="mr-2" />
                            <p-button icon="pi pi-refresh" severity="secondary" outlined (onClick)="refreshTable()" pTooltip="Actualizar" class="mr-2" />
                            <p-button label="Exportar" icon="pi pi-upload" severity="secondary" (onClick)="exportarDialogVisible.set(true)" />
                        </ng-template>
                    </p-toolbar>

                    <div class="mb-4">
                        <p-selectbutton [options]="vistas" optionLabel="label" optionValue="value" [ngModel]="vista()" (ngModelChange)="vista.set($event)" [allowEmpty]="false" />
                    </div>

                    @if (vista() === 'periodo') {
                    <div class="mb-6">
                        <div class="flex flex-col md:flex-row md:items-center gap-3 mb-3">
                            <h5 class="m-0 font-semibold text-lg">Movimientos</h5>
                            <div class="flex flex-wrap items-center gap-2">
                                <p-button label="Hoy" size="small" [outlined]="filtroPeriodoActivo() !== 'hoy'" (onClick)="seleccionarFiltroPeriodo('hoy')" />
                                <p-button label="Esta semana" size="small" [outlined]="filtroPeriodoActivo() !== 'semana'" (onClick)="seleccionarFiltroPeriodo('semana')" />
                                <p-button label="Este mes" size="small" [outlined]="filtroPeriodoActivo() !== 'mes'" (onClick)="seleccionarFiltroPeriodo('mes')" />
                                <p-datePicker
                                    [ngModel]="rangoPersonalizado()"
                                    (ngModelChange)="onRangoPersonalizadoChange($event)"
                                    selectionMode="range"
                                    dateFormat="dd/mm/yy"
                                    [showIcon]="true"
                                    [readonlyInput]="true"
                                    placeholder="Rango personalizado"
                                    appendTo="body"
                                    styleClass="w-full md:w-auto"
                                />
                            </div>
                        </div>

                        <div class="flex flex-wrap items-center gap-2 mb-3">
                            <p-select [options]="categoriasPeriodo()" [ngModel]="filtroCategoria()" (ngModelChange)="filtroCategoria.set($event)" [showClear]="true" placeholder="Categoría" styleClass="w-full md:w-48" appendTo="body" />
                            <p-select [options]="cuentasPeriodo()" [ngModel]="filtroCuenta()" (ngModelChange)="filtroCuenta.set($event)" [showClear]="true" placeholder="Cuenta" styleClass="w-full md:w-48" appendTo="body" />
                            <p-inputnumber [ngModel]="importeMin()" (ngModelChange)="importeMin.set($event)" mode="currency" currency="EUR" locale="es-ES" placeholder="Importe mín." inputStyleClass="w-full md:w-32" />
                            <p-inputnumber [ngModel]="importeMax()" (ngModelChange)="importeMax.set($event)" mode="currency" currency="EUR" locale="es-ES" placeholder="Importe máx." inputStyleClass="w-full md:w-32" />
                            @if (hayFiltros()) {
                                <p-button label="Limpiar filtros" icon="pi pi-filter-slash" [text]="true" size="small" (onClick)="limpiarFiltros()" />
                            }
                        </div>

                        @if (!layout.isMobileView()) {
                        <div class="overflow-x-auto">
                            <p-table
                                [value]="movimientosFiltrados()"
                                [paginator]="true"
                                [rows]="10"
                                [loading]="ingresosStore.loadingMovimientosPeriodo()"
                                [loadingIcon]="'none'"
                                [tableStyle]="{ 'min-width': '75rem' }"
                                styleClass="p-datatable-gridlines p-datatable-loading-icon-none"
                                [rowHover]="true"
                                dataKey="id"
                                currentPageReportTemplate="Mostrando {first} a {last} de {totalRecords} movimientos"
                                [showCurrentPageReport]="true"
                                [rowsPerPageOptions]="[10, 20, 30]"
                                sortField="fecha"
                                [sortOrder]="-1"
                            >
                                <ng-template #header>
                                    <tr>
                                        <th pSortableColumn="fecha" style="min-width:10rem; padding: 1rem">
                                            Fecha
                                            <p-sortIcon field="fecha" />
                                        </th>
                                        <th pSortableColumn="personaNombre" style="min-width:12rem">
                                            Persona
                                            <p-sortIcon field="personaNombre" />
                                        </th>
                                        <th pSortableColumn="formaPagoNombre" style="min-width:12rem">
                                            Forma de Pago
                                            <p-sortIcon field="formaPagoNombre" />
                                        </th>
                                        <th pSortableColumn="clienteNombre" style="min-width:12rem">
                                            Cliente
                                            <p-sortIcon field="clienteNombre" />
                                        </th>
                                        <th pSortableColumn="conceptoNombre" style="min-width:14rem">
                                            Concepto
                                            <p-sortIcon field="conceptoNombre" />
                                        </th>
                                        <th pSortableColumn="cuentaNombre" style="min-width:12rem">
                                            Cuenta
                                            <p-sortIcon field="cuentaNombre" />
                                        </th>
                                        <th pSortableColumn="importe" style="min-width:10rem">
                                            Importe
                                            <p-sortIcon field="importe" />
                                        </th>
                                        <th style="min-width:11rem">Acciones</th>
                                    </tr>
                                </ng-template>

                                <ng-template #body let-ingreso>
                                    <tr>
                                        <td style="padding: 1rem">{{ ingreso.fecha | date: 'dd/MM/yyyy' }}</td>
                                        <td>{{ ingreso.personaNombre || '-' }}</td>
                                        <td>{{ ingreso.formaPagoNombre || '-' }}</td>
                                        <td>{{ ingreso.clienteNombre || '-' }}</td>
                                        <td style="padding: 1rem">
                                            <div class="flex flex-col">
                                                <span class="font-semibold">{{ ingreso.conceptoNombre }}</span>
                                                @if (ingreso.descripcion) {
                                                    <small class="text-500">{{ ingreso.descripcion }}</small>
                                                }
                                            </div>
                                        </td>
                                        <td>{{ ingreso.cuentaNombre || '-' }}</td>
                                        <td>
                                            <span class="font-bold text-green-500">+ {{ ingreso.importe | hideAmount:'currency' }}</span>
                                        </td>
                                        <td>
                                            <div class="flex flex-nowrap gap-2">
                                                <p-button icon="pi pi-pencil" [rounded]="true" [outlined]="true" (click)="editIngreso(ingreso)" pTooltip="Editar" />
                                                <p-button icon="pi pi-copy" severity="secondary" [rounded]="true" [outlined]="true" (click)="duplicarIngreso(ingreso)" pTooltip="Duplicar con fecha de hoy" />
                                                <p-button icon="pi pi-trash" severity="danger" [rounded]="true" [outlined]="true" (click)="deleteIngreso(ingreso)" />
                                            </div>
                                        </td>
                                    </tr>
                                </ng-template>

                                <ng-template #emptymessage>
                                    <tr>
                                        <td colspan="8" style="padding: 2rem">
                                            <div class="text-center py-6">
                                                <i class="pi pi-calendar-times text-500 text-4xl mb-3"></i>
                                                <p class="text-900 font-semibold mb-1">No hay movimientos en este periodo</p>
                                            </div>
                                        </td>
                                    </tr>
                                </ng-template>
                            </p-table>
                        </div>
                        } @else {
                        <p-dataView styleClass="kash-mobile-dataview" [value]="movimientosFiltrados()" [rows]="10" [paginator]="true" [loading]="ingresosStore.loadingMovimientosPeriodo()" [showCurrentPageReport]="true" currentPageReportTemplate="{first}-{last} de {totalRecords}">
                            <ng-template #list let-movimientos>
                                <div class="flex flex-col gap-4 pt-4">
                                    @for (ingreso of movimientos; track ingreso.id) {
                                        <div class="surface-card rounded-xl border border-surface-200 dark:border-surface-700 border-l-4 border-l-green-500 shadow-sm p-4">
                                            <div class="flex justify-between items-start gap-3 pb-3 border-b border-surface-200 dark:border-surface-700">
                                                <div class="flex flex-col min-w-0">
                                                    <span class="font-semibold text-base text-900 truncate">{{ ingreso.conceptoNombre }}</span>
                                                    <span class="text-xs text-500 flex items-center gap-1 mt-1">
                                                        <i class="pi pi-calendar" style="font-size: 0.75rem"></i>{{ ingreso.fecha | date: 'dd/MM/yyyy' }}
                                                    </span>
                                                </div>
                                                <span class="font-bold text-green-500 text-lg whitespace-nowrap">+ {{ ingreso.importe | hideAmount:'currency' }}</span>
                                            </div>

                                            <div class="grid grid-cols-2 gap-x-4 gap-y-3 py-3">
                                                <div class="flex flex-col gap-1 min-w-0">
                                                    <span class="text-xs text-400 uppercase tracking-wide"><i class="pi pi-user mr-1"></i>Cliente</span>
                                                    <span class="text-sm text-700 truncate">{{ ingreso.clienteNombre || '—' }}</span>
                                                </div>
                                                <div class="flex flex-col gap-1 min-w-0">
                                                    <span class="text-xs text-400 uppercase tracking-wide"><i class="pi pi-id-card mr-1"></i>Persona</span>
                                                    <span class="text-sm text-700 truncate">{{ ingreso.personaNombre || '—' }}</span>
                                                </div>
                                                <div class="flex flex-col gap-1 min-w-0">
                                                    <span class="text-xs text-400 uppercase tracking-wide"><i class="pi pi-credit-card mr-1"></i>Forma de Pago</span>
                                                    <span class="text-sm text-700 truncate">{{ ingreso.formaPagoNombre || '—' }}</span>
                                                </div>
                                                <div class="flex flex-col gap-1 min-w-0">
                                                    <span class="text-xs text-400 uppercase tracking-wide"><i class="pi pi-wallet mr-1"></i>Cuenta</span>
                                                    <span class="text-sm text-700 truncate">{{ ingreso.cuentaNombre || '—' }}</span>
                                                </div>
                                            </div>

                                            <div class="grid grid-cols-3 gap-2 pt-3 border-t border-surface-200 dark:border-surface-700">
                                                <p-button icon="pi pi-pencil" severity="secondary" [outlined]="true" size="small" class="w-full" styleClass="w-full" ariaLabel="Editar" (click)="editIngreso(ingreso)" />
                                                <p-button icon="pi pi-copy" severity="secondary" [outlined]="true" size="small" class="w-full" styleClass="w-full" ariaLabel="Duplicar" (click)="duplicarIngreso(ingreso)" />
                                                <p-button icon="pi pi-trash" severity="danger" [outlined]="true" size="small" class="w-full" styleClass="w-full" ariaLabel="Eliminar" (click)="deleteIngreso(ingreso)" />
                                            </div>
                                        </div>
                                    }
                                </div>
                            </ng-template>

                            <ng-template #empty>
                                <div class="text-center py-6">
                                    <i class="pi pi-calendar-times text-500 text-4xl mb-3"></i>
                                    <p class="text-900 font-semibold mb-1">No hay movimientos en este periodo</p>
                                </div>
                            </ng-template>
                        </p-dataView>
                        }

                        <div class="flex justify-end mt-3 pt-3 border-t surface-border">
                            <span class="text-600 mr-2">{{ hayFiltros() ? 'Total filtrado:' : 'Total del periodo:' }}</span>
                            <span class="font-bold text-green-500">+ {{ sumaPeriodoFiltrada() | hideAmount:'currency' }}</span>
                        </div>
                    </div>
                    } @else {

                    @if (!layout.isMobileView()) {
                    <p-table
                        #dt
                        [value]="ingresosStore.ingresos()"
                        [lazy]="true"
                        (onLazyLoad)="loadIngresosLazy($event)"
                        [rows]="pageSize()"
                        [totalRecords]="totalRecords()"
                        [paginator]="true"
                        [loading]="ingresosStore.loading()"
                        [loadingIcon]="'none'"
                        [globalFilterFields]="['conceptoNombre', 'categoriaNombre', 'proveedorNombre', 'descripcion']"
                        [tableStyle]="{ 'min-width': '75rem' }"
                        styleClass="p-datatable-gridlines p-datatable-loading-icon-none"
                        [selection]="selectedIngresos()"
                        (selectionChange)="selectedIngresos.set($event)"
                        [rowHover]="true"
                        dataKey="id"
                        currentPageReportTemplate="Mostrando {first} a {last} de {totalRecords} ingresos"
                        [showCurrentPageReport]="true"
                        [rowsPerPageOptions]="[10, 20, 30]"
                        sortField="fecha"
                        [sortOrder]="-1"
                    >
                        <ng-template #caption>
                            <div class="flex flex-col md:flex-row items-center justify-between gap-3 py-3 px-4">
                                <h5 class="m-0 font-semibold text-xl">Gestión de Ingresos</h5>
                                <p-iconfield class="w-full md:w-auto">
                                    <p-inputicon styleClass="pi pi-search" />
                                    <input pInputText type="text" (input)="onGlobalFilter(dt, $event)" placeholder="Buscar..." class="w-full" />
                                </p-iconfield>
                            </div>
                        </ng-template>

                        <ng-template #header>
                            <tr>
                                <th pSortableColumn="fecha" style="min-width:10rem; padding: 1rem">
                                    Fecha
                                    <p-sortIcon field="fecha" />
                                </th>
                                <th pSortableColumn="personaNombre" style="min-width:12rem">
                                    Persona
                                    <p-sortIcon field="personaNombre" />
                                </th>
                                <th pSortableColumn="formaPagoNombre" style="min-width:12rem">
                                    Forma de Pago
                                    <p-sortIcon field="formaPagoNombre" />
                                </th>
                                <th pSortableColumn="clienteNombre" style="min-width:12rem">
                                    Cliente
                                    <p-sortIcon field="clienteNombre" />
                                </th>
                                <th pSortableColumn="conceptoNombre" style="min-width:14rem">
                                    Concepto
                                    <p-sortIcon field="conceptoNombre" />
                                </th>
                                <th pSortableColumn="cuentaNombre" style="min-width:12rem">
                                    Cuenta
                                    <p-sortIcon field="cuentaNombre" />
                                </th>
                                <th pSortableColumn="importe" style="min-width:10rem">
                                    Importe
                                    <p-sortIcon field="importe" />
                                </th>
                                <th style="min-width:11rem">Acciones</th>
                            </tr>
                        </ng-template>

                        <ng-template #body let-ingreso>
                            <tr>
                                <td style="padding: 1rem">{{ ingreso.fecha | date: 'dd/MM/yyyy' }}</td>
                                <td>{{ ingreso.personaNombre || '-' }}</td>
                                <td>{{ ingreso.formaPagoNombre || '-' }}</td>
                                <td>{{ ingreso.clienteNombre || '-' }}</td>
                                <td style="padding: 1rem">
                                    <div class="flex flex-col">
                                        <span class="font-semibold">{{ ingreso.conceptoNombre }}</span>
                                        @if (ingreso.descripcion) {
                                            <small class="text-500">{{ ingreso.descripcion }}</small>
                                        }
                                    </div>
                                </td>
                                <td>{{ ingreso.cuentaNombre || '-' }}</td>
                                <td>
                                    <span class="font-bold text-green-500">+ {{ ingreso.importe | hideAmount:'currency' }}</span>
                                </td>
                                <td>
                                    <div class="flex flex-nowrap gap-2">
                                        <p-button icon="pi pi-pencil" [rounded]="true" [outlined]="true" (click)="editIngreso(ingreso)" pTooltip="Editar" />
                                        <p-button icon="pi pi-copy" severity="secondary" [rounded]="true" [outlined]="true" (click)="duplicarIngreso(ingreso)" pTooltip="Duplicar con fecha de hoy" />
                                        <p-button icon="pi pi-trash" severity="danger" [rounded]="true" [outlined]="true" (click)="deleteIngreso(ingreso)" />
                                    </div>
                                </td>
                            </tr>
                        </ng-template>

                        <ng-template #loadingbody>
                            <tr>
                                <td style="padding: 1rem"><p-skeleton /></td>
                                <td style="padding: 1rem"><p-skeleton width="6rem" /></td>
                                <td><p-skeleton width="70%" /></td>
                                <td><p-skeleton width="70%" /></td>
                                <td><p-skeleton width="70%" /></td>
                                <td style="padding: 1rem">
                                    <div class="flex flex-col gap-2">
                                        <p-skeleton width="80%" />
                                        <p-skeleton width="60%" height=".8rem" />
                                    </div>
                                </td>
                                <td><p-skeleton width="70%" /></td>
                                <td><p-skeleton width="5rem" /></td>
                                <td>
                                    <div class="flex gap-2">
                                        <p-skeleton shape="circle" size="2.5rem" />
                                        <p-skeleton shape="circle" size="2.5rem" />
                                    </div>
                                </td>
                            </tr>
                        </ng-template>

                        <ng-template #emptymessage>
                            <tr>
                                <td colspan="10" style="padding: 2rem">
                                    <div class="text-center py-8">
                                        <i class="pi pi-inbox text-500 text-5xl mb-3"></i>
                                        <p class="text-900 font-semibold text-xl mb-2">No hay ingresos</p>
                                        <p class="text-600 mb-4">Comienza agregando tu primer ingreso</p>
                                        <p-button label="Crear Ingreso" icon="pi pi-plus" (onClick)="openNew()" />
                                    </div>
                                </td>
                            </tr>
                        </ng-template>
                    </p-table>
                    } @else {
                    <p-dataView
                        styleClass="kash-mobile-dataview"
                        [value]="ingresosStore.ingresos()"
                        [lazy]="true"
                        (onLazyLoad)="loadIngresosLazy($event)"
                        [rows]="pageSize()"
                        [totalRecords]="totalRecords()"
                        [paginator]="true"
                        [loading]="ingresosStore.loading()"
                        [showCurrentPageReport]="true"
                        currentPageReportTemplate="{first}-{last} de {totalRecords}"
                    >
                        <ng-template #header>
                            <div class="flex flex-col gap-3 py-2">
                                <h5 class="m-0 font-semibold text-lg">Gestión de Ingresos</h5>
                                <p-iconfield>
                                    <p-inputicon styleClass="pi pi-search" />
                                    <input pInputText type="text" (input)="onSearchInput($event)" placeholder="Buscar..." class="w-full" />
                                </p-iconfield>
                            </div>
                        </ng-template>

                        <ng-template #list let-ingresos>
                            <div class="flex flex-col gap-4 pt-4">
                                @for (ingreso of ingresos; track ingreso.id) {
                                    <div class="surface-card rounded-xl border border-surface-200 dark:border-surface-700 border-l-4 border-l-green-500 shadow-sm p-4">
                                        <!-- Cabecera: concepto + importe -->
                                        <div class="flex justify-between items-start gap-3 pb-3 border-b border-surface-200 dark:border-surface-700">
                                            <div class="flex flex-col min-w-0">
                                                <span class="font-semibold text-base text-900 truncate">{{ ingreso.conceptoNombre }}</span>
                                                <span class="text-xs text-500 flex items-center gap-1 mt-1">
                                                    <i class="pi pi-calendar" style="font-size: 0.75rem"></i>{{ ingreso.fecha | date: 'dd/MM/yyyy' }}
                                                </span>
                                            </div>
                                            <span class="font-bold text-green-500 text-lg whitespace-nowrap">+ {{ ingreso.importe | hideAmount:'currency' }}</span>
                                        </div>

                                        <!-- Detalles -->
                                        <div class="grid grid-cols-2 gap-x-4 gap-y-3 py-3">
                                            <div class="flex flex-col gap-1 min-w-0">
                                                <span class="text-xs text-400 uppercase tracking-wide"><i class="pi pi-user mr-1"></i>Cliente</span>
                                                <span class="text-sm text-700 truncate">{{ ingreso.clienteNombre || '—' }}</span>
                                            </div>
                                            <div class="flex flex-col gap-1 min-w-0">
                                                <span class="text-xs text-400 uppercase tracking-wide"><i class="pi pi-id-card mr-1"></i>Persona</span>
                                                <span class="text-sm text-700 truncate">{{ ingreso.personaNombre || '—' }}</span>
                                            </div>
                                            <div class="flex flex-col gap-1 min-w-0">
                                                <span class="text-xs text-400 uppercase tracking-wide"><i class="pi pi-credit-card mr-1"></i>Forma de Pago</span>
                                                <span class="text-sm text-700 truncate">{{ ingreso.formaPagoNombre || '—' }}</span>
                                            </div>
                                            <div class="flex flex-col gap-1 min-w-0">
                                                <span class="text-xs text-400 uppercase tracking-wide"><i class="pi pi-wallet mr-1"></i>Cuenta</span>
                                                <span class="text-sm text-700 truncate">{{ ingreso.cuentaNombre || '—' }}</span>
                                            </div>
                                        </div>

                                        <!-- Acciones -->
                                        <div class="grid grid-cols-3 gap-2 pt-3 border-t border-surface-200 dark:border-surface-700">
                                            <p-button icon="pi pi-pencil" severity="secondary" [outlined]="true" size="small" class="w-full" styleClass="w-full" ariaLabel="Editar" (click)="editIngreso(ingreso)" />
                                                <p-button icon="pi pi-copy" severity="secondary" [outlined]="true" size="small" class="w-full" styleClass="w-full" ariaLabel="Duplicar" (click)="duplicarIngreso(ingreso)" />
                                            <p-button icon="pi pi-trash" severity="danger" [outlined]="true" size="small" class="w-full" styleClass="w-full" ariaLabel="Eliminar" (click)="deleteIngreso(ingreso)" />
                                        </div>
                                    </div>
                                }
                            </div>
                        </ng-template>

                        <ng-template #empty>
                            <div class="text-center py-8">
                                <i class="pi pi-inbox text-500 text-5xl mb-3"></i>
                                <p class="text-900 font-semibold text-xl mb-2">No hay ingresos</p>
                                <p class="text-600 mb-4">Comienza agregando tu primer ingreso</p>
                                <p-button label="Crear Ingreso" icon="pi pi-plus" (onClick)="openNew()" />
                            </div>
                        </ng-template>
                    </p-dataView>
                    }
                    }

                    <!-- Nuevo componente de formulario modal con autocomplete -->
                    <app-ingreso-form-modal [visible]="ingresoDialog()" [ingreso]="currentIngreso()" [guardando]="guardandoIngreso()" (visibleChange)="ingresoDialog.set($event)" (save)="onSaveIngreso($event)" (saveAndNew)="onSaveIngreso($event, true)" (cancel)="hideDialog()" />

                    <app-exportar-excel-dialog tipo="ingreso" [visible]="exportarDialogVisible()" (visibleChange)="exportarDialogVisible.set($event)" [searchTermActual]="searchTerm()" [exportando]="exportandoExcel()" (exportar)="onExportarExcel($event)" />
                </div>
            </div>
        </ngxc-base-page-template>
    `
})
export class IngresosListPage extends BasePageComponent implements OnDestroy {
    ingresosStore = inject(IngresosStore);
    protected readonly layout = inject(LayoutService);
    private readonly ingresoService = inject(IngresoService);
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);

    protected override loadingSignal = this.ingresosStore.loading;
    protected override skeletonType = 'table' as const;

    readonly glossary: GlossaryConfig = {
        title: 'Glosario · Ingresos',
        intro: 'Esta pantalla registra y consulta tus <strong>ingresos</strong> (entradas de dinero). Cada ingreso suma su importe al saldo de la cuenta asociada. Puedes buscarlos, ordenarlos, paginarlos y exportarlos a Excel.',
        sections: [
            {
                title: 'Botones y acciones',
                rows: [
                    { icon: 'pi pi-plus', color: '#22c55e', term: 'Nuevo Ingreso', def: 'Abre el formulario para registrar un ingreso: fecha, importe, concepto, categoría, cliente, persona, forma de pago y cuenta.' },
                    { icon: 'pi pi-search', color: '#6366f1', term: 'Buscar', def: 'Filtra la tabla por concepto, categoría, cliente o descripción. Se aplica automáticamente al dejar de escribir.' },
                    { icon: 'pi pi-refresh', color: '#64748b', term: 'Actualizar', def: 'Vuelve a cargar la lista de ingresos desde el servidor con los filtros actuales.' },
                    { icon: 'pi pi-upload', color: '#3b82f6', term: 'Exportar', def: 'Abre un diálogo de filtros (fecha, concepto, categoría, cliente, persona) y descarga un Excel con los ingresos que los cumplen.' },
                    { icon: 'pi pi-pencil', color: '#f59e0b', term: 'Editar', def: 'Modifica los datos del ingreso seleccionado.' },
                    { icon: 'pi pi-trash', color: '#ef4444', term: 'Eliminar', def: 'Borra el ingreso (pide confirmación). El saldo de la cuenta se recalcula.' },
                ]
            },
            {
                title: 'Columnas de la tabla',
                rows: [
                    { icon: 'pi pi-calendar', color: '#6366f1', term: 'Fecha', def: 'Día en que se produjo el ingreso.' },
                    { icon: 'pi pi-id-card', color: '#8b5cf6', term: 'Persona', def: 'Persona a la que se imputa el ingreso.' },
                    { icon: 'pi pi-credit-card', color: '#06b6d4', term: 'Forma de Pago', def: 'Medio por el que se recibió el dinero: transferencia, efectivo, tarjeta, etc.' },
                    { icon: 'pi pi-user', color: '#64748b', term: 'Cliente', def: 'Cliente o entidad de quien procede el ingreso.' },
                    { icon: 'pi pi-bookmark', color: '#f59e0b', term: 'Concepto', def: 'Descripción del ingreso. Debajo aparece la nota ampliada si la hubiera.' },
                    { icon: 'pi pi-wallet', color: '#3b82f6', term: 'Cuenta', def: 'Cuenta en la que entra el dinero.' },
                    { icon: 'pi pi-euro', color: '#22c55e', term: 'Importe', def: 'Cantidad recibida. Se muestra en verde porque aumenta tu saldo.' },
                ]
            }
        ]
    };

    @ViewChild('dt') dt!: Table;

    ingresoDialog = signal<boolean>(false);
    guardandoIngreso = signal(false);
    selectedIngresos = signal<Ingreso[]>([]);
    currentIngreso = signal<Partial<Ingreso>>({});
    /** Se incrementa tras crear un ingreso para forzar la recarga de "ingresos habituales". */
    habitualesRefresco = signal(0);

    exportarDialogVisible = signal(false);
    exportandoExcel = signal(false);

    pageSize = signal<number>(10);
    pageNumber = signal<number>(1);
    searchTerm = signal<string>('');
    sortColumn = signal<string>('fecha');
    sortOrder = signal<string>('desc');

    /** Filtro activo de la tabla "Movimientos" (independiente de la tabla de gestión). */
    private readonly preferencias = leerPreferencias(CLAVE_PREFERENCIAS);

    filtroPeriodoActivo = signal<FiltroPeriodoRapido | 'rango'>(this.preferencias.filtroPeriodo ?? 'hoy');
    rangoPersonalizado = signal<Date[] | null>(this.preferencias.rango ? this.preferencias.rango.map((f) => new Date(f)) : null);

    readonly vistas = [
        { label: 'Por periodo', value: 'periodo' },
        { label: 'Historial completo', value: 'historial' }
    ];
    vista = signal<'periodo' | 'historial'>(this.preferencias.vista ?? 'periodo');

    // Filtros sobre los movimientos del periodo (ya cargados enteros): se aplican en el navegador.
    filtroCategoria = signal<string | null>(this.preferencias.categoria ?? null);
    filtroCuenta = signal<string | null>(this.preferencias.cuenta ?? null);
    importeMin = signal<number | null>(this.preferencias.importeMin ?? null);
    importeMax = signal<number | null>(this.preferencias.importeMax ?? null);

    categoriasPeriodo = computed(() => valoresUnicos(this.ingresosStore.movimientosPeriodo().map((m) => m.categoriaNombre)));
    cuentasPeriodo = computed(() => valoresUnicos(this.ingresosStore.movimientosPeriodo().map((m) => m.cuentaNombre)));
    hayFiltros = computed(() => !!this.filtroCategoria() || !!this.filtroCuenta() || this.importeMin() != null || this.importeMax() != null);

    movimientosFiltrados = computed(() => {
        const categoria = this.filtroCategoria();
        const cuenta = this.filtroCuenta();
        const min = this.importeMin();
        const max = this.importeMax();
        return this.ingresosStore
            .movimientosPeriodo()
            .filter((m) => (!categoria || m.categoriaNombre === categoria) && (!cuenta || m.cuentaNombre === cuenta) && (min == null || m.importe >= min) && (max == null || m.importe <= max));
    });

    // Sin filtros se usa el sumatorio del servidor (exacto aunque el periodo tenga muchos movimientos).
    sumaPeriodoFiltrada = computed(() => (this.hayFiltros() ? this.movimientosFiltrados().reduce((total, m) => total + m.importe, 0) : this.ingresosStore.sumaImporteMovimientosPeriodo()));

    limpiarFiltros() {
        this.filtroCategoria.set(null);
        this.filtroCuenta.set(null);
        this.importeMin.set(null);
        this.importeMax.set(null);
    }

    // Computed signal para totalRecords
    totalRecords = computed(() => this.ingresosStore.totalRecords());

    // Subject para manejar búsqueda con debounce
    private searchSubject = new Subject<string>();

    constructor() {
        super();
        // Configurar búsqueda con debounce de 500ms
        this.searchSubject.pipe(debounceTime(500), distinctUntilChanged()).subscribe((searchValue) => {
            this.searchTerm.set(searchValue);
            this.pageNumber.set(1); // Resetear a primera página en búsqueda
            this.reloadIngresos();
        });

        effect(() => {
            const rango = this.rangoPersonalizado();
            guardarPreferencias(CLAVE_PREFERENCIAS, {
                vista: this.vista(),
                filtroPeriodo: this.filtroPeriodoActivo(),
                rango: rango?.[0] && rango[1] ? [rango[0].toISOString(), rango[1].toISOString()] : null,
                categoria: this.filtroCategoria(),
                cuenta: this.filtroCuenta(),
                importeMin: this.importeMin(),
                importeMax: this.importeMax()
            });
        });

        // Effect para detectar sincronización automática
        effect(() => {
            const lastUpdate = this.ingresosStore.lastUpdated();
            if (lastUpdate) {
            }
        });

        // ?editar=<id> (p. ej. desde el buscador global): abre ese ingreso para editarlo.
        this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
            const id = params.get('editar');
            if (id) this.abrirParaEditar(id);
        });

        // Cargar el último periodo usado (o "Hoy") de la tabla de movimientos
        this.cargarMovimientosPeriodo();
    }

    ngOnDestroy() {
        this.searchSubject.complete();
    }

    /**
     * Recargar ingresos con los filtros actuales
     */
    private reloadIngresos() {
        this.ingresosStore.loadIngresosPaginated({
            page: this.pageNumber(),
            pageSize: this.pageSize(),
            searchTerm: this.searchTerm() || undefined,
            sortColumn: this.sortColumn() || undefined,
            sortOrder: this.sortOrder() || undefined
        });
    }

    /**
     * Refrescar la tabla manualmente
     */
    // Recarga lo que se está viendo: el historial completo solo se pide si está abierto.
    refreshTable() {
        if (this.vista() === 'periodo') {
            this.cargarMovimientosPeriodo();
        } else {
            this.reloadIngresos();
        }
        this.showInfo('Datos actualizados', 'Actualización');
    }

    /** Selecciona uno de los filtros rápidos ("Hoy" / "Esta semana" / "Este mes") de la tabla de Movimientos. */
    seleccionarFiltroPeriodo(filtro: FiltroPeriodoRapido) {
        this.filtroPeriodoActivo.set(filtro);
        this.rangoPersonalizado.set(null);
        this.cargarMovimientosPeriodo();
    }

    /** Selecciona un rango de fechas personalizado en la tabla de Movimientos. */
    onRangoPersonalizadoChange(rango: Date[] | null) {
        this.rangoPersonalizado.set(rango);
        if (rango?.[0] && rango[1]) {
            this.filtroPeriodoActivo.set('rango');
            this.cargarMovimientosPeriodo();
        }
    }

    /** Recarga la tabla de Movimientos con el filtro de periodo actualmente activo. */
    private cargarMovimientosPeriodo() {
        const filtro = this.filtroPeriodoActivo();
        if (filtro === 'rango') {
            const rango = this.rangoPersonalizado();
            if (!rango?.[0] || !rango[1]) return;
            this.ingresosStore.loadIngresosPorPeriodo({
                fechaInicio: this.toIsoDateLocal(rango[0]),
                fechaFin: this.toIsoDateLocal(rango[1])
            });
        } else {
            this.ingresosStore.loadIngresosPorPeriodo(calcularRangoFecha(filtro));
        }
    }

    private toIsoDateLocal(fecha: Date): string {
        const year = fecha.getFullYear();
        const month = String(fecha.getMonth() + 1).padStart(2, '0');
        const day = String(fecha.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }

    loadIngresosLazy(event: ListLazyLoadEvent) {
        // Calcular página actual (PrimeNG usa first que es el índice del primer registro)
        const first = event.first ?? 0;
        const rows = event.rows ?? this.pageSize();
        this.pageNumber.set(Math.floor(first / rows) + 1);
        this.pageSize.set(rows);

        // Capturar ordenamiento si existe
        if (event.sortField) {
            this.sortColumn.set(Array.isArray(event.sortField) ? event.sortField[0] : event.sortField);
            // event.sortOrder: 1 = ASC, -1 = DESC
            this.sortOrder.set(event.sortOrder === 1 ? 'asc' : 'desc');
        }

        // Cargar ingresos
        this.reloadIngresos();
    }

    onGlobalFilter(table: Table, event: Event) {
        const searchValue = (event.target as HTMLInputElement).value;

        // Usar Subject para aplicar debounce (esperar 500ms después de dejar de escribir)
        this.searchSubject.next(searchValue);
    }

    /** Búsqueda desde el DataView móvil (no depende de la referencia de la tabla). */
    onSearchInput(event: Event) {
        this.searchSubject.next((event.target as HTMLInputElement).value);
    }

    openNew() {
        this.currentIngreso.set({});
        this.ingresoDialog.set(true);
    }

    /** Repetir un ingreso habitual: abre el modal de alta con la combinación ya rellenada. */
    onHabitualSeleccionado(habitual: TransaccionHabitualSeleccionada) {
        this.currentIngreso.set({
            conceptoId: habitual.conceptoId,
            conceptoNombre: habitual.conceptoNombre,
            categoriaId: habitual.categoriaId ?? undefined,
            categoriaNombre: habitual.categoriaNombre ?? undefined,
            cuentaId: habitual.cuentaId,
            cuentaNombre: habitual.cuentaNombre,
            formaPagoId: habitual.formaPagoId,
            formaPagoNombre: habitual.formaPagoNombre,
            clienteId: habitual.terceroId,
            clienteNombre: habitual.terceroNombre,
            personaId: habitual.personaId,
            personaNombre: habitual.personaNombre
        });
        this.ingresoDialog.set(true);
    }

    hideDialog() {
        this.ingresoDialog.set(false);
        this.currentIngreso.set({});
    }

    /** Duplicar: abre el alta con los datos de un ingreso existente y la fecha de hoy. */
    duplicarIngreso(ingreso: Ingreso) {
        const { id, ...resto } = ingreso;
        this.currentIngreso.set({ ...resto, fecha: undefined });
        this.ingresoDialog.set(true);
    }

    // "N" abre un ingreso nuevo, salvo que se esté escribiendo o haya un panel abierto.
    @HostListener('document:keydown', ['$event'])
    onAtajoNuevo(event: KeyboardEvent) {
        const destino = event.target as HTMLElement;
        const escribiendo = destino?.closest('input, textarea, select, [contenteditable="true"]');
        if (event.key.toLowerCase() === 'n' && !event.ctrlKey && !event.metaKey && !event.altKey && !escribiendo && !this.ingresoDialog()) {
            event.preventDefault();
            this.openNew();
        }
    }

    // El panel solo se cierra cuando el servidor confirma: si falla, el usuario no pierde lo escrito
    // (el interceptor HTTP ya muestra el error).
    async onSaveIngreso(ingreso: Partial<Ingreso>, yNuevo = false) {
        this.guardandoIngreso.set(true);
        try {
            if (ingreso.id) {
                await this.ingresosStore.updateIngreso({ id: ingreso.id, ingreso });
                this.showSuccess('Ingreso actualizado correctamente');
                this.hideDialog();
            } else {
                await this.crearIngreso(ingreso);
                this.showSuccess('Ingreso creado correctamente');
                this.habitualesRefresco.update((v) => v + 1);
                if (yNuevo) {
                    // Formulario listo para el siguiente, conservando lo que suele repetirse.
                    this.currentIngreso.set({
                        fecha: ingreso.fecha,
                        cuentaId: ingreso.cuentaId,
                        cuentaNombre: ingreso.cuentaNombre,
                        formaPagoId: ingreso.formaPagoId,
                        formaPagoNombre: ingreso.formaPagoNombre
                    });
                } else {
                    this.hideDialog();
                }
            }
            // Si cambió la fecha, el ingreso puede entrar o salir del periodo filtrado: solo el servidor lo sabe.
            this.cargarMovimientosPeriodo();
        } catch {
            // El interceptor HTTP ya muestra el error; el panel sigue abierto para reintentar.
        } finally {
            this.guardandoIngreso.set(false);
        }
    }

    private crearIngreso(ingreso: Partial<Ingreso>): Promise<unknown> {
        const ingresoCreate: IngresoCreate = {
            conceptoId: ingreso.conceptoId!,
            conceptoNombre: ingreso.conceptoNombre!,
            categoriaId: ingreso.categoriaId!,
            categoriaNombre: ingreso.categoriaNombre!,
            clienteId: ingreso.clienteId!,
            clienteNombre: ingreso.clienteNombre!,
            fecha: ingreso.fecha!,
            importe: ingreso.importe!,
            descripcion: ingreso.descripcion,
            formaPagoId: ingreso.formaPagoId!,
            formaPagoNombre: ingreso.formaPagoNombre!,
            personaId: ingreso.personaId!,
            personaNombre: ingreso.personaNombre!,
            cuentaId: ingreso.cuentaId!,
            cuentaNombre: ingreso.cuentaNombre!
        };

        const displayData: Partial<Ingreso> = {
            conceptoNombre: ingreso.conceptoNombre,
            categoriaNombre: ingreso.categoriaNombre,
            cuentaNombre: ingreso.cuentaNombre,
            formaPagoNombre: ingreso.formaPagoNombre,
            clienteNombre: ingreso.clienteNombre,
            personaNombre: ingreso.personaNombre
        };

        return this.ingresosStore.createIngreso(ingresoCreate, displayData);
    }

    private async abrirParaEditar(id: string) {
        try {
            this.editIngreso(await firstValueFrom(this.ingresoService.getById(id)));
        } catch {
            // El interceptor HTTP ya avisa si no existe.
        }
        this.router.navigate([], { queryParams: { editar: null }, queryParamsHandling: 'merge', replaceUrl: true });
    }

    editIngreso(ingreso: Ingreso) {
        this.currentIngreso.set({ ...ingreso });
        this.ingresoDialog.set(true);
    }

    deleteIngreso(ingreso: Ingreso) {
        this.confirmAction(
            `¿Estás seguro de eliminar el ingreso "${ingreso.conceptoNombre}"?`,
            () =>
                this.ingresosStore.deleteIngreso(ingreso.id).then(
                    () => this.showSuccess('Ingreso eliminado correctamente'),
                    () => undefined // el interceptor HTTP ya muestra el error
                ),
            {
                header: 'Confirmar eliminación',
                acceptLabel: 'Sí, eliminar',
                rejectLabel: 'Cancelar'
            }
        );
    }

    deleteSelectedIngresos() {
        this.confirmAction(
            '¿Estás seguro de eliminar los ingresos seleccionados?',
            async () => {
                const seleccionados = this.selectedIngresos();
                const resultados = await Promise.allSettled(seleccionados.map((ingreso) => this.ingresosStore.deleteIngreso(ingreso.id)));
                const fallidos = seleccionados.filter((_, i) => resultados[i].status === 'rejected');

                if (fallidos.length === 0) {
                    this.showSuccess('Ingresos eliminados correctamente');
                } else {
                    this.showError(`No se pudieron eliminar ${fallidos.length} de ${seleccionados.length} ingresos`);
                }
                this.selectedIngresos.set(fallidos);
            },
            {
                header: 'Confirmar',
                acceptLabel: 'Sí, eliminar',
                rejectLabel: 'Cancelar'
            }
        );
    }

    onExportarExcel(filtros: ExportarExcelFiltros): void {
        this.exportandoExcel.set(true);
        firstValueFrom(this.ingresoService.descargarExcel(filtros))
            .then((blob) => {
                this.descargarBlob(blob, `ingresos_${new Date().toISOString().split('T')[0]}.xlsx`);
                this.exportarDialogVisible.set(false);
                this.showSuccess('El archivo se ha descargado correctamente.', 'Exportación completada');
            })
            .catch(() => {
                this.showError('No se pudo generar el archivo. Inténtalo de nuevo.', 'Error al exportar');
            })
            .finally(() => this.exportandoExcel.set(false));
    }

    private descargarBlob(blob: Blob, nombre: string): void {
        const url = URL.createObjectURL(blob);
        const enlace = document.createElement('a');
        enlace.href = url;
        enlace.download = nombre;
        enlace.click();
        URL.revokeObjectURL(url);
    }

    getCategorySeverity(categoria: string): 'success' | 'secondary' | 'info' | 'warn' | 'danger' | 'contrast' | undefined {
        if (!categoria) return 'secondary';

        // Generar un hash simple del nombre de categoría para asignar color consistente
        const severities: Array<'success' | 'info' | 'warn' | 'contrast' | 'secondary'> = ['success', 'info', 'warn', 'contrast', 'secondary'];

        let hash = 0;
        for (let i = 0; i < categoria.length; i++) {
            hash = categoria.charCodeAt(i) + ((hash << 5) - hash);
        }

        const index = Math.abs(hash) % severities.length;
        return severities[index];
    }

    selectIngreso(ingreso: Ingreso) {
        this.ingresosStore.selectIngreso(ingreso);
    }
}
