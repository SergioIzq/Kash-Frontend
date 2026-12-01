## Why

El cambio `premium-fintech-visual-refresh` se creó con cuatro carpetas de specs vacías y sin proposal, diseño ni tareas, así que no había un criterio común para la parte visual. Mientras tanto la app ha crecido y la experiencia era desigual:

- Solo algunos listados tenían un estado vacío útil; otros mostraban un texto suelto ("Nadie te debe nada ahora mismo") o un icono genérico sin acción.
- Varios paneles (dashboard, bancos conectados, previsión de saldo, bandeja del banco) mostraban "Cargando…" en texto, lo que hace que la página "salte" al llegar los datos.
- Los atajos de teclado existían de forma aislada (N en Gastos, Ingresos y Traspasos; Ctrl+K o / para buscar) sin forma de descubrirlos.
- El dashboard era fijo: no se podía ocultar ni reordenar lo que no interesa.

Este cambio retoma el refresh visual con un alcance concreto: un sistema común para estados vacíos y de carga, atajos de teclado globales con ayuda, y un dashboard personalizable.

## What Changes

- **Estados vacíos**: nuevo componente compartido `app-empty-state` con ilustración SVG (adaptada al tema claro/oscuro), icono del tipo de dato, título, explicación y acciones. Sustituye a los estados vacíos de todos los listados y páginas propios. Los listados que pinta `@sergioizq/ngx-crud-ui` (categorías, conceptos, clientes, proveedores, personas, formas de pago) reciben el mismo medallón por CSS, porque la librería no permite sustituir su plantilla.
- **Skeletons**: nuevo componente `app-panel-skeleton` con formas que imitan el contenido (barras, filas, tabla, gráfico). Sustituye todos los "Cargando…"/"Calculando…" en texto.
- **Atajos de teclado globales**: `?` muestra la ayuda; `/` busca; `N` nuevo gasto (en Ingresos y Traspasos, uno de esa pantalla); `I` nuevo ingreso; `O` oculta/muestra importes; `G` + tecla para navegar (D dashboard, G gastos, I ingresos, T traspasos, C cuentas, P presupuestos, O objetivos, A análisis, R resumen, B banco, S programados). Se ignoran mientras se escribe o con un diálogo abierto. La ayuda también se abre desde el Centro de Ayuda.
- **Dashboard personalizable**: botón "Personalizar" que abre un diálogo para mostrar/ocultar y reordenar (arrastrando o con flechas) los indicadores y los paneles. La preferencia se guarda en el navegador y se puede restablecer.

## Capabilities

### New Capabilities

- `visual-design-system`: estados vacíos y de carga comunes a toda la app.
- `data-management-ui`: atajos de teclado globales para crear y navegar, con su ayuda.
- `financial-dashboard-ui`: dashboard con indicadores y paneles configurables.

### Modified Capabilities

(ninguna)

## Non-goals

- `authentication-ui`: el rediseño de login/registro queda fuera; se elimina la carpeta vacía de este cambio.
- Cambiar la paleta, la tipografía o el tema de PrimeNG.
- Guardar las preferencias del dashboard en el servidor (no existe endpoint; se guardan en el navegador).
- Iconos por entidad en los listados de `ngx-crud-ui`: requiere una plantilla de vacío configurable en la librería (otro repositorio).

## Impact

- **Nuevos**: `shared/components/empty-state.component.ts`, `shared/components/panel-skeleton.component.ts`, `layout/service/atajos.service.ts`, `layout/component/app.atajos.ts`, `features/dashboard/dashboard-preferencias.service.ts`, `features/dashboard/components/personalizar-dashboard.component.ts`.
- **Modificados**: los listados y páginas con estado vacío o carga en texto, `dashboard.page.ts` (plantilla por widgets), `app.layout.ts`, `ayuda.page.ts`, `gastos-list.page.ts` / `ingresos-list.page.ts` (`?nuevo=1`), `styles.scss`.
- Sin cambios de backend ni de contratos de API.
