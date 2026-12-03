import { DestroyRef, Injectable, inject, signal } from '@angular/core';

type Accion = () => unknown;

/**
 * Qué hace el "+" central de la barra de pestañas en la pantalla visible. Sin nada registrado, abre la alta rápida.
 * Mismo esquema que PullToRefreshService: la última pantalla registrada es la que está a la vista.
 */
@Injectable({ providedIn: 'root' })
export class AccionNuevoService {
    private readonly pila = signal<Accion[]>([]);

    readonly actual = () => this.pila().at(-1);

    registrar(fn: Accion): () => void {
        this.pila.update((p) => [...p, fn]);
        return () => this.pila.update((p) => p.filter((f) => f !== fn));
    }
}

/** El "+" de la barra de pestañas ejecuta `fn` mientras la página esté a la vista. Llamar en un contexto de inyección. */
export function alPulsarNuevo(fn: Accion): void {
    const quitar = inject(AccionNuevoService).registrar(fn);
    inject(DestroyRef).onDestroy(quitar);
}
