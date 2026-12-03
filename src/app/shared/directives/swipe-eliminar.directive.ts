import { Directive, ElementRef, OnDestroy, Renderer2, inject, input, output } from '@angular/core';
import { haptic } from '@/shared/utils/haptic';

/** Parte del ancho de la fila que hay que deslizar para borrar al soltar. */
const UMBRAL = 0.4;
/** Movimiento (px) antes de decidir si el gesto es horizontal (deslizar) o vertical (scroll). */
const DECISION = 10;
/** Duración (ms) del cierre del hueco que deja la fila borrada. */
const COLAPSO_MS = 160;
const PROPS_COLAPSO = ['height', 'margin-top', 'margin-bottom', 'padding-top', 'padding-bottom', 'border-top-width', 'border-bottom-width'];

/**
 * Deslizar una fila hacia la izquierda para borrarla, como en Mail o Mensajes.
 * Mientras se arrastra aparece detrás un fondo rojo con la papelera; al pasar el umbral vibra y, al soltar, emite
 * `kashSwipeEliminar`. Si no se llega, la fila vuelve a su sitio. Solo actúa en pantallas táctiles.
 *
 * Uso: <div class="kash-list-item" (kashSwipeEliminar)="deleteGasto(gasto)">…</div>
 */
@Directive({
    selector: '[kashSwipeEliminar]',
    standalone: true,
    host: { class: 'kash-swipe' }
})
export class SwipeEliminarDirective implements OnDestroy {
    readonly kashSwipeEliminar = output<void>();
    readonly kashSwipeTexto = input('Eliminar');

    private readonly el = inject(ElementRef<HTMLElement>).nativeElement as HTMLElement;
    private readonly renderer = inject(Renderer2);
    private readonly quitar: (() => void)[] = [];

    private fondo: HTMLElement | null = null;
    private inicioX = 0;
    private inicioY = 0;
    private dx = 0;
    private modo: 'nada' | 'decidiendo' | 'horizontal' | 'vertical' = 'nada';
    private pasado = false;
    private ignorarClick = false;

    constructor() {
        if (typeof window === 'undefined' || !matchMedia('(pointer: coarse)').matches) return;
        const o = { passive: true };
        this.el.addEventListener('touchstart', this.inicio, o);
        this.el.addEventListener('touchmove', this.mover, { passive: false });
        this.el.addEventListener('touchend', this.fin, o);
        this.el.addEventListener('touchcancel', this.cancelar, o);
        // Tras deslizar no debe abrirse la edición por el click que genera el navegador.
        this.el.addEventListener('click', this.click, true);
        this.quitar.push(() => {
            this.el.removeEventListener('touchstart', this.inicio);
            this.el.removeEventListener('touchmove', this.mover);
            this.el.removeEventListener('touchend', this.fin);
            this.el.removeEventListener('touchcancel', this.cancelar);
            this.el.removeEventListener('click', this.click, true);
        });
    }

    private readonly inicio = (e: TouchEvent) => {
        if (e.touches.length !== 1 || (e.target as HTMLElement).closest('button, a')) {
            this.modo = 'nada';
            return;
        }
        this.inicioX = e.touches[0].clientX;
        this.inicioY = e.touches[0].clientY;
        this.dx = 0;
        this.pasado = false;
        this.modo = 'decidiendo';
    };

    private readonly mover = (e: TouchEvent) => {
        if (this.modo === 'nada' || this.modo === 'vertical') return;
        const x = e.touches[0].clientX - this.inicioX;
        const y = e.touches[0].clientY - this.inicioY;

        if (this.modo === 'decidiendo') {
            if (Math.abs(x) < DECISION && Math.abs(y) < DECISION) return;
            // Solo hacia la izquierda y más horizontal que vertical; si no, es scroll.
            this.modo = x < 0 && Math.abs(x) > Math.abs(y) ? 'horizontal' : 'vertical';
            if (this.modo === 'vertical') return;
            this.prepararFondo();
        }

        e.preventDefault(); // la página no hace scroll mientras se desliza la fila
        const ancho = this.el.offsetWidth;
        this.dx = Math.min(0, x);
        // Más allá del ancho, resistencia.
        const visible = this.dx < -ancho ? -ancho + (this.dx + ancho) / 4 : this.dx;
        this.el.style.transform = `translateX(${visible}px)`;

        const pasa = -this.dx > ancho * UMBRAL;
        if (pasa !== this.pasado) {
            this.pasado = pasa;
            this.fondo?.classList.toggle('kash-swipe-listo', pasa);
            if (pasa) haptic('ligero');
        }
    };

    private readonly fin = () => {
        if (this.modo !== 'horizontal') {
            this.modo = 'nada';
            return;
        }
        this.modo = 'nada';
        this.ignorarClick = true;
        setTimeout(() => (this.ignorarClick = false), 400);

        this.el.style.transition = 'transform 200ms var(--kash-motion-easing, ease-out)';
        if (this.pasado) {
            this.el.style.transform = 'translateX(-100%)';
            haptic('exito');
            // Deja ver la fila saliendo, cierra su hueco y entonces la borra; si el borrado falla, vuelve a su sitio.
            setTimeout(() => {
                this.colapsar();
                setTimeout(() => {
                    this.kashSwipeEliminar.emit();
                    setTimeout(() => this.restaurar(), 600);
                }, COLAPSO_MS);
            }, 180);
        } else {
            this.restaurar();
        }
    };

    private readonly cancelar = () => {
        if (this.modo === 'horizontal') this.restaurar();
        this.modo = 'nada';
    };

    private readonly click = (e: MouseEvent) => {
        if (this.ignorarClick) {
            e.stopPropagation();
            e.preventDefault();
        }
    };

    private prepararFondo(): void {
        if (this.fondo) return;
        const padre = this.el.parentElement;
        if (!padre) return;
        // El fondo se coloca justo detrás de la fila (mismo hueco), sin tocar la plantilla.
        const fondo = this.renderer.createElement('div') as HTMLElement;
        fondo.className = 'kash-swipe-fondo';
        fondo.setAttribute('aria-hidden', 'true');
        fondo.innerHTML = `<i class="pi pi-trash"></i><span></span>`;
        (fondo.querySelector('span') as HTMLElement).textContent = this.kashSwipeTexto();
        // Primero el padre posicionado, para que offsetTop/Left de la fila sean relativos a él.
        if (getComputedStyle(padre).position === 'static') padre.style.position = 'relative';
        fondo.style.top = `${this.el.offsetTop}px`;
        fondo.style.height = `${this.el.offsetHeight}px`;
        fondo.style.left = `${this.el.offsetLeft}px`;
        fondo.style.width = `${this.el.offsetWidth}px`;
        padre.insertBefore(fondo, this.el);
        this.fondo = fondo;

        // La fila tapa el fondo rojo mientras se desliza: toma el color del primer contenedor opaco.
        this.el.style.background = this.colorDeFondo(padre);
        this.el.style.position = 'relative';
        this.el.style.animation = 'none';
        this.el.style.transition = 'none';
    }

    private colorDeFondo(desde: HTMLElement | null): string {
        for (let el = desde; el; el = el.parentElement) {
            const c = getComputedStyle(el).backgroundColor;
            if (c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c)) return c;
        }
        return 'var(--surface-card)';
    }

    /** Encoge la fila (y su fondo rojo) hasta 0 para que las de debajo suban suavemente en vez de saltar. */
    private colapsar(): void {
        const piezas = [this.el, this.fondo].filter((p): p is HTMLElement => !!p);
        for (const p of piezas) {
            p.style.height = `${p.offsetHeight}px`;
            p.style.overflow = 'hidden';
        }
        void this.el.offsetHeight; // fija la altura actual como punto de partida de la transición
        for (const p of piezas) {
            p.style.transition = ['height', 'margin', 'padding', 'border-width'].map((prop) => `${prop} ${COLAPSO_MS}ms ease-out`).join(', ');
            for (const prop of PROPS_COLAPSO) p.style.setProperty(prop, '0');
        }
    }

    private restaurar(): void {
        for (const prop of ['overflow', ...PROPS_COLAPSO]) this.el.style.removeProperty(prop);
        this.el.style.transition = 'transform 200ms var(--kash-motion-easing, ease-out)';
        this.el.style.transform = '';
        const fondo = this.fondo;
        this.fondo = null;
        setTimeout(() => {
            fondo?.remove();
            if (!this.fondo) {
                this.el.style.transition = '';
                this.el.style.background = '';
                this.el.style.position = '';
            }
        }, 220);
    }

    ngOnDestroy(): void {
        this.quitar.forEach((fn) => fn());
        this.fondo?.remove();
    }
}
