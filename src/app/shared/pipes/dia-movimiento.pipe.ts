import { Pipe, PipeTransform } from '@angular/core';

/** 'YYYY-MM-DD' de una fecha de movimiento (ISO con o sin hora), sin pasar por UTC. */
export const claveDia = (fecha: string | Date): string => {
    if (typeof fecha === 'string') return fecha.slice(0, 10);
    return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`;
};

/** ¿Empieza aquí un día nuevo en una lista ordenada por fecha? (para pintar su cabecera). */
export const empiezaDia = (lista: readonly { fecha: string }[], i: number): boolean => i === 0 || claveDia(lista[i - 1].fecha) !== claveDia(lista[i].fecha);

/**
 * Cabecera de día en las listas de movimientos, como en la app del banco: "Hoy", "Ayer", "Lunes 1 dic"
 * (con el año si no es el actual).
 */
@Pipe({ name: 'diaMovimiento', standalone: true })
export class DiaMovimientoPipe implements PipeTransform {
    transform(fecha: string): string {
        const hoy = new Date();
        const ayer = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 1);
        const clave = claveDia(fecha);
        if (clave === claveDia(hoy)) return 'Hoy';
        if (clave === claveDia(ayer)) return 'Ayer';
        const [a, m, d] = clave.split('-').map(Number);
        const dia = new Date(a, m - 1, d);
        const texto = dia.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'short', ...(a !== hoy.getFullYear() && { year: 'numeric' }) });
        return texto.charAt(0).toUpperCase() + texto.slice(1).replace(/\./g, '').replace(/,/g, '');
    }
}
