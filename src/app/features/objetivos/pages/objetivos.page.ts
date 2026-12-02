import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { EmptyStateComponent } from '@/shared/components/empty-state.component';
import { DialogModule } from 'primeng/dialog';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { DatePickerModule } from 'primeng/datepicker';
import { ProgressBarModule } from 'primeng/progressbar';
import { TooltipModule } from 'primeng/tooltip';
import { SelectModule } from 'primeng/select';
import { CuentaService } from '@/core/services/api/cuenta.service';
import { MessageService } from 'primeng/api';
import { BasePageTemplateComponent } from '@sergioizq/ngx-crud-ui';
import { ObjetivoAhorro, ObjetivoService } from '@/core/services/api/objetivo.service';
import { HideAmountPipe } from '@/shared/pipes/hide-amount.pipe';
import { fechaIsoLocal } from '@/shared/utils/prevision.util';
import { AvisoService } from '@/core/services/aviso.service';

interface Formulario {
    id: string | null;
    nombre: string;
    importeObjetivo: number | null;
    importeAhorrado: number | null;
    fechaLimite: Date | null;
    cuentaId: string | null;
}

@Component({
    selector: 'app-objetivos-page',
    standalone: true,
    imports: [CommonModule, FormsModule, ButtonModule, EmptyStateComponent, DialogModule, InputNumberModule, InputTextModule, DatePickerModule, ProgressBarModule, TooltipModule, SelectModule, BasePageTemplateComponent, HideAmountPipe],
    changeDetection: ChangeDetectionStrategy.OnPush,
    styles: [
        `
            :host ::ng-deep .p-progressbar { height: 0.7rem; }
            :host ::ng-deep .completado .p-progressbar-value { background: #22c55e; }
        `
    ],
    template: `
        <ngxc-base-page-template [loading]="cargando() && objetivos().length === 0" [skeletonType]="'card'">
            <div class="card">
                <div class="flex flex-wrap items-center justify-between gap-3 mb-2">
                    <div class="flex items-center gap-3">
                        <i class="pi pi-flag text-primary text-2xl"></i>
                        <span class="font-bold text-2xl">Objetivos de ahorro</span>
                    </div>
                    <p-button label="Nuevo objetivo" icon="pi pi-plus" (onClick)="nuevo()" />
                </div>
                <p class="text-500 mt-0 mb-4">Ponte metas y ve apartando dinero para ellas. Te decimos cuánto tendrías que ahorrar al mes para llegar a tiempo. Si ligas una meta a una cuenta de ahorro, su progreso es el saldo de esa cuenta y se actualiza solo.</p>

                @if (errorCarga()) {
                    <div class="surface-50 border-round p-3 mb-4 text-sm"><i class="pi pi-exclamation-triangle text-orange-500 mr-2"></i>{{ errorCarga() }}</div>
                }

                <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                    @for (o of objetivos(); track o.id) {
                        <div class="border-1 surface-border border-round-lg p-4">
                            <div class="flex justify-between items-start gap-2 mb-2">
                                <div>
                                    <div class="font-semibold text-lg">{{ o.nombre }}</div>
                                    @if (o.fechaLimite) {
                                        <div class="text-xs text-500">Para el {{ o.fechaLimite | date: 'dd/MM/yyyy' }}</div>
                                    }
                                    @if (o.cuentaNombre) {
                                        <div class="text-xs text-500"><i class="pi pi-wallet"></i> Saldo de {{ o.cuentaNombre }}</div>
                                    }
                                </div>
                                <div class="flex gap-1">
                                    <p-button ariaLabel="Editar" icon="pi pi-pencil" [text]="true" [rounded]="true" pTooltip="Editar" (onClick)="editar(o)" />
                                    <p-button ariaLabel="Eliminar" icon="pi pi-trash" [text]="true" [rounded]="true" severity="danger" pTooltip="Eliminar" (onClick)="eliminar(o)" />
                                </div>
                            </div>
                            <p-progressbar [value]="progreso(o)" [showValue]="false" [styleClass]="progreso(o) >= 100 ? 'completado' : ''" />
                            <div class="flex justify-between text-sm mt-2">
                                <span>{{ o.importeAhorrado | hideAmount:'currency' }} de {{ o.importeObjetivo | hideAmount:'currency' }}</span>
                                <span class="text-500">{{ progreso(o) }} %</span>
                            </div>
                            @if (progreso(o) >= 100) {
                                <div class="text-sm text-green-600 mt-2"><i class="pi pi-check-circle"></i> ¡Objetivo conseguido!</div>
                            } @else if (aportacionMensual(o); as mensual) {
                                <div class="text-sm text-600 mt-2">Para llegar a tiempo: {{ mensual | hideAmount:'currency' }} al mes.</div>
                            }
                            @if (!o.cuentaId) {
                            <div class="flex gap-2 mt-3 items-center">
                                <p-inputnumber [ngModel]="aportaciones()[o.id] ?? null" (ngModelChange)="setAportacion(o.id, $event)" mode="currency" currency="EUR" locale="es-ES" placeholder="Importe" inputStyleClass="w-28" />
                                <p-button label="Aportar" icon="pi pi-plus" size="small" [disabled]="!aportaciones()[o.id]" [loading]="aportando() === o.id" (onClick)="aportar(o, 1)" />
                                <p-button label="Retirar" size="small" [text]="true" severity="secondary" [disabled]="!aportaciones()[o.id]" (onClick)="aportar(o, -1)" />
                            </div>
                            }
                        </div>
                    } @empty {
                        @if (!cargando()) {
                            <app-empty-state class="col-span-2" icon="pi pi-flag" titulo="Aún no tienes objetivos" descripcion="Ponte una meta (un viaje, un coche, un colchón para imprevistos…) y sigue cuánto llevas ahorrado.">
                                <p-button label="Nuevo objetivo" icon="pi pi-plus" (onClick)="nuevo()" />
                            </app-empty-state>
                        }
                    }
                </div>
            </div>

            <p-dialog [(visible)]="dialogo" [modal]="true" [header]="form().id ? 'Editar objetivo' : 'Nuevo objetivo'" [style]="{ width: '28rem', maxWidth: '95vw' }">
                <div class="flex flex-col gap-3">
                    <div>
                        <label class="text-sm font-semibold block mb-1">Nombre</label>
                        <input pInputText class="w-full" [ngModel]="form().nombre" (ngModelChange)="patch({ nombre: $event })" placeholder="Ej. Viaje a Japón" maxlength="100" />
                    </div>
                    <div>
                        <label class="text-sm font-semibold block mb-1">Cuenta de ahorro (opcional)</label>
                        <p-select [options]="cuentas()" optionLabel="nombre" optionValue="id" [ngModel]="form().cuentaId" (ngModelChange)="patch({ cuentaId: $event ?? null })" [showClear]="true" placeholder="Sin cuenta: aporto a mano" styleClass="w-full" appendTo="body" />
                        <small class="text-500">Con cuenta, lo ahorrado es su saldo y se actualiza solo (también con el banco vinculado).</small>
                    </div>
                    <div class="grid grid-cols-2 gap-3">
                        <div>
                            <label class="text-sm font-semibold block mb-1">Meta</label>
                            <p-inputnumber [ngModel]="form().importeObjetivo" (ngModelChange)="patch({ importeObjetivo: $event })" mode="currency" currency="EUR" locale="es-ES" [min]="0" styleClass="w-full" inputStyleClass="w-full" />
                        </div>
                        @if (!form().cuentaId) {
                            <div>
                                <label class="text-sm font-semibold block mb-1">Ya ahorrado</label>
                                <p-inputnumber [ngModel]="form().importeAhorrado" (ngModelChange)="patch({ importeAhorrado: $event })" mode="currency" currency="EUR" locale="es-ES" [min]="0" styleClass="w-full" inputStyleClass="w-full" />
                            </div>
                        }
                    </div>
                    <div>
                        <label class="text-sm font-semibold block mb-1">Fecha límite (opcional)</label>
                        <p-datePicker [ngModel]="form().fechaLimite" (ngModelChange)="patch({ fechaLimite: $event })" dateFormat="dd/mm/yy" [showIcon]="true" [showClear]="true" appendTo="body" styleClass="w-full" />
                    </div>
                </div>
                <ng-template #footer>
                    <p-button label="Cancelar" [text]="true" severity="secondary" (onClick)="dialogo = false" />
                    <p-button label="Guardar" icon="pi pi-check" [loading]="guardando()" [disabled]="!form().nombre.trim() || !form().importeObjetivo" (onClick)="guardar()" />
                </ng-template>
            </p-dialog>
        </ngxc-base-page-template>
    `
})
export class ObjetivosPage {
    private readonly objetivoService = inject(ObjetivoService);
    private readonly messageService = inject(MessageService);
    private readonly avisos = inject(AvisoService);
    private readonly cuentaService = inject(CuentaService);

    cuentas = signal<{ id: string; nombre: string }[]>([]);

    objetivos = signal<ObjetivoAhorro[]>([]);
    cargando = signal(true);
    errorCarga = signal<string | null>(null);
    guardando = signal(false);
    aportando = signal<string | null>(null);
    aportaciones = signal<Record<string, number | null>>({});
    dialogo = false;
    form = signal<Formulario>(this.vacio());

    constructor() {
        this.cargar();
        firstValueFrom(this.cuentaService.getCuentas(1, 1000))
            .then((p) => this.cuentas.set((p.items ?? []).map((c) => ({ id: c.id, nombre: c.nombre }))))
            .catch(() => undefined);
    }

    async cargar(): Promise<void> {
        this.cargando.set(true);
        try {
            this.objetivos.set(await firstValueFrom(this.objetivoService.getAll()));
            this.errorCarga.set(null);
        } catch {
            this.errorCarga.set('No se pudieron cargar los objetivos. Si acabas de actualizar la app, puede que el servidor aún no tenga esta función.');
        } finally {
            this.cargando.set(false);
        }
    }

    progreso(o: ObjetivoAhorro): number {
        return Math.max(0, Math.min(100, Math.round((o.importeAhorrado / o.importeObjetivo) * 100)));
    }

    /** Lo que falta repartido entre los meses que quedan hasta la fecha límite (al menos uno). */
    aportacionMensual(o: ObjetivoAhorro): number | null {
        if (!o.fechaLimite) return null;
        const hoy = new Date();
        const limite = new Date(o.fechaLimite);
        const meses = Math.max(1, (limite.getFullYear() - hoy.getFullYear()) * 12 + (limite.getMonth() - hoy.getMonth()));
        return Math.max(0, o.importeObjetivo - o.importeAhorrado) / meses;
    }

    nuevo(): void {
        this.form.set(this.vacio());
        this.dialogo = true;
    }

    editar(o: ObjetivoAhorro): void {
        this.form.set({ id: o.id, nombre: o.nombre, importeObjetivo: o.importeObjetivo, importeAhorrado: o.importeAhorrado, fechaLimite: o.fechaLimite ? new Date(o.fechaLimite) : null, cuentaId: o.cuentaId ?? null });
        this.dialogo = true;
    }

    patch(cambios: Partial<Formulario>): void {
        this.form.update((f) => ({ ...f, ...cambios }));
    }

    setAportacion(id: string, valor: number | null): void {
        this.aportaciones.update((a) => ({ ...a, [id]: valor }));
    }

    async guardar(): Promise<void> {
        const f = this.form();
        const datos = {
            nombre: f.nombre.trim(),
            importeObjetivo: f.importeObjetivo ?? 0,
            importeAhorrado: f.importeAhorrado ?? 0,
            fechaLimite: f.fechaLimite ? fechaIsoLocal(f.fechaLimite) : null,
            cuentaId: f.cuentaId
        };
        this.guardando.set(true);
        try {
            if (f.id) {
                await firstValueFrom(this.objetivoService.update(f.id, datos));
            } else {
                await firstValueFrom(this.objetivoService.create(datos));
            }
            this.dialogo = false;
            this.messageService.add({ severity: 'success', summary: 'Objetivos', detail: 'Objetivo guardado', life: 2500 });
            await this.cargar();
        } catch {
            // El interceptor HTTP ya muestra el error; el diálogo sigue abierto.
        } finally {
            this.guardando.set(false);
        }
    }

    async aportar(o: ObjetivoAhorro, signo: 1 | -1): Promise<void> {
        const importe = this.aportaciones()[o.id];
        if (!importe) return;
        this.aportando.set(o.id);
        try {
            await firstValueFrom(this.objetivoService.aportar(o.id, importe * signo));
            this.setAportacion(o.id, null);
            await this.cargar();
        } catch {
            // El interceptor HTTP ya muestra el error.
        } finally {
            this.aportando.set(null);
        }
    }

    eliminar(o: ObjetivoAhorro): void {
        this.avisos.confirmar({
            message: `¿Eliminar el objetivo «${o.nombre}»?`,
            header: 'Confirmar eliminación',
            icon: 'pi pi-exclamation-triangle',
            acceptLabel: 'Sí, eliminar',
            rejectLabel: 'Cancelar',
            acceptButtonStyleClass: 'p-button-danger',
            accept: async () => {
                try {
                    await firstValueFrom(this.objetivoService.delete(o.id));
                    await this.cargar();
                } catch {
                    // El interceptor HTTP ya muestra el error.
                }
            }
        });
    }

    private vacio(): Formulario {
        return { id: null, nombre: '', importeObjetivo: null, importeAhorrado: 0, fechaLimite: null, cuentaId: null };
    }
}
