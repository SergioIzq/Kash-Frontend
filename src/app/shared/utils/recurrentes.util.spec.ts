import { Gasto } from '@/core/models';
import { GastoProgramado } from '@/core/models/gasto-programado.model';
import { detectarSubidasPrecio } from './recurrentes.util';

const HOY = new Date(2026, 11, 10);
const g = (conceptoId: string, importe: number, fecha: string) => ({ id: `${conceptoId}-${fecha}`, conceptoId, conceptoNombre: conceptoId, importe, fecha, categoriaId: 'c', categoriaNombre: 'Suscripciones' }) as Gasto;

describe('detectarSubidasPrecio', () => {
    it('detecta una suscripción que sube tras varios meses estables', () => {
        const gastos = [g('netflix', 12.99, '2026-08-05'), g('netflix', 12.99, '2026-09-05'), g('netflix', 12.99, '2026-10-05'), g('netflix', 13.99, '2026-11-05')];
        const [s] = detectarSubidasPrecio(gastos, [], HOY);
        expect(s.importeAnterior).toBe(12.99);
        expect(s.importeNuevo).toBe(13.99);
        expect(s.clave).toBe('netflix:13.99');
    });

    it('no avisa si el importe ya variaba antes (no es un recibo fijo)', () => {
        const gastos = [g('luz', 40, '2026-08-05'), g('luz', 55, '2026-09-05'), g('luz', 48, '2026-10-05'), g('luz', 60, '2026-11-05')];
        expect(detectarSubidasPrecio(gastos, [], HOY)).toEqual([]);
    });

    it('no avisa por compras frecuentes (varias al mes)', () => {
        const gastos = [g('cafe', 2, '2026-10-01'), g('cafe', 2, '2026-10-02'), g('cafe', 2, '2026-10-03'), g('cafe', 2, '2026-11-01'), g('cafe', 3, '2026-11-02')];
        expect(detectarSubidasPrecio(gastos, [], HOY)).toEqual([]);
    });

    it('no avisa de subidas antiguas', () => {
        const gastos = [g('gym', 30, '2026-03-01'), g('gym', 30, '2026-04-01'), g('gym', 35, '2026-05-01')];
        expect(detectarSubidasPrecio(gastos, [], HOY)).toEqual([]);
    });

    it('enlaza el gasto programado del mismo concepto', () => {
        const gastos = [g('spotify', 10.99, '2026-09-01'), g('spotify', 10.99, '2026-10-01'), g('spotify', 11.99, '2026-11-01')];
        const programado = { id: 'p1', conceptoId: 'spotify', importe: 10.99, activo: true } as GastoProgramado;
        const [s] = detectarSubidasPrecio(gastos, [programado], HOY);
        expect(s.programadoId).toBe('p1');
        expect(s.programadoImporte).toBe(10.99);
    });
});
