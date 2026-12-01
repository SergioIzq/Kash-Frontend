import { ChangeDetectionStrategy, Component, DestroyRef, HostListener, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { DialogModule } from 'primeng/dialog';
import { AtajosService, GRUPOS_ATAJOS, NAVEGACION } from '../service/atajos.service';
import { LayoutService } from '../service/layout.service';
import { AuthStore } from '@/core/stores/auth.store';

/** Tiempo para pulsar la segunda tecla de una secuencia (G y después D). */
const ESPERA_SECUENCIA_MS = 1200;
/** Pantallas que ya gestionan la N por su cuenta (crean un elemento de esa pantalla). */
const RUTAS_CON_N_PROPIA = ['/gastos', '/ingresos', '/traspasos'];

/**
 * Atajos de teclado globales y su ayuda (tecla ?). Se ignoran mientras se escribe en un campo, con
 * modificadores (salvo Mayús para "?") o con un diálogo o panel abierto, para no interferir con formularios.
 */
@Component({
    selector: 'app-atajos',
    standalone: true,
    imports: [DialogModule],
    changeDetection: ChangeDetectionStrategy.OnPush,
    styles: [
        `
            .kash-atajos-grupo + .kash-atajos-grupo {
                margin-top: 1.25rem;
            }
            .kash-atajos-titulo {
                margin: 0 0 0.5rem;
                font-size: 0.75rem;
                font-weight: 600;
                letter-spacing: 0.04em;
                text-transform: uppercase;
                color: var(--text-color-secondary);
            }
            .kash-atajos-fila {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 1rem;
                padding: 0.4rem 0;
                font-size: 0.9rem;
                border-bottom: 1px solid var(--surface-border);
            }
            .kash-atajos-teclas {
                display: inline-flex;
                align-items: center;
                gap: 0.3rem;
                flex-shrink: 0;
                font-size: 0.75rem;
                color: var(--text-color-secondary);
            }
            kbd {
                display: inline-block;
                min-width: 1.6rem;
                padding: 0.15rem 0.45rem;
                border: 1px solid var(--surface-border);
                border-bottom-width: 2px;
                border-radius: 6px;
                background: var(--surface-ground);
                color: var(--text-color);
                font-family: inherit;
                font-size: 0.75rem;
                font-weight: 600;
                text-align: center;
            }
            .kash-atajos-columnas {
                display: grid;
                grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
                gap: 0 2rem;
            }
            .kash-atajos-pendiente {
                position: fixed;
                left: 50%;
                bottom: calc(1.25rem + env(safe-area-inset-bottom));
                transform: translateX(-50%);
                z-index: 1200;
                display: flex;
                align-items: center;
                gap: 0.5rem;
                padding: 0.5rem 0.85rem;
                border-radius: 999px;
                border: 1px solid var(--surface-border);
                background: var(--surface-overlay, var(--surface-card));
                box-shadow: 0 6px 20px rgba(0, 0, 0, 0.15);
                font-size: 0.85rem;
            }
        `
    ],
    template: `
        <p-dialog header="Atajos de teclado" [visible]="atajos.ayudaVisible()" (visibleChange)="atajos.ayudaVisible.set($event)" [modal]="true" [dismissableMask]="true" [draggable]="false" [style]="{ width: '46rem', maxWidth: '95vw' }">
            <div class="kash-atajos-columnas">
                @for (grupo of grupos; track grupo.titulo) {
                    <section class="kash-atajos-grupo">
                        <h3 class="kash-atajos-titulo">{{ grupo.titulo }}</h3>
                        @for (a of grupo.atajos; track a.descripcion) {
                            <div class="kash-atajos-fila">
                                <span>{{ a.descripcion }}</span>
                                <span class="kash-atajos-teclas">
                                    @for (t of a.teclas; track $index; let ultimo = $last) {
                                        <kbd>{{ t }}</kbd>
                                        @if (!ultimo) { <span>{{ a.teclas[0] === 'Ctrl' ? '+' : 'luego' }}</span> }
                                    }
                                </span>
                            </div>
                        }
                    </section>
                }
            </div>
        </p-dialog>

        @if (esperandoSegunda()) {
            <div class="kash-atajos-pendiente" role="status" aria-live="polite"><kbd>G</kbd> Ir a… pulsa D, G, I, T, C, P, O, A, R, B o S</div>
        }
    `
})
export class AppAtajos {
    readonly atajos = inject(AtajosService);
    private readonly router = inject(Router);
    private readonly layout = inject(LayoutService);
    private readonly authStore = inject(AuthStore);

    readonly grupos = GRUPOS_ATAJOS;
    readonly esperandoSegunda = signal(false);
    private temporizador: ReturnType<typeof setTimeout> | null = null;

    constructor() {
        inject(DestroyRef).onDestroy(() => this.cancelarSecuencia());
    }

    @HostListener('document:keydown', ['$event'])
    onTecla(event: KeyboardEvent): void {
        if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
        const destino = event.target as HTMLElement | null;
        if (destino?.closest('input, textarea, select, [contenteditable="true"], [role="combobox"], [role="listbox"]')) return;
        // Con un diálogo o panel abierto (formularios, confirmaciones), solo la ayuda puede cerrarse con su propia tecla.
        if (document.querySelector('.p-dialog-mask, .p-drawer-mask, .p-overlay-mask') && !this.atajos.ayudaVisible()) return;
        if (!this.authStore.isAuthenticated()) return;

        const tecla = event.key.toLowerCase();

        if (this.esperandoSegunda()) {
            this.cancelarSecuencia();
            const destinoNav = NAVEGACION[tecla];
            if (destinoNav) {
                event.preventDefault();
                this.atajos.ayudaVisible.set(false);
                this.router.navigateByUrl(destinoNav.ruta);
            }
            return;
        }

        if (event.key === '?') {
            event.preventDefault();
            this.atajos.ayudaVisible.set(!this.atajos.ayudaVisible());
            return;
        }
        if (this.atajos.ayudaVisible()) return;

        switch (tecla) {
            case 'g':
                event.preventDefault();
                this.esperandoSegunda.set(true);
                this.temporizador = setTimeout(() => this.cancelarSecuencia(), ESPERA_SECUENCIA_MS);
                return;
            case 'n':
                // En Gastos, Ingresos y Traspasos la propia pantalla abre su formulario.
                if (RUTAS_CON_N_PROPIA.includes(this.rutaActual())) return;
                event.preventDefault();
                this.router.navigate(['/gastos'], { queryParams: { nuevo: 1 } });
                return;
            case 'i':
                event.preventDefault();
                this.router.navigate(['/ingresos'], { queryParams: { nuevo: 1 } });
                return;
            case 'o':
                event.preventDefault();
                this.layout.toggleAmountsVisibility();
                return;
        }
    }

    private rutaActual(): string {
        return this.router.url.split(/[?#]/)[0];
    }

    private cancelarSecuencia(): void {
        this.esperandoSegunda.set(false);
        if (this.temporizador) clearTimeout(this.temporizador);
        this.temporizador = null;
    }
}
