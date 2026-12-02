import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, untracked, viewChild } from '@angular/core';
import { CommonModule, DOCUMENT } from '@angular/common';
import { Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter, fromEvent } from 'rxjs';
import { Popover, PopoverModule } from 'primeng/popover';
import { ButtonModule } from 'primeng/button';
import { Notificacion, NotificacionesService, TipoNotificacion } from '@/core/services/notificaciones.service';
import { AuthStore } from '@/core/stores/auth.store';
import { LayoutService } from '../service/layout.service';

const ICONOS: Record<TipoNotificacion, string> = {
    presupuesto: 'pi pi-chart-bar',
    programado: 'pi pi-calendar-clock',
    saldo: 'pi pi-exclamation-triangle',
    banco: 'pi pi-inbox',
    subida: 'pi pi-arrow-up-right',
    resumen: 'pi pi-sparkles'
};

/** Campana de avisos de la barra superior. */
@Component({
    selector: 'app-notificaciones',
    standalone: true,
    imports: [CommonModule, PopoverModule, ButtonModule],
    changeDetection: ChangeDetectionStrategy.OnPush,
    styles: [
        `
            .kash-bell {
                position: relative;
            }
            .kash-bell-badge {
                position: absolute;
                top: 2px;
                right: 2px;
                min-width: 1.1rem;
                height: 1.1rem;
                padding: 0 0.3rem;
                border-radius: 999px;
                font-size: 0.65rem;
                font-weight: 700;
                line-height: 1.1rem;
                text-align: center;
                color: #fff;
                background: var(--p-red-500, #ef4444);
                box-shadow: 0 0 0 2px var(--surface-card);
                pointer-events: none;
            }
            .kash-notif-list {
                width: min(24rem, calc(100vw - 2rem));
                max-height: min(28rem, 70vh);
                overflow-y: auto;
            }
            .kash-notif {
                display: flex;
                gap: 0.75rem;
                width: 100%;
                padding: 0.75rem;
                border: 0;
                border-radius: var(--content-border-radius, 8px);
                background: transparent;
                color: inherit;
                text-align: left;
                cursor: pointer;
                font: inherit;
            }
            .kash-notif:hover,
            .kash-notif:focus-visible {
                background: var(--surface-hover);
            }
            .kash-notif.no-leida {
                background: color-mix(in srgb, var(--primary-color) 7%, transparent);
            }
            .kash-notif-icono {
                display: flex;
                align-items: center;
                justify-content: center;
                width: 2rem;
                height: 2rem;
                flex-shrink: 0;
                border-radius: 999px;
                font-size: 0.85rem;
            }
            .kash-notif-icono[data-sev='danger'] {
                color: var(--p-red-600, #dc2626);
                background: color-mix(in srgb, var(--p-red-500, #ef4444) 14%, transparent);
            }
            .kash-notif-icono[data-sev='warn'] {
                color: var(--p-orange-600, #ea580c);
                background: color-mix(in srgb, var(--p-orange-500, #f97316) 14%, transparent);
            }
            .kash-notif-icono[data-sev='info'] {
                color: var(--primary-color);
                background: color-mix(in srgb, var(--primary-color) 14%, transparent);
            }
            .kash-notif-punto {
                width: 0.5rem;
                height: 0.5rem;
                margin-top: 0.4rem;
                flex-shrink: 0;
                border-radius: 999px;
                background: var(--primary-color);
            }
        `
    ],
    template: `
        <button
            type="button"
            class="layout-topbar-action kash-bell"
            [attr.aria-label]="servicio.noLeidas() ? 'Notificaciones, ' + servicio.noLeidas() + ' sin leer' : 'Notificaciones'"
            title="Notificaciones"
            aria-haspopup="dialog"
            (click)="abrir($event)"
        >
            <i class="pi pi-bell"></i>
            @if (servicio.noLeidas(); as n) {
                <span class="kash-bell-badge" aria-hidden="true">{{ n > 9 ? '9+' : n }}</span>
            }
        </button>

        <p-popover #panel appendTo="body">
            <div class="flex items-center justify-between gap-2 mb-2 px-1">
                <span class="font-semibold">Notificaciones</span>
                <div class="flex items-center">
                    <p-button icon="pi pi-refresh" [text]="true" [rounded]="true" size="small" severity="secondary" ariaLabel="Actualizar notificaciones" [loading]="servicio.cargando()" (onClick)="servicio.refrescar(true)" />
                    @if (servicio.noLeidas()) {
                        <p-button label="Marcar todo leído" [text]="true" size="small" (onClick)="servicio.marcarTodasLeidas()" />
                    }
                </div>
            </div>
            <div class="kash-notif-list" role="list">
                @for (n of servicio.notificaciones(); track n.id) {
                    <button type="button" role="listitem" class="kash-notif" [class.no-leida]="!servicio.esLeida(n.id)" (click)="ir(n, panel)">
                        <span class="kash-notif-icono" [attr.data-sev]="n.severidad"><i [class]="icono(n)"></i></span>
                        <span class="flex flex-col gap-1 flex-1 min-w-0">
                            <span class="font-medium text-sm">{{ n.titulo }}</span>
                            <span class="text-xs text-500">{{ mensaje(n) }}</span>
                        </span>
                        @if (!servicio.esLeida(n.id)) {
                            <span class="kash-notif-punto" aria-label="Sin leer"></span>
                        }
                    </button>
                } @empty {
                    <div class="flex flex-col items-center gap-2 py-6 text-500 text-sm">
                        @if (servicio.cargando()) {
                            <i class="pi pi-spin pi-spinner"></i> Buscando novedades…
                        } @else {
                            <i class="pi pi-check-circle text-2xl text-green-500"></i>
                            Todo en orden, no hay avisos.
                        }
                    </div>
                }
            </div>
        </p-popover>
    `
})
export class AppNotificaciones {
    readonly servicio = inject(NotificacionesService);
    private readonly authStore = inject(AuthStore);
    private readonly layout = inject(LayoutService);
    private readonly router = inject(Router);

    constructor() {
        // Al iniciar sesión se calculan; al cerrarla se vacían.
        effect(() => {
            const autenticado = this.authStore.isAuthenticated();
            untracked(() => (autenticado ? this.servicio.refrescar() : this.servicio.limpiar()));
        });

        const documento = inject(DOCUMENT);
        fromEvent(documento, 'visibilitychange')
            .pipe(
                filter(() => documento.visibilityState === 'visible' && this.authStore.isAuthenticated()),
                takeUntilDestroyed(inject(DestroyRef))
            )
            .subscribe(() => this.servicio.refrescarSiCaducado());
    }

    private readonly panel = viewChild<Popover>('panel');

    abrir(event: Event): void {
        this.servicio.refrescarSiCaducado();
        this.panel()?.toggle(event);
    }

    ir(n: Notificacion, panel: Popover): void {
        this.servicio.marcarLeida(n.id);
        panel.hide();
        this.router.navigateByUrl(n.ruta);
    }

    icono(n: Notificacion): string {
        return ICONOS[n.tipo];
    }

    /** Con los importes ocultos, también en los avisos. */
    mensaje(n: Notificacion): string {
        return this.layout.isAmountsHidden() ? n.mensaje.replace(/-?\d[\d.]*(,\d+)? €/g, '**** €') : n.mensaje;
    }
}
