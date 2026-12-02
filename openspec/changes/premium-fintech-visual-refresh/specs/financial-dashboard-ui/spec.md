## ADDED Requirements

### Requirement: Dashboard personalizable
El sistema SHALL permitir al usuario elegir qué indicadores y paneles muestra el dashboard y en qué orden, aplicar los cambios al momento y recordarlos en ese navegador.

#### Scenario: Ocultar un indicador o panel
- **WHEN** el usuario abre "Personalizar" y desactiva un indicador o un panel
- **THEN** ese elemento deja de mostrarse en el dashboard inmediatamente y los demás se recolocan sin dejar huecos

#### Scenario: Reordenar
- **WHEN** el usuario arrastra un elemento, o usa sus flechas de subir y bajar, dentro de su lista
- **THEN** el dashboard lo muestra en la nueva posición

#### Scenario: Recordar la configuración
- **WHEN** el usuario vuelve a abrir el dashboard en el mismo navegador
- **THEN** se mantienen los elementos ocultos y el orden elegido

#### Scenario: Restablecer
- **WHEN** el usuario pulsa "Restablecer" en el diálogo de personalización
- **THEN** el dashboard vuelve a mostrar todos los elementos en el orden por defecto

#### Scenario: Elementos nuevos tras una actualización
- **WHEN** una versión nueva de la app añade un indicador o panel que no estaba en la configuración guardada
- **THEN** el elemento nuevo aparece visible al final de su lista, sin perder el resto de la configuración

#### Scenario: Todo oculto
- **WHEN** el usuario oculta todos los indicadores y paneles
- **THEN** el dashboard muestra un estado vacío con la acción de volver a personalizar
