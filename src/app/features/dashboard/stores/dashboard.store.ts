import { computed, inject, effect } from '@angular/core';
import { patchState, signalStore, withComputed, withHooks, withMethods, withState } from '@ngrx/signals';
import { Subscription } from 'rxjs';
import { DashboardService } from '../../../core/services/api/dashboard.service';
import { DashboardCompleto, DashboardResumen } from '../../../core/models/dashboard.model';
import { GastosStore } from '../../gastos/stores/gastos.store';
import { IngresosStore } from '../../ingresos/stores/ingresos.store';
import { HttpErrorLike } from '../../../core/models/error-response.model';
import { fechaIsoLocal } from '@/shared/utils/prevision.util';

interface DashboardState {
    /** Respuesta de /dashboard/completo: resumen + planificación en una sola petición. */
    completo: DashboardCompleto | null;
    resumen: DashboardResumen | null;
    loading: boolean;
    error: string | null;
    lastUpdated: number | null;
    autoRefreshEnabled: boolean;
}

const initialState: DashboardState = {
    completo: null,
    resumen: null,
    loading: false,
    error: null,
    lastUpdated: null,
    autoRefreshEnabled: true
};

/**
 * Signal Store para el Dashboard: todo sale de GET /dashboard/completo (el backend agrega
 * resumen, programados, ritmo, presupuestos, objetivos y gasto por categoría).
 */
export const DashboardStore = signalStore(
    { providedIn: 'root' },
    withState(initialState),
    withComputed((store) => ({
        balanceTotal: computed(() => store.resumen()?.balanceTotal ?? 0),
        ingresosMesActual: computed(() => store.resumen()?.ingresosMesActual ?? 0),
        gastosMesActual: computed(() => store.resumen()?.gastosMesActual ?? 0),
        balanceMesActual: computed(() => store.resumen()?.balanceMesActual ?? 0),
        totalCuentas: computed(() => store.resumen()?.totalCuentas ?? 0),
        cuentas: computed(() => store.resumen()?.cuentas ?? []),
        topCategoriasGastos: computed(() => store.resumen()?.topCategoriasGastos ?? []),
        ultimosMovimientos: computed(() => store.resumen()?.ultimosMovimientos ?? []),
        comparativaMesAnterior: computed(() => store.resumen()?.comparativaMesAnterior),
        gastoPromedioDiario: computed(() => store.resumen()?.gastoPromedioDiario ?? 0),
        proyeccionGastosFinMes: computed(() => store.resumen()?.proyeccionGastosFinMes ?? 0),
        diasTranscurridosMes: computed(() => store.resumen()?.diasTranscurridosMes ?? 0),
        diasRestantesMes: computed(() => store.resumen()?.diasRestantesMes ?? 0),
        historicoUltimos6Meses: computed(() => store.resumen()?.historicoUltimos6Meses ?? []),
        alertas: computed(() => store.resumen()?.alertas ?? []),
        presupuestoAnual: computed(() => store.resumen()?.presupuestoAnual ?? []),
        hasData: computed(() => store.resumen() !== null)
    })),
    withComputed((store) => ({
        isSyncing: computed(() => store.loading() && store.hasData())
    })),
    withMethods((store, dashboardService = inject(DashboardService)) => {
        let enCurso: Subscription | null = null;
        return {
            refresh(): Subscription {
                // Solo cuenta la última petición: si llega otra, la anterior se cancela.
                enCurso?.unsubscribe();
                patchState(store, { loading: true, error: null });
                enCurso = dashboardService.getCompleto(fechaIsoLocal(new Date())).subscribe({
                    next: (completo) => patchState(store, { completo, resumen: completo.resumen, loading: false, lastUpdated: Date.now() }),
                    error: (error: HttpErrorLike) => {
                        console.error('Error al cargar el dashboard:', error);
                        patchState(store, { loading: false, error: error?.message || 'Error al cargar el resumen' });
                    }
                });
                return enCurso;
            },

            toggleAutoRefresh(enabled: boolean) {
                patchState(store, { autoRefreshEnabled: enabled });
            },

            clearError() {
                patchState(store, { error: null });
            }
        };
    }),
    withHooks({
        onInit(store) {
            store.refresh();

            // Al crear/editar gastos o ingresos se recarga (con un pequeño margen para que el backend lo procese).
            const gastosStore = inject(GastosStore);
            const ingresosStore = inject(IngresosStore);
            effect(() => {
                if (gastosStore.lastUpdated() && store.autoRefreshEnabled()) setTimeout(() => store.refresh(), 100);
            });
            effect(() => {
                if (ingresosStore.lastUpdated() && store.autoRefreshEnabled()) setTimeout(() => store.refresh(), 100);
            });
        }
    })
);
