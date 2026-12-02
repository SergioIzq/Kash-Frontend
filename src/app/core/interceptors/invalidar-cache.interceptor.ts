import { HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { tap } from 'rxjs';
import { PlanificacionService } from '../services/planificacion.service';

/** Escrituras que no cambian gastos, programados, cuentas ni presupuestos (y se hacen al cargar pantallas). */
const SIN_EFECTO_EN_PLANIFICACION = [/\/auth\//, /\/banca\/pendientes\/emparejar$/];

/**
 * PlanificacionService comparte un minuto los datos que piden dashboard y notificaciones. Cualquier
 * escritura que salga bien en la API (crear un programado, editar una cuenta, confirmar movimientos…)
 * los descarta, para que la siguiente pantalla no enseñe datos de antes del cambio.
 */
export const invalidarCacheInterceptor: HttpInterceptorFn = (req, next) => {
    if (req.method === 'GET' || SIN_EFECTO_EN_PLANIFICACION.some((r) => r.test(req.url.split('?')[0]))) return next(req);
    const planificacion = inject(PlanificacionService);
    return next(req).pipe(
        tap((evento) => {
            if (evento instanceof HttpResponse && evento.ok) planificacion.invalidar();
        })
    );
};
