import { Component, ChangeDetectionStrategy, effect, inject, input, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ButtonModule } from 'primeng/button';
import { TooltipModule } from 'primeng/tooltip';
import { GastoProgramado } from '@/core/models/gasto-programado.model';
import { PlanificacionService } from '@/core/services/planificacion.service';
import { SubidaPrecio, SugerenciaRecurrente } from '@/shared/utils/recurrentes.util';
import { fechaIsoLocal } from '@/shared/utils/prevision.util';
import { HideAmountPipe } from '@/shared/pipes/hide-amount.pipe';

// Solo en este navegador: descartar una sugerencia es una preferencia de vista, no un dato.
const CLAVE_DESCARTADAS = 'kash_recurrentes_descartadas';
const CLAVE_SUBIDAS_DESCARTADAS = 'kash_subidas_descartadas';

/** Propone convertir en gasto programado los gastos que se repiten cada mes. */
@Component({
    selector: 'app-sugerencias-recurrentes',
    standalone: true,
    imports: [CommonModule, ButtonModule, TooltipModule, HideAmountPipe],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        @if (subidas().length > 0) {
            <div class="border-1 surface-border border-round-lg p-4 mb-6">
                <div class="flex items-center gap-2 mb-1">
                    <i class="pi pi-arrow-up-right text-orange-500"></i>
                    <span class="font-semibold">Han subido de precio</span>
                </div>
                <p class="text-500 text-sm mt-0 mb-3">El último cobro de estos recibos es más alto que los anteriores. Revisa si te compensa o actualiza el gasto programado.</p>
                <div class="flex flex-col gap-2">
                    @for (s of subidas(); track s.clave) {
                        <div class="flex flex-wrap items-center justify-between gap-2 p-2 border-round surface-50">
                            <div class="flex flex-col">
                                <span class="font-medium">{{ s.conceptoNombre }}@if (s.proveedorNombre) { · {{ s.proveedorNombre }} }</span>
                                <span class="text-xs text-500">
                                    {{ s.importeAnterior | hideAmount:'currency' }} → <span class="font-semibold text-orange-600">{{ s.importeNuevo | hideAmount:'currency' }}</span>
                                    (+{{ s.variacion * 100 | number:'1.0-0' }} %) · {{ s.fecha | date:'d MMM' }}
                                    @if (s.programadoImporte !== null && s.programadoImporte < s.importeNuevo) { · programado a {{ s.programadoImporte | hideAmount:'currency' }} }
                                </span>
                            </div>
                            <div class="flex gap-2">
                                @if (s.programadoId && s.programadoImporte !== null && s.programadoImporte < s.importeNuevo) {
                                    <p-button label="Actualizar importe" icon="pi pi-pencil" size="small" [outlined]="true" (onClick)="actualizar.emit({ programadoId: s.programadoId, importe: s.importeNuevo })" />
                                }
                                <p-button ariaLabel="Entendido, ocultar" icon="pi pi-check" size="small" [text]="true" severity="secondary" pTooltip="Entendido" (onClick)="descartarSubida(s)" />
                            </div>
                        </div>
                    }
                </div>
            </div>
        }
        @if (sugerencias().length > 0) {
            <div class="border-1 surface-border border-round-lg p-4 mb-6">
                <div class="flex items-center gap-2 mb-1">
                    <i class="pi pi-bolt text-primary"></i>
                    <span class="font-semibold">Gastos que se repiten cada mes</span>
                </div>
                <p class="text-500 text-sm mt-0 mb-3">Los hemos encontrado en tus últimos meses y aún no están programados. Prográmalos para que se registren solos y salgan en la previsión de saldo.</p>
                <div class="flex flex-col gap-2">
                    @for (s of sugerencias(); track s.clave) {
                        <div class="flex flex-wrap items-center justify-between gap-2 p-2 border-round surface-50">
                            <div class="flex flex-col">
                                <span class="font-medium">{{ s.conceptoNombre }} · {{ s.importe | hideAmount:'currency' }}</span>
                                <span class="text-xs text-500">Hacia el día {{ s.diaDelMes }} · visto {{ s.meses }} meses · {{ s.cuentaNombre }}</span>
                            </div>
                            <div class="flex gap-2">
                                <p-button label="Programar" icon="pi pi-calendar-plus" size="small" (onClick)="programarSugerencia(s)" />
                                <p-button ariaLabel="No sugerir más" icon="pi pi-times" size="small" [text]="true" severity="secondary" pTooltip="No sugerir más" (onClick)="descartar(s)" />
                            </div>
                        </div>
                    }
                </div>
            </div>
        }
    `
})
export class SugerenciasRecurrentesComponent {
    private readonly planificacion = inject(PlanificacionService);

    /** Al cambiar (p. ej. tras guardar un programado) se recalculan las sugerencias. */
    readonly refresco = input(0);
    readonly programar = output<Partial<GastoProgramado>>();
    /** Pide abrir el gasto programado con el nuevo importe de una subida de precio. */
    readonly actualizar = output<{ programadoId: string; importe: number }>();

    sugerencias = signal<SugerenciaRecurrente[]>([]);
    subidas = signal<SubidaPrecio[]>([]);

    constructor() {
        effect(() => {
            this.refresco();
            this.cargar();
        });
    }

    programarSugerencia(s: SugerenciaRecurrente): void {
        this.programar.emit({
            conceptoId: s.conceptoId,
            conceptoNombre: s.conceptoNombre,
            categoriaId: s.categoriaId,
            categoriaNombre: s.categoriaNombre,
            cuentaId: s.cuentaId,
            cuentaNombre: s.cuentaNombre,
            formaPagoId: s.formaPagoId,
            formaPagoNombre: s.formaPagoNombre,
            proveedorId: s.proveedorId ?? undefined,
            proveedorNombre: s.proveedorNombre ?? undefined,
            importe: s.importe,
            frecuencia: 'MENSUAL',
            // Hora local explícita: una fecha sola se interpretaría en UTC y podría cambiar de día.
            fechaEjecucion: `${fechaIsoLocal(s.proximaFecha)}T09:00:00`
        });
    }

    descartar(s: SugerenciaRecurrente): void {
        const descartadas = leerDescartadas();
        descartadas.add(s.clave);
        try {
            localStorage.setItem(CLAVE_DESCARTADAS, JSON.stringify([...descartadas]));
        } catch {
            // Sin almacenamiento: se oculta solo durante esta visita.
        }
        this.sugerencias.update((lista) => lista.filter((x) => x.clave !== s.clave));
    }

    descartarSubida(s: SubidaPrecio): void {
        const descartadas = leerDescartadas(CLAVE_SUBIDAS_DESCARTADAS);
        descartadas.add(s.clave);
        try {
            localStorage.setItem(CLAVE_SUBIDAS_DESCARTADAS, JSON.stringify([...descartadas]));
        } catch {
            // Sin almacenamiento: se oculta solo durante esta visita.
        }
        this.subidas.update((lista) => lista.filter((x) => x.clave !== s.clave));
    }

    private async cargar(): Promise<void> {
        this.planificacion
            .subidasDePrecio()
            .then((lista) => {
                const descartadas = leerDescartadas(CLAVE_SUBIDAS_DESCARTADAS);
                this.subidas.set(lista.filter((s) => !descartadas.has(s.clave)));
            })
            .catch(() => this.subidas.set([]));
        try {
            const descartadas = leerDescartadas();
            const lista = await this.planificacion.sugerenciasRecurrentes();
            this.sugerencias.set(lista.filter((s) => !descartadas.has(s.clave)));
        } catch {
            this.sugerencias.set([]);
        }
    }
}

function leerDescartadas(clave = CLAVE_DESCARTADAS): Set<string> {
    try {
        return new Set(JSON.parse(localStorage.getItem(clave) ?? '[]'));
    } catch {
        return new Set();
    }
}
