import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { SkeletonModule } from 'primeng/skeleton';

/**
 * Esqueleto de carga con la forma del contenido real, en lugar de un "Cargando…":
 * - `barras`: etiqueta + importe + barra de progreso (presupuestos, objetivos, categorías).
 * - `filas`: fecha + texto + importe (próximos cargos, listas de movimientos).
 * - `tabla`: filas de varias columnas.
 * - `grafico`: barras verticales de alturas distintas.
 */
@Component({
    selector: 'app-panel-skeleton',
    standalone: true,
    imports: [SkeletonModule],
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { role: 'status', 'aria-live': 'polite', '[attr.aria-label]': 'etiqueta()' },
    template: `
        @switch (tipo()) {
            @case ('barras') {
                @for (i of indices(); track i) {
                    <div class="mb-3">
                        <div class="flex justify-between mb-2">
                            <p-skeleton [width]="anchos[i % anchos.length]" height="0.8rem" />
                            <p-skeleton width="3.5rem" height="0.8rem" />
                        </div>
                        <p-skeleton height="0.5rem" borderRadius="4px" />
                    </div>
                }
            }
            @case ('filas') {
                @for (i of indices(); track i) {
                    <div class="flex items-center gap-3 py-2">
                        <p-skeleton width="2.5rem" height="0.8rem" />
                        <p-skeleton [width]="anchos[i % anchos.length]" height="0.8rem" styleClass="flex-1" />
                        <p-skeleton width="4rem" height="0.8rem" />
                    </div>
                }
            }
            @case ('tabla') {
                @for (i of indices(); track i) {
                    <div class="flex items-center gap-3 py-2 border-b border-surface-200 dark:border-surface-700">
                        <p-skeleton shape="circle" size="1.6rem" />
                        <p-skeleton [width]="anchos[i % anchos.length]" height="0.8rem" />
                        <span class="flex-1"></span>
                        <p-skeleton width="4.5rem" height="0.8rem" />
                        <p-skeleton width="5rem" height="0.8rem" />
                    </div>
                }
            }
            @case ('grafico') {
                <div class="flex items-end gap-2" [style.height]="altura()">
                    @for (h of alturasGrafico; track $index) {
                        <p-skeleton styleClass="flex-1" [height]="h" borderRadius="4px 4px 0 0" />
                    }
                </div>
            }
        }
    `
})
export class PanelSkeletonComponent {
    readonly tipo = input<'barras' | 'filas' | 'tabla' | 'grafico'>('filas');
    readonly filas = input(3);
    readonly altura = input('200px');
    readonly etiqueta = input('Cargando');

    readonly indices = computed(() => Array.from({ length: this.filas() }, (_, i) => i));
    /** Anchos distintos por fila para que no parezca un bloque uniforme. */
    readonly anchos = ['55%', '40%', '65%', '48%', '35%', '60%'];
    readonly alturasGrafico = ['45%', '70%', '55%', '85%', '60%', '75%', '50%', '90%', '65%', '40%', '80%', '58%'];
}
