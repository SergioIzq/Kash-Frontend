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
import { GastosStore } from '../stores/gastos.store';
import { Gasto, GastoCreate } from '@/core/models';
import { HttpErrorLike } from '@/core/models/error-response.model';
import { GastoFormModalComponent, GastoGuardado } from '../components/gasto-form-modal.component';
import { ExtrasEditables, MovimientoExtra, MovimientoExtraService } from '@/core/services/api/movimiento-extra.service';
import { DividirGastoComponent } from '../components/dividir-gasto.component';
import { BasePageComponent, BasePageTemplateComponent, HelpGlossaryComponent, GlossaryConfig, ListLazyLoadEvent } from '@sergioizq/ngx-crud-ui';
import { DataViewModule } from 'primeng/dataview';
import { LayoutService } from '@/layout/service/layout.service';
import { TransaccionesHabitualesChipsComponent, TransaccionHabitualSeleccionada, ExportarExcelDialogComponent, ExportarExcelFiltros } from '@/shared/components';
import { GastoService } from '@/core/services/api/gasto.service';
import { PlanificacionService } from '@/core/services/planificacion.service';
import { HideAmountPipe } from '@/shared/pipes/hide-amount.pipe';
import { calcularRangoFecha, FiltroPeriodoRapido } from '@/shared/utils/rango-fecha.util';
import { guardarPreferencias, leerPreferencias, valoresUnicos } from '@/shared/utils/preferencias-listado.util';

const CLAVE_PREFERENCIAS = 'kash_gastos_listado';

@Component({
    selector: 'app-gastos-list-page',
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
        GastoFormModalComponent,
        DividirGastoComponent,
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
        <ngxc-base-page-template [loading]="vista() === 'historial' && gastosStore.loading() && gastosStore.gastos().length === 0" [skeletonType]="'table'">
            <div class="card surface-ground px-4 py-5 md:px-6 lg:px-8">
                <div class="surface-card shadow-2 border-round p-6">
                    <app-transacciones-habituales-chips tipo="gasto" [refresco]="habitualesRefresco()" (seleccionar)="onHabitualSeleccionado($event)" />

                    <p-toolbar styleClass="mb-6 gap-2 p-6">
                        <ng-template #start>
                            <p-button label="Nuevo Gasto" icon="pi pi-plus" severity="secondary" class="mr-2" (onClick)="openNew()" />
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
                                [loading]="gastosStore.loadingMovimientosPeriodo()"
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
                                        <th pSortableColumn="proveedorNombre" style="min-width:12rem">
                                            Proveedor
                                            <p-sortIcon field="proveedorNombre" />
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

                                <ng-template #body let-gasto>
                                    <tr>
                                        <td style="padding: 1rem">{{ gasto.fecha | date: 'dd/MM/yyyy' }}</td>
                                        <td>{{ gasto.personaNombre || '-' }}</td>
                                        <td>{{ gasto.formaPagoNombre || '-' }}</td>
                                        <td>{{ gasto.proveedorNombre || '-' }}</td>
                                        <td style="padding: 1rem">
                                            <div class="flex flex-col">
                                                <span class="font-semibold">{{ gasto.conceptoNombre }}</span>@if (extras().get(gasto.id); as x) {<span class="inline-flex flex-wrap gap-1 ml-2 align-middle">@for (e of etiquetasDe(gasto.id); track e) {<span class="text-xs surface-100 border-round px-1">#{{ e }}</span>}@if (x.adjuntoUrl) {<a [href]="x.adjuntoUrl" target="_blank" rel="noopener" class="text-primary" title="Ver ticket" (click)="$event.stopPropagation()"><i class="pi pi-paperclip text-xs"></i></a>}@if (x.importePersona && !x.liquidado) {<span class="text-xs text-orange-500"><i class="pi pi-users mr-1"></i>Te deben {{ x.importePersona | hideAmount:'currency' }}</span>}</span>}
                                                @if (gasto.descripcion) {
                                                    <small class="text-500">{{ gasto.descripcion }}</small>
                                                }
                                            </div>
                                        </td>
                                        <td>{{ gasto.cuentaNombre || '-' }}</td>
                                        <td>
                                            <span class="font-bold text-red-500">- {{ gasto.importe | hideAmount:'currency' }}</span>
                                        </td>
                                        <td>
                                            <div class="flex flex-nowrap gap-2">
                                                <p-button icon="pi pi-pencil" [rounded]="true" [outlined]="true" (click)="editGasto(gasto)" pTooltip="Editar" />
                                                <p-button icon="pi pi-copy" severity="secondary" [rounded]="true" [outlined]="true" (click)="duplicarGasto(gasto)" pTooltip="Duplicar con fecha de hoy" />
                                                <p-button icon="pi pi-trash" severity="danger" [rounded]="true" [outlined]="true" (click)="deleteGasto(gasto)" />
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
                        <p-dataView styleClass="kash-mobile-dataview" [value]="movimientosFiltrados()" [rows]="10" [paginator]="true" [loading]="gastosStore.loadingMovimientosPeriodo()" [showCurrentPageReport]="true" currentPageReportTemplate="{first}-{last} de {totalRecords}">
                            <ng-template #list let-movimientos>
                                <div class="flex flex-col gap-4 pt-4">
                                    @for (gasto of movimientos; track gasto.id) {
                                        <div class="surface-card rounded-xl border border-surface-200 dark:border-surface-700 border-l-4 border-l-red-500 shadow-sm p-4">
                                            <div class="flex justify-between items-start gap-3 pb-3 border-b border-surface-200 dark:border-surface-700">
                                                <div class="flex flex-col min-w-0">
                                                    <span class="font-semibold text-base text-900 truncate">{{ gasto.conceptoNombre }}</span>@if (extras().get(gasto.id); as x) {<span class="inline-flex flex-wrap gap-1 ml-2 align-middle">@for (e of etiquetasDe(gasto.id); track e) {<span class="text-xs surface-100 border-round px-1">#{{ e }}</span>}@if (x.adjuntoUrl) {<a [href]="x.adjuntoUrl" target="_blank" rel="noopener" class="text-primary" title="Ver ticket" (click)="$event.stopPropagation()"><i class="pi pi-paperclip text-xs"></i></a>}@if (x.importePersona && !x.liquidado) {<span class="text-xs text-orange-500"><i class="pi pi-users mr-1"></i>Te deben {{ x.importePersona | hideAmount:'currency' }}</span>}</span>}
                                                    <span class="text-xs text-500 flex items-center gap-1 mt-1">
                                                        <i class="pi pi-calendar" style="font-size: 0.75rem"></i>{{ gasto.fecha | date: 'dd/MM/yyyy' }}
                                                    </span>
                                                </div>
                                                <span class="font-bold text-red-500 text-lg whitespace-nowrap">- {{ gasto.importe | hideAmount:'currency' }}</span>
                                            </div>

                                            <div class="grid grid-cols-2 gap-x-4 gap-y-3 py-3">
                                                <div class="flex flex-col gap-1 min-w-0">
                                                    <span class="text-xs text-400 uppercase tracking-wide"><i class="pi pi-truck mr-1"></i>Proveedor</span>
                                                    <span class="text-sm text-700 truncate">{{ gasto.proveedorNombre || '—' }}</span>
                                                </div>
                                                <div class="flex flex-col gap-1 min-w-0">
                                                    <span class="text-xs text-400 uppercase tracking-wide"><i class="pi pi-id-card mr-1"></i>Persona</span>
                                                    <span class="text-sm text-700 truncate">{{ gasto.personaNombre || '—' }}</span>
                                                </div>
                                                <div class="flex flex-col gap-1 min-w-0">
                                                    <span class="text-xs text-400 uppercase tracking-wide"><i class="pi pi-credit-card mr-1"></i>Forma de Pago</span>
                                                    <span class="text-sm text-700 truncate">{{ gasto.formaPagoNombre || '—' }}</span>
                                                </div>
                                                <div class="flex flex-col gap-1 min-w-0">
                                                    <span class="text-xs text-400 uppercase tracking-wide"><i class="pi pi-wallet mr-1"></i>Cuenta</span>
                                                    <span class="text-sm text-700 truncate">{{ gasto.cuentaNombre || '—' }}</span>
                                                </div>
                                            </div>

                                            <div class="grid grid-cols-3 gap-2 pt-3 border-t border-surface-200 dark:border-surface-700">
                                                <p-button icon="pi pi-pencil" severity="secondary" [outlined]="true" size="small" class="w-full" styleClass="w-full" ariaLabel="Editar" (click)="editGasto(gasto)" />
                                                <p-button icon="pi pi-copy" severity="secondary" [outlined]="true" size="small" class="w-full" styleClass="w-full" ariaLabel="Duplicar" (click)="duplicarGasto(gasto)" />
                                                <p-button icon="pi pi-trash" severity="danger" [outlined]="true" size="small" class="w-full" styleClass="w-full" ariaLabel="Eliminar" (click)="deleteGasto(gasto)" />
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
                            <span class="font-bold text-red-500">- {{ sumaPeriodoFiltrada() | hideAmount:'currency' }}</span>
                        </div>
                    </div>
                    } @else {

                    @if (!layout.isMobileView()) {
                    <p-table
                        #dt
                        [value]="gastosStore.gastos()"
                        [lazy]="true"
                        (onLazyLoad)="loadGastosLazy($event)"
                        [rows]="pageSize()"
                        [totalRecords]="totalRecords()"
                        [paginator]="true"
                        [loading]="gastosStore.loading()"
                        [loadingIcon]="'none'"
                        [globalFilterFields]="['conceptoNombre', 'categoriaNombre', 'proveedorNombre', 'descripcion']"
                        [tableStyle]="{ 'min-width': '75rem' }"
                        styleClass="p-datatable-gridlines p-datatable-loading-icon-none"
                        [selection]="selectedGastos()"
                        (selectionChange)="selectedGastos.set($event)"
                        [rowHover]="true"
                        dataKey="id"
                        currentPageReportTemplate="Mostrando {first} a {last} de {totalRecords} gastos"
                        [showCurrentPageReport]="true"
                        [rowsPerPageOptions]="[10, 20, 30]"
                        sortField="fecha"
                        [sortOrder]="-1"
                    >
                        <ng-template #caption>
                            <div class="flex flex-col md:flex-row items-center justify-between gap-3 py-3 px-4">
                                <h5 class="m-0 font-semibold text-xl">Gestión de Gastos</h5>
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
                                <th pSortableColumn="proveedorNombre" style="min-width:12rem">
                                    Proveedor
                                    <p-sortIcon field="proveedorNombre" />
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

                        <ng-template #body let-gasto>
                            <tr>
                                <td style="padding: 1rem">{{ gasto.fecha | date: 'dd/MM/yyyy' }}</td>
                                <td>{{ gasto.personaNombre || '-' }}</td>
                                <td>{{ gasto.formaPagoNombre || '-' }}</td>
                                <td>{{ gasto.proveedorNombre || '-' }}</td>
                                <td style="padding: 1rem">
                                    <div class="flex flex-col">
                                        <span class="font-semibold">{{ gasto.conceptoNombre }}</span>@if (extras().get(gasto.id); as x) {<span class="inline-flex flex-wrap gap-1 ml-2 align-middle">@for (e of etiquetasDe(gasto.id); track e) {<span class="text-xs surface-100 border-round px-1">#{{ e }}</span>}@if (x.adjuntoUrl) {<a [href]="x.adjuntoUrl" target="_blank" rel="noopener" class="text-primary" title="Ver ticket" (click)="$event.stopPropagation()"><i class="pi pi-paperclip text-xs"></i></a>}@if (x.importePersona && !x.liquidado) {<span class="text-xs text-orange-500"><i class="pi pi-users mr-1"></i>Te deben {{ x.importePersona | hideAmount:'currency' }}</span>}</span>}
                                        @if (gasto.descripcion) {
                                            <small class="text-500">{{ gasto.descripcion }}</small>
                                        }
                                    </div>
                                </td>
                                <td>{{ gasto.cuentaNombre || '-' }}</td>
                                <td>
                                    <span class="font-bold text-red-500">- {{ gasto.importe | hideAmount:'currency' }}</span>
                                </td>
                                <td>
                                    <div class="flex flex-nowrap gap-2">
                                        <p-button icon="pi pi-pencil" [rounded]="true" [outlined]="true" (click)="editGasto(gasto)" pTooltip="Editar" />
                                        <p-button icon="pi pi-copy" severity="secondary" [rounded]="true" [outlined]="true" (click)="duplicarGasto(gasto)" pTooltip="Duplicar con fecha de hoy" />
                                        <p-button icon="pi pi-trash" severity="danger" [rounded]="true" [outlined]="true" (click)="deleteGasto(gasto)" />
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
                                        <p class="text-900 font-semibold text-xl mb-2">No hay gastos</p>
                                        <p class="text-600 mb-4">Comienza agregando tu primer gasto</p>
                                        <p-button label="Crear Gasto" icon="pi pi-plus" (onClick)="openNew()" />
                                    </div>
                                </td>
                            </tr>
                        </ng-template>
                    </p-table>
                    } @else {
                    <p-dataView
                        styleClass="kash-mobile-dataview"
                        [value]="gastosStore.gastos()"
                        [lazy]="true"
                        (onLazyLoad)="loadGastosLazy($event)"
                        [rows]="pageSize()"
                        [totalRecords]="totalRecords()"
                        [paginator]="true"
                        [loading]="gastosStore.loading()"
                        [showCurrentPageReport]="true"
                        currentPageReportTemplate="{first}-{last} de {totalRecords}"
                    >
                        <ng-template #header>
                            <div class="flex flex-col gap-3 py-2">
                                <h5 class="m-0 font-semibold text-lg">Gestión de Gastos</h5>
                                <p-iconfield>
                                    <p-inputicon styleClass="pi pi-search" />
                                    <input pInputText type="text" (input)="onSearchInput($event)" placeholder="Buscar..." class="w-full" />
                                </p-iconfield>
                            </div>
                        </ng-template>

                        <ng-template #list let-gastos>
                            <div class="flex flex-col gap-4 pt-4">
                                @for (gasto of gastos; track gasto.id) {
                                    <div class="surface-card rounded-xl border border-surface-200 dark:border-surface-700 border-l-4 border-l-red-500 shadow-sm p-4">
                                        <div class="flex justify-between items-start gap-3 pb-3 border-b border-surface-200 dark:border-surface-700">
                                            <div class="flex flex-col min-w-0">
                                                <span class="font-semibold text-base text-900 truncate">{{ gasto.conceptoNombre }}</span>@if (extras().get(gasto.id); as x) {<span class="inline-flex flex-wrap gap-1 ml-2 align-middle">@for (e of etiquetasDe(gasto.id); track e) {<span class="text-xs surface-100 border-round px-1">#{{ e }}</span>}@if (x.adjuntoUrl) {<a [href]="x.adjuntoUrl" target="_blank" rel="noopener" class="text-primary" title="Ver ticket" (click)="$event.stopPropagation()"><i class="pi pi-paperclip text-xs"></i></a>}@if (x.importePersona && !x.liquidado) {<span class="text-xs text-orange-500"><i class="pi pi-users mr-1"></i>Te deben {{ x.importePersona | hideAmount:'currency' }}</span>}</span>}
                                                <span class="text-xs text-500 flex items-center gap-1 mt-1">
                                                    <i class="pi pi-calendar" style="font-size: 0.75rem"></i>{{ gasto.fecha | date: 'dd/MM/yyyy' }}
                                                </span>
                                            </div>
                                            <span class="font-bold text-red-500 text-lg whitespace-nowrap">- {{ gasto.importe | hideAmount:'currency' }}</span>
                                        </div>

                                        <div class="grid grid-cols-2 gap-x-4 gap-y-3 py-3">
                                            <div class="flex flex-col gap-1 min-w-0">
                                                <span class="text-xs text-400 uppercase tracking-wide"><i class="pi pi-truck mr-1"></i>Proveedor</span>
                                                <span class="text-sm text-700 truncate">{{ gasto.proveedorNombre || '—' }}</span>
                                            </div>
                                            <div class="flex flex-col gap-1 min-w-0">
                                                <span class="text-xs text-400 uppercase tracking-wide"><i class="pi pi-id-card mr-1"></i>Persona</span>
                                                <span class="text-sm text-700 truncate">{{ gasto.personaNombre || '—' }}</span>
                                            </div>
                                            <div class="flex flex-col gap-1 min-w-0">
                                                <span class="text-xs text-400 uppercase tracking-wide"><i class="pi pi-credit-card mr-1"></i>Forma de Pago</span>
                                                <span class="text-sm text-700 truncate">{{ gasto.formaPagoNombre || '—' }}</span>
                                            </div>
                                            <div class="flex flex-col gap-1 min-w-0">
                                                <span class="text-xs text-400 uppercase tracking-wide"><i class="pi pi-wallet mr-1"></i>Cuenta</span>
                                                <span class="text-sm text-700 truncate">{{ gasto.cuentaNombre || '—' }}</span>
                                            </div>
                                        </div>

                                        <div class="grid grid-cols-3 gap-2 pt-3 border-t border-surface-200 dark:border-surface-700">
                                            <p-button icon="pi pi-pencil" severity="secondary" [outlined]="true" size="small" class="w-full" styleClass="w-full" ariaLabel="Editar" (click)="editGasto(gasto)" />
                                                <p-button icon="pi pi-copy" severity="secondary" [outlined]="true" size="small" class="w-full" styleClass="w-full" ariaLabel="Duplicar" (click)="duplicarGasto(gasto)" />
                                            <p-button icon="pi pi-trash" severity="danger" [outlined]="true" size="small" class="w-full" styleClass="w-full" ariaLabel="Eliminar" (click)="deleteGasto(gasto)" />
                                        </div>
                                    </div>
                                }
                            </div>
                        </ng-template>

                        <ng-template #empty>
                            <div class="text-center py-8">
                                <i class="pi pi-inbox text-500 text-5xl mb-3"></i>
                                <p class="text-900 font-semibold text-xl mb-2">No hay gastos</p>
                                <p class="text-600 mb-4">Comienza agregando tu primer gasto</p>
                                <p-button label="Crear Gasto" icon="pi pi-plus" (onClick)="openNew()" />
                            </div>
                        </ng-template>
                    </p-dataView>
                    }
                    }

                    <!-- Nuevo componente de formulario modal con autocomplete -->
                    <app-gasto-form-modal [visible]="gastoDialog()" [gasto]="currentGasto()" [guardando]="guardandoGasto()" (visibleChange)="gastoDialog.set($event)" (save)="onSaveGasto($event)" (saveAndNew)="onSaveGasto($event, true)" (dividir)="abrirDividir()" (cancel)="hideDialog()" />

                    <app-dividir-gasto [visible]="dividirVisible()" (visibleChange)="dividirVisible.set($event)" [gasto]="gastoADividir()" (dividido)="onDividido()" />

                    <app-exportar-excel-dialog tipo="gasto" [visible]="exportarDialogVisible()" (visibleChange)="exportarDialogVisible.set($event)" [searchTermActual]="searchTerm()" [exportando]="exportandoExcel()" (exportar)="onExportarExcel($event)" />
                </div>
            </div>
        </ngxc-base-page-template>
    `
})
export class GastosListPage extends BasePageComponent implements OnDestroy {
    gastosStore = inject(GastosStore);
    protected readonly layout = inject(LayoutService);
    private readonly gastoService = inject(GastoService);
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly planificacion = inject(PlanificacionService);
    private readonly movimientoExtraService = inject(MovimientoExtraService);

    /** Etiquetas, ticket y parte compartida por id de gasto, para mostrarlos en las filas. */
    extras = signal<Map<string, MovimientoExtra>>(new Map());

    cargarExtras() {
        this.movimientoExtraService
            .porMovimiento('gasto')
            .then((mapa) => this.extras.set(mapa))
            .catch(() => this.extras.set(new Map()));
    }

    etiquetasDe(id: string): string[] {
        return (this.extras().get(id)?.etiquetas ?? '').split(',').filter(Boolean);
    }

    protected override loadingSignal = this.gastosStore.loading;
    protected override skeletonType = 'table' as const;

    readonly glossary: GlossaryConfig = {
        title: 'Glosario · Gastos',
        intro: 'Esta pantalla registra y consulta tus <strong>gastos</strong> (salidas de dinero). Cada gasto descuenta su importe del saldo de la cuenta asociada. Puedes buscarlos, ordenarlos, paginarlos y exportarlos a Excel.',
        sections: [
            {
                title: 'Botones y acciones',
                rows: [
                    { icon: 'pi pi-plus', color: '#22c55e', term: 'Nuevo Gasto', def: 'Abre el formulario para registrar un gasto: fecha, importe, concepto, categoría, proveedor, persona, forma de pago y cuenta.' },
                    { icon: 'pi pi-search', color: '#6366f1', term: 'Buscar', def: 'Filtra la tabla por concepto, categoría, proveedor o descripción. La búsqueda se aplica automáticamente al dejar de escribir.' },
                    { icon: 'pi pi-refresh', color: '#64748b', term: 'Actualizar', def: 'Vuelve a cargar la lista de gastos desde el servidor con los filtros actuales.' },
                    { icon: 'pi pi-upload', color: '#3b82f6', term: 'Exportar', def: 'Abre un diálogo de filtros (fecha, concepto, categoría, proveedor, persona) y descarga un Excel con los gastos que los cumplen.' },
                    { icon: 'pi pi-pencil', color: '#f59e0b', term: 'Editar', def: 'Modifica los datos del gasto seleccionado.' },
                    { icon: 'pi pi-trash', color: '#ef4444', term: 'Eliminar', def: 'Borra el gasto (pide confirmación). El saldo de la cuenta se recalcula.' },
                ]
            },
            {
                title: 'Columnas de la tabla',
                rows: [
                    { icon: 'pi pi-calendar', color: '#6366f1', term: 'Fecha', def: 'Día en que se produjo el gasto.' },
                    { icon: 'pi pi-id-card', color: '#8b5cf6', term: 'Persona', def: 'Persona a la que se imputa el gasto (útil en gastos compartidos o familiares).' },
                    { icon: 'pi pi-credit-card', color: '#06b6d4', term: 'Forma de Pago', def: 'Medio con el que se pagó: tarjeta, efectivo, transferencia, etc.' },
                    { icon: 'pi pi-truck', color: '#64748b', term: 'Proveedor', def: 'Comercio o entidad a quien se realizó el pago.' },
                    { icon: 'pi pi-bookmark', color: '#f59e0b', term: 'Concepto', def: 'Descripción del gasto. Debajo aparece la nota o descripción ampliada si la hubiera.' },
                    { icon: 'pi pi-wallet', color: '#3b82f6', term: 'Cuenta', def: 'Cuenta de la que sale el dinero.' },
                    { icon: 'pi pi-euro', color: '#ef4444', term: 'Importe', def: 'Cantidad gastada. Se muestra en rojo con signo negativo porque reduce tu saldo.' },
                ]
            }
        ]
    };

    @ViewChild('dt') dt!: Table;

    gastoDialog = signal<boolean>(false);
    guardandoGasto = signal(false);
    selectedGastos = signal<Gasto[]>([]);
    currentGasto = signal<Partial<Gasto>>({});
    /** Se incrementa tras crear un gasto para forzar la recarga de "gastos habituales". */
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

    categoriasPeriodo = computed(() => valoresUnicos(this.gastosStore.movimientosPeriodo().map((m) => m.categoriaNombre)));
    cuentasPeriodo = computed(() => valoresUnicos(this.gastosStore.movimientosPeriodo().map((m) => m.cuentaNombre)));
    hayFiltros = computed(() => !!this.filtroCategoria() || !!this.filtroCuenta() || this.importeMin() != null || this.importeMax() != null);

    movimientosFiltrados = computed(() => {
        const categoria = this.filtroCategoria();
        const cuenta = this.filtroCuenta();
        const min = this.importeMin();
        const max = this.importeMax();
        return this.gastosStore
            .movimientosPeriodo()
            .filter((m) => (!categoria || m.categoriaNombre === categoria) && (!cuenta || m.cuentaNombre === cuenta) && (min == null || m.importe >= min) && (max == null || m.importe <= max));
    });

    // Sin filtros se usa el sumatorio del servidor (exacto aunque el periodo tenga muchos movimientos).
    sumaPeriodoFiltrada = computed(() => (this.hayFiltros() ? this.movimientosFiltrados().reduce((total, m) => total + m.importe, 0) : this.gastosStore.sumaImporteMovimientosPeriodo()));

    limpiarFiltros() {
        this.filtroCategoria.set(null);
        this.filtroCuenta.set(null);
        this.importeMin.set(null);
        this.importeMax.set(null);
    }

    // Computed signal para totalRecords
    totalRecords = computed(() => this.gastosStore.totalRecords());

    // Subject para manejar búsqueda con debounce
    private searchSubject = new Subject<string>();

    constructor() {
        super();
        // Configurar búsqueda con debounce de 500ms
        this.searchSubject.pipe(debounceTime(500), distinctUntilChanged()).subscribe((searchValue) => {
            this.searchTerm.set(searchValue);
            this.pageNumber.set(1); // Resetear a primera página en búsqueda
            this.reloadGastos();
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
            const lastUpdate = this.gastosStore.lastUpdated();
            if (lastUpdate) {
            }
        });

        // ?editar=<id> (p. ej. desde el buscador global): abre ese gasto para editarlo.
        this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
            const id = params.get('editar');
            if (id) this.abrirParaEditar(id);
        });

        this.cargarExtras();

        // Cargar el último periodo usado (o "Hoy") de la tabla de movimientos
        this.cargarMovimientosPeriodo();
    }

    ngOnDestroy() {
        this.searchSubject.complete();
    }

    /**
     * Recargar gastos con los filtros actuales
     */
    private reloadGastos() {
        this.gastosStore.loadGastosPaginated({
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
            this.reloadGastos();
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
            this.gastosStore.loadGastosPorPeriodo({
                fechaInicio: this.toIsoDateLocal(rango[0]),
                fechaFin: this.toIsoDateLocal(rango[1])
            });
        } else {
            this.gastosStore.loadGastosPorPeriodo(calcularRangoFecha(filtro));
        }
    }

    private toIsoDateLocal(fecha: Date): string {
        const year = fecha.getFullYear();
        const month = String(fecha.getMonth() + 1).padStart(2, '0');
        const day = String(fecha.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }

    loadGastosLazy(event: ListLazyLoadEvent) {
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

        // Cargar gastos
        this.reloadGastos();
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
        this.currentGasto.set({});
        this.gastoDialog.set(true);
    }

    /** Repetir un gasto habitual: abre el modal de alta con la combinación ya rellenada. */
    onHabitualSeleccionado(habitual: TransaccionHabitualSeleccionada) {
        this.currentGasto.set({
            conceptoId: habitual.conceptoId,
            conceptoNombre: habitual.conceptoNombre,
            categoriaId: habitual.categoriaId ?? undefined,
            categoriaNombre: habitual.categoriaNombre ?? undefined,
            cuentaId: habitual.cuentaId,
            cuentaNombre: habitual.cuentaNombre,
            formaPagoId: habitual.formaPagoId,
            formaPagoNombre: habitual.formaPagoNombre,
            proveedorId: habitual.terceroId,
            proveedorNombre: habitual.terceroNombre,
            personaId: habitual.personaId,
            personaNombre: habitual.personaNombre
        });
        this.gastoDialog.set(true);
    }

    hideDialog() {
        this.gastoDialog.set(false);
        this.currentGasto.set({});
    }

    /** Duplicar: abre el alta con los datos de un gasto existente y la fecha de hoy. */
    duplicarGasto(gasto: Gasto) {
        const { id, ...resto } = gasto;
        this.currentGasto.set({ ...resto, fecha: undefined });
        this.gastoDialog.set(true);
    }

    // "N" abre un gasto nuevo, salvo que se esté escribiendo o haya un panel abierto.
    @HostListener('document:keydown', ['$event'])
    onAtajoNuevo(event: KeyboardEvent) {
        const destino = event.target as HTMLElement;
        const escribiendo = destino?.closest('input, textarea, select, [contenteditable="true"]');
        if (event.key.toLowerCase() === 'n' && !event.ctrlKey && !event.metaKey && !event.altKey && !escribiendo && !this.gastoDialog()) {
            event.preventDefault();
            this.openNew();
        }
    }

    // El panel solo se cierra cuando el servidor confirma: si falla, el usuario no pierde lo escrito
    // (el interceptor HTTP ya muestra el error).
    async onSaveGasto(guardado: GastoGuardado, yNuevo = false) {
        // Los datos opcionales no forman parte del gasto en la API: se guardan aparte tras él.
        const { extras, habiaExtras, ...gasto } = guardado;
        this.guardandoGasto.set(true);
        try {
            if (gasto.id) {
                await this.gastosStore.updateGasto({ id: gasto.id, gasto });
                await this.guardarExtras(gasto.id, extras, habiaExtras);
                this.showSuccess('Gasto actualizado correctamente');
                this.hideDialog();
            } else {
                const nuevoId = await this.crearGasto(gasto);
                await this.guardarExtras(nuevoId, extras, false);
                this.showSuccess('Gasto creado correctamente');
                this.habitualesRefresco.update((v) => v + 1);
                if (yNuevo) {
                    // Formulario listo para el siguiente, conservando lo que suele repetirse.
                    this.currentGasto.set({
                        fecha: gasto.fecha,
                        cuentaId: gasto.cuentaId,
                        cuentaNombre: gasto.cuentaNombre,
                        formaPagoId: gasto.formaPagoId,
                        formaPagoNombre: gasto.formaPagoNombre
                    });
                } else {
                    this.hideDialog();
                }
            }
            // Si cambió la fecha, el gasto puede entrar o salir del periodo filtrado: solo el servidor lo sabe.
            this.cargarMovimientosPeriodo();
            this.planificacion.invalidar();
        } catch {
            // El interceptor HTTP ya muestra el error; el panel sigue abierto para reintentar.
        } finally {
            this.guardandoGasto.set(false);
        }
    }

    /** Si fallan los extras el gasto ya está guardado: se avisa sin deshacer nada. */
    private async guardarExtras(gastoId: string, extras: ExtrasEditables | undefined, habiaExtras: boolean | undefined) {
        if (!extras) return;
        try {
            await this.movimientoExtraService.guardar('gasto', gastoId, extras, !!habiaExtras);
            this.cargarExtras();
        } catch {
            this.showWarning('El gasto se guardó, pero no las etiquetas, el ticket o la parte compartida.');
        }
    }

    private crearGasto(gasto: Partial<Gasto>): Promise<string> {
        const gastoCreate: GastoCreate = {
                conceptoId: gasto.conceptoId!,
                conceptoNombre: gasto.conceptoNombre!,
                categoriaId: gasto.categoriaId!,
                categoriaNombre: gasto.categoriaNombre!,
                proveedorId: gasto.proveedorId!,
                proveedorNombre: gasto.proveedorNombre!,
                fecha: gasto.fecha!,
                importe: gasto.importe!,
                descripcion: gasto.descripcion,
                formaPagoId: gasto.formaPagoId!,
                formaPagoNombre: gasto.formaPagoNombre!,
                personaId: gasto.personaId!,
                personaNombre: gasto.personaNombre!,
                cuentaId: gasto.cuentaId!,
                cuentaNombre: gasto.cuentaNombre!,
            };

        const displayData: Partial<Gasto> = {
            conceptoNombre: gasto.conceptoNombre,
            categoriaNombre: gasto.categoriaNombre,
            cuentaNombre: gasto.cuentaNombre,
            formaPagoNombre: gasto.formaPagoNombre,
            proveedorNombre: gasto.proveedorNombre,
            personaNombre: gasto.personaNombre
        };

        return this.gastosStore.createGasto(gastoCreate, displayData);
    }

    private async abrirParaEditar(id: string) {
        try {
            this.editGasto(await firstValueFrom(this.gastoService.getById(id)));
        } catch {
            // El interceptor HTTP ya avisa si no existe.
        }
        this.router.navigate([], { queryParams: { editar: null }, queryParamsHandling: 'merge', replaceUrl: true });
    }

    dividirVisible = signal(false);
    gastoADividir = signal<Gasto | null>(null);

    abrirDividir() {
        this.gastoADividir.set(this.currentGasto() as Gasto);
        this.hideDialog();
        this.dividirVisible.set(true);
    }

    onDividido() {
        this.showSuccess('Gasto dividido correctamente');
        this.cargarMovimientosPeriodo();
        this.planificacion.invalidar();
    }

    editGasto(gasto: Gasto) {
        this.currentGasto.set({ ...gasto });
        this.gastoDialog.set(true);
    }

    deleteGasto(gasto: Gasto) {
        this.confirmAction(
            `¿Estás seguro de eliminar el gasto "${gasto.conceptoNombre}"?`,
            () =>
                this.gastosStore.deleteGasto(gasto.id).then(
                    () => this.showSuccess('Gasto eliminado correctamente'),
                    () => undefined // el interceptor HTTP ya muestra el error
                ),
            {
                header: 'Confirmar eliminación',
                acceptLabel: 'Sí, eliminar',
                rejectLabel: 'Cancelar'
            }
        );
    }

    deleteSelectedGastos() {
        this.confirmAction(
            '¿Estás seguro de eliminar los gastos seleccionados?',
            async () => {
                const seleccionados = this.selectedGastos();
                const resultados = await Promise.allSettled(seleccionados.map((gasto) => this.gastosStore.deleteGasto(gasto.id)));
                const fallidos = seleccionados.filter((_, i) => resultados[i].status === 'rejected');

                if (fallidos.length === 0) {
                    this.showSuccess('Gastos eliminados correctamente');
                } else {
                    this.showError(`No se pudieron eliminar ${fallidos.length} de ${seleccionados.length} gastos`);
                }
                this.selectedGastos.set(fallidos);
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
        firstValueFrom(this.gastoService.descargarExcel(filtros))
            .then((blob) => {
                this.descargarBlob(blob, `gastos_${new Date().toISOString().split('T')[0]}.xlsx`);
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

    selectGasto(gasto: Gasto) {
        this.gastosStore.selectGasto(gasto);
    }
}
