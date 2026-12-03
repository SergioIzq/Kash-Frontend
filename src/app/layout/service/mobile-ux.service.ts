import { DestroyRef, Injectable, inject } from '@angular/core';
import { NavigationStart, Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { haptic } from '@/shared/utils/haptic';

/** Ancho máximo en el que los diálogos se muestran como hoja inferior (coincide con _mobile.scss). */
const ANCHO_HOJA = 767;
/** Distancia (px) o velocidad (px/ms) a partir de la que soltar una hoja la cierra. */
const DISTANCIA_CIERRE = 110;
const VELOCIDAD_CIERRE = 0.6;

const SELECTOR_CAMPOS =
    'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):not([disabled]):not([readonly]), select:not([disabled]), textarea:not([disabled]):not([readonly])';

/** Diálogos, paneles y hoja de acciones: lo que en móvil se presenta como hoja inferior. */
const SELECTOR_HOJAS = '.p-dialog, .p-drawer, .kash-hoja';

/**
 * Comportamientos globales para que la web instalada se sienta como una app nativa en el móvil:
 *  - Arrastrar hacia abajo la cabecera de un diálogo (hoja inferior) lo cierra.
 *  - El botón / gesto "Atrás" de Android cierra la hoja abierta en lugar de salir de la pantalla.
 *  - La tecla Intro del teclado muestra "Siguiente" y salta al siguiente campo; en el último, "Hecho" cierra el teclado.
 *  - Vibración corta al mostrar avisos de éxito o error.
 * Se activa una vez desde AppLayout; en escritorio (puntero fino) no hace nada.
 */
@Injectable({ providedIn: 'root' })
export class MobileUxService {
    private readonly messages = inject(MessageService);
    private readonly router = inject(Router);
    private iniciado = false;

    iniciar(destroyRef: DestroyRef): void {
        if (this.iniciado || typeof window === 'undefined' || !matchMedia('(pointer: coarse)').matches) return;
        this.iniciado = true;

        const quitar = [this.arrastrarParaCerrarHojas(), this.teclaSiguiente(), this.atrasCierraHojas()];
        const sub = this.messages.messageObserver.subscribe((m) => {
            const severidad = (Array.isArray(m) ? m[0] : m)?.severity;
            if (severidad === 'success') haptic('exito');
            else if (severidad === 'error') haptic('error');
            else if (severidad === 'warn') haptic('aviso');
        });

        destroyRef.onDestroy(() => {
            quitar.forEach((fn) => fn());
            sub.unsubscribe();
            this.iniciado = false;
        });
    }

    // ---------------------------------------------------------------------------------------------------------------
    // Hojas inferiores: arrastrar la cabecera hacia abajo para cerrar
    // ---------------------------------------------------------------------------------------------------------------
    private arrastrarParaCerrarHojas(): () => void {
        let hoja: HTMLElement | null = null;
        let inicioY = 0;
        let ultimoY = 0;
        let ultimoT = 0;
        let velocidad = 0;
        let dy = 0;

        const inicio = (e: TouchEvent) => {
            if (e.touches.length !== 1) return;
            const objetivo = e.target as HTMLElement;
            // Solo desde la cabecera, y no desde sus botones (cerrar, maximizar…).
            if (!objetivo.closest('.p-dialog-header, .p-drawer-header, .kash-hoja-cabecera') || objetivo.closest('button, a, input')) return;
            // Diálogos y paneles de la derecha (hojas inferiores solo ≤ 767px, _mobile.scss) y la hoja de acciones (siempre).
            hoja = objetivo.closest<HTMLElement>('.p-dialog, .p-drawer.p-drawer-right, .kash-hoja');
            if (!hoja || (!hoja.matches('.kash-hoja') && window.innerWidth > ANCHO_HOJA)) {
                hoja = null;
                return;
            }
            inicioY = ultimoY = e.touches[0].clientY;
            ultimoT = e.timeStamp;
            velocidad = dy = 0;
            hoja.style.transition = 'none';
        };

        const mover = (e: TouchEvent) => {
            if (!hoja) return;
            const y = e.touches[0].clientY;
            const dt = e.timeStamp - ultimoT;
            if (dt > 0) velocidad = (y - ultimoY) / dt;
            ultimoY = y;
            ultimoT = e.timeStamp;
            // Hacia arriba ofrece algo de resistencia en lugar de despegarse del borde.
            dy = Math.max(y - inicioY, 0) || (y - inicioY) / 6;
            hoja.style.transform = `translateY(${dy}px)`;
        };

        const fin = () => {
            if (!hoja) return;
            const actual = hoja;
            hoja = null;
            actual.style.transition = '';
            if ((dy > DISTANCIA_CIERRE || (dy > 30 && velocidad > VELOCIDAD_CIERRE)) && this.cerrarHoja(actual)) {
                haptic('ligero');
                // Si el diálogo no se cierra (p. ej. hay cambios sin guardar y pide confirmación), vuelve a su sitio.
                setTimeout(() => actual.isConnected && (actual.style.transform = ''), 350);
            } else {
                actual.style.transform = '';
            }
        };

        const opciones: AddEventListenerOptions = { passive: true };
        document.addEventListener('touchstart', inicio, opciones);
        document.addEventListener('touchmove', mover, opciones);
        document.addEventListener('touchend', fin, opciones);
        document.addEventListener('touchcancel', fin, opciones);
        return () => {
            document.removeEventListener('touchstart', inicio);
            document.removeEventListener('touchmove', mover);
            document.removeEventListener('touchend', fin);
            document.removeEventListener('touchcancel', fin);
        };
    }

    /** Cierra una hoja como lo haría el usuario: su botón de cerrar o, en la hoja de acciones, tocar fuera. */
    private cerrarHoja(hoja: HTMLElement): boolean {
        let boton: HTMLElement | null;
        if (hoja.matches('.kash-hoja')) {
            boton = hoja.previousElementSibling as HTMLElement | null; // .kash-hoja-mascara
        } else {
            // En el drawer la clase va en el <p-button>; el click hay que darlo a su <button> interno.
            const marcado = hoja.querySelector<HTMLElement>('.p-dialog-close-button, .p-drawer-close-button');
            boton = marcado?.matches('button') ? marcado : (marcado?.querySelector<HTMLElement>('button') ?? null);
        }
        boton?.click();
        return !!boton;
    }

    // ---------------------------------------------------------------------------------------------------------------
    // Botón "Atrás": cierra la hoja de arriba
    // ---------------------------------------------------------------------------------------------------------------
    /**
     * Por cada hoja abierta se añade una entrada al historial (misma URL: el router la ignora). "Atrás" consume esa
     * entrada y cierra la hoja de arriba; si la hoja se cierra por otro medio, se retira su entrada con history.go().
     */
    private atrasCierraHojas(): () => void {
        let entradas = 0; // entradas del historial que corresponden a hojas abiertas
        let ignorar = 0; // popstate provocados por nuestro propio history.go()
        let programado = false;

        const abiertas = () => Array.from(document.querySelectorAll<HTMLElement>(SELECTOR_HOJAS)).filter((el) => el.getClientRects().length > 0);
        const capa = (el: HTMLElement) => Number(getComputedStyle(el.closest<HTMLElement>('.p-dialog-mask, .p-drawer-mask') ?? el).zIndex) || 0;

        const sincronizar = () => {
            programado = false;
            const n = abiertas().length;
            for (; entradas < n; entradas++) history.pushState({ kashHoja: true }, '');
            if (entradas > n) {
                ignorar++;
                history.go(n - entradas);
                entradas = n;
            }
        };

        const alVolver = () => {
            if (ignorar) {
                ignorar--;
                return;
            }
            if (!entradas) return;
            entradas--;
            // La de mayor z-index; a igualdad, la última del DOM (sort es estable).
            const arriba = abiertas()
                .sort((a, b) => capa(a) - capa(b))
                .at(-1);
            if (arriba) this.cerrarHoja(arriba);
        };

        const observador = new MutationObserver(() => {
            if (programado) return;
            programado = true;
            requestAnimationFrame(sincronizar);
        });
        observador.observe(document.body, { childList: true, subtree: true });
        window.addEventListener('popstate', alVolver);
        // ponytail: si una hoja se cierra porque se navega a otra pantalla, su entrada se queda en el historial
        // (un "Atrás" de más sin efecto). Retirarla obligaría a deshacer la navegación; no compensa.
        const sub = this.router.events.subscribe((e) => {
            if (e instanceof NavigationStart && e.navigationTrigger !== 'popstate') entradas = 0;
        });

        return () => {
            observador.disconnect();
            window.removeEventListener('popstate', alVolver);
            sub.unsubscribe();
        };
    }

    // ---------------------------------------------------------------------------------------------------------------
    // Teclado: "Siguiente" / "Hecho"
    // ---------------------------------------------------------------------------------------------------------------
    private teclaSiguiente(): () => void {
        const ATRIBUTO = 'data-kash-enter';

        const siguienteCampo = (campo: HTMLElement): HTMLElement | null => {
            const contenedor = campo.closest('form, .p-dialog, .p-drawer') ?? campo.closest('.layout-main');
            if (!contenedor) return null;
            const campos = Array.from(contenedor.querySelectorAll<HTMLElement>(SELECTOR_CAMPOS)).filter((c) => c.offsetParent !== null);
            const i = campos.indexOf(campo);
            return i >= 0 ? (campos[i + 1] ?? null) : null;
        };

        const alEnfocar = (e: FocusEvent) => {
            const campo = e.target as HTMLElement;
            if (!(campo instanceof HTMLInputElement) || !campo.matches(SELECTOR_CAMPOS)) return;
            // Respeta el enterkeyhint que haya puesto la plantilla.
            if (campo.hasAttribute('enterkeyhint') && !campo.hasAttribute(ATRIBUTO)) return;
            const tipo = siguienteCampo(campo) ? 'next' : campo.type === 'search' ? 'search' : 'done';
            campo.setAttribute('enterkeyhint', tipo);
            campo.setAttribute(ATRIBUTO, tipo);
        };

        const alPulsar = (e: KeyboardEvent) => {
            if (e.key !== 'Enter' || e.isComposing) return;
            const campo = e.target as HTMLElement;
            const tipo = campo.getAttribute(ATRIBUTO);
            if (!tipo) return;
            // Con un desplegable abierto (autocomplete, fecha…), Intro elige la opción.
            if (campo.getAttribute('aria-expanded') === 'true') return;

            if (tipo === 'next') {
                const sig = siguienteCampo(campo);
                if (!sig) return;
                e.preventDefault();
                sig.focus();
            } else if (tipo === 'done' && !campo.closest('form')) {
                // Fuera de un <form> Intro no hace nada: al menos cierra el teclado.
                campo.blur();
            }
        };

        document.addEventListener('focusin', alEnfocar);
        document.addEventListener('keydown', alPulsar);
        return () => {
            document.removeEventListener('focusin', alEnfocar);
            document.removeEventListener('keydown', alPulsar);
        };
    }
}
