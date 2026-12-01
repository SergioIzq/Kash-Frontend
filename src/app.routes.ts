import { Routes } from '@angular/router';
import { AppLayout } from './app/layout/component/app.layout';
import { authGuard } from './app/core/guards/auth.guard';

export const appRoutes: Routes = [
    {
        path: '',
        component: AppLayout,
        children: [
            {
                path: 'legal',
                children: [
                    {
                        path: '',
                        pathMatch: 'full',
                        redirectTo: 'aviso-legal'
                    },
                    {
                        path: 'aviso-legal',
                        title: 'Aviso legal',
                        data: { description: 'Aviso legal de Kash, gestor de finanzas personales: titularidad, condiciones de uso y responsabilidad.' },
                        loadComponent: () => import('./app/shared/pages/legal/aviso-legal.page').then((m) => m.AvisoLegalPage)
                    },
                    {
                        path: 'privacidad',
                        title: 'Política de privacidad',
                        data: { description: 'Cómo trata Kash tus datos personales: finalidad, base legal, conservación y tus derechos.' },
                        loadComponent: () => import('./app/shared/pages/legal/politica-privacidad.page').then((m) => m.PoliticaPrivacidadPage)
                    },
                    {
                        path: 'cookies',
                        title: 'Política de cookies',
                        data: { description: 'Qué cookies y almacenamiento local utiliza Kash y cómo puedes gestionarlos.' },
                        loadComponent: () => import('./app/shared/pages/legal/politica-cookies.page').then((m) => m.PoliticaCookiesPage)
                    }
                ]
            },
            {
                path: '',
                canActivate: [authGuard],
                data: { noindex: true },
                children: [
                    {
                        path: '',
                        title: 'Dashboard',
                        loadChildren: () => import('./app/features/dashboard/dashboard.routes')
                    },
                    {
                        path: 'alta-rapida',
                        title: 'Alta rápida',
                        loadChildren: () => import('./app/features/alta-rapida/alta-rapida.routes')
                    },
                    {
                        path: 'gastos',
                        title: 'Gastos',
                        loadChildren: () => import('./app/features/gastos/gastos.routes')
                    },
                    {
                        path: 'ingresos',
                        title: 'Ingresos',
                        loadChildren: () => import('./app/features/ingresos/ingresos.routes')
                    },
                    {
                        path: 'movimientos',
                        title: 'Movimientos',
                        loadChildren: () => import('./app/features/movimientos/movimientos.routes')
                    },
                    {
                        path: 'reglas-categorizacion',
                        title: 'Reglas de categorización',
                        loadChildren: () => import('./app/features/reglas-categorizacion/reglas-categorizacion.routes')
                    },
                    {
                        path: 'gastos-programados',
                        title: 'Gastos programados',
                        loadChildren: () => import('./app/features/gastos-programados/gastos-programados.routes')
                    },
                    {
                        path: 'ingresos-programados',
                        title: 'Ingresos programados',
                        loadChildren: () => import('./app/features/ingresos-programados/ingresos-programados.routes')
                    },
                    {
                        path: 'cuentas',
                        title: 'Cuentas',
                        loadChildren: () => import('./app/features/cuentas/cuentas.routes')
                    },
                    {
                        path: 'formas-pago',
                        title: 'Formas de pago',
                        loadChildren: () => import('./app/features/formas-pago/formas-pago.routes')
                    },
                    {
                        path: 'clientes',
                        title: 'Clientes',
                        loadChildren: () => import('./app/features/clientes/clientes.routes')
                    },
                    {
                        path: 'proveedores',
                        title: 'Proveedores',
                        loadChildren: () => import('./app/features/proveedores/proveedores.routes')
                    },
                    {
                        path: 'personas',
                        title: 'Personas',
                        loadChildren: () => import('./app/features/personas/personas.routes')
                    },
                    {
                        path: 'categorias',
                        title: 'Categorías',
                        loadChildren: () => import('./app/features/categorias/categorias.routes')
                    },
                    {
                        path: 'conceptos',
                        title: 'Conceptos',
                        loadChildren: () => import('./app/features/conceptos/conceptos.routes')
                    },
                    {
                        path: 'traspasos',
                        title: 'Traspasos',
                        loadChildren: () => import('./app/features/traspasos/traspasos.routes')
                    },
                    {
                        path: 'traspasos-programados',
                        title: 'Traspasos programados',
                        loadChildren: () => import('./app/features/traspasos-programados/traspasos-programados.routes')
                    },
                    {
                        path: 'inversiones',
                        title: 'Inversiones',
                        loadChildren: () => import('./app/features/inversiones/inversiones.routes')
                    },
                    {
                        path: 'reportes',
                        title: 'Reportes',
                        loadChildren: () => import('./app/features/reportes/reportes.routes')
                    },
                    {
                        path: 'analisis',
                        title: 'Análisis',
                        loadComponent: () => import('./app/features/analisis/pages/analisis.page').then((m) => m.AnalisisPage)
                    },
                    {
                        path: 'resumen-mensual',
                        title: 'Resumen del mes',
                        loadComponent: () => import('./app/features/resumen-mensual/pages/resumen-mensual.page').then((m) => m.ResumenMensualPage)
                    },
                    {
                        path: 'presupuestos',
                        title: 'Presupuestos',
                        loadComponent: () => import('./app/features/presupuestos/pages/presupuestos.page').then((m) => m.PresupuestosPage)
                    },
                    {
                        path: 'objetivos',
                        title: 'Objetivos de ahorro',
                        loadComponent: () => import('./app/features/objetivos/pages/objetivos.page').then((m) => m.ObjetivosPage)
                    },
                    {
                        path: 'compartidos',
                        title: 'Gastos compartidos',
                        loadComponent: () => import('./app/features/compartidos/pages/compartidos.page').then((m) => m.CompartidosPage)
                    },
                    {
                        path: 'etiquetas',
                        title: 'Etiquetas',
                        loadComponent: () => import('./app/features/etiquetas/pages/etiquetas.page').then((m) => m.EtiquetasPage)
                    },
                    {
                        path: 'ayuda',
                        title: 'Ayuda',
                        loadComponent: () => import('./app/shared/pages/ayuda.page').then((m) => m.AyudaPage)
                    },
                    {
                        path: 'auth/my-profile',
                        title: 'Mi perfil',
                        loadComponent: () => import('./app/features/auth/pages/my-profile.page').then((m) => m.MyProfilePage)
                    }
                ]
            }
        ]
    },
    {
        path: 'auth',
        loadChildren: () => import('./app/features/auth/auth.routes')
    },
    {
        path: 'notfound',
        title: 'Página no encontrada',
        data: { noindex: true },
        loadComponent: () => import('./app/shared/pages/notfound.page').then((m) => m.NotFoundPage)
    },
    {
        path: '**',
        redirectTo: '/notfound'
    }
];
