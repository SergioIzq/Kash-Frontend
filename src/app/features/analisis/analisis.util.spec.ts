import { agregarPorMes, categoriasPorMes, claveMes, mesesEntre, porCategoria, rangoAnterior, rangoDePeriodo, restarMeses, sinInversiones, variacion } from './analisis.util';

const mov = (id: string, importe: number, fecha: string, categoriaNombre = 'Super') => ({ id, importe, fecha, conceptoNombre: id, categoriaNombre });

describe('analisis.util', () => {
    it('claveMes toma la fecha tal cual si no trae zona horaria', () => {
        expect(claveMes('2026-10-01T00:00:00')).toBe('2026-10');
        expect(claveMes('2026-10-01')).toBe('2026-10');
    });

    it('claveMes convierte a hora local las fechas con zona (como el pipe date)', () => {
        const local = new Date(2026, 9, 1); // 1 de octubre, medianoche local
        expect(claveMes(local.toISOString())).toBe('2026-10');
    });

    it('restarMeses ajusta al último día cuando el día no existe', () => {
        const d = restarMeses(new Date(2026, 4, 31), 1); // 31 de mayo − 1 mes
        expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2026, 3, 30]);
    });

    it('el año en curso se compara con el mismo tramo del año anterior', () => {
        const hoy = new Date(2026, 11, 1);
        const actual = rangoDePeriodo('anio', hoy);
        const anterior = rangoAnterior(actual);
        expect(anterior.desde).toEqual(new Date(2025, 0, 1));
        expect(anterior.hasta).toEqual(new Date(2025, 11, 1));
    });

    it('6 meses incluye el mes actual y cinco anteriores', () => {
        const r = rangoDePeriodo('6m', new Date(2026, 1, 10));
        expect(mesesEntre(r.desde, r.hasta).map((m) => m.clave)).toEqual(['2025-09', '2025-10', '2025-11', '2025-12', '2026-01', '2026-02']);
    });

    it('excluye las categorías de inversión', () => {
        const lista = [mov('a', 10, '2026-01-02'), mov('b', 99, '2026-01-03', 'Inversiones')];
        expect(sinInversiones(lista).map((m) => m.id)).toEqual(['a']);
    });

    it('agrega por mes con ahorro acumulado', () => {
        const meses = mesesEntre(new Date(2026, 0, 1), new Date(2026, 1, 28));
        const res = agregarPorMes(meses, [mov('g1', 300, '2026-01-05'), mov('g2', 500, '2026-02-05')], [mov('i1', 1000, '2026-01-01'), mov('i2', 400, '2026-02-01')]);
        expect(res.map((m) => [m.ingresos, m.gastos, m.ahorro, m.acumulado])).toEqual([
            [1000, 300, 700, 700],
            [400, 500, -100, 600]
        ]);
    });

    it('ranking por categoría con el total del periodo anterior', () => {
        const res = porCategoria([mov('a', 50, '2026-01-01', 'Ocio'), mov('b', 80, '2026-01-02', 'Super'), mov('c', 20, '2026-01-03', '')], [mov('d', 40, '2025-01-01', 'Super')]);
        expect(res.map((c) => [c.nombre, c.total, c.anterior])).toEqual([
            ['Super', 80, 40],
            ['Ocio', 50, 0],
            ['Sin categoría', 20, 0]
        ]);
    });

    it('lo que no está en el top cae en "otras"', () => {
        const meses = mesesEntre(new Date(2026, 0, 1), new Date(2026, 0, 31));
        const { porCategoria: m, otras } = categoriasPorMes(meses, [mov('a', 5, '2026-01-01', 'Super'), mov('b', 7, '2026-01-02', 'Ropa')], ['Super']);
        expect(m.get('Super')).toEqual([5]);
        expect(otras).toEqual([7]);
    });

    it('variacion es null sin base de comparación', () => {
        expect(variacion(10, 0)).toBeNull();
        expect(variacion(15, 10)).toBeCloseTo(0.5);
    });
});
