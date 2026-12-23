import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { RadioButtonModule } from 'primeng/radiobutton';
import { ApiToken, ApiTokensService, PermisoApiToken } from '@/core/services/api/api-tokens.service';
import { AvisoService } from '@/core/services/aviso.service';
import { PanelSkeletonComponent } from '@/shared/components/panel-skeleton.component';

const PERMISOS: { valor: PermisoApiToken; nombre: string; explicacion: string }[] = [
    { valor: 'lectura', nombre: 'Solo lectura', explicacion: 'Consulta tus datos, pero no puede cambiar nada.' },
    { valor: 'gastos', nombre: 'Lectura y crear gastos', explicacion: 'Además, registra gastos con las categorías, conceptos, cuentas y formas de pago que ya tienes.' },
    { valor: 'total', nombre: 'Acceso total', explicacion: 'Puede hacer lo mismo que tú, incluido borrar datos y crear otros tokens.' }
];

/** Tokens de API personales (Mi perfil): lista, creación con permiso y revocación. Los errores los avisa el interceptor. */
@Component({
    selector: 'app-accesos-api',
    standalone: true,
    imports: [DatePipe, FormsModule, ButtonModule, DialogModule, InputTextModule, RadioButtonModule, PanelSkeletonComponent],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <div class="card surface-card shadow-2 border-round p-6 mt-2">
            <h3 class="text-900 font-semibold text-xl mb-2 mt-0">Accesos API</h3>
            <p class="text-600 mb-4">Tokens para que otras aplicaciones usen tu cuenta de Kash, como el Atajo de iPhone. Crea uno para cada integración y revócalo cuando dejes de usarla.</p>

            @if (cargando()) {
                <app-panel-skeleton tipo="filas" [filas]="2" etiqueta="Cargando tokens" />
            } @else if (errorCarga()) {
                <div class="flex flex-wrap items-center gap-3" role="alert">
                    <span class="text-600">No se pudieron cargar tus tokens.</span>
                    <p-button label="Reintentar" icon="pi pi-refresh" severity="secondary" [outlined]="true" (onClick)="cargar()" />
                </div>
            } @else {
                @if (tokens().length) {
                    <ul class="list-none p-0 m-0">
                        @for (t of tokens(); track t.id) {
                            <li class="flex items-center gap-3 py-3 border-b border-surface">
                                <div class="flex-1 min-w-0">
                                    <div class="font-medium break-words">{{ t.nombre }}</div>
                                    <div class="text-500 text-sm">{{ nombrePermiso(t.permiso) }} · Creado el {{ t.creadoEn | date: 'dd/MM/yyyy' }}</div>
                                </div>
                                <p-button label="Revocar" severity="danger" [text]="true" [ariaLabel]="'Revocar ' + t.nombre" [loading]="revocando() === t.id" (onClick)="revocar(t)" />
                            </li>
                        }
                    </ul>
                } @else {
                    <p class="text-500 m-0">Todavía no tienes ningún token.</p>
                }
                <p-button class="block mt-4" label="Crear token" icon="pi pi-key" (onClick)="abrir()" />
            }
        </div>

        <p-dialog
            [header]="valor() ? 'Token creado' : 'Nuevo token'"
            [visible]="dialogo()"
            (visibleChange)="$event ? null : cerrar()"
            [modal]="true"
            [closable]="!creando()"
            [closeOnEscape]="!creando()"
            [style]="{ width: '34rem', maxWidth: '95vw' }"
        >
            @if (valor(); as token) {
                <p class="text-600 mt-0">Copia este token ahora. <strong>No se volverá a mostrar.</strong></p>
                <div class="flex items-center gap-2">
                    <input pInputText [value]="token" readonly class="w-full flex-1" aria-label="Valor del token" />
                    <p-button ariaLabel="Copiar token" icon="pi pi-copy" [outlined]="true" (onClick)="copiar(token)" />
                </div>
            } @else {
                <form (ngSubmit)="crear()">
                    <label for="tokenNombre" class="text-sm font-semibold block mb-1">Nombre</label>
                    <input id="tokenNombre" name="nombre" pInputText class="w-full" [ngModel]="nombre()" (ngModelChange)="nombre.set($event)" placeholder="Ej. Synap" maxlength="60" autocomplete="off" />

                    <fieldset class="border-0 p-0 m-0 mt-4">
                        <legend class="text-sm font-semibold mb-2 p-0">Permiso</legend>
                        @for (p of permisos; track p.valor) {
                            <label class="flex items-start gap-3 py-2 cursor-pointer" [attr.for]="'permiso-' + p.valor">
                                <p-radiobutton name="permiso" [inputId]="'permiso-' + p.valor" [value]="p.valor" [ngModel]="permiso()" (ngModelChange)="permiso.set($event)" />
                                <span>
                                    {{ p.nombre }}
                                    <span class="text-500 text-sm block">{{ p.explicacion }}</span>
                                </span>
                            </label>
                        }
                    </fieldset>
                </form>
            }

            <ng-template #footer>
                @if (valor()) {
                    <p-button label="Cerrar" icon="pi pi-check" (onClick)="cerrar()" />
                } @else {
                    <p-button label="Cancelar" severity="secondary" [text]="true" [disabled]="creando()" (onClick)="cerrar()" />
                    <p-button label="Crear token" icon="pi pi-key" [loading]="creando()" [disabled]="!nombre().trim()" (onClick)="crear()" />
                }
            </ng-template>
        </p-dialog>
    `
})
export class AccesosApiComponent {
    private readonly servicio = inject(ApiTokensService);
    private readonly avisos = inject(AvisoService);

    readonly permisos = PERMISOS;

    readonly tokens = signal<ApiToken[]>([]);
    readonly cargando = signal(true);
    readonly errorCarga = signal(false);
    readonly revocando = signal<string | null>(null);

    readonly dialogo = signal(false);
    readonly nombre = signal('');
    readonly permiso = signal<PermisoApiToken>('lectura');
    readonly creando = signal(false);
    /** Valor del token recién creado. Solo vive mientras el diálogo está abierto. */
    readonly valor = signal<string | null>(null);

    constructor() {
        void this.cargar();
    }

    async cargar(): Promise<void> {
        this.cargando.set(true);
        this.errorCarga.set(false);
        try {
            this.tokens.set(await this.servicio.listar());
        } catch {
            this.errorCarga.set(true);
        } finally {
            this.cargando.set(false);
        }
    }

    nombrePermiso(permiso: PermisoApiToken): string {
        return PERMISOS.find((p) => p.valor === permiso)?.nombre ?? permiso;
    }

    abrir(): void {
        this.nombre.set('');
        this.permiso.set('lectura');
        this.valor.set(null);
        this.dialogo.set(true);
    }

    cerrar(): void {
        this.dialogo.set(false);
        this.valor.set(null);
    }

    async crear(): Promise<void> {
        const nombre = this.nombre().trim();
        if (!nombre || this.creando()) return;

        this.creando.set(true);
        try {
            const { token, ...creado } = await this.servicio.crear(nombre, this.permiso());
            this.tokens.update((lista) => [creado, ...lista]);
            this.valor.set(token);
        } catch {
            // El formulario sigue abierto para reintentar.
        } finally {
            this.creando.set(false);
        }
    }

    revocar(token: ApiToken): void {
        this.avisos.confirmar({
            header: 'Revocar token',
            message: `La integración que use «${token.nombre}» dejará de funcionar. No se puede deshacer.`,
            icon: 'pi pi-exclamation-triangle',
            acceptLabel: 'Sí, revocar',
            rejectLabel: 'Cancelar',
            acceptButtonStyleClass: 'p-button-danger',
            accept: async () => {
                this.revocando.set(token.id);
                try {
                    await this.servicio.revocar(token.id);
                    this.tokens.update((lista) => lista.filter((t) => t.id !== token.id));
                    this.avisos.exito('Token revocado');
                } catch {
                    // Sigue en la lista.
                } finally {
                    this.revocando.set(null);
                }
            }
        });
    }

    async copiar(token: string): Promise<void> {
        try {
            await navigator.clipboard.writeText(token);
            this.avisos.exito('Token copiado');
        } catch {
            this.avisos.error('No se pudo copiar el token', 'Selecciónalo y cópialo manualmente.');
        }
    }
}
