import { ChangeDetectionStrategy, Component, DestroyRef, DOCUMENT, computed, effect, inject, signal } from '@angular/core';
import { MessageService, ToastMessageOptions } from 'primeng/api';
import { AvisoService, DatosAviso } from '@/core/services/aviso.service';

const VIDA_POR_DEFECTO = 3000;
/** Distancia (px) a partir de la que soltar la snackbar la descarta. */
const DISTANCIA_DESCARTE = 70;
const CLASE_HTML = 'kash-avisos-nativos';

interface SnackActual {
    id: number;
    mensaje: ToastMessageOptions;
}

const ICONOS: Record<string, string> = {
    success: 'pi pi-check-circle',
    info: 'pi pi-info-circle',
    warn: 'pi pi-exclamation-triangle',
    error: 'pi pi-times-circle',
    secondary: 'pi pi-trash'
};

/**
 * Snackbar al estilo de Android / banner inferior de iOS: una sola a la vez, de una o dos líneas, encima de la
 * barra de pestañas, con una acción opcional. Se desliza para descartarla y se pausa mientras se toca.
 * Solo actúa en pantallas táctiles: recoge todo lo que se envía a MessageService (también las llamadas antiguas)
 * y, mientras está activa, el CSS oculta los <p-toast> de PrimeNG (clase `kash-avisos-nativos` en <html>).
 */
@Component({
    selector: 'app-snackbar',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { '[style.bottom]': 'inferior()' },
    template: `
        @if (actual(); as s) {
            <div
                [class]="'kash-snackbar kash-snackbar-' + (s.mensaje.severity ?? 'info')"
                [class.kash-snackbar-saliendo]="saliendo()"
                [attr.role]="s.mensaje.severity === 'error' || s.mensaje.severity === 'warn' ? 'alert' : 'status'"
                aria-live="polite"
                [style.transform]="arrastre()"
                [style.opacity]="opacidad()"
                (pointerdown)="empezarArrastre($event)"
                (pointermove)="moverArrastre($event)"
                (pointerup)="soltar()"
                (pointercancel)="soltar()"
            >
                <i [class]="'kash-snackbar-icono ' + (s.mensaje.icon || icono(s.mensaje.severity))" aria-hidden="true"></i>
                <div class="kash-snackbar-texto">
                    @if (s.mensaje.detail && s.mensaje.summary) {
                        <span class="kash-snackbar-titulo">{{ s.mensaje.summary }}</span>
                    }
                    <span class="kash-snackbar-detalle">{{ s.mensaje.detail || s.mensaje.summary }}</span>
                </div>
                @if (accion(); as a) {
                    <button type="button" class="kash-snackbar-accion" [disabled]="a.ocupado?.()" (click)="ejecutar()">
                        @if (a.ocupado?.()) {
                            <i class="pi pi-spin pi-spinner" aria-hidden="true"></i>
                        }
                        {{ a.etiqueta }}
                    </button>
                }
            </div>
        }
    `,
    styles: [
        `
            :host {
                position: fixed;
                left: 0;
                right: 0;
                bottom: calc(0.75rem + env(safe-area-inset-bottom));
                transition: bottom 0.22s cubic-bezier(0.2, 0.9, 0.3, 1);
                z-index: 3000;
                display: flex;
                justify-content: center;
                padding: 0 0.75rem;
                pointer-events: none;
            }

            .kash-snackbar {
                pointer-events: auto;
                touch-action: none;
                display: flex;
                align-items: center;
                gap: 0.75rem;
                width: min(34rem, 100%);
                min-height: 3rem;
                padding: 0.625rem 0.5rem 0.625rem 1rem;
                border-radius: 0.875rem;
                background: var(--kash-snackbar-bg, #2b2d31);
                color: var(--kash-snackbar-fg, #f4f4f5);
                box-shadow:
                    0 6px 20px rgba(0, 0, 0, 0.25),
                    0 1px 3px rgba(0, 0, 0, 0.2);
                transition:
                    transform 0.2s ease,
                    opacity 0.2s ease;
                animation: kash-snackbar-entrar 0.25s cubic-bezier(0.2, 0.9, 0.3, 1.2);
                user-select: none;
                -webkit-user-select: none;
            }

            .kash-snackbar-saliendo {
                animation: kash-snackbar-salir 0.18s ease-in forwards;
            }

            .kash-snackbar-icono {
                font-size: 1.15rem;
                flex-shrink: 0;
            }
            .kash-snackbar-success .kash-snackbar-icono {
                color: #4ade80;
            }
            .kash-snackbar-info .kash-snackbar-icono {
                color: #60a5fa;
            }
            .kash-snackbar-warn .kash-snackbar-icono {
                color: #fbbf24;
            }
            .kash-snackbar-error .kash-snackbar-icono {
                color: #f87171;
            }
            .kash-snackbar-secondary .kash-snackbar-icono {
                color: #a1a1aa;
            }

            .kash-snackbar-texto {
                flex: 1;
                min-width: 0;
                display: flex;
                flex-direction: column;
                gap: 0.1rem;
                font-size: 0.9rem;
                line-height: 1.3;
            }

            .kash-snackbar-titulo {
                font-weight: 600;
                font-size: 0.8rem;
                opacity: 0.75;
            }

            .kash-snackbar-detalle {
                display: -webkit-box;
                -webkit-line-clamp: 2;
                -webkit-box-orient: vertical;
                overflow: hidden;
            }

            .kash-snackbar-accion {
                flex-shrink: 0;
                display: inline-flex;
                align-items: center;
                gap: 0.4rem;
                min-height: 2.5rem;
                padding: 0 0.75rem;
                border: 0;
                border-radius: 0.5rem;
                background: transparent;
                color: var(--kash-snackbar-accion, #a5b4fc);
                font: inherit;
                font-weight: 700;
                text-transform: uppercase;
                letter-spacing: 0.02em;
                font-size: 0.8rem;
                cursor: pointer;
            }
            .kash-snackbar-accion:active {
                background: rgba(255, 255, 255, 0.12);
            }
            .kash-snackbar-accion:disabled {
                opacity: 0.7;
            }

            @keyframes kash-snackbar-entrar {
                from {
                    transform: translateY(120%);
                    opacity: 0;
                }
            }
            @keyframes kash-snackbar-salir {
                to {
                    transform: translateY(120%);
                    opacity: 0;
                }
            }

            @media (prefers-reduced-motion: reduce) {
                .kash-snackbar,
                .kash-snackbar-saliendo {
                    animation-duration: 0.01ms;
                }
            }
        `
    ]
})
export class SnackbarComponent {
    private readonly messages = inject(MessageService);
    private readonly avisos = inject(AvisoService);
    private readonly document = inject(DOCUMENT);

    readonly actual = signal<SnackActual | null>(null);
    readonly saliendo = signal(false);
    /** Distancia al borde inferior: justo encima de la barra de pestañas si está visible (null = la del CSS). */
    readonly inferior = signal<string | null>(null);
    readonly accion = computed(() => (this.actual()?.mensaje.data as DatosAviso | undefined)?.accion ?? null);

    private readonly dx = signal(0);
    private readonly dy = signal(0);
    readonly arrastre = computed(() => (this.dx() || this.dy() ? `translate(${this.dx()}px, ${Math.max(this.dy(), 0)}px)` : null));
    readonly opacidad = computed(() => (this.dx() ? Math.max(1 - Math.abs(this.dx()) / 200, 0.3) : null));

    private siguienteId = 0;
    private temporizador: ReturnType<typeof setTimeout> | null = null;
    private vigilancia: ReturnType<typeof setInterval> | null = null;
    private restante = 0;
    private inicioTemporizador = 0;
    private origen: { x: number; y: number; id: number } | null = null;

    constructor() {
        effect(() => this.document.documentElement.classList.toggle(CLASE_HTML, this.avisos.movil()));

        // La regla que oculta los toasts de PrimeNG va con el componente y no en el SCSS global:
        // así funciona siempre que la snackbar esté montada.
        const estilo = this.document.createElement('style');
        estilo.textContent = `html.${CLASE_HTML} .p-toast { display: none !important; }`;
        this.document.head.appendChild(estilo);

        const subMensajes = this.messages.messageObserver.subscribe((m) => {
            if (!this.avisos.movil()) return;
            const mensaje = Array.isArray(m) ? m.at(-1) : m;
            if (mensaje && (mensaje.summary || mensaje.detail)) this.mostrar(mensaje);
        });
        const subLimpiar = this.messages.clearObserver.subscribe((clave) => {
            const actual = this.actual();
            if (actual && (!clave || actual.mensaje.key === clave)) this.ocultar();
        });

        inject(DestroyRef).onDestroy(() => {
            subMensajes.unsubscribe();
            subLimpiar.unsubscribe();
            this.pararTemporizador();
            this.pararVigilancia();
            this.document.documentElement.classList.remove(CLASE_HTML);
            estilo.remove();
        });
    }

    icono(severidad?: string): string {
        return ICONOS[severidad ?? 'info'] ?? ICONOS['info'];
    }

    ejecutar(): void {
        const accion = this.accion();
        if (!accion) return;
        accion.ejecutar();
        // Con `ocupado`, quien la creó la cierra al terminar (p. ej. "Deshacer" espera a que se restaure).
        if (!accion.ocupado) this.ocultar();
        else this.pararTemporizador();
    }

    // -----------------------------------------------------------------------------------------------------------
    // Arrastrar para descartar (lateral, como en Android, o hacia abajo)
    // -----------------------------------------------------------------------------------------------------------
    empezarArrastre(e: PointerEvent): void {
        if ((e.target as HTMLElement).closest('button')) return;
        this.origen = { x: e.clientX, y: e.clientY, id: e.pointerId };
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
        this.pausar();
    }

    moverArrastre(e: PointerEvent): void {
        if (!this.origen || e.pointerId !== this.origen.id) return;
        const dx = e.clientX - this.origen.x;
        const dy = e.clientY - this.origen.y;
        if (Math.abs(dx) >= Math.abs(dy)) {
            this.dx.set(dx);
            this.dy.set(0);
        } else {
            this.dx.set(0);
            this.dy.set(dy);
        }
    }

    soltar(): void {
        if (!this.origen) return;
        this.origen = null;
        if (Math.abs(this.dx()) > DISTANCIA_DESCARTE || this.dy() > DISTANCIA_DESCARTE / 2) {
            this.ocultar();
        } else {
            this.reanudar();
        }
        this.dx.set(0);
        this.dy.set(0);
    }

    // -----------------------------------------------------------------------------------------------------------
    // Ciclo de vida de cada aviso
    // -----------------------------------------------------------------------------------------------------------
    private mostrar(mensaje: ToastMessageOptions): void {
        // Una sola a la vez: la nueva sustituye a la anterior, como en Android.
        this.pararTemporizador();
        this.saliendo.set(false);
        this.inferior.set(this.calcularInferior());
        this.actual.set({ id: ++this.siguienteId, mensaje });
        this.vigilarPosicion();
        if (mensaje.sticky) return;
        this.restante = mensaje.life ?? VIDA_POR_DEFECTO;
        this.reanudar();
    }

    /**
     * Si la barra de pestañas está visible (y no la tapa una hoja inferior abierta), la snackbar va justo encima.
     * Se mide en lugar de usar una variable CSS: la altura real ya incluye el hueco del indicador de inicio de iOS.
     */
    private calcularInferior(): string | null {
        // Con el teclado abierto, la ventana visible encoge pero `bottom: 0` sigue al borde de la pantalla, detrás del
        // teclado (p. ej. "Formulario incompleto", que además enfoca un campo): la snackbar va justo encima.
        const vv = window.visualViewport;
        const teclado = vv ? window.innerHeight - vv.height - vv.offsetTop : 0;
        if (teclado > 80) return `${Math.round(teclado + 12)}px`;

        const barra = this.document.querySelector<HTMLElement>('.kash-tabbar');
        if (!barra || getComputedStyle(barra).display === 'none') return null;
        const hojaAbierta = Array.from(this.document.querySelectorAll<HTMLElement>('.p-dialog-mask, .p-drawer-mask, .p-overlay-mask')).some((m) => m.getClientRects().length > 0);
        if (hojaAbierta) return null;
        const alto = barra.getBoundingClientRect().height;
        return alto > 0 ? `${Math.round(alto + 12)}px` : null;
    }

    /**
     * Mientras está visible, vuelve a colocarse si cambia lo que hay debajo. Caso típico: al guardar un ingreso
     * el aviso sale con la hoja del formulario aún abierta (barra tapada, snackbar al borde) y la hoja se cierra
     * justo después, dejando a la vista la barra de pestañas: la snackbar tiene que subir encima de ella.
     */
    private vigilarPosicion(): void {
        this.pararVigilancia();
        this.vigilancia = setInterval(() => {
            if (!this.actual()) return this.pararVigilancia();
            const inferior = this.calcularInferior();
            if (inferior !== this.inferior()) this.inferior.set(inferior);
        }, 150);
    }

    private pararVigilancia(): void {
        if (this.vigilancia) clearInterval(this.vigilancia);
        this.vigilancia = null;
    }

    private ocultar(): void {
        const actual = this.actual();
        if (!actual || this.saliendo()) return;
        this.pararTemporizador();
        this.saliendo.set(true);
        setTimeout(() => {
            if (this.actual()?.id !== actual.id) return;
            this.actual.set(null);
            this.saliendo.set(false);
            this.pararVigilancia();
        }, 180);
    }

    private pausar(): void {
        if (!this.temporizador) return;
        this.restante -= Date.now() - this.inicioTemporizador;
        this.pararTemporizador();
    }

    private reanudar(): void {
        const actual = this.actual();
        if (!actual || actual.mensaje.sticky || this.accion()?.ocupado?.()) return;
        this.pararTemporizador();
        this.inicioTemporizador = Date.now();
        this.temporizador = setTimeout(() => this.ocultar(), Math.max(this.restante, 1200));
    }

    private pararTemporizador(): void {
        if (this.temporizador) clearTimeout(this.temporizador);
        this.temporizador = null;
    }
}
