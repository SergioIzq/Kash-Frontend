import { Routes } from '@angular/router';

export default [
    {
        path: '',
        loadComponent: () => import('./pages/cuentas-list.page').then(m => m.CuentasListPage)
    },
    {
        // Redirect URL de Enable Banking: el banco devuelve aquí code y state.
        path: 'banco/retorno',
        title: 'Conectando banco',
        loadComponent: () => import('./pages/banco-retorno.page').then(m => m.BancoRetornoPage)
    }
] as Routes;
