/** Preferencias de un listado (vista, periodo y filtros) que se recuerdan al volver a la pantalla. */
export interface PreferenciasListado {
    vista?: 'periodo' | 'historial';
    filtroPeriodo?: 'hoy' | 'semana' | 'mes' | 'rango';
    rango?: [string, string] | null;
    categoria?: string | null;
    cuenta?: string | null;
    importeMin?: number | null;
    importeMax?: number | null;
}

// Solo en este navegador: es una comodidad por usuario y dispositivo, no un dato a sincronizar.
export function leerPreferencias(clave: string): PreferenciasListado {
    try {
        return JSON.parse(localStorage.getItem(clave) ?? '{}') ?? {};
    } catch {
        return {};
    }
}

export function guardarPreferencias(clave: string, preferencias: PreferenciasListado): void {
    try {
        localStorage.setItem(clave, JSON.stringify(preferencias));
    } catch {
        // Sin almacenamiento disponible el listado funciona igual, solo no recuerda los filtros.
    }
}

export function valoresUnicos(valores: (string | null | undefined)[]): string[] {
    return [...new Set(valores.filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b, 'es'));
}
