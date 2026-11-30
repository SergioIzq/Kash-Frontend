import { Component, inject, ChangeDetectionStrategy, computed, effect, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { TooltipModule } from 'primeng/tooltip';
import { ChartModule } from 'primeng/chart';
import { firstValueFrom } from 'rxjs';
import { DashboardStore } from '../stores/dashboard.store';
import { BasePageComponent, BasePageTemplateComponent } from '@sergioizq/ngx-crud-ui';
import { HideAmountPipe } from '../../../shared/pipes/hide-amount.pipe';
import { EstadoPresupuesto, MovimientoPrevisto, PlanificacionService, PrevisionMes, ResumenMensual } from '@/core/services/planificacion.service';
import { ObjetivoAhorro, ObjetivoService } from '@/core/services/api/objetivo.service';
import { InversionesStore } from '@/features/inversiones/stores/inversiones.store';
import { MarketDataService } from '@/features/inversiones/services/market-data.service';
import { LayoutService } from '@/layout/service/layout.service';

const MAX_FILAS = 5;

/**
 * Dashboard orientado al día a día: pocos KPIs accionables arriba (margen del mes, ritmo de gasto,
 * tasa de ahorro, colchón y patrimonio), después lo que requiere atención (presupuestos en riesgo,
 * próximos cargos) y un único gráfico de tendencia.
 */
@Component({
    selector: 'app-dashboard-page',
    standalone: true,
    imports: [CommonModule, RouterModule, ButtonModule, TooltipModule, ChartModule, BasePageTemplateComponent, HideAmountPipe],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <ngxc-base-page-template [loading]="dashboardStore.loading() && !dashboardStore.hasData()" [skeletonType]="'card'">
            @if (dashboardStore.resumen(); as r) {
                <!-- Cabecera compacta -->
                <div class="flex items-center justify-between gap-3 mb-4">
                    <div>
                        <h1 class="text-900 font-bold text-2xl m-0">Resumen</h1>
                        <span class="text-500 text-sm">{{ hoy | date: "EEEE d 'de' MMMM" | titlecase }} · quedan {{ r.diasRestantesMes }} días de mes</span>
                    </div>
                    <p-button icon="pi pi-refresh" severity="secondary" [text]="true" [rounded]="true" ariaLabel="Actualizar" pTooltip="Actualizar" [loading]="dashboardStore.loading()" (onClick)="refrescar()" />
                </div>

                <!-- Alertas: una franja por alerta, sin tarjetas grandes -->
                @for (alerta of r.alertas; track alerta.titulo) {
                    <div class="kash-alert mb-2" [attr.data-tipo]="alerta.tipo">
                        <span>{{ alerta.icono || '⚠️' }}</span>
                        <strong>{{ alerta.titulo }}</strong>
                        <span class="text-600">{{ alerta.mensaje }}</span>
                    </div>
                }

                <!-- ── KPIs ───────────────────────────────────────────── -->
                <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3 mb-4 mt-3">
                    <!-- Margen del mes -->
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
                            </span>
                        } @else {
                            <span class="kash-dash-kpi-value text-400">…</span>
                        }
                    </div>

                    <!-- Ritmo de gasto -->
                    <div class="kash-dash-kpi">
                        <span class="kash-dash-kpi-label" pTooltip="Gastado este mes frente a la media de los mismos días de los 3 meses anteriores" tooltipPosition="top">Ritmo de gasto <i class="pi pi-info-circle"></i></span>
                        <span class="kash-dash-kpi-value">{{ r.gastosMesActual | hideAmount: 'currency':undefined:'1.0-0' }}</span>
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

                    <!-- Tasa de ahorro -->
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

                    <!-- Colchón de emergencia -->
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

                    <!-- Patrimonio neto -->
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
                </div>

                <!-- ── Requiere atención ──────────────────────────────── -->
                <div class="grid grid-cols-1 lg:grid-cols-3 gap-3 mb-4">
                    <div class="card kash-dash-panel">
                        <div class="kash-dash-panel-head">
                            <span><i class="pi pi-chart-bar"></i> Presupuestos en riesgo</span>
                            <a routerLink="/presupuestos" class="text-primary text-sm">Ver todos</a>
                        </div>
                        @if (presupuestos() === null) {
                            <span class="text-500 text-sm">Cargando…</span>
                        } @else if (enRiesgo().length) {
                            @for (e of enRiesgo(); track e.categoriaId) {
                                <div class="mb-3">
                                    <div class="flex justify-between text-sm mb-1">
                                        <span class="font-medium">{{ e.categoriaNombre }}</span>
                                        <span [class.text-red-500]="e.nivel === 'superado'" [class.text-orange-500]="e.nivel === 'aviso'">{{ e.gastado | hideAmount: 'currency':undefined:'1.0-0' }} / {{ e.limite | hideAmount: 'currency':undefined:'1.0-0' }}</span>
                                    </div>
                                    <div class="kash-bar"><div [style.width.%]="barra(e)" [attr.data-nivel]="e.nivel"></div></div>
                                </div>
                            }
                        } @else if (conLimite() > 0) {
                            <div class="kash-dash-ok"><i class="pi pi-check-circle"></i> Los {{ conLimite() }} presupuestos van dentro del límite</div>
                        } @else {
                            <div class="text-500 text-sm flex flex-col gap-2 items-start">
                                Sin límites mensuales definidos.
                                <p-button label="Poner un presupuesto" icon="pi pi-plus" size="small" [outlined]="true" routerLink="/presupuestos" />
                            </div>
                        }
                    </div>

                    <div class="card kash-dash-panel">
                        <div class="kash-dash-panel-head">
                            <span><i class="pi pi-calendar-clock"></i> Próximos 7 días</span>
                            @if (proximos()?.length) {
                                <span class="text-sm text-red-500 font-semibold">− {{ totalProximos() | hideAmount: 'currency':undefined:'1.0-0' }}</span>
                            }
                        </div>
                        @if (proximos() === null) {
                            <span class="text-500 text-sm">Cargando…</span>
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

                    <div class="card kash-dash-panel">
                        <div class="kash-dash-panel-head">
                            <span><i class="pi pi-flag"></i> Objetivos de ahorro</span>
                            <a routerLink="/objetivos" class="text-primary text-sm">Ver todos</a>
                        </div>
                        @for (o of objetivos(); track o.id) {
                            <div class="mb-3">
                                <div class="flex justify-between text-sm mb-1">
                                    <span class="font-medium truncate">{{ o.nombre }}</span>
                                    <span class="text-600">{{ progresoObjetivo(o) }} %</span>
                                </div>
                                <div class="kash-bar"><div [style.width.%]="progresoObjetivo(o)" data-nivel="ok"></div></div>
                                <span class="text-xs text-500">{{ o.importeAhorrado | hideAmount: 'currency':undefined:'1.0-0' }} de {{ o.importeObjetivo | hideAmount: 'currency':undefined:'1.0-0' }}</span>
                            </div>
                        } @empty {
                            <div class="text-500 text-sm flex flex-col gap-2 items-start">
                                Sin objetivos en marcha.
                                <p-button label="Crear objetivo" icon="pi pi-plus" size="small" [outlined]="true" routerLink="/objetivos" />
                            </div>
                        }
                    </div>
                </div>

                <!-- ── Tendencia 6 meses ──────────────────────────────── -->
                @if (tendencia(); as t) {
                    <div class="mb-4">
                        <div class="card kash-dash-panel">
                            <div class="kash-dash-panel-head">
                                <span><i class="pi pi-chart-line"></i> Últimos 6 meses</span>
                                <span class="text-sm text-500">Ingresos, gastos y tasa de ahorro</span>
                            </div>
                            <div style="height: 260px">
                                <p-chart type="bar" [data]="t" [options]="opcionesTendencia" height="260px" />
                            </div>
                        </div>
                    </div>
                }

                <!-- ── Movimientos y cuentas ──────────────────────────── -->
                <div class="grid grid-cols-1 lg:grid-cols-3 gap-3 mb-4">
                    <div class="card kash-dash-panel lg:col-span-2">
                        <div class="kash-dash-panel-head">
                            <span><i class="pi pi-list"></i> Últimos movimientos</span>
                            <a routerLink="/gastos" class="text-primary text-sm">Ver gastos</a>
                        </div>
                        @for (m of r.ultimosMovimientos.slice(0, maxFilas); track m.id) {
                            <div class="kash-dash-row">
                                <span class="kash-list-icon" [class.kash-list-icon-ingreso]="m.tipo === 'Ingreso'" [class.kash-list-icon-gasto]="m.tipo !== 'Ingreso'">
                                    <i class="pi" [class.pi-arrow-down-left]="m.tipo === 'Ingreso'" [class.pi-arrow-up-right]="m.tipo !== 'Ingreso'"></i>
                                </span>
                                <span class="flex-1 min-w-0">
                                    <span class="block font-medium text-900 truncate">{{ m.concepto }}</span>
                                    <span class="block text-xs text-500 truncate">{{ m.fecha | date: 'd MMM' }} · {{ m.categoria }} · {{ m.cuenta }}</span>
                                </span>
                                <span class="font-semibold whitespace-nowrap" [class.text-green-600]="m.tipo === 'Ingreso'" [class.text-red-500]="m.tipo !== 'Ingreso'">{{ m.tipo === 'Ingreso' ? '+' : '−' }} {{ m.importe | hideAmount: 'currency' }}</span>
                            </div>
                        } @empty {
                            <span class="text-500 text-sm">No hay movimientos recientes</span>
                        }
                    </div>

                    <div class="card kash-dash-panel">
                        <div class="kash-dash-panel-head">
                            <span><i class="pi pi-wallet"></i> Cuentas</span>
                            <a routerLink="/cuentas" class="text-primary text-sm">Gestionar</a>
                        </div>
                        @for (c of r.cuentas; track c.id) {
                            <div class="kash-dash-row">
                                <span class="flex-1 truncate">{{ c.nombre }}</span>
                                <span class="font-semibold whitespace-nowrap" [class.text-red-500]="c.saldo < 0">{{ c.saldo | hideAmount: 'currency' }}</span>
                            </div>
                        }
                    </div>
                </div>
            }
        </ngxc-base-page-template>
    `
})
export class DashboardPage extends BasePageComponent {
    readonly dashboardStore = inject(DashboardStore);
    readonly inversiones = inject(InversionesStore);
    private readonly planificacion = inject(PlanificacionService);
    private readonly objetivoService = inject(ObjetivoService);
    private readonly marketData = inject(MarketDataService);
    private readonly layout = inject(LayoutService);

    protected override loadingSignal = this.dashboardStore.loading;
    protected override skeletonType = 'card' as const;

    readonly hoy = new Date();
    readonly maxFilas = MAX_FILAS;

    // ── Datos de planificación (cálculo en cliente con endpoints existentes) ──
    prevision = signal<PrevisionMes | null>(null);
    ritmo = signal<ResumenMensual | null>(null);
    presupuestos = signal<EstadoPresupuesto[] | null>(null);
    proximos = signal<MovimientoPrevisto[] | null>(null);
    objetivos = signal<ObjetivoAhorro[]>([]);
    /** Tipos de cambio a EUR por moneda (USD → 0,92…) para sumar inversiones a las cuentas. */
    private cambios = signal<Record<string, number>>({ EUR: 1 });

    constructor() {
        super();
        this.cargarPlanificacion();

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
        this.planificacion.invalidar();
        this.cargarPlanificacion();
    }

    private cargarPlanificacion(): void {
        this.planificacion.previsionFinDeMes().then((p) => this.prevision.set(p)).catch(() => undefined);
        this.planificacion.resumenMensual().then((r) => this.ritmo.set(r)).catch(() => undefined);
        this.planificacion.resumenPresupuestos().then((p) => this.presupuestos.set(p)).catch(() => this.presupuestos.set([]));
        this.planificacion.proximosProgramados(7).then((p) => this.proximos.set(p)).catch(() => this.proximos.set([]));
        firstValueFrom(this.objetivoService.getAll())
            .then((lista) => this.objetivos.set(lista.filter((o) => o.importeAhorrado < o.importeObjetivo).slice(0, 3)))
            .catch(() => this.objetivos.set([]));
    }

    // ── KPIs ─────────────────────────────────────────────────────────────────

    /** Flujo previsto del mes y cuánto se puede gastar al día sin cerrar en negativo. */
    margen = computed(() => {
        const r = this.dashboardStore.resumen();
        const p = this.prevision();
        if (!r || !p) return null;
        const total = r.ingresosMesActual + p.ingresosPrevistos - r.gastosMesActual - p.gastosPrevistos;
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
            mes: r && r.ingresosMesActual > 0 ? r.balanceMesActual / r.ingresosMesActual : null,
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
        const gastoMedio = completos.length
            ? completos.reduce((t, h) => t + h.totalGastos, 0) / completos.length
            : (r.presupuestoAnual[0]?.promedioMensualNecesario ?? 0);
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

    barra(e: EstadoPresupuesto): number {
        return Math.min(100, Math.round((e.porcentaje ?? 0) * 100));
    }

    progresoObjetivo(o: ObjetivoAhorro): number {
        return Math.min(100, Math.round((o.importeAhorrado / o.importeObjetivo) * 100));
    }
}
