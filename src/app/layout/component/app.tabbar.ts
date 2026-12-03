import { Component, computed, effect, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterModule } from '@angular/router';
import { filter, map } from 'rxjs';
import { LayoutService } from '../service/layout.service';
import { AccionNuevoService } from '../service/accion-nuevo.service';
import { BandejaBancoService } from '@/core/services/bandeja-banco.service';
import { haptic } from '@/shared/utils/haptic';

interface Pestana {
    label: string;
    icon: string;
    link: string;
    exact?: boolean;
}

/**
 * Barra de pestañas inferior (solo en móvil, ≤ 991px), como en una app nativa: las secciones más usadas al alcance
 * del pulgar, un botón central para dar de alta y "Más" para abrir el menú lateral con el resto.
 */
@Component({
    selector: 'app-tabbar',
    standalone: true,
    imports: [RouterModule],
    template: `<nav class="kash-tabbar" aria-label="Navegación principal">
        @for (p of izquierda; track p.link) {
            <a class="kash-tab" [routerLink]="p.link" routerLinkActive="kash-tab-active" [routerLinkActiveOptions]="{ exact: !!p.exact }" #rla="routerLinkActive" [attr.aria-current]="rla.isActive ? 'page' : null">
                <i [class]="p.icon"></i>
                <span>{{ p.label }}</span>
            </a>
        }

        <button type="button" class="kash-tab kash-tab-nuevo" [class.kash-tab-active]="enAltaRapida()" aria-label="Nuevo: abre el alta de la pantalla actual o la alta rápida" (click)="nuevo()">
            <span class="kash-tab-nuevo-btn"><i class="pi pi-plus"></i></span>
        </button>

        @for (p of derecha; track p.link) {
            <a class="kash-tab" [routerLink]="p.link" routerLinkActive="kash-tab-active" #rla="routerLinkActive" [attr.aria-current]="rla.isActive ? 'page' : null">
                <i [class]="p.icon"></i>
                <span>{{ p.label }}</span>
            </a>
        }

        <button type="button" class="kash-tab kash-tabbar-more" [class.kash-tab-active]="menuAbierto()" [attr.aria-expanded]="menuAbierto()" (click)="layout.onMenuToggle()">
            <span class="relative">
                <i class="pi pi-bars"></i>
                @if (pendientes()) {
                    <span class="kash-tab-dot" aria-hidden="true"></span>
                }
            </span>
            <span>Más</span>
        </button>
    </nav>`
})
export class AppTabbar {
    readonly layout = inject(LayoutService);
    private readonly bandeja = inject(BandejaBancoService);

    readonly izquierda: Pestana[] = [
        { label: 'Inicio', icon: 'pi pi-home', link: '/', exact: true },
        { label: 'Gastos', icon: 'pi pi-arrow-down', link: '/gastos' }
    ];

    readonly derecha: Pestana[] = [{ label: 'Ingresos', icon: 'pi pi-arrow-up', link: '/ingresos' }];

    readonly menuAbierto = computed(() => this.layout.layoutState().staticMenuMobileActive);

    private readonly router = inject(Router);
    private readonly url = toSignal(this.router.events.pipe(filter((e) => e instanceof NavigationEnd), map(() => this.router.url)), { initialValue: this.router.url });
    readonly enAltaRapida = computed(() => this.url().startsWith('/alta-rapida'));

    private readonly accionNuevo = inject(AccionNuevoService);

    /**
     * "+" contextual: en un listado con alta propia (gastos, ingresos, traspasos, programados; la registran con
     * `alPulsarNuevo`) abre ese alta, que es lo que el usuario espera ahí; en el resto de pantallas, la alta rápida.
     */
    nuevo(): void {
        haptic('ligero');
        const accion = this.accionNuevo.actual();
        if (accion) accion();
        else this.router.navigateByUrl('/alta-rapida');
    }

    /** Punto en "Más" cuando hay movimientos del banco por revisar (su contador vive en el menú lateral). */
    readonly pendientes = computed(() => this.bandeja.porRevisar() > 0);

    constructor() {
        // Número sobre el icono de la app instalada (Android, iOS 16.4+, escritorio): lo pendiente de revisar.
        effect(() => {
            const n = this.bandeja.porRevisar();
            const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
            if (!nav.setAppBadge) return;
            (n > 0 ? nav.setAppBadge(n) : nav.clearAppBadge!()).catch(() => undefined);
        });
    }
}
