import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { PanelSkeletonComponent } from '@/shared/components/panel-skeleton.component';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { CheckboxModule } from 'primeng/checkbox';
import { MessageService } from 'primeng/api';
import { BancaService, ConfiguracionBanca } from '@/core/services/api/banca.service';
import { AvisoService } from '@/core/services/aviso.service';

/**
 * Credenciales de la aplicación de Enable Banking de cada usuario (Mi perfil).
 * Cada persona usa su propia aplicación en modo restringido: es lo que permite el plan gratuito
 * ("uso personal de particulares", solo con sus propias cuentas).
 */
@Component({
    selector: 'app-configuracion-banca',
    standalone: true,
    imports: [PanelSkeletonComponent, FormsModule, RouterModule, ButtonModule, InputTextModule, CheckboxModule],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <div class="card surface-card shadow-2 border-round p-6 mt-2">
            <h3 class="text-900 font-semibold text-xl mb-2 mt-0 flex items-center gap-2"><i class="pi pi-building-columns text-primary"></i> Conexión con tu banco</h3>
            <p class="text-600 mb-4">
                Kash puede leer el saldo y los movimientos de tus cuentas (solo lectura) a través de <strong>Enable Banking</strong>, un proveedor autorizado de open banking.
                Kash nunca ve tu usuario ni tu contraseña del banco.
            </p>

            @if (cargando()) {
                <app-panel-skeleton tipo="filas" [filas]="2" etiqueta="Cargando configuración" />
            } @else if (config()?.configurada && !editando()) {
                <div class="flex flex-wrap items-center gap-3">
                    <span class="kash-dash-ok"><i class="pi pi-check-circle"></i> Configurada{{ config()?.nombreAplicacion ? ': ' + config()?.nombreAplicacion : '' }}</span>
                    <span class="text-500 text-sm">ID {{ config()?.applicationId }}</span>
                </div>
                <label class="flex items-start gap-2 mt-4 text-sm">
                    <p-checkbox [binary]="true" [ngModel]="config()?.autoAceptar ?? false" (ngModelChange)="cambiarAutoAceptar($event)" [disabled]="guardandoAuto()" />
                    <span>
                        Crear solos los movimientos claros
                        <span class="text-500 block text-xs">Al sincronizar, lo que encaja con una de tus reglas (y no es duplicado ni un traspaso) se crea sin pasar por la bandeja. Podrás verlo y deshacerlo desde «Nuevos del banco».</span>
                    </span>
                </label>
                <div class="flex flex-wrap gap-2 mt-4">
                    <p-button label="Conectar mis cuentas" icon="pi pi-link" routerLink="/cuentas" />
                    <p-button label="Cambiar credenciales" icon="pi pi-key" severity="secondary" [outlined]="true" (onClick)="editando.set(true)" />
                    <p-button label="Desconectar todo" icon="pi pi-trash" severity="danger" [text]="true" (onClick)="borrar()" />
                </div>
            } @else {
                <ol class="kash-pasos">
                    <li>Crea una cuenta gratuita en el <a href="https://enablebanking.com/cp/" target="_blank" rel="noopener" class="text-primary">panel de Enable Banking</a>.</li>
                    <li>
                        Registra una aplicación en entorno <strong>Production</strong> y añade esta <em>redirect URL</em>:
                        <span class="flex items-center gap-2 mt-2">
                            <code class="kash-codigo flex-1">{{ config()?.urlRetorno }}</code>
                            <p-button icon="pi pi-copy" severity="secondary" [text]="true" [rounded]="true" ariaLabel="Copiar URL" (onClick)="copiar(config()?.urlRetorno)" />
                        </span>
                    </li>
                    <li>Deja que el panel genere la clave y <strong>descarga el archivo .pem</strong> con la clave privada.</li>
                    <li>En el panel, pulsa <strong>«Activate by linking accounts»</strong> y vincula tus cuentas del banco (modo restringido, gratis para uso personal).</li>
                    <li>Pega aquí el <strong>Application ID</strong> y sube el archivo <strong>.pem</strong>.</li>
                </ol>

                <div class="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
                    <div>
                        <label for="ebAppId" class="text-sm font-medium block mb-1">Application ID</label>
                        <input id="ebAppId" pInputText class="w-full" [(ngModel)]="applicationId" placeholder="00000000-0000-0000-0000-000000000000" autocomplete="off" />
                    </div>
                    <div>
                        <label for="ebClave" class="text-sm font-medium block mb-1">Clave privada (.pem)</label>
                        <input id="ebClave" type="file" accept=".pem,application/x-pem-file,application/x-x509-ca-cert,text/plain" class="text-sm w-full" (change)="onClave($event)" (cancel)="$event.stopPropagation()" />
                        <small class="text-500">Se guarda cifrada en el servidor y no se vuelve a mostrar.</small>
                    </div>
                </div>
                <div class="flex flex-wrap gap-2 mt-4">
                    <p-button label="Guardar y comprobar" icon="pi pi-check" [loading]="guardando()" [disabled]="!applicationId.trim() || !clave" (onClick)="guardar()" />
                    @if (config()?.configurada) {
                        <p-button label="Cancelar" severity="secondary" [text]="true" (onClick)="editando.set(false)" />
                    }
                </div>
            }
        </div>
    `
})
export class ConfiguracionBancaComponent {
    private readonly banca = inject(BancaService);
    private readonly messages = inject(MessageService);
    private readonly avisos = inject(AvisoService);

    config = signal<ConfiguracionBanca | null>(null);
    cargando = signal(true);
    guardando = signal(false);
    editando = signal(false);
    applicationId = '';
    clave: File | null = null;

    constructor() {
        this.banca
            .configuracion()
            .then((c) => this.config.set(c))
            .catch(() => undefined) // backend aún sin el endpoint: el interceptor ya avisa
            .finally(() => this.cargando.set(false));
    }

    onClave(event: Event): void {
        this.clave = (event.target as HTMLInputElement).files?.[0] ?? null;
    }

    async guardar(): Promise<void> {
        if (!this.clave) return;
        this.guardando.set(true);
        try {
            this.config.set(await this.banca.guardarConfiguracion(this.applicationId, this.clave));
            this.editando.set(false);
            this.applicationId = '';
            this.clave = null;
            this.messages.add({ severity: 'success', summary: 'Conexión configurada', detail: 'Ya puedes conectar tus cuentas desde la pantalla de Cuentas.' });
        } catch {
            // 400 Banca.CredencialesNoValidas: el interceptor muestra el motivo devuelto por el backend.
        } finally {
            this.guardando.set(false);
        }
    }

    borrar(): void {
        this.avisos.confirmar({
            header: 'Desconectar todo',
            message: 'Se borrarán tus credenciales de Enable Banking, las conexiones con tus bancos y los movimientos pendientes de revisar. Los gastos e ingresos ya creados no se tocan.',
            icon: 'pi pi-exclamation-triangle',
            acceptLabel: 'Sí, desconectar',
            rejectLabel: 'Cancelar',
            acceptButtonStyleClass: 'p-button-danger',
            accept: async () => {
                await this.banca.borrarConfiguracion();
                this.config.update((c) => (c ? { ...c, configurada: false, applicationId: null, nombreAplicacion: null } : c));
                this.messages.add({ severity: 'info', summary: 'Conexión bancaria eliminada' });
            }
        });
    }

    guardandoAuto = signal(false);

    async cambiarAutoAceptar(activo: boolean): Promise<void> {
        this.guardandoAuto.set(true);
        try {
            await this.banca.setAutoAceptar(activo);
            this.config.update((c) => (c ? { ...c, autoAceptar: activo } : c));
        } catch {
            // El interceptor HTTP ya muestra el error; la casilla vuelve a su estado.
            this.config.update((c) => (c ? { ...c } : c));
        } finally {
            this.guardandoAuto.set(false);
        }
    }

    copiar(texto: string | undefined): void {
        if (!texto) return;
        navigator.clipboard?.writeText(texto).then(() => this.messages.add({ severity: 'success', summary: 'Copiado', life: 1500 }));
    }
}
