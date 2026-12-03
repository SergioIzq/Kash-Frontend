import { ChangeDetectionStrategy, Component, DOCUMENT, ElementRef, HostListener, effect, inject, viewChild } from '@angular/core';
import { AvisoService } from '@/core/services/aviso.service';
import { haptic } from '@/shared/utils/haptic';

/**
 * Confirmaciones en móvil como hoja de acciones (action sheet de iOS / bottom sheet de Android):
 * sale desde abajo, la acción principal queda al alcance del pulgar, la destructiva en rojo y "Cancelar" aparte.
 * Tocar fuera o pulsar Escape cancela. La abre AvisoService.confirmar() en pantallas táctiles.
 */
@Component({
    selector: 'app-hoja-acciones',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        @if (avisos.confirmacionMovil(); as c) {
            <div class="kash-hoja-mascara" (click)="cancelar()"></div>
            <div #hoja class="kash-hoja" role="alertdialog" aria-modal="true" aria-labelledby="kash-hoja-titulo" aria-describedby="kash-hoja-mensaje" tabindex="-1">
                <div class="kash-hoja-grupo">
                    <div class="kash-hoja-cabecera">
                        @if (c.header) {
                            <div id="kash-hoja-titulo" class="kash-hoja-titulo">{{ c.header }}</div>
                        }
                        @if (c.message) {
                            <div id="kash-hoja-mensaje" class="kash-hoja-mensaje">{{ c.message }}</div>
                        }
                    </div>
                    @if (c.acceptVisible !== false) {
                        <button type="button" class="kash-hoja-boton" [class.kash-hoja-destructivo]="c.destructivo" (click)="aceptar()">
                            {{ c.acceptLabel || 'Aceptar' }}
                        </button>
                    }
                </div>
                @if (c.rejectVisible !== false) {
                    <button type="button" class="kash-hoja-boton kash-hoja-cancelar" (click)="cancelar()">{{ c.rejectLabel || 'Cancelar' }}</button>
                }
            </div>
        }
    `,
    styles: [
        `
            .kash-hoja-mascara {
                position: fixed;
                inset: 0;
                z-index: 2500;
                background: rgba(0, 0, 0, 0.4);
                animation: kash-hoja-fundido 0.2s ease;
            }

            .kash-hoja {
                position: fixed;
                left: 0;
                right: 0;
                bottom: 0;
                z-index: 2501;
                display: flex;
                flex-direction: column;
                gap: 0.5rem;
                width: min(32rem, 100%);
                margin: 0 auto;
                padding: 0 0.5rem calc(0.5rem + env(safe-area-inset-bottom));
                outline: none;
                animation: kash-hoja-subir 0.28s cubic-bezier(0.2, 0.9, 0.3, 1);
                /* Vuelve a su sitio si se suelta sin llegar a cerrarla (arrastre en MobileUxService). */
                transition: transform 0.2s ease-out;
            }

            .kash-hoja-grupo {
                display: flex;
                flex-direction: column;
                overflow: hidden;
                border-radius: 0.875rem;
                background: var(--surface-overlay, var(--surface-card, #fff));
            }

            .kash-hoja-cabecera {
                padding: 0.9rem 1rem;
                text-align: center;
                touch-action: none; /* el arrastre para cerrar no hace scroll en la página de debajo */
                border-bottom: 1px solid var(--surface-border, rgba(0, 0, 0, 0.1));
            }

            .kash-hoja-titulo {
                font-weight: 600;
                font-size: 0.85rem;
                color: var(--text-color-secondary, #6b7280);
            }

            .kash-hoja-mensaje {
                margin-top: 0.25rem;
                font-size: 0.8rem;
                line-height: 1.35;
                color: var(--text-color-secondary, #6b7280);
            }

            .kash-hoja-boton {
                min-height: 3.5rem;
                border: 0;
                background: var(--surface-overlay, var(--surface-card, #fff));
                color: var(--primary-color, #3b82f6);
                font: inherit;
                font-size: 1.1rem;
                cursor: pointer;
            }
            .kash-hoja-boton:active {
                background: var(--surface-hover, rgba(0, 0, 0, 0.06));
            }

            .kash-hoja-destructivo {
                color: #ef4444;
            }

            .kash-hoja-cancelar {
                border-radius: 0.875rem;
                font-weight: 600;
            }

            @keyframes kash-hoja-subir {
                from {
                    transform: translateY(100%);
                }
            }
            @keyframes kash-hoja-fundido {
                from {
                    opacity: 0;
                }
            }

            @media (prefers-reduced-motion: reduce) {
                .kash-hoja,
                .kash-hoja-mascara {
                    animation-duration: 0.01ms;
                }
            }
        `
    ]
})
export class HojaAccionesComponent {
    readonly avisos = inject(AvisoService);
    private readonly document = inject(DOCUMENT);
    private readonly hoja = viewChild<ElementRef<HTMLElement>>('hoja');
    private enfocadoAntes: HTMLElement | null = null;

    constructor() {
        effect(() => {
            const confirmacion = this.avisos.confirmacionMovil();
            const hoja = this.hoja()?.nativeElement;
            if (confirmacion && hoja) {
                this.enfocadoAntes ??= this.document.activeElement as HTMLElement | null;
                // Quita el teclado si estaba abierto y deja el foco en la hoja para los lectores de pantalla.
                hoja.focus({ preventScroll: true });
                // Vibrar en cada confirmación cansa: solo avisa cuando se va a borrar o descartar algo.
                if (confirmacion.destructivo) haptic('aviso');
            }
        });
    }

    aceptar(): void {
        haptic('ligero');
        this.cerrar(true);
    }

    @HostListener('document:keydown.escape')
    cancelar(): void {
        if (!this.avisos.confirmacionMovil()) return;
        this.cerrar(false);
    }

    private cerrar(aceptada: boolean): void {
        const previo = this.enfocadoAntes;
        this.enfocadoAntes = null;
        this.avisos.resolverConfirmacion(aceptada);
        if (previo?.isConnected && !aceptada) previo.focus({ preventScroll: true });
    }
}
