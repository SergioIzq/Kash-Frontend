import { noAuthGuard } from '@/core/guards/auth.guard';
import { Routes } from '@angular/router';

export default [
    {
        path: 'login',
        title: 'Iniciar sesión',
        data: { description: 'Accede a Kash y gestiona tus finanzas personales: gastos, ingresos, cuentas, inversiones e informes en un solo lugar.' },
        canActivate: [noAuthGuard],
        loadComponent: () => import('./pages/login.page').then((m) => m.LoginPage)
    },
    {
        path: 'register',
        title: 'Crear cuenta',
        data: { description: 'Crea tu cuenta en Kash y empieza a controlar tus gastos, ingresos y cuentas de forma sencilla.' },
        canActivate: [noAuthGuard],
        loadComponent: () => import('./pages/register.page').then((m) => m.RegisterPage)
    },
    {
        path: 'confirmar-email',
        title: 'Confirmar email',
        data: { noindex: true },
        canActivate: [noAuthGuard],
        loadComponent: () => import('./pages/confirm-email.page').then((m) => m.ConfirmEmail)
    },
    {
        path: 'forgot-password',
        title: 'Recuperar contraseña',
        data: { noindex: true },
        canActivate: [noAuthGuard],
        loadComponent: () => import('./pages/forgot-password.page').then((m) => m.ForgotPasswordPage)
    },
    {
        path: 'reset-password',
        title: 'Restablecer contraseña',
        data: { noindex: true },
        canActivate: [noAuthGuard],
        loadComponent: () => import('./pages/reset-password.page').then((m) => m.ResetPasswordPage)
    },
    { path: 'error', title: 'Error', data: { noindex: true }, loadComponent: () => import('./pages/error.page').then((m) => m.ErrorPage) },
    { path: 'access', title: 'Acceso denegado', data: { noindex: true }, loadComponent: () => import('./pages/access.page').then((m) => m.AccessPage) },
    { path: '', redirectTo: 'login', pathMatch: 'full' }
] as Routes;
