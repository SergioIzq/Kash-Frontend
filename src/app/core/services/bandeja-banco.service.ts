import { Injectable, computed, inject, signal } from '@angular/core';
import { BancaService, ConexionBancaria, MovimientoBancoPendiente, MovimientoBancoResumen } from '@/core/services/api/banca.service';
import { esCategoriaInversion, fechaIsoLocal } from '@/shared/utils/prevision.util';

const VIGENCIA_MS = 60_000;

export interface TotalesProvisionales {
    gastos: number;
    ingresos: number;
    /** Movimientos que se han sumado. */
    n: number;
    /** Gastos por nombre de categoría propuesta (en minúsculas). */
    gastosPorCategoria: Map<string, number>;
}

/**
 * Estado de la conexión con el banco que comparten menú, dashboard, presupuestos y listados:
 * lo que hay por revisar (que cuenta ya como provisional), lo emparejado y creado solo, lo que el
 * banco ha confirmado y lo apuntado a mano que no aparece. Se recarga como mucho una vez por minuto.
 */
@Injectable({ providedIn: 'root' })
export class BandejaBancoService {
    private readonly banca = inject(BancaService);

    /** Hay alguna cuenta vinculada; si no, nada de esto se enseña. */
    readonly conectado = signal(false);
    readonly ultimaLectura = signal<Date | null>(null);
    readonly pendientes = signal<MovimientoBancoPendiente[]>([]);
    /** Emparejados durante esta sesión (cada carga solo devuelve los nuevos). */
    readonly emparejados = signal<MovimientoBancoResumen[]>([]);
    readonly automaticos = signal<MovimientoBancoResumen[]>([]);
    readonly sinConfirmar = signal<MovimientoBancoResumen[]>([]);
    readonly confirmados = signal<Set<string>>(new Set());

    readonly porRevisar = computed(() => this.pendientes().length);
    /** Lo que ya cuenta en los números: sin posibles duplicados ni (probables) traspasos entre tus cuentas. */
    readonly provisionales = computed(() => this.pendientes().filter((p) => !p.esDuplicado && !p.traspasoConId && !p.traspasoCuentaId));

    private carga: Promise<void> | null = null;
    private vigenteHasta = 0;

    cargar(forzar = false): Promise<void> {
        if (!forzar && this.carga && Date.now() < this.vigenteHasta) return this.carga;
        this.vigenteHasta = Date.now() + VIGENCIA_MS;
        this.carga = this.recargar();
        return this.carga;
    }

    /** Gastos e ingresos provisionales con fecha entre desde y hasta (ambas incluidas). */
    totales(desde: Date, hasta: Date): TotalesProvisionales {
        const d = fechaIsoLocal(desde);
        const h = fechaIsoLocal(hasta);
        const totales: TotalesProvisionales = { gastos: 0, ingresos: 0, n: 0, gastosPorCategoria: new Map() };
        for (const p of this.provisionales()) {
            const dia = p.fecha.slice(0, 10);
            if (dia < d || dia > h) continue;
            // Comprar o vender inversiones mueve dinero entre cuenta y cartera: no es gasto ni ingreso (como en el dashboard).
            if (esCategoriaInversion(p.categoriaNombre)) continue;
            totales.n++;
            if (p.tipo === 'ingreso') {
                totales.ingresos += p.importe;
            } else {
                totales.gastos += p.importe;
                const clave = (p.categoriaNombre || '').toLowerCase();
                totales.gastosPorCategoria.set(clave, (totales.gastosPorCategoria.get(clave) ?? 0) + p.importe);
            }
        }
        return totales;
    }

    private async recargar(): Promise<void> {
        const conexiones: ConexionBancaria[] = await this.banca.conexiones().catch(() => []);
        const vinculado = conexiones.some((c) => c.cuentas.some((cb) => !!cb.cuentaKashId));
        this.conectado.set(vinculado);
        if (!vinculado) {
            this.pendientes.set([]);
            this.automaticos.set([]);
            this.sinConfirmar.set([]);
            this.confirmados.set(new Set());
            this.ultimaLectura.set(null);
            return;
        }

        const lecturas = conexiones.map((c) => c.ultimaSincronizacion).filter((f): f is string => !!f).map((f) => new Date(f).getTime());
        this.ultimaLectura.set(lecturas.length ? new Date(Math.max(...lecturas)) : null);

        // Primero se saca de la bandeja lo que ya estaba apuntado; luego se lee el resto.
        const nuevos = await this.banca.emparejar().catch(() => [] as MovimientoBancoResumen[]);
        if (nuevos.length) this.emparejados.update((e) => [...nuevos, ...e]);

        const [pendientes, automaticos, sinConfirmar, confirmados] = await Promise.all([
            this.banca.pendientes().catch(() => [] as MovimientoBancoPendiente[]),
            this.banca.automaticos().catch(() => [] as MovimientoBancoResumen[]),
            this.banca.sinConfirmar().catch(() => [] as MovimientoBancoResumen[]),
            this.banca.confirmados().catch(() => [] as string[])
        ]);
        this.pendientes.set(pendientes);
        this.automaticos.set(automaticos);
        this.sinConfirmar.set(sinConfirmar);
        this.confirmados.set(new Set(confirmados));
    }
}

/** "hace 5 min", "hace 3 h", "hace 2 días" o "aún no" si nunca se ha leído. */
export function haceCuanto(fecha: Date | null): string {
    if (!fecha) return 'aún no';
    const minutos = Math.max(0, Math.round((Date.now() - fecha.getTime()) / 60_000));
    if (minutos < 1) return 'ahora mismo';
    if (minutos < 60) return `hace ${minutos} min`;
    const horas = Math.round(minutos / 60);
    if (horas < 24) return `hace ${horas} h`;
    const dias = Math.round(horas / 24);
    return `hace ${dias} día${dias === 1 ? '' : 's'}`;
}
