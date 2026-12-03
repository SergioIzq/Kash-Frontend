import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { shareReplay, map } from 'rxjs/operators';
import { environment } from '../../../../environments/environment';
import { Ingreso, ResumenIngresos, IngresoCreate, IngresoHabitual, IngresosPeriodoResponse } from '../../models';
import { MAX_PAGE_SIZE, PaginatedList, Result, todasLasPaginas } from '@/core/models/common.model';
import { ExportarExcelFiltros } from '@/core/models/exportar-excel-filtros.model';

@Injectable({
    providedIn: 'root'
})
export class IngresoService {
    private readonly http = inject(HttpClient);
    private readonly apiUrl = `${environment.apiUrl}/ingresos`;
    
    // Cache para resumen
    private resumenCache$?: Observable<ResumenIngresos>;

    /**
     * Obtener todos los ingresos con paginación, búsqueda y ordenamiento
     */
    getIngresos(
        page: number = 1, 
        pageSize: number = 10,
        searchTerm?: string,
        sortColumn?: string,
        sortOrder?: string
    ): Observable<PaginatedList<Ingreso>> {
        let params = new HttpParams()
            .set('page', page.toString())
            .set('pageSize', pageSize.toString());
        
        if (searchTerm) {
            params = params.set('searchTerm', searchTerm);
        }
        if (sortColumn) {
            params = params.set('sortColumn', sortColumn);
        }
        if (sortOrder) {
            params = params.set('sortOrder', sortOrder);
        }
        
        // API devuelve Result<PaginatedList<Ingreso>>, extraer data
        return this.http.get<Result<PaginatedList<Ingreso>>>(`${this.apiUrl}`, { params })
            .pipe(map(response => response.value));
    }

    /**
     * Obtener todos los ingresos sin paginación (para compatibilidad)
     */
    getAllIngresos(): Observable<Ingreso[]> {
        return this.http.get<Result<PaginatedList<Ingreso>>>(this.apiUrl, {
            params: new HttpParams().set('pageSize', '1000')
        }).pipe(
            map(response => response.value.items),
            shareReplay({ bufferSize: 1, refCount: true })
        );
    }

    /**
     * Obtener ingresos por período, junto con el sumatorio del importe de todo el periodo
     * (no solo de la página solicitada).
     */
    getIngresosPorPeriodo(fechaInicio: string, fechaFin: string): Observable<IngresosPeriodoResponse> {
        const params = new HttpParams().set('fechaInicio', fechaInicio).set('fechaFin', fechaFin).set('pageSize', MAX_PAGE_SIZE);

        return todasLasPaginas((page: number) =>
            this.http.get<Result<IngresosPeriodoResponse>>(`${this.apiUrl}/periodo`, { params: params.set('page', page) }).pipe(map((response) => response.value))
        ).pipe(shareReplay({ bufferSize: 1, refCount: true }));
    }

    /**
     * Obtener resumen de ingresos con cache
     */
    getResumen(fechaInicio?: string, fechaFin?: string): Observable<ResumenIngresos> {
        let params = new HttpParams();
        if (fechaInicio) params = params.set('fechaInicio', fechaInicio);
        if (fechaFin) params = params.set('fechaFin', fechaFin);
        
        // Usar cache solo si no hay parámetros de fecha
        if (!fechaInicio && !fechaFin && this.resumenCache$) {
            return this.resumenCache$;
        }
        
        this.resumenCache$ = this.http.get<ResumenIngresos>(`${this.apiUrl}/resumen`, { params }).pipe(
            shareReplay({ bufferSize: 1, refCount: true })
        );
        
        return this.resumenCache$;
    }

    /**
     * Alias para mantener compatibilidad
     */
    getResumenIngresos(fechaInicio: string, fechaFin: string): Observable<ResumenIngresos> {
        return this.getResumen(fechaInicio, fechaFin);
    }

    /**
     * Obtener ingreso por ID
     */
    getById(id: string): Observable<Ingreso> {
        return this.http.get<Result<Ingreso>>(`${this.apiUrl}/${id}`)
            .pipe(map(response => response.value));
    }

    /**
     * Sugerencia de campos (cuenta, forma de pago, importe, cliente, persona) a partir del
     * ingreso más reciente registrado para un concepto. El backend devuelve 200 con una lista
     * de 0 o 1 elementos (nunca 404); se mapea a null cuando el concepto no tiene histórico.
     */
    getSugerencia(conceptoId: string): Observable<Ingreso | null> {
        const params = new HttpParams().set('conceptoId', conceptoId);
        return this.http.get<Result<Ingreso[]>>(`${this.apiUrl}/sugerencia`, { params })
            .pipe(map(response => response.value?.[0] ?? null));
    }

    /**
     * Combinaciones completas de ingreso más repetidas por el usuario (para chips de un toque).
     */
    getHabituales(limit: number = 6): Observable<IngresoHabitual[]> {
        const params = new HttpParams().set('limit', limit.toString());
        return this.http.get<Result<IngresoHabitual[]>>(`${this.apiUrl}/habituales`, { params })
            .pipe(map(response => response.value ?? []));
    }

    /**
     * Crear ingreso
     */
    create(ingreso: IngresoCreate): Observable<string> {
        return this.http.post<Result<string>>(this.apiUrl, ingreso).pipe(
            map(response => {
                this.invalidateCache();
                return response.value;
            })
        );
    }

    /**
     * Actualizar ingreso
     */
    update(id: string, ingreso: Partial<Ingreso>): Observable<string> {
        return this.http.put<Result<string>>(`${this.apiUrl}/${id}`, ingreso).pipe(
            map(response => {
                this.invalidateCache();
                return response.value;
            })
        );
    }

    /**
     * Eliminar ingreso
     */
    delete(id: string): Observable<void> {
        return this.http.delete<void>(`${this.apiUrl}/${id}`, { observe: 'response' }).pipe(
            map(response => {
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
     * Descarga un Excel con los Ingresos que cumplen los filtros indicados (todos opcionales y
     * combinables). Mismo patrón que `reporte.service.ts` (`responseType: 'blob'`).
     */
    descargarExcel(filtros: ExportarExcelFiltros): Observable<Blob> {
        let params = new HttpParams();

        if (filtros.fechaInicio) params = params.set('fechaInicio', filtros.fechaInicio);
        if (filtros.fechaFin) params = params.set('fechaFin', filtros.fechaFin);
        if (filtros.searchTerm) params = params.set('searchTerm', filtros.searchTerm);

        for (const id of filtros.conceptoIds ?? []) params = params.append('conceptoIds', id);
        for (const id of filtros.categoriaIds ?? []) params = params.append('categoriaIds', id);
        for (const id of filtros.clienteIds ?? []) params = params.append('clienteIds', id);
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