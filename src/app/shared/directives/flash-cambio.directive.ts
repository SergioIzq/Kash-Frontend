import { Directive, ElementRef, effect, inject, input } from '@angular/core';

/**
 * Destello verde/rojo cuando un valor numérico sube o baja (precios en vivo).
 * Uso: <span [kashFlash]="pos.precioActual">…</span>
 */
@Directive({ selector: '[kashFlash]', standalone: true })
export class FlashCambioDirective {
    readonly kashFlash = input<number | null | undefined>();

    private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    private anterior: number | null | undefined;
    private temporizador?: ReturnType<typeof setTimeout>;

    constructor() {
        effect(() => {
            const valor = this.kashFlash();
            const previo = this.anterior;
            this.anterior = valor;
            if (valor == null || previo == null || valor === previo) return;

            const clase = valor > previo ? 'kash-flash-up' : 'kash-flash-down';
            this.el.classList.remove('kash-flash-up', 'kash-flash-down');
            void this.el.offsetWidth; // reinicia la animación si llegan dos cambios seguidos
            this.el.classList.add(clase);
            clearTimeout(this.temporizador);
            this.temporizador = setTimeout(() => this.el.classList.remove(clase), 900);
        });
    }
}
