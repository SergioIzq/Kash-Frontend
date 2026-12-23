import { Component, ChangeDetectionStrategy, ElementRef, HostListener, computed, inject, signal, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { DialogModule } from 'primeng/dialog';
import { firstValueFrom } from 'rxjs';
import { GastoService } from '@/core/services/api/gasto.service';
import { IngresoService } from '@/core/services/api/ingreso.service';
import { ConceptoService } from '@/core/services/api/concepto.service';
import { ProveedorService } from '@/core/services/api/proveedor.service';
import { PersonaService } from '@/core/services/api/persona.service';
import { CuentaService } from '@/core/services/api/cuenta.service';
import { CategoriaService } from '@/core/services/api/categoria.service';
import { hayDialogoAbierto } from '@/layout/service/atajos.service';
import { LayoutService } from '@/layout/service/layout.service';

interface Resultado {
    grupo: string;
    icono: string;
    titulo: string;
    detalle: string;
    ruta?: string[];
    query?: Record<string, string>;
    /** Acciones que no navegan (ocultar importes, cambiar tema…). */
    ejecutar?: () => void;
}

/** Quita tildes y mayúsculas para comparar ("analisis" encuentra "Análisis"). */
const normalizar = (t: string) => t.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

const RETARDO_MS = 300;
const POR_GRUPO = 5;

/**
 * Buscador global (Ctrl+K o /): acciones y pantallas de la app (sin escribir, como sugerencias) y, desde 2 letras,
 * movimientos y catálogos. Categorías y cuentas llevan a sus gastos filtrados.
 */
@Component({
    selector: 'app-busqueda-global',
    standalone: true,
    imports: [CommonModule, FormsModule, DialogModule],
    changeDetection: ChangeDetectionStrategy.OnPush,
    styles: [
        `
            .resultado { display: flex; align-items: center; gap: 0.75rem; padding: 0.6rem 0.75rem; border-radius: 8px; cursor: pointer; }
            .resultado.activo, .resultado:hover { background: var(--surface-hover); }
            .grupo { font-size: 0.7rem; font-weight: 700; text-transform: uppercase; color: var(--text-color-secondary); padding: 0.75rem 0.75rem 0.25rem; }
            kbd { font-size: 0.7rem; border: 1px solid var(--surface-border); border-radius: 4px; padding: 0 0.3rem; }
        `
    ],
    template: `
        <button type="button" class="layout-topbar-action" (click)="abrir()" title="Buscar (Ctrl+K o /)" aria-label="Buscar">
            <i class="pi pi-search"></i>
        </button>

        <p-dialog [(visible)]="visible" [modal]="true" [dismissableMask]="true" [showHeader]="false" position="top" [style]="{ width: '40rem', maxWidth: '94vw', marginTop: '10vh' }" (onShow)="enfocar()" (onHide)="limpiar()">
            <div class="flex items-center gap-2 pt-3 pb-2 border-bottom-1 surface-border">
                <i class="pi pi-search text-500"></i>
                <input #campo type="text" class="flex-1 border-none outline-none bg-transparent text-lg text-color" placeholder="Busca o escribe una acción: «nuevo gasto», «presupuestos»…" [ngModel]="texto()" (ngModelChange)="buscar($event)" (keydown)="teclado($event)" />
                <kbd>Esc</kbd>
            </div>

            <div class="py-2" style="max-height: 60vh; overflow-y: auto">
                @if (buscando() && resultados().length === 0) {
                    <div class="text-500 text-sm p-3">Buscando…</div>
                } @else if (resultados().length === 0) {
                    <div class="text-500 text-sm p-3">Sin resultados para «{{ texto() }}».</div>
                } @else {
                    @for (r of resultados(); track $index; let i = $index) {
                        @if (i === 0 || resultados()[i - 1].grupo !== r.grupo) {
                            <div class="grupo">{{ r.grupo }}</div>
                        }
                        <div class="resultado" [class.activo]="i === activo()" (click)="ir(r)" (mouseenter)="activo.set(i)">
                            <i [class]="r.icono + ' text-500'"></i>
                            <div class="flex flex-col min-w-0">
                                <span class="font-medium truncate">{{ r.titulo }}</span>
                                @if (r.detalle) { <span class="text-xs text-500 truncate">{{ r.detalle }}</span> }
                            </div>
                        </div>
                    }
                    @if (texto().trim().length < 2) {
                        <div class="text-500 text-xs px-3 pt-2">Escribe 2 letras para buscar también en tus movimientos. ↑ ↓ y Enter para abrir.</div>
                    }
                }
            </div>
        </p-dialog>
    `
})
export class AppBusquedaGlobal {
    private readonly router = inject(Router);
    private readonly gastoService = inject(GastoService);
    private readonly ingresoService = inject(IngresoService);
    private readonly conceptoService = inject(ConceptoService);
    private readonly proveedorService = inject(ProveedorService);
    private readonly personaService = inject(PersonaService);
    private readonly cuentaService = inject(CuentaService);
    private readonly categoriaService = inject(CategoriaService);

    private readonly campo = viewChild<ElementRef<HTMLInputElement>>('campo');

    visible = false;
    private readonly layout = inject(LayoutService);

    texto = signal('');
    /** Lo que devuelve el servidor para el texto actual. */
    private readonly remotos = signal<Resultado[]>([]);

    private readonly acciones: Resultado[] = [
        { grupo: 'Acciones', icono: 'pi pi-plus', titulo: 'Nuevo gasto', detalle: 'añadir registrar apuntar', ruta: ['/gastos'], query: { nuevo: '1' } },
        { grupo: 'Acciones', icono: 'pi pi-plus', titulo: 'Nuevo ingreso', detalle: 'añadir registrar cobro nomina', ruta: ['/ingresos'], query: { nuevo: '1' } },
        { grupo: 'Acciones', icono: 'pi pi-bolt', titulo: 'Alta rápida', detalle: 'nuevo gasto ingreso', ruta: ['/alta-rapida'] },
        { grupo: 'Acciones', icono: 'pi pi-eye-slash', titulo: 'Ocultar / mostrar importes', detalle: 'privacidad cifras', ejecutar: () => this.layout.toggleAmountsVisibility() },
        { grupo: 'Acciones', icono: 'pi pi-moon', titulo: 'Cambiar tema (claro, oscuro, automático)', detalle: 'modo oscuro noche', ejecutar: () => this.layout.ciclarTema() },
        { grupo: 'Pantallas', icono: 'pi pi-home', titulo: 'Inicio', detalle: 'dashboard panel', ruta: ['/'] },
        { grupo: 'Pantallas', icono: 'pi pi-arrow-down', titulo: 'Gastos', detalle: 'movimientos', ruta: ['/gastos'] },
        { grupo: 'Pantallas', icono: 'pi pi-arrow-up', titulo: 'Ingresos', detalle: 'movimientos', ruta: ['/ingresos'] },
        { grupo: 'Pantallas', icono: 'pi pi-chart-bar', titulo: 'Presupuestos', detalle: 'limites', ruta: ['/presupuestos'] },
        { grupo: 'Pantallas', icono: 'pi pi-flag', titulo: 'Objetivos', detalle: 'ahorro metas', ruta: ['/objetivos'] },
        { grupo: 'Pantallas', icono: 'pi pi-calendar', titulo: 'Resumen mensual', detalle: 'mes', ruta: ['/resumen-mensual'] },
        { grupo: 'Pantallas', icono: 'pi pi-chart-line', titulo: 'Análisis', detalle: 'estadisticas graficos', ruta: ['/analisis'] },
        { grupo: 'Pantallas', icono: 'pi pi-credit-card', titulo: 'Cuentas', detalle: 'saldos bancos', ruta: ['/cuentas'] },
        { grupo: 'Pantallas', icono: 'pi pi-inbox', titulo: 'Bandeja del banco', detalle: 'pendientes revisar', ruta: ['/movimientos/banco'] },
        { grupo: 'Pantallas', icono: 'pi pi-sync', titulo: 'Gastos programados', detalle: 'recurrentes suscripciones', ruta: ['/gastos-programados'] },
        { grupo: 'Pantallas', icono: 'pi pi-users', titulo: 'Gastos compartidos', detalle: 'deudas', ruta: ['/compartidos'] },
        { grupo: 'Pantallas', icono: 'pi pi-question-circle', titulo: 'Ayuda', detalle: 'atajos', ruta: ['/ayuda'] }
    ];

    /** Acciones y pantallas que encajan con lo escrito (todas si no hay texto), y después los datos del servidor. */
    resultados = computed<Resultado[]>(() => {
        const t = normalizar(this.texto().trim());
        const acciones = this.acciones.filter((a) => !t || normalizar(`${a.titulo} ${a.detalle}`).includes(t)).map((a) => ({ ...a, detalle: '' }));
        return [...(t ? acciones.slice(0, 4) : acciones), ...(t.length >= 2 ? this.remotos() : [])];
    });
    buscando = signal(false);
    activo = signal(0);

    private temporizador: ReturnType<typeof setTimeout> | null = null;
    private ultimaBusqueda = 0;

    @HostListener('document:keydown', ['$event'])
    atajo(event: KeyboardEvent): void {
        const escribiendo = (event.target as HTMLElement | null)?.closest('input, textarea, select, [contenteditable="true"]');
        const ctrlK = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k';
        if (!ctrlK && (event.key !== '/' || escribiendo)) return;

        // Con un diálogo o panel delante no se abre: elegir un resultado navegaría y perdería lo que haya a medias.
        const libre = !hayDialogoAbierto();
        // Ctrl+K se cancela siempre para que el navegador no lleve el foco a su barra de búsqueda.
        if (ctrlK || libre) event.preventDefault();
        if (libre) this.abrir();
    }

    abrir(): void {
        this.visible = true;
    }

    enfocar(): void {
        setTimeout(() => this.campo()?.nativeElement.focus());
    }

    limpiar(): void {
        this.texto.set('');
        this.remotos.set([]);
        this.activo.set(0);
    }

    buscar(texto: string): void {
        this.texto.set(texto);
        this.activo.set(0);
        if (this.temporizador) clearTimeout(this.temporizador);
        if (texto.trim().length < 2) {
            this.remotos.set([]);
            return;
        }
        this.temporizador = setTimeout(() => this.ejecutar(texto.trim()), RETARDO_MS);
    }

    teclado(event: KeyboardEvent): void {
        const total = this.resultados().length;
        if (event.key === 'ArrowDown' && total) {
            event.preventDefault();
            this.activo.set((this.activo() + 1) % total);
        } else if (event.key === 'ArrowUp' && total) {
            event.preventDefault();
            this.activo.set((this.activo() - 1 + total) % total);
        } else if (event.key === 'Enter' && total) {
            event.preventDefault();
            this.ir(this.resultados()[this.activo()]);
        }
    }

    ir(r: Resultado): void {
        this.visible = false;
        if (r.ejecutar) r.ejecutar();
        else if (r.ruta) this.router.navigate(r.ruta, { queryParams: r.query });
    }

    private async ejecutar(texto: string): Promise<void> {
        // Respuestas que llegan tarde de una búsqueda anterior se descartan.
        const id = ++this.ultimaBusqueda;
        this.buscando.set(true);
        const seguro = async <T>(p: Promise<T>, vacio: T) => {
            try {
                return await p;
            } catch {
                return vacio;
            }
        };
        const euros = (n: number) => n.toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });
        const fecha = (f: string) => new Date(f).toLocaleDateString('es-ES');

        const [gastos, ingresos, conceptos, proveedores, personas, cuentas, categorias] = await Promise.all([
            seguro(firstValueFrom(this.gastoService.getGastos(1, POR_GRUPO, texto, 'fecha', 'desc')).then((p) => p.items ?? []), []),
            seguro(firstValueFrom(this.ingresoService.getIngresos(1, POR_GRUPO, texto, 'fecha', 'desc')).then((p) => p.items ?? []), []),
            seguro(firstValueFrom(this.conceptoService.search(texto, POR_GRUPO)).then((r) => r.value ?? []), []),
            seguro(firstValueFrom(this.proveedorService.search(texto, POR_GRUPO)).then((r) => r.value ?? []), []),
            seguro(firstValueFrom(this.personaService.search(texto, POR_GRUPO)).then((r) => r.value ?? []), []),
            seguro(firstValueFrom(this.cuentaService.search(texto, POR_GRUPO)).then((r) => r.value ?? []), []),
            seguro(firstValueFrom(this.categoriaService.search(texto, POR_GRUPO)).then((r) => r.value ?? []), [])
        ]);
        if (id !== this.ultimaBusqueda) return;

        this.remotos.set([
            ...gastos.map((g) => ({ grupo: 'Gastos', icono: 'pi pi-arrow-down', titulo: `${g.conceptoNombre} · ${euros(g.importe)}`, detalle: `${fecha(g.fecha)} · ${g.categoriaNombre ?? ''} · ${g.cuentaNombre ?? ''}`, ruta: ['/gastos'], query: { editar: g.id } })),
            ...ingresos.map((i) => ({ grupo: 'Ingresos', icono: 'pi pi-arrow-up', titulo: `${i.conceptoNombre} · ${euros(i.importe)}`, detalle: `${fecha(i.fecha)} · ${i.categoriaNombre ?? ''} · ${i.cuentaNombre ?? ''}`, ruta: ['/ingresos'], query: { editar: i.id } })),
            ...conceptos.map((c) => ({ grupo: 'Conceptos', icono: 'pi pi-list', titulo: c.nombre, detalle: '', ruta: ['/conceptos'] })),
            ...categorias.map((c) => ({ grupo: 'Categorías', icono: 'pi pi-tag', titulo: c.nombre, detalle: 'Ver sus gastos de este mes', ruta: ['/gastos'], query: { categoria: c.nombre } })),
            ...proveedores.map((p) => ({ grupo: 'Proveedores', icono: 'pi pi-building', titulo: p.nombre, detalle: '', ruta: ['/proveedores'] })),
            ...personas.map((p) => ({ grupo: 'Personas', icono: 'pi pi-users', titulo: p.nombre, detalle: '', ruta: ['/personas'] })),
            ...cuentas.map((c) => ({ grupo: 'Cuentas', icono: 'pi pi-credit-card', titulo: c.nombre, detalle: 'Ver sus gastos de este mes', ruta: ['/gastos'], query: { cuenta: c.nombre } }))
        ]);
        this.buscando.set(false);
    }
}
