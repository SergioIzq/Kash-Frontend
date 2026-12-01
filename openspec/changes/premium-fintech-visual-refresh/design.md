## Context

Antes de este cambio convivían tres formas de estado vacío: el bloque `.kash-empty` con `.kash-empty-icon` (Gastos, Ingresos, programados, traspasos), el bloque `text-center py-8` con un icono `text-5xl` (Cuentas, Reglas, Inversiones y la librería `ngx-crud-ui`), y textos sueltos sin acción (Objetivos, Compartidos, Etiquetas, Presupuestos). La carga se indicaba con `p-skeleton` a nivel de página (`ngxc-base-page-template`) pero con texto dentro de los paneles. Los atajos eran `@HostListener` aislados en cada página.

## Goals / Non-Goals

**Goals:**
- Un único componente para estados vacíos y otro para cargas parciales, reutilizables en páginas y paneles.
- Una capa global de atajos que no interfiera con los atajos de página existentes ni con los formularios.
- Dashboard configurable sin backend, robusto ante widgets nuevos o retirados.

**Non-Goals:**
- Rediseñar la autenticación o el tema de PrimeNG.
- Modificar la librería `@sergioizq/ngx-crud-ui`.

## Decisions

**1. Ilustración como SVG en línea con variables CSS del tema.**
El SVG usa `var(--primary-color)`, `var(--surface-card)` y `var(--surface-border)` mediante `style="fill: …"`, de modo que se adapta solo al tema claro/oscuro y al color primario elegido en el configurador. El icono del tipo de dato se superpone como `<i class="pi …">`. Alternativa descartada: imágenes estáticas por estado vacío, que no siguen el tema y pesan más.

**2. Acciones por proyección de contenido.**
`app-empty-state` proyecta sus acciones con `<ng-content>`, así cada página mantiene sus botones y lógica ("Nuevo gasto" + "Limpiar filtros" solo con filtros activos). Tiene una variante `compacto` para paneles del dashboard.

**3. Librería `ngx-crud-ui`: estilo, no plantilla.**
La librería no expone plantilla de vacío. Se aplica CSS sobre su marcado (`ngxc-crud-list-view .text-center.py-8 > .pi.text-5xl`) para darle el mismo medallón. Si la librería cambia ese marcado, el selector deja de aplicar y se vuelve al icono original, sin romper nada.

**4. Atajos: un componente global con reglas de exclusión.**
`app-atajos` (en el layout) escucha `keydown` en `document` e ignora la tecla si: hay modificadores (salvo Mayús para `?`), el foco está en un campo editable o combobox, o hay una máscara de diálogo/panel abierta. Las pantallas que ya gestionan `N` (Gastos, Ingresos, Traspasos) mantienen su comportamiento: el global no actúa en esas rutas. Fuera de ellas, `N`/`I` navegan con `?nuevo=1`, que las páginas de Gastos e Ingresos interpretan abriendo el alta y limpiando el parámetro. La secuencia `G` + tecla espera 1,2 s y muestra un indicador mientras tanto. La lista de la ayuda se genera desde la misma tabla de navegación que usa el componente, para que no se desincronicen.

**5. Dashboard por widgets con `@switch`.**
La plantilla recorre `prefs.kpisVisibles()` y `prefs.panelesVisibles()` y pinta cada widget con `@switch`. Los paneles van en una rejilla de 3 columnas con `grid-auto-flow: dense`; cada panel declara su ancho (1, 2 o 3 columnas) en `PANELES`, y las clases `lg:col-span-*` se devuelven como literales para que Tailwind las genere. Los KPI usan `repeat(auto-fit, minmax(13rem, 1fr))` para repartirse según cuántos estén visibles.

**6. Preferencias en `localStorage`, fusionadas con los widgets actuales.**
Es una preferencia de vista por navegador; no hay endpoint para guardarla. Al leer, se descartan ids que ya no existen y se añaden al final (visibles) los nuevos, de modo que añadir un panel en el futuro no exige migración. Datos corruptos → valores por defecto.

## Risks / Trade-offs

- **[Riesgo] Las preferencias no viajan entre dispositivos** → Aceptado para esta versión; documentado como non-goal. Migrar a backend solo requiere cambiar `leer()`/`guardar()`.
- **[Riesgo] Conflicto de atajos con extensiones del navegador o lectores de pantalla** → Solo teclas sin modificadores y nunca con el foco en campos; `?` abre una ayuda que explica todos.
- **[Riesgo] El selector CSS de la librería es frágil** → El fallo es visual y benigno (icono original).
