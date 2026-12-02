/**
 * Vibración corta para confirmar una acción táctil, como en las apps nativas.
 * Solo existe en Android (Chrome/Edge/Firefox); Safari en iOS no expone la Vibration API y se ignora sin error.
 */
export type TipoHaptic = 'ligero' | 'exito' | 'aviso' | 'error';

const PATRONES: Record<TipoHaptic, number | number[]> = {
    ligero: 8,
    exito: 12,
    aviso: [10, 60, 10],
    error: [20, 50, 20, 50, 20]
};

export function haptic(tipo: TipoHaptic = 'ligero'): void {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    if (!matchMedia('(pointer: coarse)').matches) return;
    try {
        navigator.vibrate(PATRONES[tipo]);
    } catch {
        // Algunos navegadores lo bloquean hasta que el usuario interactúa con la página.
    }
}
