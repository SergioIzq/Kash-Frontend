import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { PanelSkeletonComponent } from '@/shared/components/panel-skeleton.component';
import { EmptyStateComponent } from '@/shared/components/empty-state.component';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { AutoCompleteModule, AutoCompleteCompleteEvent } from 'primeng/autocomplete';
import { TooltipModule } from 'primeng/tooltip';
import { MessageService } from 'primeng/api';
import { BancaService, MovimientoBancoPendiente } from '@/core/services/api/banca.service';
import { CategoriaStore } from '@/features/categorias/store/categoria.store';
import { ConceptoStore } from '@/features/conceptos/store/concepto.store';
import { HideAmountPipe } from '@/shared/pipes/hide-amount.pipe';

interface FilaPendiente extends MovimientoBancoPendiente {
    incluir: boolean;
}

/**
 * Bandeja "Nuevos del banco": movimientos leídos por la conexión bancaria, ya clasificados por el backend
 * (historial, reglas, comercios). Nada se crea sin que el usuario lo acepte.
 */
@Component({
    selector: 'app-pendientes-banco-page',
    standalone: true,
    imports: [PanelSkeletonComponent, EmptyStateComponent, CommonModule, FormsModule, RouterModule, ButtonModule, CheckboxModule, AutoCompleteModule, TooltipModule, HideAmountPipe],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <div class="card">
            <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div>
                    <h2 class="text-2xl font-bold m-0 flex items-center gap-2"><i class="pi pi-inbox text-primary"></i> Nuevos del banco</h2>
                    <span class="text-500 text-sm">Revisa la clasificación propuesta y crea los gastos e ingresos con un clic.</span>
                </div>
                @if (filas().length) {
                    <div class="flex flex-wrap gap-2">
                        <p-button label="Descartar" icon="pi pi-times" severity="secondary" [outlined]="true" [disabled]="!seleccionadas().length || procesando()" (onClick)="descartar()" />
                        <p-button [label]="'Crear ' + seleccionadas().length" icon="pi pi-check" [disabled]="!seleccionadas().length" [loading]="procesando()" (onClick)="confirmar()" />
                    </div>
                }
            </div>

            @if (cargando()) {
                <app-panel-skeleton tipo="tabla" [filas]="5" etiqueta="Cargando movimientos del banco" />
            } @else if (!filas().length) {
                <app-empty-state icon="pi pi-check" titulo="Todo al día" descripcion="No hay movimientos nuevos del banco por revisar.">
                    <p-button label="Ver bancos conectados" icon="pi pi-building-columns" [text]="true" routerLink="/cuentas" />
                </app-empty-state>
            } @else {
                <label class="flex items-center gap-2 text-sm mb-2">
                    <p-checkbox [binary]="true" [ngModel]="todas()" (ngModelChange)="marcarTodas($event)" />
                    Seleccionar todos ({{ filas().length }})
                </label>

                <div class="kash-list">
                    @for (f of filas(); track f.id) {
                        <div class="kash-pendiente" [class.opacity-60]="!f.incluir">
                            <p-checkbox [binary]="true" [(ngModel)]="f.incluir" (ngModelChange)="refrescar()" [ariaLabel]="'Incluir ' + f.descripcion" />
                            <div class="min-w-0">
                                <div class="font-medium text-900 truncate" [title]="f.descripcion">{{ f.descripcion }}</div>
                                <div class="text-xs text-500">
                                    {{ f.fecha | date: 'd MMM yyyy' }} · {{ f.banco }} → {{ f.cuentaNombre }}
                                    @if (f.esDuplicado) { <span class="kash-chip kash-chip-warn ml-1"><i class="pi pi-copy"></i>Posible duplicado</span> }
                                    @if (f.reglaAplicada) { <i class="pi pi-bolt text-primary ml-1" [pTooltip]="'Clasificado por la regla: ' + f.reglaPatron"></i> }
                                </div>
                            </div>
                            <p-autoComplete [(ngModel)]="f.categoriaNombre" [suggestions]="sugerencias()" (completeMethod)="filtrar($event, categorias())" placeholder="Categoría" appendTo="body" styleClass="w-full" inputStyleClass="w-full" />
                            <p-autoComplete [(ngModel)]="f.conceptoNombre" [suggestions]="sugerencias()" (completeMethod)="filtrar($event, conceptos())" placeholder="Concepto" appendTo="body" styleClass="w-full" inputStyleClass="w-full" />
                            <span class="font-semibold whitespace-nowrap text-right" [class.text-red-500]="f.tipo === 'gasto'" [class.text-green-600]="f.tipo === 'ingreso'">
                                {{ f.tipo === 'gasto' ? '−' : '+' }} {{ f.importe | hideAmount: 'currency' }}
                            </span>
                        </div>
                    }
                </div>
            }
        </div>
    `
})
export class PendientesBancoPage {
    private readonly banca = inject(BancaService);
    private readonly messages = inject(MessageService);
    private readonly categoriaStore = inject(CategoriaStore);
    private readonly conceptoStore = inject(ConceptoStore);

    filas = signal<FilaPendiente[]>([]);
    cargando = signal(true);
    procesando = signal(false);
    categorias = signal<string[]>([]);
    conceptos = signal<string[]>([]);
    sugerencias = signal<string[]>([]);
    /** Se incrementa al marcar/desmarcar filas: las filas son objetos mutables (ngModel) y los computed no lo verían. */
    private version = signal(0);

    seleccionadas = computed(() => (this.version(), this.filas().filter((f) => f.incluir)));
    todas = computed(() => this.seleccionadas().length === this.filas().length);

    constructor() {
        this.banca
            .pendientes()
            .then((lista) => this.filas.set(lista.map((m) => ({ ...m, incluir: !m.esDuplicado }))))
            .catch(() => undefined)
            .finally(() => this.cargando.set(false));
        const nombres = (carga: Promise<{ nombre: string }[]>) => carga.then((l) => l.map((x) => x.nombre)).catch(() => [] as string[]);
        nombres(this.categoriaStore.getRecent(10000)).then((l) => this.categorias.set(l));
        nombres(this.conceptoStore.getRecent(10000)).then((l) => this.conceptos.set(l));
    }

    refrescar(): void {
        this.version.update((v) => v + 1);
    }

    marcarTodas(valor: boolean): void {
        this.filas().forEach((f) => (f.incluir = valor));
        this.refrescar();
    }

    filtrar(event: AutoCompleteCompleteEvent, lista: string[]): void {
        const q = (event.query ?? '').toLowerCase();
        this.sugerencias.set(lista.filter((n) => n.toLowerCase().includes(q)).slice(0, 30));
    }

    async confirmar(): Promise<void> {
        const elegidas = this.seleccionadas();
        this.procesando.set(true);
        try {
            const r = await this.banca.confirmar(
                elegidas.map((f) => ({
                    id: f.id,
                    fecha: f.fecha,
                    descripcion: f.descripcion,
                    importe: f.importe,
                    tipo: f.tipo,
                    cuentaNombre: f.cuentaNombre,
                    categoriaNombre: f.categoriaNombre,
                    conceptoNombre: f.conceptoNombre,
                    formaPagoNombre: f.formaPagoNombre,
                    proveedorNombre: f.proveedorNombre
                }))
            );
            this.quitar(elegidas);
            this.messages.add({ severity: 'success', summary: 'Movimientos creados', detail: `${r.gastosCreados} gasto(s) y ${r.ingresosCreados} ingreso(s).` });
        } finally {
            this.procesando.set(false);
        }
    }

    async descartar(): Promise<void> {
        const elegidas = this.seleccionadas();
        this.procesando.set(true);
        try {
            await this.banca.descartar(elegidas.map((f) => f.id));
            this.quitar(elegidas);
            this.messages.add({ severity: 'info', summary: `${elegidas.length} movimiento(s) descartado(s)` });
        } finally {
            this.procesando.set(false);
        }
    }

    private quitar(filas: FilaPendiente[]): void {
        const ids = new Set(filas.map((f) => f.id));
        this.filas.update((l) => l.filter((f) => !ids.has(f.id)));
    }
}
