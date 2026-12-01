## ADDED Requirements

### Requirement: Estado vacío ilustrado con acción
Cuando un listado o panel no tiene datos que mostrar, el sistema SHALL mostrar un estado vacío común con una ilustración que sigue el tema claro/oscuro y el color primario, un icono del tipo de dato, un título, una explicación breve y, cuando exista, la acción que permite salir de ese estado (por ejemplo crear el primer elemento o limpiar filtros).

#### Scenario: Listado sin elementos
- **WHEN** el usuario abre un listado (gastos, ingresos, traspasos, programados, cuentas, reglas, inversiones, objetivos) sin ningún elemento
- **THEN** el sistema muestra la ilustración, un título que dice qué falta, una explicación y un botón para crear el primer elemento

#### Scenario: Listado vacío por filtros
- **WHEN** el listado de gastos o ingresos queda vacío por los filtros aplicados
- **THEN** el estado vacío ofrece además la acción "Limpiar filtros"

#### Scenario: Panel pequeño sin datos
- **WHEN** un panel del dashboard no tiene datos (sin presupuestos, sin objetivos, sin cuentas, sin gastos en el periodo)
- **THEN** el sistema muestra la variante compacta del estado vacío dentro del panel

#### Scenario: Listados de catálogo
- **WHEN** un listado de catálogo (categorías, conceptos, clientes, proveedores, personas, formas de pago) está vacío
- **THEN** su icono de estado vacío se muestra con el mismo medallón que el resto de estados vacíos de la app

#### Scenario: Tema oscuro
- **WHEN** el usuario tiene activo el tema oscuro
- **THEN** la ilustración del estado vacío usa los colores de superficie y borde del tema oscuro

### Requirement: Carga con forma del contenido
Mientras un panel carga datos, el sistema SHALL mostrar un esqueleto con la forma aproximada del contenido final (barras, filas, tabla o gráfico) en lugar de un texto "Cargando…", y SHALL anunciarlo a tecnologías de asistencia.

#### Scenario: Paneles del dashboard cargando
- **WHEN** los presupuestos, los próximos cargos, los objetivos o el gasto por categoría del dashboard aún no han cargado
- **THEN** cada panel muestra un esqueleto con la forma de sus filas o barras

#### Scenario: Otros paneles cargando
- **WHEN** cargan los bancos conectados, la configuración de banca, la conciliación, la previsión de saldo o la bandeja de movimientos del banco
- **THEN** se muestra un esqueleto del tipo adecuado y no aparece ningún texto "Cargando…" o "Calculando…"

#### Scenario: Accesibilidad de la carga
- **WHEN** se muestra un esqueleto de carga
- **THEN** el contenedor tiene rol de estado y una etiqueta que describe qué se está cargando
