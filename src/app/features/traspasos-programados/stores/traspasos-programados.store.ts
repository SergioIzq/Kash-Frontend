import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withHooks, withMethods, withState } from '@ngrx/signals';
import { rxMethod } from '@ngrx/signals/rxjs-interop';
import { EMPTY, firstValueFrom, pipe, switchMap, tap } from 'rxjs';
import { tapResponse } from '@ngrx/operators';
import { TraspasoProgramadoService } from '@/core/services/api/traspaso-programado.service';
import { TraspasoProgramado, TraspasoProgramadoCreate } from '@/core/models/traspaso-programado.model';
import { CuentaStore } from '@/features/cuentas/store/cuenta.store';
import { HttpErrorLike } from '@/core/models/error-response.model';

interface TraspasosProgramadosState {
    traspasos: TraspasoProgramado[];
    selectedTraspaso: TraspasoProgramado | null;
    loading: boolean;
    error: string | null;
    totalRecords: number;
    lastUpdated: number;
    searchCache: Map<string, { items: TraspasoProgramado[]; totalCount: number; timestamp: number }>;
}

const initialState: TraspasosProgramadosState = {
    traspasos: [],
    selectedTraspaso: null,
    loading: false,
    error: null,
    totalRecords: 0,
    lastUpdated: 0,
    searchCache: new Map()
};

export const TraspasosProgramadosStore = signalStore(
    { providedIn: 'root' },
    withState(initialState),

    withComputed((store) => ({
        hasData: computed(() => store.traspasos().length > 0),
        totalTraspasos: computed(() => store.traspasos().length),
        traspasosActivos: computed(() => store.traspasos().filter(t => t.activo)),
        traspasosInactivos: computed(() => store.traspasos().filter(t => !t.activo))
    })),

    withComputed((store) => ({
        isSyncing: computed(() => store.loading() && store.hasData())
    })),

    withMethods(
        (
            store, 
            service = inject(TraspasoProgramadoService),
            cuentaStore = inject(CuentaStore)
        ) => ({
            loadTraspasosProgramadosPaginated: rxMethod<{
                page: number;
                pageSize: number;
                searchTerm?: string;
                sortColumn?: string;
                sortOrder?: string;
            }>(
                pipe(
                    tap(() => patchState(store, { loading: true })),
                    switchMap(({ page, pageSize, searchTerm, sortColumn, sortOrder }) => {
                        // Verificar cache
                        const cacheKey = `${page}-${pageSize}-${searchTerm || ''}-${sortColumn || ''}-${sortOrder || ''}`;
                        const cached = store.searchCache().get(cacheKey);
                        const CACHE_TTL = 30000; // 30 segundos

                        if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
                            patchState(store, {
                                traspasos: cached.items,
                                totalRecords: cached.totalCount,
                                loading: false,
                                error: null
                            });
                            return [];
                        }

                        return service.getTraspasosProgramados(page, pageSize, searchTerm, sortColumn, sortOrder).pipe(
                            tapResponse({
                                next: (response) => {
                                    const newCache = new Map(store.searchCache());
                                    newCache.set(cacheKey, {
                                        items: response.items,
                                        totalCount: response.totalCount,
                                        timestamp: Date.now()
                                    });

                                    patchState(store, {
                                        traspasos: response.items,
                                        totalRecords: response.totalCount,
                                        loading: false,
                                        error: null,
                                        lastUpdated: Date.now(),
                                        searchCache: newCache
                                    });
                                },
                                error: (error: HttpErrorLike) => {
                                    patchState(store, {
                                        loading: false,
                                        error: error.message || 'Error al cargar traspasos programados'
                                    });
                                }
                            })
                        );
                    })
                )
            ),

            // Promise (no rxMethod) para que la página cierre el formulario solo cuando el servidor confirma.
            async createTraspaso(traspaso: TraspasoProgramadoCreate): Promise<string> {
                const cuentas = cuentaStore.cuentas();
                const tempId = `temp-${Date.now()}`;
                const tempTraspaso: TraspasoProgramado = {
                    id: tempId,
                    cuentaOrigenId: traspaso.cuentaOrigenId,
                    cuentaOrigenNombre: cuentas.find((c) => c.id === traspaso.cuentaOrigenId)?.nombre || '',
                    cuentaDestinoId: traspaso.cuentaDestinoId,
                    cuentaDestinoNombre: cuentas.find((c) => c.id === traspaso.cuentaDestinoId)?.nombre || '',
                    importe: traspaso.importe,
                    frecuencia: traspaso.frecuencia,
                    fechaEjecucion: traspaso.fechaEjecucion,
                    activo: traspaso.activo,
                    descripcion: traspaso.descripcion,
                    usuarioId: '',
                    hangfireJobId: undefined,
                    saldoCuentaOrigen: undefined,
                    saldoCuentaDestino: undefined
                };

                patchState(store, (state) => ({
                    traspasos: [...state.traspasos, tempTraspaso],
                    totalRecords: state.totalRecords + 1,
                    loading: true,
                    searchCache: new Map()
                }));

                try {
                    const id = await firstValueFrom(service.create(traspaso));
                    patchState(store, (state) => ({
                        traspasos: state.traspasos.map((t) => (t.id === tempId ? { ...tempTraspaso, id } : t)),
                        loading: false,
                        error: null,
                        lastUpdated: Date.now()
                    }));
                    return id;
                } catch (error) {
                    patchState(store, (state) => ({
                        traspasos: state.traspasos.filter((t) => t.id !== tempId),
                        totalRecords: state.totalRecords - 1,
                        loading: false,
                        error: (error as HttpErrorLike).userMessage || 'Error al crear traspaso programado'
                    }));
                    throw error;
                }
            },

            async updateTraspaso({ id, traspaso }: { id: string; traspaso: Partial<TraspasoProgramado> }): Promise<void> {
                const traspasoAnterior = store.traspasos().find((t) => t.id === id);
                if (!traspasoAnterior) return;

                const cuentas = cuentaStore.cuentas();
                const traspasoActualizado: TraspasoProgramado = {
                    ...traspasoAnterior,
                    ...traspaso,
                    cuentaOrigenNombre: traspaso.cuentaOrigenId
                        ? cuentas.find((c) => c.id === traspaso.cuentaOrigenId)?.nombre || traspasoAnterior.cuentaOrigenNombre
                        : traspasoAnterior.cuentaOrigenNombre,
                    cuentaDestinoNombre: traspaso.cuentaDestinoId
                        ? cuentas.find((c) => c.id === traspaso.cuentaDestinoId)?.nombre || traspasoAnterior.cuentaDestinoNombre
                        : traspasoAnterior.cuentaDestinoNombre
                };

                patchState(store, (state) => ({
                    traspasos: state.traspasos.map((t) => (t.id === id ? traspasoActualizado : t)),
                    loading: true,
                    searchCache: new Map()
                }));

                try {
                    await firstValueFrom(service.update(id, traspaso));
                    patchState(store, { loading: false, error: null, lastUpdated: Date.now() });
                } catch (error) {
                    patchState(store, (state) => ({
                        traspasos: state.traspasos.map((t) => (t.id === id ? traspasoAnterior : t)),
                        loading: false,
                        error: (error as HttpErrorLike).userMessage || 'Error al actualizar traspaso programado'
                    }));
                    throw error;
                }
            },

            async deleteTraspaso(id: string): Promise<void> {
                const traspasoEliminado = store.traspasos().find((t) => t.id === id);
                if (!traspasoEliminado) {
                    throw new Error('Traspaso no encontrado');
                }

                patchState(store, (state) => ({
                    traspasos: state.traspasos.filter((t) => t.id !== id),
                    totalRecords: state.totalRecords - 1,
                    loading: true,
                    searchCache: new Map()
                }));

                try {
                    await firstValueFrom(service.delete(id));
                    patchState(store, { loading: false, error: null, lastUpdated: Date.now() });
                } catch (error) {
                    patchState(store, (state) => ({
                        traspasos: [...state.traspasos, traspasoEliminado].sort((a, b) => new Date(b.fechaEjecucion).getTime() - new Date(a.fechaEjecucion).getTime()),
                        totalRecords: state.totalRecords + 1,
                        loading: false,
                        error: (error as HttpErrorLike).userMessage || 'Error al eliminar traspaso programado'
                    }));
                    throw error;
                }
            },

            selectTraspaso(traspaso: TraspasoProgramado | null) {
                patchState(store, { selectedTraspaso: traspaso });
            },

            clearError() {
                patchState(store, { error: null });
            },

            clearCache() {
                patchState(store, { searchCache: new Map() });
            }
        })
    ),

    withHooks({
        onInit(store) {
        }
    })
);
