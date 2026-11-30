export type FrecuenciaProgramada = 'DIARIO' | 'SEMANAL' | 'MENSUAL' | 'ANUAL';

/**
 * Fechas en las que un programado se ejecutará dentro de (desde, hasta].
 * `fechaEjecucion` es la próxima ejecución prevista; si se quedó en el pasado se avanza
 * según la frecuencia hasta la primera fecha futura.
 */
export function ocurrenciasEnRango(fechaEjecucion: string, frecuencia: FrecuenciaProgramada, desde: Date, hasta: Date): Date[] {
    const ancla = new Date(fechaEjecucion);
    if (Number.isNaN(ancla.getTime())) return [];

    const resultado: Date[] = [];
    let i = 0;
    let fecha = ancla;
    // Límite de vueltas por seguridad (un programado diario muy antiguo).
    while (fecha <= hasta && i < 2000) {
        if (fecha > desde) resultado.push(fecha);
        i++;
        fecha = avanzar(ancla, frecuencia, i);
    }
    return resultado;
}

function avanzar(ancla: Date, frecuencia: FrecuenciaProgramada, pasos: number): Date {
    const f = new Date(ancla);
    switch (frecuencia) {
        case 'DIARIO':
            f.setDate(f.getDate() + pasos);
            return f;
        case 'SEMANAL':
            f.setDate(f.getDate() + 7 * pasos);
            return f;
        case 'ANUAL':
            f.setFullYear(f.getFullYear() + pasos);
            return f;
        default: {
            // Mensual sin desbordar: el día 31 cae el último día de los meses cortos.
            const dia = ancla.getDate();
            const objetivo = new Date(ancla.getFullYear(), ancla.getMonth() + pasos, 1, ancla.getHours(), ancla.getMinutes());
            const ultimoDia = new Date(objetivo.getFullYear(), objetivo.getMonth() + 1, 0).getDate();
            objetivo.setDate(Math.min(dia, ultimoDia));
            return objetivo;
        }
    }
}

export function finDeMes(fecha = new Date()): Date {
    return new Date(fecha.getFullYear(), fecha.getMonth() + 1, 0, 23, 59, 59);
}

export function inicioDeMes(fecha = new Date()): Date {
    return new Date(fecha.getFullYear(), fecha.getMonth(), 1);
}

export function fechaIsoLocal(fecha: Date): string {
    return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`;
}

/**
 * Las categorías "Inversión"/"Inversiones" (compra/venta de acciones) mueven dinero entre cuenta y cartera:
 * no cuentan como gasto en las métricas. Mismo criterio que el dashboard del backend.
 */
export function esCategoriaInversion(nombre: string | null | undefined): boolean {
    return (nombre ?? '').toLowerCase().startsWith('inversi');
}
