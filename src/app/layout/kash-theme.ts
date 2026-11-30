/**
 * Ajustes de Kash sobre el preset base (Aura/Lara/Nora): esquinas más redondeadas y controles algo más amplios.
 * Se aplica en app.config y también en app.configurator, que vuelve a montar el preset al arrancar o al cambiarlo.
 */
export const kashThemeOverrides = {
    primitive: {
        borderRadius: { none: '0', xs: '4px', sm: '6px', md: '10px', lg: '14px', xl: '20px' }
    },
    semantic: {
        formField: { borderRadius: '{border.radius.md}', paddingY: '0.6rem' },
        content: { borderRadius: '{border.radius.lg}' },
        overlay: { modal: { borderRadius: '{border.radius.xl}' }, popover: { borderRadius: '{border.radius.lg}' } }
    }
};
