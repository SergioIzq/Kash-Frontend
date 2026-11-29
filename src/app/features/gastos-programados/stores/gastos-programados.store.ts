import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';
import { rxMethod } from '@ngrx/signals/rxjs-interop';
import { firstValueFrom, pipe, switchMap, tap } from 'rxjs';
import { tapResponse } from '@ngrx/operators';
import { GastoProgramadoService, GastoProgramadoCreate } from '@/core/services/api/gasto-programado.service';
import { GastoProgramado } from '@/core/models/gasto-programado.model';
import { HttpErrorLike } from '@/core/models/error-response.model';

interface GastosProgramadosState {
    gastosProgramados: GastoProgramado[];
    selectedGasto: GastoProgramado | null;
    loading: boolean;
    error: string | null;
    totalRecords: number;
}

const initialState: GastosProgramadosState = {
    gastosProgramados: [],
    selectedGasto: null,
    loading: false,
    error: null,
    totalRecords: 0
};

export const GastosProgramadosStore = signalStore(
    { providedIn: 'root' },
    withState(initialState),

    withComputed((store) => ({
        count: computed(() => store.gastosProgramados().length),
        activos: computed(() => store.gastosProgramados().filter((g) => g.activo)),
        inactivos: computed(() => store.gastosProgramados().filter((g) => !g.activo))
    })),

    withMethods((store, service = inject(GastoProgramadoService)) => ({
        loadGastosProgramadosPaginated: rxMethod<{
            page: number;
            pageSize: number;
            searchTerm?: string;
            sortColumn?: string;
            sortOrder?: string;
        }>(
            pipe(
                tap(() => patchState(store, { loading: true })),
                switchMap(({ page, pageSize, searchTerm, sortColumn, sortOrder }) =>
                    service.getGastosProgramados(page, pageSize, searchTerm, sortColumn, sortOrder).pipe(
                        tapResponse({
                            next: (response) => {
                                patchState(store, {
                                    gastosProgramados: response.items,
                                    totalRecords: response.totalCount,
                                    loading: false,
                                    error: null
                                });
                            },
                            error: (error: HttpErrorLike) => {
                                patchState(store, {
                                    loading: false,
                                    error: error.message || 'Error al cargar gastos programados'
                                });
                            }
                        })
                    )
                )
            )
        ),

        // Promise (no rxMethod) para que la página cierre el formulario solo cuando el servidor confirma.
        async createGasto(gasto: Partial<GastoProgramado>): Promise<string> {
            const tempId = `temp_${Date.now()}`;
            // Fila provisional hasta que el servidor devuelva el id real.
            const tempGasto = {
                id: tempId,
                conceptoId: gasto.conceptoId,
                conceptoNombre: gasto.conceptoNombre ?? '',
                categoriaId: gasto.categoriaId,
                categoriaNombre: gasto.categoriaNombre ?? '',
                proveedorId: gasto.proveedorId,
                proveedorNombre: gasto.proveedorNombre ?? '',
                personaId: gasto.personaId,
                personaNombre: gasto.personaNombre ?? '',
                cuentaId: gasto.cuentaId,
                cuentaNombre: gasto.cuentaNombre ?? '',
                formaPagoId: gasto.formaPagoId,
                formaPagoNombre: gasto.formaPagoNombre ?? '',
                importe: gasto.importe,
                descripcion: gasto.descripcion,
                fechaEjecucion: gasto.fechaEjecucion,
                frecuencia: gasto.frecuencia,
                activo: gasto.activo ?? true,
                usuarioId: ''
            } as GastoProgramado;

            patchState(store, (state) => ({
                gastosProgramados: [tempGasto, ...state.gastosProgramados],
                totalRecords: state.totalRecords + 1,
                loading: true
            }));

            try {
                // fechaEjecucion llega como texto local (YYYY-MM-DDTHH:mm:ss), no como Date: es lo que espera el backend.
                const id = await firstValueFrom(service.create(gasto as unknown as GastoProgramadoCreate));
                patchState(store, (state) => ({
                    gastosProgramados: state.gastosProgramados.map((x) => (x.id === tempId ? { ...tempGasto, id } : x)),
                    loading: false,
                    error: null
                }));
                return id;
            } catch (error) {
                patchState(store, (state) => ({
                    gastosProgramados: state.gastosProgramados.filter((x) => x.id !== tempId),
                    totalRecords: state.totalRecords - 1,
                    loading: false,
                    error: (error as HttpErrorLike).userMessage || 'Error al crear gasto programado'
                }));
                throw error;
            }
        },

        async update(id: string, gasto: Partial<GastoProgramado>): Promise<string> {
            const gastoAnterior = store.gastosProgramados().find(g => g.id === id);

            patchState(store, {
                gastosProgramados: store.gastosProgramados().map(g =>
                    g.id === id ? { ...g, ...gasto } : g
                ),
                loading: true
            });

            try {
                const response = await firstValueFrom(service.update(id, gasto));

                if (response.isSuccess) {
                    patchState(store, { loading: false });
                    return response.value;
                }
                throw new Error(response.error?.message || 'Error al actualizar gasto programado');
            } catch (err) {
                if (gastoAnterior) {
                    patchState(store, {
                        gastosProgramados: store.gastosProgramados().map(g =>
                            g.id === id ? gastoAnterior : g
                        )
                    });
                }
                patchState(store, { loading: false });
                throw err;
            }
        },

        async deleteGasto(id: string): Promise<void> {
            const gastoEliminado = store.gastosProgramados().find((g) => g.id === id);

            patchState(store, (state) => ({
                gastosProgramados: state.gastosProgramados.filter((g) => g.id !== id),
                totalRecords: state.totalRecords - 1
            }));

            try {
                await firstValueFrom(service.delete(id));
                patchState(store, { error: null });
            } catch (error) {
                patchState(store, (state) => ({
                    gastosProgramados: gastoEliminado ? [...state.gastosProgramados, gastoEliminado] : state.gastosProgramados,
                    totalRecords: state.totalRecords + 1,
                    error: (error as HttpErrorLike).userMessage || 'Error al eliminar gasto programado'
                }));
                throw error;
            }
        },

        selectGasto(gasto: GastoProgramado | null) {
            patchState(store, { selectedGasto: gasto });
        },

        clearError() {
            patchState(store, { error: null });
        }
    }))
);
