import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { toSignal } from '@angular/core/rxjs-interop';
import { SwPush } from '@angular/service-worker';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';

export type EstadoPush =
    /** El navegador no tiene Web Push o el service worker no está activo (en desarrollo no lo está). */
    | 'no-soportado'
    /** iPhone/iPad en Safari: solo funciona con la app añadida a la pantalla de inicio. */
    | 'requiere-instalar'
    /** El usuario bloqueó las notificaciones: solo se pueden reactivar desde los ajustes del sistema. */
    | 'denegado'
    /** El servidor no tiene claves VAPID configuradas. */
    | 'no-configurado'
    | 'inactivo'
    | 'activo';

const API = `${environment.apiUrl}/notificaciones-push`;

/** Tipos de aviso que el usuario puede activar o desactivar (para todos sus dispositivos). */
export interface PreferenciasPush {
    banco: boolean;
    presupuesto: boolean;
    programados: boolean;
    resumen: boolean;
}

export const TIPOS_AVISO: { clave: keyof PreferenciasPush; etiqueta: string; detalle: string }[] = [
    { clave: 'banco', etiqueta: 'Movimientos del banco', detalle: 'Cuando llegan movimientos nuevos por revisar' },
    { clave: 'presupuesto', etiqueta: 'Presupuestos', detalle: 'Al llegar al 80 % y al superar el 100 %' },
    { clave: 'programados', etiqueta: 'Programados', detalle: 'La tarde antes de un cobro y cuando se registra' },
    { clave: 'resumen', etiqueta: 'Resumen del mes', detalle: 'El día 1, con cómo fue el mes anterior' }
];

/**
 * Notificaciones push en este dispositivo (Web Push con el service worker de Angular).
 * El permiso solo se pide al pulsar "Activar" (iOS lo exige y en Android evita que el navegador lo bloquee).
 * Al pulsar una notificación, el service worker abre la app en la URL que manda el servidor.
 */
@Injectable({ providedIn: 'root' })
export class PushNotificacionesService {
    private readonly http = inject(HttpClient);
    private readonly swPush = inject(SwPush);

    private readonly suscripcion = toSignal(this.swPush.subscription, { initialValue: null });
    private readonly permiso = signal<NotificationPermission>(typeof Notification === 'undefined' ? 'default' : Notification.permission);
    private readonly sinClaveServidor = signal(false);
    readonly ocupado = signal(false);

    readonly estado = computed<EstadoPush>(() => {
        if (esIosSinInstalar()) return 'requiere-instalar';
        if (!this.swPush.isEnabled || typeof window === 'undefined' || !('PushManager' in window)) return 'no-soportado';
        if (this.permiso() === 'denied') return 'denegado';
        if (this.sinClaveServidor()) return 'no-configurado';
        return this.suscripcion() ? 'activo' : 'inactivo';
    });

    /** Pide permiso, suscribe el dispositivo y lo registra en el servidor. Llamar desde un clic del usuario. */
    async activar(): Promise<boolean> {
        if (this.estado() !== 'inactivo') return this.estado() === 'activo';
        this.ocupado.set(true);
        try {
            let clave: string;
            try {
                clave = (await firstValueFrom(this.http.get<{ clavePublica: string }>(`${API}/clave`))).clavePublica;
            } catch {
                this.sinClaveServidor.set(true);
                return false;
            }

            let sub: PushSubscription;
            try {
                sub = await this.swPush.requestSubscription({ serverPublicKey: clave });
            } finally {
                this.permiso.set(Notification.permission);
            }
            await firstValueFrom(this.http.post(`${API}/suscripciones`, sub.toJSON()));
            // Una notificación de prueba confirma al momento que llegan a este dispositivo.
            await firstValueFrom(this.http.post(`${API}/prueba`, {})).catch(() => undefined);
            await this.cargarPreferencias();
            return true;
        } catch {
            return false;
        } finally {
            this.ocupado.set(false);
        }
    }

    /** Preferencias del usuario; null hasta cargarlas. */
    readonly preferencias = signal<PreferenciasPush | null>(null);

    async cargarPreferencias(): Promise<void> {
        try {
            this.preferencias.set(await firstValueFrom(this.http.get<PreferenciasPush>(`${API}/preferencias`)));
        } catch {
            // Sin conexión o push no disponible: el panel simplemente no muestra las opciones.
        }
    }

    /** Cambia un tipo de aviso al momento (optimista) y lo deshace si el servidor falla. */
    async cambiarPreferencia(clave: keyof PreferenciasPush, valor: boolean): Promise<void> {
        const anterior = this.preferencias();
        if (!anterior) return;
        const nuevas = { ...anterior, [clave]: valor };
        this.preferencias.set(nuevas);
        try {
            await firstValueFrom(this.http.put(`${API}/preferencias`, nuevas));
        } catch {
            this.preferencias.set(anterior);
        }
    }

    /** Deja de recibir notificaciones en este dispositivo. */
    async desactivar(): Promise<void> {
        this.ocupado.set(true);
        try {
            await this.darDeBaja();
        } finally {
            this.ocupado.set(false);
        }
    }

    /**
     * Al cerrar sesión (antes de invalidar la cookie): el servidor deja de enviar a este dispositivo, que puede
     * pasar a usarlo otra persona. No falla nunca.
     */
    async darDeBaja(): Promise<void> {
        const sub = this.suscripcion();
        if (!sub) return;
        await firstValueFrom(this.http.post(`${API}/suscripciones/baja`, { endpoint: sub.endpoint })).catch(() => undefined);
        await this.swPush.unsubscribe().catch(() => undefined);
    }

    /**
     * Al entrar con sesión: si este dispositivo ya estaba suscrito, se vuelve a registrar. Así el servidor tiene
     * las claves al día (el navegador puede renovarlas) y queda asociado al usuario que ha iniciado sesión.
     */
    async sincronizar(): Promise<void> {
        if (!this.swPush.isEnabled) return;
        const sub = await firstValueFrom(this.swPush.subscription).catch(() => null);
        if (sub) await firstValueFrom(this.http.post(`${API}/suscripciones`, sub.toJSON())).catch(() => undefined);
    }
}

function esIosSinInstalar(): boolean {
    if (typeof navigator === 'undefined') return false;
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const instalada = matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    return ios && !instalada;
}
