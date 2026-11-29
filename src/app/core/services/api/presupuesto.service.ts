import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { environment } from '../../../../environments/environment';
import { Result } from '@/core/models/common.model';

/** Límite de gasto mensual de una categoría. */
export interface PresupuestoCategoria {
    id: string;
    categoriaId: string;
    categoriaNombre: string;
    importeMensual: number;
}

@Injectable({ providedIn: 'root' })
export class PresupuestoService {
    private readonly http = inject(HttpClient);
    private readonly apiUrl = `${environment.apiUrl}/presupuestos`;

    getAll(): Observable<PresupuestoCategoria[]> {
        return this.http.get<Result<PresupuestoCategoria[]>>(this.apiUrl).pipe(map((r) => r.value ?? []));
    }

    create(categoriaId: string, importeMensual: number): Observable<string> {
        return this.http.post<Result<string>>(this.apiUrl, { categoriaId, importeMensual }).pipe(map((r) => r.value));
    }

    update(id: string, importeMensual: number): Observable<void> {
        return this.http.put<Result<unknown>>(`${this.apiUrl}/${id}`, { importeMensual }).pipe(map(() => undefined));
    }

    delete(id: string): Observable<void> {
        return this.http.delete<unknown>(`${this.apiUrl}/${id}`).pipe(map(() => undefined));
    }
}
