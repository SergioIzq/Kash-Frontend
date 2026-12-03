import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { paramsMovimientos, rangoMes } from '@/shared/utils/enlace-movimientos.util';
import { RouterModule } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { EmptyStateComponent } from '@/shared/components/empty-state.component';
import { TooltipModule } from 'primeng/tooltip';
import { BasePageTemplateComponent } from '@sergioizq/ngx-crud-ui';
import { GastoService } from '@/core/services/api/gasto.service';
import { IngresoService } from '@/core/services/api/ingreso.service';
import { PresupuestoCategoria, PresupuestoService } from '@/core/services/api/presupuesto.service';
import { HideAmountPipe } from '@/shared/pipes/hide-amount.pipe';
import { AvisoService } from '@/core/services/aviso.service';
import { LayoutService } from '@/layout/service/layout.service';

const euros = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
import { fechaIsoLocal } from '@/shared/utils/prevision.util';
import { MovimientoAnalisis, SIN_CATEGORIA, claveMes, porCategoria, sinInversiones, sumar, variacion } from '@/features/analisis/analisis.util';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
/** Meses previos con los que se calcula "lo normal" de cada categoría. */
const MESES_MEDIA = 3;
const TOP_CATEGORIAS = 5;

interface Datos {
    gastos: MovimientoAnalisis[];
    ingresos: MovimientoAnalisis[];
    presupuestos: PresupuestoCategoria[];
}

interface FilaPresupuesto {
    categoria: string;
    limite: number;
    gastado: number;
    cumplido: boolean;
}

/** "Tu mes en cifras": cierre de un mes con lo más relevante para leer de un vistazo. */
@Component({
    selector: 'app-resumen-mensual-page',
    standalone: true,
    imports: [CommonModule, RouterModule, ButtonModule, MessageModule, EmptyStateComponent, TooltipModule, BasePageTemplateComponent, HideAmountPipe],
    changeDetection: ChangeDetectionStrategy.OnPush,
    styles: [
        `
            .kash-rm-hero {
                padding: 1.5rem;
                border-radius: var(--content-border-radius, 12px);
                background: color-mix(in srgb, var(--primary-color) 10%, var(--surface-card));
                border: 1px solid color-mix(in srgb, var(--primary-color) 25%, var(--surface-border));
            }
            .kash-rm-hero-cifra {
                font-size: clamp(2rem, 6vw, 3rem);
                font-weight: 800;
                letter-spacing: -0.02em;
                line-height: 1.1;
                font-variant-numeric: tabular-nums;
            }
            .kash-rm-fila {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 0.75rem;
                padding: 0.55rem 0;
                border-bottom: 1px solid var(--surface-border);
                font-size: 0.9rem;
            }
            .kash-rm-fila:last-child {
                border-bottom: 0;
            }
            @media print {
                :host ::ng-deep .kash-rm-no-print {
                    display: none !important;
                }
            }
        `
    ],
    template: `
        <ngxc-base-page-template [loading]="datos() === null && !error()" [skeletonType]="'card'">
            <!-- ── Navegación de mes ─────────────────────────────── -->
            <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div class="flex items-center gap-1">
                    <p-button icon="pi pi-chevron-left" [text]="true" [rounded]="true" severity="secondary" ariaLabel="Mes anterior" class="kash-rm-no-print" (onClick)="mover(-1)" />
                    <h1 class="text-900 font-bold text-2xl m-0">{{ nombreMes() | titlecase }} {{ mes().getFullYear() }}</h1>
                    <p-button icon="pi pi-chevron-right" [text]="true" [rounded]="true" severity="secondary" ariaLabel="Mes siguiente" class="kash-rm-no-print" [disabled]="esMesActual()" (onClick)="mover(1)" />
                </div>
                <div class="flex gap-2 kash-rm-no-print">
                    <p-button label="Compartir" icon="pi pi-share-alt" severity="secondary" [outlined]="true" size="small" [disabled]="!datos()" (onClick)="compartir()" />
                    <p-button label="Imprimir o guardar PDF" icon="pi pi-print" severity="secondary" [outlined]="true" size="small" (onClick)="imprimir()" />
                </div>
            </div>

            @if (esMesActual()) {
                <p-message severity="info" styleClass="mb-4 kash-rm-no-print">El mes aún no ha terminado: las cifras son hasta hoy.</p-message>
            }
            @if (error()) {
                <p-message severity="error" styleClass="mb-4">No se han podido cargar los datos. <a class="text-primary cursor-pointer underline" (click)="cargar()">Reintentar</a></p-message>
            }

            @if (datos(); as d) {
                @if (!d.gastos.length && !d.ingresos.length) {
                    <div class="card">
                        <app-empty-state icon="pi pi-calendar" [titulo]="'Sin movimientos en ' + nombreMes()" descripcion="Cuando registres gastos e ingresos de este mes, aquí verás en qué se fue el dinero y cuánto ahorraste.">
                            <p-button label="Ir a gastos" icon="pi pi-arrow-right" iconPos="right" [outlined]="true" routerLink="/gastos" class="kash-rm-no-print" />
                        </app-empty-state>
                    </div>
                } @else {
                    <!-- ── Titular ─────────────────────────────────── -->
                    <div class="kash-rm-hero mb-4">
                        <div class="text-600 mb-2">
                            @if (cifras().ahorro >= 0) { En {{ nombreMes() }} ahorraste } @else { En {{ nombreMes() }} gastaste más de lo que ingresaste: }
                        </div>
                        <div class="kash-rm-hero-cifra" [class.text-red-500]="cifras().ahorro < 0">{{ abs(cifras().ahorro) | hideAmount: 'currency':undefined:'1.0-0' }}</div>
                        <div class="text-600 mt-2">
                            @if (cifras().tasa !== null) { Tasa de ahorro del <strong>{{ cifras().tasa! * 100 | number: '1.0-0' }} %</strong> }
                            @if (cifras().tasaAnterior !== null && cifras().tasa !== null) {
                                · {{ cifras().tasa! >= cifras().tasaAnterior! ? 'mejor' : 'peor' }} que {{ nombreMesAnterior() }} ({{ cifras().tasaAnterior! * 100 | number: '1.0-0' }} %)
                            }
                        </div>
                    </div>

                    <!-- ── Cifras ──────────────────────────────────── -->
                    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
                        @for (k of kpis(); track k.label) {
                            <div class="kash-dash-kpi">
                                <span class="kash-dash-kpi-label">{{ k.label }}</span>
                                <span class="kash-dash-kpi-value">{{ k.valor | hideAmount: 'currency':undefined:'1.0-0' }}</span>
                                <span class="kash-dash-kpi-foot">
                                    @if (k.variacion === null) {
                                        Sin datos de {{ nombreMesAnterior() }}
                                    } @else {
                                        <span class="font-semibold" [class.text-green-600]="k.bueno" [class.text-red-500]="!k.bueno">{{ k.variacion > 0 ? '+' : '' }}{{ k.variacion * 100 | number: '1.0-0' }} %</span>
                                        vs {{ nombreMesAnterior() }}
                                    }
                                </span>
                            </div>
                        }
                    </div>

                    <div class="grid grid-cols-1 lg:grid-cols-2 gap-3 mb-4">
                        <!-- ── En qué se fue el dinero ─────────────── -->
                        <div class="card kash-dash-panel">
                            <div class="kash-dash-panel-head">
                                <span><i class="pi pi-th-large"></i> Dónde gastaste más</span>
                                <span class="text-sm text-500">vs tu media de {{ mesesMedia }} meses</span>
                            </div>
                            @for (c of topCategorias(); track c.nombre) {
                                <a class="kash-rm-fila text-color no-underline" [routerLink]="'/gastos'" [queryParams]="verCategoria(c.nombre)">
                                    <span class="truncate">{{ c.nombre }}</span>
                                    <span class="flex items-center gap-3 whitespace-nowrap">
                                        @if (variacionCategoria(c); as v) {
                                            <span class="text-xs" [class.text-red-500]="v > 0.1" [class.text-green-600]="v < -0.1" [class.text-500]="v >= -0.1 && v <= 0.1">{{ v > 0 ? '+' : '' }}{{ v * 100 | number: '1.0-0' }} %</span>
                                        } @else {
                                            <span class="text-xs text-500">nuevo</span>
                                        }
                                        <span class="font-semibold">{{ c.total | hideAmount: 'currency' }}</span>
                                    </span>
                                </a>
                            } @empty {
                                <span class="text-500 text-sm">Sin gastos este mes.</span>
                            }
                        </div>

                        <!-- ── Mayores gastos ──────────────────────── -->
                        <div class="card kash-dash-panel">
                            <div class="kash-dash-panel-head">
                                <span><i class="pi pi-arrow-up-right"></i> Los gastos más grandes</span>
                            </div>
                            @for (g of mayores(); track g.id) {
                                <a class="kash-rm-fila text-color no-underline" [routerLink]="'/gastos'" [queryParams]="{ editar: g.id }">
                                    <span class="flex flex-col min-w-0">
                                        <span class="truncate">{{ g.conceptoNombre }}</span>
                                        <span class="text-xs text-500">{{ g.fecha | date: 'd MMM' }} · {{ g.categoriaNombre || sinCategoria }}</span>
                                    </span>
                                    <span class="font-semibold whitespace-nowrap">{{ g.importe | hideAmount: 'currency' }}</span>
                                </a>
                            } @empty {
                                <span class="text-500 text-sm">Sin gastos este mes.</span>
                            }
                        </div>
                    </div>

                    <!-- ── Presupuestos ────────────────────────────── -->
                    <div class="card kash-dash-panel mb-4">
                        <div class="kash-dash-panel-head">
                            <span><i class="pi pi-chart-bar"></i> Presupuestos</span>
                            @if (presupuestos().length) {
                                <span class="text-sm font-semibold" [class.text-green-600]="cumplidos() === presupuestos().length">{{ cumplidos() }} de {{ presupuestos().length }} cumplidos</span>
                            }
                        </div>
                        @for (p of presupuestos(); track p.categoria) {
                            <a class="kash-rm-fila text-color no-underline" [routerLink]="'/gastos'" [queryParams]="verCategoria(p.categoria)">
                                <span class="flex items-center gap-2 min-w-0">
                                    @if (p.cumplido) {
                                        <i class="pi pi-check-circle text-green-500" aria-label="Cumplido"></i>
                                    } @else {
                                        <i class="pi pi-times-circle text-red-500" aria-label="Superado"></i>
                                    }
                                    <span class="truncate">{{ p.categoria }}</span>
                                </span>
                                <span class="whitespace-nowrap text-sm">
                                    <span class="font-semibold" [class.text-red-500]="!p.cumplido">{{ p.gastado | hideAmount: 'currency':undefined:'1.0-0' }}</span>
                                    <span class="text-500"> de {{ p.limite | hideAmount: 'currency':undefined:'1.0-0' }}</span>
                                </span>
                            </a>
                        } @empty {
                            <div class="text-500 text-sm flex flex-col gap-2 items-start">
                                No tienes presupuestos por categoría.
                                <p-button label="Poner un presupuesto" icon="pi pi-plus" size="small" [outlined]="true" routerLink="/presupuestos" class="kash-rm-no-print" />
                            </div>
                        }
                        @if (presupuestos().length) {
                            <p class="text-xs text-500 mt-3 mb-0">Se comparan con los límites que tienes ahora.</p>
                        }
                    </div>

                    <div class="flex flex-wrap gap-2 kash-rm-no-print">
                        <p-button label="Ver análisis completo" icon="pi pi-chart-line" [outlined]="true" size="small" routerLink="/analisis" />
                        <p-button label="Revisar presupuestos" icon="pi pi-chart-bar" [text]="true" size="small" routerLink="/presupuestos" />
                    </div>
                }
            }
        </ngxc-base-page-template>
    `
})
export class ResumenMensualPage {
    private readonly gastoService = inject(GastoService);
    private readonly ingresoService = inject(IngresoService);
    private readonly presupuestoService = inject(PresupuestoService);
    private readonly avisos = inject(AvisoService);
    private readonly layout = inject(LayoutService);

    readonly mesesMedia = MESES_MEDIA;
    readonly sinCategoria = SIN_CATEGORIA;

    /** Por defecto el último mes cerrado: es el que tiene sentido "resumir". */
    readonly mes = signal(primerDiaMes(new Date(), -1));

    /** Enlace a los gastos de esa categoría en el mes que se está viendo. */
    verCategoria(categoria: string) {
        const m = this.mes();
        return paramsMovimientos({ categoria, ...rangoMes(m.getFullYear(), m.getMonth() + 1) });
    }
    readonly datos = signal<Datos | null>(null);
    readonly error = signal(false);

    readonly esMesActual = computed(() => {
        const hoy = new Date();
        return this.mes().getFullYear() === hoy.getFullYear() && this.mes().getMonth() === hoy.getMonth();
    });
    readonly nombreMes = computed(() => MESES[this.mes().getMonth()]);
    readonly nombreMesAnterior = computed(() => MESES[primerDiaMes(this.mes(), -1).getMonth()]);
    private readonly claveActual = computed(() => fechaIsoLocal(this.mes()).slice(0, 7));
    private readonly claveAnterior = computed(() => fechaIsoLocal(primerDiaMes(this.mes(), -1)).slice(0, 7));

    private peticion = 0;

    constructor() {
        effect(() => {
            this.mes();
            untracked(() => this.cargar());
        });
    }

    mover(delta: number): void {
        const siguiente = primerDiaMes(this.mes(), delta);
        if (siguiente > new Date()) return;
        this.mes.set(siguiente);
    }

    /**
     * Resumen del mes en texto por el menú nativo de compartir (WhatsApp, correo…); donde no existe, al portapapeles.
     * Con los importes ocultos solo van porcentajes.
     */
    async compartir(): Promise<void> {
        const c = this.cifras();
        const ocultos = this.layout.isAmountsHidden();
        const eur = (n: number) => euros.format(n);
        const titulo = `Kash · ${this.nombreMes().charAt(0).toUpperCase() + this.nombreMes().slice(1)} ${this.mes().getFullYear()}`;
        const tasa = c.tasa !== null ? ` (${Math.round(c.tasa * 100)} % de lo ingresado)` : '';
        const lineas = ocultos
            ? [titulo, c.tasa !== null ? `Tasa de ahorro: ${Math.round(c.tasa * 100)} %` : '', `Donde más gasté: ${this.topCategorias().map((t) => t.nombre).join(', ')}`]
            : [titulo, `Ingresos: ${eur(c.ingresos)}`, `Gastos: ${eur(c.gastos)}`, `${c.ahorro >= 0 ? 'Ahorro' : 'Déficit'}: ${eur(Math.abs(c.ahorro))}${tasa}`, `Donde más gasté: ${this.topCategorias().map((t) => `${t.nombre} ${eur(t.total)}`).join(', ')}`];
        const texto = lineas.filter(Boolean).join('\n');
        try {
            if (navigator.share) {
                await navigator.share({ title: titulo, text: texto });
            } else {
                await navigator.clipboard.writeText(texto);
                this.avisos.exito('Resumen copiado', 'Pégalo donde quieras compartirlo.');
            }
        } catch (e) {
            // Cerrar el menú de compartir no es un error.
            if ((e as DOMException)?.name !== 'AbortError') this.avisos.error('No se pudo compartir', 'Inténtalo de nuevo.');
        }
    }

    imprimir(): void {
        window.print();
    }

    abs(v: number): number {
        return Math.abs(v);
    }

    async cargar(): Promise<void> {
        const id = ++this.peticion;
        this.datos.set(null);
        this.error.set(false);
        // El mes y los anteriores en una sola petición por tipo (pocos movimientos por usuario y mes).
        const desde = fechaIsoLocal(primerDiaMes(this.mes(), -MESES_MEDIA));
        const fin = new Date(this.mes().getFullYear(), this.mes().getMonth() + 1, 0);
        const hasta = fechaIsoLocal(fin > new Date() ? new Date() : fin);
        try {
            const [g, i, presupuestos] = await Promise.all([
                firstValueFrom(this.gastoService.getGastosPorPeriodo(desde, hasta)),
                firstValueFrom(this.ingresoService.getIngresosPorPeriodo(desde, hasta)),
                firstValueFrom(this.presupuestoService.getAll()).catch(() => [] as PresupuestoCategoria[])
            ]);
            if (id !== this.peticion) return;
            this.datos.set({ gastos: sinInversiones(g.pagina?.items ?? []), ingresos: sinInversiones(i.pagina?.items ?? []), presupuestos });
        } catch {
            if (id === this.peticion) this.error.set(true);
        }
    }

    // ── Cálculos ─────────────────────────────────────────────────────────────

    private delMes(lista: MovimientoAnalisis[], clave: string): MovimientoAnalisis[] {
        return lista.filter((m) => claveMes(m.fecha) === clave);
    }

    private readonly gastosMes = computed(() => this.delMes(this.datos()?.gastos ?? [], this.claveActual()));
    private readonly ingresosMes = computed(() => this.delMes(this.datos()?.ingresos ?? [], this.claveActual()));
    /** Gastos de los meses previos usados como referencia. */
    private readonly gastosPrevios = computed(() => (this.datos()?.gastos ?? []).filter((m) => claveMes(m.fecha) < this.claveActual()));

    readonly cifras = computed(() => {
        const d = this.datos();
        const ingresos = sumar(this.ingresosMes());
        const gastos = sumar(this.gastosMes());
        const ingresosAnt = sumar(this.delMes(d?.ingresos ?? [], this.claveAnterior()));
        const gastosAnt = sumar(this.delMes(d?.gastos ?? [], this.claveAnterior()));
        const ahorro = ingresos - gastos;
        const ahorroAnt = ingresosAnt - gastosAnt;
        return {
            ingresos,
            gastos,
            ahorro,
            ingresosAnt,
            gastosAnt,
            ahorroAnt,
            tasa: ingresos > 0 ? ahorro / ingresos : null,
            tasaAnterior: ingresosAnt > 0 ? ahorroAnt / ingresosAnt : null
        };
    });

    readonly kpis = computed(() => {
        const c = this.cifras();
        const v = (a: number, b: number) => variacion(a, b);
        return [
            { label: 'Ingresos', valor: c.ingresos, variacion: v(c.ingresos, c.ingresosAnt), bueno: c.ingresos >= c.ingresosAnt },
            { label: 'Gastos', valor: c.gastos, variacion: v(c.gastos, c.gastosAnt), bueno: c.gastos <= c.gastosAnt },
            { label: 'Ahorro', valor: c.ahorro, variacion: v(c.ahorro, c.ahorroAnt), bueno: c.ahorro >= c.ahorroAnt }
        ];
    });

    readonly topCategorias = computed(() => porCategoria(this.gastosMes(), this.gastosPrevios()).slice(0, TOP_CATEGORIAS));

    /** Frente a la media mensual de los meses previos (no la suma). */
    variacionCategoria(c: { total: number; anterior: number }): number | null {
        return variacion(c.total, c.anterior / MESES_MEDIA);
    }

    readonly mayores = computed(() => [...this.gastosMes()].sort((a, b) => b.importe - a.importe).slice(0, 5));

    readonly presupuestos = computed<FilaPresupuesto[]>(() => {
        const d = this.datos();
        if (!d) return [];
        const gastado = new Map<string, number>();
        for (const g of this.gastosMes() as (MovimientoAnalisis & { categoriaId?: string })[]) {
            if (g.categoriaId) gastado.set(g.categoriaId, (gastado.get(g.categoriaId) ?? 0) + g.importe);
        }
        return d.presupuestos
            .map((p) => {
                const total = gastado.get(p.categoriaId) ?? 0;
                return { categoria: p.categoriaNombre, limite: p.importeMensual, gastado: total, cumplido: total <= p.importeMensual };
            })
            .sort((a, b) => Number(a.cumplido) - Number(b.cumplido) || b.gastado / b.limite - a.gastado / a.limite);
    });
    readonly cumplidos = computed(() => this.presupuestos().filter((p) => p.cumplido).length);
}

function primerDiaMes(fecha: Date, delta = 0): Date {
    return new Date(fecha.getFullYear(), fecha.getMonth() + delta, 1);
}
