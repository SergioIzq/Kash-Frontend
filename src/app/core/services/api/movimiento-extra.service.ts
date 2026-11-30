import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, firstValueFrom } from 'rxjs';
import { map } from 'rxjs/operators';
import { environment } from '../../../../environments/environment';
import { Result } from '@/core/models/common.model';

export type TipoMovimiento = 'gasto' | 'ingreso';

/** Etiquetas, ticket y parte compartida de un gasto/ingreso (tabla aparte en el backend). */
export interface MovimientoExtra {
    movimientoId: string;
    tipo: TipoMovimiento;
    etiquetas: string | null;
    adjuntoUrl: string | null;
    personaId: string | null;
    importePersona: number | null;
    liquidado: boolean;
}

export interface SaldoPersona {
    personaId: string;
    personaNombre: string;
    pendiente: number;
    numeroGastos: number;
}

export interface EtiquetaResumen {
    etiqueta: string;
    total: number;
    numeroGastos: number;
}

/** Lo que el formulario quiere guardar junto al gasto. */
export interface ExtrasEditables {
    etiquetas: string[];
    personaId: string | null;
    importePersona: number | null;
    ticket: File | null;
}

@Injectable({ providedIn: 'root' })
export class MovimientoExtraService {
    private readonly http = inject(HttpClient);
    private readonly apiUrl = `${environment.apiUrl}/movimientos-extra`;

    // Mapa por id de movimiento, cacheado por tipo: son pocas filas por usuario y lo usan varias pantallas.
    private cache = new Map<TipoMovimiento, Promise<Map<string, MovimientoExtra>>>();

    porMovimiento(tipo: TipoMovimiento): Promise<Map<string, MovimientoExtra>> {
        if (!this.cache.has(tipo)) {
            const carga = firstValueFrom(this.http.get<Result<MovimientoExtra[]>>(this.apiUrl, { params: { tipo } }).pipe(map((r) => new Map((r.value ?? []).map((e) => [e.movimientoId, e])))));
            carga.catch(() => this.cache.delete(tipo));
            this.cache.set(tipo, carga);
        }
        return this.cache.get(tipo)!;
    }

    invalidar(): void {
        this.cache.clear();
    }

    /** Guarda etiquetas/parte compartida y, si hay, sube el ticket. No hace nada si no hay nada que guardar ni había extras. */
    async guardar(tipo: TipoMovimiento, movimientoId: string, extras: ExtrasEditables, habiaExtras: boolean): Promise<void> {
        const etiquetas = extras.etiquetas.map((e) => e.trim()).filter(Boolean).join(',');
        const compartido = !!extras.personaId && !!extras.importePersona;
        if (etiquetas || compartido || habiaExtras) {
            await firstValueFrom(
                this.http.put<Result<boolean>>(`${this.apiUrl}/${tipo}/${movimientoId}`, {
                    etiquetas: etiquetas || null,
                    personaId: compartido ? extras.personaId : null,
                    importePersona: compartido ? extras.importePersona : null
                })
            );
        }
        if (extras.ticket) {
            const datos = new FormData();
            datos.append('file', extras.ticket, extras.ticket.name);
            await firstValueFrom(this.http.post<Result<string>>(`${this.apiUrl}/${tipo}/${movimientoId}/ticket`, datos));
        }
        this.invalidar();
    }

    saldosPersonas(): Observable<SaldoPersona[]> {
        return this.http.get<Result<SaldoPersona[]>>(`${this.apiUrl}/saldos-personas`).pipe(map((r) => r.value ?? []));
    }

    liquidar(personaId: string): Observable<number> {
        return this.http.post<Result<number>>(`${this.apiUrl}/liquidar/${personaId}`, {}).pipe(map((r) => r.value ?? 0));
    }

    etiquetas(): Observable<EtiquetaResumen[]> {
        return this.http.get<Result<EtiquetaResumen[]>>(`${this.apiUrl}/etiquetas`).pipe(map((r) => r.value ?? []));
    }
}
