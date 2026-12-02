import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { PanelSkeletonComponent } from '@/shared/components/panel-skeleton.component';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { ChartModule } from 'primeng/chart';
import { SelectButtonModule } from 'primeng/selectbutton';
import { TooltipModule } from 'primeng/tooltip';
import { PlanificacionService } from '@/core/services/planificacion.service';
import { LayoutService } from '@/layout/service/layout.service';
import { HideAmountPipe } from '@/shared/pipes/hide-amount.pipe';
import { ProyeccionCuenta } from '@/shared/utils/prevision-saldo.util';

// Paleta categórica validada (orden fijo) para claro y oscuro; más de 8 cuentas solo salen en la tabla.
const SERIES_CLARO = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948'];
const SERIES_OSCURO = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#0ca30c', '#9085e9', '#e66767'];
const MAX_SERIES = 8;

/** Saldo previsto de cada cuenta con lo programado (gastos, ingresos, traspasos e intereses). */
@Component({
    selector: 'app-prevision-saldo',
    standalone: true,
    imports: [PanelSkeletonComponent, CommonModule, FormsModule, ButtonModule, ChartModule, SelectButtonModule, TooltipModule, HideAmountPipe],
    changeDetection: ChangeDetectionStrategy.OnPush,
    styles: [
        `
            .kash-prev-table {
                width: 100%;
                border-collapse: collapse;
                font-size: 0.875rem;
                font-variant-numeric: tabular-nums;
            }
            .kash-prev-table th {
                text-align: left;
                font-weight: 500;
                font-size: 0.75rem;
                color: var(--text-color-secondary);
                padding: 0.4rem 0.5rem;
                border-bottom: 1px solid var(--surface-border);
                white-space: nowrap;
            }
            .kash-prev-table td {
                padding: 0.5rem;
                border-bottom: 1px solid var(--surface-border);
            }
            .kash-prev-table .num {
                text-align: right;
                white-space: nowrap;
            }
            .kash-prev-table tbody tr {
                cursor: pointer;
            }
            .kash-prev-table tbody tr:hover td {
                background: var(--surface-hover);
            }
            .kash-prev-table tr.activa td {
                background: color-mix(in srgb, var(--primary-color) 10%, transparent);
            }
            .kash-prev-swatch {
                display: inline-block;
                width: 0.65rem;
                height: 0.65rem;
                border-radius: 3px;
                margin-right: 0.5rem;
                flex-shrink: 0;
            }
        `
    ],
    template: `
        <div class="border-1 surface-border border-round-lg p-4 mb-6">
            <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div class="flex flex-col">
                    <span class="font-semibold"><i class="pi pi-chart-line text-primary mr-2"></i>Previsión de saldo</span>
                    <span class="text-500 text-sm">Con lo programado: gastos, ingresos, traspasos e intereses. No incluye gastos sueltos.</span>
                </div>
                <p-selectbutton [options]="horizontes" [ngModel]="dias()" (ngModelChange)="dias.set($event)" optionLabel="label" optionValue="value" [allowEmpty]="false" size="small" />
            </div>

            @if (cargando() && !proyeccion().length) {
                <app-panel-skeleton tipo="grafico" altura="240px" etiqueta="Calculando la previsión" />
                <app-panel-skeleton tipo="tabla" [filas]="3" class="block mt-3" />
            } @else if (!proyeccion().length) {
                <span class="text-500 text-sm">No hay cuentas que proyectar.</span>
            } @else {
                @if (enRiesgo().length) {
                    <div class="flex items-start gap-2 p-3 mb-3 border-round" style="background: color-mix(in srgb, var(--p-red-500) 10%, transparent)" role="alert">
                        <i class="pi pi-exclamation-triangle text-red-500 mt-1"></i>
                        <span class="text-sm">
                            @for (c of enRiesgo(); track c.cuentaId; let ultimo = $last) {
                                <strong>{{ c.nombre }}</strong> se quedaría en negativo el {{ c.primerNegativo | date: 'd MMM' }}@if (!ultimo) {; }
                            }
                            . Revisa los cargos programados o planifica un traspaso.
                        </span>
                    </div>
                }

                <div style="position: relative; height: 240px">
                    <p-chart type="line" [data]="grafico()" [options]="opciones()" height="240px" />
                </div>

                <div class="overflow-x-auto mt-3">
                    <table class="kash-prev-table">
                        <thead>
                            <tr>
                                <th>Cuenta</th>
                                <th class="num">Hoy</th>
                                <th class="num">Mínimo</th>
                                <th class="num">En {{ dias() }} días</th>
                                <th>Estado</th>
                            </tr>
                        </thead>
                        <tbody>
                            @for (c of proyeccion(); track c.cuentaId; let i = $index) {
                                <tr [class.activa]="seleccion() === c.cuentaId" (click)="seleccion.set(seleccion() === c.cuentaId ? null : c.cuentaId)">
                                    <td>
                                        <span class="flex items-center min-w-0">
                                            <span class="kash-prev-swatch" [style.background]="i < maxSeries ? color(i) : 'transparent'"></span>
                                            <span class="truncate">{{ c.nombre }}</span>
                                        </span>
                                    </td>
                                    <td class="num">{{ c.saldoActual | hideAmount: 'currency' }}</td>
                                    <td class="num" [class.text-red-500]="c.minimo < 0">{{ c.minimo | hideAmount: 'currency' }} <span class="text-500 text-xs">{{ c.fechaMinimo | date: 'd MMM' }}</span></td>
                                    <td class="num font-semibold" [class.text-red-500]="c.saldoFinal < 0">{{ c.saldoFinal | hideAmount: 'currency' }}</td>
                                    <td class="whitespace-nowrap">
                                        @if (c.primerNegativo) {
                                            <span class="text-red-500"><i class="pi pi-exclamation-triangle text-xs"></i> Negativo el {{ c.primerNegativo | date: 'd MMM' }}</span>
                                        } @else {
                                            <span class="text-green-600"><i class="pi pi-check-circle text-xs"></i> Bien</span>
                                        }
                                    </td>
                                </tr>
                                @if (seleccion() === c.cuentaId) {
                                    <tr>
                                        <td colspan="5" style="cursor: default; background: var(--surface-ground)">
                                            @for (m of c.movimientos; track $index) {
                                                <div class="flex justify-between gap-3 text-sm py-1">
                                                    <span class="text-500 whitespace-nowrap">{{ m.fecha | date: 'EEE d MMM' }}</span>
                                                    <span class="flex-1 truncate">{{ m.concepto }}</span>
                                                    <span class="whitespace-nowrap" [class.text-green-600]="m.importe > 0">{{ m.importe > 0 ? '+' : '−' }} {{ (m.importe < 0 ? -m.importe : m.importe) | hideAmount: 'currency' }}</span>
                                                </div>
                                            } @empty {
                                                <span class="text-500 text-sm">Nada programado en este periodo.</span>
                                            }
                                        </td>
                                    </tr>
                                }
                            }
                        </tbody>
                    </table>
                </div>
            }
        </div>
    `
})
export class PrevisionSaldoComponent {
    private readonly planificacion = inject(PlanificacionService);
    private readonly layout = inject(LayoutService);

    /** Al cambiar (tras crear/editar cuentas) se recalcula. */
    readonly refresco = input(0);

    readonly maxSeries = MAX_SERIES;
    readonly horizontes = [
        { label: '30 días', value: 30 },
        { label: '60 días', value: 60 },
        { label: '90 días', value: 90 }
    ];
    readonly dias = signal(30);
    readonly proyeccion = signal<ProyeccionCuenta[]>([]);
    readonly cargando = signal(false);
    readonly seleccion = signal<string | null>(null);

    readonly enRiesgo = computed(() => this.proyeccion().filter((c) => c.primerNegativo));

    private peticion = 0;

    constructor() {
        effect(() => {
            const dias = this.dias();
            this.refresco();
            untracked(() => this.cargar(dias));
        });
    }

    private async cargar(dias: number): Promise<void> {
        const id = ++this.peticion;
        this.cargando.set(true);
        try {
            const datos = await this.planificacion.previsionSaldos(dias);
            if (id === this.peticion) this.proyeccion.set(datos.sort((a, b) => b.saldoActual - a.saldoActual));
        } catch {
            if (id === this.peticion) this.proyeccion.set([]);
        } finally {
            if (id === this.peticion) this.cargando.set(false);
        }
    }

    color(indice: number): string {
        return (this.layout.isDarkTheme() ? SERIES_OSCURO : SERIES_CLARO)[indice];
    }

    readonly grafico = computed(() => {
        const datos = this.proyeccion();
        const hoy = new Date();
        const n = datos[0]?.serie.length ?? 0;
        const etiquetas = Array.from({ length: n }, (_, d) => new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + d).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }));
        const superficie = this.layout.isDarkTheme() ? '#1a1a19' : '#ffffff';
        return {
            labels: etiquetas,
            datasets: datos.slice(0, MAX_SERIES).map((c, i) => ({
                label: c.nombre,
                data: c.serie,
                borderColor: this.color(i),
                backgroundColor: this.color(i),
                borderWidth: 2,
                stepped: true,
                pointRadius: 0,
                pointHoverRadius: 5,
                pointHoverBorderColor: superficie,
                pointHoverBorderWidth: 2
            }))
        };
    });

    readonly opciones = computed(() => {
        const oscuro = this.layout.isDarkTheme();
        const oculto = this.layout.isAmountsHidden();
        const texto = oscuro ? '#c3c2b7' : '#52514e';
        const rejilla = oscuro ? 'rgba(195, 194, 183, 0.12)' : 'rgba(82, 81, 78, 0.12)';
        const cero = oscuro ? 'rgba(240, 239, 236, 0.55)' : 'rgba(11, 11, 11, 0.45)';
        const euros = (v: number, compacto = false) => {
            if (oculto) return '**** €';
            if (compacto && Math.abs(v) >= 1000) return `${(v / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })}k €`;
            return `${v.toLocaleString('es-ES', { maximumFractionDigits: 0 })} €`;
        };
        return {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
                legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8, color: texto } },
                tooltip: { callbacks: { label: (ctx: { dataset: { label: string }; parsed: { y: number } }) => ` ${ctx.dataset.label}: ${euros(ctx.parsed.y)}` } }
            },
            scales: {
                x: { grid: { display: false }, ticks: { color: texto, maxTicksLimit: 7, maxRotation: 0 } },
                y: {
                    border: { display: false },
                    // La línea del cero, más marcada: es la referencia para ver si una cuenta queda en negativo.
                    grid: { color: (ctx: { tick?: { value: number } }) => (ctx.tick?.value === 0 ? cero : rejilla) },
                    ticks: { color: texto, maxTicksLimit: 6, callback: (v: number) => euros(v, true) }
                }
            }
        };
    });
}
