import { hayDialogoAbierto } from './atajos.service';

describe('hayDialogoAbierto', () => {
    it('es falso sin nada delante', () => {
        expect(hayDialogoAbierto()).toBeFalse();
    });

    for (const clase of ['p-dialog-mask', 'p-drawer-mask', 'p-overlay-mask']) {
        it(`detecta .${clase}`, () => {
            const mascara = document.createElement('div');
            mascara.className = clase;
            document.body.appendChild(mascara);
            try {
                expect(hayDialogoAbierto()).toBeTrue();
            } finally {
                mascara.remove();
            }
        });
    }
});
