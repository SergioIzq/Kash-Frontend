import { TestBed } from '@angular/core/testing';
import { DashboardPreferenciasService, KPIS, PANELES } from './dashboard-preferencias.service';

const CLAVE = 'kash_dashboard_preferencias';

describe('DashboardPreferenciasService', () => {
    beforeEach(() => localStorage.removeItem(CLAVE));
    afterEach(() => localStorage.removeItem(CLAVE));

    const crear = () => {
        TestBed.resetTestingModule();
        return TestBed.inject(DashboardPreferenciasService);
    };

    it('por defecto muestra todo en el orden definido', () => {
        const s = crear();
        expect(s.kpisVisibles()).toEqual(KPIS.map((k) => k.id));
        expect(s.panelesVisibles()).toEqual(PANELES.map((p) => p.id));
        expect(s.personalizado()).toBeFalse();
    });

    it('ocultar, reordenar y guardar', () => {
        const s = crear();
        s.alternar('kpis', 'colchon');
        s.mover('paneles', 0, 2);
        expect(s.kpisVisibles()).not.toContain('colchon');
        expect(s.panelesVisibles().slice(0, 3)).toEqual(['presupuestos', 'proximos', 'alertas']);
        expect(s.personalizado()).toBeTrue();
        // Persiste: otra instancia lee lo mismo.
        const otra = crear();
        expect(otra.kpisVisibles()).not.toContain('colchon');
        expect(otra.panelesVisibles()[2]).toBe('alertas');
    });

    it('mover fuera de rango no cambia nada', () => {
        const s = crear();
        s.mover('kpis', 0, -1);
        s.mover('kpis', 4, 5);
        expect(s.kpisVisibles()).toEqual(KPIS.map((k) => k.id));
    });

    it('restablecer vuelve al orden por defecto', () => {
        const s = crear();
        s.alternar('paneles', 'tendencia');
        s.restablecer();
        expect(s.panelesVisibles()).toEqual(PANELES.map((p) => p.id));
        expect(s.personalizado()).toBeFalse();
    });

    it('descarta widgets que ya no existen y añade los nuevos al final', () => {
        localStorage.setItem(CLAVE, JSON.stringify({ kpis: [{ id: 'patrimonio', visible: true }, { id: 'viejo', visible: true }], paneles: [{ id: 'cuentas', visible: false }] }));
        const s = crear();
        expect(s.kpis()[0].id).toBe('patrimonio');
        expect(s.kpis().map((k) => k.id)).not.toContain('viejo' as never);
        expect(s.kpis().length).toBe(KPIS.length);
        expect(s.paneles()[0]).toEqual({ id: 'cuentas', visible: false });
        expect(s.paneles().length).toBe(PANELES.length);
    });

    it('con datos corruptos usa los valores por defecto', () => {
        localStorage.setItem(CLAVE, '{no es json');
        expect(crear().kpisVisibles().length).toBe(KPIS.length);
    });
});
