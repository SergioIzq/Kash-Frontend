import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Estado vacío común: ilustración (SVG en línea, toma los colores del tema claro/oscuro), icono del tipo de
 * dato, título, explicación y las acciones que se proyecten (normalmente un botón de alta y, si aplica,
 * "Limpiar filtros").
 *
 * <app-empty-state icon="pi pi-wallet" titulo="No hay cuentas" descripcion="…">
 *     <p-button label="Nueva cuenta" icon="pi pi-plus" (onClick)="openNew()" />
 * </app-empty-state>
 */
@Component({
    selector: 'app-empty-state',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: 'kash-empty-state', '[class.compacto]': 'compacto()' },
    styles: [
        `
            :host {
                display: flex;
                flex-direction: column;
                align-items: center;
                gap: 0.5rem;
                padding: 2.5rem 1rem;
                text-align: center;
            }
            :host(.compacto) {
                padding: 1rem 0.5rem;
                gap: 0.35rem;
            }
            .ilustracion {
                position: relative;
                width: 10rem;
                height: 7.5rem;
                margin-bottom: 0.5rem;
            }
            :host(.compacto) .ilustracion {
                width: 6.5rem;
                height: 4.9rem;
                margin-bottom: 0.25rem;
            }
            .ilustracion svg {
                width: 100%;
                height: 100%;
                display: block;
            }
            .ilustracion i {
                position: absolute;
                left: 50%;
                top: 51.5%;
                transform: translate(-50%, -50%);
                font-size: 1.6rem;
                color: var(--primary-color);
            }
            :host(.compacto) .ilustracion i {
                font-size: 1.05rem;
            }
            .titulo {
                margin: 0;
                font-size: 1.1rem;
                font-weight: 600;
                color: var(--text-color);
            }
            :host(.compacto) .titulo {
                font-size: 0.95rem;
            }
            .descripcion {
                margin: 0;
                max-width: 28rem;
                font-size: 0.9rem;
                line-height: 1.45;
                color: var(--text-color-secondary);
            }
            :host(.compacto) .descripcion {
                font-size: 0.8rem;
            }
            .acciones {
                display: flex;
                flex-wrap: wrap;
                justify-content: center;
                gap: 0.5rem;
                margin-top: 0.5rem;
            }
            .acciones:empty {
                display: none;
            }
        `
    ],
    template: `
        <div class="ilustracion" aria-hidden="true">
            <svg viewBox="0 0 160 120" xmlns="http://www.w3.org/2000/svg">
                <ellipse cx="80" cy="66" rx="68" ry="46" style="fill: color-mix(in srgb, var(--primary-color) 9%, transparent)" />
                <!-- Tarjetas de fondo, como registros por llegar -->
                <g transform="rotate(-11 50 60)">
                    <rect x="20" y="40" width="58" height="42" rx="8" style="fill: var(--surface-card); stroke: var(--surface-border)" stroke-width="1.5" />
                    <rect x="29" y="51" width="26" height="5" rx="2.5" style="fill: var(--surface-border)" />
                    <rect x="29" y="62" width="38" height="4" rx="2" style="fill: var(--surface-border)" opacity="0.7" />
                    <rect x="29" y="70" width="18" height="4" rx="2" style="fill: var(--surface-border)" opacity="0.7" />
                </g>
                <g transform="rotate(10 110 56)">
                    <rect x="82" y="36" width="58" height="42" rx="8" style="fill: var(--surface-card); stroke: var(--surface-border)" stroke-width="1.5" />
                    <rect x="91" y="47" width="22" height="5" rx="2.5" style="fill: var(--surface-border)" />
                    <rect x="91" y="58" width="38" height="4" rx="2" style="fill: var(--surface-border)" opacity="0.7" />
                    <rect x="91" y="66" width="28" height="4" rx="2" style="fill: var(--surface-border)" opacity="0.7" />
                </g>
                <!-- Medallón central con el icono -->
                <circle cx="80" cy="62" r="27" style="fill: var(--surface-card)" />
                <circle cx="80" cy="62" r="23" style="fill: color-mix(in srgb, var(--primary-color) 16%, var(--surface-card))" />
                <!-- Destellos -->
                <circle cx="132" cy="24" r="3" style="fill: color-mix(in srgb, var(--primary-color) 45%, transparent)" />
                <circle cx="24" cy="30" r="2" style="fill: color-mix(in srgb, var(--primary-color) 35%, transparent)" />
                <path d="M142 92 l2 -5 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2 z" style="fill: color-mix(in srgb, var(--primary-color) 40%, transparent)" />
            </svg>
            <i [class]="icon()"></i>
        </div>
        <p class="titulo">{{ titulo() }}</p>
        @if (descripcion()) {
            <p class="descripcion">{{ descripcion() }}</p>
        }
        <div class="acciones"><ng-content /></div>
    `
})
export class EmptyStateComponent {
    readonly icon = input('pi pi-inbox');
    readonly titulo = input.required<string>();
    readonly descripcion = input<string>('');
    /** Versión reducida para paneles pequeños (dashboard, tarjetas laterales). */
    readonly compacto = input(false);
}
