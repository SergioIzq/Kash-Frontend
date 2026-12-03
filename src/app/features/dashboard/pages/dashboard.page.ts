import { Component, inject, ChangeDetectionStrategy, computed, effect, signal, untracked } from '@angular/core';
import { BandejaBancoService, haceCuanto } from '@/core/services/bandeja-banco.service';
import { CommonModule } from '@angular/common';
import { paramsMovimientos } from '@/shared/utils/enlace-movimientos.util';
import { RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { TooltipModule } from 'primeng/tooltip';
import { ChartModule } from 'primeng/chart';
import { firstValueFrom } from 'rxjs';
import { DashboardStore } from '../stores/dashboard.store';
import { BasePageComponent, BasePageTemplateComponent } from '@sergioizq/ngx-crud-ui';
import { HideAmountPipe } from '../../../shared/pipes/hide-amount.pipe';
import { EstadoPresupuesto, MovimientoPrevisto, PlanificacionService, estadosPresupuesto } from '@/core/services/planificacion.service';
import { DashboardService } from '@/core/services/api/dashboard.service';
import { GastoCategoriaEtiquetas, PrevisionCuenta } from '@/core/models/dashboard.model';
import { InversionesStore } from '@/features/inversiones/stores/inversiones.store';
import { MarketDataService } from '@/features/inversiones/services/market-data.service';
import { LayoutService } from '@/layout/service/layout.service';
import { FormsModule } from '@angular/forms';
import { SelectButtonModule } from 'primeng/selectbutton';
import { DatePickerModule } from 'primeng/datepicker';
import { MultiSelectModule } from 'primeng/multiselect';
import { esCategoriaInversion, fechaIsoLocal, finDeMes, inicioDeMes } from '@/shared/utils/prevision.util';
import { SkeletonModule } from 'primeng/skeleton';
import { EmptyStateComponent } from '@/shared/components/empty-state.component';
import { PanelSkeletonComponent } from '@/shared/components/panel-skeleton.component';
import { DashboardPreferenciasService, IdPanel, PANELES } from '../dashboard-preferencias.service';
import { PersonalizarDashboardComponent } from '../components/personalizar-dashboard.component';

type Periodo = 'hoy' | 'semana' | 'mes' | 'custom';

const MAX_FILAS = 5;
const DIAS_PROXIMOS = 7;
/** Al volver al dashboard se recarga solo si los datos tienen más de esto. */
const VIGENCIA_MS = 60_000;

/** El usuario cerró la tarjeta "Primeros pasos": no se vuelve a mostrar en este navegador. */
const CLAVE_PASOS_CERRADOS = 'kash-primeros-pasos-cerrado';
function leerPasosCerrados(): boolean {
    try {
        return localStorage.getItem(CLAVE_PASOS_CERRADOS) === '1';
    } catch {
        return false;
    }
}

/**
 * Dashboard orientado al día a día: pocos KPIs accionables arriba (margen del mes, ritmo de gasto,
 * tasa de ahorro, colchón y patrimonio), después lo que requiere atención (presupuestos en riesgo,
 * próximos cargos) y un único gráfico de tendencia.
 */
@Component({
    selector: 'app-dashboard-page',
    standalone: true,
    imports: [CommonModule, FormsModule, RouterModule, ButtonModule, TooltipModule, ChartModule, SelectButtonModule, DatePickerModule, MultiSelectModule, SkeletonModule, EmptyStateComponent, PanelSkeletonComponent, PersonalizarDashboardComponent, BasePageTemplateComponent, HideAmountPipe],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <ngxc-base-page-template [loading]="dashboardStore.loading() && !dashboardStore.hasData()" [skeletonType]="'card'">
            @if (dashboardStore.resumen(); as r) {
                <!-- Cabecera compacta -->
                <div class="flex items-center justify-between gap-3 mb-4">
                    <div>
                        <h1 class="text-900 font-bold text-2xl m-0">Resumen</h1>
                        <span class="text-500 text-sm">{{ hoy | date: "EEEE d 'de' MMMM" | titlecase }} · quedan {{ r.diasRestantesMes }} días de mes</span>
                        @if (bandeja.conectado()) {
                            <span class="text-500 text-xs block mt-1">
                                <i class="pi pi-building-columns"></i> Banco leído {{ haceCuanto(bandeja.ultimaLectura()) }}
                                @if (bandeja.porRevisar()) {
                                    · <a routerLink="/movimientos/banco" class="text-primary">{{ bandeja.porRevisar() }} por revisar</a> (ya cuentan en los números)
                                } @else {
                                    · todo revisado
                                }
                                @if (bandeja.sinConfirmar().length) {
                                    · <a routerLink="/movimientos/banco" class="text-orange-500">{{ bandeja.sinConfirmar().length }} sin confirmar por el banco</a>
                                }
                            </span>
                        }
                    </div>
                    <div class="flex items-center gap-1">
                        <p-button icon="pi pi-sliders-h" severity="secondary" [text]="true" [rounded]="true" ariaLabel="Personalizar el dashboard" pTooltip="Personalizar" (onClick)="personalizando.set(true)" />
                        <p-button icon="pi pi-refresh" severity="secondary" [text]="true" [rounded]="true" ariaLabel="Actualizar" pTooltip="Actualizar" [loading]="dashboardStore.loading()" (onClick)="refrescar()" />
                    </div>
                </div>

                <!-- ── Primeros pasos (se marcan solos; desaparece al completarlos o cerrarla) ── -->
                @if (mostrarPasos()) {
                    <div class="card kash-dash-panel mb-4">
                        <div class="kash-dash-panel-head">
                            <span><i class="pi pi-compass"></i> Primeros pasos · {{ pasosHechos() }} de {{ pasos()!.length }}</span>
                            <p-button icon="pi pi-times" severity="secondary" [text]="true" [rounded]="true" size="small" ariaLabel="Ocultar primeros pasos" pTooltip="Ocultar" (onClick)="cerrarPasos()" />
                        </div>
                        <div class="kash-bar mb-3"><div [style.width.%]="(pasosHechos() / pasos()!.length) * 100" data-nivel="ok"></div></div>
                        @for (p of pasos(); track p.titulo) {
                            <a class="kash-dash-row text-color no-underline" [routerLink]="p.ruta" [class.opacity-60]="p.hecho">
                                <i [class]="p.hecho ? 'pi pi-check-circle text-green-500' : 'pi pi-circle text-500'" [attr.aria-label]="p.hecho ? 'Hecho' : 'Pendiente'"></i>
                                <span class="flex-1 min-w-0">
                                    <span class="block font-medium" [class.line-through]="p.hecho">{{ p.titulo }}</span>
                                    @if (!p.hecho) { <span class="block text-xs text-500">{{ p.detalle }}</span> }
                                </span>
                                @if (!p.hecho) { <i class="pi pi-angle-right text-500"></i> }
                            </a>
                        }
                    </div>
                }

                <!-- ── KPIs (orden y visibilidad según las preferencias) ── -->
                @if (prefs.kpisVisibles().length) {
                    <div class="kash-dash-kpis mb-4">
                        @for (id of prefs.kpisVisibles(); track id) {
                            @switch (id) {
                                @case ('margen') {
                                    <div class="kash-dash-kpi">
                                        <span class="kash-dash-kpi-label" pTooltip="Ingresos del mes + ingresos programados pendientes − gastos del mes − gastos programados pendientes" tooltipPosition="top">Margen del mes <i class="pi pi-info-circle"></i></span>
                                        @if (margen(); as m) {
                                            <span class="kash-dash-kpi-value" [class.text-green-500]="m.total >= 0" [class.text-red-500]="m.total < 0">{{ m.total >= 0 ? '+' : '' }}{{ m.total | hideAmount: 'currency':undefined:'1.0-0' }}</span>
                                            <span class="kash-dash-kpi-foot">
                                                @if (m.total > 0 && m.dias > 0) {
                                                    Puedes gastar <strong>{{ m.porDia | hideAmount: 'currency':undefined:'1.0-0' }}/día</strong> sin cerrar en negativo
                                                } @else if (m.total <= 0) {
                                                    Cerrarás el mes en déficit si no recortas
                                                } @else {
                                                    Último día del mes
                                                }
                                                @if (provMes().n) {
                                                    <span class="block mt-1">Incluye {{ provMes().n }} del banco por revisar</span>
                                                }
                                            </span>
                                        } @else {
                                            <p-skeleton width="7rem" height="1.6rem" />
                                            <p-skeleton width="80%" height="0.7rem" styleClass="mt-2" />
                                        }
                                    </div>
                                }
                                @case ('ritmo') {
                                    <div class="kash-dash-kpi">
                                        <span class="kash-dash-kpi-label" pTooltip="Gastado este mes frente a la media de los mismos días de los 3 meses anteriores" tooltipPosition="top">Ritmo de gasto <i class="pi pi-info-circle"></i></span>
                                        <span class="kash-dash-kpi-value">{{ r.gastosMesActual + provMes().gastos | hideAmount: 'currency':undefined:'1.0-0' }}</span>
                                        @if (provMes().gastos) {
                                            <span class="kash-dash-kpi-foot">Incluye {{ provMes().gastos | hideAmount: 'currency':undefined:'1.0-0' }} del banco por revisar</span>
                                        }
                                        <span class="kash-dash-kpi-foot">
                                            @if (ritmo(); as rm) {
                                                @if (rm.variacion != null) {
                                                    <span [class.text-red-500]="rm.variacion > 0.05" [class.text-green-600]="rm.variacion < -0.05" class="font-semibold">{{ rm.variacion > 0 ? '+' : '' }}{{ rm.variacion * 100 | number: '1.0-0' }} %</span>
                                                    vs. tu media ·
                                                }
                                                proyección {{ r.proyeccionGastosFinMes | hideAmount: 'currency':undefined:'1.0-0' }}
                                                @if (rm.subidas.length) {
                                                    <span class="block mt-1">Sube: {{ rm.subidas[0].categoriaNombre }} <span class="text-red-500">+{{ rm.subidas[0].variacion * 100 | number: '1.0-0' }} %</span></span>
                                                }
                                            } @else {
                                                proyección {{ r.proyeccionGastosFinMes | hideAmount: 'currency':undefined:'1.0-0' }}
                                            }
                                        </span>
                                    </div>
                                }
                                @case ('tasa') {
                                    <div class="kash-dash-kpi">
                                        <span class="kash-dash-kpi-label" pTooltip="(Ingresos − gastos) / ingresos. Por encima del 20 % se considera saludable" tooltipPosition="top">Tasa de ahorro <i class="pi pi-info-circle"></i></span>
                                        @if (tasaAhorro().mes != null) {
                                            <span class="kash-dash-kpi-value" [class.text-green-500]="tasaAhorro().mes! >= 0.2" [class.text-orange-500]="tasaAhorro().mes! >= 0 && tasaAhorro().mes! < 0.2" [class.text-red-500]="tasaAhorro().mes! < 0">{{ tasaAhorro().mes! * 100 | number: '1.0-0' }} %</span>
                                        } @else {
                                            <span class="kash-dash-kpi-value text-400">—</span>
                                        }
                                        <span class="kash-dash-kpi-foot">
                                            @if (tasaAhorro().media != null) {
                                                Media 6 meses: <strong>{{ tasaAhorro().media! * 100 | number: '1.0-0' }} %</strong>
                                            } @else {
                                                Sin ingresos registrados aún
                                            }
                                        </span>
                                    </div>
                                }
                                @case ('colchon') {
                                    <div class="kash-dash-kpi">
                                        <span class="kash-dash-kpi-label" pTooltip="Meses que podrías cubrir tus gastos medios solo con el saldo de tus cuentas. Lo recomendable es entre 3 y 6" tooltipPosition="top">Colchón <i class="pi pi-info-circle"></i></span>
                                        @if (colchon(); as c) {
                                            <span class="kash-dash-kpi-value" [class.text-green-500]="c.meses >= 6" [class.text-orange-500]="c.meses >= 3 && c.meses < 6" [class.text-red-500]="c.meses < 3">{{ c.meses | number: '1.1-1' }} <small>meses</small></span>
                                            <span class="kash-dash-kpi-foot">Gasto medio {{ c.gastoMedio | hideAmount: 'currency':undefined:'1.0-0' }}/mes</span>
                                        } @else {
                                            <span class="kash-dash-kpi-value text-400">—</span>
                                            <span class="kash-dash-kpi-foot">Faltan meses de histórico</span>
                                        }
                                    </div>
                                }
                                @case ('patrimonio') {
                                    <div class="kash-dash-kpi">
                                        <span class="kash-dash-kpi-label" pTooltip="Saldo de las cuentas más el valor actual de tus inversiones (convertido a euros)" tooltipPosition="top">Patrimonio neto <i class="pi pi-info-circle"></i></span>
                                        <span class="kash-dash-kpi-value">{{ patrimonio().total | hideAmount: 'currency':undefined:'1.0-0' }}</span>
                                        <span class="kash-dash-kpi-foot">
                                            Cuentas {{ r.balanceTotal | hideAmount: 'currency':undefined:'1.0-0' }}
                                            @if (patrimonio().inversiones != null) {
                                                · <a routerLink="/inversiones" class="text-primary">Inversiones {{ patrimonio().inversiones | hideAmount: 'currency':undefined:'1.0-0' }}</a>
                                            } @else if (inversiones.hasData()) {
                                                · inversiones…
                                            }
                                        </span>
                                    </div>
                                }
                            }
                        }
                    </div>
                }

                <!-- ── Paneles (orden y visibilidad según las preferencias) ── -->
                <div class="kash-dash-paneles">
                    @for (id of prefs.panelesVisibles(); track id) {
                        @switch (id) {
                            @case ('alertas') {
                                @if (r.alertas.length) {
                                    <div [class]="claseAncho(id)">
                                        @for (alerta of r.alertas; track alerta.titulo; let ultima = $last) {
                                            <div class="kash-alert" [class.mb-2]="!ultima" [attr.data-tipo]="alerta.tipo">
                                                <span>{{ alerta.icono || '⚠️' }}</span>
                                                <strong>{{ alerta.titulo }}</strong>
                                                <span class="text-600">{{ alerta.mensaje }}</span>
                                            </div>
                                        }
                                    </div>
                                }
                            }
                            @case ('presupuestos') {
                                <div class="card kash-dash-panel" [class]="claseAncho(id)">
                                    <div class="kash-dash-panel-head">
                                        <span><i class="pi pi-chart-bar"></i> Presupuestos en riesgo</span>
                                        <a routerLink="/presupuestos" class="text-primary text-sm">Ver todos</a>
                                    </div>
                                    @if (presupuestos() === null) {
                                        <app-panel-skeleton tipo="barras" [filas]="3" etiqueta="Cargando presupuestos" />
                                    } @else if (enRiesgo().length) {
                                        @for (e of enRiesgo(); track e.categoriaId) {
                                            <a class="block mb-3 text-color no-underline" [routerLink]="'/gastos'" [queryParams]="{ categoria: e.categoriaNombre }" pTooltip="Ver los gastos de este mes">
                                                <div class="flex justify-between text-sm mb-1">
                                                    <span class="font-medium">{{ e.categoriaNombre }}</span>
                                                    <span [class.text-red-500]="e.nivel === 'superado'" [class.text-orange-500]="e.nivel === 'aviso'">{{ e.gastado | hideAmount: 'currency':undefined:'1.0-0' }} / {{ e.limite | hideAmount: 'currency':undefined:'1.0-0' }}</span>
                                                </div>
                                                <div class="kash-bar"><div [style.width.%]="barra(e)" [attr.data-nivel]="e.nivel"></div></div>
                                            </a>
                                        }
                                    } @else if (conLimite() > 0) {
                                        <div class="kash-dash-ok"><i class="pi pi-check-circle"></i> Los {{ conLimite() }} presupuestos van dentro del límite</div>
                                    } @else {
                                        <app-empty-state [compacto]="true" icon="pi pi-chart-bar" titulo="Sin límites mensuales" descripcion="Pon un tope a una categoría y te avisaremos al acercarte.">
                                            <p-button label="Poner un presupuesto" icon="pi pi-plus" size="small" [outlined]="true" routerLink="/presupuestos" />
                                        </app-empty-state>
                                    }
                                </div>
                            }
                            @case ('proximos') {
                                <div class="card kash-dash-panel" [class]="claseAncho(id)">
                                    <div class="kash-dash-panel-head">
                                        <span><i class="pi pi-calendar-clock"></i> Próximos 7 días</span>
                                        @if (proximos()?.length) {
                                            <span class="text-sm text-red-500 font-semibold">− {{ totalProximos() | hideAmount: 'currency':undefined:'1.0-0' }}</span>
                                        }
                                    </div>
                                    @if (proximos() === null) {
                                        <app-panel-skeleton tipo="filas" [filas]="4" etiqueta="Cargando próximos cargos" />
                                    } @else if (proximos()!.length) {
                                        @for (m of proximos()!.slice(0, maxFilas); track $index) {
                                            <div class="kash-dash-row">
                                                <span class="kash-dash-date">{{ m.fecha | date: 'EEE d' }}</span>
                                                <span class="flex-1 truncate">{{ m.concepto }}</span>
                                                <span [class.text-green-600]="m.tipo === 'ingreso'" [class.text-red-500]="m.tipo === 'gasto'" class="whitespace-nowrap">{{ m.tipo === 'ingreso' ? '+' : '−' }} {{ m.importe | hideAmount: 'currency' }}</span>
                                            </div>
                                        }
                                    } @else {
                                        <div class="kash-dash-ok"><i class="pi pi-check-circle"></i> Sin cargos programados esta semana</div>
                                    }
                                </div>
                            }
                            @case ('prevision') {
                                <div class="card kash-dash-panel" [class]="claseAncho(id)">
                                    <div class="kash-dash-panel-head">
                                        <span><i class="pi pi-chart-scatter"></i> Saldo en 30 días</span>
                                        <i class="pi pi-info-circle text-sm" pTooltip="Saldo de hoy más los programados en su fecha, menos tu gasto habitual no programado (media de los últimos meses). Los ingresos no programados no se cuentan." tooltipPosition="left"></i>
                                    </div>
                                    @if (previsionSaldo() === null) {
                                        <app-panel-skeleton tipo="filas" [filas]="3" etiqueta="Calculando previsión" />
                                    } @else {
                                        @for (p of previsionSaldo()!.slice(0, maxFilas); track p.cuentaId) {
                                            <div class="kash-dash-row" [pTooltip]="detallePrevision(p)" tooltipPosition="top">
                                                <span class="flex-1 min-w-0">
                                                    <span class="block truncate">{{ p.nombre }}</span>
                                                    @if (p.fechaNegativo) {
                                                        <span class="block text-xs text-red-500"><i class="pi pi-exclamation-triangle text-xs"></i> En negativo el {{ p.fechaNegativo | date: 'EEE d MMM' }}</span>
                                                    } @else if (p.saldoMinimo < p.saldoActual && p.saldoMinimo < p.saldoPrevisto) {
                                                        <span class="block text-xs text-500">Mínimo {{ p.saldoMinimo | hideAmount: 'currency':undefined:'1.0-0' }} el {{ p.fechaMinimo | date: 'd MMM' }}</span>
                                                    }
                                                </span>
                                                <span class="whitespace-nowrap text-right">
                                                    <span class="font-semibold" [class.text-red-500]="p.saldoPrevisto < 0">{{ p.saldoPrevisto | hideAmount: 'currency':undefined:'1.0-0' }}</span>
                                                    <span class="block text-xs" [class.text-green-600]="p.saldoPrevisto > p.saldoActual" [class.text-red-500]="p.saldoPrevisto < p.saldoActual">
                                                        {{ p.saldoPrevisto >= p.saldoActual ? '+' : '−' }} {{ abs(p.saldoPrevisto - p.saldoActual) | hideAmount: 'currency':undefined:'1.0-0' }}
                                                    </span>
                                                </span>
                                            </div>
                                        } @empty {
                                            <div class="kash-dash-ok"><i class="pi pi-check-circle"></i> Sin movimientos previstos en tus cuentas</div>
                                        }
                                    }
                                </div>
                            }
                            @case ('objetivos') {
                                <div class="card kash-dash-panel" [class]="claseAncho(id)">
                                    <div class="kash-dash-panel-head">
                                        <span><i class="pi pi-flag"></i> Objetivos de ahorro</span>
                                        <a routerLink="/objetivos" class="text-primary text-sm">Ver todos</a>
                                    </div>
                                    @if (objetivos() === null) {
                                        <app-panel-skeleton tipo="barras" [filas]="3" etiqueta="Cargando objetivos" />
                                    } @else {
                                        @for (o of objetivos()!; track o.id) {
                                            <div class="mb-3">
                                                <div class="flex justify-between text-sm mb-1">
                                                    <span class="font-medium truncate">{{ o.nombre }}</span>
                                                    <span class="text-600">{{ progresoObjetivo(o) }} %</span>
                                                </div>
                                                <div class="kash-bar"><div [style.width.%]="progresoObjetivo(o)" data-nivel="ok"></div></div>
                                                <span class="text-xs text-500">{{ o.importeAhorrado | hideAmount: 'currency':undefined:'1.0-0' }} de {{ o.importeObjetivo | hideAmount: 'currency':undefined:'1.0-0' }}@if (o.cuentaNombre) { · saldo de {{ o.cuentaNombre }} }</span>
                                            </div>
                                        } @empty {
                                            <app-empty-state [compacto]="true" icon="pi pi-flag" titulo="Sin objetivos en marcha" descripcion="Un viaje, un coche, un colchón para imprevistos…">
                                                <p-button label="Crear objetivo" icon="pi pi-plus" size="small" [outlined]="true" routerLink="/objetivos" />
                                            </app-empty-state>
                                        }
                                    }
                                </div>
                            }
                            @case ('tendencia') {
                                <div class="card kash-dash-panel" [class]="claseAncho(id)">
                                    <div class="kash-dash-panel-head">
                                        <span><i class="pi pi-chart-line"></i> Últimos 6 meses</span>
                                        <span class="text-sm text-500">Ingresos, gastos y tasa de ahorro</span>
                                    </div>
                                    @if (tendencia(); as t) {
                                        <div style="height: 260px">
                                            <p-chart type="bar" [data]="t" [options]="opcionesTendencia" height="260px" />
                                        </div>
                                    } @else {
                                        <app-empty-state [compacto]="true" icon="pi pi-chart-line" titulo="Aún no hay histórico" descripcion="En cuanto registres movimientos de varios meses verás aquí su evolución." />
                                    }
                                </div>
                            }
                            @case ('categorias') {
                                <div class="card kash-dash-panel" [class]="claseAncho(id)">
                                    <div class="kash-dash-panel-head">
                                        <span><i class="pi pi-th-large"></i> Gasto por categoría</span>
                                        <span class="text-sm text-red-500 font-semibold">− {{ totalCategorias() | hideAmount: 'currency' }}</span>
                                    </div>
                                    <div class="flex flex-wrap gap-2 mb-3">
                                        <p-selectbutton [options]="periodos" [ngModel]="periodo()" (ngModelChange)="periodo.set($event)" optionLabel="label" optionValue="value" [allowEmpty]="false" size="small" />
                                        @if (periodo() === 'custom') {
                                            <p-datepicker [ngModel]="rango()" (ngModelChange)="rango.set($event)" selectionMode="range" [readonlyInput]="true" dateFormat="dd/mm/yy" placeholder="Rango de fechas" size="small" appendTo="body" />
                                        }
                                        <p-multiselect [options]="etiquetasDisponibles()" [ngModel]="etiquetasSel()" (ngModelChange)="etiquetasSel.set($event ?? [])" placeholder="Etiquetas" display="chip" [showClear]="true" size="small" appendTo="body" />
                                    </div>
                                    @if (filasCategoria() === null) {
                                        <app-panel-skeleton tipo="barras" [filas]="4" etiqueta="Cargando gasto por categoría" />
                                    } @else {
                                        @for (c of porCategoria(); track c.nombre) {
                                            <a class="block mb-3 text-color no-underline" [routerLink]="'/gastos'" [queryParams]="verCategoria(c.nombre)">
                                                <div class="flex justify-between text-sm mb-1">
                                                    <span class="font-medium truncate">{{ c.nombre }} <span class="text-500 text-xs">· {{ c.n }} mov.@if (c.provisional) { · {{ c.provisional | hideAmount: 'currency' }} por revisar }</span></span>
                                                    <span class="font-semibold whitespace-nowrap">{{ c.total | hideAmount: 'currency' }}</span>
                                                </div>
                                                <div class="kash-bar"><div [style.width.%]="(c.total / porCategoria()[0].total) * 100" data-nivel="ok"></div></div>
                                            </a>
                                        } @empty {
                                            <app-empty-state [compacto]="true" icon="pi pi-receipt" titulo="Sin gastos en este periodo" descripcion="Prueba con otro periodo o quita el filtro de etiquetas." />
                                        }
                                    }
                                </div>
                            }
                            @case ('cuentas') {
                                <div class="card kash-dash-panel" [class]="claseAncho(id)">
                                    <div class="kash-dash-panel-head">
                                        <span><i class="pi pi-wallet"></i> Cuentas</span>
                                        <a routerLink="/cuentas" class="text-primary text-sm">Gestionar</a>
                                    </div>
                                    @for (c of r.cuentas; track c.id) {
                                        <a class="kash-dash-row text-color no-underline" [routerLink]="'/gastos'" [queryParams]="{ cuenta: c.nombre }" pTooltip="Ver los gastos de este mes con esta cuenta">
                                            <span class="flex-1 truncate">{{ c.nombre }}</span>
                                            <span class="font-semibold whitespace-nowrap" [class.text-red-500]="c.saldo < 0">{{ c.saldo | hideAmount: 'currency' }}</span>
                                        </a>
                                    } @empty {
                                        <app-empty-state [compacto]="true" icon="pi pi-credit-card" titulo="Sin cuentas" descripcion="Crea una cuenta para empezar a registrar movimientos.">
                                            <p-button label="Nueva cuenta" icon="pi pi-plus" size="small" [outlined]="true" routerLink="/cuentas" />
                                        </app-empty-state>
                                    }
                                </div>
                            }
                        }
                    }
                </div>

                @if (!prefs.kpisVisibles().length && !prefs.panelesVisibles().length) {
                    <div class="card">
                        <app-empty-state icon="pi pi-eye-slash" titulo="Has ocultado todo el dashboard" descripcion="Vuelve a mostrar los indicadores y paneles que quieras ver.">
                            <p-button label="Personalizar" icon="pi pi-sliders-h" (onClick)="personalizando.set(true)" />
                        </app-empty-state>
                    </div>
                }

                <app-personalizar-dashboard [(visible)]="personalizando" />
            }
        </ngxc-base-page-template>
    `
})
export class DashboardPage extends BasePageComponent {
    readonly dashboardStore = inject(DashboardStore);
    readonly inversiones = inject(InversionesStore);
    private readonly planificacion = inject(PlanificacionService);
    private readonly dashboardService = inject(DashboardService);
    private readonly marketData = inject(MarketDataService);
    private readonly layout = inject(LayoutService);
    readonly bandeja = inject(BandejaBancoService);
    readonly haceCuanto = haceCuanto;
    private readonly cargaBandeja = this.bandeja.cargar();

    // ── Primeros pasos ──
    /** Hasta saber si hay banco conectado no se pintan (evita que la tarjeta aparezca y desaparezca). */
    private readonly bancoSabido = signal(false);
    readonly pasosCerrados = signal(leerPasosCerrados());
    private readonly bancoLeido = this.cargaBandeja.finally(() => this.bancoSabido.set(true));

    pasos = computed(() => {
        const r = this.dashboardStore.resumen();
        const c = this.completo();
        if (!r || !c || !this.bancoSabido()) return null;
        return [
            { titulo: 'Crea tu primera cuenta', detalle: 'Banco, efectivo o tarjeta: donde está tu dinero.', hecho: r.totalCuentas > 0, ruta: '/cuentas' },
            { titulo: 'Registra un movimiento', detalle: 'Con la alta rápida, en unos segundos.', hecho: r.ultimosMovimientos.length > 0, ruta: '/alta-rapida' },
            { titulo: 'Ponle un límite a una categoría', detalle: 'Te avisaremos al acercarte y al pasarte.', hecho: c.presupuestos.length > 0, ruta: '/presupuestos' },
            { titulo: 'Conecta tu banco', detalle: 'Tus movimientos llegarán solos para revisarlos.', hecho: this.bandeja.conectado(), ruta: '/cuentas' }
        ];
    });
    pasosHechos = computed(() => this.pasos()?.filter((p) => p.hecho).length ?? 0);
    mostrarPasos = computed(() => !this.pasosCerrados() && !!this.pasos() && this.pasosHechos() < this.pasos()!.length);

    cerrarPasos(): void {
        this.pasosCerrados.set(true);
        try {
            localStorage.setItem(CLAVE_PASOS_CERRADOS, '1');
        } catch {
            // Sin almacenamiento: se oculta solo durante esta visita.
        }
    }

    /** Lo del banco aún por revisar en lo que va de mes: ya cuenta en margen, ritmo y tasa de ahorro. */
    provMes = computed(() => {
        const hoy = new Date();
        return this.bandeja.totales(new Date(hoy.getFullYear(), hoy.getMonth(), 1), hoy);
    });

    protected override loadingSignal = this.dashboardStore.loading;
    protected override skeletonType = 'card' as const;

    readonly prefs = inject(DashboardPreferenciasService);
    readonly personalizando = signal(false);

    readonly hoy = new Date();
    readonly maxFilas = MAX_FILAS;

    // ── Planificación: viene agregada en /dashboard/completo (null mientras carga) ──
    private readonly completo = this.dashboardStore.completo;

    /** Ejecuciones de programados que aún no han pasado (el backend las manda desde el inicio de hoy). */
    private programadosPendientes = computed<MovimientoPrevisto[]>(() => {
        const ahora = Date.now();
        return (this.completo()?.programados ?? []).map((m) => ({ ...m, fecha: new Date(m.fecha) })).filter((m) => m.fecha.getTime() > ahora);
    });

    /** Lo programado que queda por cobrar/pagar este mes (sin compras/ventas de inversiones, que no son consumo). */
    prevision = computed(() => {
        if (!this.completo()) return null;
        const fin = finDeMes(new Date());
        const delMes = this.programadosPendientes().filter((m) => m.fecha <= fin && !m.inversion);
        const suma = (tipo: 'gasto' | 'ingreso') => delMes.filter((m) => m.tipo === tipo).reduce((t, m) => t + m.importe, 0);
        return { ingresosPrevistos: suma('ingreso'), gastosPrevistos: suma('gasto') };
    });

    ritmo = computed(() => this.completo()?.ritmo ?? null);

    /** Presupuestos con lo del banco por revisar sumado (se recalcula solo al cargar la bandeja). */
    presupuestos = computed<EstadoPresupuesto[] | null>(() => {
        const c = this.completo();
        if (!c) return null;
        const hoy = new Date();
        return estadosPresupuesto(c.presupuestos, c.gastadoMes, this.bandeja.totales(inicioDeMes(hoy), finDeMes(hoy)).gastosPorCategoria);
    });

    proximos = computed<MovimientoPrevisto[] | null>(() => {
        if (!this.completo()) return null;
        const h = new Date();
        const hasta = new Date(h.getFullYear(), h.getMonth(), h.getDate() + DIAS_PROXIMOS, 23, 59, 59);
        return this.programadosPendientes().filter((m) => m.fecha <= hasta);
    });

    objetivos = computed(() => this.completo()?.objetivos ?? null);

    /** Cuentas con algo previsto: primero las que se quedan en negativo, luego de menor a mayor saldo previsto. */
    previsionSaldo = computed<PrevisionCuenta[] | null>(() => {
        const c = this.completo();
        if (!c) return null;
        return (c.prevision ?? [])
            .filter((p) => p.entradas || p.salidas || p.gastoVariable)
            .sort((a, b) => Number(!a.fechaNegativo) - Number(!b.fechaNegativo) || a.saldoPrevisto - b.saldoPrevisto);
    });

    readonly abs = Math.abs;

    detallePrevision(p: PrevisionCuenta): string {
        if (this.layout.isAmountsHidden()) return '';
        const eur = (n: number) => n.toLocaleString('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
        return `Hoy ${eur(p.saldoActual)} · programado +${eur(p.entradas)} / −${eur(p.salidas)} · gasto habitual −${eur(p.gastoVariable)}`;
    }
    /** Tipos de cambio a EUR por moneda (USD → 0,92…) para sumar inversiones a las cuentas. */
    private cambios = signal<Record<string, number>>({ EUR: 1 });

    // ── Gasto por categoría ──
    readonly periodos: { label: string; value: Periodo }[] = [
        { label: 'Hoy', value: 'hoy' },
        { label: 'Semana', value: 'semana' },
        { label: 'Mes', value: 'mes' },
        { label: 'Personalizado', value: 'custom' }
    ];
    periodo = signal<Periodo>('mes');
    rango = signal<(Date | null)[] | null>(null);
    etiquetasSel = signal<string[]>([]);
    /** Filas (categoría + etiquetas) de un periodo distinto de "Mes"; null mientras carga. */
    private filasOtroPeriodo = signal<GastoCategoriaEtiquetas[] | null>(null);
    private peticionPeriodo = 0;
    /** Las del mes ya vienen en /dashboard/completo; las de otros periodos se piden al elegirlos. */
    filasCategoria = computed(() => (this.periodo() === 'mes' ? (this.completo()?.gastosCategoria ?? null) : this.filasOtroPeriodo()));

    /** [desde, hasta] del filtro, o null si el rango personalizado aún no tiene fecha. */
    private fechas = computed<[Date, Date] | null>(() => {
        const hoy = new Date();
        switch (this.periodo()) {
            case 'hoy':
                return [hoy, hoy];
            case 'semana': // semana empieza en lunes
                return [new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - ((hoy.getDay() + 6) % 7)), hoy];
            case 'mes':
                return [new Date(hoy.getFullYear(), hoy.getMonth(), 1), hoy];
            default: {
                const [d, h] = this.rango() ?? [];
                return d ? [d, h ?? d] : null;
            }
        }
    });

    /** Enlace a los gastos de esa categoría en el periodo elegido. */
    verCategoria(categoria: string) {
        const f = this.fechas();
        return paramsMovimientos({ categoria, desde: f?.[0], hasta: f?.[1] });
    }

    etiquetasDisponibles = computed(() => [...new Set((this.filasCategoria() ?? []).flatMap((f) => f.etiquetas.split(',').filter(Boolean)))].sort());

    /** Gastos del periodo agrupados por categoría; con etiquetas elegidas, solo los que tengan alguna. */
    porCategoria = computed(() => {
        const sel = this.etiquetasSel();
        const grupos = new Map<string, { nombre: string; total: number; n: number; provisional: number }>();
        for (const f of this.filasCategoria() ?? []) {
            if (esCategoriaInversion(f.categoriaNombre)) continue;
            if (sel.length) {
                const tags = f.etiquetas.split(',');
                if (!sel.some((t) => tags.includes(t))) continue;
            }
            const nombre = f.categoriaNombre || 'Sin categoría';
            const grupo = grupos.get(nombre) ?? { nombre, total: 0, n: 0, provisional: 0 };
            grupo.total += f.total;
            grupo.n += f.n;
            grupos.set(nombre, grupo);
        }
        // Lo del banco por revisar (sin filtro de etiquetas: aún no tiene).
        const f = this.fechas();
        if (f && !sel.length) {
            for (const p of this.bandeja.provisionales()) {
                const dia = p.fecha.slice(0, 10);
                if (p.tipo !== 'gasto' || dia < fechaIsoLocal(f[0]) || dia > fechaIsoLocal(f[1]) || esCategoriaInversion(p.categoriaNombre)) continue;
                const nombre = p.categoriaNombre || 'Sin categoría';
                const grupo = grupos.get(nombre) ?? { nombre, total: 0, n: 0, provisional: 0 };
                grupo.total += p.importe;
                grupo.provisional += p.importe;
                grupo.n++;
                grupos.set(nombre, grupo);
            }
        }
        return [...grupos.values()].sort((a, b) => b.total - a.total);
    });
    totalCategorias = computed(() => this.porCategoria().reduce((t, c) => t + c.total, 0));

    constructor() {
        super();
        // El store carga al crearse; al volver más tarde al dashboard, solo si los datos ya tienen un rato.
        const store = this.dashboardStore;
        const actualizado = store.lastUpdated();
        if (!store.loading() && (!actualizado || Date.now() - actualizado > VIGENCIA_MS)) store.refresh();

        // Gasto por categoría de otros periodos: se pide al cambiar el filtro ("Mes" ya viene en el dashboard).
        effect(() => {
            const f = this.fechas();
            if (f && this.periodo() !== 'mes') untracked(() => this.cargarOtroPeriodo(f));
        });

        // Inversiones: se reutiliza el store del portfolio (si ya se visitó, no repite peticiones).
        if (!this.inversiones.hasData()) this.inversiones.loadInversiones();
        let preciosPedidos = false;
        effect(() => {
            if (preciosPedidos || !this.inversiones.hasData()) return;
            preciosPedidos = true;
            if (!Object.keys(untracked(this.inversiones.cotizaciones)).length) untracked(() => this.inversiones.refreshPrices());
        });

        // Tipos de cambio de las monedas de las posiciones que no están en euros.
        effect(() => {
            const pendientes = [...new Set(this.inversiones.inversionesConPrecio().map((p) => (p.moneda || 'EUR').toUpperCase()))].filter((m) => !(m in untracked(this.cambios)));
            for (const moneda of pendientes) {
                this.cambios.update((c) => ({ ...c, [moneda]: NaN })); // marcada como pedida
                firstValueFrom(this.marketData.getCotizacion(`${moneda}EUR=X`))
                    .then((cot) => this.cambios.update((c) => ({ ...c, [moneda]: cot?.precioActual ?? NaN })))
                    .catch(() => undefined);
            }
        });
    }

    refrescar(): void {
        this.dashboardStore.refresh();
        this.bandeja.cargar(true);
        // Lo que otras pantallas (presupuestos, notificaciones) calculan en el cliente también se renueva.
        this.planificacion.invalidar();
        const f = this.fechas();
        if (f && this.periodo() !== 'mes') this.cargarOtroPeriodo(f);
    }

    private cargarOtroPeriodo([desde, hasta]: [Date, Date]): void {
        const peticion = ++this.peticionPeriodo;
        this.filasOtroPeriodo.set(null);
        firstValueFrom(this.dashboardService.getGastosCategoria(fechaIsoLocal(desde), fechaIsoLocal(hasta)))
            .then((filas) => peticion === this.peticionPeriodo && this.filasOtroPeriodo.set(filas))
            .catch(() => peticion === this.peticionPeriodo && this.filasOtroPeriodo.set([]));
    }

    // ── KPIs ─────────────────────────────────────────────────────────────────

    /** Flujo previsto del mes y cuánto se puede gastar al día sin cerrar en negativo. */
    margen = computed(() => {
        const r = this.dashboardStore.resumen();
        const p = this.prevision();
        if (!r || !p) return null;
        const prov = this.provMes();
        const total = r.ingresosMesActual + prov.ingresos + p.ingresosPrevistos - r.gastosMesActual - prov.gastos - p.gastosPrevistos;
        const dias = r.diasRestantesMes;
        return { total, dias, porDia: dias > 0 ? total / dias : 0 };
    });

    /** Tasa de ahorro del mes y media de los 6 meses (sobre la suma, no la media de porcentajes). */
    tasaAhorro = computed(() => {
        const r = this.dashboardStore.resumen();
        const historico = r?.historicoUltimos6Meses ?? [];
        const ingresos6 = historico.reduce((t, h) => t + h.totalIngresos, 0);
        const balance6 = historico.reduce((t, h) => t + h.balance, 0);
        return {
            mes: r && r.ingresosMesActual + this.provMes().ingresos > 0
                ? (r.balanceMesActual + this.provMes().ingresos - this.provMes().gastos) / (r.ingresosMesActual + this.provMes().ingresos)
                : null,
            media: ingresos6 > 0 ? balance6 / ingresos6 : null
        };
    });

    /** Meses de gasto cubiertos por el saldo de las cuentas. */
    colchon = computed(() => {
        const r = this.dashboardStore.resumen();
        if (!r) return null;
        const mesActual = this.hoy.getMonth() + 1;
        // Meses completos del histórico (el actual va a medias y bajaría la media).
        const completos = r.historicoUltimos6Meses.filter((h) => !(h.mes === mesActual && h.anio === this.hoy.getFullYear()) && h.totalGastos > 0);
        const gastoMedio = completos.length ? completos.reduce((t, h) => t + h.totalGastos, 0) / completos.length : 0;
        if (gastoMedio <= 0) return null;
        return { meses: Math.max(0, r.balanceTotal) / gastoMedio, gastoMedio };
    });

    /** Cuentas + inversiones convertidas a EUR. Sin tipo de cambio todavía, solo cuenta lo que ya está en euros. */
    patrimonio = computed(() => {
        const cuentas = this.dashboardStore.resumen()?.balanceTotal ?? 0;
        const posiciones = this.inversiones.inversionesConPrecio().filter((p) => p.valorActual != null);
        if (!posiciones.length) return { total: cuentas, inversiones: null as number | null };
        const cambios = this.cambios();
        let inversiones = 0;
        for (const p of posiciones) {
            const tasa = cambios[(p.moneda || 'EUR').toUpperCase()];
            if (!Number.isFinite(tasa)) return { total: cuentas, inversiones: null };
            inversiones += (p.valorActual ?? 0) * tasa;
        }
        return { total: cuentas + inversiones, inversiones };
    });

    conLimite = computed(() => (this.presupuestos() ?? []).filter((e) => e.limite != null).length);
    enRiesgo = computed(() =>
        (this.presupuestos() ?? [])
            .filter((e) => e.nivel === 'aviso' || e.nivel === 'superado')
            .sort((a, b) => (b.porcentaje ?? 0) - (a.porcentaje ?? 0))
            .slice(0, MAX_FILAS)
    );
    totalProximos = computed(() => (this.proximos() ?? []).filter((m) => m.tipo === 'gasto').reduce((t, m) => t + m.importe, 0));

    /** Un solo gráfico: barras de ingresos y gastos + línea de tasa de ahorro (eje derecho). */
    tendencia = computed(() => {
        const historico = this.dashboardStore.resumen()?.historicoUltimos6Meses ?? [];
        if (!historico.length) return null;
        const estilo = getComputedStyle(document.documentElement);
        const verde = estilo.getPropertyValue('--p-green-500').trim() || '#22c55e';
        const rojo = estilo.getPropertyValue('--p-red-400').trim() || '#f87171';
        const primario = estilo.getPropertyValue('--p-primary-color').trim() || '#10b981';
        this.layout.layoutConfig(); // recalcula colores al cambiar de tema
        return {
            labels: historico.map((h) => `${h.mesNombre.slice(0, 3)} ${String(h.anio).slice(2)}`),
            datasets: [
                { type: 'line', label: 'Tasa de ahorro', data: historico.map((h) => (h.totalIngresos > 0 ? Math.round((h.balance / h.totalIngresos) * 100) : null)), yAxisID: 'tasa', borderColor: primario, backgroundColor: primario, tension: 0.35, pointRadius: 3, borderWidth: 2, order: 0 },
                { type: 'bar', label: 'Ingresos', data: historico.map((h) => h.totalIngresos), backgroundColor: verde, borderRadius: 6, maxBarThickness: 28, order: 1 },
                { type: 'bar', label: 'Gastos', data: historico.map((h) => h.totalGastos), backgroundColor: rojo, borderRadius: 6, maxBarThickness: 28, order: 1 }
            ]
        };
    });

    readonly opcionesTendencia = {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
            legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8 } },
            tooltip: {
                callbacks: {
                    label: (ctx: { dataset: { label: string; yAxisID?: string }; parsed: { y: number } }) =>
                        ctx.dataset.yAxisID === 'tasa' ? ` ${ctx.dataset.label}: ${ctx.parsed.y} %` : ` ${ctx.dataset.label}: ${ctx.parsed.y.toLocaleString('es-ES', { maximumFractionDigits: 0 })} €`
                }
            }
        },
        scales: {
            x: { grid: { display: false } },
            y: { beginAtZero: true, grid: { color: 'rgba(148, 163, 184, 0.15)' }, ticks: { callback: (v: number) => `${(v / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })}k` } },
            tasa: { position: 'right', grid: { display: false }, ticks: { callback: (v: number) => `${v} %` } }
        }
    };

    /** Columnas que ocupa cada panel en pantallas grandes (clases literales para que Tailwind las genere). */
    claseAncho(id: IdPanel): string {
        const ancho = PANELES.find((p) => p.id === id)?.ancho ?? 1;
        return ancho === 3 ? 'lg:col-span-3' : ancho === 2 ? 'lg:col-span-2' : 'lg:col-span-1';
    }

    barra(e: EstadoPresupuesto): number {
        return Math.min(100, Math.round((e.porcentaje ?? 0) * 100));
    }

    progresoObjetivo(o: { importeAhorrado: number; importeObjetivo: number }): number {
        return Math.max(0, Math.min(100, Math.round((o.importeAhorrado / o.importeObjetivo) * 100)));
    }
}
