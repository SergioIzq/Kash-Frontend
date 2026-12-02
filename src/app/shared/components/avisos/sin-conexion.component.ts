import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { AvisoService } from '@/core/services/aviso.service';

/**
 * Banner fijo bajo la barra superior mientras no hay red, en lugar de un aviso de error por cada petición fallida.
 * El interceptor de errores no muestra nada para los fallos de red cuando el navegador ya sabe que está sin conexión.
 */
@Component({
    selector: 'app-sin-conexion',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        @if (sinConexion()) {
            <div class="kash-sin-conexion" role="status" aria-live="polite">
                <i class="pi pi-wifi" aria-hidden="true"></i>
                <span>Sin conexión. Los cambios no se guardarán hasta que vuelvas a tener red.</span>
            </div>
        }
    `,
    styles: [
        `
            .kash-sin-conexion {
                position: fixed;
                top: 0;
                left: 0;
                right: 0;
                z-index: 2900;
                display: flex;
                align-items: center;
                justify-content: center;
                gap: 0.5rem;
                padding: calc(0.4rem + env(safe-area-inset-top)) 1rem 0.4rem;
                background: #3f3f46;
                color: #fafafa;
                font-size: 0.8rem;
                font-weight: 500;
                text-align: center;
                animation: kash-sin-conexion-bajar 0.25s ease;
            }

            @keyframes kash-sin-conexion-bajar {
                from {
                    transform: translateY(-100%);
                }
            }
        `
    ]
})
export class SinConexionComponent {
    private readonly avisos = inject(AvisoService);
    readonly sinConexion = signal(typeof navigator !== 'undefined' && navigator.onLine === false);

    constructor() {
        if (typeof window === 'undefined') return;
        const desconectar = () => this.sinConexion.set(true);
        const conectar = () => {
            if (!this.sinConexion()) return;
            this.sinConexion.set(false);
            this.avisos.exito('Vuelves a tener conexión', undefined, { vida: 2000 });
        };
        window.addEventListener('offline', desconectar);
        window.addEventListener('online', conectar);
        inject(DestroyRef).onDestroy(() => {
            window.removeEventListener('offline', desconectar);
            window.removeEventListener('online', conectar);
        });
    }
}
