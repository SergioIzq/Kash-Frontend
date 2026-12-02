import { DestroyRef, Injectable, inject, signal } from '@angular/core';

type Recarga = () => unknown;

/**
 * Registro de la acción "arrastrar para recargar" de la pantalla visible.
 * Cada página que la admite registra su recarga con `alArrastrarParaRecargar(() => this.refreshTable())`
 * y el indicador global (<app-pull-to-refresh>) la ejecuta al tirar hacia abajo desde arriba del todo.
 */
@Injectable({ providedIn: 'root' })
export class PullToRefreshService {
    private readonly pila = signal<Recarga[]>([]);

    readonly disponible = () => this.pila().length > 0;

    registrar(fn: Recarga): () => void {
        this.pila.update((p) => [...p, fn]);
        return () => this.pila.update((p) => p.filter((f) => f !== fn));
    }

    /** Ejecuta la recarga de la última pantalla registrada (la que está a la vista). */
    async recargar(): Promise<void> {
        const fn = this.pila().at(-1);
        if (fn) await fn();
    }
}

/** Registra la recarga de la página mientras esté a la vista. Llamar en un contexto de inyección (campo o constructor). */
export function alArrastrarParaRecargar(fn: Recarga): void {
    const quitar = inject(PullToRefreshService).registrar(fn);
    inject(DestroyRef).onDestroy(quitar);
}
