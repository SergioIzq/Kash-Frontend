import { Injectable, signal } from '@angular/core';

export interface Atajo {
    /** Teclas tal como se muestran: ['G', 'D'] es una secuencia (G y después D). */
    teclas: string[];
    descripcion: string;
    /** Destino al que lleva (atajos de navegación). */
    ruta?: string;
}

export interface GrupoAtajos {
    titulo: string;
    atajos: Atajo[];
}

/** Navegación con G + tecla: la tecla es la segunda de la secuencia. */
export const NAVEGACION: Record<string, { ruta: string; nombre: string }> = {
    d: { ruta: '/', nombre: 'Dashboard' },
    g: { ruta: '/gastos', nombre: 'Gastos' },
    i: { ruta: '/ingresos', nombre: 'Ingresos' },
    t: { ruta: '/traspasos', nombre: 'Traspasos' },
    c: { ruta: '/cuentas', nombre: 'Cuentas' },
    p: { ruta: '/presupuestos', nombre: 'Presupuestos' },
    o: { ruta: '/objetivos', nombre: 'Objetivos de ahorro' },
    a: { ruta: '/analisis', nombre: 'Análisis' },
    r: { ruta: '/resumen-mensual', nombre: 'Resumen del mes' },
    b: { ruta: '/movimientos/banco', nombre: 'Nuevos del banco' },
    s: { ruta: '/gastos-programados', nombre: 'Gastos programados' }
};

/** Lo que muestra la ayuda (tecla ?). Se mantiene junto a NAVEGACION para que no se desincronicen. */
export const GRUPOS_ATAJOS: GrupoAtajos[] = [
    {
        titulo: 'General',
        atajos: [
            { teclas: ['?'], descripcion: 'Mostrar esta ayuda' },
            { teclas: ['/'], descripcion: 'Buscar (también Ctrl + K)' },
            { teclas: ['O'], descripcion: 'Ocultar o mostrar los importes' },
            { teclas: ['Esc'], descripcion: 'Cerrar el panel o diálogo abierto' }
        ]
    },
    {
        titulo: 'Crear',
        atajos: [
            { teclas: ['N'], descripcion: 'Nuevo gasto (en Ingresos o Traspasos, uno de esa pantalla)' },
            { teclas: ['I'], descripcion: 'Nuevo ingreso' },
            { teclas: ['Ctrl', 'Enter'], descripcion: 'Guardar el formulario abierto' }
        ]
    },
    {
        titulo: 'Ir a…',
        atajos: Object.entries(NAVEGACION).map(([tecla, { ruta, nombre }]) => ({ teclas: ['G', tecla.toUpperCase()], descripcion: nombre, ruta }))
    }
];

/** Hay un diálogo, panel lateral o confirmación delante: los atajos de teclado no deben actuar detrás. */
export function hayDialogoAbierto(): boolean {
    return document.querySelector('.p-dialog-mask, .p-drawer-mask, .p-overlay-mask') !== null;
}

/** Estado compartido de los atajos de teclado (la ayuda se puede abrir también desde la página de Ayuda). */
@Injectable({ providedIn: 'root' })
export class AtajosService {
    readonly ayudaVisible = signal(false);

    mostrarAyuda(): void {
        this.ayudaVisible.set(true);
    }
}
