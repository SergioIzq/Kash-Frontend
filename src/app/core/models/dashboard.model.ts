export interface DashboardResumen {
    balanceTotal: number;
    ingresosMesActual: number;
    gastosMesActual: number;
    balanceMesActual: number;
    totalCuentas: number;
    cuentas: CuentaResumen[];
    topCategoriasGastos: CategoriaGasto[];
    ultimosMovimientos: MovimientoResumen[];
    comparativaMesAnterior: ComparativaMensual;
    gastoPromedioDiario: number;
    proyeccionGastosFinMes: number;
    diasTranscurridosMes: number;
    diasRestantesMes: number;
    historicoUltimos6Meses: HistoricoMensual[];
    alertas: Alerta[];
}

export interface CuentaResumen {
    id: string;
    nombre: string;
    saldo: number;
}

export interface CategoriaGasto {
    categoriaId: string;
    categoriaNombre: string;
    totalGastado: number;
    cantidadTransacciones: number;
    porcentajeDelTotal: number;
}

export interface MovimientoResumen {
    id: string;
    tipo: string;
    importe: number;
    fecha: string;
    concepto: string;
    categoria: string;
    cuenta: string;
}

export interface ComparativaMensual {
    ingresosMesAnterior: number;
    gastosMesAnterior: number;
    diferenciaIngresos: number;
    diferenciaGastos: number;
    porcentajeCambioIngresos: number;
    porcentajeCambioGastos: number;
}

export interface HistoricoMensual {
    anio: number;
    mes: number;
    mesNombre: string;
    totalIngresos: number;
    totalGastos: number;
    balance: number;
}

export interface Alerta {
    tipo: string; // "info", "warning", "danger", "success"
    titulo: string;
    mensaje: string;
    icono?: string;
}

/** Respuesta de GET /dashboard/completo: todo el dashboard en una petición. */
export interface DashboardCompleto {
    resumen: DashboardResumen;
    /** Ejecuciones de programados activos desde hoy hasta fin de mes o +7 días (las de hoy ya pasadas se filtran en el cliente). */
    programados: MovimientoProgramado[];
    ritmo: RitmoGasto;
    presupuestos: { id: string; categoriaId: string; categoriaNombre: string; importeMensual: number }[];
    /** Gastado en el mes natural por categoría. */
    gastadoMes: { categoriaId: string; categoriaNombre: string; gastado: number }[];
    /** Hasta 3 objetivos sin completar. */
    objetivos: { id: string; nombre: string; importeObjetivo: number; importeAhorrado: number; cuentaNombre?: string | null }[];
    /** Gastos del mes hasta hoy agrupados por categoría y etiquetas. */
    gastosCategoria: GastoCategoriaEtiquetas[];
    /** Saldo previsto de cada cuenta en los próximos 30 días. */
    prevision: PrevisionCuenta[];
}

/** Programados en su fecha más el gasto habitual no programado repartido por día (ver PrevisionSaldo en el backend). */
export interface PrevisionCuenta {
    cuentaId: string;
    nombre: string;
    saldoActual: number;
    saldoPrevisto: number;
    saldoMinimo: number;
    fechaMinimo: string;
    /** Primer día en negativo; null si no llega a pasar. */
    fechaNegativo: string | null;
    entradas: number;
    salidas: number;
    gastoVariable: number;
}

export interface MovimientoProgramado {
    fecha: string;
    tipo: 'gasto' | 'ingreso';
    concepto: string;
    importe: number;
    inversion: boolean;
}

export interface RitmoGasto {
    totalMes: number;
    mediaMismoPeriodo: number;
    variacion: number | null;
    subidas: { categoriaNombre: string; actual: number; media: number; variacion: number }[];
}

export interface GastoCategoriaEtiquetas {
    categoriaNombre: string;
    /** Separadas por comas, o vacío. */
    etiquetas: string;
    total: number;
    n: number;
}
