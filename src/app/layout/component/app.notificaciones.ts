import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, untracked, viewChild } from '@angular/core';
import { CommonModule, DOCUMENT } from '@angular/common';
import { Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter, fromEvent } from 'rxjs';
import { Popover, PopoverModule } from 'primeng/popover';
import { ButtonModule } from 'primeng/button';
import { Notificacion, NotificacionesService, TipoNotificacion } from '@/core/services/notificaciones.service';
import { PushNotificacionesService, TIPOS_AVISO } from '@/core/services/push-notificaciones.service';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { FormsModule } from '@angular/forms';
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
    imports: [CommonModule, PopoverModule, ButtonModule, ToggleSwitchModule, FormsModule],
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
            .kash-notif-fila {
                position: relative;
                display: flex;
                align-items: flex-start;
                border-radius: var(--content-border-radius, 8px);
            }
            .kash-notif-fila:hover,
            .kash-notif-fila:focus-within {
                background: var(--surface-hover);
            }
            .kash-notif-fila.no-leida {
                background: color-mix(in srgb, var(--primary-color) 7%, transparent);
            }
            .kash-notif:focus-visible {
                outline: 2px solid var(--primary-color);
                outline-offset: -2px;
            }
            .kash-notif-descartar {
                display: grid;
                place-items: center;
                flex-shrink: 0;
                width: 2rem;
                height: 2rem;
                margin: 0.5rem 0.25rem 0 0;
                border: 0;
                border-radius: 999px;
                background: transparent;
                color: var(--text-color-secondary);
                cursor: pointer;
                font-size: 0.75rem;
            }
            .kash-notif-descartar:hover,
            .kash-notif-descartar:focus-visible {
                background: color-mix(in srgb, var(--text-color) 10%, transparent);
                color: var(--text-color);
            }
            /* Con ratón, la X aparece al pasar por encima (en táctil está siempre visible). */
            @media (hover: hover) {
                .kash-notif-descartar {
                    opacity: 0;
                }
                .kash-notif-fila:hover .kash-notif-descartar,
                .kash-notif-fila:focus-within .kash-notif-descartar {
                    opacity: 1;
                }
            }
            .kash-notif-contador {
                padding: 0.1rem 0.5rem;
                border-radius: 999px;
                font-size: 0.7rem;
                font-weight: 600;
                color: var(--primary-color);
                background: color-mix(in srgb, var(--primary-color) 12%, transparent);
            }
            .kash-notif-acciones {
                display: flex;
                flex-wrap: wrap;
                justify-content: space-between;
                gap: 0.25rem;
                width: min(24rem, calc(100vw - 2rem));
                margin-top: 0.25rem;
                padding-top: 0.25rem;
                border-top: 1px solid var(--surface-border);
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
            .kash-push {
                display: flex;
                align-items: center;
                gap: 0.6rem;
                width: min(24rem, calc(100vw - 2rem));
                margin-top: 0.5rem;
                padding: 0.75rem 0.25rem 0.25rem;
                border-top: 1px solid var(--surface-border);
                color: var(--text-color-secondary);
                line-height: 1.4;
            }
            .kash-push-tipos {
                display: flex;
                flex-direction: column;
                width: min(24rem, calc(100vw - 2rem));
                padding: 0.25rem 0.25rem 0;
            }
            .kash-push-tipo {
                display: flex;
                align-items: center;
                gap: 0.75rem;
                padding: 0.5rem 0;
                cursor: pointer;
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
                <span class="flex items-center gap-2">
                    <span class="font-semibold">Notificaciones</span>
                    @if (servicio.noLeidas(); as n) {
                        <span class="kash-notif-contador">{{ n }} sin leer</span>
                    }
                </span>
                <p-button icon="pi pi-refresh" [text]="true" [rounded]="true" size="small" severity="secondary" ariaLabel="Actualizar notificaciones" [loading]="servicio.cargando()" (onClick)="servicio.refrescar(true)" />
            </div>
            <div class="kash-notif-list" role="list">
                @for (n of servicio.notificaciones(); track n.id) {
                    <div role="listitem" class="kash-notif-fila" [class.no-leida]="!servicio.esLeida(n.id)">
                        <button type="button" class="kash-notif" (click)="ir(n, panel)">
                            <span class="kash-notif-icono" [attr.data-sev]="n.severidad"><i [class]="icono(n)"></i></span>
                            <span class="flex flex-col gap-1 flex-1 min-w-0">
                                <span class="font-medium text-sm">{{ n.titulo }}</span>
                                <span class="text-xs text-500">{{ mensaje(n) }}</span>
                            </span>
                            @if (!servicio.esLeida(n.id)) {
                                <span class="kash-notif-punto" aria-label="Sin leer"></span>
                            }
                        </button>
                        <button type="button" class="kash-notif-descartar" [attr.aria-label]="'Descartar: ' + n.titulo" title="Descartar" (click)="servicio.descartar(n.id)">
                            <i class="pi pi-times"></i>
                        </button>
                    </div>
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

            @if (servicio.noLeidas() || servicio.hayLeidas()) {
                <div class="kash-notif-acciones">
                    @if (servicio.noLeidas()) {
                        <p-button label="Marcar todo como leído" icon="pi pi-check" [text]="true" size="small" (onClick)="servicio.marcarTodasLeidas()" />
                    }
                    @if (servicio.hayLeidas()) {
                        <p-button label="Borrar leídas" icon="pi pi-trash" [text]="true" size="small" severity="secondary" (onClick)="servicio.descartarLeidas()" />
                    }
                </div>
            }

            <!-- Notificaciones push en este dispositivo (llegan aunque la app esté cerrada). -->
            @switch (push.estado()) {
                @case ('inactivo') {
                    <div class="kash-push">
                        <i class="pi pi-mobile"></i>
                        <span class="flex-1 text-xs">Recibe los avisos importantes en este dispositivo aunque Kash esté cerrada.</span>
                        <p-button label="Activar" size="small" [loading]="push.ocupado()" (onClick)="push.activar()" />
                    </div>
                }
                @case ('activo') {
                    <div class="kash-push">
                        <i class="pi pi-check-circle text-green-500"></i>
                        <span class="flex-1 text-xs">Notificaciones activadas en este dispositivo.</span>
                        <p-button label="Desactivar" size="small" [text]="true" severity="secondary" [loading]="push.ocupado()" (onClick)="push.desactivar()" />
                    </div>
                    @if (push.preferencias(); as prefs) {
                        <div class="kash-push-tipos" role="group" aria-label="Qué avisos recibir">
                            @for (t of tiposAviso; track t.clave) {
                                <label class="kash-push-tipo">
                                    <span class="flex flex-col flex-1 min-w-0">
                                        <span class="text-sm">{{ t.etiqueta }}</span>
                                        <span class="text-xs text-500">{{ t.detalle }}</span>
                                    </span>
                                    <p-toggleswitch [ngModel]="prefs[t.clave]" (ngModelChange)="push.cambiarPreferencia(t.clave, $event)" [ariaLabel]="t.etiqueta" />
                                </label>
                            }
                        </div>
                    }
                }
                @case ('requiere-instalar') {
                    <div class="kash-push">
                        <i class="pi pi-info-circle"></i>
                        <span class="flex-1 text-xs">Para recibir avisos en el iPhone, añade Kash a la pantalla de inicio: <b>Compartir → Añadir a pantalla de inicio</b>, y ábrela desde allí.</span>
                    </div>
                }
                @case ('denegado') {
                    <div class="kash-push">
                        <i class="pi pi-ban text-500"></i>
                        <span class="flex-1 text-xs">Has bloqueado las notificaciones de Kash. Puedes permitirlas en los ajustes del navegador o del móvil.</span>
                    </div>
                }
            }
        </p-popover>
    `
})
export class AppNotificaciones {
    readonly servicio = inject(NotificacionesService);
    readonly push = inject(PushNotificacionesService);
    private readonly authStore = inject(AuthStore);
    private readonly layout = inject(LayoutService);
    private readonly router = inject(Router);

    constructor() {
        // Al iniciar sesión se calculan; al cerrarla se vacían.
        let habiaSesion = false;
        effect(() => {
            const autenticado = this.authStore.isAuthenticated();
            // El estado de leídas/descartadas local solo se borra al cerrar una sesión, no al arrancar sin ella.
            const cerrandoSesion = habiaSesion && !autenticado;
            habiaSesion = autenticado;
            untracked(() => (autenticado ? this.servicio.refrescar() : this.servicio.limpiar(cerrandoSesion)));
            // Si este dispositivo ya recibía push, se vuelve a registrar para el usuario que acaba de entrar.
            if (autenticado) untracked(() => this.push.sincronizar());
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

    readonly tiposAviso = TIPOS_AVISO;

    abrir(event: Event): void {
        this.servicio.refrescarSiCaducado();
        if (this.push.estado() === 'activo' && !this.push.preferencias()) this.push.cargarPreferencias();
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
