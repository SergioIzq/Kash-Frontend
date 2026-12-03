import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AvisoService } from '@/core/services/aviso.service';
import { EstadoPresupuesto, PlanificacionService } from '@/core/services/planificacion.service';
import { LayoutService } from '@/layout/service/layout.service';

/** Lo que se espera al presupuesto antes de avisar sin él (no retrasar la confirmación del guardado). */
const ESPERA_MAX_MS = 1500;

const NIVEL: Record<EstadoPresupuesto['nivel'], string> = {
    ok: 'dentro del límite',
    aviso: 'cerca del límite',
    superado: 'límite superado',
    'sin-limite': '' // no llega aquí: sin límite se avisa sin presupuesto
};

const euros = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });

/**
 * Confirmación de un gasto guardado que dice además cómo queda su presupuesto ("Ocio: 180 € de 200 € este mes"),
 * con un botón para verlo. Así registrar un gasto y los presupuestos no son mundos aparte.
 * Sin presupuesto en la categoría (o si tarda), la confirmación de siempre.
 */
@Injectable({ providedIn: 'root' })
export class AvisoGastoService {
    private readonly avisos = inject(AvisoService);
    private readonly planificacion = inject(PlanificacionService);
    private readonly layout = inject(LayoutService);
    private readonly router = inject(Router);

    /** Llamar después de `planificacion.invalidar()`, para que el cálculo incluya el gasto recién guardado. */
    async gastoGuardado(resumen: string, categoriaId: string | null | undefined): Promise<void> {
        const estado = categoriaId ? await Promise.race([this.planificacion.estadoCategoria(categoriaId).catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), ESPERA_MAX_MS))]) : null;
        if (!estado?.limite) {
            this.avisos.exito(resumen);
            return;
        }
        const cifras = this.layout.isAmountsHidden() ? '' : `${euros.format(estado.gastado)} de ${euros.format(estado.limite)} este mes · `;
        this.avisos.mostrar(estado.nivel === 'ok' ? 'success' : 'warn', resumen, `${estado.categoriaNombre}: ${cifras}${NIVEL[estado.nivel]}`, {
            vida: 5000,
            accion: { etiqueta: 'Ver', ejecutar: () => this.router.navigateByUrl('/presupuestos') }
        });
    }
}
