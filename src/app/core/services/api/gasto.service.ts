import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { shareReplay, map } from 'rxjs/operators';
import { environment } from '../../../../environments/environment';
import { Gasto, ResumenGastos, GastoCreate, GastoHabitual, GastosPeriodoResponse } from '../../models';
import { MAX_PAGE_SIZE, PaginatedList, Result, todasLasPaginas } from '@/core/models/common.model';
import { ExportarExcelFiltros } from '@/core/models/exportar-excel-filtros.model';

@Injectable({
    providedIn: 'root'
})
export class GastoService {
    private readonly http = inject(HttpClient);
    private readonly apiUrl = `${environment.apiUrl}/gastos`;

    // Cache para resumen
    private resumenCache$?: Observable<ResumenGastos>;

    /**
     * Obtener todos los gastos con paginación, búsqueda y ordenamiento
     */
    getGastos(page: number = 1, pageSize: number = 10, searchTerm?: string, sortColumn?: string, sortOrder?: string, timestamp?: number): Observable<PaginatedList<Gasto>> {
        let params = new HttpParams().set('page', page.toString()).set('pageSize', pageSize.toString());

        if (searchTerm) {
            params = params.set('searchTerm', searchTerm);
        }
        if (sortColumn) {
            params = params.set('sortColumn', sortColumn);
        }
        if (sortOrder) {
            params = params.set('sortOrder', sortOrder);
        }
        if (timestamp) {
            params = params.set('_t', timestamp.toString());
        }

        // API devuelve Result<PaginatedList<Gasto>>, extraer data
        return this.http.get<Result<PaginatedList<Gasto>>>(`${this.apiUrl}`, { params }).pipe(map((response) => response.value));
    }

    /**
     * Obtener todos los gastos sin paginación (para compatibilidad)
     */
    getAllGastos(): Observable<Gasto[]> {
        return this.http
            .get<Result<PaginatedList<Gasto>>>(this.apiUrl, {
                params: new HttpParams().set('pageSize', '1000')
            })
            .pipe(
                map((response) => response.value.items),
                shareReplay({ bufferSize: 1, refCount: true })
            );
    }

    /**
     * Obtener gastos por período, junto con el sumatorio del importe de todo el periodo
     * (no solo de la página solicitada).
     */
    getGastosPorPeriodo(fechaInicio: string, fechaFin: string): Observable<GastosPeriodoResponse> {
        const params = new HttpParams().set('fechaInicio', fechaInicio).set('fechaFin', fechaFin).set('pageSize', MAX_PAGE_SIZE);

        return todasLasPaginas((page: number) =>
            this.http.get<Result<GastosPeriodoResponse>>(`${this.apiUrl}/periodo`, { params: params.set('page', page) }).pipe(map((response) => response.value))
        ).pipe(shareReplay({ bufferSize: 1, refCount: true }));
    }

    /**
     * Obtener resumen de gastos con cache
     */
    getResumen(fechaInicio?: string, fechaFin?: string): Observable<ResumenGastos> {
        let params = new HttpParams();
        if (fechaInicio) params = params.set('fechaInicio', fechaInicio);
        if (fechaFin) params = params.set('fechaFin', fechaFin);

        // Usar cache solo si no hay parámetros de fecha
        if (!fechaInicio && !fechaFin && this.resumenCache$) {
            return this.resumenCache$;
        }

        this.resumenCache$ = this.http.get<ResumenGastos>(`${this.apiUrl}/resumen`, { params }).pipe(shareReplay({ bufferSize: 1, refCount: true }));

        return this.resumenCache$;
    }

    /**
     * Alias para mantener compatibilidad
     */
    getResumenGastos(fechaInicio: string, fechaFin: string): Observable<ResumenGastos> {
        return this.getResumen(fechaInicio, fechaFin);
    }

    /**
     * Obtener gasto por ID
     */
    getById(id: string): Observable<Gasto> {
        return this.http.get<Result<Gasto>>(`${this.apiUrl}/${id}`).pipe(map((response) => response.value));
    }

    /**
     * Sugerencia de campos (cuenta, forma de pago, importe, proveedor, persona) a partir del
     * gasto más reciente registrado para un concepto. El backend devuelve 200 con una lista de
     * 0 o 1 elementos (nunca 404); se mapea a null cuando el concepto no tiene histórico.
     */
    getSugerencia(conceptoId: string): Observable<Gasto | null> {
        const params = new HttpParams().set('conceptoId', conceptoId);
        return this.http.get<Result<Gasto[]>>(`${this.apiUrl}/sugerencia`, { params }).pipe(map((response) => response.value?.[0] ?? null));
    }

    /**
     * Combinaciones completas de gasto más repetidas por el usuario (para chips de un toque).
     */
    getHabituales(limit: number = 6): Observable<GastoHabitual[]> {
        const params = new HttpParams().set('limit', limit.toString());
        return this.http.get<Result<GastoHabitual[]>>(`${this.apiUrl}/habituales`, { params }).pipe(map((response) => response.value ?? []));
    }

    /**
     * Crear gasto
     */
    create(gasto: GastoCreate): Observable<string> {
        return this.http.post<Result<string>>(this.apiUrl, gasto).pipe(
            map((response) => {
                this.invalidateCache();
                return response.value;
            })
        );
    }

    /**
     * Actualizar gasto
     */
    update(id: string, gasto: Partial<Gasto>): Observable<string> {
        return this.http.put<Result<string>>(`${this.apiUrl}/${id}`, gasto).pipe(
            map((response) => {
                this.invalidateCache();
                return response.value;
            })
        );
    }

    /**
     * Eliminar gasto
     */
    delete(id: string): Observable<void> {
        return this.http.delete<void>(`${this.apiUrl}/${id}`, { observe: 'response' }).pipe(
            map((response) => {
                this.invalidateCache();
                // 204 No Content es éxito, no devuelve data
                return undefined as void;
            })
        );
    }

    /** Recupera un movimiento borrado (papelera del backend, 30 días). 409 si ya no se puede. */
    restaurar(id: string): Observable<string> {
        return this.http.post<Result<string>>(`${this.apiUrl}/${id}/restaurar`, {}).pipe(
            map((response) => {
                this.invalidateCache();
                return response.value as string;
            })
        );
    }

    /**
     * Descarga un Excel con los Gastos que cumplen los filtros indicados (todos opcionales y
     * combinables). Mismo patrón que `reporte.service.ts` (`responseType: 'blob'`).
     */
    descargarExcel(filtros: ExportarExcelFiltros): Observable<Blob> {
        let params = new HttpParams();

        if (filtros.fechaInicio) params = params.set('fechaInicio', filtros.fechaInicio);
        if (filtros.fechaFin) params = params.set('fechaFin', filtros.fechaFin);
        if (filtros.searchTerm) params = params.set('searchTerm', filtros.searchTerm);

        for (const id of filtros.conceptoIds ?? []) params = params.append('conceptoIds', id);
        for (const id of filtros.categoriaIds ?? []) params = params.append('categoriaIds', id);
        for (const id of filtros.proveedorIds ?? []) params = params.append('proveedorIds', id);
        for (const id of filtros.personaIds ?? []) params = params.append('personaIds', id);

        return this.http.get(`${this.apiUrl}/excel`, {
            params,
            responseType: 'blob',
            withCredentials: true
        });
    }

    /**
     * Invalidar cache
     */
    private invalidateCache(): void {
        this.resumenCache$ = undefined;
    }
}
