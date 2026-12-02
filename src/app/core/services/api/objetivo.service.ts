import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { environment } from '../../../../environments/environment';
import { Result } from '@/core/models/common.model';

export interface ObjetivoAhorro {
    id: string;
    nombre: string;
    importeObjetivo: number;
    importeAhorrado: number;
    fechaLimite: string | null;
    fechaCreacion: string;
    /** Cuenta ligada: importeAhorrado es su saldo y no se aporta a mano. */
    cuentaId?: string | null;
    cuentaNombre?: string | null;
}

export type ObjetivoAhorroDatos = Pick<ObjetivoAhorro, 'nombre' | 'importeObjetivo' | 'importeAhorrado' | 'fechaLimite' | 'cuentaId'>;

@Injectable({ providedIn: 'root' })
export class ObjetivoService {
    private readonly http = inject(HttpClient);
    private readonly apiUrl = `${environment.apiUrl}/objetivos`;

    getAll(): Observable<ObjetivoAhorro[]> {
        return this.http.get<Result<ObjetivoAhorro[]>>(this.apiUrl).pipe(map((r) => r.value ?? []));
    }

    create(datos: ObjetivoAhorroDatos): Observable<string> {
        return this.http.post<Result<string>>(this.apiUrl, datos).pipe(map((r) => r.value));
    }

    update(id: string, datos: ObjetivoAhorroDatos): Observable<void> {
        return this.http.put<Result<boolean>>(`${this.apiUrl}/${id}`, datos).pipe(map(() => undefined));
    }

    aportar(id: string, importe: number): Observable<void> {
        return this.http.post<Result<boolean>>(`${this.apiUrl}/${id}/aportar`, { importe }).pipe(map(() => undefined));
    }

    delete(id: string): Observable<void> {
        return this.http.delete<Result<boolean>>(`${this.apiUrl}/${id}`).pipe(map(() => undefined));
    }
}
