import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, effect, input, untracked, viewChild } from '@angular/core';
import { Chart, ChartConfiguration } from 'chart.js/auto';

/** Separación mínima entre puntos añadidos en vivo (evita una línea con miles de puntos). */
const INTERVALO_PUNTO_VIVO_MS = 10_000;
const MAX_PUNTOS_VIVOS = 600;

/**
 * Gráfica de línea del portfolio que se actualiza en sitio (sin recrearse) con cada precio en vivo.
 * - Siempre: el último punto sigue al valor actual del portfolio.
 * - Con `extenderEnVivo` (período 1D): cada ~10 s añade un punto nuevo, así la línea "crece" como en un bróker.
 * p-chart no sirve aquí porque destruye y vuelve a crear el gráfico en cada cambio de datos.
 */
@Component({
    selector: 'app-portfolio-live-chart',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `<div class="relative" [style.height.px]="altura()"><canvas #lienzo role="img" aria-label="Evolución del valor del portfolio"></canvas></div>`
})
export class PortfolioLiveChartComponent implements OnDestroy {
    readonly labels = input.required<string[]>();
    readonly values = input.required<number[]>();
    /** Valor actual del portfolio (precios en tiempo real). */
    readonly valorVivo = input<number | null>(null);
    readonly extenderEnVivo = input(false);
    readonly positivo = input(true);
    readonly altura = input(180);

    private readonly lienzo = viewChild.required<ElementRef<HTMLCanvasElement>>('lienzo');
    private chart: Chart<'line'> | null = null;
    private ultimoPuntoVivo = 0;

    constructor() {
        // Histórico nuevo (cambio de período o recarga): se reemplazan todos los datos.
        effect(() => {
            const labels = this.labels();
            const values = this.values();
            untracked(() => this.pintarHistorico(labels, values));
        });

        // El color sigue al signo del cambio sin tocar los datos (no se pierden los puntos en vivo).
        effect(() => {
            const color = this.positivo() ? '#22c55e' : '#ef4444';
            untracked(() => this.aplicarColor(color));
        });

        // Cada precio en vivo mueve (o añade) el último punto.
        effect(() => {
            const valor = this.valorVivo();
            if (valor == null || !Number.isFinite(valor)) return;
            untracked(() => this.aplicarValorVivo(valor));
        });
    }

    ngOnDestroy(): void {
        this.chart?.destroy();
    }

    private pintarHistorico(labels: string[], values: number[]): void {
        this.ultimoPuntoVivo = Date.now();
        if (!this.chart) {
            this.chart = new Chart(this.lienzo().nativeElement, this.configuracion());
            this.aplicarColor(this.positivo() ? '#22c55e' : '#ef4444', false);
        }
        this.chart.data.labels = [...labels];
        this.chart.data.datasets[0].data = [...values];
        this.chart.update();
    }

    private aplicarColor(color: string, actualizar = true): void {
        if (!this.chart) return;
        const dataset = this.chart.data.datasets[0];
        if (dataset.borderColor === color) return;
        dataset.borderColor = color;
        dataset.pointBackgroundColor = color;
        dataset.backgroundColor = (ctx) => {
            const { chartArea, ctx: c } = ctx.chart;
            if (!chartArea) return color + '20';
            const g = c.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
            g.addColorStop(0, color + '40');
            g.addColorStop(1, color + '00');
            return g;
        };
        if (actualizar) this.chart.update();
    }

    private aplicarValorVivo(valor: number): void {
        const chart = this.chart;
        const datos = chart?.data.datasets[0].data as number[] | undefined;
        if (!chart || !datos?.length) return;

        const ahora = Date.now();
        if (this.extenderEnVivo() && ahora - this.ultimoPuntoVivo >= INTERVALO_PUNTO_VIVO_MS) {
            this.ultimoPuntoVivo = ahora;
            (chart.data.labels as string[]).push(new Date(ahora).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }));
            datos.push(valor);
            if (datos.length > MAX_PUNTOS_VIVOS) {
                datos.shift();
                (chart.data.labels as string[]).shift();
            }
        } else {
            datos[datos.length - 1] = valor;
        }
        chart.update();
    }

    private configuracion(): ChartConfiguration<'line'> {
        return {
            type: 'line',
            data: {
                labels: [],
                datasets: [
                    {
                        data: [],
                        borderWidth: 2,
                        tension: 0.3,
                        fill: true,
                        // Solo se marca el último punto: es el "ahora" del portfolio.
                        pointRadius: (ctx) => (ctx.dataIndex === ctx.dataset.data.length - 1 ? 4 : 0),
                        pointHoverRadius: 5,
                        pointBorderWidth: 0
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                animation: { duration: 400, easing: 'easeOutCubic' },
                interaction: { mode: 'index', intersect: false },
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        displayColors: false,
                        callbacks: {
                            label: (ctx) => (ctx.parsed.y ?? 0).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
                        }
                    }
                },
                scales: {
                    x: { grid: { display: false }, border: { display: false }, ticks: { maxTicksLimit: 6, maxRotation: 0, font: { size: 11 } } },
                    y: {
                        position: 'right',
                        grace: '5%',
                        border: { display: false },
                        grid: { color: 'rgba(148, 163, 184, 0.12)' },
                        ticks: { maxTicksLimit: 4, font: { size: 11 }, callback: (v) => Number(v).toLocaleString('es-ES', { maximumFractionDigits: 0 }) }
                    }
                }
            }
        };
    }
}
