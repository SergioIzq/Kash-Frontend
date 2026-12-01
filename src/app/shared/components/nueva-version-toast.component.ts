import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DOCUMENT } from '@angular/common';
import { SwUpdate, VersionReadyEvent } from '@angular/service-worker';
import { filter, fromEvent } from 'rxjs';
import { ButtonModule } from 'primeng/button';

/**
 * Aviso de nueva versión de la PWA. El service worker descarga la versión nueva en segundo plano,
 * pero la pestaña sigue ejecutando la antigua hasta recargar: aquí se le ofrece al usuario hacerlo.
 * Se monta una vez en el layout. En desarrollo el service worker está desactivado y no hace nada.
 */
@Component({
    selector: 'app-nueva-version-toast',
    standalone: true,
    imports: [ButtonModule],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        @if (disponible()) {
            <div class="kash-nueva-version" role="status" aria-live="polite">
                <i class="pi pi-sparkles text-primary"></i>
                <span class="flex-1 font-medium">Hay una nueva versión de Kash disponible</span>
                <p-button label="Recargar" size="small" (onClick)="recargar()" />
                <p-button icon="pi pi-times" [text]="true" [rounded]="true" size="small" severity="secondary" ariaLabel="Cerrar aviso" (onClick)="disponible.set(false)" />
            </div>
        }
    `,
    styles: [`
        .kash-nueva-version {
            position: fixed;
            left: 50%;
            bottom: calc(1rem + env(safe-area-inset-bottom));
            transform: translateX(-50%);
            z-index: 1100;
            display: flex;
            align-items: center;
            gap: 0.75rem;
            width: min(32rem, calc(100vw - 2rem));
            padding: 0.625rem 0.75rem 0.625rem 1rem;
            border-radius: var(--p-border-radius-lg, 12px);
            border: 1px solid var(--surface-border);
            background: var(--surface-overlay, var(--surface-card));
            box-shadow: 0 8px 24px rgba(0, 0, 0, 0.15);
        }
    `]
})
export class NuevaVersionToastComponent {
    private readonly swUpdate = inject(SwUpdate);
    private readonly document = inject(DOCUMENT);

    readonly disponible = signal(false);

    constructor() {
        if (!this.swUpdate.isEnabled) return;
        const destroyRef = inject(DestroyRef);

        this.swUpdate.versionUpdates
            .pipe(
                filter((e): e is VersionReadyEvent => e.type === 'VERSION_READY'),
                takeUntilDestroyed(destroyRef)
            )
            .subscribe(() => this.disponible.set(true));

        // La caché del service worker no se puede recuperar (p. ej. borrada a medias): solo arregla una recarga.
        this.swUpdate.unrecoverable.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => this.document.location.reload());

        // Al volver a la pestaña (habitual en la PWA instalada, que puede llevar días abierta) se busca versión nueva.
        fromEvent(this.document, 'visibilitychange')
            .pipe(
                filter(() => this.document.visibilityState === 'visible'),
                takeUntilDestroyed(destroyRef)
            )
            .subscribe(() => this.swUpdate.checkForUpdate().catch(() => undefined));
    }

    async recargar(): Promise<void> {
        try {
            await this.swUpdate.activateUpdate();
        } finally {
            this.document.location.reload();
        }
    }
}
