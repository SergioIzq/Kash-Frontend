import { ColumnMapping } from '@/core/models/movimiento-import.model';

/** Configuración de importación recordada por cuenta, para no reescribirla cada mes. */
export interface PerfilImportacion {
    mapping: ColumnMapping;
    amountMode: 'signed' | 'split';
    fechaFormato: string;
}

// Solo en este navegador: es una comodidad, no un dato que deba sincronizarse.
const CLAVE_PERFILES = 'kash_import_perfiles';
const CLAVE_ULTIMA_CUENTA = 'kash_import_ultima_cuenta';

export function cargarPerfil(cuenta: string): PerfilImportacion | null {
    return leerPerfiles()[clave(cuenta)] ?? null;
}

export function guardarPerfil(cuenta: string, perfil: PerfilImportacion): void {
    const perfiles = leerPerfiles();
    perfiles[clave(cuenta)] = perfil;
    escribir(CLAVE_PERFILES, JSON.stringify(perfiles));
    escribir(CLAVE_ULTIMA_CUENTA, cuenta.trim());
}

export function ultimaCuentaImportada(): string {
    try {
        return localStorage.getItem(CLAVE_ULTIMA_CUENTA) ?? '';
    } catch {
        return '';
    }
}

function leerPerfiles(): Record<string, PerfilImportacion> {
    try {
        return JSON.parse(localStorage.getItem(CLAVE_PERFILES) ?? '{}') ?? {};
    } catch {
        return {};
    }
}

function escribir(claveStorage: string, valor: string): void {
    try {
        localStorage.setItem(claveStorage, valor);
    } catch {
        // Sin almacenamiento (modo privado, cuota llena): la importación funciona igual, solo no se recuerda.
    }
}

function clave(cuenta: string): string {
    return cuenta.trim().toLowerCase();
}
