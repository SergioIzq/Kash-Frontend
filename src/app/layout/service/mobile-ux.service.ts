import { DestroyRef, Injectable, inject } from '@angular/core';
import { MessageService } from 'primeng/api';
import { haptic } from '@/shared/utils/haptic';

/** Ancho máximo en el que los diálogos se muestran como hoja inferior (coincide con _mobile.scss). */
const ANCHO_HOJA = 767;
/** Distancia (px) o velocidad (px/ms) a partir de la que soltar una hoja la cierra. */
const DISTANCIA_CIERRE = 110;
const VELOCIDAD_CIERRE = 0.6;

const SELECTOR_CAMPOS =
    'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):not([disabled]):not([readonly]), select:not([disabled]), textarea:not([disabled]):not([readonly])';

/**
 * Comportamientos globales para que la web instalada se sienta como una app nativa en el móvil:
 *  - Arrastrar hacia abajo la cabecera de un diálogo (hoja inferior) lo cierra.
 *  - La tecla Intro del teclado muestra "Siguiente" y salta al siguiente campo; en el último, "Hecho" cierra el teclado.
 *  - Vibración corta al mostrar avisos de éxito o error.
 * Se activa una vez desde AppLayout; en escritorio (puntero fino) no hace nada.
 */
@Injectable({ providedIn: 'root' })
export class MobileUxService {
    private readonly messages = inject(MessageService);
    private iniciado = false;

    iniciar(destroyRef: DestroyRef): void {
        if (this.iniciado || typeof window === 'undefined' || !matchMedia('(pointer: coarse)').matches) return;
        this.iniciado = true;

        const quitar = [this.arrastrarParaCerrarHojas(), this.teclaSiguiente()];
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
            if (window.innerWidth > ANCHO_HOJA || e.touches.length !== 1) return;
            const objetivo = e.target as HTMLElement;
            // Solo desde la cabecera, y no desde sus botones (cerrar, maximizar…).
            if (!objetivo.closest('.p-dialog-header, .p-drawer-header') || objetivo.closest('button, a, input')) return;
            // Diálogos y paneles laterales de la derecha: en móvil ambos son hojas inferiores (_mobile.scss).
            hoja = objetivo.closest<HTMLElement>('.p-dialog, .p-drawer.p-drawer-right');
            if (!hoja) return;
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
            // En el drawer la clase va en el <p-button>; el click hay que darlo a su <button> interno.
            const marcado = actual.querySelector<HTMLElement>('.p-dialog-close-button, .p-drawer-close-button');
            const cerrar = marcado?.matches('button') ? marcado : (marcado?.querySelector<HTMLElement>('button') ?? null);
            if (cerrar && (dy > DISTANCIA_CIERRE || (dy > 30 && velocidad > VELOCIDAD_CIERRE))) {
                haptic('ligero');
                cerrar.click();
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
