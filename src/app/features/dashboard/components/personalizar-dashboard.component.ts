import { ChangeDetectionStrategy, Component, computed, inject, model } from '@angular/core';
import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { FormsModule } from '@angular/forms';
import { DashboardPreferenciasService, KPIS, PANELES } from '../dashboard-preferencias.service';

/** Diálogo para mostrar/ocultar y reordenar los indicadores y paneles del dashboard (arrastrando o con flechas). */
@Component({
    selector: 'app-personalizar-dashboard',
    standalone: true,
    imports: [DialogModule, ButtonModule, ToggleSwitchModule, FormsModule, CdkDropList, CdkDrag, CdkDragHandle],
    changeDetection: ChangeDetectionStrategy.OnPush,
    styles: [
        `
            .kash-pz-titulo {
                margin: 0 0 0.5rem;
                font-size: 0.75rem;
                font-weight: 600;
                letter-spacing: 0.04em;
                text-transform: uppercase;
                color: var(--text-color-secondary);
            }
            .kash-pz-lista {
                display: flex;
                flex-direction: column;
                gap: 0.4rem;
                margin-bottom: 1.25rem;
            }
            .kash-pz-item {
                display: flex;
                align-items: center;
                gap: 0.6rem;
                padding: 0.5rem 0.6rem;
                border: 1px solid var(--surface-border);
                border-radius: var(--content-border-radius, 8px);
                background: var(--surface-card);
            }
            .kash-pz-item.oculto .kash-pz-texto {
                opacity: 0.5;
            }
            .kash-pz-asa {
                cursor: grab;
                color: var(--text-color-secondary);
                padding: 0.25rem;
            }
            .kash-pz-texto {
                display: flex;
                flex-direction: column;
                flex: 1;
                min-width: 0;
            }
            .cdk-drag-preview {
                box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18);
            }
            .cdk-drag-placeholder {
                opacity: 0.3;
            }
            .cdk-drop-list-dragging .kash-pz-item:not(.cdk-drag-placeholder) {
                transition: transform 200ms ease;
            }
        `
    ],
    template: `
        <p-dialog header="Personalizar el dashboard" [(visible)]="visible" [modal]="true" [dismissableMask]="true" [draggable]="false" [style]="{ width: '34rem', maxWidth: '95vw' }">
            <p class="text-500 text-sm mt-0 mb-4">Elige qué ver y en qué orden. Arrastra con <i class="pi pi-bars text-xs"></i> o usa las flechas. Los cambios se aplican al momento y se guardan en este navegador.</p>

            <h3 class="kash-pz-titulo">Indicadores</h3>
            <div class="kash-pz-lista" cdkDropList (cdkDropListDropped)="soltar('kpis', $event)">
                @for (k of kpis(); track k.id; let i = $index; let primero = $first; let ultimo = $last) {
                    <div class="kash-pz-item" [class.oculto]="!k.visible" cdkDrag cdkDragLockAxis="y">
                        <span class="kash-pz-asa" cdkDragHandle aria-hidden="true"><i class="pi pi-bars"></i></span>
                        <i [class]="k.icono + ' text-primary'"></i>
                        <span class="kash-pz-texto">
                            <span class="font-medium text-sm">{{ k.nombre }}</span>
                            <span class="text-xs text-500 truncate">{{ k.descripcion }}</span>
                        </span>
                        <p-button icon="pi pi-arrow-up" [text]="true" [rounded]="true" size="small" severity="secondary" [disabled]="primero" [ariaLabel]="'Subir ' + k.nombre" (onClick)="prefs.mover('kpis', i, i - 1)" />
                        <p-button icon="pi pi-arrow-down" [text]="true" [rounded]="true" size="small" severity="secondary" [disabled]="ultimo" [ariaLabel]="'Bajar ' + k.nombre" (onClick)="prefs.mover('kpis', i, i + 1)" />
                        <p-toggleswitch [ngModel]="k.visible" (ngModelChange)="prefs.alternar('kpis', k.id)" [ariaLabel]="'Mostrar ' + k.nombre" />
                    </div>
                }
            </div>

            <h3 class="kash-pz-titulo">Paneles</h3>
            <div class="kash-pz-lista" cdkDropList (cdkDropListDropped)="soltar('paneles', $event)">
                @for (p of paneles(); track p.id; let i = $index; let primero = $first; let ultimo = $last) {
                    <div class="kash-pz-item" [class.oculto]="!p.visible" cdkDrag cdkDragLockAxis="y">
                        <span class="kash-pz-asa" cdkDragHandle aria-hidden="true"><i class="pi pi-bars"></i></span>
                        <i [class]="p.icono + ' text-primary'"></i>
                        <span class="kash-pz-texto">
                            <span class="font-medium text-sm">{{ p.nombre }}</span>
                            <span class="text-xs text-500 truncate">{{ p.descripcion }}</span>
                        </span>
                        <p-button icon="pi pi-arrow-up" [text]="true" [rounded]="true" size="small" severity="secondary" [disabled]="primero" [ariaLabel]="'Subir ' + p.nombre" (onClick)="prefs.mover('paneles', i, i - 1)" />
                        <p-button icon="pi pi-arrow-down" [text]="true" [rounded]="true" size="small" severity="secondary" [disabled]="ultimo" [ariaLabel]="'Bajar ' + p.nombre" (onClick)="prefs.mover('paneles', i, i + 1)" />
                        <p-toggleswitch [ngModel]="p.visible" (ngModelChange)="prefs.alternar('paneles', p.id)" [ariaLabel]="'Mostrar ' + p.nombre" />
                    </div>
                }
            </div>

            <ng-template #footer>
                <p-button label="Restablecer" icon="pi pi-undo" [text]="true" severity="secondary" [disabled]="!prefs.personalizado()" (onClick)="prefs.restablecer()" />
                <p-button label="Hecho" (onClick)="visible.set(false)" />
            </ng-template>
        </p-dialog>
    `
})
export class PersonalizarDashboardComponent {
    readonly prefs = inject(DashboardPreferenciasService);
    readonly visible = model(false);

    readonly kpis = computed(() => this.prefs.kpis().map((p) => ({ ...KPIS.find((k) => k.id === p.id)!, visible: p.visible })));
    readonly paneles = computed(() => this.prefs.paneles().map((p) => ({ ...PANELES.find((k) => k.id === p.id)!, visible: p.visible })));

    soltar(tipo: 'kpis' | 'paneles', evento: CdkDragDrop<unknown>): void {
        this.prefs.mover(tipo, evento.previousIndex, evento.currentIndex);
    }
}
