export type Frecuencia = 'DIARIO' | 'SEMANAL' | 'MENSUAL' | 'ANUAL';

export interface IngresoProgramado {
    id: string;
    importe: number;
    /** Cuenta vinculada al banco: reconoce el recibo aunque el importe varíe hasta ± margenImporte %. */
    importeVariable?: boolean;
    margenImporte?: number | null;
    /** Cuenta remunerada: % anual sobre el saldo de la cuenta; el importe se calcula en cada ejecución. */
    interesAnual?: number | null;
    frecuencia: Frecuencia;
    fechaEjecucion: string;
    activo: boolean;
    descripcion?: string | null;
    conceptoId: string;
    conceptoNombre: string;
    categoriaId: string;
    categoriaNombre: string;
    clienteId?: string | null;
    clienteNombre: string | null;
    personaId?: string | null;
    personaNombre: string | null;
    cuentaId: string;
    cuentaNombre: string;
    formaPagoId: string;
    formaPagoNombre: string;
    usuarioId: string;
    hangfireJobId?: string;
}

export interface IngresoProgramadoCreate {
    importe: number;
    /** Cuenta vinculada al banco: reconoce el recibo aunque el importe varíe hasta ± margenImporte %. */
    importeVariable?: boolean;
    margenImporte?: number | null;
    interesAnual?: number | null;
    frecuencia: Frecuencia;
    fechaEjecucion: string;
    activo: boolean;
    descripcion?: string;
    conceptoId: string;
    categoriaId: string;
    clienteId: string;
    personaId: string;
    cuentaId: string;
    formaPagoId: string;
}
