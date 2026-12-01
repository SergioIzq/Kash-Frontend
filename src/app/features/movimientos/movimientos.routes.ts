import { Routes } from '@angular/router';

export default [
    {
        path: '',
        title: 'Importar extracto',
        loadComponent: () => import('./pages/importar-movimientos.page').then((m) => m.ImportarMovimientosPage)
    },
    {
        path: 'banco',
        title: 'Nuevos del banco',
        loadComponent: () => import('./pages/pendientes-banco.page').then((m) => m.PendientesBancoPage)
    }
] as Routes;
