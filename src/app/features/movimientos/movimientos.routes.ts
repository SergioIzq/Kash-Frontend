import { Routes } from '@angular/router';

export default [
    {
        path: '',
        loadComponent: () => import('./pages/importar-movimientos.page').then((m) => m.ImportarMovimientosPage)
    },
    {
        path: 'banco',
        loadComponent: () => import('./pages/pendientes-banco.page').then((m) => m.PendientesBancoPage)
    }
] as Routes;
