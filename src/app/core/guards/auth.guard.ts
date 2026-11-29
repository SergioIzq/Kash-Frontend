import { inject } from '@angular/core';
import { Router, CanActivateFn } from '@angular/router';
import { AuthStore } from '../stores/auth.store';
import { toObservable } from '@angular/core/rxjs-interop';
import { filter, map, take } from 'rxjs';

export const authGuard: CanActivateFn = (route, state) => {
    const authStore = inject(AuthStore);
    const router = inject(Router);

    return toObservable(authStore.initialized).pipe(
        filter(initialized => initialized === true),
        take(1),
        map(() => {
            if (authStore.isLoggingOut()) {
                return router.createUrlTree(['/auth/login']);
            }

            // Sin petición al servidor en cada navegación: la sesión ya se valida al arrancar y cada
            // 5 minutos, y cualquier 401 la cierra desde el interceptor. Así cambiar de pantalla es inmediato.
            if (authStore.isAuthenticated()) {
                return true;
            }

            return router.createUrlTree(['/auth/login'], {
                queryParams: { returnUrl: state.url }
            });
        })
    );
};

export const noAuthGuard: CanActivateFn = (route, state) => {
    const authStore = inject(AuthStore);
    const router = inject(Router);

    // Si el store no está inicializado, esperamos a que lo esté
    if (!authStore.initialized()) {
        return toObservable(authStore.initialized).pipe(
            filter(initialized => initialized === true),
            take(1),
            map(() => {
                // Una vez inicializado, verificamos autenticación
                if (authStore.isAuthenticated() && !authStore.isLoggingOut()) {
                    return router.createUrlTree(['/']);
                }
                return true;
            })
        );
    }

    // Si ya está inicializado, verificación síncrona
    // ✅ CASO 1: Estamos en proceso de logout - permitir acceso
    if (authStore.isLoggingOut()) {
        return true;
    }

    // ❌ CASO 2: Usuario autenticado intentando acceder a páginas de auth
    // Lo mandamos al dashboard
    if (authStore.isAuthenticated()) {
        return router.createUrlTree(['/']);
    }

    // ✅ CASO 3: Usuario anónimo - permitir acceso
    return true;
};