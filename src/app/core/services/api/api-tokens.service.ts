import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { Result } from '@/core/models/common.model';

export type PermisoApiToken = 'lectura' | 'gastos' | 'total';

/** Token de API personal tal como se lista: nunca incluye su valor. */
export interface ApiToken {
    id: string;
    nombre: string;
    permiso: PermisoApiToken;
    creadoEn: string;
}

/** Respuesta de la creación: la única vez que llega el valor del token. */
export interface ApiTokenCreado extends ApiToken {
    token: string;
}

@Injectable({ providedIn: 'root' })
export class ApiTokensService {
    private readonly http = inject(HttpClient);
    private readonly apiUrl = `${environment.apiUrl}/auth/api-tokens`;

    listar(): Promise<ApiToken[]> {
        return firstValueFrom(this.http.get<Result<ApiToken[]>>(this.apiUrl)).then((r) => r.value);
    }

    crear(nombre: string, permiso: PermisoApiToken): Promise<ApiTokenCreado> {
        return firstValueFrom(this.http.post<Result<ApiTokenCreado>>(this.apiUrl, { nombre, permiso })).then((r) => r.value);
    }

    async revocar(id: string): Promise<void> {
        await firstValueFrom(this.http.delete(`${this.apiUrl}/${id}`));
    }
}
