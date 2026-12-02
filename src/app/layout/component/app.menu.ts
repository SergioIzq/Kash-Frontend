import { Component, effect, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { MenuItem } from 'primeng/api';
import { AppMenuitem } from './app.menuitem';
import { BandejaBancoService } from '@/core/services/bandeja-banco.service';

@Component({
    selector: 'app-menu',
    standalone: true,
    imports: [CommonModule, AppMenuitem, RouterModule],
    template: `<ul class="layout-menu">
        <ng-container *ngFor="let item of model; let i = index">
            <li app-menuitem *ngIf="!item.separator" [item]="item" [index]="i" [root]="true"></li>
            <li *ngIf="item.separator" class="menu-separator"></li>
        </ng-container>
    </ul> `
})
export class AppMenu {
    model: MenuItem[] = [];
    private readonly bandeja = inject(BandejaBancoService);
    private itemBandeja?: MenuItem;

    /** Contador de "Nuevos del banco": lo que llega del banco y aún no has revisado. */
    private readonly contador = effect(() => {
        const n = this.bandeja.porRevisar();
        if (this.itemBandeja) this.itemBandeja.badge = n ? String(n) : undefined;
    });

    ngOnInit() {
        this.model = [
            {
                label: 'Inicio',
                items: [
                    { label: 'Dashboard', icon: 'pi pi-fw pi-home', routerLink: ['/'] }
                ]
            },
            {
                label: 'Operaciones',
                icon: 'pi pi-fw pi-wallet',
                items: [
                    {
                        label: 'Alta rápida',
                        icon: 'pi pi-fw pi-bolt',
                        routerLink: ['/alta-rapida']
                    },
                    {
                        label: 'Gastos',
                        icon: 'pi pi-fw pi-arrow-down',
                        routerLink: ['/gastos']
                    },
                    {
                        label: 'Ingresos',
                        icon: 'pi pi-fw pi-arrow-up',
                        routerLink: ['/ingresos']
                    },
                    {
                        label: 'Traspasos',
                        icon: 'pi pi-fw pi-sync',
                        routerLink: ['/traspasos']
                    },
                    {
                        label: 'Gastos compartidos',
                        icon: 'pi pi-fw pi-users',
                        routerLink: ['/compartidos']
                    },
                    (this.itemBandeja = {
                        label: 'Nuevos del banco',
                        icon: 'pi pi-fw pi-inbox',
                        routerLink: ['/movimientos/banco']
                    }),
                    {
                        label: 'Importar extracto',
                        icon: 'pi pi-fw pi-upload',
                        routerLink: ['/movimientos']
                    },
                    {
                        label: 'Reglas de Categorización',
                        icon: 'pi pi-fw pi-filter',
                        routerLink: ['/reglas-categorizacion']
                    }
                ]
            },
            {
                label: 'Listas',
                icon: 'pi pi-fw pi-database',
                items: [
                    {
                        label: 'Categorías',
                        icon: 'pi pi-fw pi-tag',
                        routerLink: ['/categorias']
                    },
                    {
                        label: 'Conceptos',
                        icon: 'pi pi-fw pi-list',
                        routerLink: ['/conceptos']
                    },
                    {
                        label: 'Proveedores',
                        icon: 'pi pi-fw pi-building',
                        routerLink: ['/proveedores']
                    },
                    {
                        label: 'Clientes',
                        icon: 'pi pi-fw pi-briefcase',
                        routerLink: ['/clientes']
                    },
                    {
                        label: 'Personas',
                        icon: 'pi pi-fw pi-users',
                        routerLink: ['/personas']
                    },
                    {
                        label: 'Formas de Pago',
                        icon: 'pi pi-fw pi-money-bill',
                        routerLink: ['/formas-pago']
                    },
                    {
                        label: 'Cuentas',
                        icon: 'pi pi-fw pi-credit-card',
                        routerLink: ['/cuentas']
                    },
                ]
            },
            {
                label: 'Planificación',
                icon: 'pi pi-fw pi-calendar',
                items: [
                    {
                        label: 'Presupuestos del mes',
                        icon: 'pi pi-fw pi-chart-bar',
                        routerLink: ['/presupuestos']
                    },
                    {
                        label: 'Objetivos de ahorro',
                        icon: 'pi pi-fw pi-flag',
                        routerLink: ['/objetivos']
                    },
                    {
                        label: 'Gastos Programados',
                        icon: 'pi pi-fw pi-calendar-minus',
                        routerLink: ['/gastos-programados']
                    },
                    {
                        label: 'Ingresos Programados',
                        icon: 'pi pi-fw pi-calendar-plus',
                        routerLink: ['/ingresos-programados']
                    },
                    {
                        label: 'Traspasos Programados',
                        icon: 'pi pi-fw pi-replay',
                        routerLink: ['/traspasos-programados']
                    }
                ]
            },
            {
                label: 'Inversiones',
                icon: 'pi pi-fw pi-chart-line',
                items: [
                    {
                        label: 'Mi Portfolio',
                        icon: 'pi pi-fw pi-chart-pie',
                        routerLink: ['/inversiones']
                    }
                ]
            },
            {
                label: 'Análisis',
                icon: 'pi pi-fw pi-chart-bar',
                items: [
                    {
                        label: 'Análisis',
                        icon: 'pi pi-fw pi-chart-line',
                        routerLink: ['/analisis']
                    },
                    {
                        label: 'Resumen del mes',
                        icon: 'pi pi-fw pi-calendar',
                        routerLink: ['/resumen-mensual']
                    },
                    {
                        label: 'Informe PDF',
                        icon: 'pi pi-fw pi-file-pdf',
                        routerLink: ['/reportes']
                    },
                    {
                        label: 'Etiquetas',
                        icon: 'pi pi-fw pi-hashtag',
                        routerLink: ['/etiquetas']
                    }
                ]
            },
            {
                label: 'Ayuda',
                items: [
                    { 
                        label: 'Centro de Ayuda', 
                        icon: 'pi pi-fw pi-question-circle', 
                        routerLink: ['/ayuda'] 
                    }
                ]
            }
        ];
        this.bandeja.cargar();
    }
}
