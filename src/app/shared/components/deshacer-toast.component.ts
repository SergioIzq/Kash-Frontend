import { ChangeDetectionStrategy, Component, Injectable, inject, signal } from '@angular/core';
import { MessageService } from 'primeng/api';
import { ToastModule } from 'primeng/toast';
import { ButtonModule } from 'primeng/button';
import { AccionAviso, AvisoService } from '@/core/services/aviso.service';

const CLAVE = 'deshacer';
const DURACION_MS = 8000;

interface DatosDeshacer {
    restaurar: () => Promise<unknown>;
    icono: string;
}

/**
 * Borrado sin modal de confirmación: tras eliminar, se muestra un aviso con "Deshacer" durante unos segundos.
 * Uso: deshacer.ofrecer('Gasto eliminado', () => firstValueFrom(servicio.restaurar(id)).then(recargar))
 */
@Injectable({ providedIn: 'root' })
export class DeshacerService {
    private readonly messages = inject(MessageService);
    private readonly avisos = inject(AvisoService);
    readonly restaurando = signal(false);

    ofrecer(texto: string, restaurar: () => Promise<unknown>, icono = 'pi pi-trash'): void {
        // Un único aviso a la vez: el borrado anterior ya no se puede deshacer desde aquí (sigue en la papelera 30 días).
        this.messages.clear(CLAVE);
        const datos: DatosDeshacer = { restaurar, icono };
        // `accion` la usa la snackbar móvil (SnackbarComponent); en escritorio la pinta la plantilla de abajo.
        const accion: AccionAviso = { etiqueta: 'Deshacer', ejecutar: () => this.deshacer(datos), ocupado: this.restaurando };
        this.messages.add({ key: CLAVE, severity: 'secondary', summary: texto, life: DURACION_MS, data: { ...datos, accion } });
    }

    async deshacer(datos: DatosDeshacer): Promise<void> {
        if (this.restaurando()) return;
        this.restaurando.set(true);
        try {
            await datos.restaurar();
            this.messages.clear(CLAVE);
            // En móvil la fila reaparece en la lista: basta con eso.
            this.avisos.exito('Restaurado', 'Se ha recuperado el movimiento.', { soloEscritorio: true });
        } catch (err) {
            this.messages.clear(CLAVE);
            // 409: fuera de la ventana de restauración o cuenta eliminada. El resto de errores ya los avisa el interceptor HTTP.
            if ((err as { status?: number })?.status === 409) {
                this.messages.add({ severity: 'warn', summary: 'No se puede deshacer', detail: 'Este movimiento ya no se puede recuperar.', life: 5000 });
            }
        } finally {
            this.restaurando.set(false);
        }
    }
}

/** Contenedor del aviso "Deshacer"; se monta una vez en el layout. */
@Component({
    selector: 'app-deshacer-toast',
    standalone: true,
    imports: [ToastModule, ButtonModule],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <p-toast key="deshacer" position="bottom-center" styleClass="kash-undo-toast">
            <ng-template let-message #message>
                <div class="flex items-center gap-3 w-full">
                    <i [class]="message.data.icono + ' text-500'"></i>
                    <span class="flex-1 font-medium">{{ message.summary }}</span>
                    <p-button label="Deshacer" [text]="true" size="small" [loading]="deshacer.restaurando()" (onClick)="deshacer.deshacer(message.data)" />
                </div>
            </ng-template>
        </p-toast>
    `
})
export class DeshacerToastComponent {
    readonly deshacer = inject(DeshacerService);
}
