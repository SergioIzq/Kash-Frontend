import { Component, ChangeDetectionStrategy, computed, effect, inject, input, model, output, signal } from '@angular/core';
import { PanelSkeletonComponent } from '@/shared/components/panel-skeleton.component';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { InputNumberModule } from 'primeng/inputnumber';
import { Cuenta } from '@/core/models/cuenta.model';
import { GastoService } from '@/core/services/api/gasto.service';
import { IngresoService } from '@/core/services/api/ingreso.service';
import { BancaService } from '@/core/services/api/banca.service';
import { fechaIsoLocal } from '@/shared/utils/prevision.util';

interface MovimientoCuenta {
    fecha: string;
    concepto: string;
    importe: number;
}

const GUID_VACIO = '00000000-0000-0000-0000-000000000000';
const DIAS_REVISION = 30;
const TOLERANCIA = 0.005;

/**
 * Compara el saldo de una cuenta en Kash con el que dice el banco. Si no cuadran, enseña
 * los últimos movimientos de la cuenta para localizar lo que falta y permite crear un ajuste.
 */
@Component({
    selector: 'app-conciliar-cuenta',
    standalone: true,
    imports: [PanelSkeletonComponent, CommonModule, FormsModule, DialogModule, ButtonModule, InputNumberModule],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <p-dialog [visible]="visible()" (visibleChange)="visible.set($event)" [modal]="true" [style]="{ width: '34rem', maxWidth: '95vw' }" [header]="'Conciliar ' + (cuenta()?.nombre ?? '')">
            @if (cuenta(); as c) {
                <p class="text-500 text-sm mt-0">Escribe el saldo que te muestra el banco ahora mismo para comprobar si Kash cuadra.</p>
                <div class="grid grid-cols-2 gap-3 mb-3">
                    <div>
                        <label class="text-xs text-500 block mb-1">Saldo en Kash</label>
                        <div class="text-xl font-bold">{{ c.saldo | currency: 'EUR' : 'symbol' : '1.2-2' : 'es-ES' }}</div>
                    </div>
                    <div>
                        <label class="text-xs text-500 block mb-1">Saldo en el banco</label>
                        <p-inputnumber [ngModel]="saldoBanco()" (ngModelChange)="saldoBanco.set($event)" mode="currency" currency="EUR" locale="es-ES" inputStyleClass="w-full" styleClass="w-full" placeholder="0,00 €" />
                    </div>
                </div>

                @if (saldoBanco() != null) {
                    @if (cuadra()) {
                        <div class="surface-50 border-round p-3 flex gap-2 align-items-center text-green-600 mb-3">
                            <i class="pi pi-check-circle"></i> Cuadra: Kash y el banco coinciden.
                        </div>
                    } @else {
                        <div class="border-round p-3 mb-3 border-1 border-orange-300">
                            <div class="font-semibold mb-1">
                                Diferencia de {{ diferenciaAbs() | currency: 'EUR' : 'symbol' : '1.2-2' : 'es-ES' }}
                                ({{ diferencia() > 0 ? 'el banco tiene más' : 'el banco tiene menos' }})
                            </div>
                            <div class="text-sm text-600 mb-2">
                                Probablemente falta registrar {{ diferencia() > 0 ? 'un ingreso' : 'un gasto' }}. Revisa los últimos movimientos o crea un ajuste para dejarlo cuadrado.
                            </div>
                            @if (ajusteDesdeBanco()) {
                                <div class="text-xs text-500 mb-2">Se fija el saldo de Kash en el del banco, sin crear ningún movimiento. Los movimientos pendientes del banco hasta hoy ya se darán por incluidos.</div>
                                <p-button label="Ajustar al saldo del banco" icon="pi pi-sliders-h" size="small" [outlined]="true" [loading]="ajustando()" (onClick)="crearAjuste()" />
                            } @else {
                                <p-button [label]="'Crear ajuste de ' + (diferenciaAbs() | currency: 'EUR' : 'symbol' : '1.2-2' : 'es-ES')" icon="pi pi-sliders-h" size="small" [outlined]="true" [loading]="ajustando()" (onClick)="crearAjuste()" />
                            }
                        </div>
                    }
                }

                <div class="text-xs font-bold uppercase text-500 mb-2">Movimientos de los últimos {{ diasRevision }} días</div>
                @if (cargando()) {
                    <app-panel-skeleton tipo="filas" [filas]="4" etiqueta="Cargando movimientos" />
                } @else if (movimientos().length === 0) {
                    <div class="text-sm text-500">No hay movimientos recientes en esta cuenta.</div>
                } @else {
                    <div class="flex flex-col gap-1" style="max-height: 14rem; overflow-y: auto">
                        @for (m of movimientos(); track $index) {
                            <div class="flex justify-between text-sm py-1 border-bottom-1 surface-border">
                                <span><span class="text-500 mr-2">{{ m.fecha | date: 'dd/MM' }}</span>{{ m.concepto }}</span>
                                <span [class.text-green-600]="m.importe > 0" [class.text-red-500]="m.importe < 0">{{ m.importe | currency: 'EUR' : 'symbol' : '1.2-2' : 'es-ES' }}</span>
                            </div>
                        }
                    </div>
                }
            }
        </p-dialog>
    `
})
export class ConciliarCuentaComponent {
    private readonly gastoService = inject(GastoService);
    private readonly ingresoService = inject(IngresoService);
    private readonly banca = inject(BancaService);

    readonly visible = model(false);
    readonly cuenta = input<Cuenta | null>(null);
    /** Saldo real del banco si llega por la conexión bancaria; si no, el usuario lo escribe. */
    readonly saldoBancoInicial = input<number | null>(null);
    /** Cuenta del banco vinculada: si llega y el saldo no se ha tocado, el ajuste lo hace el backend con el saldo real. */
    readonly cuentaBancoId = input<string | null>(null);
    /** Se emite tras crear un ajuste, para que la página recargue los saldos. */
    readonly ajustada = output<void>();

    readonly diasRevision = DIAS_REVISION;
    saldoBanco = signal<number | null>(null);
    movimientos = signal<MovimientoCuenta[]>([]);
    cargando = signal(false);
    ajustando = signal(false);

    diferencia = computed(() => (this.saldoBanco() ?? 0) - (this.cuenta()?.saldo ?? 0));
    diferenciaAbs = computed(() => Math.abs(this.diferencia()));
    cuadra = computed(() => this.diferenciaAbs() < TOLERANCIA);
    ajusteDesdeBanco = computed(() => !!this.cuentaBancoId() && this.saldoBanco() === this.saldoBancoInicial());

    constructor() {
        effect(() => {
            const c = this.cuenta();
            if (this.visible() && c) {
                this.saldoBanco.set(this.saldoBancoInicial());
                this.cargarMovimientos(c.id);
            }
        });
    }

    async crearAjuste(): Promise<void> {
        const c = this.cuenta();
        if (!c || this.cuadra()) return;
        const comun = {
            importe: Math.round(this.diferenciaAbs() * 100) / 100,
            fecha: fechaIsoLocal(new Date()),
            descripcion: 'Ajuste de conciliación con el saldo del banco',
            conceptoId: GUID_VACIO,
            conceptoNombre: 'Ajuste de saldo',
            categoriaId: GUID_VACIO,
            categoriaNombre: 'Ajustes',
            cuentaId: c.id,
            cuentaNombre: c.nombre,
            formaPagoId: GUID_VACIO,
            formaPagoNombre: 'Ajuste'
        };
        this.ajustando.set(true);
        try {
            if (this.ajusteDesdeBanco()) {
                await this.banca.ajustarSaldo(this.cuentaBancoId()!);
            } else if (this.diferencia() > 0) {
                await firstValueFrom(this.ingresoService.create({ ...comun, clienteId: null, personaId: null }));
            } else {
                await firstValueFrom(this.gastoService.create({ ...comun, proveedorId: null, personaId: null }));
            }
            this.ajustada.emit();
            this.visible.set(false);
        } catch {
            // El interceptor HTTP ya muestra el error.
        } finally {
            this.ajustando.set(false);
        }
    }

    private async cargarMovimientos(cuentaId: string): Promise<void> {
        const hasta = new Date();
        const desde = new Date(hasta.getFullYear(), hasta.getMonth(), hasta.getDate() - DIAS_REVISION);
        this.cargando.set(true);
        try {
            const [gastos, ingresos] = await Promise.all([
                firstValueFrom(this.gastoService.getGastosPorPeriodo(fechaIsoLocal(desde), fechaIsoLocal(hasta))).then((r) => r.pagina?.items ?? []),
                firstValueFrom(this.ingresoService.getIngresosPorPeriodo(fechaIsoLocal(desde), fechaIsoLocal(hasta))).then((r) => r.pagina?.items ?? [])
            ]);
            this.movimientos.set(
                [
                    ...gastos.filter((g) => g.cuentaId === cuentaId).map((g) => ({ fecha: g.fecha, concepto: g.conceptoNombre, importe: -g.importe })),
                    ...ingresos.filter((i) => i.cuentaId === cuentaId).map((i) => ({ fecha: i.fecha, concepto: i.conceptoNombre, importe: i.importe }))
                ].sort((a, b) => b.fecha.localeCompare(a.fecha))
            );
        } catch {
            this.movimientos.set([]);
        } finally {
            this.cargando.set(false);
        }
    }
}
