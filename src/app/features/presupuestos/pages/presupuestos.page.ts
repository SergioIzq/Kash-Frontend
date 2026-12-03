import { Component, ChangeDetectionStrategy, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { EmptyStateComponent } from '@/shared/components/empty-state.component';
import { InputNumberModule } from 'primeng/inputnumber';
import { ProgressBarModule } from 'primeng/progressbar';
import { SelectModule } from 'primeng/select';
import { TooltipModule } from 'primeng/tooltip';
import { AvisoService } from '@/core/services/aviso.service';
import { BasePageTemplateComponent } from '@sergioizq/ngx-crud-ui';
import { EstadoPresupuesto, PlanificacionService } from '@/core/services/planificacion.service';
import { CategoriaStore } from '@/features/categorias/store/categoria.store';
import { HideAmountPipe } from '@/shared/pipes/hide-amount.pipe';

@Component({
    selector: 'app-presupuestos-page',
    standalone: true,
    imports: [CommonModule, FormsModule, RouterLink, ButtonModule, EmptyStateComponent, InputNumberModule, ProgressBarModule, SelectModule, TooltipModule, BasePageTemplateComponent, HideAmountPipe],
    changeDetection: ChangeDetectionStrategy.OnPush,
    styles: [
        `
            .fila {
                display: grid;
                grid-template-columns: minmax(8rem, 1fr) minmax(10rem, 2fr) auto;
                gap: 1rem;
                align-items: center;
                padding: 0.9rem 0;
                border-bottom: 1px solid var(--surface-border);
            }
            .fila:last-child { border-bottom: none; }
            :host ::ng-deep .barra-ok .p-progressbar-value { background: #22c55e; }
            :host ::ng-deep .barra-aviso .p-progressbar-value { background: #f59e0b; }
            :host ::ng-deep .barra-superado .p-progressbar-value { background: #ef4444; }
            :host ::ng-deep .p-progressbar { height: 0.6rem; }
            .chip { display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.3rem 0.75rem; border-radius: 999px; font-size: 0.8rem; font-weight: 600; background: var(--surface-100); }
            @media (max-width: 640px) {
                .fila { grid-template-columns: 1fr; gap: 0.5rem; }
            }
        `
    ],
    template: `
        <ngxc-base-page-template [loading]="cargando() && estados().length === 0" [skeletonType]="'table'">
            <div class="card">
                <div class="flex flex-wrap items-center justify-between gap-3 mb-2">
                    <div class="flex items-center gap-3">
                        <i class="pi pi-chart-bar text-primary text-2xl"></i>
                        <span class="font-bold text-2xl">Presupuestos de {{ mesActual }}</span>
                    </div>
                    <p-button ariaLabel="Actualizar" icon="pi pi-refresh" [text]="true" severity="secondary" pTooltip="Actualizar" (onClick)="cargar(true)" />
                </div>
                <p class="text-500 mt-0 mb-4">Pon un límite mensual a cada categoría. Te avisamos al llegar al 80 % y al superarlo, aquí, en el dashboard y al registrar un gasto.</p>

                @if (errorCarga()) {
                    <div class="surface-50 border-round p-3 mb-4 flex gap-2 align-items-center text-sm">
                        <i class="pi pi-exclamation-triangle text-orange-500"></i> {{ errorCarga() }}
                    </div>
                }

                <div class="flex flex-wrap gap-2 mb-4">
                    @if (numSuperados() > 0) { <span class="chip"><i class="pi pi-times-circle text-red-500"></i> {{ numSuperados() }} superado(s)</span> }
                    @if (numAviso() > 0) { <span class="chip"><i class="pi pi-exclamation-circle text-orange-500"></i> {{ numAviso() }} cerca del límite</span> }
                    <span class="chip"><i class="pi pi-wallet text-primary"></i> {{ totalGastadoConLimite() | hideAmount:'currency' }} de {{ totalPresupuestado() | hideAmount:'currency' }} presupuestados</span>
                </div>

                @for (e of estados(); track e.categoriaId) {
                    <div class="fila">
                        <a class="font-semibold text-color no-underline hover:underline" [routerLink]="'/gastos'" [queryParams]="{ categoria: e.categoriaNombre }" pTooltip="Ver los gastos de este mes">{{ e.categoriaNombre }} <i class="pi pi-angle-right text-xs text-500"></i></a>
                        <div>
                            @if (e.limite != null) {
                                <p-progressbar [value]="porcentajeBarra(e)" [showValue]="false" [styleClass]="'barra-' + e.nivel" />
                                <div class="text-sm mt-1" [class.text-red-500]="e.nivel === 'superado'" [class.text-orange-500]="e.nivel === 'aviso'" [class.text-600]="e.nivel === 'ok'">
                                    {{ e.gastado | hideAmount:'currency' }} de {{ e.limite | hideAmount:'currency' }} · {{ (e.porcentaje ?? 0) * 100 | number:'1.0-0' }} %
                                    @if (e.nivel === 'superado') { · te has pasado {{ e.gastado - e.limite | hideAmount:'currency' }} }
                                    @else { · quedan {{ e.limite - e.gastado | hideAmount:'currency' }} }
                                    @if (e.provisional) { <span class="text-500" pTooltip="Movimientos del banco que aún no has revisado, con la categoría que propone Kash"> · incluye {{ e.provisional | hideAmount:'currency' }} por revisar</span> }
                                </div>
                            } @else {
                                <div class="text-sm text-500">Sin límite · este mes llevas {{ e.gastado | hideAmount:'currency' }}@if (e.provisional) { (incluye {{ e.provisional | hideAmount:'currency' }} por revisar) }</div>
                            }
                        </div>
                        <div class="flex gap-2 align-items-center">
                            <p-inputnumber [ngModel]="borradores()[e.categoriaId] ?? e.limite" (ngModelChange)="setBorrador(e.categoriaId, $event)" mode="currency" currency="EUR" locale="es-ES" [min]="0" placeholder="Límite mensual" inputStyleClass="w-32" (keydown.enter)="guardar(e)" />
                            <p-button ariaLabel="Guardar límite" icon="pi pi-check" [rounded]="true" [text]="true" pTooltip="Guardar límite" [loading]="guardando() === e.categoriaId" [disabled]="!hayCambio(e)" (onClick)="guardar(e)" />
                            @if (e.presupuestoId) {
                                <p-button ariaLabel="Quitar límite" icon="pi pi-times" [rounded]="true" [text]="true" severity="danger" pTooltip="Quitar límite" [disabled]="guardando() === e.categoriaId" (onClick)="quitar(e)" />
                            }
                        </div>
                    </div>
                } @empty {
                    @if (!cargando()) {
                        <app-empty-state icon="pi pi-chart-bar" titulo="Sin presupuestos este mes" descripcion="Elige una categoría aquí debajo y ponle un límite mensual: te avisaremos al llegar al 80 % y al superarlo." />
                    }
                }

                <div id="anadir-presupuesto" class="flex flex-wrap gap-2 align-items-center mt-4 pt-4 border-top-1 surface-border">
                    <span class="text-sm font-semibold mr-2">Añadir presupuesto:</span>
                    <p-select [options]="categoriasSinPresupuesto()" optionLabel="nombre" optionValue="id" [ngModel]="nuevaCategoria()" (ngModelChange)="nuevaCategoria.set($event)" [filter]="true" placeholder="Categoría" styleClass="w-full md:w-56" appendTo="body" />
                    <p-inputnumber [ngModel]="nuevoImporte()" (ngModelChange)="nuevoImporte.set($event)" mode="currency" currency="EUR" locale="es-ES" [min]="0" placeholder="Límite mensual" inputStyleClass="w-32" />
                    <p-button label="Añadir" icon="pi pi-plus" [disabled]="!nuevaCategoria() || !nuevoImporte()" [loading]="guardando() === 'nuevo'" (onClick)="anadir()" />
                </div>
            </div>
        </ngxc-base-page-template>
    `
})
export class PresupuestosPage {
    private readonly planificacion = inject(PlanificacionService);
    private readonly categoriaStore = inject(CategoriaStore);
    private readonly avisos = inject(AvisoService);

    readonly mesActual = new Date().toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });

    estados = signal<EstadoPresupuesto[]>([]);
    cargando = signal(true);
    errorCarga = signal<string | null>(null);
    guardando = signal<string | null>(null);
    /** Límites que el usuario está escribiendo y aún no ha guardado, por categoría. */
    borradores = signal<Record<string, number | null>>({});
    categorias = signal<{ id: string; nombre: string }[]>([]);
    nuevaCategoria = signal<string | null>(null);
    nuevoImporte = signal<number | null>(null);

    numSuperados = computed(() => this.estados().filter((e) => e.nivel === 'superado').length);
    numAviso = computed(() => this.estados().filter((e) => e.nivel === 'aviso').length);
    totalPresupuestado = computed(() => this.estados().reduce((t, e) => t + (e.limite ?? 0), 0));
    totalGastadoConLimite = computed(() => this.estados().reduce((t, e) => t + (e.limite != null ? e.gastado : 0), 0));
    categoriasSinPresupuesto = computed(() => {
        const conLimite = new Set(this.estados().filter((e) => e.limite != null).map((e) => e.categoriaId));
        return this.categorias().filter((c) => !conLimite.has(c.id));
    });

    constructor() {
        // ?categoria=<nombre> ("Ponerle un límite" desde Gastos): la deja elegida en "Añadir presupuesto".
        const pedida = inject(ActivatedRoute).snapshot.queryParamMap.get('categoria');
        const carga = this.cargar();
        this.categoriaStore
            .getRecent(10000)
            .then((lista) => this.categorias.set(lista.map((c) => ({ id: c.id, nombre: c.nombre }))))
            .then(async () => {
                if (pedida) await carga.then(() => this.preseleccionar(pedida));
            })
            .catch(() => this.categorias.set([]));
    }

    /** Elige la categoría para añadirle límite y propone lo que lleva gastado este mes, redondeado hacia arriba. */
    private preseleccionar(nombre: string): void {
        const categoria = this.categorias().find((c) => c.nombre === nombre);
        if (!categoria) return;
        this.nuevaCategoria.set(categoria.id);
        const gastado = this.estados().find((e) => e.categoriaId === categoria.id)?.gastado;
        if (gastado) this.nuevoImporte.set(Math.ceil(gastado / 10) * 10);
        setTimeout(() => document.getElementById('anadir-presupuesto')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    }

    async cargar(forzar = false): Promise<void> {
        if (forzar) this.planificacion.invalidar();
        this.cargando.set(true);
        try {
            this.estados.set(await this.planificacion.resumenPresupuestos());
            this.errorCarga.set(null);
        } catch {
            this.errorCarga.set('No se pudieron cargar los presupuestos. Si acabas de actualizar la app, puede que el servidor aún no tenga esta función.');
        } finally {
            this.cargando.set(false);
        }
    }

    porcentajeBarra(e: EstadoPresupuesto): number {
        return Math.min(100, Math.round((e.porcentaje ?? 0) * 100));
    }

    setBorrador(categoriaId: string, valor: number | null): void {
        this.borradores.update((b) => ({ ...b, [categoriaId]: valor }));
    }

    hayCambio(e: EstadoPresupuesto): boolean {
        const borrador = this.borradores()[e.categoriaId];
        return borrador !== undefined && (borrador ?? null) !== e.limite;
    }

    async guardar(e: EstadoPresupuesto): Promise<void> {
        if (!this.hayCambio(e)) return;
        await this.ejecutar(e.categoriaId, () => this.planificacion.guardarPresupuesto(e, this.borradores()[e.categoriaId] ?? null), 'Presupuesto guardado');
    }

    async quitar(e: EstadoPresupuesto): Promise<void> {
        await this.ejecutar(e.categoriaId, () => this.planificacion.guardarPresupuesto(e, null), 'Límite quitado');
    }

    async anadir(): Promise<void> {
        const categoriaId = this.nuevaCategoria();
        const importe = this.nuevoImporte();
        if (!categoriaId || !importe) return;
        const existente = this.estados().find((e) => e.categoriaId === categoriaId);
        await this.ejecutar('nuevo', () => this.planificacion.guardarPresupuesto({ categoriaId, presupuestoId: existente?.presupuestoId ?? null }, importe), 'Presupuesto añadido');
        this.nuevaCategoria.set(null);
        this.nuevoImporte.set(null);
    }

    private async ejecutar(clave: string, accion: () => Promise<void>, mensajeOk: string): Promise<void> {
        this.guardando.set(clave);
        try {
            await accion();
            this.borradores.update((b) => {
                const { [clave]: _, ...resto } = b;
                return resto;
            });
            this.avisos.exito('Presupuestos', mensajeOk, { vida: 2500, soloEscritorio: true });
            await this.cargar();
        } catch {
            // El interceptor HTTP ya muestra el error.
        } finally {
            this.guardando.set(null);
        }
    }
}
