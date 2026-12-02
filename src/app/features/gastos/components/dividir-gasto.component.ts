import { Component, ChangeDetectionStrategy, computed, effect, inject, input, model, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { Gasto } from '@/core/models';
import { GastosStore } from '../stores/gastos.store';
import { CategoriaStore } from '@/features/categorias/store/categoria.store';

interface Parte {
    categoriaId: string | null;
    concepto: string;
    importe: number | null;
}

const GUID_VACIO = '00000000-0000-0000-0000-000000000000';

/**
 * Reparte un gasto (p. ej. un ticket del súper con comida y droguería) en varias categorías.
 * El gasto original se queda con lo que no se asigna a otras partes; el resto se crean como
 * gastos nuevos con la misma fecha, cuenta, forma de pago, proveedor y persona.
 */
@Component({
    selector: 'app-dividir-gasto',
    standalone: true,
    imports: [CommonModule, FormsModule, DialogModule, ButtonModule, InputNumberModule, InputTextModule, SelectModule],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <p-dialog [visible]="visible()" (visibleChange)="visible.set($event)" [modal]="true" header="Dividir gasto" [style]="{ width: '40rem', maxWidth: '95vw' }">
            @if (gasto(); as g) {
                <p class="text-500 text-sm mt-0">
                    Total del gasto: <strong>{{ g.importe | currency: 'EUR' : 'symbol' : '1.2-2' : 'es-ES' }}</strong>.
                    Añade las partes que quieras separar; «{{ g.conceptoNombre }}» se queda con el resto.
                </p>

                <div class="flex justify-between items-center p-2 border-round surface-50 mb-3 text-sm">
                    <span><strong>{{ g.conceptoNombre }}</strong> · {{ g.categoriaNombre }}</span>
                    <span [class.text-red-500]="restante() <= 0">{{ restante() | currency: 'EUR' : 'symbol' : '1.2-2' : 'es-ES' }}</span>
                </div>

                @for (p of partes(); track $index; let i = $index) {
                    <div class="grid grid-cols-12 gap-2 mb-2 items-center">
                        <p-select class="col-span-12 sm:col-span-4" styleClass="w-full" [options]="categorias()" optionLabel="nombre" optionValue="id" [ngModel]="p.categoriaId" (ngModelChange)="actualizar(i, { categoriaId: $event })" [filter]="true" placeholder="Categoría" appendTo="body" />
                        <input pInputText class="col-span-12 sm:col-span-4 w-full" [ngModel]="p.concepto" (ngModelChange)="actualizar(i, { concepto: $event })" placeholder="Concepto (p. ej. Droguería)" />
                        <p-inputnumber class="col-span-10 sm:col-span-3" styleClass="w-full" inputStyleClass="w-full" [ngModel]="p.importe" (ngModelChange)="actualizar(i, { importe: $event })" mode="currency" currency="EUR" locale="es-ES" [min]="0" placeholder="Importe" />
                        <p-button ariaLabel="Quitar esta parte" class="col-span-2 sm:col-span-1" icon="pi pi-trash" [text]="true" severity="danger" (onClick)="quitar(i)" />
                    </div>
                }

                <p-button label="Añadir parte" icon="pi pi-plus" [text]="true" size="small" (onClick)="anadir()" />

                @if (error()) {
                    <div class="text-red-500 text-sm mt-2">{{ error() }}</div>
                }
            }
            <ng-template #footer>
                <p-button label="Cancelar" [text]="true" severity="secondary" [disabled]="guardando()" (onClick)="visible.set(false)" />
                <p-button label="Dividir" icon="pi pi-check" [loading]="guardando()" [disabled]="!valido()" (onClick)="confirmar()" />
            </ng-template>
        </p-dialog>
    `
})
export class DividirGastoComponent {
    private readonly gastosStore = inject(GastosStore);
    private readonly categoriaStore = inject(CategoriaStore);

    readonly visible = model(false);
    readonly gasto = input<Gasto | null>(null);
    readonly dividido = output<void>();

    partes = signal<Parte[]>([]);
    categorias = signal<{ id: string; nombre: string }[]>([]);
    guardando = signal(false);
    error = signal<string | null>(null);

    asignado = computed(() => this.partes().reduce((t, p) => t + (p.importe ?? 0), 0));
    restante = computed(() => Math.round(((this.gasto()?.importe ?? 0) - this.asignado()) * 100) / 100);
    valido = computed(() => {
        const partes = this.partes();
        return partes.length > 0 && this.restante() > 0 && partes.every((p) => !!p.categoriaId && !!p.concepto.trim() && (p.importe ?? 0) > 0);
    });

    constructor() {
        effect(() => {
            if (this.visible() && this.gasto()) {
                this.partes.set([{ categoriaId: null, concepto: '', importe: null }]);
                this.error.set(null);
            }
        });
        this.categoriaStore
            .getRecent(10000)
            .then((lista) => this.categorias.set(lista.map((c) => ({ id: c.id, nombre: c.nombre }))))
            .catch(() => this.categorias.set([]));
    }

    anadir(): void {
        this.partes.update((lista) => [...lista, { categoriaId: null, concepto: '', importe: null }]);
    }

    quitar(i: number): void {
        this.partes.update((lista) => lista.filter((_, j) => j !== i));
    }

    actualizar(i: number, cambios: Partial<Parte>): void {
        this.partes.update((lista) => lista.map((p, j) => (j === i ? { ...p, ...cambios } : p)));
    }

    async confirmar(): Promise<void> {
        const g = this.gasto();
        if (!g || !this.valido()) return;

        this.guardando.set(true);
        this.error.set(null);
        try {
            // Primero se reduce el original: si falla no se ha creado nada y no hay importes duplicados.
            await this.gastosStore.updateGasto({ id: g.id, gasto: { ...g, importe: this.restante() } });
            for (const p of this.partes()) {
                const categoria = this.categorias().find((c) => c.id === p.categoriaId);
                await this.gastosStore.createGasto({
                    importe: Math.round((p.importe ?? 0) * 100) / 100,
                    fecha: g.fecha.slice(0, 10),
                    descripcion: g.descripcion ? `${g.descripcion} (parte)` : `Parte de «${g.conceptoNombre}»`,
                    conceptoId: GUID_VACIO,
                    conceptoNombre: p.concepto.trim(),
                    categoriaId: p.categoriaId!,
                    categoriaNombre: categoria?.nombre ?? '',
                    proveedorId: g.proveedorId ?? null,
                    proveedorNombre: g.proveedorNombre ?? null,
                    personaId: g.personaId ?? null,
                    personaNombre: g.personaNombre ?? null,
                    cuentaId: g.cuentaId,
                    cuentaNombre: g.cuentaNombre,
                    formaPagoId: g.formaPagoId,
                    formaPagoNombre: g.formaPagoNombre
                });
            }
            this.dividido.emit();
            this.visible.set(false);
        } catch {
            this.error.set('No se pudo completar la división. Revisa los gastos: puede que alguna parte sí se haya creado.');
        } finally {
            this.guardando.set(false);
        }
    }
}
