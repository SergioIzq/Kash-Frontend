import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';
import { rxMethod } from '@ngrx/signals/rxjs-interop';
import { firstValueFrom, pipe, switchMap, tap } from 'rxjs';
import { tapResponse } from '@ngrx/operators';
import { IngresoProgramadoService, IngresoProgramadoCreate } from '@/core/services/api/ingreso-programado.service';
import { IngresoProgramado } from '@/core/models/ingreso-programado.model';
import { HttpErrorLike } from '@/core/models/error-response.model';

interface IngresosProgramadosState {
    ingresosProgramados: IngresoProgramado[];
    selectedIngreso: IngresoProgramado | null;
    loading: boolean;
    error: string | null;
    totalRecords: number;
}

const initialState: IngresosProgramadosState = {
    ingresosProgramados: [],
    selectedIngreso: null,
    loading: false,
    error: null,
    totalRecords: 0
};

export const IngresosProgramadosStore = signalStore(
    { providedIn: 'root' },
    withState(initialState),

    withComputed((store) => ({
        count: computed(() => store.ingresosProgramados().length),
        activos: computed(() => store.ingresosProgramados().filter(i => i.activo)),
        inactivos: computed(() => store.ingresosProgramados().filter(i => !i.activo))
    })),

    withMethods((store, service = inject(IngresoProgramadoService)) => ({
        loadIngresosProgramadosPaginated: rxMethod<{
            page: number;
            pageSize: number;
            searchTerm?: string;
            sortColumn?: string;
            sortOrder?: string;
        }>(
            pipe(
                tap(() => patchState(store, { loading: true })),
                switchMap(({ page, pageSize, searchTerm, sortColumn, sortOrder }) =>
                    service.getIngresosProgramados(page, pageSize, searchTerm, sortColumn, sortOrder).pipe(
                        tapResponse({
                            next: (response) => {
                                patchState(store, {
                                    ingresosProgramados: response.items,
                                    totalRecords: response.totalCount,
                                    loading: false,
                                    error: null
                                });
                            },
                            error: (error: HttpErrorLike) => {
                                patchState(store, {
                                    loading: false,
                                    error: error.message || 'Error al cargar ingresos programados'
                                });
                            }
                        })
                    )
                )
            )
        ),

        // Promise (no rxMethod) para que la página cierre el formulario solo cuando el servidor confirma.
        async createIngreso(ingreso: Partial<IngresoProgramado>): Promise<string> {
            const tempId = `temp_${Date.now()}`;
            // Fila provisional hasta que el servidor devuelva el id real.
            const tempIngreso = {
                id: tempId,
                conceptoId: ingreso.conceptoId,
                conceptoNombre: ingreso.conceptoNombre ?? '',
                categoriaId: ingreso.categoriaId,
                categoriaNombre: ingreso.categoriaNombre ?? '',
                clienteId: ingreso.clienteId,
                clienteNombre: ingreso.clienteNombre ?? '',
                personaId: ingreso.personaId,
                personaNombre: ingreso.personaNombre ?? '',
                cuentaId: ingreso.cuentaId,
                cuentaNombre: ingreso.cuentaNombre ?? '',
                formaPagoId: ingreso.formaPagoId,
                formaPagoNombre: ingreso.formaPagoNombre ?? '',
                importe: ingreso.importe,
                interesAnual: ingreso.interesAnual ?? null,
                descripcion: ingreso.descripcion,
                fechaEjecucion: ingreso.fechaEjecucion,
                frecuencia: ingreso.frecuencia,
                activo: ingreso.activo ?? true,
                usuarioId: ''
            } as IngresoProgramado;

            patchState(store, (state) => ({
                ingresosProgramados: [tempIngreso, ...state.ingresosProgramados],
                totalRecords: state.totalRecords + 1,
                loading: true
            }));

            try {
                // fechaEjecucion llega como texto local (YYYY-MM-DDTHH:mm:ss), no como Date: es lo que espera el backend.
                const id = await firstValueFrom(service.create(ingreso as unknown as IngresoProgramadoCreate));
                patchState(store, (state) => ({
                    ingresosProgramados: state.ingresosProgramados.map((x) => (x.id === tempId ? { ...tempIngreso, id } : x)),
                    loading: false,
                    error: null
                }));
                return id;
            } catch (error) {
                patchState(store, (state) => ({
                    ingresosProgramados: state.ingresosProgramados.filter((x) => x.id !== tempId),
                    totalRecords: state.totalRecords - 1,
                    loading: false,
                    error: (error as HttpErrorLike).userMessage || 'Error al crear ingreso programado'
                }));
                throw error;
            }
        },

        async update(id: string, ingreso: Partial<IngresoProgramado>): Promise<string> {
            const ingresoAnterior = store.ingresosProgramados().find(i => i.id === id);

            patchState(store, {
                ingresosProgramados: store.ingresosProgramados().map(i =>
                    i.id === id ? { ...i, ...ingreso } : i
                ),
                loading: true
            });

            try {
                const response = await firstValueFrom(service.update(id, ingreso));

                if (response.isSuccess) {
                    patchState(store, { loading: false });
                    return response.value;
                }
                throw new Error(response.error?.message || 'Error al actualizar ingreso programado');
            } catch (err) {
                if (ingresoAnterior) {
                    patchState(store, {
                        ingresosProgramados: store.ingresosProgramados().map(i =>
                            i.id === id ? ingresoAnterior : i
                        )
                    });
                }
                patchState(store, { loading: false });
                throw err;
            }
        },

        async deleteIngreso(id: string): Promise<void> {
            const ingresoEliminado = store.ingresosProgramados().find((i) => i.id === id);

            patchState(store, (state) => ({
                ingresosProgramados: state.ingresosProgramados.filter((i) => i.id !== id),
                totalRecords: state.totalRecords - 1
            }));

            try {
                await firstValueFrom(service.delete(id));
                patchState(store, { error: null });
            } catch (error) {
                patchState(store, (state) => ({
                    ingresosProgramados: ingresoEliminado ? [...state.ingresosProgramados, ingresoEliminado] : state.ingresosProgramados,
                    totalRecords: state.totalRecords + 1,
                    error: (error as HttpErrorLike).userMessage || 'Error al eliminar ingreso programado'
                }));
                throw error;
            }
        },

        selectIngreso(ingreso: IngresoProgramado | null) {
            patchState(store, { selectedIngreso: ingreso });
        },

        clearError() {
            patchState(store, { error: null });
        }
    }))
);
