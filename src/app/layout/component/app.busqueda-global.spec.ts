import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AppBusquedaGlobal } from './app.busqueda-global';

describe('AppBusquedaGlobal: abrir con el teclado', () => {
    let fixture: ComponentFixture<AppBusquedaGlobal>;
    let añadidos: HTMLElement[];

    const añadir = <K extends keyof HTMLElementTagNameMap>(etiqueta: K, clase = ''): HTMLElementTagNameMap[K] => {
        const el = document.createElement(etiqueta);
        el.className = clase;
        document.body.appendChild(el);
        añadidos.push(el);
        return el;
    };
    const pulsar = (init: KeyboardEventInit, desde: HTMLElement = document.body): KeyboardEvent => {
        const evento = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true });
        desde.dispatchEvent(evento);
        return evento;
    };
    const abierto = () => fixture.componentInstance.visible;

    beforeEach(() => {
        añadidos = [];
        TestBed.configureTestingModule({ imports: [AppBusquedaGlobal], providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
        fixture = TestBed.createComponent(AppBusquedaGlobal);
    });

    afterEach(() => añadidos.forEach((el) => el.remove()));

    it('abre con / fuera de un campo', () => {
        expect(pulsar({ key: '/' }).defaultPrevented).toBeTrue();
        expect(abierto()).toBeTrue();
    });

    it('deja escribir / en un campo', () => {
        expect(pulsar({ key: '/' }, añadir('input')).defaultPrevented).toBeFalse();
        expect(abierto()).toBeFalse();
    });

    it('abre con Ctrl+K y Cmd+K también desde un campo de la página', () => {
        pulsar({ key: 'k', ctrlKey: true }, añadir('input'));
        expect(abierto()).toBeTrue();
        fixture.componentInstance.visible = false;
        pulsar({ key: 'k', metaKey: true });
        expect(abierto()).toBeTrue();
    });

    for (const mascara of ['p-dialog-mask', 'p-drawer-mask']) {
        it(`no abre con .${mascara} delante, y Ctrl+K no pasa al navegador`, () => {
            const campo = añadir('div', mascara).appendChild(document.createElement('input'));
            pulsar({ key: '/' });
            expect(pulsar({ key: 'k', ctrlKey: true }, campo).defaultPrevented).toBeTrue();
            expect(abierto()).toBeFalse();
        });
    }

    it('ignora otras teclas', () => {
        expect(pulsar({ key: 'k' }).defaultPrevented).toBeFalse();
        expect(abierto()).toBeFalse();
    });
});
