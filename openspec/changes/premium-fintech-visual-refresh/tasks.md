## 1. Estados vacíos

- [x] 1.1 Crear `shared/components/empty-state.component.ts` con ilustración SVG que usa variables del tema, icono, título, descripción, acciones proyectadas y variante compacta
- [x] 1.2 Sustituir los bloques `.kash-empty` de Gastos, Ingresos, Traspasos, Gastos/Ingresos/Traspasos programados, Nuevos del banco y retorno de conexión bancaria
- [x] 1.3 Sustituir los bloques `text-center py-8` de Cuentas, Reglas de categorización e Inversiones (tabla y tarjetas)
- [x] 1.4 Añadir estado vacío con acción a Objetivos, Gastos compartidos, Etiquetas, Presupuestos y Resumen del mes
- [x] 1.5 Dar el mismo medallón por CSS a los listados de `ngx-crud-ui` (categorías, conceptos, clientes, proveedores, personas, formas de pago)

## 2. Skeletons

- [x] 2.1 Crear `shared/components/panel-skeleton.component.ts` con variantes barras, filas, tabla y gráfico
- [x] 2.2 Sustituir los "Cargando…"/"Calculando…" de bancos conectados, configuración de banca, conciliación, previsión de saldo y Nuevos del banco
- [x] 2.3 Usar skeletons en los paneles del dashboard (presupuestos, próximos, objetivos, gasto por categoría) y en el KPI de margen

## 3. Atajos de teclado

- [x] 3.1 Crear `AtajosService` con la tabla de navegación y los grupos de la ayuda
- [x] 3.2 Crear `app-atajos` (montado en el layout): `?`, `N`, `I`, `O` y secuencias `G` + tecla, con las exclusiones de campos, modificadores y diálogos abiertos
- [x] 3.3 Interpretar `?nuevo=1` en Gastos e Ingresos para abrir el alta
- [x] 3.4 Enlazar la ayuda de atajos desde el Centro de Ayuda

## 4. Dashboard personalizable

- [x] 4.1 Crear `DashboardPreferenciasService` (localStorage, fusión con widgets actuales, restablecer) y sus tests
- [x] 4.2 Crear el diálogo `app-personalizar-dashboard` con interruptores, arrastrar y soltar y flechas
- [x] 4.3 Reestructurar `dashboard.page.ts` por widgets con `@switch` y rejilla densa de 3 columnas

## 5. Verificación

- [x] 5.1 `ng build` sin errores y tests unitarios en verde
- [ ] 5.2 Revisión manual en el navegador con datos reales (escritorio, móvil, modo oscuro): estados vacíos, skeletons, atajos y personalización del dashboard
