import { Component, DestroyRef, NgZone, inject, signal } from '@angular/core';
import { PullToRefreshService } from '../service/pull-to-refresh.service';
import { haptic } from '@/shared/utils/haptic';

/** Distancia (px, ya amortiguada) a partir de la que soltar recarga. */
const UMBRAL = 70;
const MAXIMO = 110;
/** Tiempo mínimo con el indicador girando, para que la recarga se perciba aunque la respuesta sea inmediata. */
const MINIMO_MS = 600;

/**
 * Indicador de "arrastrar para recargar" para la app instalada (display-mode: standalone), donde el navegador no
 * ofrece el suyo. En una pestaña normal del navegador no se activa para no duplicar el gesto nativo.
 */
@Component({
    selector: 'app-pull-to-refresh',
    standalone: true,
    template: `<div
        class="kash-ptr"
        [class.kash-ptr-listo]="distancia() >= umbral"
        [class.kash-ptr-cargando]="cargando()"
        [class.kash-ptr-soltando]="!arrastrando()"
        [style.transform]="'translate(-50%, ' + (cargando() ? umbral : distancia()) + 'px)'"
        [style.opacity]="cargando() ? 1 : distancia() / umbral"
        role="status"
        [attr.aria-hidden]="!cargando()"
    >
        <i class="pi" [class.pi-arrow-down]="!cargando()" [class.pi-spinner]="cargando()" [class.pi-spin]="cargando()" [style.transform]="cargando() ? null : 'rotate(' + (distancia() >= umbral ? 180 : 0) + 'deg)'"></i>
        <span class="sr-only">{{ cargando() ? 'Actualizando…' : '' }}</span>
    </div>`
})
export class AppPullToRefresh {
    private readonly ptr = inject(PullToRefreshService);
    readonly umbral = UMBRAL;
    readonly distancia = signal(0);
    readonly cargando = signal(false);
    readonly arrastrando = signal(false);

    constructor() {
        const zone = inject(NgZone);
        const destroyRef = inject(DestroyRef);
        if (typeof window === 'undefined') return;
        const instalada = matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
        if (!instalada || !matchMedia('(pointer: coarse)').matches) return;

        let inicioY: number | null = null;
        let avisado = false;

        const puedeEmpezar = (objetivo: EventTarget | null): boolean => {
            if (this.cargando() || !this.ptr.disponible() || window.scrollY > 0) return false;
            // Nada por encima de la página (menú lateral, diálogos, desplegables).
            if (document.querySelector('.layout-mobile-active, .p-dialog-mask, .p-drawer-mask, .p-overlay-mask')) return false;
            // Ni dentro de algo que tenga su propio scroll desplazado.
            for (let el = objetivo as HTMLElement | null; el && el !== document.body; el = el.parentElement) {
                if (el.scrollTop > 0) return false;
            }
            return true;
        };

        const inicio = (e: TouchEvent) => {
            inicioY = e.touches.length === 1 && puedeEmpezar(e.target) ? e.touches[0].clientY : null;
            avisado = false;
        };

        const mover = (e: TouchEvent) => {
            if (inicioY === null) return;
            const dy = e.touches[0].clientY - inicioY;
            if (dy <= 0 || window.scrollY > 0) {
                if (this.distancia()) zone.run(() => this.distancia.set(0));
                return;
            }
            // Resistencia progresiva, como en iOS/Android.
            const d = Math.min(MAXIMO, dy * 0.45);
            if (d >= UMBRAL && !avisado) {
                avisado = true;
                haptic('ligero');
            } else if (d < UMBRAL) {
                avisado = false;
            }
            zone.run(() => {
                this.arrastrando.set(true);
                this.distancia.set(d);
            });
        };

        const fin = () => {
            if (inicioY === null) return;
            inicioY = null;
            const recargar = this.distancia() >= UMBRAL;
            zone.run(() => {
                this.arrastrando.set(false);
                this.distancia.set(0);
                if (recargar) this.ejecutar();
            });
        };

        zone.runOutsideAngular(() => {
            const o: AddEventListenerOptions = { passive: true };
            document.addEventListener('touchstart', inicio, o);
            document.addEventListener('touchmove', mover, o);
            document.addEventListener('touchend', fin, o);
            document.addEventListener('touchcancel', fin, o);
        });
        destroyRef.onDestroy(() => {
            document.removeEventListener('touchstart', inicio);
            document.removeEventListener('touchmove', mover);
            document.removeEventListener('touchend', fin);
            document.removeEventListener('touchcancel', fin);
        });
    }

    private async ejecutar(): Promise<void> {
        this.cargando.set(true);
        const inicio = Date.now();
        try {
            await this.ptr.recargar();
        } finally {
            const resto = MINIMO_MS - (Date.now() - inicio);
            setTimeout(() => this.cargando.set(false), Math.max(resto, 0));
        }
    }
}
