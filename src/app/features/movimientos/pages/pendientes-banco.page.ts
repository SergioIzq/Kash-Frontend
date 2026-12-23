import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { PanelSkeletonComponent } from '@/shared/components/panel-skeleton.component';
import { EmptyStateComponent } from '@/shared/components/empty-state.component';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { InputTextModule } from 'primeng/inputtext';
import { AutoCompleteModule, AutoCompleteCompleteEvent } from 'primeng/autocomplete';
import { TooltipModule } from 'primeng/tooltip';
import { MessageService } from 'primeng/api';
import { BancaService, MovimientoBancoPendiente, MovimientoBancoResumen, ProgramadoCandidato } from '@/core/services/api/banca.service';
import { ReglaCategorizacionService } from '@/core/services/api/regla-categorizacion.service';
import { GastoService } from '@/core/services/api/gasto.service';
import { IngresoService } from '@/core/services/api/ingreso.service';
import { CategoriaStore } from '@/features/categorias/store/categoria.store';
import { ConceptoStore } from '@/features/conceptos/store/concepto.store';
import { HideAmountPipe } from '@/shared/pipes/hide-amount.pipe';
import { BandejaBancoService } from '@/core/services/bandeja-banco.service';
import { fechaIsoLocal } from '@/shared/utils/prevision.util';
import { DeshacerService } from '@/shared/components/deshacer-toast.component';
import { BuscarEnBancoComponent } from '../components/buscar-en-banco.component';
import { ConvertirTraspasoComponent, MovimientoATraspaso } from '@/shared/components/convertir-traspaso.component';

type Tipo = 'gasto' | 'ingreso';

interface FilaPendiente extends MovimientoBancoPendiente {
    incluir: boolean;
    /** Si tiene pareja: crear un traspaso en vez de gasto + ingreso (que inflarían las métricas). */
    comoTraspaso: boolean;
    /** Lo que propuso Kash, para saber si el usuario lo cambió y ofrecerle la regla. */
    categoriaOriginal: string;
    conceptoOriginal: string;
}

/** Movimientos del mismo comercio y tipo: se clasifican de una vez. Los traspasos van solos. */
interface Grupo {
    clave: string;
    titulo: string;
    tipo: Tipo;
    filas: FilaPendiente[];
    total: number;
}

/** Oferta de regla tras cambiar a mano la clasificación de un comercio. */
interface OfertaRegla {
    patron: string;
    tipo: Tipo;
    categoriaNombre: string;
    conceptoNombre: string;
    proveedorNombre: string | null;
}

const CONCEPTO_POR_DEFECTO = 'importado del banco';
const SIN_CLASIFICAR = 'sin clasificar';
const DIAS_USO = 120;
const CHIPS = 5;

/**
 * Bandeja "Nuevos del banco": movimientos leídos por la conexión bancaria, ya clasificados por el backend
 * (reglas, historial, tipo de comercio). Se agrupan por comercio para clasificar de una vez, y cada grupo
 * puede convertirse en regla. Nada se crea sin que el usuario lo acepte.
 */
@Component({
    selector: 'app-pendientes-banco-page',
    standalone: true,
    imports: [PanelSkeletonComponent, EmptyStateComponent, CommonModule, FormsModule, RouterModule, ButtonModule, CheckboxModule, InputTextModule, AutoCompleteModule, TooltipModule, HideAmountPipe, ConvertirTraspasoComponent, BuscarEnBancoComponent],
    changeDetection: ChangeDetectionStrategy.OnPush,
    styles: [
        `
            .grupo-cabecera { cursor: pointer; }
            .grupo-hijos { border-left: 3px solid var(--surface-200); margin-left: 1rem; }
            .chips { display: flex; flex-wrap: wrap; gap: 0.3rem; margin-top: 0.35rem; }
        `
    ],
    template: `
        <div class="card">
            <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div>
                    <h2 class="text-2xl font-bold m-0 flex items-center gap-2"><i class="pi pi-inbox text-primary"></i> Nuevos del banco</h2>
                    <span class="text-500 text-sm">Agrupados por comercio: clasifica cada grupo una vez y conviértelo en regla para que la próxima vez llegue clasificado.</span>
                </div>
                @if (filas().length) {
                    <div class="flex flex-wrap gap-2">
                        <p-button label="Descartar" icon="pi pi-times" severity="secondary" [outlined]="true" [disabled]="!seleccionadas().length || procesando()" (onClick)="descartar()" />
                        <p-button [label]="'Crear ' + seleccionadas().length" icon="pi pi-check" [disabled]="!seleccionadas().length" [loading]="procesando()" (onClick)="confirmar()" />
                    </div>
                }
            </div>

            <!-- Reglas: ofrecidas tras cambiar a mano una clasificación -->
            @for (o of ofertas(); track o.patron + o.tipo) {
                <div class="surface-50 border-round p-3 mb-2 text-sm flex flex-wrap items-center gap-2">
                    <i class="pi pi-bolt text-primary"></i>
                    <span class="flex-1">¿Clasificar siempre así lo de <strong>{{ o.patron }}</strong>? {{ o.categoriaNombre }} / {{ o.conceptoNombre }}</span>
                    <p-button label="Sí, crear regla" size="small" [loading]="creandoRegla()" (onClick)="aceptarOferta(o)" />
                    <p-button label="No" size="small" [text]="true" severity="secondary" (onClick)="quitarOferta(o)" />
                </div>
            }

            <!-- Editor de regla (desde una fila o un grupo) -->
            @if (reglaEnEdicion(); as r) {
                <div class="surface-50 border-round-lg p-3 mb-3 border surface-border flex flex-col gap-2">
                    <span class="text-sm font-semibold">Nueva regla</span>
                    <small class="text-500">
                        Los movimientos que contengan este texto se clasificarán como <strong>{{ r.categoriaNombre }}</strong> / {{ r.conceptoNombre }}@if (r.proveedorNombre) { · proveedor {{ r.proveedorNombre }} }.
                        Deja solo lo que no cambia de un mes a otro.
                    </small>
                    <div class="flex flex-wrap gap-2 items-center">
                        <input pInputText class="flex-1 min-w-[12rem]" [ngModel]="r.patron" (ngModelChange)="patronEnEdicion($event)" aria-label="Texto de la regla" />
                        <p-button label="Crear regla" icon="pi pi-check" size="small" [loading]="creandoRegla()" [disabled]="!r.patron.trim()" (onClick)="crearRegla(r)" />
                        <p-button label="Cancelar" size="small" [text]="true" severity="secondary" (onClick)="reglaEnEdicion.set(null)" />
                    </div>
                </div>
            }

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
                        <span class="flex-1">{{ bandeja.automaticos().length }} movimiento(s) creados automáticamente esta semana porque encajan con tus reglas o programados.</span>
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
                                <div class="flex flex-wrap items-center justify-end gap-x-3 py-1 border-bottom-1 surface-border">
                                    <a [routerLink]="m.tipo === 'gasto' ? '/gastos' : '/ingresos'" class="flex flex-1 justify-between gap-3 text-900 no-underline" style="min-width: min(16rem, 100%)">
                                        <span class="truncate"><span class="text-500 mr-2">{{ m.fecha | date: 'dd/MM' }}</span>{{ m.descripcion }} <span class="text-500">· {{ m.cuentaNombre }}</span></span>
                                        <span class="whitespace-nowrap" [class.text-red-500]="m.tipo === 'gasto'" [class.text-green-600]="m.tipo === 'ingreso'">{{ m.tipo === 'gasto' ? '−' : '+' }} {{ m.importe | hideAmount: 'currency' }}</span>
                                    </a>
                                    <span class="flex gap-1">
                                        <p-button label="Buscar en el banco" icon="pi pi-search" size="small" [text]="true" [disabled]="!!verificando()" (onClick)="buscarEnBanco(m)" />
                                        <p-button label="Ya está verificado" size="small" [text]="true" severity="secondary" [loading]="verificando() === m.id" [disabled]="!!verificando()" pTooltip="Lo das por bueno aunque el banco no lo confirme: no se vuelve a avisar" (onClick)="verificar(m)" />
                                    </span>
                                </div>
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
                    Seleccionar todos ({{ filas().length }} movimientos en {{ grupos().length }} grupos)
                </label>

                <div class="kash-list">
                    @for (g of grupos(); track g.clave) {
                        @if (g.filas.length === 1) {
                            <ng-container *ngTemplateOutlet="fila; context: { $implicit: g.filas[0] }" />
                        } @else {
                            <!-- Cabecera del grupo: lo que se elija aquí se aplica a todos sus movimientos -->
                            <div class="kash-pendiente" [class.opacity-60]="!algunaIncluida(g)">
                                <p-checkbox [binary]="true" [ngModel]="todasIncluidas(g)" (ngModelChange)="incluirGrupo(g, $event)" [ariaLabel]="'Incluir ' + g.titulo" />
                                <div class="min-w-0">
                                    <div class="font-medium text-900 truncate grupo-cabecera" role="button" tabindex="0" (click)="alternarGrupo(g)" (keydown.enter)="alternarGrupo(g)">
                                        <i class="pi text-xs mr-1" [class.pi-chevron-down]="abierto(g)" [class.pi-chevron-right]="!abierto(g)"></i>
                                        {{ g.titulo }} <span class="kash-chip ml-1">{{ g.filas.length }} movimientos</span>
                                    </div>
                                    <div class="text-xs text-500">
                                        {{ g.filas[g.filas.length - 1].fecha | date: 'd MMM' }} – {{ g.filas[0].fecha | date: 'd MMM yyyy' }} · {{ g.filas[0].banco }} → {{ g.filas[0].cuentaNombre }}
                                        @if (g.filas[0].reglaAplicada) { <i class="pi pi-bolt text-primary ml-1" [pTooltip]="'Clasificado por la regla: ' + g.filas[0].reglaPatron"></i> }
                                        <button type="button" class="kash-chip ml-1" (click)="abrirRegla(g.filas[0])" pTooltip="Que la próxima vez llegue ya clasificado"><i class="pi pi-bolt"></i>Crear regla</button>
                                    </div>
                                    @if (!g.filas[0].reglaAplicada) {
                                        <div class="chips">
                                            @for (c of frecuentes(g.tipo); track c) {
                                                <button type="button" class="kash-chip-filter" (click)="elegirCategoria(g.filas, c)">{{ c }}</button>
                                            }
                                        </div>
                                    }
                                </div>
                                <p-autoComplete [ngModel]="g.filas[0].categoriaNombre" (ngModelChange)="elegirCategoria(g.filas, $event)" [suggestions]="sugerencias()" (completeMethod)="filtrar($event, categorias())" placeholder="Categoría" appendTo="body" styleClass="w-full" inputStyleClass="w-full" />
                                <p-autoComplete [ngModel]="g.filas[0].conceptoNombre" (ngModelChange)="asignar(g.filas, 'conceptoNombre', $event)" [suggestions]="sugerencias()" (completeMethod)="filtrar($event, conceptos())" placeholder="Concepto" appendTo="body" styleClass="w-full" inputStyleClass="w-full" />
                                <span class="font-semibold whitespace-nowrap text-right" [class.text-red-500]="g.tipo === 'gasto'" [class.text-green-600]="g.tipo === 'ingreso'">
                                    {{ g.tipo === 'gasto' ? '−' : '+' }} {{ g.total | hideAmount: 'currency' }}
                                </span>
                            </div>
                            @if (abierto(g)) {
                                <div class="grupo-hijos">
                                    @for (f of g.filas; track f.id) {
                                        <ng-container *ngTemplateOutlet="fila; context: { $implicit: f }" />
                                    }
                                </div>
                            }
                        }
                    }
                </div>
            }
        </div>

        <ng-template #fila let-f>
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
                        } @else {
                            @if (f.traspasoCuentaNombre) {
                                <button type="button" class="kash-chip kash-chip-warn ml-1" (click)="abrirTraspaso(f)" pTooltip="La descripción menciona otra cuenta tuya: si es dinero que mueves entre tus cuentas, no es un gasto ni un ingreso">
                                    <i class="pi pi-arrow-right-arrow-left"></i>¿Traspaso {{ f.tipo === 'gasto' ? 'a' : 'desde' }} {{ f.traspasoCuentaNombre }}?
                                </button>
                            } @else {
                                <button type="button" class="kash-chip ml-1" (click)="abrirTraspaso(f)" pTooltip="Dinero que mueves a o desde otra cuenta tuya (aunque no esté vinculada): no cuenta como gasto ni ingreso"><i class="pi pi-arrow-right-arrow-left"></i>Es un traspaso</button>
                            }
                            @if (!f.reglaAplicada) {
                                <button type="button" class="kash-chip ml-1" (click)="abrirRegla(f)" pTooltip="Que la próxima vez llegue ya clasificado"><i class="pi pi-bolt"></i>Crear regla</button>
                            }
                        }
                    </div>
                    @if (f.programadosCandidatos?.length) {
                        <div class="flex flex-wrap items-center gap-1 mt-1 text-xs">
                            @for (c of f.programadosCandidatos; track c.programadoId + c.fechaPrevista) {
                                <button type="button" class="kash-chip kash-chip-warn" [disabled]="procesando()" (click)="confirmarProgramado(f, c)"
                                    [pTooltip]="'Lo registra con la clasificación del programado (previsto el ' + (c.fechaPrevista | date: 'd MMM') + ')'">
                                    <i class="pi pi-calendar"></i>¿Es {{ c.nombre }}?
                                </button>
                            }
                            <button type="button" class="kash-chip" [disabled]="procesando()" (click)="rechazarProgramado(f)" pTooltip="No es ninguno de estos programados: sigue como un movimiento normal">
                                <i class="pi pi-times"></i>No
                            </button>
                        </div>
                    }
                    @if (!f.reglaAplicada && !(f.comoTraspaso && pareja(f))) {
                        <div class="chips">
                            @for (c of frecuentes(f.tipo); track c) {
                                <button type="button" class="kash-chip-filter" (click)="elegirCategoria([f], c)">{{ c }}</button>
                            }
                        </div>
                    }
                </div>
                @if (f.comoTraspaso && pareja(f)) {
                    <span class="text-sm text-500">Traspaso entre tus cuentas</span>
                    <span></span>
                } @else {
                    <p-autoComplete [ngModel]="f.categoriaNombre" (ngModelChange)="elegirCategoria([f], $event)" [suggestions]="sugerencias()" (completeMethod)="filtrar($event, categorias())" placeholder="Categoría" appendTo="body" styleClass="w-full" inputStyleClass="w-full" />
                    <p-autoComplete [(ngModel)]="f.conceptoNombre" [suggestions]="sugerencias()" (completeMethod)="filtrar($event, conceptos())" placeholder="Concepto" appendTo="body" styleClass="w-full" inputStyleClass="w-full" />
                }
                <span class="font-semibold whitespace-nowrap text-right" [class.text-red-500]="f.tipo === 'gasto'" [class.text-green-600]="f.tipo === 'ingreso'">
                    {{ f.tipo === 'gasto' ? '−' : '+' }} {{ f.importe | hideAmount: 'currency' }}
                </span>
            </div>
        </ng-template>

        <app-convertir-traspaso [(visible)]="traspasoVisible" [movimiento]="traspasoMovimiento()" (hecho)="traspasoHecho($event)" />
        <app-buscar-en-banco [(visible)]="buscarVisible" [movimiento]="buscarMovimiento()" (hecho)="enlazado($event)" (verificar)="verificar($event)" />
    `
})
export class PendientesBancoPage {
    private readonly banca = inject(BancaService);
    private readonly reglaService = inject(ReglaCategorizacionService);
    private readonly gastoService = inject(GastoService);
    private readonly ingresoService = inject(IngresoService);
    private readonly messages = inject(MessageService);
    private readonly categoriaStore = inject(CategoriaStore);
    private readonly conceptoStore = inject(ConceptoStore);
    private readonly deshacer = inject(DeshacerService);
    readonly bandeja = inject(BandejaBancoService);

    filas = signal<FilaPendiente[]>([]);
    emparejados = this.bandeja.emparejados;
    verEmparejados = signal(false);
    verAutomaticos = signal(false);
    verSinConfirmar = signal(false);
    deshaciendo = signal<string | null>(null);
    cargando = signal(true);
    procesando = signal(false);
    creandoRegla = signal(false);
    categorias = signal<string[]>([]);
    conceptos = signal<string[]>([]);
    sugerencias = signal<string[]>([]);
    ofertas = signal<OfertaRegla[]>([]);
    /** Id del movimiento del aviso que se está dando por verificado. */
    verificando = signal<string | null>(null);
    buscarVisible = signal(false);
    buscarMovimiento = signal<MovimientoBancoResumen | null>(null);
    traspasoVisible = signal(false);
    traspasoMovimiento = signal<MovimientoATraspaso | null>(null);
    reglaEnEdicion = signal<OfertaRegla | null>(null);
    private abiertos = signal<Set<string>>(new Set());
    /** Uso reciente: categorías más usadas por tipo y concepto más usado por categoría. */
    private uso = signal<{ categorias: Record<Tipo, string[]>; concepto: Map<string, string> }>({ categorias: { gasto: [], ingreso: [] }, concepto: new Map() });
    /** Se incrementa al tocar filas: son objetos mutables (ngModel) y los computed no lo verían. */
    private version = signal(0);

    seleccionadas = computed(() => (this.version(), this.filas().filter((f) => f.incluir)));
    todas = computed(() => this.seleccionadas().length === this.filas().length);

    grupos = computed<Grupo[]>(() => {
        this.version();
        const grupos = new Map<string, Grupo>();
        for (const f of this.filas()) {
            // Los traspasos y lo que no tiene patrón van solos.
            const clave = f.traspasoConId || f.programadosCandidatos?.length || !f.patronSugerido ? `id:${f.id}` : `${f.tipo}|${f.patronSugerido.toLowerCase()}`;
            const g = grupos.get(clave) ?? { clave, titulo: f.patronSugerido ?? f.descripcion, tipo: f.tipo, filas: [], total: 0 };
            g.filas.push(f);
            g.total += f.importe;
            grupos.set(clave, g);
        }
        return [...grupos.values()];
    });

    constructor() {
        // El servicio empareja primero lo que ya estaba apuntado y luego trae el resto.
        this.bandeja
            .cargar(true)
            .then(() => this.bandeja.pendientes())
            .then((lista) =>
                this.filas.set(
                    lista.map((m) => ({ ...m, incluir: !m.esDuplicado && !m.traspasoCuentaId, comoTraspaso: !!m.traspasoConId, categoriaOriginal: m.categoriaNombre, conceptoOriginal: m.conceptoNombre }))
                )
            )
            .catch(() => undefined)
            .finally(() => this.cargando.set(false));
        const nombres = (carga: Promise<{ nombre: string }[]>) => carga.then((l) => l.map((x) => x.nombre)).catch(() => [] as string[]);
        nombres(this.categoriaStore.getRecent(10000)).then((l) => this.categorias.set(l));
        nombres(this.conceptoStore.getRecent(10000)).then((l) => this.conceptos.set(l));
        this.cargarUso();
    }

    refrescar(): void {
        this.version.update((v) => v + 1);
    }

    // ── Grupos ───────────────────────────────────────────────
    abierto(g: Grupo): boolean {
        return this.abiertos().has(g.clave);
    }

    alternarGrupo(g: Grupo): void {
        this.abiertos.update((s) => {
            const n = new Set(s);
            if (n.has(g.clave)) n.delete(g.clave);
            else n.add(g.clave);
            return n;
        });
    }

    todasIncluidas(g: Grupo): boolean {
        return g.filas.every((f) => f.incluir);
    }

    algunaIncluida(g: Grupo): boolean {
        return g.filas.some((f) => f.incluir);
    }

    incluirGrupo(g: Grupo, valor: boolean): void {
        g.filas.forEach((f) => (f.incluir = valor));
        this.refrescar();
    }

    asignar(filas: FilaPendiente[], campo: 'categoriaNombre' | 'conceptoNombre', valor: string): void {
        filas.forEach((f) => (f[campo] = valor ?? ''));
        this.refrescar();
    }

    /** Pone la categoría y, si el concepto sigue siendo el genérico, el que más usas con ella. */
    elegirCategoria(filas: FilaPendiente[], categoria: string): void {
        const concepto = this.uso().concepto.get((categoria ?? '').toLowerCase());
        for (const f of filas) {
            f.categoriaNombre = categoria ?? '';
            const generico = !f.conceptoNombre?.trim() || f.conceptoNombre.trim().toLowerCase() === CONCEPTO_POR_DEFECTO;
            if (concepto && generico) f.conceptoNombre = concepto;
        }
        this.refrescar();
    }

    frecuentes(tipo: Tipo): string[] {
        return this.uso().categorias[tipo];
    }

    // ── Reglas ───────────────────────────────────────────────
    abrirRegla(f: FilaPendiente): void {
        this.reglaEnEdicion.set(this.reglaDe(f));
    }

    patronEnEdicion(patron: string): void {
        this.reglaEnEdicion.update((r) => (r ? { ...r, patron } : r));
    }

    async crearRegla(r: OfertaRegla): Promise<void> {
        if (await this.guardarRegla(r)) this.reglaEnEdicion.set(null);
    }

    async aceptarOferta(o: OfertaRegla): Promise<void> {
        if (await this.guardarRegla(o)) this.quitarOferta(o);
    }

    quitarOferta(o: OfertaRegla): void {
        this.ofertas.update((l) => l.filter((x) => x !== o));
    }

    /** Crea la regla y la aplica ya a lo que coincide en la bandeja. */
    private async guardarRegla(r: OfertaRegla): Promise<boolean> {
        const patron = r.patron.trim();
        if (!patron) return false;
        this.creandoRegla.set(true);
        try {
            await firstValueFrom(
                this.reglaService.create({
                    patron,
                    tipo: r.tipo,
                    categoriaNombre: r.categoriaNombre,
                    conceptoNombre: r.conceptoNombre || null,
                    proveedorNombre: r.proveedorNombre,
                    formaPagoNombre: null,
                    prioridad: 0,
                    activo: true
                })
            );
            const p = patron.toLowerCase();
            const coinciden = this.filas().filter((f) => f.tipo === r.tipo && f.descripcion.toLowerCase().includes(p));
            for (const f of coinciden) {
                f.categoriaNombre = r.categoriaNombre;
                f.conceptoNombre = r.conceptoNombre;
                if (r.proveedorNombre) f.proveedorNombre = r.proveedorNombre;
                f.reglaAplicada = true;
                f.reglaPatron = patron;
            }
            this.refrescar();
            this.messages.add({ severity: 'success', summary: 'Regla creada', detail: `"${patron}" se aplicará solo${coinciden.length ? ` (y ya a ${coinciden.length} de la bandeja)` : ''}.` });
            return true;
        } catch {
            return false; // El interceptor HTTP ya muestra el error.
        } finally {
            this.creandoRegla.set(false);
        }
    }

    private reglaDe(f: FilaPendiente): OfertaRegla {
        return {
            patron: f.patronSugerido ?? f.descripcion,
            tipo: f.tipo,
            categoriaNombre: f.categoriaNombre,
            conceptoNombre: f.conceptoNombre,
            proveedorNombre: f.tipo === 'gasto' ? (f.proveedorNombre ?? f.contraparte ?? null) : null
        };
    }

    /** Uso de los últimos meses: las 5 categorías más usadas por tipo y el concepto más usado con cada una. */
    private async cargarUso(): Promise<void> {
        const hasta = new Date();
        const desde = new Date(hasta.getFullYear(), hasta.getMonth(), hasta.getDate() - DIAS_USO);
        const [d, h] = [fechaIsoLocal(desde), fechaIsoLocal(hasta)];
        const [gastos, ingresos] = await Promise.all([
            firstValueFrom(this.gastoService.getGastosPorPeriodo(d, h)).then((r) => r.pagina?.items ?? []).catch(() => []),
            firstValueFrom(this.ingresoService.getIngresosPorPeriodo(d, h)).then((r) => r.pagina?.items ?? []).catch(() => [])
        ]);
        const contar = (lista: { categoriaNombre?: string | null; conceptoNombre?: string | null }[]) => {
            const porCategoria = new Map<string, { nombre: string; n: number; conceptos: Map<string, number> }>();
            for (const m of lista) {
                const nombre = m.categoriaNombre?.trim();
                if (!nombre || nombre.toLowerCase() === SIN_CLASIFICAR) continue;
                const c = porCategoria.get(nombre.toLowerCase()) ?? { nombre, n: 0, conceptos: new Map() };
                c.n++;
                if (m.conceptoNombre) c.conceptos.set(m.conceptoNombre, (c.conceptos.get(m.conceptoNombre) ?? 0) + 1);
                porCategoria.set(nombre.toLowerCase(), c);
            }
            return [...porCategoria.values()].sort((a, b) => b.n - a.n);
        };
        const cg = contar(gastos);
        const ci = contar(ingresos);
        const concepto = new Map<string, string>();
        for (const c of [...ci, ...cg]) {
            const masUsado = [...c.conceptos.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
            if (masUsado) concepto.set(c.nombre.toLowerCase(), masUsado);
        }
        this.uso.set({ categorias: { gasto: cg.slice(0, CHIPS).map((c) => c.nombre), ingreso: ci.slice(0, CHIPS).map((c) => c.nombre) }, concepto });
    }

    // ── Acciones ─────────────────────────────────────────────
    async deshacerAutomatico(id: string): Promise<void> {
        this.deshaciendo.set(id);
        try {
            await this.banca.deshacerAutomatico(id);
            await this.bandeja.cargar(true);
            // Vuelve a la bandeja: se añade a las filas sin perder lo que ya estuviera editado.
            const vuelto = this.bandeja.pendientes().find((p) => p.id === id);
            if (vuelto && !this.filas().some((f) => f.id === id)) {
                this.filas.update((l) => [{ ...vuelto, incluir: true, comoTraspaso: !!vuelto.traspasoConId, categoriaOriginal: vuelto.categoriaNombre, conceptoOriginal: vuelto.conceptoNombre }, ...l]);
            }
            this.messages.add({ severity: 'info', summary: 'Deshecho', detail: 'Está otra vez en la bandeja y ya no se creará solo.' });
        } catch {
            // El interceptor HTTP ya muestra el error.
        } finally {
            this.deshaciendo.set(null);
        }
    }

    buscarEnBanco(m: MovimientoBancoResumen): void {
        this.buscarMovimiento.set(m);
        this.buscarVisible.set(true);
    }

    /** El movimiento del banco puede ser uno de los pendientes: sale también de la bandeja. */
    async enlazado(movimientoBancoId: string): Promise<void> {
        this.filas.update((l) => l.filter((f) => f.id !== movimientoBancoId));
        await this.bandeja.cargar(true);
    }

    async verificar(m: MovimientoBancoResumen): Promise<void> {
        this.verificando.set(m.id);
        try {
            await this.banca.verificar(m);
            await this.bandeja.cargar(true);
            this.deshacer.ofrecer('Marcado como verificado', () => this.banca.quitarVerificacion(m.id).then(() => this.bandeja.cargar(true)), 'pi pi-check');
        } catch {
            // El interceptor HTTP ya muestra el error.
        } finally {
            this.verificando.set(null);
        }
    }

    /** Es esa ocurrencia del programado: se crea con su clasificación y la próxima vez se reconoce sola. */
    async confirmarProgramado(f: FilaPendiente, c: ProgramadoCandidato): Promise<void> {
        this.procesando.set(true);
        try {
            await this.banca.confirmarProgramado(f.id, c);
            this.quitar([f]);
            this.messages.add({ severity: 'success', summary: 'Recibo registrado', detail: `${c.nombre}: la próxima vez se reconocerá solo.` });
        } catch {
            // El interceptor HTTP ya muestra el error.
        } finally {
            this.procesando.set(false);
        }
    }

    async rechazarProgramado(f: FilaPendiente): Promise<void> {
        this.procesando.set(true);
        try {
            await this.banca.rechazarProgramado(f.id);
            this.filas.update((l) => l.map((x) => (x.id === f.id ? { ...x, programadosCandidatos: null } : x)));
        } catch {
            // El interceptor HTTP ya muestra el error.
        } finally {
            this.procesando.set(false);
        }
    }

    abrirTraspaso(f: FilaPendiente): void {
        this.traspasoMovimiento.set({
            origen: 'pendiente',
            id: f.id,
            tipo: f.tipo,
            descripcion: f.descripcion,
            importe: f.importe,
            cuentaNombre: f.cuentaNombre,
            cuentaSugeridaId: f.traspasoCuentaId
        });
        this.traspasoVisible.set(true);
    }

    traspasoHecho(m: MovimientoATraspaso): void {
        this.quitar(this.filas().filter((f) => f.id === m.id));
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

            // Reglas que Kash ha creado solo (mismo comercio clasificado igual varias veces).
            const creadas = r.reglasCreadas ?? [];
            for (const regla of creadas) {
                this.messages.add({ severity: 'info', summary: 'Regla creada automáticamente', detail: `${regla}: la próxima vez llegará ya clasificado.`, life: 6000 });
            }
            this.ofrecerReglas(sueltas, creadas);
        } finally {
            this.procesando.set(false);
        }
    }

    /** Lo que el usuario reclasificó a mano y aún no tiene regla: se le ofrece crearla. */
    private ofrecerReglas(confirmadas: FilaPendiente[], creadas: string[]): void {
        const yaCreadas = new Set(creadas.map((c) => c.split(' → ')[0].trim().toLowerCase()));
        const nuevas = new Map<string, OfertaRegla>();
        for (const f of confirmadas) {
            const cambiada = f.categoriaNombre !== f.categoriaOriginal || f.conceptoNombre !== f.conceptoOriginal;
            if (!cambiada || f.reglaAplicada || !f.patronSugerido || f.categoriaNombre.trim().toLowerCase() === SIN_CLASIFICAR) continue;
            const clave = `${f.tipo}|${f.patronSugerido.toLowerCase()}`;
            if (yaCreadas.has(f.patronSugerido.toLowerCase()) || nuevas.has(clave)) continue;
            nuevas.set(clave, this.reglaDe(f));
        }
        if (nuevas.size) this.ofertas.update((l) => [...l, ...nuevas.values()]);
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
