import { Component, ChangeDetectionStrategy, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { ProgressBarModule } from 'primeng/progressbar';
import { firstValueFrom } from 'rxjs';
import { EstadoPresupuesto, MovimientoPrevisto, PlanificacionService, PrevisionMes, ResumenMensual } from '@/core/services/planificacion.service';
import { ObjetivoAhorro, ObjetivoService } from '@/core/services/api/objetivo.service';
import { HideAmountPipe } from '@/shared/pipes/hide-amount.pipe';

const MAX_PRESUPUESTOS = 4;
const MAX_MOVIMIENTOS = 4;

/** Dashboard: presupuestos más ajustados del mes y previsión de saldo a fin de mes. */
@Component({
    selector: 'app-planificacion-mes',
    standalone: true,
    imports: [CommonModule, RouterModule, ButtonModule, ProgressBarModule, HideAmountPipe],
    changeDetection: ChangeDetectionStrategy.OnPush,
    styles: [
        `
            :host ::ng-deep .barra-ok .p-progressbar-value { background: #22c55e; }
            :host ::ng-deep .barra-aviso .p-progressbar-value { background: #f59e0b; }
            :host ::ng-deep .barra-superado .p-progressbar-value { background: #ef4444; }
            :host ::ng-deep .p-progressbar { height: 0.5rem; }
            .min-alto { min-height: 14rem; }
        `
    ],
    template: `
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
            <div class="card shadow-2 border-round p-4 flex flex-col min-alto">
                <div class="flex items-center justify-between mb-3">
                    <h5 class="text-900 font-semibold text-lg m-0 flex items-center gap-2"><i class="pi pi-chart-bar text-primary"></i> Presupuestos del mes</h5>
                    <p-button label="Gestionar" [text]="true" size="small" routerLink="/presupuestos" />
                </div>
                @if (errorPresupuestos()) {
                    <div class="text-sm text-500">No se pudieron cargar los presupuestos.</div>
                } @else if (cargandoPresupuestos()) {
                    <div class="text-sm text-500">Cargando…</div>
                } @else if (conLimite().length === 0) {
                    <div class="text-sm text-500 flex-1 flex flex-col justify-center gap-2">
                        <span>Aún no tienes límites mensuales.</span>
                        <p-button label="Poner un presupuesto" icon="pi pi-plus" size="small" [outlined]="true" routerLink="/presupuestos" styleClass="w-fit" />
                    </div>
                } @else {
                    <div class="flex flex-col gap-3">
                        @for (e of conLimite(); track e.categoriaId) {
                            <div>
                                <div class="flex justify-between text-sm mb-1">
                                    <span class="font-medium">{{ e.categoriaNombre }}</span>
                                    <span [class.text-red-500]="e.nivel === 'superado'" [class.text-orange-500]="e.nivel === 'aviso'" [class.text-600]="e.nivel === 'ok'">
                                        {{ e.gastado | hideAmount:'currency':undefined:'1.0-0' }} / {{ e.limite | hideAmount:'currency':undefined:'1.0-0' }}
                                    </span>
                                </div>
                                <p-progressbar [value]="barra(e)" [showValue]="false" [styleClass]="'barra-' + e.nivel" />
                            </div>
                        }
                    </div>
                }
            </div>

            <div class="card shadow-2 border-round p-4 flex flex-col min-alto">
                <h5 class="text-900 font-semibold text-lg m-0 mb-3 flex items-center gap-2"><i class="pi pi-calendar-clock text-primary"></i> Previsión a fin de mes</h5>
                @if (errorPrevision()) {
                    <div class="text-sm text-500">No se pudo calcular la previsión.</div>
                } @else if (prevision(); as p) {
                    <div class="text-3xl font-bold mb-1" [class.text-red-500]="p.saldoPrevisto < 0" [class.text-900]="p.saldoPrevisto >= 0">
                        {{ p.saldoPrevisto | hideAmount:'currency' }}
                    </div>
                    <div class="text-sm text-500 mb-3">
                        Saldo actual {{ p.saldoActual | hideAmount:'currency' }}
                        <span class="text-green-600">+ {{ p.ingresosPrevistos | hideAmount:'currency' }}</span>
                        <span class="text-red-500">− {{ p.gastosPrevistos | hideAmount:'currency' }}</span>
                        programados hasta el día {{ ultimoDiaMes }}
                    </div>
                    @if (p.movimientos.length === 0) {
                        <div class="text-sm text-500">No quedan gastos ni ingresos programados este mes.</div>
                    } @else {
                        <div class="flex flex-col gap-2">
                            @for (m of p.movimientos.slice(0, maxMovimientos); track $index) {
                                <div class="flex justify-between text-sm">
                                    <span class="text-600"><span class="text-500 mr-2">{{ m.fecha | date: 'dd/MM' }}</span>{{ m.concepto }}</span>
                                    <span [class.text-green-600]="m.tipo === 'ingreso'" [class.text-red-500]="m.tipo === 'gasto'">
                                        {{ m.tipo === 'ingreso' ? '+' : '−' }} {{ m.importe | hideAmount:'currency' }}
                                    </span>
                                </div>
                            }
                            @if (p.movimientos.length > maxMovimientos) {
                                <span class="text-xs text-500">y {{ p.movimientos.length - maxMovimientos }} más…</span>
                            }
                        </div>
                    }
                } @else {
                    <div class="text-sm text-500">Calculando…</div>
                }
            </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">
            <div class="card shadow-2 border-round p-4 flex flex-col">
                <h5 class="text-900 font-semibold text-lg m-0 mb-3 flex items-center gap-2"><i class="pi pi-chart-line text-primary"></i> Resumen del mes</h5>
                @if (resumen(); as r) {
                    <div class="text-sm mb-2">
                        Llevas <strong>{{ r.totalMes | hideAmount:'currency' }}</strong> gastados este mes.
                        @if (r.variacion != null) {
                            <span [class.text-red-500]="r.variacion > 0.05" [class.text-green-600]="r.variacion < -0.05">
                                {{ r.variacion > 0 ? '+' : '' }}{{ r.variacion * 100 | number: '1.0-0' }} % frente a la media de estas mismas fechas.
                            </span>
                        }
                    </div>
                    @for (s of r.subidas; track s.categoriaNombre) {
                        <div class="text-sm text-600">
                            <i class="pi pi-arrow-up-right text-red-500 text-xs"></i>
                            {{ s.categoriaNombre }}: {{ s.actual | hideAmount:'currency':undefined:'1.0-0' }} (media {{ s.media | hideAmount:'currency':undefined:'1.0-0' }}, +{{ s.variacion * 100 | number: '1.0-0' }} %)
                        </div>
                    }
                    @if (r.mayores.length) {
                        <div class="text-xs font-bold uppercase text-500 mt-3 mb-1">Mayores gastos</div>
                        @for (m of r.mayores; track $index) {
                            <div class="flex justify-between text-sm"><span class="text-600">{{ m.concepto }}</span><span>{{ m.importe | hideAmount:'currency' }}</span></div>
                        }
                    }
                } @else {
                    <div class="text-sm text-500">Calculando…</div>
                }
            </div>

            <div class="card shadow-2 border-round p-4 flex flex-col">
                <h5 class="text-900 font-semibold text-lg m-0 mb-3 flex items-center gap-2"><i class="pi pi-bell text-primary"></i> Próximos 7 días</h5>
                @if (proximos(); as lista) {
                    @if (lista.length === 0) {
                        <div class="text-sm text-500">No hay cargos ni cobros programados esta semana.</div>
                    } @else {
                        <div class="flex flex-col gap-2">
                            @for (m of lista; track $index) {
                                <div class="flex justify-between text-sm">
                                    <span class="text-600"><span class="text-500 mr-2">{{ m.fecha | date: 'EEE d' : undefined : 'es-ES' }}</span>{{ m.concepto }}</span>
                                    <span [class.text-green-600]="m.tipo === 'ingreso'" [class.text-red-500]="m.tipo === 'gasto'">{{ m.tipo === 'ingreso' ? '+' : '−' }} {{ m.importe | hideAmount:'currency' }}</span>
                                </div>
                            }
                        </div>
                    }
                } @else {
                    <div class="text-sm text-500">Calculando…</div>
                }
            </div>

            <div class="card shadow-2 border-round p-4 flex flex-col">
                <div class="flex items-center justify-between mb-3">
                    <h5 class="text-900 font-semibold text-lg m-0 flex items-center gap-2"><i class="pi pi-flag text-primary"></i> Objetivos de ahorro</h5>
                    <p-button label="Ver" [text]="true" size="small" routerLink="/objetivos" />
                </div>
                @if (objetivos().length === 0) {
                    <div class="text-sm text-500 flex flex-col gap-2">
                        <span>Ponte una meta (un viaje, un coche, un colchón de emergencia) y sigue tu progreso.</span>
                        <p-button label="Crear objetivo" icon="pi pi-plus" size="small" [outlined]="true" routerLink="/objetivos" styleClass="w-fit" />
                    </div>
                } @else {
                    <div class="flex flex-col gap-3">
                        @for (o of objetivos(); track o.id) {
                            <div>
                                <div class="flex justify-between text-sm mb-1">
                                    <span class="font-medium">{{ o.nombre }}</span>
                                    <span class="text-600">{{ o.importeAhorrado | hideAmount:'currency':undefined:'1.0-0' }} / {{ o.importeObjetivo | hideAmount:'currency':undefined:'1.0-0' }}</span>
                                </div>
                                <p-progressbar [value]="progresoObjetivo(o)" [showValue]="false" styleClass="barra-ok" />
                            </div>
                        }
                    </div>
                }
            </div>
        </div>
    `
})
export class PlanificacionMesComponent {
    private readonly planificacion = inject(PlanificacionService);
    private readonly objetivoService = inject(ObjetivoService);

    readonly maxMovimientos = MAX_MOVIMIENTOS;
    readonly ultimoDiaMes = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate();

    presupuestos = signal<EstadoPresupuesto[]>([]);
    cargandoPresupuestos = signal(true);
    errorPresupuestos = signal(false);
    prevision = signal<PrevisionMes | null>(null);
    errorPrevision = signal(false);

    conLimite = computed(() => this.presupuestos().filter((e) => e.limite != null).slice(0, MAX_PRESUPUESTOS));

    resumen = signal<ResumenMensual | null>(null);
    proximos = signal<MovimientoPrevisto[] | null>(null);
    objetivos = signal<ObjetivoAhorro[]>([]);

    constructor() {
        this.planificacion.resumenMensual().then((r) => this.resumen.set(r)).catch(() => undefined);
        this.planificacion.proximosProgramados(7).then((p) => this.proximos.set(p)).catch(() => this.proximos.set([]));
        // Los terminados no aportan en el dashboard: se muestran los que siguen en marcha.
        firstValueFrom(this.objetivoService.getAll())
            .then((lista) => this.objetivos.set(lista.filter((o) => o.importeAhorrado < o.importeObjetivo).slice(0, 3)))
            .catch(() => this.objetivos.set([]));
        this.planificacion
            .resumenPresupuestos()
            .then((r) => this.presupuestos.set(r))
            .catch(() => this.errorPresupuestos.set(true))
            .finally(() => this.cargandoPresupuestos.set(false));
        this.planificacion
            .previsionFinDeMes()
            .then((p) => this.prevision.set(p))
            .catch(() => this.errorPrevision.set(true));
    }

    progresoObjetivo(o: ObjetivoAhorro): number {
        return Math.min(100, Math.round((o.importeAhorrado / o.importeObjetivo) * 100));
    }

    barra(e: EstadoPresupuesto): number {
        return Math.min(100, Math.round((e.porcentaje ?? 0) * 100));
    }
}
