import { mesesEntre, rangoComparacion, rangoPersonalizado } from './analisis.util';
import { aExcel, agrupar, claveComercio, coeficienteVariacion, conceptosFijos, diasSinGasto, fechaLocal, fijoVariablePorMes, gastoPorDiaSemana, gastoPorTramoMes, mediana, pendienteRelativa, puntosSparkline } from './analisis-metricas.util';

const mov = (id: string, importe: number, fecha: string, extra: Record<string, unknown> = {}) => ({ id, importe, fecha, conceptoNombre: id, categoriaNombre: 'Cat', ...extra });

describe('analisis-metricas.util', () => {
    it('mediana y coeficiente de variación', () => {
        expect(mediana([5, 1, 3])).toBe(3);
        expect(mediana([1, 2, 3, 4])).toBe(2.5);
        expect(coeficienteVariacion([10, 10, 10])).toBe(0);
        expect(coeficienteVariacion([5])).toBeNull();
    });

    it('pendiente relativa positiva para una serie creciente', () => {
        expect(pendienteRelativa([100, 110, 120, 130])!).toBeGreaterThan(0);
        expect(pendienteRelativa([100, 100, 100])).toBe(0);
        expect(pendienteRelativa([1, 2])).toBeNull();
    });

    it('detecta como fijo un recibo mensual estable y no las compras sueltas', () => {
        const gastos = [
            mov('alquiler', 850, '2026-07-01', { conceptoId: 'alq' }),
            mov('alquiler', 850, '2026-08-01', { conceptoId: 'alq' }),
            mov('alquiler', 850, '2026-09-01', { conceptoId: 'alq' }),
            mov('alquiler', 850, '2026-10-01', { conceptoId: 'alq' }),
            mov('super', 40, '2026-07-03', { conceptoId: 'sup' }),
            mov('super', 90, '2026-07-10', { conceptoId: 'sup' }),
            mov('super', 25, '2026-08-03', { conceptoId: 'sup' }),
            mov('super', 70, '2026-09-04', { conceptoId: 'sup' })
        ];
        const fijos = conceptosFijos(gastos, 4);
        expect([...fijos]).toEqual(['alq']);
        const { fijo, variable } = fijoVariablePorMes(mesesEntre(new Date(2026, 6, 1), new Date(2026, 9, 31)), gastos, fijos);
        expect(fijo).toEqual([850, 850, 850, 850]);
        expect(variable).toEqual([130, 25, 70, 0]);
    });

    it('gasto medio por día de la semana divide entre las veces que cae ese día', () => {
        // 1-14 de diciembre de 2026: dos lunes (7 y 14 no: 1 dic 2026 es martes).
        const desde = new Date(2026, 11, 1);
        const hasta = new Date(2026, 11, 14);
        const medias = gastoPorDiaSemana([mov('a', 30, '2026-12-01'), mov('b', 10, '2026-12-08')], desde, hasta);
        expect(medias[1]).toBe(20); // martes: (30 + 10) / 2
        expect(medias[0]).toBe(0);
    });

    it('tramos del mes y días sin gasto', () => {
        const gastos = [mov('a', 10, '2026-12-02'), mov('b', 20, '2026-12-15'), mov('c', 30, '2026-12-28'), mov('d', 5, '2026-12-02')];
        expect(gastoPorTramoMes(gastos)).toEqual([15, 20, 30]);
        expect(diasSinGasto(gastos, new Date(2026, 11, 1), new Date(2026, 11, 31))).toBe(28);
    });

    it('agrupa por comercio con ticket medio y total anterior', () => {
        const res = agrupar([mov('x', 10, '2026-12-01', { proveedorNombre: 'Mercadona' }), mov('y', 30, '2026-12-02', { proveedorNombre: 'Mercadona' })], [mov('z', 25, '2026-11-01', { proveedorNombre: 'Mercadona' })], claveComercio);
        expect(res[0]).toEqual({ nombre: 'Mercadona', total: 40, n: 2, ticketMedio: 20, anterior: 25 });
    });

    it('fechaLocal respeta la zona horaria', () => {
        expect(fechaLocal('2026-10-01T00:00:00')).toEqual(new Date(2026, 9, 1));
        expect(fechaLocal(new Date(2026, 9, 1).toISOString())).toEqual(new Date(2026, 9, 1));
    });

    it('comparación con el mismo tramo del año anterior y rango libre', () => {
        const r = rangoPersonalizado(new Date(2026, 10, 10), new Date(2026, 10, 19));
        const ant = rangoComparacion(r, 'anterior', true);
        expect(ant.desde).toEqual(new Date(2026, 9, 31));
        expect(ant.hasta).toEqual(new Date(2026, 10, 9));
        const anio = rangoComparacion(r, 'anioAnterior', true);
        expect(anio.desde).toEqual(new Date(2025, 10, 10));
    });

    it('sparkline', () => {
        expect(puntosSparkline([0, 10], 100, 20)).toBe('0.0,20.0 100.0,0.0');
    });

    it('Excel con cabecera, valores y formatos', async () => {
        const blob = await aExcel('Hoja', [{ titulo: 'a' }, { titulo: 'b', formato: 'euros' }, { titulo: 'c', formato: 'porcentaje' }], [['x;y', 1.5, 0.25]]);
        const { Workbook } = await import('exceljs');
        const libro = new Workbook();
        await libro.xlsx.load(await blob.arrayBuffer());
        const ws = libro.getWorksheet('Hoja')!;
        expect(ws.getCell('A1').value).toBe('a');
        expect(ws.getCell('A2').value).toBe('x;y');
        expect(ws.getCell('B2').value).toBe(1.5);
        expect(ws.getCell('B2').numFmt).toContain('€');
        expect(ws.getCell('C2').value).toBe(0.25);
        expect(ws.getCell('C2').numFmt).toBe('0.0%');
    });
});
