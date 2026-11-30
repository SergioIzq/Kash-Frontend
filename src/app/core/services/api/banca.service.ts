import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, exhaustMap, firstValueFrom, from, takeUntil, takeWhile, timer } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { Result } from '@/core/models/common.model';
import { ImportarMovimientosResult, MovimientoConfirmar, MovimientoPreview } from '@/core/models/movimiento-import.model';

// ── Contrato con el backend (ver PROMPT_BACKEND_BANCA.md) ───────────────────

export interface ConfiguracionBanca {
    configurada: boolean;
    applicationId: string | null;
    nombreAplicacion: string | null;
    /** URL que hay que dar de alta como "redirect URL" en la aplicación de Enable Banking. */
    urlRetorno: string;
}

export interface BancoDisponible {
    nombre: string;
    pais: string;
    logo: string | null;
    maxDiasConsentimiento: number | null;
}

export type EstadoConexion = 'activa' | 'caduca_pronto' | 'caducada' | 'error';

export interface CuentaBancaria {
    cuentaBancoId: string;
    nombre: string;
    ibanEnmascarado: string | null;
    moneda: string;
    saldoBanco: number | null;
    fechaSaldo: string | null;
    cuentaKashId: string | null;
    cuentaKashNombre: string | null;
    saldoKash: number | null;
}

export interface ConexionBancaria {
    id: string;
    banco: string;
    validaHasta: string;
    estado: EstadoConexion;
    ultimaSincronizacion: string | null;
    error: string | null;
    cuentas: CuentaBancaria[];
}

export type EstadoSincronizacion = 'pendiente' | 'en_curso' | 'completada' | 'fallida';

export interface SincronizacionBancaria {
    estado: EstadoSincronizacion;
    iniciadaEn: string | null;
    finalizadaEn: string | null;
    nuevos: number;
    error: string | null;
}

const DURACION_MAXIMA_SEGUIMIENTO_MS = 2 * 60 * 1000;

export interface MovimientoBancoPendiente extends MovimientoPreview {
    banco: string;
}

export interface MovimientoBancoConfirmar extends MovimientoConfirmar {
    id: string;
}

/** Conexión bancaria por open banking (Enable Banking, solo lectura) y bandeja de movimientos pendientes. */
@Injectable({ providedIn: 'root' })
export class BancaService {
    private readonly http = inject(HttpClient);
    private readonly api = `${environment.apiUrl}/banca`;

    private valor<T>(peticion: Observable<Result<T>>): Promise<T> {
        return firstValueFrom(peticion).then((r) => r.value as T);
    }

    // Credenciales del usuario (su propia aplicación de Enable Banking)
    configuracion(): Promise<ConfiguracionBanca> {
        return this.valor(this.http.get<Result<ConfiguracionBanca>>(`${this.api}/configuracion`));
    }

    guardarConfiguracion(applicationId: string, clavePrivada: File): Promise<ConfiguracionBanca> {
        const datos = new FormData();
        datos.append('applicationId', applicationId.trim());
        datos.append('privateKey', clavePrivada, clavePrivada.name);
        return this.valor(this.http.put<Result<ConfiguracionBanca>>(`${this.api}/configuracion`, datos));
    }

    borrarConfiguracion(): Promise<unknown> {
        return firstValueFrom(this.http.delete(`${this.api}/configuracion`));
    }

    // Conexiones
    bancos(pais = 'ES'): Promise<BancoDisponible[]> {
        return this.valor(this.http.get<Result<BancoDisponible[]>>(`${this.api}/bancos`, { params: { pais } }));
    }

    iniciarConexion(banco: string, pais = 'ES'): Promise<{ urlAutorizacion: string }> {
        return this.valor(this.http.post<Result<{ urlAutorizacion: string }>>(`${this.api}/conexiones`, { banco, pais }));
    }

    completarConexion(code: string, state: string): Promise<ConexionBancaria> {
        return this.valor(this.http.post<Result<ConexionBancaria>>(`${this.api}/conexiones/completar`, { code, state }));
    }

    conexiones(): Promise<ConexionBancaria[]> {
        return this.valor(this.http.get<Result<ConexionBancaria[]>>(`${this.api}/conexiones`));
    }

    sincronizar(conexionId: string): Promise<SincronizacionBancaria> {
        return this.valor(this.http.post<Result<SincronizacionBancaria>>(`${this.api}/conexiones/${conexionId}/sincronizar`, {}));
    }

    estadoSincronizacion(conexionId: string): Promise<SincronizacionBancaria> {
        return this.valor(this.http.get<Result<SincronizacionBancaria>>(`${this.api}/conexiones/${conexionId}/sincronizacion`));
    }

    vigilarSincronizacion(conexionId: string): Observable<SincronizacionBancaria> {
        return timer(2500, 2500).pipe(
            exhaustMap(() => from(this.estadoSincronizacion(conexionId))),
            takeWhile((estado) => estado.estado === 'pendiente' || estado.estado === 'en_curso', true),
            takeUntil(timer(DURACION_MAXIMA_SEGUIMIENTO_MS))
        );
    }

    desconectar(conexionId: string): Promise<unknown> {
        return firstValueFrom(this.http.delete(`${this.api}/conexiones/${conexionId}`));
    }

    vincularCuenta(cuentaBancoId: string, cuentaKashId: string | null): Promise<unknown> {
        return firstValueFrom(this.http.put(`${this.api}/cuentas/${cuentaBancoId}`, { cuentaKashId }));
    }

    // Bandeja
    pendientes(): Promise<MovimientoBancoPendiente[]> {
        return this.valor(this.http.get<Result<MovimientoBancoPendiente[]>>(`${this.api}/pendientes`));
    }

    confirmar(items: MovimientoBancoConfirmar[]): Promise<ImportarMovimientosResult> {
        return this.valor(this.http.post<Result<ImportarMovimientosResult>>(`${this.api}/pendientes/confirmar`, { items }));
    }

    descartar(ids: string[]): Promise<number> {
        return this.valor(this.http.post<Result<number>>(`${this.api}/pendientes/descartar`, { ids }));
    }
}
