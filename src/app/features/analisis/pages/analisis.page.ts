import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Observable, firstValueFrom } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { ChartModule } from 'primeng/chart';
import { DatePickerModule } from 'primeng/datepicker';
import { MessageModule } from 'primeng/message';
import { MultiSelectModule } from 'primeng/multiselect';
import { SelectModule } from 'primeng/select';
import { TooltipModule } from 'primeng/tooltip';
import { BasePageTemplateComponent } from '@sergioizq/ngx-crud-ui';
import { PaginatedList } from '@/core/models/common.model';
import { GastoService } from '@/core/services/api/gasto.service';
import { IngresoService } from '@/core/services/api/ingreso.service';
import { LayoutService } from '@/layout/service/layout.service';
import { HideAmountPipe } from '@/shared/pipes/hide-amount.pipe';
import { fechaIsoLocal } from '@/shared/utils/prevision.util';
import {
    CategoriaAnalisis,
    ModoComparacion,
    MovimientoAnalisis,
    PeriodoAnalisis,
    RangoAnalisis,
    SIN_CATEGORIA,
    agregarPorMes,
    categoriasPorMes,
    claveMes,
    diasDelRango,
    mesesEntre,
    porCategoria,
    rangoComparacion,
    rangoDePeriodo,
    rangoPersonalizado,
    sinInversiones,
    sumar,
    variacion
} from '../analisis.util';
import {
    Agrupado,
    DIAS_SEMANA,
    TendenciaCategoria,
    ColumnaExcel,
    aExcel,
    agrupar,
    claveComercio,
    claveOrigen,
    coeficienteVariacion,
    conceptosFijos,
    diasSinGasto,
    esFijo,
    fijoVariablePorMes,
    gastoPorDiaSemana,
    gastoPorTramoMes,
    mediana,
    puntosSparkline,
    tendenciasCategorias
} from '../analisis-metricas.util';

interface Datos {
    gastos: MovimientoAnalisis[];
    ingresos: MovimientoAnalisis[];
    gastosAnt: MovimientoAnalisis[];
    ingresosAnt: MovimientoAnalisis[];
    /** false si algún mes superó el máximo que devuelve el backend por petición. */
    completo: boolean;
}

interface FilaDetalle extends MovimientoAnalisis {
    tipo: 'gasto' | 'ingreso';
}

interface Delta {
    sube: boolean;
    bueno: boolean;
    neutro: boolean;
    texto: string;
}

/** Máximo de registros por petición que acepta /periodo. */
const PAGE_SIZE = 1000;
/** Categorías con color propio en el gráfico apilado; el resto se agrupa en "Otras". */
const MAX_CATEGORIAS = 7;
const MAX_FILAS_DETALLE = 50;
const MAX_COMERCIOS = 10;

// Paleta categórica validada (orden fijo, nunca ciclado) para fondo claro y oscuro.
const SERIES_CLARO = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948'];
const SERIES_OSCURO = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#0ca30c', '#9085e9', '#e66767'];

@Component({
    selector: 'app-analisis-page',
    standalone: true,
    imports: [CommonModule, FormsModule, RouterModule, ButtonModule, ChartModule, DatePickerModule, MessageModule, MultiSelectModule, SelectModule, TooltipModule, BasePageTemplateComponent, HideAmountPipe],
    changeDetection: ChangeDetectionStrategy.OnPush,
    styles: [
        `
            .kash-an-chart {
                position: relative;
                height: 280px;
            }
            .kash-an-chart.bajo {
                height: 220px;
            }
            .kash-an-filtros {
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                gap: 0.5rem;
                padding: 0.75rem;
                margin-bottom: 1rem;
                border: 1px solid var(--surface-border);
                border-radius: var(--content-border-radius);
                background: var(--surface-card);
            }
            .kash-an-section {
                display: flex;
                align-items: baseline;
                gap: 0.5rem;
                margin: 1.75rem 0 0.75rem;
                font-size: 0.8rem;
                font-weight: 600;
                letter-spacing: 0.04em;
                text-transform: uppercase;
                color: var(--text-color-secondary);
            }
            .kash-an-stat {
                display: flex;
                flex-direction: column;
                gap: 0.2rem;
                padding: 0.85rem 1rem;
                border: 1px solid var(--surface-border);
                border-radius: var(--content-border-radius);
                background: var(--surface-card);
                min-width: 0;
            }
            .kash-an-stat-label {
                font-size: 0.75rem;
                color: var(--text-color-secondary);
                display: flex;
                align-items: center;
                gap: 0.3rem;
            }
            .kash-an-stat-label .pi {
                font-size: 0.65rem;
                opacity: 0.6;
            }
            .kash-an-stat-value {
                font-size: 1.25rem;
                font-weight: 700;
                font-variant-numeric: tabular-nums;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
            }
            .kash-an-stat-foot {
                font-size: 0.72rem;
                color: var(--text-color-secondary);
            }
            .kash-an-table {
                width: 100%;
                border-collapse: collapse;
                font-size: 0.875rem;
                font-variant-numeric: tabular-nums;
            }
            .kash-an-table th {
                text-align: left;
                font-weight: 500;
                font-size: 0.75rem;
                color: var(--text-color-secondary);
                padding: 0.4rem 0.5rem;
                border-bottom: 1px solid var(--surface-border);
                white-space: nowrap;
            }
            .kash-an-table td {
                padding: 0.5rem;
                border-bottom: 1px solid var(--surface-border);
            }
            .kash-an-table .num {
                text-align: right;
                white-space: nowrap;
            }
            .kash-an-table tr.seleccionable {
                cursor: pointer;
            }
            .kash-an-table tr.seleccionable:hover td {
                background: var(--surface-hover);
            }
            .kash-an-table tr.activa td {
                background: color-mix(in srgb, var(--primary-color) 10%, transparent);
            }
            .kash-an-swatch {
                display: inline-block;
                width: 0.65rem;
                height: 0.65rem;
                border-radius: 3px;
                margin-right: 0.5rem;
                vertical-align: middle;
                flex-shrink: 0;
            }
            .kash-an-filtro {
                display: inline-flex;
                align-items: center;
                gap: 0.35rem;
                padding: 0.2rem 0.35rem 0.2rem 0.65rem;
                border-radius: 999px;
                font-size: 0.8rem;
                background: color-mix(in srgb, var(--primary-color) 12%, transparent);
            }
            .kash-an-hbar {
                height: 0.5rem;
                border-radius: 4px;
                background: var(--surface-border);
                overflow: hidden;
            }
            .kash-an-hbar > div {
                height: 100%;
                border-radius: 4px;
            }
            .kash-an-spark {
                display: block;
                overflow: visible;
            }
            .kash-an-tendencia {
                display: inline-flex;
                align-items: center;
                gap: 0.25rem;
                font-size: 0.75rem;
                font-weight: 600;
                white-space: nowrap;
            }
        `
    ],
    template: `
        <ngxc-base-page-template [loading]="datos() === null && !error()" [skeletonType]="'card'">
            <!-- ── Cabecera ─────────────────────────────────────────── -->
            <div class="flex flex-wrap items-center justify-between gap-3 mb-3">
                <div class="flex flex-col">
                    <div class="flex items-center gap-1">
                        <h1 class="text-900 font-bold text-2xl m-0">Análisis</h1>
                        <p-button icon="pi pi-refresh" severity="secondary" [text]="true" [rounded]="true" ariaLabel="Actualizar" pTooltip="Actualizar" [loading]="cargando()" (onClick)="cargar()" />
                    </div>
                    <span class="text-500 text-sm">{{ rango().desde | date: 'd MMM y' }} – {{ rango().hasta | date: 'd MMM y' }} · comparado con {{ anterior().desde | date: 'd MMM y' }} – {{ anterior().hasta | date: 'd MMM y' }}</span>
                </div>
                <div class="flex flex-wrap gap-2">
                    <p-button label="Excel mensual" icon="pi pi-file-excel" severity="secondary" [outlined]="true" size="small" [disabled]="!datos()" (onClick)="exportarMensual()" />
                    <p-button label="Excel categorías" icon="pi pi-file-excel" severity="secondary" [outlined]="true" size="small" [disabled]="!datos()" (onClick)="exportarCategorias()" />
                </div>
            </div>

            <!-- ── Filtros ──────────────────────────────────────────── -->
            <div class="kash-an-filtros">
                <p-select [options]="periodos" [ngModel]="periodo()" (ngModelChange)="cambiarPeriodo($event)" optionLabel="label" optionValue="value" size="small" ariaLabel="Periodo" appendTo="body" />
                @if (periodo() === 'personalizado') {
                    <p-datepicker [ngModel]="rangoLibre()" (ngModelChange)="cambiarRangoLibre($event)" selectionMode="range" [readonlyInput]="true" dateFormat="dd/mm/yy" placeholder="Elige fechas" size="small" appendTo="body" [maxDate]="hoy" />
                }
                <p-select [options]="comparaciones" [ngModel]="comparacion()" (ngModelChange)="comparacion.set($event)" optionLabel="label" optionValue="value" size="small" ariaLabel="Comparar con" appendTo="body" />
                <p-multiselect [options]="cuentasDisponibles()" [ngModel]="cuentasSel()" (ngModelChange)="cuentasSel.set($event ?? [])" optionLabel="nombre" optionValue="id" placeholder="Todas las cuentas" [showClear]="true" size="small" appendTo="body" selectedItemsLabel="{0} cuentas" [maxSelectedLabels]="1" />
                <p-multiselect [options]="categoriasDisponibles()" [ngModel]="excluidas()" (ngModelChange)="excluidas.set($event ?? [])" placeholder="Excluir categorías" [showClear]="true" size="small" appendTo="body" selectedItemsLabel="{0} excluidas" [maxSelectedLabels]="1" />
                @if (hayFiltros()) {
                    <p-button label="Quitar filtros" icon="pi pi-filter-slash" [text]="true" size="small" (onClick)="quitarFiltros()" />
                }
            </div>

            @if (error()) {
                <p-message severity="error" styleClass="mb-4">No se han podido cargar los datos. <a class="text-primary cursor-pointer underline" (click)="cargar()">Reintentar</a></p-message>
            }
            @if (datos(); as d) {
                @if (!d.completo) {
                    <p-message severity="warn" styleClass="mb-4">Algún mes tiene más de {{ pageSize }} movimientos y solo se han sumado los primeros. Las cifras pueden quedarse cortas.</p-message>
                }

                <!-- ── Resultado del periodo ───────────────────────── -->
                <div class="grid grid-cols-2 xl:grid-cols-4 gap-3">
                    @for (k of kpis(); track k.label) {
                        <div class="kash-dash-kpi">
                            <span class="kash-dash-kpi-label" [pTooltip]="k.ayuda" tooltipPosition="top">{{ k.label }} <i class="pi pi-info-circle"></i></span>
                            <span class="kash-dash-kpi-value">
                                @if (k.porcentaje) {
                                    {{ k.valor === null ? '—' : (k.valor * 100 | number: '1.0-0') + ' %' }}
                                } @else {
                                    {{ k.valor | hideAmount: 'currency':undefined:'1.0-0' }}
                                }
                            </span>
                            <span class="kash-dash-kpi-foot">
                                @if (k.delta; as dl) {
                                    <span class="font-semibold" [class.text-green-600]="dl.bueno" [class.text-red-500]="!dl.bueno && !dl.neutro">
                                        @if (!dl.neutro) { <i class="pi text-xs" [class.pi-arrow-up]="dl.sube" [class.pi-arrow-down]="!dl.sube"></i> }{{ dl.texto }}
                                    </span>
                                    vs {{ textoComparacion() }}
                                } @else {
                                    Sin datos para comparar
                                }
                            </span>
                        </div>
                    }
                </div>

                <!-- ── Métricas ──────────────────────────────────────── -->
                <div class="kash-an-section"><i class="pi pi-gauge"></i> Métricas del periodo</div>
                <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
                    @for (s of estadisticas(); track s.label) {
                        <div class="kash-an-stat">
                            <span class="kash-an-stat-label" [pTooltip]="s.ayuda" tooltipPosition="top">{{ s.label }} <i class="pi pi-info-circle"></i></span>
                            <span class="kash-an-stat-value" [class.text-red-500]="s.malo">{{ s.valor }}</span>
                            <span class="kash-an-stat-foot">{{ s.pie }}</span>
                        </div>
                    }
                </div>

                <!-- ── Evolución ────────────────────────────────────── -->
                <div class="kash-an-section"><i class="pi pi-chart-bar"></i> Evolución</div>
                <div class="grid grid-cols-1 xl:grid-cols-3 gap-3">
                    <div class="card kash-dash-panel xl:col-span-2">
                        <div class="kash-dash-panel-head">
                            <span><i class="pi pi-chart-bar"></i> Ingresos y gastos por mes</span>
                            <p-button [label]="verTablaFlujo() ? 'Ver gráfico' : 'Ver tabla'" [icon]="verTablaFlujo() ? 'pi pi-chart-bar' : 'pi pi-table'" [text]="true" size="small" (onClick)="verTablaFlujo.set(!verTablaFlujo())" />
                        </div>
                        @if (verTablaFlujo()) {
                            <div class="overflow-x-auto">
                                <table class="kash-an-table">
                                    <thead>
                                        <tr><th>Mes</th><th class="num">Ingresos</th><th class="num">Gastos</th><th class="num">Fijo</th><th class="num">Ahorro</th><th class="num">Tasa</th></tr>
                                    </thead>
                                    <tbody>
                                        @for (m of meses(); track m.clave; let i = $index) {
                                            <tr class="seleccionable" [class.activa]="mesSel() === m.clave" (click)="toggleMes(m.clave)">
                                                <td>{{ m.etiqueta }}</td>
                                                <td class="num">{{ m.ingresos | hideAmount: 'currency':undefined:'1.0-0' }}</td>
                                                <td class="num">{{ m.gastos | hideAmount: 'currency':undefined:'1.0-0' }}</td>
                                                <td class="num text-500">{{ fijoVariable().fijo[i] | hideAmount: 'currency':undefined:'1.0-0' }}</td>
                                                <td class="num font-semibold" [class.text-red-500]="m.ahorro < 0">{{ m.ahorro | hideAmount: 'currency':undefined:'1.0-0' }}</td>
                                                <td class="num">{{ m.ingresos > 0 ? (m.ahorro / m.ingresos * 100 | number: '1.0-0') + ' %' : '—' }}</td>
                                            </tr>
                                        }
                                    </tbody>
                                </table>
                            </div>
                        } @else {
                            <div class="kash-an-chart">
                                <p-chart type="bar" [data]="graficoFlujo()" [options]="opcionesFlujo()" height="280px" (onDataSelect)="seleccionarMesPorIndice($event.element.index)" />
                            </div>
                            <p class="text-500 text-xs mt-2 mb-0">Pulsa un mes para ver sus movimientos.</p>
                        }
                    </div>

                    <div class="card kash-dash-panel">
                        <div class="kash-dash-panel-head">
                            <span><i class="pi pi-chart-line"></i> Ahorro acumulado</span>
                            <span class="text-sm font-semibold whitespace-nowrap" [class.text-red-500]="ultimoAcumulado() < 0">{{ ultimoAcumulado() | hideAmount: 'currency':undefined:'1.0-0' }}</span>
                        </div>
                        <div class="kash-an-chart">
                            <p-chart type="line" [data]="graficoAcumulado()" [options]="opcionesAcumulado()" height="280px" />
                        </div>
                    </div>
                </div>

                <!-- ── Estructura del gasto ─────────────────────────── -->
                <div class="kash-an-section"><i class="pi pi-sitemap"></i> Estructura del gasto</div>
                <div class="grid grid-cols-1 xl:grid-cols-3 gap-3">
                    <div class="card kash-dash-panel xl:col-span-2">
                        <div class="kash-dash-panel-head">
                            <span><i class="pi pi-lock"></i> Gasto fijo vs variable</span>
                            <span class="text-sm text-500">{{ porcentajeFijo() * 100 | number: '1.0-0' }} % fijo</span>
                        </div>
                        <div class="kash-an-chart bajo">
                            <p-chart type="bar" [data]="graficoFijo()" [options]="opcionesApilado()" height="220px" (onDataSelect)="seleccionarMesPorIndice($event.element.index)" />
                        </div>
                        <p class="text-500 text-xs mt-2 mb-0">Fijo: conceptos que se repiten casi todos los meses con importe estable (alquiler, recibos, suscripciones). Lo variable es donde tienes margen para recortar.</p>
                    </div>
                    <div class="card kash-dash-panel">
                        <div class="kash-dash-panel-head">
                            <span><i class="pi pi-replay"></i> Tus gastos fijos</span>
                            <span class="text-sm text-500 whitespace-nowrap">{{ fijoMensual() | hideAmount: 'currency':undefined:'1.0-0' }}/mes</span>
                        </div>
                        <div style="max-height: 240px; overflow-y: auto">
                            @for (f of listaFijos(); track f.nombre) {
                                <div class="flex justify-between gap-3 text-sm py-2 border-b border-surface-200 dark:border-surface-700">
                                    <span class="truncate">{{ f.nombre }}</span>
                                    <span class="whitespace-nowrap font-semibold">{{ f.ticketMedio | hideAmount: 'currency' }}</span>
                                </div>
                            } @empty {
                                <span class="text-500 text-sm">No se detectan gastos fijos en este periodo (hacen falta al menos 3 meses).</span>
                            }
                        </div>
                    </div>
                </div>

                <!-- ── Patrones ─────────────────────────────────────── -->
                <div class="kash-an-section"><i class="pi pi-clock"></i> Cuándo gastas</div>
                <div class="grid grid-cols-1 xl:grid-cols-3 gap-3">
                    <div class="card kash-dash-panel xl:col-span-2">
                        <div class="kash-dash-panel-head">
                            <span><i class="pi pi-calendar"></i> Gasto variable medio por día de la semana</span>
                            @if (diaMasCaro(); as dm) { <span class="text-sm text-500">Más alto: {{ dm }}</span> }
                        </div>
                        <div class="kash-an-chart bajo">
                            <p-chart type="bar" [data]="graficoSemana()" [options]="opcionesSemana()" height="220px" />
                        </div>
                    </div>
                    <div class="card kash-dash-panel">
                        <div class="kash-dash-panel-head">
                            <span><i class="pi pi-calendar-clock"></i> Por tramo del mes</span>
                        </div>
                        @for (t of tramos(); track t.label) {
                            <div class="mb-3">
                                <div class="flex justify-between text-sm mb-1">
                                    <span>{{ t.label }}</span>
                                    <span class="font-semibold">{{ t.porcentaje * 100 | number: '1.0-0' }} % · {{ t.total | hideAmount: 'currency':undefined:'1.0-0' }}</span>
                                </div>
                                <div class="kash-an-hbar"><div [style.width.%]="t.porcentaje * 100" [style.background]="tema().serie[1]"></div></div>
                            </div>
                        }
                        <p class="text-500 text-xs mt-2 mb-0">Solo gasto variable. Si el último tramo se lleva mucho más, el gasto se dispara a final de mes.</p>
                    </div>
                </div>

                <!-- ── Categorías ───────────────────────────────────── -->
                <div class="kash-an-section"><i class="pi pi-th-large"></i> Categorías</div>
                <div class="grid grid-cols-1 xl:grid-cols-5 gap-3">
                    <div class="card kash-dash-panel xl:col-span-3">
                        <div class="kash-dash-panel-head">
                            <span><i class="pi pi-th-large"></i> Gasto por categoría y mes</span>
                        </div>
                        @if (categorias().length) {
                            <div class="kash-an-chart">
                                <p-chart type="bar" [data]="graficoCategorias()" [options]="opcionesApilado()" height="280px" (onDataSelect)="seleccionarDesdeApilado($event.element.datasetIndex, $event.element.index)" />
                            </div>
                        } @else {
                            <span class="text-500 text-sm">No hay gastos en este periodo.</span>
                        }
                    </div>

                    <div class="card kash-dash-panel xl:col-span-2">
                        <div class="kash-dash-panel-head">
                            <span><i class="pi pi-list"></i> Ranking de categorías</span>
                        </div>
                        <div class="overflow-x-auto" style="max-height: 300px; overflow-y: auto">
                            <table class="kash-an-table">
                                <thead>
                                    <tr><th>Categoría</th><th class="num">Total</th><th class="num">%</th><th class="num" pTooltip="Variación frente al periodo de comparación" tooltipPosition="top">Var.</th></tr>
                                </thead>
                                <tbody>
                                    @for (c of categorias(); track c.nombre) {
                                        <tr class="seleccionable" [class.activa]="categoriaSel() === c.nombre" (click)="toggleCategoria(c.nombre)">
                                            <td>
                                                <span class="flex items-center min-w-0">
                                                    <span class="kash-an-swatch" [style.background]="colorCategoria(c.nombre)"></span>
                                                    <span class="truncate">{{ c.nombre }}</span>
                                                </span>
                                            </td>
                                            <td class="num font-semibold">{{ c.total | hideAmount: 'currency':undefined:'1.0-0' }}</td>
                                            <td class="num text-500">{{ totalGastos() ? (c.total / totalGastos() * 100 | number: '1.0-0') : 0 }}</td>
                                            <td class="num">
                                                @if (variacion(c.total, c.anterior); as v) {
                                                    <span [class.text-red-500]="v > 0.05" [class.text-green-600]="v < -0.05">{{ v > 0 ? '+' : '' }}{{ v * 100 | number: '1.0-0' }} %</span>
                                                } @else {
                                                    <span class="text-500">nuevo</span>
                                                }
                                            </td>
                                        </tr>
                                    }
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>

                <div class="card kash-dash-panel mt-3">
                    <div class="kash-dash-panel-head">
                        <span><i class="pi pi-chart-line"></i> Tendencia de cada categoría</span>
                        <span class="text-sm text-500">ordenadas por cuánto cambian</span>
                    </div>
                    @if (tendencias().length && meses().length >= 3) {
                        <div class="overflow-x-auto">
                            <table class="kash-an-table">
                                <thead>
                                    <tr><th>Categoría</th><th>Evolución</th><th class="num">Media/mes</th><th class="num">Último mes</th><th>Tendencia</th></tr>
                                </thead>
                                <tbody>
                                    @for (t of tendencias(); track t.nombre) {
                                        <tr class="seleccionable" [class.activa]="categoriaSel() === t.nombre" (click)="toggleCategoria(t.nombre)">
                                            <td class="truncate" style="max-width: 12rem">{{ t.nombre }}</td>
                                            <td>
                                                <svg class="kash-an-spark" width="120" height="28" viewBox="0 0 120 28" role="img" [attr.aria-label]="'Evolución de ' + t.nombre">
                                                    <polyline [attr.points]="sparkline(t)" fill="none" [attr.stroke]="colorCategoria(t.nombre)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
                                                </svg>
                                            </td>
                                            <td class="num">{{ t.total / t.serie.length | hideAmount: 'currency':undefined:'1.0-0' }}</td>
                                            <td class="num font-semibold">{{ t.serie[t.serie.length - 1] | hideAmount: 'currency':undefined:'1.0-0' }}</td>
                                            <td>
                                                @if (t.pendiente === null || (t.pendiente > -0.03 && t.pendiente < 0.03)) {
                                                    <span class="kash-an-tendencia text-500"><i class="pi pi-minus text-xs"></i> Estable</span>
                                                } @else if (t.pendiente > 0) {
                                                    <span class="kash-an-tendencia text-red-500"><i class="pi pi-arrow-up-right text-xs"></i> Sube {{ t.pendiente * 100 | number: '1.0-0' }} %/mes</span>
                                                } @else {
                                                    <span class="kash-an-tendencia text-green-600"><i class="pi pi-arrow-down-right text-xs"></i> Baja {{ -t.pendiente * 100 | number: '1.0-0' }} %/mes</span>
                                                }
                                            </td>
                                        </tr>
                                    }
                                </tbody>
                            </table>
                        </div>
                    } @else {
                        <span class="text-500 text-sm">Elige un periodo de al menos 3 meses para ver tendencias.</span>
                    }
                </div>

                <!-- ── Comercios e ingresos ─────────────────────────── -->
                <div class="kash-an-section"><i class="pi pi-shop"></i> Dónde gastas y de dónde ingresas</div>
                <div class="grid grid-cols-1 xl:grid-cols-2 gap-3">
                    <div class="card kash-dash-panel">
                        <div class="kash-dash-panel-head">
                            <span><i class="pi pi-shopping-bag"></i> Comercios y conceptos con más gasto</span>
                        </div>
                        <div class="overflow-x-auto">
                            <table class="kash-an-table">
                                <thead>
                                    <tr><th>Comercio</th><th class="num">Total</th><th class="num">Veces</th><th class="num">Ticket medio</th><th class="num">Var.</th></tr>
                                </thead>
                                <tbody>
                                    @for (c of comercios(); track c.nombre) {
                                        <tr class="seleccionable" [class.activa]="comercioSel() === c.nombre" (click)="toggleComercio(c.nombre)">
                                            <td class="truncate" style="max-width: 12rem">{{ c.nombre }}</td>
                                            <td class="num font-semibold">{{ c.total | hideAmount: 'currency':undefined:'1.0-0' }}</td>
                                            <td class="num text-500">{{ c.n }}</td>
                                            <td class="num">{{ c.ticketMedio | hideAmount: 'currency' }}</td>
                                            <td class="num">
                                                @if (variacion(c.total, c.anterior); as v) {
                                                    <span [class.text-red-500]="v > 0.05" [class.text-green-600]="v < -0.05">{{ v > 0 ? '+' : '' }}{{ v * 100 | number: '1.0-0' }} %</span>
                                                } @else {
                                                    <span class="text-500">nuevo</span>
                                                }
                                            </td>
                                        </tr>
                                    } @empty {
                                        <tr><td colspan="5" class="text-500">Sin gastos.</td></tr>
                                    }
                                </tbody>
                            </table>
                        </div>
                    </div>

                    <div class="card kash-dash-panel">
                        <div class="kash-dash-panel-head">
                            <span><i class="pi pi-wallet"></i> Origen de los ingresos</span>
                        </div>
                        @if (origenes().length) {
                            @if (concentracion(); as co) {
                                <p class="text-sm mt-0 mb-3" [class.text-orange-600]="co.porcentaje >= 0.8">
                                    El {{ co.porcentaje * 100 | number: '1.0-0' }} % de tus ingresos viene de <strong>{{ co.nombre }}</strong>.
                                    @if (co.porcentaje >= 0.8) { Dependes mucho de una sola fuente. }
                                </p>
                            }
                            @for (o of origenes(); track o.nombre; let i = $index) {
                                <div class="mb-3">
                                    <div class="flex justify-between gap-3 text-sm mb-1">
                                        <span class="truncate">{{ o.nombre }} <span class="text-500 text-xs">· {{ o.n }} cobros</span></span>
                                        <span class="font-semibold whitespace-nowrap">{{ o.total | hideAmount: 'currency':undefined:'1.0-0' }}</span>
                                    </div>
                                    <div class="kash-an-hbar"><div [style.width.%]="(o.total / totalIngresos()) * 100" [style.background]="tema().serie[2]"></div></div>
                                </div>
                            }
                        } @else {
                            <span class="text-500 text-sm">Sin ingresos en este periodo.</span>
                        }
                    </div>
                </div>

                <!-- ── Detalle ──────────────────────────────────────── -->
                <div class="kash-an-section"><i class="pi pi-search"></i> Movimientos</div>
                <div class="card kash-dash-panel mb-4">
                    <div class="flex flex-wrap items-center gap-2 mb-3">
                        @if (mesSel(); as m) {
                            <span class="kash-an-filtro">{{ etiquetaMes(m) }} <p-button icon="pi pi-times" [text]="true" [rounded]="true" size="small" ariaLabel="Quitar filtro de mes" (onClick)="mesSel.set(null)" /></span>
                        }
                        @if (categoriaSel(); as c) {
                            <span class="kash-an-filtro">{{ c }} <p-button icon="pi pi-times" [text]="true" [rounded]="true" size="small" ariaLabel="Quitar filtro de categoría" (onClick)="categoriaSel.set(null)" /></span>
                        }
                        @if (comercioSel(); as c) {
                            <span class="kash-an-filtro"><i class="pi pi-shopping-bag text-xs"></i> {{ c }} <p-button icon="pi pi-times" [text]="true" [rounded]="true" size="small" ariaLabel="Quitar filtro de comercio" (onClick)="comercioSel.set(null)" /></span>
                        }
                    </div>
                    @if (!mesSel() && !categoriaSel() && !comercioSel()) {
                        <span class="text-500 text-sm">Pulsa un mes en los gráficos, o una categoría o comercio de las tablas, para ver sus movimientos.</span>
                    } @else {
                        <div class="text-sm text-500 mb-2">
                            {{ detalle().total }} movimientos
                            @if (detalle().gastos) { · gastos {{ detalle().gastos | hideAmount: 'currency' }} }
                            @if (detalle().ingresos) { · ingresos {{ detalle().ingresos | hideAmount: 'currency' }} }
                            @if (detalle().total > maxFilas) { · se muestran los {{ maxFilas }} de mayor importe }
                        </div>
                        <div class="overflow-x-auto">
                            <table class="kash-an-table">
                                <thead>
                                    <tr><th>Fecha</th><th>Concepto</th><th class="hidden sm:table-cell">Categoría</th><th class="hidden md:table-cell">Cuenta</th><th class="num">Importe</th></tr>
                                </thead>
                                <tbody>
                                    @for (f of detalle().filas; track f.tipo + f.id) {
                                        <tr class="seleccionable" [routerLink]="f.tipo === 'gasto' ? '/gastos' : '/ingresos'" [queryParams]="{ editar: f.id }">
                                            <td class="whitespace-nowrap">{{ f.fecha | date: 'd MMM yy' }}</td>
                                            <td class="truncate" style="max-width: 16rem">{{ f.conceptoNombre }}</td>
                                            <td class="hidden sm:table-cell text-500">{{ f.categoriaNombre || sinCategoria }}</td>
                                            <td class="hidden md:table-cell text-500">{{ f.cuentaNombre }}</td>
                                            <td class="num font-semibold" [class.text-green-600]="f.tipo === 'ingreso'">{{ f.tipo === 'ingreso' ? '+' : '−' }} {{ f.importe | hideAmount: 'currency' }}</td>
                                        </tr>
                                    } @empty {
                                        <tr><td colspan="5" class="text-500">No hay movimientos con estos filtros.</td></tr>
                                    }
                                </tbody>
                            </table>
                        </div>
                    }
                </div>
            }
        </ngxc-base-page-template>
    `
})
export class AnalisisPage {
    private readonly gastoService = inject(GastoService);
    private readonly ingresoService = inject(IngresoService);
    private readonly layout = inject(LayoutService);

    readonly pageSize = PAGE_SIZE;
    readonly maxFilas = MAX_FILAS_DETALLE;
    readonly sinCategoria = SIN_CATEGORIA;
    readonly hoy = new Date();
    readonly variacion = variacion;

    readonly periodos: { label: string; value: PeriodoAnalisis }[] = [
        { label: 'Últimos 3 meses', value: '3m' },
        { label: 'Últimos 6 meses', value: '6m' },
        { label: 'Últimos 12 meses', value: '12m' },
        { label: 'Últimos 24 meses', value: '24m' },
        { label: 'Este año', value: 'anio' },
        { label: 'Año anterior', value: 'anioAnterior' },
        { label: 'Personalizado…', value: 'personalizado' }
    ];
    readonly comparaciones: { label: string; value: ModoComparacion }[] = [
        { label: 'vs periodo anterior', value: 'anterior' },
        { label: 'vs mismo periodo del año pasado', value: 'anioAnterior' }
    ];

    readonly periodo = signal<PeriodoAnalisis>('6m');
    readonly rangoLibre = signal<(Date | null)[] | null>(null);
    readonly comparacion = signal<ModoComparacion>('anterior');
    readonly cuentasSel = signal<string[]>([]);
    readonly excluidas = signal<string[]>([]);

    readonly datos = signal<Datos | null>(null);
    readonly cargando = signal(false);
    readonly error = signal(false);
    readonly mesSel = signal<string | null>(null);
    readonly categoriaSel = signal<string | null>(null);
    readonly comercioSel = signal<string | null>(null);
    readonly verTablaFlujo = signal(false);

    readonly rango = computed<RangoAnalisis>(() => {
        if (this.periodo() === 'personalizado') {
            const [d, h] = this.rangoLibre() ?? [];
            if (d) return rangoPersonalizado(d, h ?? d);
        }
        return rangoDePeriodo(this.periodo() === 'personalizado' ? '6m' : this.periodo());
    });
    readonly anterior = computed(() => rangoComparacion(this.rango(), this.comparacion(), this.periodo() === 'personalizado'));
    private readonly mesesRango = computed(() => mesesEntre(this.rango().desde, this.rango().hasta));
    readonly textoComparacion = computed(() => (this.comparacion() === 'anioAnterior' ? 'hace un año' : 'periodo anterior'));

    /** Cada recarga invalida las respuestas de la anterior (cambiar de periodo rápido no mezcla datos). */
    private peticion = 0;

    constructor() {
        effect(() => {
            this.rango();
            this.anterior();
            untracked(() => this.cargar());
        });
    }

    cambiarPeriodo(p: PeriodoAnalisis): void {
        this.limpiarSeleccion();
        if (p === 'personalizado' && !this.rangoLibre()) this.rangoLibre.set([this.rango().desde, this.rango().hasta]);
        this.periodo.set(p);
    }

    cambiarRangoLibre(valor: (Date | null)[] | null): void {
        this.rangoLibre.set(valor);
        this.limpiarSeleccion();
    }

    quitarFiltros(): void {
        this.cuentasSel.set([]);
        this.excluidas.set([]);
    }

    readonly hayFiltros = computed(() => this.cuentasSel().length > 0 || this.excluidas().length > 0);

    private limpiarSeleccion(): void {
        this.mesSel.set(null);
        this.categoriaSel.set(null);
        this.comercioSel.set(null);
    }

    async cargar(): Promise<void> {
        const id = ++this.peticion;
        const rango = this.rango();
        const anterior = this.anterior();
        this.cargando.set(true);
        this.error.set(false);
        try {
            const gastosFn = (a: string, b: string) => this.gastoService.getGastosPorPeriodo(a, b);
            const ingresosFn = (a: string, b: string) => this.ingresoService.getIngresosPorPeriodo(a, b);
            const [g, i, ga, ia] = await Promise.all([this.descargar(gastosFn, rango), this.descargar(ingresosFn, rango), this.descargar(gastosFn, anterior), this.descargar(ingresosFn, anterior)]);
            if (id !== this.peticion) return;
            this.datos.set({
                gastos: sinInversiones(g.items),
                ingresos: sinInversiones(i.items),
                gastosAnt: sinInversiones(ga.items),
                ingresosAnt: sinInversiones(ia.items),
                completo: g.completo && i.completo && ga.completo && ia.completo
            });
        } catch {
            if (id === this.peticion) this.error.set(true);
        } finally {
            if (id === this.peticion) this.cargando.set(false);
        }
    }

    /**
     * Pide el rango entero de una vez; si el backend lo trunca (más de PAGE_SIZE registros),
     * lo vuelve a pedir mes a mes, que en la práctica siempre cabe en una petición.
     */
    private async descargar<T extends MovimientoAnalisis>(fn: (desde: string, hasta: string) => Observable<{ pagina: PaginatedList<T> }>, rango: RangoAnalisis): Promise<{ items: T[]; completo: boolean }> {
        const todo = await firstValueFrom(fn(fechaIsoLocal(rango.desde), fechaIsoLocal(rango.hasta)));
        const items = todo.pagina?.items ?? [];
        if ((todo.pagina?.totalCount ?? items.length) <= items.length) return { items, completo: true };

        const tramos = mesesEntre(rango.desde, rango.hasta).map((m) => {
            const desde = new Date(Math.max(new Date(m.anio, m.mes - 1, 1).getTime(), rango.desde.getTime()));
            const hasta = new Date(Math.min(new Date(m.anio, m.mes, 0).getTime(), rango.hasta.getTime()));
            return firstValueFrom(fn(fechaIsoLocal(desde), fechaIsoLocal(hasta)));
        });
        const partes = await Promise.all(tramos);
        return {
            items: partes.flatMap((p) => p.pagina?.items ?? []),
            completo: partes.every((p) => (p.pagina?.totalCount ?? 0) <= (p.pagina?.items?.length ?? 0))
        };
    }

    // ── Filtros (en cliente, sobre lo descargado) ────────────────────────────

    readonly cuentasDisponibles = computed(() => {
        const d = this.datos();
        const mapa = new Map<string, string>();
        for (const m of [...(d?.gastos ?? []), ...(d?.ingresos ?? [])]) if (m.cuentaId) mapa.set(m.cuentaId, m.cuentaNombre || m.cuentaId);
        return [...mapa].map(([id, nombre]) => ({ id, nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre));
    });
    readonly categoriasDisponibles = computed(() => [...new Set((this.datos()?.gastos ?? []).map((g) => g.categoriaNombre || SIN_CATEGORIA))].sort());

    private readonly f = computed(() => {
        const d = this.datos();
        const cuentas = new Set(this.cuentasSel());
        const fuera = new Set(this.excluidas());
        const pasa = (m: MovimientoAnalisis) => (!cuentas.size || (m.cuentaId && cuentas.has(m.cuentaId))) && !fuera.has(m.categoriaNombre || SIN_CATEGORIA);
        return {
            gastos: (d?.gastos ?? []).filter(pasa),
            ingresos: (d?.ingresos ?? []).filter((m) => !cuentas.size || (m.cuentaId && cuentas.has(m.cuentaId))),
            gastosAnt: (d?.gastosAnt ?? []).filter(pasa),
            ingresosAnt: (d?.ingresosAnt ?? []).filter((m) => !cuentas.size || (m.cuentaId && cuentas.has(m.cuentaId)))
        };
    });

    // ── Agregados ────────────────────────────────────────────────────────────

    readonly meses = computed(() => agregarPorMes(this.mesesRango(), this.f().gastos, this.f().ingresos));
    readonly totalGastos = computed(() => sumar(this.f().gastos));
    readonly totalIngresos = computed(() => sumar(this.f().ingresos));
    readonly ultimoAcumulado = computed(() => this.meses().at(-1)?.acumulado ?? 0);
    readonly categorias = computed<CategoriaAnalisis[]>(() => porCategoria(this.f().gastos, this.f().gastosAnt));

    private readonly fijos = computed(() => conceptosFijos(this.f().gastos, this.mesesRango().length));
    readonly fijoVariable = computed(() => fijoVariablePorMes(this.mesesRango(), this.f().gastos, this.fijos()));
    readonly porcentajeFijo = computed(() => {
        const total = this.totalGastos();
        return total ? this.fijoVariable().fijo.reduce((t, v) => t + v, 0) / total : 0;
    });
    readonly listaFijos = computed<Agrupado[]>(() => {
        const fijos = this.fijos();
        const n = this.mesesRango().length;
        // Ticket medio = lo que cuesta cada cobro; ordenados por coste mensual.
        return agrupar(
            this.f().gastos.filter((g) => esFijo(g, fijos)),
            [],
            (m) => m.conceptoNombre
        ).sort((a, b) => b.total / n - a.total / n);
    });
    readonly fijoMensual = computed(() => this.listaFijos().reduce((t, f) => t + f.ticketMedio, 0));
    private readonly gastosVariables = computed(() => this.f().gastos.filter((g) => !esFijo(g, this.fijos())));

    readonly comercios = computed(() => agrupar(this.f().gastos, this.f().gastosAnt, claveComercio).slice(0, MAX_COMERCIOS));
    readonly origenes = computed(() => agrupar(this.f().ingresos, this.f().ingresosAnt, claveOrigen).slice(0, 6));
    readonly concentracion = computed(() => {
        const top = this.origenes()[0];
        const total = this.totalIngresos();
        return top && total ? { nombre: top.nombre, porcentaje: top.total / total } : null;
    });

    readonly tendencias = computed<TendenciaCategoria[]>(() => tendenciasCategorias(this.mesesRango(), this.f().gastos));

    readonly semana = computed(() => gastoPorDiaSemana(this.gastosVariables(), this.rango().desde, this.rango().hasta));
    readonly diaMasCaro = computed(() => {
        const s = this.semana();
        const max = Math.max(...s);
        return max > 0 ? DIAS_SEMANA[s.indexOf(max)].toLowerCase() : null;
    });
    readonly tramos = computed(() => {
        const t = gastoPorTramoMes(this.gastosVariables());
        const total = t[0] + t[1] + t[2] || 1;
        return [
            { label: 'Días 1-10', total: t[0], porcentaje: t[0] / total },
            { label: 'Días 11-20', total: t[1], porcentaje: t[1] / total },
            { label: 'Día 21 a fin de mes', total: t[2], porcentaje: t[2] / total }
        ];
    });

    /** Color fijo por categoría: lo marca su posición en el ranking del periodo, no lo que esté filtrado. */
    private readonly colores = computed(() => new Map(this.categorias().slice(0, MAX_CATEGORIAS).map((c, idx) => [c.nombre, this.tema().serie[idx]])));
    private readonly grisOtras = computed(() => (this.layout.isDarkTheme() ? '#6b6a66' : '#b4b3ad'));

    colorCategoria(nombre: string): string {
        return this.colores().get(nombre) ?? this.grisOtras();
    }

    sparkline(t: TendenciaCategoria): string {
        return puntosSparkline(t.serie, 120, 26);
    }

    private delta(actual: number | null, anterior: number | null, subirEsBueno: boolean, enPuntos = false): Delta | null {
        if (actual === null || anterior === null) return null;
        if (enPuntos) {
            const p = Math.round((actual - anterior) * 100);
            return { sube: p >= 0, bueno: p !== 0 && p > 0 === subirEsBueno, neutro: p === 0, texto: p === 0 ? '=' : `${p > 0 ? '+' : ''}${p} pp` };
        }
        const v = variacion(actual, anterior);
        if (v === null) return null;
        const neutro = Math.abs(v) < 0.005;
        return { sube: v >= 0, bueno: !neutro && v >= 0 === subirEsBueno, neutro, texto: neutro ? '=' : `${v > 0 ? '+' : ''}${Math.round(v * 100)} %` };
    }

    readonly kpis = computed(() => {
        const f = this.f();
        const ingresos = this.totalIngresos();
        const gastos = this.totalGastos();
        const ingresosAnt = sumar(f.ingresosAnt);
        const gastosAnt = sumar(f.gastosAnt);
        const ahorro = ingresos - gastos;
        const ahorroAnt = ingresosAnt - gastosAnt;
        const tasa = ingresos > 0 ? ahorro / ingresos : null;
        const tasaAnt = ingresosAnt > 0 ? ahorroAnt / ingresosAnt : null;
        return [
            { label: 'Ingresos', valor: ingresos as number | null, porcentaje: false, ayuda: 'Suma de ingresos del periodo (sin compra/venta de inversiones)', delta: this.delta(ingresos, ingresosAnt, true) },
            { label: 'Gastos', valor: gastos as number | null, porcentaje: false, ayuda: 'Suma de gastos del periodo (sin compra/venta de inversiones)', delta: this.delta(gastos, gastosAnt, false) },
            { label: 'Ahorro', valor: ahorro as number | null, porcentaje: false, ayuda: 'Ingresos − gastos del periodo', delta: this.delta(ahorro, ahorroAnt, true) },
            { label: 'Tasa de ahorro', valor: tasa, porcentaje: true, ayuda: 'Ahorro / ingresos. La diferencia va en puntos porcentuales (pp)', delta: this.delta(tasa, tasaAnt, true, true) }
        ];
    });

    readonly estadisticas = computed(() => {
        const f = this.f();
        const oculto = this.layout.isAmountsHidden();
        const eur = (v: number, dec = 0) => (oculto ? '**** €' : `${v.toLocaleString('es-ES', { minimumFractionDigits: dec, maximumFractionDigits: dec })} €`);
        const meses = this.meses();
        const n = Math.max(1, meses.length);
        const dias = diasDelRango(this.rango());
        const gastos = this.totalGastos();
        const importes = f.gastos.map((g) => g.importe);
        const medioMensual = gastos / n;
        const medioMensualAnt = sumar(f.gastosAnt) / Math.max(1, this.anterior().meses);
        const vMensual = variacion(medioMensual, medioMensualAnt);
        const cv = coeficienteVariacion(meses.map((m) => m.gastos));
        const estabilidad = cv === null ? '—' : cv < 0.15 ? 'Alta' : cv < 0.3 ? 'Media' : 'Baja';
        const sinGasto = diasSinGasto(f.gastos, this.rango().desde, this.rango().hasta);
        const ahorroMedio = (this.totalIngresos() - gastos) / n;
        const masCaro = meses.reduce<(typeof meses)[number] | null>((a, m) => (!a || m.gastos > a.gastos ? m : a), null);
        const masBarato = meses.reduce<(typeof meses)[number] | null>((a, m) => (!a || m.gastos < a.gastos ? m : a), null);

        return [
            { label: 'Gasto medio al mes', valor: eur(medioMensual), pie: vMensual === null ? 'Sin datos para comparar' : `${vMensual > 0 ? '+' : ''}${Math.round(vMensual * 100)} % vs ${this.textoComparacion()}`, ayuda: 'Gasto total / meses del periodo', malo: false },
            { label: 'Gasto medio al día', valor: eur(gastos / dias, 2), pie: `${dias} días`, ayuda: 'Gasto total / días del periodo', malo: false },
            { label: 'Ticket medio', valor: eur(importes.length ? gastos / importes.length : 0, 2), pie: `Mediana ${eur(mediana(importes), 2)}`, ayuda: 'Importe medio por gasto. La mediana es el valor central: si es mucho menor que la media, unos pocos gastos grandes tiran de ella.', malo: false },
            { label: 'Movimientos de gasto', valor: f.gastos.length.toLocaleString('es-ES'), pie: `${(f.gastos.length / n).toLocaleString('es-ES', { maximumFractionDigits: 0 })} al mes`, ayuda: 'Número de gastos registrados en el periodo', malo: false },
            { label: 'Gasto fijo', valor: `${Math.round(this.porcentajeFijo() * 100)} %`, pie: `${eur(this.fijoMensual())} al mes comprometidos`, ayuda: 'Parte del gasto que se repite cada mes con importe estable', malo: this.porcentajeFijo() > 0.6 },
            { label: 'Días sin gastar', valor: `${sinGasto}`, pie: `de ${dias} (${Math.round((sinGasto / dias) * 100)} %)`, ayuda: 'Días del periodo sin ningún gasto registrado', malo: false },
            { label: 'Estabilidad del gasto', valor: estabilidad, pie: masCaro && masBarato && meses.length > 1 ? `Más caro: ${masCaro.etiqueta} · más barato: ${masBarato.etiqueta}` : '—', ayuda: 'Cuánto varía el gasto de un mes a otro (coeficiente de variación). Alta: <15 %, media: 15-30 %, baja: >30 %', malo: estabilidad === 'Baja' },
            { label: 'Ahorro anual a este ritmo', valor: eur(ahorroMedio * 12), pie: `${eur(ahorroMedio)} de media al mes`, ayuda: 'Ahorro medio mensual del periodo × 12', malo: ahorroMedio < 0 }
        ];
    });

    readonly detalle = computed(() => {
        const f = this.f();
        const mes = this.mesSel();
        const cat = this.categoriaSel();
        const com = this.comercioSel();
        if (!mes && !cat && !com) return { filas: [] as FilaDetalle[], total: 0, gastos: 0, ingresos: 0 };
        const encaja = (m: MovimientoAnalisis) => (!mes || claveMes(m.fecha) === mes) && (!cat || (m.categoriaNombre || SIN_CATEGORIA) === cat) && (!com || claveComercio(m) === com);
        const gastos: FilaDetalle[] = f.gastos.filter(encaja).map((m) => ({ ...m, tipo: 'gasto' }));
        // Con categoría o comercio elegidos solo se listan gastos: esas tablas son de gasto.
        const ingresos: FilaDetalle[] = cat || com ? [] : f.ingresos.filter(encaja).map((m) => ({ ...m, tipo: 'ingreso' }));
        const todas = [...gastos, ...ingresos].sort((a, b) => b.importe - a.importe);
        return { filas: todas.slice(0, MAX_FILAS_DETALLE), total: todas.length, gastos: sumar(gastos), ingresos: sumar(ingresos) };
    });

    etiquetaMes(clave: string): string {
        const m = this.mesesRango().find((x) => x.clave === clave);
        return m ? `${m.etiqueta.charAt(0).toUpperCase()}${m.etiqueta.slice(1)}` : clave;
    }

    toggleMes(clave: string): void {
        this.mesSel.set(this.mesSel() === clave ? null : clave);
    }

    toggleCategoria(nombre: string): void {
        this.categoriaSel.set(this.categoriaSel() === nombre ? null : nombre);
    }

    toggleComercio(nombre: string): void {
        this.comercioSel.set(this.comercioSel() === nombre ? null : nombre);
    }

    seleccionarMesPorIndice(indice: number): void {
        const m = this.mesesRango()[indice];
        if (m) this.toggleMes(m.clave);
    }

    seleccionarDesdeApilado(datasetIndex: number, indice: number): void {
        const top = this.categorias().slice(0, MAX_CATEGORIAS);
        const m = this.mesesRango()[indice];
        if (m) this.mesSel.set(m.clave);
        // El último dataset es "Otras": no corresponde a una categoría concreta.
        this.categoriaSel.set(top[datasetIndex]?.nombre ?? null);
    }

    // ── Exportar ─────────────────────────────────────────────────────────────

    async exportarMensual(): Promise<void> {
        const { fijo } = this.fijoVariable();
        const filas = this.meses().map((m, i) => [m.clave, m.ingresos, m.gastos, fijo[i], m.gastos - fijo[i], m.ahorro, m.ingresos > 0 ? m.ahorro / m.ingresos : 0]);
        const columnas: ColumnaExcel[] = [
            { titulo: 'Mes' },
            { titulo: 'Ingresos', formato: 'euros' },
            { titulo: 'Gastos', formato: 'euros' },
            { titulo: 'Gasto fijo', formato: 'euros' },
            { titulo: 'Gasto variable', formato: 'euros' },
            { titulo: 'Ahorro', formato: 'euros' },
            { titulo: 'Tasa de ahorro', formato: 'porcentaje' }
        ];
        this.guardarFichero('analisis-mensual', await aExcel('Mensual', columnas, filas));
    }

    async exportarCategorias(): Promise<void> {
        const meses = this.mesesRango();
        const nombres = this.categorias().map((c) => c.nombre);
        const { porCategoria: matriz } = categoriasPorMes(meses, this.f().gastos, nombres);
        const filas = this.categorias().map((c) => [c.nombre, ...matriz.get(c.nombre)!, c.total, c.anterior]);
        const columnas: ColumnaExcel[] = [
            { titulo: 'Categoría' },
            ...meses.map((m): ColumnaExcel => ({ titulo: m.clave, formato: 'euros' })),
            { titulo: 'Total', formato: 'euros' },
            { titulo: 'Periodo comparado', formato: 'euros' }
        ];
        this.guardarFichero('analisis-categorias', await aExcel('Categorías', columnas, filas));
    }

    private guardarFichero(nombre: string, blob: Blob): void {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${nombre}-${fechaIsoLocal(this.rango().desde)}_${fechaIsoLocal(this.rango().hasta)}.xlsx`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    // ── Gráficos ─────────────────────────────────────────────────────────────

    readonly tema = computed(() => {
        const oscuro = this.layout.isDarkTheme();
        return {
            texto: oscuro ? '#c3c2b7' : '#52514e',
            rejilla: oscuro ? 'rgba(195, 194, 183, 0.12)' : 'rgba(82, 81, 78, 0.12)',
            superficie: oscuro ? '#1a1a19' : '#ffffff',
            serie: oscuro ? SERIES_OSCURO : SERIES_CLARO
        };
    });

    private euros(v: number, compacto = false): string {
        if (this.layout.isAmountsHidden()) return '**** €';
        if (compacto && Math.abs(v) >= 1000) return `${(v / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })}k €`;
        return `${v.toLocaleString('es-ES', { maximumFractionDigits: 0 })} €`;
    }

    private opcionesBase(apilado: boolean, leyenda = true) {
        const t = this.tema();
        this.layout.isAmountsHidden(); // las etiquetas de importes dependen de esto
        return {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
                legend: leyenda ? { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8, color: t.texto } } : { display: false },
                tooltip: {
                    // En apilados, solo las series con valor ese mes.
                    filter: (item: { parsed: { y: number } }) => !apilado || item.parsed.y > 0,
                    callbacks: { label: (ctx: { dataset: { label: string }; parsed: { y: number } }) => ` ${ctx.dataset.label}: ${this.euros(ctx.parsed.y)}` }
                }
            },
            scales: {
                x: { stacked: apilado, grid: { display: false }, ticks: { color: t.texto } },
                y: { stacked: apilado, beginAtZero: true, border: { display: false }, grid: { color: t.rejilla }, ticks: { color: t.texto, maxTicksLimit: 6, callback: (v: number) => this.euros(v, true) } }
            }
        };
    }

    readonly opcionesFlujo = computed(() => this.opcionesBase(false));
    readonly opcionesApilado = computed(() => this.opcionesBase(true));
    readonly opcionesSemana = computed(() => this.opcionesBase(false, false));
    readonly opcionesAcumulado = computed(() => {
        const base = this.opcionesBase(false, false);
        return { ...base, scales: { ...base.scales, y: { ...base.scales.y, beginAtZero: false } } };
    });

    private barra(label: string, data: number[], color: string, grosor = 24) {
        return { label, data, backgroundColor: color, borderColor: this.tema().superficie, borderWidth: 1, borderRadius: 4, maxBarThickness: grosor };
    }

    readonly graficoFlujo = computed(() => {
        const t = this.tema();
        const meses = this.meses();
        return {
            labels: meses.map((m) => m.etiqueta),
            datasets: [this.barra('Ingresos', meses.map((m) => m.ingresos), t.serie[2]), this.barra('Gastos', meses.map((m) => m.gastos), t.serie[1])]
        };
    });

    readonly graficoAcumulado = computed(() => {
        const t = this.tema();
        const meses = this.meses();
        return {
            labels: meses.map((m) => m.etiqueta),
            datasets: [{ label: 'Ahorro acumulado', data: meses.map((m) => m.acumulado), borderColor: t.serie[0], backgroundColor: t.serie[0], borderWidth: 2, tension: 0.3, pointRadius: 4, pointHoverRadius: 6, pointBorderColor: t.superficie, pointBorderWidth: 2 }]
        };
    });

    readonly graficoFijo = computed(() => {
        const t = this.tema();
        const { fijo, variable } = this.fijoVariable();
        return {
            labels: this.mesesRango().map((m) => m.etiqueta),
            datasets: [
                { ...this.barra('Fijo', fijo, t.serie[0], 32), borderRadius: 0 },
                this.barra('Variable', variable, t.serie[1], 32)
            ]
        };
    });

    readonly graficoSemana = computed(() => ({
        labels: DIAS_SEMANA.map((d) => d.slice(0, 3)),
        datasets: [this.barra('Gasto medio', this.semana(), this.tema().serie[1], 36)]
    }));

    readonly graficoCategorias = computed(() => {
        const t = this.tema();
        const meses = this.mesesRango();
        const top = this.categorias()
            .slice(0, MAX_CATEGORIAS)
            .map((c) => c.nombre);
        const { porCategoria: matriz, otras } = categoriasPorMes(meses, this.f().gastos, top);
        const datasets = top.map((nombre) => ({ label: nombre, data: matriz.get(nombre)!, backgroundColor: this.colorCategoria(nombre), borderColor: t.superficie, borderWidth: 1, maxBarThickness: 32 }));
        if (otras.some((v) => v > 0)) datasets.push({ label: 'Otras', data: otras, backgroundColor: this.grisOtras(), borderColor: t.superficie, borderWidth: 1, maxBarThickness: 32 });
        return { labels: meses.map((m) => m.etiqueta), datasets };
    });
}
