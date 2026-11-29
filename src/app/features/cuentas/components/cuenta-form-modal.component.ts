import { Component, inject, input, output, effect, ChangeDetectionStrategy, signal } from '@angular/core';
import { LoadingService } from '@/core/services/loading.service';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { MoneyInputComponent } from '@/shared/components';
import { MessageService } from 'primeng/api';
import { Cuenta } from '@/core/models/cuenta.model';

@Component({
    selector: 'app-cuenta-form-modal',
    standalone: true,
    imports: [
        CommonModule,
        FormsModule,
        DialogModule,
        ButtonModule,
        InputTextModule,
        MoneyInputComponent
    ],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <p-dialog 
            [(visible)]="isVisible" 
            [style]="{ width: '450px' }" 
            [header]="isEditMode() ? 'Editar Cuenta' : 'Nueva Cuenta'" 
            [modal]="true" 
            [contentStyle]="{ padding: '2rem' }" 
            (onHide)="onCancel()" 
            styleClass="p-fluid">
            <ng-template #content>
                <div class="flex flex-col gap-4">
                    <div>
                        <label for="nombre" class="block font-bold mb-3">Nombre de la Cuenta *</label>
                        <input 
                            type="text" 
                            pInputText 
                            id="nombre" 
                            [(ngModel)]="formData.nombre" 
                            required 
                            autofocus 
                            placeholder="Ej: Cuenta Corriente" 
                            fluid />
                        @if (submitted() && !formData.nombre?.trim()) {
                            <small class="text-red-500"> El nombre es requerido. </small>
                        }
                    </div>

                    @if (!isEditMode()) {
                        <div>
                            <label for="saldo" class="block font-bold mb-3">Saldo Inicial</label>
                            <app-money-input
                                inputId="saldo"
                                [(ngModel)]="formData.saldo"
                                placeholder="0,00 €" />
                        @if (submitted() && (this.formData.saldo === undefined || this.formData.saldo === null)) {
                            <small class="text-red-500">El saldo inicial de la cuenta es requerido. </small>
                        }
                        </div>
                    }
                </div>
            </ng-template>

            <ng-template #footer>
                <p-button label="Cancelar" icon="pi pi-times" text (click)="onCancel()" />
                <p-button [loading]="guardandoPeticion()" label="Guardar" icon="pi pi-check" (click)="onSave()" />
            </ng-template>
        </p-dialog>
    `
})
export class CuentaFormModalComponent {
    /** Hay peticiones HTTP en curso: deshabilita Guardar y evita envíos dobles. */
    protected readonly guardandoPeticion = inject(LoadingService).loading;

    private messageService = inject(MessageService);

    // Inputs/Outputs
    visible = input<boolean>(false);
    cuenta = input<Partial<Cuenta> | null>(null);
    visibleChange = output<boolean>();
    save = output<Partial<Cuenta>>();
    cancel = output<void>();

    // Estado del formulario
    formData: Partial<Cuenta> = {};
    submitted = signal(false);

    isVisible = false;
    isEditMode = signal(false);

    constructor() {
        // Sincronizar visible con isVisible interno
        effect(() => {
            this.isVisible = this.visible();
        });

        // Cargar datos cuando cambia la cuenta
        effect(() => {
            const cuentaData = this.cuenta();
            if (cuentaData) {
                this.loadFormData();
            }
        });
    }

    private loadFormData() {
        const cuentaData = this.cuenta();

        if (cuentaData?.id) {
            // Modo edición
            this.isEditMode.set(true);
            this.formData = { ...cuentaData };
        } else {
            // Modo creación
            this.isEditMode.set(false);
            this.formData = {
                nombre: '',
                saldo: undefined
            };
        }

        this.submitted.set(false);
    }

    onSave() {
        this.submitted.set(true);

        // Validaciones
        if (!this.formData.nombre?.trim() || this.formData.saldo === undefined || this.formData.saldo === null) {
            this.messageService.add({
                severity: 'warn',
                summary: 'Advertencia',
                detail: 'Por favor complete todos los campos requeridos'
            });
            return;
        }

        this.save.emit(this.formData);
        // Lo cierra la página cuando el servidor confirma: si falla, no se pierde lo escrito.
    }

    onCancel() {
        this.cancel.emit();
        this.closeModal();
    }

    private closeModal() {
        this.isVisible = false;
        this.visibleChange.emit(false);
        this.submitted.set(false);
    }
}
