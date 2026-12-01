import { GastoProgramado } from '@/core/models/gasto-programado.model';
import { IngresoProgramado } from '@/core/models/ingreso-programado.model';
import { TraspasoProgramado } from '@/core/models/traspaso-programado.model';
import { proyectarSaldos } from './prevision-saldo.util';

const HOY = new Date(2026, 11, 1, 10, 0);
const iso = (d: number) => `2026-12-${String(d).padStart(2, '0')}T09:00:00`;

const gasto = (cuentaId: string, importe: number, dia: number, extra: Partial<GastoProgramado> = {}) =>
    ({ id: `g${dia}`, cuentaId, importe, frecuencia: 'MENSUAL', fechaEjecucion: iso(dia), activo: true, conceptoNombre: `Gasto ${dia}`, ...extra }) as GastoProgramado;
const ingreso = (cuentaId: string, importe: number, dia: number, extra: Partial<IngresoProgramado> = {}) =>
    ({ id: `i${dia}`, cuentaId, importe, frecuencia: 'MENSUAL', fechaEjecucion: iso(dia), activo: true, conceptoNombre: `Ingreso ${dia}`, ...extra }) as IngresoProgramado;

describe('proyectarSaldos', () => {
    it('detecta el primer día en negativo y el mínimo', () => {
        const [c] = proyectarSaldos([{ id: 'a', nombre: 'Nómina', saldo: 500 }], [gasto('a', 800, 5)], [ingreso('a', 1000, 10)], [], 30, HOY);
        expect(c.primerNegativo).toEqual(new Date(2026, 11, 5));
        expect(c.minimo).toBe(-300);
        expect(c.saldoFinal).toBe(700);
        expect(c.serie.length).toBe(31);
    });

    it('ignora los programados inactivos', () => {
        const [c] = proyectarSaldos([{ id: 'a', nombre: 'A', saldo: 100 }], [gasto('a', 800, 5, { activo: false })], [], [], 30, HOY);
        expect(c.primerNegativo).toBeNull();
        expect(c.saldoFinal).toBe(100);
    });

    it('un traspaso resta en origen y suma en destino', () => {
        const t = { id: 't', cuentaOrigenId: 'a', cuentaOrigenNombre: 'A', cuentaDestinoId: 'b', cuentaDestinoNombre: 'B', importe: 200, frecuencia: 'MENSUAL', fechaEjecucion: iso(3), activo: true } as TraspasoProgramado;
        const [a, b] = proyectarSaldos(
            [
                { id: 'a', nombre: 'A', saldo: 1000 },
                { id: 'b', nombre: 'B', saldo: 0 }
            ],
            [],
            [],
            [t],
            30,
            HOY
        );
        expect(a.saldoFinal).toBe(800);
        expect(b.saldoFinal).toBe(200);
    });

    it('calcula el interés de una cuenta remunerada sobre el saldo de ese día', () => {
        const [c] = proyectarSaldos([{ id: 'a', nombre: 'Ahorro', saldo: 12000 }], [], [ingreso('a', 0, 15, { interesAnual: 2 })], [], 30, HOY);
        // 12 000 × 2 % / 12 = 20 €
        expect(c.saldoFinal).toBe(12020);
        expect(c.movimientos[0].tipo).toBe('interes');
    });
});
