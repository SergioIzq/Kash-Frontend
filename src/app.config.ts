import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, isDevMode, LOCALE_ID } from '@angular/core';
import { provideRouter, withEnabledBlockingInitialNavigation, withInMemoryScrolling, withPreloading, PreloadAllModules, withViewTransitions, TitleStrategy } from '@angular/router';
import { SeoTitleStrategy } from './app/core/seo/seo-title.strategy';
import Aura from '@primeuix/themes/aura';
import { definePreset } from '@primeuix/themes';
import { kashThemeOverrides } from './app/layout/kash-theme';
import { ConfirmationService, MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';
import { NGX_CRUD_UI_TEXT } from '@sergioizq/ngx-crud-ui';
import { appRoutes } from './app.routes';
import { authInterceptor } from './app/core/interceptors/auth.interceptor';
import { errorInterceptor } from './app/core/interceptors/error.interceptor';
import { loadingInterceptor } from './app/core/interceptors/loading.interceptor';
import { invalidarCacheInterceptor } from './app/core/interceptors/invalidar-cache.interceptor';
import { provideServiceWorker } from '@angular/service-worker';
import { registerLocaleData } from '@angular/common';
import localeEs from '@angular/common/locales/es';

registerLocaleData(localeEs);

const KashPreset = definePreset(Aura, kashThemeOverrides);

const overlayMotion = { safe: true, duration: { enter: 160, leave: 120 } };

export const appConfig: ApplicationConfig = {
    providers: [
        provideRouter(
            appRoutes,
            withInMemoryScrolling({ anchorScrolling: 'enabled', scrollPositionRestoration: 'enabled' }),
            withEnabledBlockingInitialNavigation(),
            withPreloading(PreloadAllModules),
            withViewTransitions({ skipInitialTransition: true })
        ),
        { provide: TitleStrategy, useClass: SeoTitleStrategy },
        provideHttpClient(
            withFetch(),
            withInterceptors([
                loadingInterceptor,
                authInterceptor,
                errorInterceptor,
                invalidarCacheInterceptor
            ])
        ),
        providePrimeNG({ 
            theme: { 
                preset: KashPreset, 
                options: { 
                    darkModeSelector: '.app-dark'
                } 
            },
            pt: {
                dialog: { motion: overlayMotion },
                confirmDialog: { root: { motion: overlayMotion } },
                drawer: { motion: overlayMotion }
            }
        }),
        MessageService,
        ConfirmationService,
        { provide: LOCALE_ID, useValue: 'es-ES' },
        {
            provide: NGX_CRUD_UI_TEXT,
            useValue: {
                currentPageReportTemplate: 'Mostrando {first} a {last} de {totalRecords}',
                mobilePageReportTemplate: '{first}-{last} de {totalRecords}',
                titleHeader: 'Nombre',
                actionsHeader: 'Acciones',
                editTooltip: 'Editar',
                deleteTooltip: 'Eliminar',
                refreshTooltip: 'Actualizar',
                helpTooltip: 'Ayuda / Glosario',
                closeLabel: 'Cerrar',
                successSummary: 'Éxito',
                errorSummary: 'Error',
                warningSummary: 'Aviso',
                infoSummary: 'Información',
                confirmHeader: 'Confirmar',
                confirmAcceptLabel: 'Sí',
                confirmRejectLabel: 'Cancelar',
                unknownErrorMessage: 'Error desconocido',
                unexpectedErrorMessage: 'Se ha producido un error inesperado',
                refreshedMessage: 'Datos actualizados',
                refreshedSummary: 'Actualizar',
                saveErrorFallback: 'No se ha podido guardar el registro',
                deleteConfirmMessage: '¿Seguro que quieres eliminar {label}?',
                deleteConfirmHeader: 'Confirmar eliminación',
                deleteConfirmAcceptLabel: 'Sí, eliminar'
            }
        },
        // Aquí estaba el error, lo he dejado una sola vez:
        provideServiceWorker('ngsw-worker.js', {
            enabled: !isDevMode(),
            registrationStrategy: 'registerWhenStable:30000'
        })
    ]
};