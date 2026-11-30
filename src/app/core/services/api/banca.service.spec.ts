import { TestBed, fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { BancaService, SincronizacionBancaria } from './banca.service';
import { environment } from '../../../../environments/environment';

describe('BancaService sincronización', () => {
    let service: BancaService;
    let http: HttpTestingController;
    const api = `${environment.apiUrl}/banca/conexiones/conexion-1`;

    const estado = (value: Partial<SincronizacionBancaria>): SincronizacionBancaria => ({
        estado: 'pendiente',
        iniciadaEn: '2026-11-30T12:00:00Z',
        finalizadaEn: null,
        nuevos: 0,
        error: null,
        ...value
    });

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [provideHttpClient(), provideHttpClientTesting()]
        });
        service = TestBed.inject(BancaService);
        http = TestBed.inject(HttpTestingController);
    });

    afterEach(() => http.verify());

    it('acepta el estado inicial de la respuesta 202 del POST', async () => {
        const respuesta = service.sincronizar('conexion-1');
        const request = http.expectOne(`${api}/sincronizar`);

        expect(request.request.method).toBe('POST');
        request.flush(
            { value: estado({ estado: 'pendiente' }), isSuccess: true, isFailure: false, error: null },
            { status: 202, statusText: 'Accepted' }
        );

        expect(await respuesta).toEqual(estado({ estado: 'pendiente' }));
    });

    it('consulta periódicamente hasta recibir un estado terminal', fakeAsync(() => {
        const recibidos: SincronizacionBancaria[] = [];
        let completado = false;
        service.vigilarSincronizacion('conexion-1').subscribe({
            next: (value) => recibidos.push(value),
            complete: () => (completado = true)
        });

        tick(2500);
        http.expectOne(`${api}/sincronizacion`).flush({
            value: estado({ estado: 'en_curso' }),
            isSuccess: true,
            isFailure: false,
            error: null
        });
        flushMicrotasks();

        tick(2500);
        http.expectOne(`${api}/sincronizacion`).flush({
            value: estado({ estado: 'completada', finalizadaEn: '2026-11-30T12:00:05Z', nuevos: 3 }),
            isSuccess: true,
            isFailure: false,
            error: null
        });
        flushMicrotasks();

        expect(recibidos.map((item) => item.estado)).toEqual(['en_curso', 'completada']);
        expect(recibidos[1].nuevos).toBe(3);
        expect(completado).toBeTrue();
    }));

    it('pausa el sondeo automático después de dos minutos si el backend sigue en curso', fakeAsync(() => {
        let completado = false;
        service.vigilarSincronizacion('conexion-1').subscribe({ complete: () => (completado = true) });

        for (let consulta = 0; consulta < 47; consulta++) {
            tick(2500);
            http.expectOne(`${api}/sincronizacion`).flush({
                value: estado({ estado: 'en_curso' }),
                isSuccess: true,
                isFailure: false,
                error: null
            });
            flushMicrotasks();
        }

        tick(2499);
        expect(completado).toBeFalse();
        tick(1);
        expect(completado).toBeTrue();
        tick(5000);
        http.expectNone(`${api}/sincronizacion`);
    }));
});
