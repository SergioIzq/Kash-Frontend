import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { PaginatedList, Result } from '@/core/models/common.model';

/** Recursos paginados que se incluyen en la copia (ruta de la API → clave en el JSON). */
const RECURSOS_PAGINADOS: Record<string, string> = {
    gastos: 'gastos',
    ingresos: 'ingresos',
    traspasos: 'traspasos',
    gastosProgramados: 'gastos-programados',
    ingresosProgramados: 'ingresos-programados',
    traspasosProgramados: 'traspasos-programados',
    cuentas: 'cuentas',
    categorias: 'categorias',
    conceptos: 'conceptos',
    proveedores: 'proveedores',
    clientes: 'clientes',
    personas: 'personas',
    formasPago: 'formas-pago',
    reglasCategorizacion: 'reglas-categorizacion',
    inversiones: 'inversiones'
};

/** Recursos que devuelven la lista completa sin paginar. */
const RECURSOS_LISTA: Record<string, string> = {
    presupuestos: 'presupuestos',
    objetivosAhorro: 'objetivos',
    extrasGastos: 'movimientos-extra?tipo=gasto',
    extrasIngresos: 'movimientos-extra?tipo=ingreso'
};

const TAMANO_PAGINA = 500;
const MAX_PAGINAS = 200;

/**
 * Copia de seguridad completa en JSON, montada en el cliente recorriendo los listados.
 * Un recurso que falle (p. ej. una función que el servidor aún no tiene) se anota en
 * `errores` en vez de abortar toda la copia.
 */
@Injectable({ providedIn: 'root' })
export class BackupService {
    private readonly http = inject(HttpClient);
    private readonly apiUrl = environment.apiUrl;

    async descargar(onProgreso?: (hechos: number, total: number) => void): Promise<{ registros: number; errores: string[] }> {
        const total = Object.keys(RECURSOS_PAGINADOS).length + Object.keys(RECURSOS_LISTA).length;
        let hechos = 0;
        const datos: Record<string, unknown[]> = {};
        const errores: string[] = [];

        for (const [clave, ruta] of Object.entries(RECURSOS_PAGINADOS)) {
            try {
                datos[clave] = await this.todasLasPaginas(ruta);
            } catch {
                errores.push(clave);
            }
            onProgreso?.(++hechos, total);
        }
        for (const [clave, ruta] of Object.entries(RECURSOS_LISTA)) {
            try {
                const r = await firstValueFrom(this.http.get<Result<unknown[]>>(`${this.apiUrl}/${ruta}`));
                datos[clave] = r.value ?? [];
            } catch {
                errores.push(clave);
            }
            onProgreso?.(++hechos, total);
        }

        const copia = { aplicacion: 'Kash', version: 1, generada: new Date().toISOString(), datos, errores };
        const blob = new Blob([JSON.stringify(copia, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const enlace = document.createElement('a');
        enlace.href = url;
        enlace.download = `kash-copia-${new Date().toISOString().slice(0, 10)}.json`;
        enlace.click();
        URL.revokeObjectURL(url);

        return { registros: Object.values(datos).reduce((t, lista) => t + lista.length, 0), errores };
    }

    private async todasLasPaginas(ruta: string): Promise<unknown[]> {
        const todos: unknown[] = [];
        for (let pagina = 1; pagina <= MAX_PAGINAS; pagina++) {
            const r = await firstValueFrom(this.http.get<Result<PaginatedList<unknown>>>(`${this.apiUrl}/${ruta}`, { params: { page: pagina, pageSize: TAMANO_PAGINA } }));
            const items = r.value?.items ?? [];
            todos.push(...items);
            // Se para si el servidor dice que no hay más, o si devolvió menos de lo pedido (por si limita el tamaño).
            if (!r.value?.hasNextPage || items.length === 0) break;
        }
        return todos;
    }
}
