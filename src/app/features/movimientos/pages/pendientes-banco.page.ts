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
import { BancaService, MovimientoBancoPendiente, MovimientoBancoResumen } from '@/core/services/api/banca.service';
import { CategoriaStore } from '@/features/categorias/store/categoria.store';
import { ConceptoStore } from '@/features/conceptos/store/concepto.store';
import { HideAmountPipe } from '@/shared/pipes/hide-amount.pipe';
import { BandejaBancoService } from '@/core/services/bandeja-banco.service';

interface FilaPendiente extends MovimientoBancoPendiente {
    incluir: boolean;
    /** Si tiene pareja: crear un traspaso en vez de gasto + ingreso (que inflarían las métricas). */
    comoTraspaso: boolean;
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

            @if (emparejados().length) {
                <div class="surface-50 border-round p-3 mb-3 text-sm">
                    <div class="flex flex-wrap items-center gap-2">
                        <i class="pi pi-link text-primary"></i>
                        <span class="flex-1">{{ emparejados().length }} movimiento(s) del banco ya los tenías apuntados en Kash: no se crearán otra vez.</span>
                        <p-button [label]="verEmparejados() ? 'Ocultar' : 'Ver cuáles'" [text]="true" size="small" (onClick)="verEmparejados.set(!verEmparejados())" />
                    </div>
                    @if (verEmparejados()) {
                        <div class="flex flex-col gap-1 mt-2" style="max-height: 14rem; overflow-y: auto">
                            @for (e of emparejados(); track e.id) {
                                <div class="flex justify-between gap-3 py-1 border-bottom-1 surface-border">
                                    <span class="truncate"><span class="text-500 mr-2">{{ e.fecha | date: 'dd/MM' }}</span>{{ e.descripcion }} <span class="text-500">· {{ e.cuentaNombre }}</span></span>
                                    <span class="whitespace-nowrap" [class.text-red-500]="e.tipo === 'gasto'" [class.text-green-600]="e.tipo === 'ingreso'">{{ e.tipo === 'gasto' ? '−' : '+' }} {{ e.importe | hideAmount: 'currency' }}</span>
                                </div>
                            }
                        </div>
                    }
                </div>
            }

            @if (bandeja.automaticos().length) {
                <div class="surface-50 border-round p-3 mb-3 text-sm">
                    <div class="flex flex-wrap items-center gap-2">
                        <i class="pi pi-bolt text-primary"></i>
                        <span class="flex-1">{{ bandeja.automaticos().length }} movimiento(s) creados automáticamente esta semana porque encajan con tus reglas.</span>
                        <p-button [label]="verAutomaticos() ? 'Ocultar' : 'Ver cuáles'" [text]="true" size="small" (onClick)="verAutomaticos.set(!verAutomaticos())" />
                    </div>
                    @if (verAutomaticos()) {
                        <div class="flex flex-col gap-1 mt-2" style="max-height: 14rem; overflow-y: auto">
                            @for (a of bandeja.automaticos(); track a.id) {
                                <div class="flex items-center justify-between gap-3 py-1 border-bottom-1 surface-border">
                                    <span class="truncate flex-1"><span class="text-500 mr-2">{{ a.fecha | date: 'dd/MM' }}</span>{{ a.descripcion }} <span class="text-500">· {{ a.cuentaNombre }}</span></span>
                                    <span class="whitespace-nowrap" [class.text-red-500]="a.tipo === 'gasto'" [class.text-green-600]="a.tipo === 'ingreso'">{{ a.tipo === 'gasto' ? '−' : '+' }} {{ a.importe | hideAmount: 'currency' }}</span>
                                    <p-button label="Deshacer" size="small" [text]="true" severity="secondary" [loading]="deshaciendo() === a.id" pTooltip="Lo borra y lo devuelve a la bandeja; ya no se creará solo" (onClick)="deshacerAutomatico(a.id)" />
                                </div>
                            }
                        </div>
                    }
                </div>
            }

            @if (bandeja.sinConfirmar().length) {
                <div class="border-round p-3 mb-3 text-sm border-1 border-orange-300">
                    <div class="flex flex-wrap items-center gap-2">
                        <i class="pi pi-exclamation-circle text-orange-500"></i>
                        <span class="flex-1">{{ bandeja.sinConfirmar().length }} movimiento(s) apuntados a mano no aparecen en el banco después de 5 días: ¿importe distinto, otra cuenta o no llegó a cobrarse?</span>
                        <p-button [label]="verSinConfirmar() ? 'Ocultar' : 'Ver cuáles'" [text]="true" size="small" (onClick)="verSinConfirmar.set(!verSinConfirmar())" />
                    </div>
                    @if (verSinConfirmar()) {
                        <div class="flex flex-col gap-1 mt-2" style="max-height: 14rem; overflow-y: auto">
                            @for (m of bandeja.sinConfirmar(); track m.id) {
                                <a [routerLink]="m.tipo === 'gasto' ? '/gastos' : '/ingresos'" class="flex justify-between gap-3 py-1 border-bottom-1 surface-border text-900 no-underline">
                                    <span class="truncate"><span class="text-500 mr-2">{{ m.fecha | date: 'dd/MM' }}</span>{{ m.descripcion }} <span class="text-500">· {{ m.cuentaNombre }}</span></span>
                                    <span class="whitespace-nowrap" [class.text-red-500]="m.tipo === 'gasto'" [class.text-green-600]="m.tipo === 'ingreso'">{{ m.tipo === 'gasto' ? '−' : '+' }} {{ m.importe | hideAmount: 'currency' }}</span>
                                </a>
                            }
                        </div>
                    }
                </div>
            }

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
                                    @if (f.provisional) { <span class="kash-chip ml-1" pTooltip="El banco aún no lo ha contabilizado: el importe puede cambiar o desaparecer"><i class="pi pi-clock"></i>Pendiente en el banco</span> }
                                    @if (pareja(f); as otra) {
                                        <button type="button" class="kash-chip ml-1" (click)="alternarTraspaso(f)"
                                            [pTooltip]="f.comoTraspaso ? 'Se creará un traspaso (no cuenta como gasto ni ingreso). Clic para crearlo como ' + f.tipo : 'Clic para crearlo como traspaso con ' + otra.cuentaNombre">
                                            <i class="pi pi-arrow-right-arrow-left"></i>{{ f.comoTraspaso ? 'Traspaso ' + (f.tipo === 'gasto' ? 'a ' : 'desde ') + otra.cuentaNombre : '¿Traspaso?' }}
                                        </button>
                                    }
                                </div>
                            </div>
                            @if (f.comoTraspaso && pareja(f)) {
                                <span class="text-sm text-500">Traspaso entre tus cuentas</span>
                                <span></span>
                            } @else {
                                <p-autoComplete [(ngModel)]="f.categoriaNombre" [suggestions]="sugerencias()" (completeMethod)="filtrar($event, categorias())" placeholder="Categoría" appendTo="body" styleClass="w-full" inputStyleClass="w-full" />
                                <p-autoComplete [(ngModel)]="f.conceptoNombre" [suggestions]="sugerencias()" (completeMethod)="filtrar($event, conceptos())" placeholder="Concepto" appendTo="body" styleClass="w-full" inputStyleClass="w-full" />
                            }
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
    readonly bandeja = inject(BandejaBancoService);
    emparejados = this.bandeja.emparejados;
    verEmparejados = signal(false);
    verAutomaticos = signal(false);
    verSinConfirmar = signal(false);
    deshaciendo = signal<string | null>(null);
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
        // El servicio empareja primero lo que ya estaba apuntado y luego trae el resto.
        this.bandeja
            .cargar(true)
            .then(() => this.bandeja.pendientes())
            .then((lista) => this.filas.set(lista.map((m) => ({ ...m, incluir: !m.esDuplicado, comoTraspaso: !!m.traspasoConId }))))
            .catch(() => undefined)
            .finally(() => this.cargando.set(false));
        const nombres = (carga: Promise<{ nombre: string }[]>) => carga.then((l) => l.map((x) => x.nombre)).catch(() => [] as string[]);
        nombres(this.categoriaStore.getRecent(10000)).then((l) => this.categorias.set(l));
        nombres(this.conceptoStore.getRecent(10000)).then((l) => this.conceptos.set(l));
    }

    refrescar(): void {
        this.version.update((v) => v + 1);
    }

    async deshacerAutomatico(id: string): Promise<void> {
        this.deshaciendo.set(id);
        try {
            await this.banca.deshacerAutomatico(id);
            await this.bandeja.cargar(true);
            // Vuelve a la bandeja: se añade a las filas sin perder lo que ya estuviera editado.
            const vuelto = this.bandeja.pendientes().find((p) => p.id === id);
            if (vuelto && !this.filas().some((f) => f.id === id)) {
                this.filas.update((l) => [{ ...vuelto, incluir: true, comoTraspaso: !!vuelto.traspasoConId }, ...l]);
            }
            this.messages.add({ severity: 'info', summary: 'Deshecho', detail: 'Está otra vez en la bandeja y ya no se creará solo.' });
        } catch {
            // El interceptor HTTP ya muestra el error.
        } finally {
            this.deshaciendo.set(null);
        }
    }

    pareja(f: FilaPendiente): FilaPendiente | undefined {
        return f.traspasoConId ? this.filas().find((o) => o.id === f.traspasoConId) : undefined;
    }

    /** La pareja va junta: los dos lados son traspaso o ninguno. */
    alternarTraspaso(f: FilaPendiente): void {
        const otra = this.pareja(f);
        f.comoTraspaso = !f.comoTraspaso;
        if (otra) otra.comoTraspaso = f.comoTraspaso;
        this.refrescar();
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
        // Traspasos: parejas con los dos lados marcados; se crean desde el lado de la salida.
        const salidas = elegidas.filter((f) => f.comoTraspaso && f.tipo === 'gasto' && this.pareja(f)?.incluir);
        const enTraspaso = new Set(salidas.flatMap((f) => [f.id, f.traspasoConId!]));
        const sueltas = elegidas.filter((f) => !enTraspaso.has(f.id));
        this.procesando.set(true);
        try {
            const hechos: FilaPendiente[] = [];
            for (const f of salidas) {
                try {
                    await this.banca.confirmarTraspaso(f.id, f.traspasoConId!);
                    hechos.push(f, this.pareja(f)!);
                } catch {
                    // El interceptor ya muestra el error; la pareja se queda en la bandeja.
                }
            }
            this.quitar(hechos);
            if (!sueltas.length) {
                this.messages.add({ severity: 'success', summary: 'Traspasos creados', detail: `${hechos.length / 2} traspaso(s).` });
                return;
            }
            const r = await this.banca.confirmar(
                sueltas.map((f) => ({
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
            this.quitar(sueltas);
            const traspasos = hechos.length ? `, ${hechos.length / 2} traspaso(s)` : '';
            this.messages.add({ severity: 'success', summary: 'Movimientos creados', detail: `${r.gastosCreados} gasto(s) y ${r.ingresosCreados} ingreso(s)${traspasos}.` });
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
        // Contador del menú, provisionales del dashboard y "confirmado por el banco" al día.
        void this.bandeja.cargar(true);
    }
}
