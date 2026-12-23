import { SwipeEliminarDirective } from '@/shared/directives/swipe-eliminar.directive';
import { DiaMovimientoPipe, claveDia, empiezaDia } from '@/shared/pipes/dia-movimiento.pipe';
import { alArrastrarParaRecargar } from '@/layout/service/pull-to-refresh.service';
import { alPulsarNuevo } from '@/layout/service/accion-nuevo.service';
import { hayDialogoAbierto } from '@/layout/service/atajos.service';
import { FiltrosMovimientos, SIN_FILTROS_MOVIMIENTOS, leerFiltrosMovimientos } from '@/shared/utils/enlace-movimientos.util';
import { Component, inject, ChangeDetectionStrategy, signal, computed, effect, ViewChild, OnDestroy, HostListener } from '@angular/core';
import { ConvertirTraspasoComponent, MovimientoATraspaso } from '@/shared/components/convertir-traspaso.component';
import { BandejaBancoService } from '@/core/services/bandeja-banco.service';
import { EmptyStateComponent } from '@/shared/components/empty-state.component';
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
import { IngresoFormModalComponent, IngresoGuardado } from '../components/ingreso-form-modal.component';
import { MovimientoExtraService } from '@/core/services/api/movimiento-extra.service';
import { BasePageComponent, BasePageTemplateComponent, HelpGlossaryComponent, GlossaryConfig, ListLazyLoadEvent } from '@sergioizq/ngx-crud-ui';
import { DataViewModule } from 'primeng/dataview';
import { PopoverModule } from 'primeng/popover';
import { TooltipModule } from 'primeng/tooltip';
import { Menu, MenuModule } from 'primeng/menu';
import { MenuItem } from 'primeng/api';
import { LayoutService } from '@/layout/service/layout.service';
import { TransaccionesHabitualesChipsComponent, TransaccionHabitualSeleccionada, ExportarExcelDialogComponent, ExportarExcelFiltros } from '@/shared/components';
import { IngresoService } from '@/core/services/api/ingreso.service';
import { HideAmountPipe } from '@/shared/pipes/hide-amount.pipe';
import { DeshacerService } from '@/shared/components/deshacer-toast.component';
import { calcularRangoFecha, FiltroPeriodoRapido } from '@/shared/utils/rango-fecha.util';
import { guardarPreferencias, leerPreferencias, valoresUnicos } from '@/shared/utils/preferencias-listado.util';

const CLAVE_PREFERENCIAS = 'kash_ingresos_listado';

@Component({
    selector: 'app-ingresos-list-page',
    standalone: true,
    imports: [DiaMovimientoPipe, SwipeEliminarDirective, EmptyStateComponent, ConvertirTraspasoComponent,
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
        TooltipModule,
        MenuModule,
        PopoverModule,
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
            <div class="card surface-ground px-2 py-3 md:px-6 md:py-5 lg:px-8">
                <div class="surface-card shadow-2 border-round p-4 md:p-6">
                    <app-transacciones-habituales-chips tipo="ingreso" [refresco]="habitualesRefresco()" (seleccionar)="onHabitualSeleccionado($event)" />

                    <p-toolbar styleClass="mb-4 gap-2 p-3 md:p-4">
                        <ng-template #start>
                            @if (!layout.isMobileView()) {
                                <p-button label="Nuevo ingreso" icon="pi pi-plus" class="mr-3" (onClick)="openNew()" />
                            }
                            <p-selectbutton [options]="vistas" optionLabel="label" optionValue="value" [ngModel]="vista()" (ngModelChange)="vista.set($event)" [allowEmpty]="false" />
                        </ng-template>

                        <ng-template #end>
                            <ngxc-help-glossary [config]="glossary" class="mr-2" />
                            <p-button icon="pi pi-refresh" severity="secondary" [text]="true" [rounded]="true" (onClick)="refreshTable()" pTooltip="Actualizar" ariaLabel="Actualizar" class="mr-1" />
                            <p-button label="Exportar" icon="pi pi-upload" severity="secondary" [outlined]="true" (onClick)="exportarDialogVisible.set(true)" />
                        </ng-template>
                    </p-toolbar>

                    @if (vista() === 'periodo') {
                    <div class="mb-2">
                        <div class="flex flex-col md:flex-row md:items-center md:justify-between gap-3 mb-4">
                            <h5 class="m-0 font-semibold text-lg">Movimientos</h5>
                            <div class="flex flex-wrap items-center gap-2">
                                <p-button label="Hoy" size="small" [rounded]="true" [outlined]="filtroPeriodoActivo() !== 'hoy'" (onClick)="seleccionarFiltroPeriodo('hoy')" />
                                <p-button label="Esta semana" size="small" [rounded]="true" [outlined]="filtroPeriodoActivo() !== 'semana'" (onClick)="seleccionarFiltroPeriodo('semana')" />
                                <p-button label="Este mes" size="small" [rounded]="true" [outlined]="filtroPeriodoActivo() !== 'mes'" (onClick)="seleccionarFiltroPeriodo('mes')" />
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

                        <div class="grid grid-cols-3 gap-2 md:gap-3 mb-4">
                            <div class="kash-kpi">
                                <span class="kash-kpi-label">{{ hayFiltros() ? 'Total filtrado' : 'Total' }}</span>
                                <span class="kash-kpi-value text-green-500">+ {{ sumaPeriodoFiltrada() | hideAmount:'currency' }}</span>
                            </div>
                            <div class="kash-kpi">
                                <span class="kash-kpi-label">Movimientos</span>
                                <span class="kash-kpi-value">{{ movimientosFiltrados().length }}</span>
                            </div>
                            <div class="kash-kpi">
                                <span class="kash-kpi-label">Ingreso medio</span>
                                <span class="kash-kpi-value">{{ mediaPeriodo() | hideAmount:'currency' }}</span>
                            </div>
                        </div>

                        <div class="flex flex-wrap items-center gap-2 mb-4">
                            <p-button label="Filtros" icon="pi pi-sliders-h" severity="secondary" [outlined]="!hayFiltros()" size="small" [rounded]="true" [badge]="numFiltros() ? '' + numFiltros() : undefined" (onClick)="filtrosPop.toggle($event)" />
                            @if (filtroCategoria()) {
                                <span class="kash-chip kash-chip-filter"><i class="pi pi-tag"></i>{{ filtroCategoria() }}<button type="button" aria-label="Quitar filtro de categoría" (click)="filtroCategoria.set(null)"><i class="pi pi-times"></i></button></span>
                            }
                            @if (filtroCuenta()) {
                                <span class="kash-chip kash-chip-filter"><i class="pi pi-wallet"></i>{{ filtroCuenta() }}<button type="button" aria-label="Quitar filtro de cuenta" (click)="filtroCuenta.set(null)"><i class="pi pi-times"></i></button></span>
                            }
                            @if (importeMin() != null) {
                                <span class="kash-chip kash-chip-filter">≥ {{ importeMin() | currency: 'EUR' }}<button type="button" aria-label="Quitar importe mínimo" (click)="importeMin.set(null)"><i class="pi pi-times"></i></button></span>
                            }
                            @if (importeMax() != null) {
                                <span class="kash-chip kash-chip-filter">≤ {{ importeMax() | currency: 'EUR' }}<button type="button" aria-label="Quitar importe máximo" (click)="importeMax.set(null)"><i class="pi pi-times"></i></button></span>
                            }
                            @if (numFiltros() > 1) {
                                <p-button label="Limpiar todo" [text]="true" size="small" (onClick)="limpiarFiltros()" />
                            }
                        </div>

                        <p-popover #filtrosPop appendTo="body">
                            <div class="flex flex-col gap-3 w-72">
                                <span class="font-semibold">Filtrar movimientos</span>
                                <p-select [options]="categoriasPeriodo()" [ngModel]="filtroCategoria()" (ngModelChange)="filtroCategoria.set($event)" [showClear]="true" placeholder="Categoría" styleClass="w-full" appendTo="body" />
                                <p-select [options]="cuentasPeriodo()" [ngModel]="filtroCuenta()" (ngModelChange)="filtroCuenta.set($event)" [showClear]="true" placeholder="Cuenta" styleClass="w-full" appendTo="body" />
                                <div class="grid grid-cols-2 gap-2">
                                    <p-inputnumber [ngModel]="importeMin()" (ngModelChange)="importeMin.set($event)" mode="currency" currency="EUR" locale="es-ES" placeholder="Mínimo" inputStyleClass="w-full" />
                                    <p-inputnumber [ngModel]="importeMax()" (ngModelChange)="importeMax.set($event)" mode="currency" currency="EUR" locale="es-ES" placeholder="Máximo" inputStyleClass="w-full" />
                                </div>
                                <div class="flex justify-between">
                                    <p-button label="Limpiar" [text]="true" size="small" [disabled]="!hayFiltros()" (onClick)="limpiarFiltros()" />
                                    <p-button label="Listo" size="small" (onClick)="filtrosPop.hide()" />
                                </div>
                            </div>
                        </p-popover>

                        @if (!layout.isMobileView()) {
                        <div class="overflow-x-auto">
                            <p-table
                                [value]="movimientosFiltrados()"
                                [paginator]="true"
                                [rows]="10"
                                [loading]="ingresosStore.loadingMovimientosPeriodo()"
                                [loadingIcon]="'none'"
                                [tableStyle]="{ 'min-width': '56rem' }"
                                styleClass="kash-table p-datatable-loading-icon-none"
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
                                        <th pSortableColumn="fecha" style="width: 7rem">Fecha <p-sortIcon field="fecha" /></th>
                                        <th pSortableColumn="conceptoNombre">Concepto <p-sortIcon field="conceptoNombre" /></th>
                                        <th pSortableColumn="cuentaNombre" style="width: 11rem">Cuenta <p-sortIcon field="cuentaNombre" /></th>
                                        <th>Detalles</th>
                                        <th pSortableColumn="importe" class="text-right" style="width: 9rem">Importe <p-sortIcon field="importe" /></th>
                                        <th style="width: 8.5rem"><span class="sr-only">Acciones</span></th>
                                    </tr>
                                </ng-template>
                                <ng-template #body let-ingreso>
                                    <tr class="cursor-pointer" (click)="editIngreso(ingreso)">
                                        <ng-container *ngTemplateOutlet="celdasIngreso; context: { $implicit: ingreso }" />
                                    </tr>
                                </ng-template>
                                <ng-template #emptymessage>
                                    <tr><td colspan="6"><ng-container *ngTemplateOutlet="vacioIngreso; context: { $implicit: 'No hay ingresos en este periodo' }" /></td></tr>
                                </ng-template>
                            </p-table>
                        </div>
                        } @else {
                        <p-dataView styleClass="kash-mobile-dataview" [value]="movimientosFiltrados()" [rows]="10" [paginator]="true" [loading]="ingresosStore.loadingMovimientosPeriodo()" [showCurrentPageReport]="true" currentPageReportTemplate="{first}-{last} de {totalRecords}">
                            <ng-template #list let-movimientos>
                                <div class="kash-list">
                                    @for (ingreso of movimientos; track ingreso.id; let i = $index) {
                                        @if (empiezaDia(movimientos, i)) {
                                            <div class="kash-list-dia"><span>{{ ingreso.fecha | diaMovimiento }}</span><span>{{ totalDia(ingreso.fecha) | hideAmount:'currency' }}</span></div>
                                        }
                                        <ng-container *ngTemplateOutlet="tarjetaIngreso; context: { $implicit: ingreso }" />
                                    }
                                </div>
                            </ng-template>
                            <ng-template #empty>
                                <ng-container *ngTemplateOutlet="vacioIngreso; context: { $implicit: 'No hay ingresos en este periodo' }" />
                            </ng-template>
                        </p-dataView>
                        }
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
                        [tableStyle]="{ 'min-width': '56rem' }"
                        styleClass="kash-table p-datatable-loading-icon-none"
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
                            <div class="flex flex-col md:flex-row items-center justify-between gap-3 py-2">
                                <h5 class="m-0 font-semibold text-lg">Historial de ingresos</h5>
                                <p-iconfield class="w-full md:w-auto">
                                    <p-inputicon styleClass="pi pi-search" />
                                    <input pInputText type="text" (input)="onGlobalFilter(dt, $event)" placeholder="Buscar..." class="w-full md:w-72" />
                                </p-iconfield>
                            </div>
                        </ng-template>
                        <ng-template #header>
                            <tr>
                                <th pSortableColumn="fecha" style="width: 7rem">Fecha <p-sortIcon field="fecha" /></th>
                                <th pSortableColumn="conceptoNombre">Concepto <p-sortIcon field="conceptoNombre" /></th>
                                <th pSortableColumn="cuentaNombre" style="width: 11rem">Cuenta <p-sortIcon field="cuentaNombre" /></th>
                                <th>Detalles</th>
                                <th pSortableColumn="importe" class="text-right" style="width: 9rem">Importe <p-sortIcon field="importe" /></th>
                                <th style="width: 8.5rem"><span class="sr-only">Acciones</span></th>
                            </tr>
                        </ng-template>
                        <ng-template #body let-ingreso>
                            <tr class="cursor-pointer" (click)="editIngreso(ingreso)">
                                <ng-container *ngTemplateOutlet="celdasIngreso; context: { $implicit: ingreso }" />
                            </tr>
                        </ng-template>
                        <ng-template #loadingbody>
                            <tr>
                                <td><p-skeleton width="3.5rem" /></td>
                                <td><div class="flex flex-col gap-2"><p-skeleton width="70%" /><p-skeleton width="45%" height=".8rem" /></div></td>
                                <td><p-skeleton width="6rem" /></td>
                                <td><p-skeleton width="8rem" height="1.4rem" borderRadius="1rem" /></td>
                                <td><p-skeleton width="5rem" styleClass="ml-auto" /></td>
                                <td></td>
                            </tr>
                        </ng-template>
                        <ng-template #emptymessage>
                            <tr><td colspan="6"><ng-container *ngTemplateOutlet="vacioIngreso; context: { $implicit: 'No hay ingresos' }" /></td></tr>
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
                            <p-iconfield>
                                <p-inputicon styleClass="pi pi-search" />
                                <input pInputText type="text" (input)="onSearchInput($event)" placeholder="Buscar ingresos..." class="w-full" />
                            </p-iconfield>
                        </ng-template>
                        <ng-template #list let-ingresos>
                            <div class="kash-list">
                                @for (ingreso of ingresos; track ingreso.id; let i = $index) {
                                    @if (sortColumn() === 'fecha' && empiezaDia(ingresos, i)) {
                                        <div class="kash-list-dia"><span>{{ ingreso.fecha | diaMovimiento }}</span></div>
                                    }
                                    <ng-container *ngTemplateOutlet="tarjetaIngreso; context: { $implicit: ingreso }" />
                                }
                            </div>
                        </ng-template>
                        <ng-template #empty>
                            <ng-container *ngTemplateOutlet="vacioIngreso; context: { $implicit: 'No hay ingresos' }" />
                        </ng-template>
                    </p-dataView>
                    }
                    }

                    <!-- Plantillas compartidas por las vistas "periodo" e "historial" -->

                    <ng-template #celdasIngreso let-ingreso>
                        <td class="whitespace-nowrap">
                            <div class="font-medium text-900">{{ ingreso.fecha | date: 'd MMM' }}</div>
                            <div class="text-xs text-500">{{ ingreso.fecha | date: 'yyyy' }}</div>
                        </td>
                        <td>
                            <div class="flex flex-col gap-1 min-w-0">
                                <div class="flex flex-wrap items-center gap-2">
                                    <span class="font-semibold text-900">{{ ingreso.conceptoNombre }}</span>
                                    @if (bandeja.confirmados().has(ingreso.id)) { <i class="pi pi-verified text-green-600 text-sm" pTooltip="Confirmado por el banco" aria-label="Confirmado por el banco"></i> }
                                    @if (adjuntos().get(ingreso.id); as url) {
                                        <a [href]="url" target="_blank" rel="noopener" class="text-primary" title="Ver factura" aria-label="Ver factura" (click)="$event.stopPropagation()"><i class="pi pi-paperclip text-xs"></i></a>
                                    }
                                </div>
                                @if (ingreso.clienteNombre || ingreso.descripcion) {
                                    <span class="text-sm text-500">{{ ingreso.clienteNombre }}@if (ingreso.clienteNombre && ingreso.descripcion) { · }{{ ingreso.descripcion }}</span>
                                }
                            </div>
                        </td>
                        <td class="text-700">{{ ingreso.cuentaNombre || '—' }}</td>
                        <td>
                            <div class="flex flex-wrap gap-1">
                                @if (ingreso.categoriaNombre) { <span class="kash-chip"><i class="pi pi-tag"></i>{{ ingreso.categoriaNombre }}</span> }
                                @if (ingreso.formaPagoNombre) { <span class="kash-chip"><i class="pi pi-credit-card"></i>{{ ingreso.formaPagoNombre }}</span> }
                                @if (ingreso.personaNombre) { <span class="kash-chip"><i class="pi pi-user"></i>{{ ingreso.personaNombre }}</span> }
                            </div>
                        </td>
                        <td class="text-right whitespace-nowrap">
                            <span class="font-semibold text-green-500">+ {{ ingreso.importe | hideAmount:'currency' }}</span>
                        </td>
                        <td class="text-right">
                            <div class="kash-row-actions">
                                <p-button icon="pi pi-pencil" severity="secondary" [text]="true" [rounded]="true" ariaLabel="Editar" pTooltip="Editar" tooltipPosition="top" (click)="$event.stopPropagation(); editIngreso(ingreso)" />
                                <p-button icon="pi pi-copy" severity="secondary" [text]="true" [rounded]="true" ariaLabel="Duplicar con fecha de hoy" pTooltip="Duplicar con fecha de hoy" tooltipPosition="top" (click)="$event.stopPropagation(); duplicarIngreso(ingreso)" />
                                <p-button icon="pi pi-arrow-right-arrow-left" severity="secondary" [text]="true" [rounded]="true" ariaLabel="Es un traspaso" pTooltip="Es un traspaso entre tus cuentas (no cuenta como ingreso)" tooltipPosition="top" (click)="$event.stopPropagation(); abrirTraspaso(ingreso)" />
                                <p-button icon="pi pi-trash" severity="danger" [text]="true" [rounded]="true" ariaLabel="Eliminar" pTooltip="Eliminar" tooltipPosition="top" (click)="$event.stopPropagation(); deleteIngreso(ingreso)" />
                            </div>
                        </td>
                    </ng-template>


                    <ng-template #tarjetaIngreso let-ingreso>
                        <div class="kash-list-item" role="button" tabindex="0" (click)="editIngreso(ingreso)" (keydown.enter)="editIngreso(ingreso)" (kashSwipeEliminar)="deleteIngreso(ingreso)">
                            <div class="kash-list-icon kash-list-icon-ingreso"><i class="pi pi-arrow-down-left"></i></div>
                            <div class="flex-1 min-w-0">
                                <div class="font-semibold text-900 truncate">{{ ingreso.conceptoNombre }} @if (bandeja.confirmados().has(ingreso.id)) { <i class="pi pi-verified text-green-600 text-sm" pTooltip="Confirmado por el banco" aria-label="Confirmado por el banco"></i> }@if (adjuntos().has(ingreso.id)) { <i class="pi pi-paperclip text-xs text-primary ml-1" aria-label="Con factura adjunta"></i> }</div>
                                <div class="text-xs text-500 truncate">{{ ingreso.fecha | date: 'd MMM yyyy' }}@if (ingreso.clienteNombre) { · {{ ingreso.clienteNombre }} }@if (ingreso.cuentaNombre) { · {{ ingreso.cuentaNombre }} }</div>
                            </div>
                            <div class="flex items-center gap-1">
                                <span class="font-semibold text-green-500 whitespace-nowrap">+ {{ ingreso.importe | hideAmount:'currency' }}</span>
                                <p-button icon="pi pi-ellipsis-v" severity="secondary" [text]="true" [rounded]="true" size="small" ariaLabel="Más acciones" (click)="abrirAcciones($event, ingreso)" />
                            </div>
                        </div>
                    </ng-template>

                    <ng-template #vacioIngreso let-titulo>
                        <app-empty-state icon="pi pi-money-bill" [titulo]="titulo" descripcion="Registra un ingreso nuevo o prueba con otro periodo o filtros.">
                            <p-button label="Nuevo ingreso" icon="pi pi-plus" (onClick)="openNew()" />
                            @if (vista() === 'periodo' && hayFiltros()) {
                                <p-button label="Limpiar filtros" icon="pi pi-filter-slash" [text]="true" (onClick)="limpiarFiltros()" />
                            }
                        </app-empty-state>
                    </ng-template>

                    <p-menu #menuAcciones [model]="accionesMenu" [popup]="true" appendTo="body" />

                    @if (layout.isMobileView()) {
                        <p-button class="kash-fab" icon="pi pi-plus" [rounded]="true" ariaLabel="Nuevo ingreso" (onClick)="openNew()" />
                    }

                    <!-- Nuevo componente de formulario modal con autocomplete -->
                    <app-ingreso-form-modal [visible]="ingresoDialog()" [ingreso]="currentIngreso()" [guardando]="guardandoIngreso()" (visibleChange)="ingresoDialog.set($event)" (save)="onSaveIngreso($event)" (saveAndNew)="onSaveIngreso($event, true)" (cancel)="hideDialog()" />

                    <app-exportar-excel-dialog tipo="ingreso" [visible]="exportarDialogVisible()" (visibleChange)="exportarDialogVisible.set($event)" [searchTermActual]="searchTerm()" [exportando]="exportandoExcel()" (exportar)="onExportarExcel($event)" />
                </div>
            </div>
            <app-convertir-traspaso [(visible)]="traspasoVisible" [movimiento]="traspasoMovimiento()" (hecho)="traspasoHecho()" />
        </ngxc-base-page-template>
    `
})
export class IngresosListPage extends BasePageComponent implements OnDestroy {
    /** Móvil (app instalada): tirar hacia abajo desde arriba recarga la lista. */
    private readonly recargaTactil = alArrastrarParaRecargar(() => this.refreshTable(false));
    private readonly nuevoTactil = alPulsarNuevo(() => this.openNew());

    ingresosStore = inject(IngresosStore);
    readonly bandeja = inject(BandejaBancoService);
    private readonly cargaBandeja = this.bandeja.cargar();
    protected readonly layout = inject(LayoutService);
    private readonly deshacer = inject(DeshacerService);
    private readonly ingresoService = inject(IngresoService);
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly movimientoExtraService = inject(MovimientoExtraService);
    /** Url de la factura adjunta por id de ingreso. */
    readonly adjuntos = signal<Map<string, string>>(new Map());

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
                    { icon: 'pi pi-trash', color: '#ef4444', term: 'Eliminar', def: 'Borra el ingreso al momento; durante unos segundos puedes pulsar «Deshacer» para recuperarlo. El saldo de la cuenta se recalcula.' },
                ]
            },
            {
                title: 'Columnas de la tabla',
                rows: [
                    { icon: 'pi pi-calendar', color: '#6366f1', term: 'Fecha', def: 'Día en que se produjo el ingreso.' },
                    { icon: 'pi pi-bookmark', color: '#f59e0b', term: 'Concepto', def: 'Descripción del ingreso. Debajo aparecen el cliente y la nota ampliada si la hubiera.' },
                    { icon: 'pi pi-wallet', color: '#3b82f6', term: 'Cuenta', def: 'Cuenta en la que entra el dinero.' },
                    { icon: 'pi pi-tags', color: '#8b5cf6', term: 'Detalles', def: 'Categoría, forma de pago y persona del ingreso, como etiquetas pequeñas.' },
                    { icon: 'pi pi-euro', color: '#22c55e', term: 'Importe', def: 'Cantidad recibida. Se muestra en verde porque aumenta tu saldo.' },
                    { icon: 'pi pi-pencil', color: '#64748b', term: 'Fila', def: 'Haz clic en una fila para editarla. Los botones de editar, duplicar y eliminar aparecen al pasar el ratón; en móvil, en el botón ⋮.' },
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
    numFiltros = computed(() => [this.filtroCategoria(), this.filtroCuenta(), this.importeMin(), this.importeMax()].filter((v) => v != null && v !== '').length);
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

    mediaPeriodo = computed(() => {
        const n = this.movimientosFiltrados().length;
        return n ? this.sumaPeriodoFiltrada() / n : 0;
    });

    /** Menú de acciones de las tarjetas móviles (un único menú compartido). */
    @ViewChild('menuAcciones') private menuAcciones?: Menu;
    private ingresoMenu?: Ingreso;
    traspasoVisible = signal(false);
    traspasoMovimiento = signal<MovimientoATraspaso | null>(null);

    /** La nómina que pasas a otra cuenta, etc.: deja de contar como ingreso y pasa a ser un traspaso. */
    abrirTraspaso(m: Ingreso): void {
        this.traspasoMovimiento.set({
            origen: 'movimiento',
            id: m.id,
            tipo: 'ingreso',
            descripcion: m.conceptoNombre || m.descripcion || '',
            importe: m.importe,
            cuentaNombre: m.cuentaNombre ?? ''
        });
        this.traspasoVisible.set(true);
    }

    traspasoHecho(): void {
        this.reloadIngresos();
        void this.bandeja.cargar(true);
    }

    readonly accionesMenu: MenuItem[] = [
        { label: 'Editar', icon: 'pi pi-pencil', command: () => this.ingresoMenu && this.editIngreso(this.ingresoMenu) },
        { label: 'Duplicar con fecha de hoy', icon: 'pi pi-copy', command: () => this.ingresoMenu && this.duplicarIngreso(this.ingresoMenu) },
        { label: 'Es un traspaso', icon: 'pi pi-arrow-right-arrow-left', command: () => this.ingresoMenu && this.abrirTraspaso(this.ingresoMenu) },
        { separator: true },
        { label: 'Eliminar', icon: 'pi pi-trash', styleClass: 'kash-menu-danger', command: () => this.ingresoMenu && this.deleteIngreso(this.ingresoMenu) }
    ];

    abrirAcciones(event: Event, ingreso: Ingreso) {
        event.stopPropagation();
        this.ingresoMenu = ingreso;
        this.menuAcciones?.toggle(event);
    }

    /** Abre la tabla de Movimientos con los filtros de un enlace; quedan como chips y salen de la URL. */
    private aplicarFiltrosEnlace(f: FiltrosMovimientos) {
        this.vista.set('periodo');
        this.limpiarFiltros();
        this.filtroCategoria.set(f.categoria ?? null);
        this.filtroCuenta.set(f.cuenta ?? null);
        if (f.desde && f.hasta) {
            this.rangoPersonalizado.set([f.desde, f.hasta]);
            this.filtroPeriodoActivo.set('rango');
        } else {
            this.filtroPeriodoActivo.set('mes');
        }
        this.cargarMovimientosPeriodo();
        this.router.navigate([], { queryParams: SIN_FILTROS_MOVIMIENTOS, queryParamsHandling: 'merge', replaceUrl: true });
    }

    readonly empiezaDia = empiezaDia;

    /** Total de un día dentro del periodo filtrado (para la cabecera del día en la lista móvil). */
    totalDia(fecha: string): number {
        const dia = claveDia(fecha);
        return this.movimientosFiltrados().reduce((t, m) => (claveDia(m.fecha) === dia ? t + m.importe : t), 0);
    }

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
        this.cargarAdjuntos();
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
            // Enlace con contexto (?categoria, ?cuenta, ?desde/?hasta) desde presupuestos, análisis, cuentas…
            const filtros = leerFiltrosMovimientos(params);
            if (filtros) this.aplicarFiltrosEnlace(filtros);
            // ?nuevo=1 (atajo I desde cualquier pantalla): abre el alta y limpia el parámetro.
            if (params.get('nuevo')) {
                this.openNew();
                this.router.navigate([], { queryParams: { nuevo: null }, queryParamsHandling: 'merge', replaceUrl: true });
            }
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
    /** @param avisar false al arrastrar para recargar: ese gesto ya tiene su propio indicador. */
    refreshTable(avisar = true) {
        if (this.vista() === 'periodo') {
            this.cargarMovimientosPeriodo();
        } else {
            this.reloadIngresos();
        }
        if (avisar) this.showInfo('Datos actualizados', 'Actualización');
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
        if (event.key.toLowerCase() === 'n' && !event.ctrlKey && !event.metaKey && !event.altKey && !escribiendo && !this.ingresoDialog() && !hayDialogoAbierto()) {
            event.preventDefault();
            this.openNew();
        }
    }

    // El panel solo se cierra cuando el servidor confirma: si falla, el usuario no pierde lo escrito
    // (el interceptor HTTP ya muestra el error).
    async onSaveIngreso(guardado: IngresoGuardado, yNuevo = false) {
        // La factura no forma parte del ingreso en la API: se sube aparte tras guardarlo.
        const { factura, ...ingreso } = guardado;
        this.guardandoIngreso.set(true);
        try {
            if (ingreso.id) {
                await this.ingresosStore.updateIngreso({ id: ingreso.id, ingreso });
                await this.subirFactura(ingreso.id, factura);
                this.showSuccess('Ingreso actualizado correctamente');
                this.hideDialog();
            } else {
                const nuevoId = await this.crearIngreso(ingreso);
                await this.subirFactura(nuevoId, factura);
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

    /** Si falla la subida el ingreso ya está guardado: se avisa sin deshacer nada. */
    private async subirFactura(ingresoId: string, factura: File | null | undefined): Promise<void> {
        if (!factura) return;
        try {
            // Solo el archivo: los demás datos extra (etiquetas, parte compartida) no se tocan.
            await this.movimientoExtraService.guardar('ingreso', ingresoId, { etiquetas: [], personaId: null, importePersona: null, ticket: factura }, false);
            this.cargarAdjuntos();
        } catch {
            this.showWarning('El ingreso se guardó, pero no se pudo subir la factura.');
        }
    }

    private cargarAdjuntos(): void {
        this.movimientoExtraService
            .porMovimiento('ingreso')
            .then((mapa) => this.adjuntos.set(new Map([...mapa].filter(([, x]) => !!x.adjuntoUrl).map(([id, x]) => [id, x.adjuntoUrl!]))))
            .catch(() => undefined);
    }

    private crearIngreso(ingreso: Partial<Ingreso>): Promise<string> {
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

    /** Borra sin pedir confirmación y ofrece "Deshacer" unos segundos (el backend lo guarda 30 días en la papelera). */
    deleteIngreso(ingreso: Ingreso) {
        this.ingresosStore.deleteIngreso(ingreso.id).then(
            () =>
                this.deshacer.ofrecer(`Ingreso "${ingreso.conceptoNombre}" eliminado`, async () => {
                    await firstValueFrom(this.ingresoService.restaurar(ingreso.id));
                    this.recargarTrasRestaurar();
                }),
            () => undefined // el interceptor HTTP ya muestra el error
        );
    }

    private recargarTrasRestaurar() {
        if (this.vista() === 'periodo') this.cargarMovimientosPeriodo();
        else this.reloadIngresos();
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
