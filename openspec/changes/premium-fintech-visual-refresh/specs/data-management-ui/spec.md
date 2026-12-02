## ADDED Requirements

### Requirement: Atajos de teclado globales
El sistema SHALL ofrecer atajos de teclado en cualquier pantalla de la sesión iniciada para crear movimientos, buscar, ocultar importes y navegar, sin interferir con la escritura en formularios ni con diálogos abiertos.

#### Scenario: Nuevo gasto desde cualquier pantalla
- **WHEN** el usuario pulsa `N` en una pantalla distinta de Gastos, Ingresos o Traspasos
- **THEN** el sistema abre la pantalla de Gastos con el formulario de alta abierto

#### Scenario: N en pantallas con alta propia
- **WHEN** el usuario pulsa `N` en Ingresos o Traspasos
- **THEN** se abre el alta de esa pantalla (ingreso o traspaso), como hasta ahora

#### Scenario: Nuevo ingreso
- **WHEN** el usuario pulsa `I`
- **THEN** el sistema abre la pantalla de Ingresos con el formulario de alta abierto

#### Scenario: Navegar con G y una tecla
- **WHEN** el usuario pulsa `G` y, en poco más de un segundo, una de las teclas de destino (por ejemplo `D`)
- **THEN** el sistema navega a la pantalla correspondiente (por ejemplo el dashboard) y, mientras espera la segunda tecla, muestra un indicador con las opciones

#### Scenario: Ocultar importes
- **WHEN** el usuario pulsa `O`
- **THEN** se alterna la visibilidad de los importes, igual que con el botón del ojo de la barra superior

#### Scenario: Escribiendo en un campo
- **WHEN** el foco está en un campo de texto, selector o área editable y el usuario pulsa una tecla de atajo
- **THEN** la tecla se escribe con normalidad y no se ejecuta ningún atajo

#### Scenario: Con un diálogo o panel abierto
- **WHEN** hay un diálogo o panel lateral abierto (por ejemplo el formulario de un gasto)
- **THEN** los atajos globales no se ejecutan

### Requirement: Ayuda de atajos
El sistema SHALL mostrar la lista completa de atajos al pulsar `?` y desde el Centro de Ayuda.

#### Scenario: Abrir la ayuda con ?
- **WHEN** el usuario pulsa `?` fuera de un campo de texto
- **THEN** se abre un diálogo con los atajos agrupados (General, Crear, Ir a…) y sus teclas

#### Scenario: Abrir la ayuda desde el Centro de Ayuda
- **WHEN** el usuario pulsa "Ver atajos" en el Centro de Ayuda
- **THEN** se abre el mismo diálogo de atajos
