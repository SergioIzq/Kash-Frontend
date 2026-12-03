import { Observable, forkJoin, map, of, switchMap } from 'rxjs';
// Para el Dashboard
export interface ResumenFinanciero {
    totalGastos: number;
    cantidadGastos: number;
    totalIngresos: number;
    cantidadIngresos: number;
    balance: number; // Puede venir 0, no lo hagas opcional a menos que sea null
    periodoInicio?: string; // DateTime viene como string en JSON
    periodoFin?: string;
    // En C# Dictionary<string, decimal> se mapea a Record<string, number>
    gastoPorCategoria: Record<string, number>;
    ingresoPorTipo: Record<string, number>;
}

// Para la respuesta del Login (según tu ejemplo JSON)
export interface LoginResponse {
    token: string;
    expiresAt: string;
}

// Lo que va dentro de Result<PaginatedResponse<T>>
export interface PaginatedList<T> {
    items: T[];
    page: number;
    pageSize: number;
    totalCount: number; // En C# suele ser TotalCount, si usas 'total' cámbialo aquí
    hasNextPage: boolean; // Opcional, si tu backend lo devuelve
    hasPreviousPage: boolean; // Opcional
}

/** Máximo de filas por página que acepta la API (PaginacionFilter en el backend). */
export const MAX_PAGE_SIZE = 1000;

/**
 * Pide la página 1 y, si el total no cabe, el resto a la vez; devuelve una única respuesta con todos los items.
 * Para listados "dame todo el rango" (periodo de gastos/ingresos), que antes se cortaban en silencio en 1000.
 */
export function todasLasPaginas<T, R extends { pagina: PaginatedList<T> }>(pedir: (page: number) => Observable<R>): Observable<R> {
    return pedir(1).pipe(
        switchMap((primera) => {
            const paginas = Math.ceil((primera.pagina?.totalCount ?? 0) / MAX_PAGE_SIZE);
            if (paginas <= 1) return of(primera);
            return forkJoin(Array.from({ length: paginas - 1 }, (_, i) => pedir(i + 2))).pipe(
                map((resto) => ({
                    ...primera,
                    pagina: { ...primera.pagina, items: [primera.pagina, ...resto.map((r) => r.pagina)].flatMap((p) => p?.items ?? []), pageSize: primera.pagina.totalCount, hasNextPage: false }
                }))
            );
        })
    );
}

// Define la estructura del error que viene en el JSON
export interface ApiError {
    code: string;
    name: string;
    message: string;
    type: string; // "Failure", "Validation", "NotFound", etc.
}

// ✅ ESTA ES LA NUEVA ENVOLTURA PRINCIPAL
// Reemplaza a tu antigua 'ApiResponse'
export interface Result<T> {
    value: T; // Antes era 'data'
    isSuccess: boolean; // Antes era 'success'
    isFailure: boolean;
    error: ApiError; // Ahora es un objeto estructurado, no un string
}
