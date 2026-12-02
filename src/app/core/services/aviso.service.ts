import { EnvironmentInjector, Injectable, Signal, afterNextRender, inject, signal } from '@angular/core';
import { Confirmation, ConfirmationService, MessageService, ToastMessageOptions } from 'primeng/api';

/** Botón opcional de un aviso ("Deshacer", "Ver", "Reintentar"…). */
export interface AccionAviso {
    etiqueta: string;
    ejecutar: () => unknown;
    /** Si se indica, el aviso sigue visible (con el botón cargando) hasta que quien lo creó lo cierre. */
    ocupado?: Signal<boolean>;
}

export interface OpcionesAviso {
    /** Milisegundos visible. Por defecto 3000 (5000 en errores). */
    vida?: number;
    accion?: AccionAviso;
    icono?: string;
    /** Clave del contenedor de PrimeNG (solo escritorio) y para poder cerrarlo con `cerrar(clave)`. */
    clave?: string;
    /** En móvil no se muestra: el cambio ya se ve en pantalla y el aviso solo sería ruido. */
    soloEscritorio?: boolean;
}

export interface ConfirmacionAviso extends Confirmation {
    /** Acción que borra o descarta algo: en móvil el botón va en rojo. Se deduce de `acceptButtonStyleClass` con "danger". */
    destructivo?: boolean;
}

export type SeveridadAviso = 'success' | 'info' | 'warn' | 'error' | 'secondary';

/** Datos que viajan en `message.data` para la snackbar móvil. */
export interface DatosAviso {
    accion?: AccionAviso;
}

const CAMPO_ENFOCABLE = 'input:not([type=hidden]):not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Punto único para avisar al usuario. Decide cómo según el dispositivo:
 *  - Escritorio: toasts de PrimeNG y diálogo de confirmación centrado, como hasta ahora.
 *  - Móvil (pantalla táctil): snackbar inferior de una línea (SnackbarComponent) y hoja de acciones
 *    desde abajo (HojaAccionesComponent), que es lo que esperan en iOS y Android.
 * Las llamadas antiguas a `MessageService.add` siguen funcionando: la snackbar también las recoge.
 */
@Injectable({ providedIn: 'root' })
export class AvisoService {
    private readonly messages = inject(MessageService);
    private readonly confirmation = inject(ConfirmationService);
    private readonly injector = inject(EnvironmentInjector);

    private readonly consulta = typeof window !== 'undefined' && typeof matchMedia === 'function' ? matchMedia('(pointer: coarse), (max-width: 767px)') : null;
    private readonly _movil = signal(this.consulta?.matches ?? false);
    /** true en pantallas táctiles o estrechas (como en las hojas inferiores, ≤ 767px): avisos con aspecto nativo. */
    readonly movil = this._movil.asReadonly();

    /** Confirmación abierta como hoja de acciones (solo móvil). La pinta HojaAccionesComponent. */
    readonly confirmacionMovil = signal<ConfirmacionAviso | null>(null);

    constructor() {
        this.consulta?.addEventListener('change', (e) => this._movil.set(e.matches));
    }

    exito(resumen: string, detalle?: string, opciones?: OpcionesAviso): void {
        this.mostrar('success', resumen, detalle, opciones);
    }

    info(resumen: string, detalle?: string, opciones?: OpcionesAviso): void {
        this.mostrar('info', resumen, detalle, opciones);
    }

    aviso(resumen: string, detalle?: string, opciones?: OpcionesAviso): void {
        this.mostrar('warn', resumen, detalle, opciones);
    }

    error(resumen: string, detalle?: string, opciones?: OpcionesAviso): void {
        this.mostrar('error', resumen, detalle, { vida: 5000, ...opciones });
    }

    mostrar(severidad: SeveridadAviso, resumen: string, detalle?: string, opciones: OpcionesAviso = {}): void {
        if (opciones.soloEscritorio && this._movil()) return;
        const mensaje: ToastMessageOptions = {
            severity: severidad,
            summary: resumen,
            detail: detalle,
            life: opciones.vida,
            key: opciones.clave,
            icon: opciones.icono,
            data: { accion: opciones.accion } satisfies DatosAviso
        };
        this.messages.add(mensaje);
    }

    cerrar(clave?: string): void {
        this.messages.clear(clave);
    }

    /**
     * Formulario con campos obligatorios sin rellenar: además del aviso, lleva al primer campo con error
     * (los formularios pintan `<small class="text-red-500">` bajo cada campo) y lo enfoca, como hacen las apps nativas.
     */
    invalido(detalle = 'Completa los campos obligatorios.', resumen = 'Formulario incompleto'): void {
        this.mostrar('warn', resumen, detalle);
        // Los mensajes de error aparecen en el siguiente renderizado (tras `submitted.set(true)`).
        afterNextRender(() => this.irAlPrimerError(), { injector: this.injector });
    }

    /**
     * Pide confirmación. En móvil se abre una hoja de acciones desde abajo; en escritorio, el diálogo de PrimeNG.
     * @param servicio ConfirmationService propio del componente (si monta su `<p-confirmdialog>`); por defecto el global.
     */
    confirmar(opciones: ConfirmacionAviso, servicio: ConfirmationService = this.confirmation): void {
        if (this._movil()) {
            const destructivo = opciones.destructivo ?? /danger/.test(opciones.acceptButtonStyleClass ?? '');
            this.confirmacionMovil.set({ ...opciones, destructivo });
            return;
        }
        const { destructivo, ...resto } = opciones;
        servicio.confirm({
            ...resto,
            acceptButtonStyleClass: resto.acceptButtonStyleClass ?? (destructivo ? 'p-button-danger' : undefined)
        });
    }

    /** Llamado por HojaAccionesComponent al elegir una opción. */
    resolverConfirmacion(aceptada: boolean): void {
        const actual = this.confirmacionMovil();
        if (!actual) return;
        this.confirmacionMovil.set(null);
        if (aceptada) actual.accept?.();
        else actual.reject?.();
    }

    private irAlPrimerError(): void {
        const raiz = this.contenedorActivo();
        const error = Array.from(raiz.querySelectorAll<HTMLElement>('small.text-red-500, .p-error, .p-message-error')).find((el) => el.getClientRects().length > 0);
        if (!error) return;
        const campo = error.closest<HTMLElement>('.field') ?? error.parentElement ?? error;
        campo.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const entrada = campo.querySelector<HTMLElement>(CAMPO_ENFOCABLE);
        // En móvil enfocar abre el teclado: solo si es un campo de texto, no un selector o calendario.
        if (entrada && (!this._movil() || entrada.matches('input[type=text], input:not([type]), input[inputmode], textarea'))) {
            entrada.focus({ preventScroll: true });
        }
    }

    /** El diálogo o panel abierto más reciente; si no hay ninguno, la página. */
    private contenedorActivo(): ParentNode {
        const abiertos = Array.from(document.querySelectorAll<HTMLElement>('.p-dialog, .p-drawer')).filter((el) => el.getClientRects().length > 0);
        return abiertos.at(-1) ?? document;
    }
}
