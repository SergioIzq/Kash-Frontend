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
    /** Crear solos los movimientos que encajan con una regla al sincronizar. */
    autoAceptar?: boolean;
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
    /** El saldo de Kash ya se fijó con el del banco; si no, una diferencia es historial a revisar. */
    saldoFijado?: boolean;
}

/** Resumen de un movimiento: emparejado, creado automáticamente o sin confirmar por el banco. */
export interface MovimientoBancoResumen {
    id: string;
    fecha: string;
    descripcion: string;
    importe: number;
    tipo: 'gasto' | 'ingreso';
    cuentaNombre: string;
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
    /** Pendiente que forma pareja con este (salida de una cuenta tuya, entrada en otra): un traspaso. */
    traspasoConId?: string | null;
    /** El banco aún no lo ha contabilizado: puede cambiar de importe o desaparecer. */
    provisional?: boolean;
    /** Texto estable para crear una regla ("MERCADONA"); agrupa la bandeja por comercio. */
    patronSugerido?: string | null;
    /** Comercio o persona que manda el banco. */
    contraparte?: string | null;
    /** Otra cuenta tuya que menciona la descripción: probablemente un traspaso a o desde ella. */
    traspasoCuentaId?: string | null;
    traspasoCuentaNombre?: string | null;
    /** Programados que esperaban un movimiento así y no encajan con seguridad: «¿Es <programado>?». */
    programadosCandidatos?: ProgramadoCandidato[] | null;
}

/** Ocurrencia esperada de un gasto, ingreso o traspaso programado que podría ser este pendiente. */
export interface ProgramadoCandidato {
    tipo: 'gasto' | 'ingreso' | 'traspaso';
    programadoId: string;
    nombre: string;
    fechaPrevista: string;
    importe: number;
}

/** Movimiento ya leído del banco que podría ser uno apuntado a mano. */
export interface CandidatoBanco {
    id: string;
    fecha: string;
    descripcion: string;
    importe: number;
    /** Otro gasto o ingreso de Kash que ya está enlazado con él. */
    duplicado?: MovimientoBancoResumen | null;
}

/** Cuál se conserva si está duplicado: el apuntado a mano o el que ya estaba enlazado con el banco. */
export type ConservarDuplicado = 'apuntado' | 'existente';

/** Regla que Kash propone porque ese comercio se ha clasificado siempre igual. */
export interface SugerenciaRegla {
    patron: string;
    tipo: 'gasto' | 'ingreso';
    categoriaNombre: string;
    conceptoNombre: string;
    proveedorNombre: string | null;
    veces: number;
    ejemplo: string;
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

    /** importarDesde (yyyy-MM-dd): null = automático (hoy si la cuenta de Kash ya tiene movimientos; si no, 90 días). */
    vincularCuenta(cuentaBancoId: string, cuentaKashId: string | null, importarDesde: string | null = null): Promise<unknown> {
        return firstValueFrom(this.http.put(`${this.api}/cuentas/${cuentaBancoId}`, { cuentaKashId, importarDesde }));
    }

    /** Saca de la bandeja lo que ya estaba apuntado en Kash y lo devuelve. Llamarlo antes de pendientes(). */
    emparejar(): Promise<MovimientoBancoResumen[]> {
        return this.valor(this.http.post<Result<MovimientoBancoResumen[]>>(`${this.api}/pendientes/emparejar`, {}));
    }

    setAutoAceptar(activo: boolean): Promise<unknown> {
        return firstValueFrom(this.http.put(`${this.api}/configuracion/auto-aceptar`, { activo }));
    }

    /** Lo creado automáticamente en los últimos 7 días. */
    automaticos(): Promise<MovimientoBancoResumen[]> {
        return this.valor(this.http.get<Result<MovimientoBancoResumen[]>>(`${this.api}/pendientes/automaticos`));
    }

    /** Borra lo creado automáticamente y lo devuelve a la bandeja (ya no se aceptará solo). */
    deshacerAutomatico(id: string): Promise<unknown> {
        return firstValueFrom(this.http.post(`${this.api}/pendientes/${id}/deshacer-automatico`, {}));
    }

    /** Acepta un pendiente suelto como traspaso con otra cuenta tuya (p. ej. una sin banco vinculado). */
    traspasoUnLado(id: string, cuentaKashId: string, otroLadoIncluido: boolean): Promise<string> {
        return this.valor(this.http.post<Result<string>>(`${this.api}/pendientes/${id}/traspaso`, { cuentaKashId, otroLadoIncluido }));
    }

    /** Convierte en traspaso un gasto o ingreso ya creado. */
    convertirEnTraspaso(tipo: 'gasto' | 'ingreso', movimientoId: string, cuentaKashId: string, otroLadoIncluido: boolean): Promise<string> {
        return this.valor(this.http.post<Result<string>>(`${this.api}/convertir-en-traspaso`, { tipo, movimientoId, cuentaKashId, otroLadoIncluido }));
    }

    /** Comercios clasificados siempre igual que aún no tienen regla. */
    sugerenciasReglas(): Promise<SugerenciaRegla[]> {
        return this.valor(this.http.get<Result<SugerenciaRegla[]>>(`${this.api}/sugerencias-reglas`));
    }

    /** Ids de gastos, ingresos y traspasos que el banco ha confirmado. */
    confirmados(): Promise<string[]> {
        return this.valor(this.http.get<Result<string[]>>(`${this.api}/confirmados`));
    }

    /** Apuntados a mano en cuentas vinculadas que, pasados 5 días, no aparecen en el banco. */
    sinConfirmar(): Promise<MovimientoBancoResumen[]> {
        return this.valor(this.http.get<Result<MovimientoBancoResumen[]>>(`${this.api}/sin-confirmar`));
    }

    /** Movimientos ya leídos del banco parecidos a uno del aviso, también los aceptados y descartados. */
    candidatos(m: MovimientoBancoResumen): Promise<CandidatoBanco[]> {
        return this.valor(this.http.get<Result<CandidatoBanco[]>>(`${this.api}/sin-confirmar/${m.id}/candidatos`, { params: { tipo: m.tipo } }));
    }

    /** Lo enlaza con ese movimiento del banco. Si está duplicado hay que decir cuál conservar; el otro va a la papelera. */
    enlazar(m: MovimientoBancoResumen, movimientoBancoId: string, conservar?: ConservarDuplicado): Promise<unknown> {
        return firstValueFrom(this.http.post(`${this.api}/sin-confirmar/${m.id}/enlazar`, { tipo: m.tipo, movimientoBancoId, conservar: conservar ?? null }));
    }

    /** Lo da por bueno aunque el banco no lo confirme: deja de salir en el aviso. */
    verificar(m: MovimientoBancoResumen): Promise<unknown> {
        return firstValueFrom(this.http.post(`${this.api}/sin-confirmar/${m.id}/verificar`, { tipo: m.tipo }));
    }

    quitarVerificacion(id: string): Promise<unknown> {
        return firstValueFrom(this.http.delete(`${this.api}/sin-confirmar/${id}/verificar`));
    }

    /** Acepta una salida y una entrada de dos cuentas tuyas como un único traspaso. */
    confirmarTraspaso(gastoId: string, ingresoId: string): Promise<string> {
        return this.valor(this.http.post<Result<string>>(`${this.api}/pendientes/traspaso`, { gastoId, ingresoId }));
    }

    /** Pone el saldo de la cuenta de Kash vinculada igual al último saldo leído del banco (sin crear movimientos). */
    ajustarSaldo(cuentaBancoId: string): Promise<unknown> {
        return firstValueFrom(this.http.post(`${this.api}/cuentas/${cuentaBancoId}/ajustar-saldo`, {}));
    }

    // Bandeja
    pendientes(): Promise<MovimientoBancoPendiente[]> {
        return this.valor(this.http.get<Result<MovimientoBancoPendiente[]>>(`${this.api}/pendientes`));
    }

    confirmar(items: MovimientoBancoConfirmar[]): Promise<ImportarMovimientosResult> {
        return this.valor(this.http.post<Result<ImportarMovimientosResult>>(`${this.api}/pendientes/confirmar`, { items }));
    }

    /** El pendiente es esa ocurrencia del programado: lo crea con su clasificación y aprende cómo lo describe el banco. */
    confirmarProgramado(id: string, candidato: ProgramadoCandidato): Promise<string> {
        const { tipo, programadoId, fechaPrevista } = candidato;
        return this.valor(this.http.post<Result<string>>(`${this.api}/pendientes/${id}/programado`, { tipo, programadoId, fechaPrevista }));
    }

    /** No es ninguno de los programados sugeridos: sigue el flujo normal y no se vuelve a sugerir. */
    rechazarProgramado(id: string): Promise<void> {
        return firstValueFrom(this.http.post<Result<unknown>>(`${this.api}/pendientes/${id}/rechazar-programado`, {})).then(() => undefined);
    }

    descartar(ids: string[]): Promise<number> {
        return this.valor(this.http.post<Result<number>>(`${this.api}/pendientes/descartar`, { ids }));
    }
}
