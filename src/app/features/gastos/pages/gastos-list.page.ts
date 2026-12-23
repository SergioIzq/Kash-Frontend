import { GastoProgramado } from '@/core/models/gasto-programado.model';
import { DiaMovimientoPipe, claveDia, empiezaDia } from '@/shared/pipes/dia-movimiento.pipe';
import { fechaIsoLocal } from '@/shared/utils/prevision.util';
import { SwipeEliminarDirective } from '@/shared/directives/swipe-eliminar.directive';
import { AvisoGastoService } from '@/core/services/aviso-gasto.service';
import { alArrastrarParaRecargar } from '@/layout/service/pull-to-refresh.service';
import { alPulsarNuevo } from '@/layout/service/accion-nuevo.service';
import { hayDialogoAbierto } from '@/layout/service/atajos.service';
import { FiltrosMovimientos, SIN_FILTROS_MOVIMIENTOS, leerFiltrosMovimientos } from '@/shared/utils/enlace-movimientos.util';
import { Component, inject, ChangeDetectionStrategy, signal, computed, effect, ViewChild, OnDestroy, HostListener } from '@angular/core';
import { ConvertirTraspasoComponent, MovimientoATraspaso } from '@/shared/components/convertir-traspaso.component';
import { BandejaBancoService } from '@/core/services/bandeja-banco.service';
import { EmptyStateComponent } from '@/shared/components/empty-state.component';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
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
import { PopoverModule } from 'primeng/popover';
import { TooltipModule } from 'primeng/tooltip';
import { Menu, MenuModule } from 'primeng/menu';
import { MenuItem } from 'primeng/api';
import { LayoutService } from '@/layout/service/layout.service';
import { TransaccionesHabitualesChipsComponent, TransaccionHabitualSeleccionada, ExportarExcelDialogComponent, ExportarExcelFiltros } from '@/shared/components';
import { GastoService } from '@/core/services/api/gasto.service';
import { PlanificacionService } from '@/core/services/planificacion.service';
import { HideAmountPipe } from '@/shared/pipes/hide-amount.pipe';
import { DeshacerService } from '@/shared/components/deshacer-toast.component';
import { calcularRangoFecha, FiltroPeriodoRapido } from '@/shared/utils/rango-fecha.util';
import { guardarPreferencias, leerPreferencias, valoresUnicos } from '@/shared/utils/preferencias-listado.util';

const CLAVE_PREFERENCIAS = 'kash_gastos_listado';

@Component({
    selector: 'app-gastos-list-page',
    standalone: true,
    imports: [DiaMovimientoPipe, RouterLink, SwipeEliminarDirective, EmptyStateComponent, ConvertirTraspasoComponent,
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
            <div class="card surface-ground px-2 py-3 md:px-6 md:py-5 lg:px-8">
                <div class="surface-card shadow-2 border-round p-4 md:p-6">
                    <app-transacciones-habituales-chips tipo="gasto" [refresco]="habitualesRefresco()" (seleccionar)="onHabitualSeleccionado($event)" />

                    <p-toolbar styleClass="mb-4 gap-2 p-3 md:p-4">
                        <ng-template #start>
                            @if (!layout.isMobileView()) {
                                <p-button label="Nuevo gasto" icon="pi pi-plus" class="mr-3" (onClick)="openNew()" />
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
                                <span class="kash-kpi-value text-red-500">- {{ sumaPeriodoFiltrada() | hideAmount:'currency' }}</span>
                            </div>
                            <div class="kash-kpi">
                                <span class="kash-kpi-label">Movimientos</span>
                                <span class="kash-kpi-value">{{ movimientosFiltrados().length }}</span>
                            </div>
                            <div class="kash-kpi">
                                <span class="kash-kpi-label">Gasto medio</span>
                                <span class="kash-kpi-value">{{ mediaPeriodo() | hideAmount:'currency' }}</span>
                            </div>
                        </div>

                        <div class="flex flex-wrap items-center gap-2 mb-4">
                            <p-button label="Filtros" icon="pi pi-sliders-h" severity="secondary" [outlined]="!hayFiltros()" size="small" [rounded]="true" [badge]="numFiltros() ? '' + numFiltros() : undefined" (onClick)="filtrosPop.toggle($event)" />
                            @if (filtroCategoria()) {
                                <span class="kash-chip kash-chip-filter"><i class="pi pi-tag"></i>{{ filtroCategoria() }}<button type="button" aria-label="Quitar filtro de categoría" (click)="filtroCategoria.set(null)"><i class="pi pi-times"></i></button></span>
                            }
                            @if (categoriaSinLimite(); as c) {
                                <a class="kash-chip no-underline" [routerLink]="'/presupuestos'" [queryParams]="{ categoria: c }"><i class="pi pi-plus"></i>Ponerle un límite mensual</a>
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
                                [loading]="gastosStore.loadingMovimientosPeriodo()"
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
                                <ng-template #body let-gasto>
                                    <tr class="cursor-pointer" (click)="editGasto(gasto)">
                                        <ng-container *ngTemplateOutlet="celdasGasto; context: { $implicit: gasto }" />
                                    </tr>
                                </ng-template>
                                <ng-template #emptymessage>
                                    <tr><td colspan="6"><ng-container *ngTemplateOutlet="vacioGasto; context: { $implicit: 'No hay gastos en este periodo' }" /></td></tr>
                                </ng-template>
                            </p-table>
                        </div>
                        } @else {
                        <p-dataView styleClass="kash-mobile-dataview" [value]="movimientosFiltrados()" [rows]="10" [paginator]="true" [loading]="gastosStore.loadingMovimientosPeriodo()" [showCurrentPageReport]="true" currentPageReportTemplate="{first}-{last} de {totalRecords}">
                            <ng-template #list let-movimientos>
                                <div class="kash-list">
                                    @for (gasto of movimientos; track gasto.id; let i = $index) {
                                        @if (empiezaDia(movimientos, i)) {
                                            <div class="kash-list-dia"><span>{{ gasto.fecha | diaMovimiento }}</span><span>{{ totalDia(gasto.fecha) | hideAmount:'currency' }}</span></div>
                                        }
                                        <ng-container *ngTemplateOutlet="tarjetaGasto; context: { $implicit: gasto }" />
                                    }
                                </div>
                            </ng-template>
                            <ng-template #empty>
                                <ng-container *ngTemplateOutlet="vacioGasto; context: { $implicit: 'No hay gastos en este periodo' }" />
                            </ng-template>
                        </p-dataView>
                        }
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
                        [tableStyle]="{ 'min-width': '56rem' }"
                        styleClass="kash-table p-datatable-loading-icon-none"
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
                            <div class="flex flex-col md:flex-row items-center justify-between gap-3 py-2">
                                <h5 class="m-0 font-semibold text-lg">Historial de gastos</h5>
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
                        <ng-template #body let-gasto>
                            <tr class="cursor-pointer" (click)="editGasto(gasto)">
                                <ng-container *ngTemplateOutlet="celdasGasto; context: { $implicit: gasto }" />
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
                            <tr><td colspan="6"><ng-container *ngTemplateOutlet="vacioGasto; context: { $implicit: 'No hay gastos' }" /></td></tr>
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
                            <p-iconfield>
                                <p-inputicon styleClass="pi pi-search" />
                                <input pInputText type="text" (input)="onSearchInput($event)" placeholder="Buscar gastos..." class="w-full" />
                            </p-iconfield>
                        </ng-template>
                        <ng-template #list let-gastos>
                            <div class="kash-list">
                                @for (gasto of gastos; track gasto.id; let i = $index) {
                                    @if (sortColumn() === 'fecha' && empiezaDia(gastos, i)) {
                                        <div class="kash-list-dia"><span>{{ gasto.fecha | diaMovimiento }}</span></div>
                                    }
                                    <ng-container *ngTemplateOutlet="tarjetaGasto; context: { $implicit: gasto }" />
                                }
                            </div>
                        </ng-template>
                        <ng-template #empty>
                            <ng-container *ngTemplateOutlet="vacioGasto; context: { $implicit: 'No hay gastos' }" />
                        </ng-template>
                    </p-dataView>
                    }
                    }

                    <!-- Plantillas compartidas por las vistas "periodo" e "historial" -->

                    <ng-template #celdasGasto let-gasto>
                        <td class="whitespace-nowrap">
                            <div class="font-medium text-900">{{ gasto.fecha | date: 'd MMM' }}</div>
                            <div class="text-xs text-500">{{ gasto.fecha | date: 'yyyy' }}</div>
                        </td>
                        <td>
                            <div class="flex flex-col gap-1 min-w-0">
                                <div class="flex flex-wrap items-center gap-2">
                                    <span class="font-semibold text-900">{{ gasto.conceptoNombre }}</span>
                                    @if (bandeja.confirmados().has(gasto.id)) { <i class="pi pi-verified text-green-600 text-sm" pTooltip="Confirmado por el banco" aria-label="Confirmado por el banco"></i> }
                                    <ng-container *ngTemplateOutlet="extrasGasto; context: { $implicit: gasto }" />
                                </div>
                                @if (gasto.proveedorNombre || gasto.descripcion) {
                                    <span class="text-sm text-500">{{ gasto.proveedorNombre }}@if (gasto.proveedorNombre && gasto.descripcion) { · }{{ gasto.descripcion }}</span>
                                }
                            </div>
                        </td>
                        <td class="text-700">{{ gasto.cuentaNombre || '—' }}</td>
                        <td>
                            <div class="flex flex-wrap gap-1">
                                @if (gasto.categoriaNombre) { <span class="kash-chip"><i class="pi pi-tag"></i>{{ gasto.categoriaNombre }}</span> }
                                @if (gasto.formaPagoNombre) { <span class="kash-chip"><i class="pi pi-credit-card"></i>{{ gasto.formaPagoNombre }}</span> }
                                @if (gasto.personaNombre) { <span class="kash-chip"><i class="pi pi-user"></i>{{ gasto.personaNombre }}</span> }
                            </div>
                        </td>
                        <td class="text-right whitespace-nowrap">
                            <span class="font-semibold text-red-500">- {{ gasto.importe | hideAmount:'currency' }}</span>
                        </td>
                        <td class="text-right">
                            <div class="kash-row-actions">
                                <p-button icon="pi pi-pencil" severity="secondary" [text]="true" [rounded]="true" ariaLabel="Editar" pTooltip="Editar" tooltipPosition="top" (click)="$event.stopPropagation(); editGasto(gasto)" />
                                <p-button icon="pi pi-copy" severity="secondary" [text]="true" [rounded]="true" ariaLabel="Duplicar con fecha de hoy" pTooltip="Duplicar con fecha de hoy" tooltipPosition="top" (click)="$event.stopPropagation(); duplicarGasto(gasto)" />
                                <p-button icon="pi pi-calendar-plus" severity="secondary" [text]="true" [rounded]="true" ariaLabel="Hacer recurrente" pTooltip="Hacer recurrente: programarlo cada mes" tooltipPosition="top" (click)="$event.stopPropagation(); hacerRecurrente(gasto)" />
                                <p-button icon="pi pi-arrow-right-arrow-left" severity="secondary" [text]="true" [rounded]="true" ariaLabel="Es un traspaso" pTooltip="Es un traspaso entre tus cuentas (no cuenta como gasto)" tooltipPosition="top" (click)="$event.stopPropagation(); abrirTraspaso(gasto)" />
                                <p-button icon="pi pi-trash" severity="danger" [text]="true" [rounded]="true" ariaLabel="Eliminar" pTooltip="Eliminar" tooltipPosition="top" (click)="$event.stopPropagation(); deleteGasto(gasto)" />
                            </div>
                        </td>
                    </ng-template>

                    <ng-template #extrasGasto let-gasto>
                        @if (extras().get(gasto.id); as x) {
                            @for (e of etiquetasDe(gasto.id); track e) { <span class="kash-chip">#{{ e }}</span> }
                            @if (x.adjuntoUrl) {
                                <a [href]="x.adjuntoUrl" target="_blank" rel="noopener" class="text-primary" title="Ver ticket" aria-label="Ver ticket" (click)="$event.stopPropagation()"><i class="pi pi-paperclip text-xs"></i></a>
                            }
                            @if (x.importePersona && !x.liquidado) {
                                <span class="kash-chip kash-chip-warn"><i class="pi pi-users"></i>Te deben {{ x.importePersona | hideAmount:'currency' }}</span>
                            }
                        }
                    </ng-template>

                    <ng-template #tarjetaGasto let-gasto>
                        <div class="kash-list-item" role="button" tabindex="0" (click)="editGasto(gasto)" (keydown.enter)="editGasto(gasto)" (kashSwipeEliminar)="deleteGasto(gasto)">
                            <div class="kash-list-icon kash-list-icon-gasto"><i class="pi pi-arrow-up-right"></i></div>
                            <div class="flex-1 min-w-0">
                                <div class="font-semibold text-900 truncate">{{ gasto.conceptoNombre }} @if (bandeja.confirmados().has(gasto.id)) { <i class="pi pi-verified text-green-600 text-sm" pTooltip="Confirmado por el banco" aria-label="Confirmado por el banco"></i> }</div>
                                <div class="text-xs text-500 truncate">{{ gasto.fecha | date: 'd MMM yyyy' }}@if (gasto.proveedorNombre) { · {{ gasto.proveedorNombre }} }@if (gasto.cuentaNombre) { · {{ gasto.cuentaNombre }} }</div>
                                @if (extras().get(gasto.id)) {
                                    <div class="flex flex-wrap items-center gap-1 mt-1">
                                        <ng-container *ngTemplateOutlet="extrasGasto; context: { $implicit: gasto }" />
                                    </div>
                                }
                            </div>
                            <div class="flex items-center gap-1">
                                <span class="font-semibold text-red-500 whitespace-nowrap">- {{ gasto.importe | hideAmount:'currency' }}</span>
                                <p-button icon="pi pi-ellipsis-v" severity="secondary" [text]="true" [rounded]="true" size="small" ariaLabel="Más acciones" (click)="abrirAcciones($event, gasto)" />
                            </div>
                        </div>
                    </ng-template>

                    <ng-template #vacioGasto let-titulo>
                        <app-empty-state icon="pi pi-receipt" [titulo]="titulo" descripcion="Registra un gasto nuevo o prueba con otro periodo o filtros.">
                            <p-button label="Nuevo gasto" icon="pi pi-plus" (onClick)="openNew()" />
                            @if (vista() === 'periodo' && hayFiltros()) {
                                <p-button label="Limpiar filtros" icon="pi pi-filter-slash" [text]="true" (onClick)="limpiarFiltros()" />
                            }
                        </app-empty-state>
                    </ng-template>

                    <p-menu #menuAcciones [model]="accionesMenu" [popup]="true" appendTo="body" />

                    @if (layout.isMobileView()) {
                        <p-button class="kash-fab" icon="pi pi-plus" [rounded]="true" ariaLabel="Nuevo gasto" (onClick)="openNew()" />
                    }

                    <!-- Nuevo componente de formulario modal con autocomplete -->
                    <app-gasto-form-modal [visible]="gastoDialog()" [gasto]="currentGasto()" [guardando]="guardandoGasto()" (visibleChange)="gastoDialog.set($event)" (save)="onSaveGasto($event)" (saveAndNew)="onSaveGasto($event, true)" (dividir)="abrirDividir()" (cancel)="hideDialog()" />

                    <app-dividir-gasto [visible]="dividirVisible()" (visibleChange)="dividirVisible.set($event)" [gasto]="gastoADividir()" (dividido)="onDividido()" />

                    <app-exportar-excel-dialog tipo="gasto" [visible]="exportarDialogVisible()" (visibleChange)="exportarDialogVisible.set($event)" [searchTermActual]="searchTerm()" [exportando]="exportandoExcel()" (exportar)="onExportarExcel($event)" />
                </div>
            </div>
            <app-convertir-traspaso [(visible)]="traspasoVisible" [movimiento]="traspasoMovimiento()" (hecho)="traspasoHecho()" />
        </ngxc-base-page-template>
    `
})
export class GastosListPage extends BasePageComponent implements OnDestroy {
    /** Móvil (app instalada): tirar hacia abajo desde arriba recarga la lista. */
    private readonly recargaTactil = alArrastrarParaRecargar(() => this.refreshTable(false));
    private readonly nuevoTactil = alPulsarNuevo(() => this.openNew());

    gastosStore = inject(GastosStore);
    private readonly avisoGasto = inject(AvisoGastoService);
    readonly bandeja = inject(BandejaBancoService);
    private readonly cargaBandeja = this.bandeja.cargar();
    protected readonly layout = inject(LayoutService);
    private readonly deshacer = inject(DeshacerService);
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
                    { icon: 'pi pi-trash', color: '#ef4444', term: 'Eliminar', def: 'Borra el gasto al momento; durante unos segundos puedes pulsar «Deshacer» para recuperarlo. El saldo de la cuenta se recalcula.' },
                ]
            },
            {
                title: 'Columnas de la tabla',
                rows: [
                    { icon: 'pi pi-calendar', color: '#6366f1', term: 'Fecha', def: 'Día en que se produjo el gasto.' },
                    { icon: 'pi pi-bookmark', color: '#f59e0b', term: 'Concepto', def: 'Descripción del gasto. Debajo aparecen el proveedor y la nota ampliada si la hubiera.' },
                    { icon: 'pi pi-wallet', color: '#3b82f6', term: 'Cuenta', def: 'Cuenta de la que sale el dinero.' },
                    { icon: 'pi pi-tags', color: '#8b5cf6', term: 'Detalles', def: 'Categoría, forma de pago y persona del gasto, como etiquetas pequeñas.' },
                    { icon: 'pi pi-euro', color: '#ef4444', term: 'Importe', def: 'Cantidad gastada. Se muestra en rojo con signo negativo porque reduce tu saldo.' },
                    { icon: 'pi pi-pencil', color: '#64748b', term: 'Fila', def: 'Haz clic en una fila para editarla. Los botones de editar, duplicar y eliminar aparecen al pasar el ratón; en móvil, en el botón ⋮.' },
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
    /** Categorías con límite mensual (null hasta saberlo): para ofrecer ponérselo a la filtrada si no tiene. */
    private readonly categoriasConLimite = signal<Set<string> | null>(null);
    categoriaSinLimite = computed(() => {
        const categoria = this.filtroCategoria();
        const conLimite = this.categoriasConLimite();
        return categoria && conLimite && !conLimite.has(categoria) ? categoria : null;
    });

    numFiltros = computed(() => [this.filtroCategoria(), this.filtroCuenta(), this.importeMin(), this.importeMax()].filter((v) => v != null && v !== '').length);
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

    mediaPeriodo = computed(() => {
        const n = this.movimientosFiltrados().length;
        return n ? this.sumaPeriodoFiltrada() / n : 0;
    });

    /** Menú de acciones de las tarjetas móviles (un único menú compartido). */
    @ViewChild('menuAcciones') private menuAcciones?: Menu;
    private gastoMenu?: Gasto;
    traspasoVisible = signal(false);
    traspasoMovimiento = signal<MovimientoATraspaso | null>(null);

    /** La nómina que pasas a otra cuenta, etc.: deja de contar como gasto y pasa a ser un traspaso. */
    abrirTraspaso(m: Gasto): void {
        this.traspasoMovimiento.set({
            origen: 'movimiento',
            id: m.id,
            tipo: 'gasto',
            descripcion: m.conceptoNombre || m.descripcion || '',
            importe: m.importe,
            cuentaNombre: m.cuentaNombre ?? ''
        });
        this.traspasoVisible.set(true);
    }

    traspasoHecho(): void {
        this.reloadGastos();
        void this.bandeja.cargar(true);
    }

    readonly accionesMenu: MenuItem[] = [
        { label: 'Editar', icon: 'pi pi-pencil', command: () => this.gastoMenu && this.editGasto(this.gastoMenu) },
        { label: 'Duplicar con fecha de hoy', icon: 'pi pi-copy', command: () => this.gastoMenu && this.duplicarGasto(this.gastoMenu) },
        { label: 'Hacer recurrente', icon: 'pi pi-calendar-plus', command: () => this.gastoMenu && this.hacerRecurrente(this.gastoMenu) },
        { label: 'Es un traspaso', icon: 'pi pi-arrow-right-arrow-left', command: () => this.gastoMenu && this.abrirTraspaso(this.gastoMenu) },
        { separator: true },
        { label: 'Eliminar', icon: 'pi pi-trash', styleClass: 'kash-menu-danger', command: () => this.gastoMenu && this.deleteGasto(this.gastoMenu) }
    ];

    /** Lleva a Gastos programados con el alta ya rellena con este gasto, cada mes desde su próxima fecha. */
    hacerRecurrente(g: Gasto) {
        const proxima = new Date(g.fecha);
        const hoy = new Date();
        while (proxima <= hoy) proxima.setMonth(proxima.getMonth() + 1);
        const programar: Partial<GastoProgramado> = {
            conceptoId: g.conceptoId,
            conceptoNombre: g.conceptoNombre,
            categoriaId: g.categoriaId,
            categoriaNombre: g.categoriaNombre,
            cuentaId: g.cuentaId,
            cuentaNombre: g.cuentaNombre,
            formaPagoId: g.formaPagoId,
            formaPagoNombre: g.formaPagoNombre,
            proveedorId: g.proveedorId ?? undefined,
            proveedorNombre: g.proveedorNombre ?? undefined,
            personaId: g.personaId ?? undefined,
            personaNombre: g.personaNombre ?? undefined,
            descripcion: g.descripcion,
            importe: g.importe,
            frecuencia: 'MENSUAL',
            // Hora local explícita: una fecha sola se interpretaría en UTC y podría cambiar de día.
            fechaEjecucion: `${fechaIsoLocal(proxima)}T09:00:00`
        };
        this.router.navigate(['/gastos-programados'], { state: { programar } });
    }

    abrirAcciones(event: Event, gasto: Gasto) {
        event.stopPropagation();
        this.gastoMenu = gasto;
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
            // Enlace con contexto (?categoria, ?cuenta, ?desde/?hasta) desde presupuestos, análisis, cuentas…
            const filtros = leerFiltrosMovimientos(params);
            if (filtros) this.aplicarFiltrosEnlace(filtros);
            // ?nuevo=1 (atajo N desde otra pantalla): abre el alta y limpia el parámetro.
            if (params.get('nuevo')) {
                this.openNew();
                this.router.navigate([], { queryParams: { nuevo: null }, queryParamsHandling: 'merge', replaceUrl: true });
            }
        });

        this.cargarExtras();

        this.planificacion
            .resumenPresupuestos()
            .then((estados) => this.categoriasConLimite.set(new Set(estados.filter((e) => e.limite != null).map((e) => e.categoriaNombre))))
            .catch(() => undefined); // sin presupuestos, simplemente no se ofrece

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
    /** @param avisar false al arrastrar para recargar: ese gesto ya tiene su propio indicador. */
    refreshTable(avisar = true) {
        if (this.vista() === 'periodo') {
            this.cargarMovimientosPeriodo();
        } else {
            this.reloadGastos();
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
        if (event.key.toLowerCase() === 'n' && !event.ctrlKey && !event.metaKey && !event.altKey && !escribiendo && !this.gastoDialog() && !hayDialogoAbierto()) {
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
                this.hideDialog();
            } else {
                const nuevoId = await this.crearGasto(gasto);
                await this.guardarExtras(nuevoId, extras, false);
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
            // Confirmación + cómo queda el presupuesto de su categoría.
            void this.avisoGasto.gastoGuardado(gasto.id ? 'Gasto actualizado' : 'Gasto creado', gasto.categoriaId);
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

    /** Borra sin pedir confirmación y ofrece "Deshacer" unos segundos (el backend lo guarda 30 días en la papelera). */
    deleteGasto(gasto: Gasto) {
        this.gastosStore.deleteGasto(gasto.id).then(
            () =>
                this.deshacer.ofrecer(`Gasto "${gasto.conceptoNombre}" eliminado`, async () => {
                    await firstValueFrom(this.gastoService.restaurar(gasto.id));
                    this.recargarTrasRestaurar();
                }),
            () => undefined // el interceptor HTTP ya muestra el error
        );
    }

    private recargarTrasRestaurar() {
        if (this.vista() === 'periodo') this.cargarMovimientosPeriodo();
        else this.reloadGastos();
        this.planificacion.invalidar();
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
