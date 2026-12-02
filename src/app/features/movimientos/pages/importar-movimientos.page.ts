import { Component, inject, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { InputTextModule } from 'primeng/inputtext';
import { InputNumberModule } from 'primeng/inputnumber';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { SelectButtonModule } from 'primeng/selectbutton';
import { SelectModule } from 'primeng/select';
import { AutoCompleteModule, AutoCompleteCompleteEvent } from 'primeng/autocomplete';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ImportProgressComponent } from '@/shared/components/import-progress.component';
import { TooltipModule } from 'primeng/tooltip';

import { MovimientoService } from '@/core/services/api/movimiento.service';
import { ReglaCategorizacionService } from '@/core/services/api/regla-categorizacion.service';
import { CuentaStore } from '@/features/cuentas/store/cuenta.store';
import { CategoriaStore } from '@/features/categorias/store/categoria.store';
import { ConceptoStore } from '@/features/conceptos/store/concepto.store';
import { FormaPagoStore } from '@/features/formas-pago/store/forma-pago.store';
import {
    ColumnMapping,
    ImportarMovimientosResult,
    MovimientoConfirmar,
    MovimientoImportError,
    defaultColumnMapping
} from '@/core/models/movimiento-import.model';
import { VistaPreviaCsv, adivinarColumnas, leerVistaPreviaCsv } from '../utils/vista-previa-csv.util';
import { cargarPerfil, guardarPerfil, ultimaCuentaImportada } from '../utils/perfil-importacion.util';

type Step = 'form' | 'previewing' | 'review' | 'confirming' | 'result';
type AmountMode = 'signed' | 'split';

interface ReviewRow {
    incluir: boolean;
    fecha: string;
    descripcion: string;
    importe: number;
    tipo: 'gasto' | 'ingreso';
    categoriaNombre: string;
    cuentaNombre: string;
    conceptoNombre: string;
    formaPagoNombre: string;
    proveedorNombre: string | null;
    esDuplicado: boolean;
    reglaAplicada: boolean;
    reglaPatron: string | null;
    origen: string;
}

/** Tipo de extracto según la extensión (el backend lo vuelve a comprobar por el contenido). */
function tipoArchivo(f: File): 'pdf' | 'excel' | 'csv' {
    const nombre = f.name.toLowerCase();
    return nombre.endsWith('.pdf') ? 'pdf' : /\.xlsx?$/.test(nombre) ? 'excel' : 'csv';
}

@Component({
    selector: 'app-importar-movimientos',
    standalone: true,
    imports: [
        CommonModule,
        FormsModule,
        RouterModule,
        InputTextModule,
        InputNumberModule,
        ButtonModule,
        CheckboxModule,
        SelectButtonModule,
        SelectModule,
        AutoCompleteModule,
        TableModule,
        TagModule,
        ImportProgressComponent,
        TooltipModule
    ],
    changeDetection: ChangeDetectionStrategy.OnPush,
    styles: [`
        .drop-zone {
            border: 2px dashed var(--surface-400);
            border-radius: 10px;
            padding: 2.2rem 1.5rem;
            text-align: center;
            cursor: pointer;
            transition: border-color .15s, background .15s;
        }
        .drop-zone:hover, .drop-zone.dragover {
            border-color: var(--primary-color);
            background: color-mix(in srgb, var(--primary-color) 6%, transparent);
        }
        .drop-zone.has-file {
            border-color: #22c55e;
            background: color-mix(in srgb, #22c55e 6%, transparent);
        }
        .field-label { font-size: .8rem; font-weight: 600; color: var(--text-color-secondary); margin-bottom: .35rem; display:block; }
        .file-chip {
            display:flex; align-items:center; gap:.6rem; padding:.45rem .7rem;
            border:1px solid var(--surface-200); border-radius:8px; background: var(--surface-0);
        }
        .file-chip .name { font-weight:600; font-size:.85rem; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        .tipo-pill {
            border: 1px solid transparent; border-radius: 999px; padding: .15rem .6rem;
            font-size: .72rem; font-weight: 700; cursor: pointer; white-space: nowrap;
        }
        .tipo-pill.gasto { background: color-mix(in srgb, #ef4444 12%, transparent); color: #dc2626; border-color: #fca5a5; }
        .tipo-pill.ingreso { background: color-mix(in srgb, #22c55e 14%, transparent); color: #16a34a; border-color: #86efac; }
        :host ::ng-deep tr.dup-row > td { background: color-mix(in srgb, #f59e0b 9%, transparent) !important; }
        :host ::ng-deep tr.selected-row > td { background: color-mix(in srgb, var(--primary-color) 8%, transparent) !important; }
        .chip { display:inline-flex; align-items:center; gap:.4rem; padding:.3rem .7rem; border-radius:999px;
            font-size:.78rem; font-weight:600; background: var(--surface-100); }
        .nuevo { font-size:.65rem; font-weight:700; color:#2563eb; white-space:nowrap; }
        .bulk-actions { display:flex; flex-wrap:wrap; gap:.75rem; align-items:center; justify-content:space-between; }
        .muestra-csv { overflow-x:auto; border:1px solid var(--surface-200); border-radius:8px; }
        .muestra-csv table { border-collapse:collapse; font-size:.75rem; width:100%; }
        .muestra-csv th, .muestra-csv td { padding:.3rem .5rem; border-bottom:1px solid var(--surface-200); white-space:nowrap; text-align:left; }
        .muestra-csv th { background: var(--surface-50); font-weight:700; }
        /* Controles PrimeNG a ancho completo y responsive */
        :host ::ng-deep .p-selectbutton { display:flex; flex-wrap:wrap; width:100%; }
        :host ::ng-deep .p-selectbutton .p-togglebutton { flex:1 1 auto; justify-content:center; }
        :host ::ng-deep .p-inputnumber { width:100%; }
        :host ::ng-deep .celda-ac .p-autocomplete, :host ::ng-deep .celda-ac .p-autocomplete-input { width:100%; }
    `],
    template: `
        <div class="card">
            <div class="flex items-center gap-3 mb-1">
                <i class="pi pi-upload text-primary text-2xl"></i>
                <span class="font-bold text-2xl">Importar movimientos del banco</span>
            </div>
            <p class="text-500 mt-0 mb-4">
                Sube uno o varios extractos (CSV, Excel o PDF) del mismo banco. Kash los combinará en una
                previsualización para que <strong>revises y edites</strong> antes de crear nada.
            </p>

            <!-- ── Paso 1: formulario ─────────────────────────────── -->
            @if (step() === 'form') {
                <div class="flex flex-col gap-5 w-full">

                    <!-- Cuenta destino (primero: carga la configuración guardada de ese banco) -->
                    <div>
                        <span class="field-label">1. ¿A qué cuenta pertenecen estos extractos?</span>
                        <p-autoComplete
                            [ngModel]="form().cuentaNombre"
                            (ngModelChange)="patch('cuentaNombre', $event ?? '')"
                            [suggestions]="sugerencias()"
                            (completeMethod)="filtrar($event, cuentas())"
                            (onSelect)="aplicarPerfil($event.value)"
                            (onBlur)="aplicarPerfil(form().cuentaNombre)"
                            [dropdown]="true"
                            placeholder="Ej. BBVA Nómina"
                            styleClass="w-full"
                            class="w-full"
                            appendTo="body"
                        />
                        <small class="text-500 block mt-1">
                            Se aplica a todos los archivos.
                            @if (esNuevo(form().cuentaNombre, cuentas())) {
                                <span class="nuevo">· Cuenta nueva: se creará al importar</span>
                            }
                        </small>
                        @if (avisoPerfil()) {
                            <div class="flex items-center gap-2 text-sm text-primary mt-2">
                                <i class="pi pi-bookmark-fill"></i> {{ avisoPerfil() }}
                            </div>
                        }
                    </div>

                    <!-- Drop zone (multi-archivo) -->
                    <div>
                        <span class="field-label">2. Archivos del extracto</span>
                        <div
                            class="drop-zone"
                            [class.has-file]="selectedFiles().length > 0"
                            [class.dragover]="isDragOver()"
                            (click)="fileInput.click()"
                            (dragover)="onDragOver($event)"
                            (dragleave)="isDragOver.set(false)"
                            (drop)="onDrop($event)"
                        >
                            @if (selectedFiles().length === 0) {
                                <i class="pi pi-cloud-upload text-4xl text-400 block mb-3"></i>
                                <p class="font-semibold text-900 m-0">Arrastra tus extractos aquí</p>
                                <p class="text-500 text-sm mt-1 mb-0">o haz clic para seleccionar · varios a la vez · CSV, Excel o PDF · máx. 10 MB c/u</p>
                            } @else {
                                <i class="pi pi-check-circle text-3xl text-green-500 block mb-2"></i>
                                <p class="font-semibold m-0">{{ selectedFiles().length }} archivo(s) seleccionado(s)</p>
                                <p class="text-500 text-sm m-0 mt-1">Haz clic o arrastra para añadir más</p>
                            }
                        </div>
                        <input #fileInput type="file" multiple accept=".csv,.pdf,.xls,.xlsx,text/csv,application/pdf,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" (cancel)="$event.stopPropagation()"
                            class="hidden" (change)="onFileChange($event)" />

                        @if (selectedFiles().length) {
                            <div class="flex flex-col gap-2 mt-2">
                                @for (f of selectedFiles(); track f.name + f.size) {
                                    <div class="file-chip">
                                        <i [class]="iconFor(f)" class="text-lg"></i>
                                        <span class="name flex-1">{{ f.name }}</span>
                                        <span class="text-500 text-xs">{{ sizeOf(f) }}</span>
                                        <button type="button" class="p-link text-400" (click)="removeFile(f); $event.stopPropagation()"
                                            pTooltip="Quitar"><i class="pi pi-times"></i></button>
                                    </div>
                                }
                                <div class="flex justify-end">
                                    <p-button label="Quitar todos" severity="secondary" [text]="true" size="small"
                                        icon="pi pi-trash" (onClick)="clearFiles()" />
                                </div>
                            </div>
                        }

                        @if (fileError()) {
                            <div class="flex items-center gap-2 text-red-500 text-sm mt-2">
                                <i class="pi pi-exclamation-circle"></i> {{ fileError() }}
                            </div>
                        }
                    </div>

                    <!-- Mapeo de columnas (CSV y Excel) -->
                    @if (hasCsv() || hasExcel()) {
                        <div>
                            <span class="field-label">3. ¿Qué columna es cada dato?</span>

                            @if (hasExcel()) {
                                <div class="surface-50 border-round-lg p-3 border surface-border mb-3">
                                    <p class="text-sm m-0 text-700">
                                        <i class="pi pi-file-excel text-green-500 mr-2"></i>
                                        El <strong>Excel de CaixaBank</strong> se reconoce solo: no hace falta tocar las columnas.
                                        Para el Excel de otro banco, escribe el nombre de cada columna tal como aparece en su cabecera.
                                    </p>
                                    <p class="text-xs m-0 mt-2 text-500">
                                        Si ya importaste ese mismo periodo de CaixaBank en CSV, revisa la previsualización: esos movimientos no se marcarán como duplicados.
                                    </p>
                                </div>
                            }

                            @if (vistaPrevia(); as vp) {
                                <div class="muestra-csv mb-3">
                                    <table>
                                        <thead>
                                            <tr>@for (c of vp.columnas; track $index) { <th>{{ c.etiqueta }}</th> }</tr>
                                        </thead>
                                        <tbody>
                                            @for (fila of vp.filas; track $index) {
                                                <tr>@for (celda of fila; track $index) { <td>{{ celda }}</td> }</tr>
                                            }
                                        </tbody>
                                    </table>
                                </div>
                                <small class="text-500 block mb-3">Primeras filas de {{ primerCsv()?.name }}. Hemos propuesto las columnas por su nombre; cámbialas si no encajan.</small>
                            }

                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label class="text-xs text-500">Columna de fecha</label>
                                    <p-select [options]="columnasCsv()" optionLabel="etiqueta" optionValue="valor" [editable]="true"
                                        [ngModel]="form().fechaColumn" (ngModelChange)="patch('fechaColumn', $event ?? '')"
                                        placeholder="Fecha" styleClass="w-full" appendTo="body" />
                                </div>
                                <div>
                                    <label class="text-xs text-500">Columna de concepto</label>
                                    <p-select [options]="columnasCsv()" optionLabel="etiqueta" optionValue="valor" [editable]="true"
                                        [ngModel]="conceptoBase()" (ngModelChange)="setConcepto($event ?? '', conceptoDetalle())"
                                        placeholder="Concepto" styleClass="w-full" appendTo="body" />
                                </div>
                                <div class="sm:col-start-2">
                                    <label class="text-xs text-500">Columna de detalle (opcional)</label>
                                    <p-select [options]="columnasCsv()" optionLabel="etiqueta" optionValue="valor" [editable]="true" [showClear]="true"
                                        [ngModel]="conceptoDetalle()" (ngModelChange)="setConcepto(conceptoBase(), $event ?? '')"
                                        placeholder="Más datos / Detalle" styleClass="w-full" appendTo="body" />
                                    <small class="text-500">Si el comercio viene en otra columna, se une al concepto con « · ».</small>
                                </div>
                            </div>

                            <div class="mt-3">
                                <label class="text-xs text-500 block mb-2">¿Cómo viene el importe?</label>
                                <p-selectbutton [options]="amountModes" optionLabel="label" optionValue="value"
                                    [ngModel]="amountMode()" (ngModelChange)="amountMode.set($event)" [allowEmpty]="false" />
                            </div>

                            @if (amountMode() === 'signed') {
                                <div class="mt-3 w-full sm:w-1/2">
                                    <label class="text-xs text-500">Columna de importe (negativo = gasto)</label>
                                    <p-select [options]="columnasCsv()" optionLabel="etiqueta" optionValue="valor" [editable]="true"
                                        [ngModel]="form().importeColumn" (ngModelChange)="patch('importeColumn', $event)"
                                        placeholder="Importe" styleClass="w-full" appendTo="body" />
                                </div>
                            } @else {
                                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
                                    <div>
                                        <label class="text-xs text-500">Columna de cargo (gastos)</label>
                                        <p-select [options]="columnasCsv()" optionLabel="etiqueta" optionValue="valor" [editable]="true"
                                            [ngModel]="form().cargoColumn" (ngModelChange)="patch('cargoColumn', $event)"
                                            placeholder="Débito / Cargo" styleClass="w-full" appendTo="body" />
                                    </div>
                                    <div>
                                        <label class="text-xs text-500">Columna de abono (ingresos)</label>
                                        <p-select [options]="columnasCsv()" optionLabel="etiqueta" optionValue="valor" [editable]="true"
                                            [ngModel]="form().abonoColumn" (ngModelChange)="patch('abonoColumn', $event)"
                                            placeholder="Crédito / Abono" styleClass="w-full" appendTo="body" />
                                    </div>
                                </div>
                            }
                        </div>
                    }

                    @if (hasPdf()) {
                        <div class="surface-50 border-round-lg p-3 border surface-border">
                            <p class="text-sm m-0 text-700">
                                <i class="pi pi-info-circle text-primary mr-2"></i>
                                Los PDF se procesan automáticamente (fecha al inicio de línea + importe). Si tu banco tiene un
                                formato peculiar, ajusta el <strong>regex de línea</strong> en las opciones avanzadas.
                            </p>
                        </div>
                    }

                    <!-- Opciones avanzadas -->
                    <div>
                        <p-button [text]="true" size="small" severity="secondary"
                            [icon]="showAdvanced() ? 'pi pi-chevron-down' : 'pi pi-chevron-right'"
                            label="Opciones avanzadas" (onClick)="showAdvanced.set(!showAdvanced())" />

                        @if (showAdvanced()) {
                            <div class="surface-50 border-round-lg p-3 border surface-border flex flex-col gap-3 mt-2">
                                @if (hasCsv()) {
                                    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                        <div>
                                            <label class="text-xs text-500">Separador de columnas</label>
                                            <p-selectbutton [options]="delimiters" optionLabel="label" optionValue="value"
                                                [ngModel]="form().delimiter ?? 'auto'" (ngModelChange)="patchDelimiter($event)" [allowEmpty]="false" />
                                        </div>
                                        <div>
                                            <label class="text-xs text-500">Decimales</label>
                                            <p-selectbutton [options]="decimals" optionLabel="label" optionValue="value"
                                                [ngModel]="form().decimalSeparator" (ngModelChange)="patch('decimalSeparator', $event)" [allowEmpty]="false" />
                                        </div>
                                        <div class="flex align-items-end gap-2 pb-2">
                                            <p-checkbox [binary]="true" inputId="hasHeader"
                                                [ngModel]="form().hasHeader" (ngModelChange)="patch('hasHeader', $event)" />
                                            <label for="hasHeader" class="text-sm">El fichero tiene cabecera</label>
                                        </div>
                                    </div>
                                }
                                @if (hasPdf()) {
                                    <div>
                                        <label class="text-xs text-500">Regex de línea (opcional, grupos: fecha, concepto, importe | cargo, abono)</label>
                                        <input pInputText class="w-full font-mono text-sm"
                                            placeholder="Regex con grupos con nombre (opcional)"
                                            [ngModel]="form().lineRegex" (ngModelChange)="patch('lineRegex', $event)" />
                                        <small class="text-500 font-mono">Ej: {{ regexEjemplo }}</small>
                                    </div>
                                    <div class="w-full sm:max-w-[260px]">
                                        <label class="text-xs text-500">Si hay varios importes por línea, usar</label>
                                        <p-selectbutton [options]="amountPositions" optionLabel="label" optionValue="value"
                                            [ngModel]="form().amountPosition" (ngModelChange)="patch('amountPosition', $event)" [allowEmpty]="false" />
                                    </div>
                                }
                                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div>
                                        <label class="text-xs text-500">Filas iniciales a saltar</label>
                                        <p-inputnumber [showButtons]="true" [min]="0" [max]="50" styleClass="w-full" class="w-full"
                                            [ngModel]="form().skipRows" (ngModelChange)="patch('skipRows', $event ?? 0)" />
                                    </div>
                                    <div>
                                        <label class="text-xs text-500">Formato de fecha (opcional, ej. dd/MM/yyyy)</label>
                                        <input pInputText class="w-full" placeholder="Autodetectar"
                                            [ngModel]="fechaFormato()" (ngModelChange)="setFechaFormato($event)" />
                                    </div>
                                </div>
                                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div>
                                        <label class="text-xs text-500">Categoría por defecto (gastos)</label>
                                        <input pInputText class="w-full"
                                            [ngModel]="form().categoriaGastoNombre" (ngModelChange)="patch('categoriaGastoNombre', $event)" />
                                    </div>
                                    <div>
                                        <label class="text-xs text-500">Categoría por defecto (ingresos)</label>
                                        <input pInputText class="w-full"
                                            [ngModel]="form().categoriaIngresoNombre" (ngModelChange)="patch('categoriaIngresoNombre', $event)" />
                                    </div>
                                    <div>
                                        <label class="text-xs text-500">Concepto por defecto</label>
                                        <input pInputText class="w-full"
                                            [ngModel]="form().conceptoNombre" (ngModelChange)="patch('conceptoNombre', $event)" />
                                    </div>
                                    <div>
                                        <label class="text-xs text-500">Forma de pago por defecto</label>
                                        <input pInputText class="w-full"
                                            [ngModel]="form().formaPagoNombre" (ngModelChange)="patch('formaPagoNombre', $event)" />
                                    </div>
                                </div>
                            </div>
                        }
                    </div>

                    @if (importError()) {
                        <div class="flex items-center gap-2 text-red-500 text-sm">
                            <i class="pi pi-exclamation-triangle"></i> {{ importError() }}
                        </div>
                    }

                    <div class="flex justify-end">
                        <p-button label="Previsualizar movimientos" icon="pi pi-eye"
                            [disabled]="!canImport()" (onClick)="previsualizar()" />
                    </div>
                </div>
            }

            <!-- ── Paso 2: previsualizando ────────────────────────── -->
            @if (step() === 'previewing') {
                <app-import-progress class="compact"
                    [titulo]="selectedFiles().length > 1 ? 'Analizando ' + selectedFiles().length + ' extractos' : 'Analizando tu extracto'"
                    [archivos]="nombresArchivos()"
                    [fases]="['Leyendo los movimientos', 'Aplicando tus reglas de categorías', 'Buscando posibles duplicados', 'Preparando la revisión']"
                    nota="Todavía no se crea nada: antes podrás revisarlo todo."
                />
            }

            <!-- ── Paso 3: revisión ───────────────────────────────── -->
            @if (step() === 'review') {
                <div class="flex flex-col gap-4">
                    <div>
                        <p class="font-bold text-xl m-0">Revisa antes de crear</p>
                        <p class="text-500 mt-1 mb-0 text-sm">
                            Edita lo que necesites, desmarca lo que no quieras importar y confirma. Solo se crearán las filas marcadas.
                            Los valores marcados como <span class="nuevo">NUEVO</span> no existen todavía y se crearán.
                        </p>
                    </div>

                    <!-- Resumen -->
                    <div class="flex flex-wrap gap-2">
                        <span class="chip"><i class="pi pi-check-circle text-primary"></i> {{ incluidos }} a crear</span>
                        <span class="chip"><i class="pi pi-arrow-down text-red-500"></i> {{ numGastos }} gastos</span>
                        <span class="chip"><i class="pi pi-arrow-up text-green-500"></i> {{ numIngresos }} ingresos</span>
                        @if (numDup > 0) {
                            <span class="chip"><i class="pi pi-copy text-orange-400"></i> {{ numDup }} posibles duplicados</span>
                        }
                        @if (numAutoCategorizados > 0) {
                            <span class="chip"><i class="pi pi-bolt text-primary"></i> {{ numAutoCategorizados }} auto-categorizados por regla</span>
                        }
                    </div>

                    <!-- Efecto en el saldo: sin esto, importar movimientos ya incluidos en el saldo lo descuadra -->
                    @if (resumenSaldo.length > 0) {
                        <div class="surface-50 border-round-lg p-3 border surface-border flex flex-col gap-2">
                            @for (c of resumenSaldo; track c.cuenta) {
                                <div class="text-sm">
                                    <i class="pi pi-wallet text-primary mr-2"></i>
                                    <strong>{{ c.cuenta }}</strong>:
                                    saldo actual {{ c.actual | currency:'EUR':'symbol':'1.2-2':'es-ES' }}
                                    → tras importar
                                    <strong>{{ (saldoYaIncluido() ? c.actual : c.actual + c.neto) | currency:'EUR':'symbol':'1.2-2':'es-ES' }}</strong>
                                    <span class="text-500">({{ c.neto >= 0 ? '+' : '' }}{{ c.neto | number:'1.2-2':'es-ES' }} €{{ saldoYaIncluido() ? ', no se aplica' : '' }})</span>
                                </div>
                            }
                            <div class="flex items-start gap-2">
                                <p-checkbox [binary]="true" inputId="saldoYaIncluido"
                                    [ngModel]="saldoYaIncluido()" (ngModelChange)="saldoYaIncluido.set($event)" />
                                <label for="saldoYaIncluido" class="text-sm">
                                    El saldo actual ya incluye estos movimientos
                                    <span class="text-500 block text-xs">Márcalo si diste de alta la cuenta con el saldo que tienes hoy en el banco: se registran los movimientos sin cambiar el saldo.</span>
                                </label>
                            </div>
                        </div>
                    }

                    @if (parseErrores.length > 0) {
                        <div class="surface-50 border-round p-2 text-sm text-700">
                            <div class="flex gap-2 items-center">
                                <i class="pi pi-exclamation-triangle text-orange-400"></i>
                                {{ parseErrores.length }} línea(s) de los ficheros no se pudieron leer y se han omitido.
                                <p-button [label]="verErroresLectura() ? 'Ocultar' : 'Ver cuáles'" [text]="true" size="small"
                                    (onClick)="verErroresLectura.set(!verErroresLectura())" />
                            </div>
                            @if (verErroresLectura()) {
                                <p-table [value]="parseErrores" [scrollable]="true" scrollHeight="200px" styleClass="p-datatable-sm mt-2">
                                    <ng-template #header>
                                        <tr><th style="width:5rem">Línea</th><th>Texto original</th><th style="min-width:12rem">Motivo</th></tr>
                                    </ng-template>
                                    <ng-template #body let-err>
                                        <tr>
                                            <td class="text-500">{{ err.linea || '—' }}</td>
                                            <td class="font-mono text-xs">{{ err.contenido }}</td>
                                            <td class="text-red-500">{{ err.razon }}</td>
                                        </tr>
                                    </ng-template>
                                </p-table>
                            }
                        </div>
                    }

                    <div class="bulk-actions">
                        <div class="text-sm text-700">
                            @if (selectedReviewRows.length > 0) {
                                {{ selectedReviewRows.length }} fila(s) seleccionada(s)
                            } @else {
                                Haz clic en las filas, usa Ctrl/Cmd para alternar y Shift para seleccionar rangos.
                            }
                        </div>
                        <div class="flex flex-wrap gap-2 items-center">
                            <p-button label="Incluir" icon="pi pi-check" size="small"
                                [disabled]="selectedReviewRows.length === 0" (onClick)="aplicarSeleccionadas(true)" />
                            <p-button label="Excluir" icon="pi pi-ban" severity="secondary" size="small"
                                [disabled]="selectedReviewRows.length === 0" (onClick)="aplicarSeleccionadas(false)" />
                            <p-button label="Gasto" size="small" severity="danger" [outlined]="true"
                                [disabled]="selectedReviewRows.length === 0" (onClick)="setTipoSeleccionadas('gasto')" />
                            <p-button label="Ingreso" size="small" severity="success" [outlined]="true"
                                [disabled]="selectedReviewRows.length === 0" (onClick)="setTipoSeleccionadas('ingreso')" />
                            <div class="flex gap-1 items-center celda-ac" style="min-width:14rem">
                                <p-autoComplete [(ngModel)]="categoriaLote" [suggestions]="sugerencias()"
                                    (completeMethod)="filtrar($event, categorias())" placeholder="Categoría para las seleccionadas"
                                    [disabled]="selectedReviewRows.length === 0" appendTo="body" class="flex-1" />
                                <p-button ariaLabel="Asignar categoría a las seleccionadas" icon="pi pi-tag" size="small" pTooltip="Asignar categoría a las seleccionadas"
                                    [disabled]="selectedReviewRows.length === 0 || !categoriaLote.trim()" (onClick)="asignarCategoriaSeleccionadas()" />
                            </div>
                            <p-button label="Crear regla" icon="pi pi-bolt" size="small" [outlined]="true"
                                pTooltip="Selecciona una fila: la próxima vez esa descripción se categorizará sola"
                                [disabled]="selectedReviewRows.length !== 1" (onClick)="abrirCrearRegla()" />
                        </div>
                    </div>

                    @if (patronRegla() !== null) {
                        <div class="surface-50 border-round-lg p-3 border surface-border flex flex-col gap-2">
                            <span class="text-sm font-semibold">Nueva regla de categorización</span>
                            <small class="text-500">
                                Las descripciones que contengan este texto se clasificarán como
                                <strong>{{ filaRegla()?.categoriaNombre }}</strong> / {{ filaRegla()?.conceptoNombre }}.
                                Recorta las partes que cambian cada mes (fechas, referencias).
                            </small>
                            <div class="flex gap-2 items-center">
                                <input pInputText class="flex-1" [ngModel]="patronRegla()" (ngModelChange)="patronRegla.set($event)" />
                                <p-button label="Crear" icon="pi pi-check" size="small" [loading]="creandoRegla()"
                                    [disabled]="!patronRegla()?.trim()" (onClick)="crearRegla()" />
                                <p-button label="Cancelar" size="small" [text]="true" severity="secondary" (onClick)="patronRegla.set(null)" />
                            </div>
                        </div>
                    }

                    @if (mensajeRevision()) {
                        <div class="flex items-center gap-2 text-sm text-primary">
                            <i class="pi pi-info-circle"></i> {{ mensajeRevision() }}
                        </div>
                    }

                    <!-- Tabla editable -->
                    <p-table [value]="reviewRows" [scrollable]="true" scrollHeight="460px"
                        styleClass="p-datatable-sm p-datatable-gridlines">
                        <ng-template #header>
                            <tr>
                                <th style="width:3rem" pTooltip="Incluir"></th>
                                <th style="width:7rem">Tipo</th>
                                <th style="width:6.5rem">Fecha</th>
                                <th style="min-width:13rem">Descripción</th>
                                <th style="width:9rem">Importe</th>
                                <th style="min-width:11rem">Categoría</th>
                                <th style="min-width:11rem">Concepto</th>
                                <th style="min-width:10rem">Forma de pago</th>
                                <th style="min-width:10rem">Cuenta</th>
                                @if (varios) { <th style="width:9rem">Archivo</th> }
                            </tr>
                        </ng-template>
                        <ng-template #body let-row>
                            <tr [class.dup-row]="row.esDuplicado" [class.selected-row]="isSelected(row)"
                                (click)="onRowClick(row, $event)">
                                <td>
                                    <div class="flex items-center gap-1">
                                        <p-checkbox [binary]="true"
                                            [ngModel]="row.incluir"
                                            (onChange)="setIncluir(row, $event.checked ?? false)"
                                            pTooltip="Marca si se importará esta fila" />
                                        @if (row.esDuplicado) {
                                            <i class="pi pi-copy text-orange-400 text-sm" pTooltip="Posible duplicado (ya existe o repetido)"></i>
                                        }
                                    </div>
                                </td>
                                <td>
                                    <button type="button" class="tipo-pill" [class.gasto]="row.tipo==='gasto'"
                                        [class.ingreso]="row.tipo==='ingreso'" (click)="toggleTipo(row)"
                                        pTooltip="Clic para cambiar gasto/ingreso">
                                        {{ row.tipo === 'gasto' ? 'Gasto' : 'Ingreso' }}
                                    </button>
                                </td>
                                <td class="text-sm white-space-nowrap">{{ row.fecha | date:'dd/MM/yyyy' }}</td>
                                <td><input pInputText class="w-full" [(ngModel)]="row.descripcion" /></td>
                                <td>
                                    <p-inputnumber [(ngModel)]="row.importe" mode="decimal"
                                        [minFractionDigits]="2" [maxFractionDigits]="2" suffix=" €"
                                        styleClass="w-full" inputStyleClass="w-full" />
                                </td>
                                <td class="celda-ac">
                                    <div class="flex items-center gap-1">
                                        <p-autoComplete [(ngModel)]="row.categoriaNombre" [suggestions]="sugerencias()"
                                            (completeMethod)="filtrar($event, categorias())" appendTo="body" class="flex-1" />
                                        @if (row.reglaAplicada) {
                                            <i class="pi pi-bolt text-primary text-sm" [pTooltip]="'Auto-categorizado por regla: ' + row.reglaPatron"></i>
                                        }
                                    </div>
                                    @if (esNuevo(row.categoriaNombre, categorias())) { <span class="nuevo">NUEVO</span> }
                                </td>
                                <td class="celda-ac">
                                    <p-autoComplete [(ngModel)]="row.conceptoNombre" [suggestions]="sugerencias()"
                                        (completeMethod)="filtrar($event, conceptos())" appendTo="body" />
                                    @if (esNuevo(row.conceptoNombre, conceptos())) { <span class="nuevo">NUEVO</span> }
                                </td>
                                <td class="celda-ac">
                                    <p-autoComplete [(ngModel)]="row.formaPagoNombre" [suggestions]="sugerencias()"
                                        (completeMethod)="filtrar($event, formasPago())" appendTo="body" />
                                    @if (esNuevo(row.formaPagoNombre, formasPago())) { <span class="nuevo">NUEVO</span> }
                                </td>
                                <td class="celda-ac">
                                    <p-autoComplete [(ngModel)]="row.cuentaNombre" [suggestions]="sugerencias()"
                                        (completeMethod)="filtrar($event, cuentas())" appendTo="body" />
                                    @if (esNuevo(row.cuentaNombre, cuentas())) { <span class="nuevo">NUEVO</span> }
                                </td>
                                @if (varios) {
                                    <td class="text-xs text-500 white-space-nowrap" [pTooltip]="row.origen">
                                        {{ row.origen.length > 14 ? (row.origen | slice:0:14) + '…' : row.origen }}
                                    </td>
                                }
                            </tr>
                        </ng-template>
                        <ng-template #emptymessage>
                            <tr><td [attr.colspan]="varios ? 10 : 9" class="text-center text-500 py-6">
                                No se detectó ningún movimiento en los archivos.
                            </td></tr>
                        </ng-template>
                    </p-table>

                    @if (importError()) {
                        <div class="flex items-center gap-2 text-red-500 text-sm">
                            <i class="pi pi-exclamation-triangle"></i> {{ importError() }}
                        </div>
                    }

                    <div class="flex gap-2 justify-between">
                        <p-button label="Volver" icon="pi pi-arrow-left" severity="secondary" [outlined]="true" (onClick)="volver()" />
                        <p-button [label]="'Confirmar e importar (' + incluidos + ')'" icon="pi pi-check"
                            [disabled]="incluidos === 0" (onClick)="confirmar()" />
                    </div>
                </div>
            }

            <!-- ── Paso 4: confirmando ────────────────────────────── -->
            @if (step() === 'confirming') {
                <app-import-progress class="compact"
                    [titulo]="'Creando ' + incluidos + ' movimientos'"
                    [archivos]="nombresArchivos()"
                    [fases]="['Creando categorías y conceptos nuevos', 'Registrando gastos e ingresos', 'Actualizando el saldo de las cuentas']"
                    nota="Puede tardar unos segundos. No cierres esta página."
                />
            }

            <!-- ── Paso 5: resultado ──────────────────────────────── -->
            @if (step() === 'result' && result()) {
                <div class="flex flex-col gap-5 w-full">
                    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div class="surface-card border-round-lg p-4 text-center shadow-1">
                            <i class="pi pi-arrow-down text-red-500 text-2xl mb-2 block"></i>
                            <div class="text-3xl font-bold text-red-500 mb-1">{{ result()!.gastosCreados }}</div>
                            <div class="text-500 text-sm">gastos creados</div>
                        </div>
                        <div class="surface-card border-round-lg p-4 text-center shadow-1">
                            <i class="pi pi-arrow-up text-green-500 text-2xl mb-2 block"></i>
                            <div class="text-3xl font-bold text-green-500 mb-1">{{ result()!.ingresosCreados }}</div>
                            <div class="text-500 text-sm">ingresos creados</div>
                        </div>
                        <div class="surface-card border-round-lg p-4 text-center shadow-1">
                            <i class="pi pi-times-circle text-red-400 text-2xl mb-2 block"></i>
                            <div class="text-3xl font-bold text-red-400 mb-1">{{ result()!.fallidos + result()!.errores.length }}</div>
                            <div class="text-500 text-sm">errores</div>
                        </div>
                    </div>

                    @if (deshecho()) {
                        <div class="surface-50 border-round p-3 flex gap-3 items-center">
                            <i class="pi pi-undo text-primary text-xl"></i>
                            <span class="text-700 text-sm">{{ mensajeDeshacer() }}</span>
                        </div>
                    } @else if (totalCreados() > 0) {
                        <div class="surface-50 border-round p-3 flex flex-wrap gap-3 items-center">
                            <i class="pi pi-check-circle text-green-500 text-xl"></i>
                            <span class="text-700 text-sm flex-1">Se han creado {{ totalCreados() }} movimientos correctamente.</span>
                            <p-button [label]="verImportados() ? 'Ocultar movimientos' : 'Ver movimientos importados'" icon="pi pi-list"
                                [text]="true" size="small" (onClick)="verImportados.set(!verImportados())" />
                            @if (result()!.gastosCreados > 0) {
                                <p-button label="Ir a Gastos" icon="pi pi-arrow-down" [text]="true" size="small" routerLink="/gastos" />
                            }
                            @if (result()!.ingresosCreados > 0) {
                                <p-button label="Ir a Ingresos" icon="pi pi-arrow-up" [text]="true" size="small" routerLink="/ingresos" />
                            }
                        </div>

                        @if (verImportados()) {
                            <p-table [value]="importados" [scrollable]="true" scrollHeight="300px" styleClass="p-datatable-sm p-datatable-gridlines">
                                <ng-template #header>
                                    <tr><th>Fecha</th><th>Tipo</th><th>Descripción</th><th class="text-right">Importe</th><th>Categoría</th><th>Cuenta</th></tr>
                                </ng-template>
                                <ng-template #body let-m>
                                    <tr>
                                        <td class="white-space-nowrap">{{ m.fecha | date:'dd/MM/yyyy' }}</td>
                                        <td>{{ m.tipo === 'gasto' ? 'Gasto' : 'Ingreso' }}</td>
                                        <td>{{ m.descripcion }}</td>
                                        <td class="text-right white-space-nowrap">{{ m.importe | currency:'EUR':'symbol':'1.2-2':'es-ES' }}</td>
                                        <td>{{ m.categoriaNombre }}</td>
                                        <td>{{ m.cuentaNombre }}</td>
                                    </tr>
                                </ng-template>
                            </p-table>
                        }

                        @if (puedeDeshacer()) {
                            @if (confirmandoDeshacer()) {
                                <div class="border-round p-3 border-1 border-red-300 flex flex-wrap gap-2 items-center">
                                    <i class="pi pi-exclamation-triangle text-red-500"></i>
                                    <span class="text-sm flex-1">Se borrarán los {{ totalCreados() }} movimientos que acabas de importar{{ importadoConSaldoIncluido ? ' (el saldo no cambiará)' : ' y se revertirá su efecto en el saldo' }}.</span>
                                    <p-button label="Sí, deshacer" severity="danger" size="small" [loading]="deshaciendo()" (onClick)="deshacerImportacion()" />
                                    <p-button label="No" size="small" [text]="true" severity="secondary" [disabled]="deshaciendo()" (onClick)="confirmandoDeshacer.set(false)" />
                                </div>
                            } @else {
                                <div>
                                    <p-button label="Deshacer importación" icon="pi pi-undo" severity="danger" [outlined]="true" size="small"
                                        (onClick)="confirmandoDeshacer.set(true)" />
                                </div>
                            }
                        }
                    }

                    @if (result()!.errores.length > 0) {
                        <div>
                            <p class="font-semibold mb-3 m-0">
                                <i class="pi pi-exclamation-triangle text-orange-400 mr-2"></i> Movimientos con problemas
                            </p>
                            <p-table [value]="result()!.errores" [scrollable]="true" scrollHeight="240px"
                                styleClass="p-datatable-sm p-datatable-gridlines">
                                <ng-template #header>
                                    <tr><th>Movimiento</th><th style="min-width: 14rem">Motivo</th></tr>
                                </ng-template>
                                <ng-template #body let-err>
                                    <tr>
                                        <td class="text-sm text-500">{{ err.contenido }}</td>
                                        <td class="text-red-500 text-sm">{{ err.razon }}</td>
                                    </tr>
                                </ng-template>
                            </p-table>
                        </div>
                    }

                    <div class="flex gap-2 justify-end">
                        <p-button label="Importar otros" icon="pi pi-refresh" severity="secondary" [outlined]="true" [disabled]="deshaciendo()" (onClick)="reset()" />
                    </div>
                </div>
            }
        </div>
    `
})
export class ImportarMovimientosPage {
    private readonly movimientoService = inject(MovimientoService);
    private readonly reglaService = inject(ReglaCategorizacionService);
    private readonly cuentaStore = inject(CuentaStore);
    private readonly categoriaStore = inject(CategoriaStore);
    private readonly conceptoStore = inject(ConceptoStore);
    private readonly formaPagoStore = inject(FormaPagoStore);

    // ── Estado ──────────────────────────────────────────────
    step = signal<Step>('form');
    selectedFiles = signal<File[]>([]);
    nombresArchivos = computed(() => this.selectedFiles().map((f) => f.name));
    isDragOver = signal(false);
    fileError = signal<string | null>(null);
    importError = signal<string | null>(null);
    showAdvanced = signal(false);
    amountMode = signal<AmountMode>('signed');
    fechaFormato = signal<string>('');
    form = signal<ColumnMapping>(defaultColumnMapping());
    result = signal<ImportarMovimientosResult | null>(null);

    vistaPrevia = signal<VistaPreviaCsv | null>(null);
    avisoPerfil = signal<string | null>(null);

    // Catálogos existentes: alimentan los autocompletados y la marca "NUEVO".
    cuentas = signal<string[]>([]);
    /** Saldo actual por nombre de cuenta normalizado (para el resumen de la revisión). */
    private saldos = new Map<string, number>();
    saldoYaIncluido = signal(false);
    importadoConSaldoIncluido = false;
    categorias = signal<string[]>([]);
    conceptos = signal<string[]>([]);
    formasPago = signal<string[]>([]);
    // Un único array de sugerencias basta: solo hay un desplegable abierto a la vez.
    sugerencias = signal<string[]>([]);

    verErroresLectura = signal(false);
    mensajeRevision = signal<string | null>(null);
    categoriaLote = '';
    patronRegla = signal<string | null>(null);
    filaRegla = signal<ReviewRow | null>(null);
    creandoRegla = signal(false);

    importados: MovimientoConfirmar[] = [];
    verImportados = signal(false);
    confirmandoDeshacer = signal(false);
    deshaciendo = signal(false);
    deshecho = signal(false);
    mensajeDeshacer = signal('');

    // Revisión (arrays planos, se editan en sitio)
    reviewRows: ReviewRow[] = [];
    parseErrores: MovimientoImportError[] = [];
    selectedReviewRows: ReviewRow[] = [];
    private lastSelectionIndex: number | null = null;
    private perfilAplicadoPara = '';

    // ── Opciones de selectbutton ────────────────────────────
    readonly amountModes = [
        { label: 'Importe único (con signo)', value: 'signed' },
        { label: 'Cargo / Abono separados', value: 'split' }
    ];
    readonly delimiters = [
        { label: 'Auto', value: 'auto' },
        { label: 'Coma ,', value: ',' },
        { label: 'Punto y coma ;', value: ';' },
        { label: 'Tab', value: '\t' }
    ];
    readonly decimals = [
        { label: 'Auto', value: 'auto' },
        { label: '1.234,56', value: 'coma' },
        { label: '1,234.56', value: 'punto' }
    ];
    readonly amountPositions = [
        { label: 'El primero', value: 'first' },
        { label: 'El último', value: 'last' }
    ];
    readonly regexEjemplo = '^(?<fecha>\\d{2}/\\d{2}/\\d{4})\\s+(?<concepto>.+?)\\s+(?<importe>-?[\\d.,]+)$';

    // ── Computed / getters ──────────────────────────────────
    hasPdf = computed(() => this.selectedFiles().some((f) => tipoArchivo(f) === 'pdf'));
    hasExcel = computed(() => this.selectedFiles().some((f) => tipoArchivo(f) === 'excel'));
    hasCsv = computed(() => this.selectedFiles().some((f) => tipoArchivo(f) === 'csv'));
    /** La muestra de columnas se lee en el navegador y solo entiende CSV; el Excel lo interpreta el backend. */
    primerCsv = computed(() => this.selectedFiles().find((f) => tipoArchivo(f) === 'csv') ?? null);

    /** El backend acepta "Concepto+Detalle" para unir dos columnas en la descripción. */
    conceptoBase = computed(() => (this.form().conceptoColumn ?? '').split('+')[0] ?? '');
    conceptoDetalle = computed(() => (this.form().conceptoColumn ?? '').split('+')[1] ?? '');

    setConcepto(base: string, detalle: string): void {
        this.patch('conceptoColumn', detalle?.trim() ? `${base}+${detalle}` : base);
    }
    columnasCsv = computed(() => this.vistaPrevia()?.columnas ?? []);

    totalCreados = computed(() => {
        const r = this.result();
        return r ? r.gastosCreados + r.ingresosCreados : 0;
    });

    puedeDeshacer = computed(() => {
        const r = this.result();
        return !!r && (r.gastoIds?.length ?? 0) + (r.ingresoIds?.length ?? 0) > 0;
    });

    canImport = computed(() => {
        if (this.selectedFiles().length === 0 || !this.form().cuentaNombre.trim()) return false;
        if (this.hasCsv()) {
            const f = this.form();
            if (!f.fechaColumn?.trim() || !this.conceptoBase().trim()) return false;
            const importeOk = this.amountMode() === 'signed'
                ? !!f.importeColumn?.trim()
                : !!(f.cargoColumn?.trim() || f.abonoColumn?.trim());
            if (!importeOk) return false;
        }
        return true;
    });

    get varios(): boolean { return this.selectedFiles().length > 1; }
    get incluidos(): number { return this.reviewRows.filter((r) => r.incluir).length; }
    get numGastos(): number { return this.reviewRows.filter((r) => r.incluir && r.tipo === 'gasto').length; }
    get numIngresos(): number { return this.reviewRows.filter((r) => r.incluir && r.tipo === 'ingreso').length; }
    get numDup(): number { return this.reviewRows.filter((r) => r.esDuplicado).length; }
    /** Por cuenta: saldo actual y efecto neto (ingresos − gastos) de las filas marcadas. */
    get resumenSaldo(): { cuenta: string; actual: number; neto: number }[] {
        const porCuenta = new Map<string, { cuenta: string; actual: number; neto: number }>();
        for (const r of this.reviewRows) {
            if (!r.incluir) continue;
            const clave = normalizar(r.cuentaNombre ?? '');
            const c = porCuenta.get(clave) ?? { cuenta: r.cuentaNombre, actual: this.saldos.get(clave) ?? 0, neto: 0 };
            c.neto += r.tipo === 'ingreso' ? r.importe : -r.importe;
            porCuenta.set(clave, c);
        }
        return [...porCuenta.values()];
    }
    get numAutoCategorizados(): number { return this.reviewRows.filter((r) => r.reglaAplicada).length; }

    constructor() {
        this.cargarCatalogos();
        const ultima = ultimaCuentaImportada();
        if (ultima) {
            this.patch('cuentaNombre', ultima);
            this.aplicarPerfil(ultima);
        }
    }

    // ── Helpers de formulario ───────────────────────────────
    patch<K extends keyof ColumnMapping>(key: K, value: ColumnMapping[K]): void {
        this.form.update((f) => ({ ...f, [key]: value }));
        if (key === 'skipRows' || key === 'hasHeader' || key === 'delimiter') {
            this.actualizarVistaPrevia(false);
        }
    }

    patchDelimiter(value: string): void {
        this.patch('delimiter', value === 'auto' ? null : value);
    }

    setFechaFormato(value: string): void {
        this.fechaFormato.set(value);
        const v = value.trim();
        this.patch('fechaFormatos', v ? [v] : null);
    }

    /** Si ya se importó antes para esta cuenta, recupera su configuración (columnas, separador, formatos…). */
    aplicarPerfil(cuenta: string | null | undefined): void {
        const nombre = (cuenta ?? '').trim();
        // Solo al cambiar de cuenta: reaplicarlo en cada blur pisaría lo que el usuario ajustó después.
        if (normalizar(nombre) === this.perfilAplicadoPara) return;
        this.perfilAplicadoPara = normalizar(nombre);
        const perfil = nombre ? cargarPerfil(nombre) : null;
        if (!perfil) {
            this.avisoPerfil.set(null);
            return;
        }
        this.form.set({ ...perfil.mapping, cuentaNombre: nombre });
        this.amountMode.set(perfil.amountMode);
        this.fechaFormato.set(perfil.fechaFormato);
        this.avisoPerfil.set(`Usando la configuración de tu última importación en "${nombre}".`);
        this.actualizarVistaPrevia(false);
    }

    filtrar(event: AutoCompleteCompleteEvent, lista: string[]): void {
        const q = normalizar(event.query ?? '');
        this.sugerencias.set(lista.filter((n) => normalizar(n).includes(q)).slice(0, 30));
    }

    esNuevo(valor: string | null | undefined, lista: string[]): boolean {
        const v = normalizar(valor ?? '');
        return !!v && lista.length > 0 && !lista.some((n) => normalizar(n) === v);
    }

    private async cargarCatalogos(): Promise<void> {
        const nombres = async (carga: Promise<{ nombre: string }[]>) => {
            try {
                return (await carga).map((x) => x.nombre);
            } catch {
                return [];
            }
        };
        // Límite alto a propósito: se quiere el catálogo completo, no solo los recientes.
        const cuentasCompletas = this.cuentaStore.getRecent(10000).catch(() => []);
        const [cuentas, categorias, conceptos, formasPago] = await Promise.all([
            nombres(cuentasCompletas),
            nombres(this.categoriaStore.getRecent(10000)),
            nombres(this.conceptoStore.getRecent(10000)),
            nombres(this.formaPagoStore.getRecent(10000))
        ]);
        this.saldos = new Map((await cuentasCompletas).map((c) => [normalizar(c.nombre), c.saldo]));
        this.cuentas.set(cuentas);
        this.categorias.set(categorias);
        this.conceptos.set(conceptos);
        this.formasPago.set(formasPago);
    }

    private async actualizarVistaPrevia(adivinar: boolean): Promise<void> {
        const csv = this.primerCsv();
        if (!csv) {
            this.vistaPrevia.set(null);
            return;
        }
        const f = this.form();
        try {
            const vp = await leerVistaPreviaCsv(csv, { skipRows: f.skipRows, hasHeader: f.hasHeader, delimiter: f.delimiter });
            this.vistaPrevia.set(vp);
            // Con un perfil guardado manda lo guardado; sin él, se proponen las columnas por su nombre.
            if (adivinar && !this.avisoPerfil()) {
                this.aplicarColumnasAdivinadas(vp);
            }
        } catch {
            this.vistaPrevia.set(null);
        }
    }

    private aplicarColumnasAdivinadas(vp: VistaPreviaCsv): void {
        const g = adivinarColumnas(vp.columnas);
        this.form.update((f) => ({
            ...f,
            fechaColumn: g.fecha ?? f.fechaColumn,
            conceptoColumn: g.concepto ?? f.conceptoColumn,
            importeColumn: g.importe ?? f.importeColumn,
            cargoColumn: g.cargo ?? f.cargoColumn,
            abonoColumn: g.abono ?? f.abonoColumn
        }));
        if (!g.importe && (g.cargo || g.abono)) {
            this.amountMode.set('split');
        } else if (g.importe) {
            this.amountMode.set('signed');
        }
    }

    /** Solo se envían las columnas del modo de importe elegido, para no mezclar restos del otro modo. */
    private mappingParaEnviar(): ColumnMapping {
        const f = this.form();
        return this.amountMode() === 'signed' ? { ...f, cargoColumn: null, abonoColumn: null } : { ...f, importeColumn: null };
    }

    toggleTipo(row: ReviewRow): void {
        row.tipo = row.tipo === 'gasto' ? 'ingreso' : 'gasto';
    }

    isSelected(row: ReviewRow): boolean {
        return this.selectedReviewRows.includes(row);
    }

    onRowClick(row: ReviewRow, event: MouseEvent): void {
        const target = event.target as HTMLElement | null;
        if (target?.closest('input,button,textarea,select,a,[role="button"],.p-autocomplete')) return;

        const index = this.reviewRows.indexOf(row);
        if (index < 0) return;

        const ctrl = event.ctrlKey || event.metaKey;
        const shift = event.shiftKey;

        if (shift && this.lastSelectionIndex !== null) {
            const start = Math.min(this.lastSelectionIndex, index);
            const end = Math.max(this.lastSelectionIndex, index);
            const range = this.reviewRows.slice(start, end + 1);
            const merged = ctrl ? [...this.selectedReviewRows] : [];
            for (const item of range) {
                if (!merged.includes(item)) merged.push(item);
            }
            this.selectedReviewRows = merged;
        } else if (ctrl) {
            this.selectedReviewRows = this.isSelected(row)
                ? this.selectedReviewRows.filter((item) => item !== row)
                : [...this.selectedReviewRows, row];
        } else {
            this.selectedReviewRows = [row];
        }

        this.lastSelectionIndex = index;
    }

    setIncluir(row: ReviewRow, incluir: boolean): void {
        row.incluir = incluir;
    }

    aplicarSeleccionadas(incluir: boolean): void {
        for (const row of this.selectedReviewRows) {
            row.incluir = incluir;
        }
    }

    setTipoSeleccionadas(tipo: 'gasto' | 'ingreso'): void {
        for (const row of this.selectedReviewRows) {
            row.tipo = tipo;
        }
    }

    asignarCategoriaSeleccionadas(): void {
        const categoria = this.categoriaLote.trim();
        if (!categoria) return;
        for (const row of this.selectedReviewRows) {
            row.categoriaNombre = categoria;
        }
        this.mensajeRevision.set(`Categoría "${categoria}" asignada a ${this.selectedReviewRows.length} fila(s).`);
        this.categoriaLote = '';
    }

    abrirCrearRegla(): void {
        const fila = this.selectedReviewRows[0];
        if (!fila) return;
        this.filaRegla.set(fila);
        this.patronRegla.set(fila.descripcion.trim());
    }

    /** Crea la regla en el servidor y la aplica ya a las demás filas que coinciden. */
    async crearRegla(): Promise<void> {
        const fila = this.filaRegla();
        const patron = this.patronRegla()?.trim();
        if (!fila || !patron) return;

        this.creandoRegla.set(true);
        try {
            await firstValueFrom(
                this.reglaService.create({
                    patron,
                    tipo: fila.tipo,
                    categoriaNombre: fila.categoriaNombre,
                    conceptoNombre: fila.conceptoNombre || null,
                    proveedorNombre: fila.proveedorNombre || null,
                    formaPagoNombre: fila.formaPagoNombre || null,
                    prioridad: 0,
                    activo: true
                })
            );

            // Igual que el backend: varias palabras separadas por coma, basta con que coincida una.
            const ps = patron.split(',').map((x) => normalizar(x.trim())).filter(Boolean);
            const coincidentes = this.reviewRows.filter((r) => r !== fila && r.tipo === fila.tipo && ps.some((p) => normalizar(r.descripcion).includes(p)));
            for (const r of coincidentes) {
                r.categoriaNombre = fila.categoriaNombre;
                r.conceptoNombre = fila.conceptoNombre;
                r.formaPagoNombre = fila.formaPagoNombre;
                r.proveedorNombre = fila.proveedorNombre;
                r.reglaAplicada = true;
                r.reglaPatron = patron;
            }
            fila.reglaAplicada = true;
            fila.reglaPatron = patron;
            this.mensajeRevision.set(`Regla "${patron}" creada${coincidentes.length ? ` y aplicada a ${coincidentes.length} fila(s) más` : ''}. Se usará en las próximas importaciones.`);
            this.patronRegla.set(null);
        } catch (err) {
            this.mensajeRevision.set(this.mensajeError(err, 'No se pudo crear la regla.'));
        } finally {
            this.creandoRegla.set(false);
        }
    }

    iconFor(f: File): string {
        return { pdf: 'pi pi-file-pdf text-red-500', excel: 'pi pi-file-excel text-green-600', csv: 'pi pi-file text-green-500' }[tipoArchivo(f)];
    }

    sizeOf(f: File): string {
        const kb = f.size / 1024;
        return kb < 1024 ? `${kb.toFixed(1)} KB` : `${(kb / 1024).toFixed(2)} MB`;
    }

    // ── Archivos ────────────────────────────────────────────
    onFileChange(event: Event): void {
        const input = event.target as HTMLInputElement;
        if (input.files?.length) this.addFiles(input.files);
        input.value = '';
    }

    onDragOver(event: DragEvent): void {
        event.preventDefault();
        event.stopPropagation();
        this.isDragOver.set(true);
    }

    onDrop(event: DragEvent): void {
        event.preventDefault();
        event.stopPropagation();
        this.isDragOver.set(false);
        if (event.dataTransfer?.files.length) this.addFiles(event.dataTransfer.files);
    }

    private addFiles(list: FileList): void {
        const current = this.selectedFiles();
        const toAdd: File[] = [];
        let err: string | null = null;

        for (const f of Array.from(list)) {
            if (!/\.(csv|pdf|xlsx?)$/i.test(f.name)) {
                err = 'Solo se aceptan archivos .csv, .xls, .xlsx o .pdf';
                continue;
            }
            if (f.size > 10 * 1024 * 1024) {
                err = `"${f.name}" supera los 10 MB`;
                continue;
            }
            const dup = (x: File) => x.name === f.name && x.size === f.size;
            if (current.some(dup) || toAdd.some(dup)) continue;
            toAdd.push(f);
        }

        this.fileError.set(err);
        if (toAdd.length) {
            const habiaCsv = !!this.primerCsv();
            this.selectedFiles.set([...current, ...toAdd]);
            if (!habiaCsv) this.actualizarVistaPrevia(true);
        }
    }

    removeFile(file: File): void {
        this.selectedFiles.set(this.selectedFiles().filter((f) => !(f.name === file.name && f.size === file.size)));
        this.fileError.set(null);
        this.actualizarVistaPrevia(false);
    }

    clearFiles(): void {
        this.selectedFiles.set([]);
        this.fileError.set(null);
        this.vistaPrevia.set(null);
    }

    // ── Flujo: previsualizar → revisar → confirmar ──────────
    async previsualizar(): Promise<void> {
        const files = this.selectedFiles();
        if (files.length === 0 || !this.canImport()) return;

        const mapping = this.mappingParaEnviar();
        this.importError.set(null);
        this.step.set('previewing');
        try {
            const settled = await Promise.allSettled(
                files.map((f) =>
                    firstValueFrom(this.movimientoService.previsualizar(mapping, f)).then((res) => ({ file: f, res }))
                )
            );

            const rows: ReviewRow[] = [];
            const errores: MovimientoImportError[] = [];
            const vistos = new Set<string>();
            let algunArchivoOk = false;

            for (const s of settled) {
                if (s.status === 'rejected') {
                    errores.push({ linea: 0, contenido: '(archivo)', razon: this.mensajeError(s.reason, 'No se pudo procesar un archivo.') });
                    continue;
                }
                algunArchivoOk = true;
                const { file, res } = s.value;
                (res.errores ?? []).forEach((e) =>
                    errores.push({ ...e, contenido: `[${file.name}] ${e.contenido}` })
                );
                for (const m of res.movimientos ?? []) {
                    // Duplicado entre archivos (extractos solapados), además del que ya marca el backend
                    const key = `${m.fecha}|${m.tipo}|${m.importe}|${m.descripcion}`;
                    const dupEntreArchivos = vistos.has(key);
                    vistos.add(key);
                    const esDup = m.esDuplicado || dupEntreArchivos;

                    rows.push({
                        incluir: !esDup,
                        fecha: m.fecha,
                        descripcion: m.descripcion,
                        importe: m.importe,
                        tipo: m.tipo,
                        categoriaNombre: m.categoriaNombre,
                        cuentaNombre: m.cuentaNombre,
                        conceptoNombre: m.conceptoNombre,
                        formaPagoNombre: m.formaPagoNombre,
                        proveedorNombre: m.proveedorNombre,
                        esDuplicado: esDup,
                        reglaAplicada: m.reglaAplicada,
                        reglaPatron: m.reglaPatron,
                        origen: file.name
                    });
                }
            }

            // La configuración funcionó: se recuerda para la próxima importación de esta cuenta.
            if (algunArchivoOk) {
                guardarPerfil(mapping.cuentaNombre, { mapping, amountMode: this.amountMode(), fechaFormato: this.fechaFormato() });
            }

            this.reviewRows = rows;
            this.parseErrores = errores;
            this.selectedReviewRows = [];
            this.lastSelectionIndex = null;
            this.mensajeRevision.set(null);
            this.verErroresLectura.set(false);
            this.step.set('review');
        } catch (err) {
            this.importError.set(this.mensajeError(err, 'No se pudo previsualizar el extracto.'));
            this.step.set('form');
        }
    }

    async confirmar(): Promise<void> {
        const payload: MovimientoConfirmar[] = this.reviewRows
            .filter((r) => r.incluir)
            .map((r) => ({
                fecha: r.fecha,
                descripcion: r.descripcion,
                importe: r.importe,
                tipo: r.tipo,
                cuentaNombre: r.cuentaNombre,
                categoriaNombre: r.categoriaNombre,
                conceptoNombre: r.conceptoNombre,
                formaPagoNombre: r.formaPagoNombre,
                proveedorNombre: r.proveedorNombre
            }));
        if (payload.length === 0) return;

        this.importError.set(null);
        this.step.set('confirming');
        try {
            const res = await firstValueFrom(this.movimientoService.confirmar(payload, this.saldoYaIncluido()));
            this.importados = payload;
            this.importadoConSaldoIncluido = this.saldoYaIncluido();
            this.verImportados.set(false);
            this.deshecho.set(false);
            this.confirmandoDeshacer.set(false);
            this.result.set(res);
            this.step.set('result');
        } catch (err) {
            this.importError.set(this.mensajeError(err, 'No se pudieron crear los movimientos.'));
            this.step.set('review');
        }
    }

    /** Borra lo recién importado; el backend deja el saldo como estaba antes de importar. */
    async deshacerImportacion(): Promise<void> {
        const r = this.result();
        if (!r) return;
        this.deshaciendo.set(true);
        try {
            const { borrados, fallidos } = await firstValueFrom(
                this.movimientoService.deshacerImportacion(r.gastoIds ?? [], r.ingresoIds ?? [], this.importadoConSaldoIncluido)
            );
            this.mensajeDeshacer.set(
                fallidos === 0
                    ? `Importación deshecha: se han borrado los ${borrados} movimientos.`
                    : `Se han borrado ${borrados} movimientos; ${fallidos} no se pudieron borrar y siguen en Gastos/Ingresos.`
            );
            this.deshecho.set(true);
        } catch (err) {
            this.mensajeDeshacer.set(this.mensajeError(err, 'No se pudo deshacer la importación.'));
            this.deshecho.set(true);
        } finally {
            this.confirmandoDeshacer.set(false);
            this.deshaciendo.set(false);
        }
    }

    volver(): void {
        this.importError.set(null);
        this.patronRegla.set(null);
        this.step.set('form');
    }

    reset(): void {
        this.step.set('form');
        this.selectedFiles.set([]);
        this.vistaPrevia.set(null);
        this.fileError.set(null);
        this.importError.set(null);
        this.result.set(null);
        this.reviewRows = [];
        this.parseErrores = [];
        this.selectedReviewRows = [];
        this.lastSelectionIndex = null;
        this.importados = [];
        this.saldoYaIncluido.set(false);
        this.deshecho.set(false);
        this.cargarCatalogos();
    }

    private mensajeError(err: unknown, fallback: string): string {
        const e = err as { error?: { error?: { message?: string } }; userMessage?: string };
        return e?.error?.error?.message ?? e?.userMessage ?? fallback;
    }
}

function normalizar(texto: string): string {
    return texto
        .toLowerCase()
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .trim();
}
