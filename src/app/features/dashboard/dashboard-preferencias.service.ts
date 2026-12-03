import { Injectable, computed, signal } from '@angular/core';

export type IdKpi = 'margen' | 'ritmo' | 'tasa' | 'colchon' | 'patrimonio';
export type IdPanel = 'alertas' | 'presupuestos' | 'proximos' | 'prevision' | 'objetivos' | 'tendencia' | 'categorias' | 'cuentas';

export interface Widget<T extends string> {
    id: T;
    nombre: string;
    descripcion: string;
    icono: string;
}

export interface WidgetPanel extends Widget<IdPanel> {
    /** Columnas que ocupa en pantallas grandes (de 3). */
    ancho: 1 | 2 | 3;
}

interface Preferencia<T extends string> {
    id: T;
    visible: boolean;
}

interface Preferencias {
    kpis: Preferencia<IdKpi>[];
    paneles: Preferencia<IdPanel>[];
}

export const KPIS: Widget<IdKpi>[] = [
    { id: 'margen', nombre: 'Margen del mes', descripcion: 'Lo que te queda este mes contando lo programado', icono: 'pi pi-wallet' },
    { id: 'ritmo', nombre: 'Ritmo de gasto', descripcion: 'Gasto del mes frente a tu media', icono: 'pi pi-gauge' },
    { id: 'tasa', nombre: 'Tasa de ahorro', descripcion: 'Qué parte de lo que ingresas ahorras', icono: 'pi pi-percentage' },
    { id: 'colchon', nombre: 'Colchón', descripcion: 'Meses de gasto que cubre tu saldo', icono: 'pi pi-shield' },
    { id: 'patrimonio', nombre: 'Patrimonio neto', descripcion: 'Cuentas más inversiones', icono: 'pi pi-building-columns' }
];

export const PANELES: WidgetPanel[] = [
    { id: 'alertas', nombre: 'Alertas', descripcion: 'Avisos importantes del mes', icono: 'pi pi-exclamation-circle', ancho: 3 },
    { id: 'presupuestos', nombre: 'Presupuestos en riesgo', descripcion: 'Categorías cerca o por encima del límite', icono: 'pi pi-chart-bar', ancho: 1 },
    { id: 'proximos', nombre: 'Próximos 7 días', descripcion: 'Cargos e ingresos programados', icono: 'pi pi-calendar-clock', ancho: 1 },
    { id: 'prevision', nombre: 'Saldo en 30 días', descripcion: 'Previsión de cada cuenta con lo programado y tu gasto habitual', icono: 'pi pi-chart-scatter', ancho: 1 },
    { id: 'objetivos', nombre: 'Objetivos de ahorro', descripcion: 'Progreso de tus metas', icono: 'pi pi-flag', ancho: 1 },
    { id: 'tendencia', nombre: 'Últimos 6 meses', descripcion: 'Ingresos, gastos y tasa de ahorro', icono: 'pi pi-chart-line', ancho: 3 },
    { id: 'categorias', nombre: 'Gasto por categoría', descripcion: 'Con filtro de periodo y etiquetas', icono: 'pi pi-th-large', ancho: 2 },
    { id: 'cuentas', nombre: 'Cuentas', descripcion: 'Saldo de cada cuenta', icono: 'pi pi-credit-card', ancho: 1 }
];

const CLAVE = 'kash_dashboard_preferencias';

function porDefecto(): Preferencias {
    return { kpis: KPIS.map((k) => ({ id: k.id, visible: true })), paneles: PANELES.map((p) => ({ id: p.id, visible: true })) };
}

/** Une lo guardado con los widgets actuales: descarta los que ya no existen y añade al final los nuevos. */
function fusionar<T extends string>(guardado: Preferencia<T>[] | undefined, existentes: { id: T }[]): Preferencia<T>[] {
    const validos = new Set(existentes.map((e) => e.id));
    const lista = (guardado ?? []).filter((p) => validos.has(p.id));
    const vistos = new Set(lista.map((p) => p.id));
    return [...lista, ...existentes.filter((e) => !vistos.has(e.id)).map((e) => ({ id: e.id, visible: true }))];
}

function leer(): Preferencias {
    try {
        const datos = JSON.parse(localStorage.getItem(CLAVE) ?? 'null') as Partial<Preferencias> | null;
        if (!datos) return porDefecto();
        return { kpis: fusionar(datos.kpis, KPIS), paneles: fusionar(datos.paneles, PANELES) };
    } catch {
        return porDefecto();
    }
}

/**
 * Qué indicadores y paneles muestra el dashboard y en qué orden. Es una preferencia de vista de este
 * navegador, así que se guarda en localStorage (si no se puede, dura lo que la visita).
 */
@Injectable({ providedIn: 'root' })
export class DashboardPreferenciasService {
    private readonly estado = signal<Preferencias>(leer());

    readonly kpis = computed(() => this.estado().kpis);
    readonly paneles = computed(() => this.estado().paneles);
    readonly kpisVisibles = computed(() => this.estado().kpis.filter((k) => k.visible).map((k) => k.id));
    readonly panelesVisibles = computed(() => this.estado().paneles.filter((p) => p.visible).map((p) => p.id));
    readonly personalizado = computed(() => JSON.stringify(this.estado()) !== JSON.stringify(porDefecto()));

    alternar(tipo: keyof Preferencias, id: string): void {
        this.actualizar(tipo, (lista) => lista.map((p) => (p.id === id ? { ...p, visible: !p.visible } : p)));
    }

    mover(tipo: keyof Preferencias, desde: number, hasta: number): void {
        this.actualizar(tipo, (lista) => {
            if (hasta < 0 || hasta >= lista.length || desde === hasta) return lista;
            const copia = [...lista];
            const [item] = copia.splice(desde, 1);
            copia.splice(hasta, 0, item);
            return copia;
        });
    }

    restablecer(): void {
        this.guardar(porDefecto());
    }

    private actualizar(tipo: keyof Preferencias, cambio: (lista: Preferencia<string>[]) => Preferencia<string>[]): void {
        const actual = this.estado();
        this.guardar({ ...actual, [tipo]: cambio(actual[tipo] as Preferencia<string>[]) } as Preferencias);
    }

    private guardar(p: Preferencias): void {
        this.estado.set(p);
        try {
            localStorage.setItem(CLAVE, JSON.stringify(p));
        } catch {
            // Sin almacenamiento: los cambios duran lo que la visita.
        }
    }
}
