# Guía de usuario de Kash

**Versión 2.0 · Noviembre 2026**

Kash es una aplicación de finanzas personales: registras lo que entra y sale de tus cuentas y te dice cuánto puedes gastar, en qué se te va el dinero y si vas bien para llegar a tus metas. Esta guía resume lo esencial; cada pantalla tiene además un glosario (icono **?**) con el detalle de sus botones.

## 1. Empezar en 5 minutos

1. **Regístrate** con tu correo, confirma el enlace que te llega e inicia sesión. Si olvidas la contraseña, usa *¿Olvidaste tu contraseña?* en el login.
2. **Crea tus cuentas** (*Listas → Cuentas*): una por banco, tarjeta o efectivo, con su **saldo actual**. A partir de ahí el saldo se mueve solo con cada gasto, ingreso o traspaso. Si conectas el banco, puedes crearla con 0 €: al vincularla, Kash toma el saldo real del banco y los movimientos anteriores a esa fecha entran sin volver a sumarse. Si ya llevabas la cuenta en Kash, no se toca su saldo (si no coincide, en *Cuentas* puedes usar el del banco o revisar la diferencia), solo entra lo nuevo y lo que ya tenías apuntado se reconoce solo (mismo importe, ±3 días) y no se duplica.
3. **Revisa las listas básicas**: categorías (Alimentación, Vivienda…), conceptos (Supermercado, Alquiler…) y formas de pago. Puedes crearlas también al vuelo desde el formulario de un gasto.
4. **Carga tus movimientos**: a mano con *Alta rápida*, o de golpe importando el extracto del banco (apartado 4).

> **Consejo:** si no quieres meter el histórico, empieza desde hoy con el saldo real de cada cuenta. Es mejor no tener meses que tener meses a medias: un mes con la nómina pero sin gastos dispara la tasa de ahorro.

## 2. El dashboard

Es la pantalla de inicio. De arriba abajo:

| Bloque | Qué te dice |
|---|---|
| **Margen del mes** | Ingresos − gastos del mes, contando lo programado que falta. Te dice cuánto puedes gastar al día sin acabar en negativo. |
| **Ritmo de gasto** | Lo gastado este mes frente a tu media de los mismos días en los 3 meses anteriores, y la categoría que más sube. |
| **Tasa de ahorro** | Qué parte de tus ingresos ahorras. Por encima del 20 % es saludable. |
| **Colchón** | Cuántos meses de gasto cubre el saldo de tus cuentas. Lo recomendable es entre 3 y 6. |
| **Patrimonio neto** | Saldo de las cuentas más el valor actual de tus inversiones. |
| **Presupuestos en riesgo** | Categorías que superan el 80 % de su límite mensual o lo han rebasado. |
| **Próximos 7 días** | Cargos e ingresos programados de la semana. |
| **Objetivos de ahorro** | Progreso de tus metas abiertas. |
| **Últimos 6 meses** | Ingresos, gastos y tasa de ahorro mes a mes. |
| **Gasto por categoría** | Total gastado en cada categoría. Filtra por *Hoy*, *Semana*, *Mes* o un rango personalizado, y por etiquetas. |
| **Cuentas** | Saldo actual de cada cuenta. |

El ojo de la barra superior **oculta todos los importes**, útil si usas la app en público.

## 3. Registrar movimientos

### Alta rápida
*Operaciones → Alta rápida* es la forma más rápida para el día a día: escribe el **importe** y el **concepto**, y Kash rellena cuenta, categoría y forma de pago con lo que usaste la última vez para ese concepto. Los chips de abajo son tus transacciones habituales: un toque y listo.

### Gastos e ingresos
En *Gastos* o *Ingresos* pulsa **Nuevo** (o la tecla **N**). Los campos obligatorios son importe, fecha, concepto, cuenta y forma de pago. **Ctrl + Enter** guarda.

Extras del formulario de gasto:

- **Escanear ticket**: haz una foto del ticket y Kash lee el importe, la fecha y el comercio. Si ya has comprado antes ahí, propone también categoría, concepto, cuenta y forma de pago. Los campos leídos se marcan con un icono para que los revises. La foto queda adjunta y la puedes ver después con *Ver ticket*.
- **Etiquetas**: marca gastos que cruzan categorías (#viaje-roma, #reforma) para sumarlos luego en *Informes → Etiquetas*.
- **Compartido**: indica qué parte del gasto pone otra persona. Lo que te deben se acumula en *Gastos compartidos*, donde lo **liquidas** cuando te pagan.
- **Dividir**: reparte un ticket en varias categorías (p. ej. comida y droguería del súper).

Al borrar un gasto, ingreso o traspaso aparece un aviso con **Deshacer** durante unos segundos. Los listados se pueden buscar, ordenar y **exportar a Excel**.

### Traspasos
Mueven dinero entre dos cuentas tuyas (p. ej. de la nómina a la de ahorro). Restan de la cuenta origen y suman a la de destino, pero **no cuentan como gasto ni como ingreso**: úsalos siempre para estos movimientos o tus métricas saldrán infladas.

## 4. Importar extractos del banco

*Operaciones → Importar extracto* es la forma de cargar meses o un año entero sin teclear.

1. Elige la **cuenta** y suelta uno o varios ficheros **CSV, Excel o PDF** del banco (máx. 10 MB cada uno).
2. Pulsa **Previsualizar**. Verás cada movimiento con su tipo (gasto o ingreso), categoría y concepto propuestos.
   - Los **posibles duplicados** (ya registrados) vienen marcados y excluidos.
   - Los que encajan con una **regla** vienen ya categorizados.
3. Revisa el **efecto en el saldo** de cada cuenta. Si el saldo que tienes en Kash ya es el de hoy en el banco, marca **"El saldo actual ya incluye estos movimientos"**: se registran sin sumarse otra vez y la cuenta sigue cuadrando.
4. Corrige lo que haga falta (puedes asignar categoría a varias filas a la vez) e **importa**.
5. Si te has equivocado, **Deshacer importación** elimina todo lo importado en esa tanda y deja el saldo como estaba.

**Reglas de categorización.** Una regla dice "si el texto del movimiento contiene *mercadona, lidl* → Alimentación / Supermercado". Créalas desde la previsualización (selecciona una fila → *Crear regla*) o en *Operaciones → Reglas de categorización*.

**Banco conectado: apuntar a mano o solo revisar.** Las dos formas conviven:
- Lo que llega del banco y aún no has revisado **ya cuenta** en el dashboard (margen, ritmo, tasa de ahorro, gasto por categoría) y en los presupuestos, con la categoría que propone Kash. Se indica como "por revisar".
- Arriba del dashboard ves cuándo se leyó el banco por última vez y cuántos movimientos tienes por revisar; el menú *Nuevos del banco* lleva el mismo contador.
- En *Mi perfil → Conexión con tu banco* puedes activar **Crear solos los movimientos claros**: lo que encaja con una regla se crea sin pasar por la bandeja. Lo ves en *Nuevos del banco* y puedes deshacerlo.
- Lo que apuntes a mano lleva un ✓ cuando el banco lo confirma. Si a los 5 días no aparece en el banco, *Nuevos del banco* te avisa para que lo revises.
- Los cargos que el banco aún no ha contabilizado llegan marcados como *Pendiente en el banco* y se sustituyen solos cuando se contabilizan.
- Un objetivo de ahorro puede ligarse a una cuenta: su progreso es el saldo de esa cuenta.

**Reglas con el banco conectado.** En *Nuevos del banco* los movimientos llegan agrupados por comercio: clasifica el grupo una vez y se aplica a todos. Para no tener que buscar:
- Los chips de cada fila son tus categorías más usadas; al elegir una se rellena el concepto que más usas con ella.
- El comercio que manda el banco se pone como proveedor, y si el banco indica el tipo de comercio (supermercado, restaurante…) se propone la categoría que ya tengas con ese nombre.
- **Crear regla** en una fila o grupo propone ya el texto estable ("MERCADONA", sin números de tarjeta) y la aplica al momento al resto de la bandeja.
- Si cambias a mano cómo viene clasificado un comercio, Kash te ofrece crear la regla; y si lo clasificas igual dos veces, la crea solo y te avisa.
- En *Reglas de categorización* verás las reglas que Kash te sugiere por lo que ya has clasificado; puedes crearlas todas de una vez o ignorarlas.

> **Para cargar un año:** importa primero un solo mes y crea reglas para todo lo que se repite. Después importa el resto del año: casi todo saldrá categorizado y solo tendrás que revisar lo que quede sin categoría.

## 5. Automatizar lo que se repite

En *Programación* creas **gastos, ingresos y traspasos programados** (alquiler, nómina, suscripciones, aportación mensual al ahorro). Indicas importe, frecuencia (diario, semanal, mensual o anual) y fecha de inicio, y Kash los registra solo en cada fecha. Puedes pausarlos sin borrarlos.

Kash también detecta gastos que se repiten en tu histórico y te sugiere programarlos.

**Cuentas remuneradas.** Si tu cuenta paga intereses (p. ej. Trade Republic), pulsa **Remunerar** en *Cuentas*: se abre un ingreso programado de esa cuenta con la opción *Cuenta remunerada* activada. Indica el **interés anual (TAE)**, la forma de pago y la fecha del primer abono. En cada ejecución Kash abona el interés sobre el saldo de la cuenta en ese momento (mensual = TAE ÷ 12; con 10.000 € al 2,25 %, 18,75 € al mes). Es una aproximación: el banco calcula sobre el saldo de cada día y puede descontar retenciones, así que concilia de vez en cuando.

## 6. Planificar y analizar

- **Presupuestos del mes**: pon un límite mensual a cada categoría. Kash avisa al llegar al 80 % y al superarlo, en esta pantalla, en el dashboard y al registrar el gasto.
- **Objetivos de ahorro**: crea una meta con importe y, si quieres, fecha límite (un viaje, un coche, un fondo de emergencia). Ve **aportando** o **retirando** dinero, y Kash te dice cuánto tendrías que ahorrar al mes para llegar a tiempo.
- **Etiquetas**: total gastado por cada etiqueta, sumando todas las categorías.
- **Presupuesto (informe)**: elige un rango de fechas y descarga el informe de ingresos y gastos en **PDF** o **Excel**.
- **Mi Portfolio**: registra tus inversiones (acciones, ETF, cripto, fondos…) con cantidad y precio de compra. Kash consulta el precio actual y te muestra el valor, la ganancia o pérdida y la variación del día. Se puede importar y exportar.

> **Empezar con tu cartera actual:** importa un *CSV Genérico* con una fila por posición (cantidad actual, precio medio y la fecha de hoy) y después importa solo las operaciones posteriores a esa fecha. El dinero que compra acciones regístralo como gasto en la categoría **Inversión** (y las ventas como ingreso en esa misma categoría): no cuentan en el ritmo de gasto, la tasa de ahorro ni el colchón, pero el saldo de la cuenta cuadra. Los dividendos e intereses sí son ingresos: ponlos en otra categoría. Las ventas no se importan del bróker: tras vender, edita la cantidad de la posición.

## 7. Tu perfil

En el menú de usuario → *Mi perfil* puedes:

- Cambiar tus datos, la contraseña y la foto.
- **Descargar una copia de seguridad** completa de tus datos en JSON.
- **Crear un token** para el Atajo de iPhone y registrar gastos sin abrir la app. Crear uno nuevo invalida el anterior.

## 8. Buenas prácticas

- **Registra en el momento** (alta rápida o foto del ticket) o importa el extracto una vez a la semana. Lo que se deja para fin de mes se olvida.
- **Usa traspasos** para mover dinero entre tus cuentas, nunca un gasto más un ingreso.
- **Concilia una vez al mes**: en *Cuentas*, el botón **Conciliar** compara el saldo de Kash con el que te dice el banco y, si no cuadra, te enseña los últimos movimientos para encontrar lo que falta.
- **Pocas categorías, bien elegidas**: 8–12 categorías son suficientes. El detalle va en los conceptos y las etiquetas.
- **Programa lo fijo** y pon **presupuesto** a las 2–3 categorías donde más se te va el dinero.

## 9. Preguntas frecuentes

**¿Por qué mi tasa de ahorro sale del 100 % o muy negativa?** Faltan movimientos ese mes: hay ingresos sin gastos, o al revés. Completa el mes, por ejemplo importando el extracto.

**El saldo de una cuenta no coincide con el del banco.** Usa **Conciliar** en *Cuentas*: escribe el saldo del banco y Kash te muestra la diferencia y los últimos movimientos para localizar lo que falta o está duplicado. Si la diferencia no tiene explicación, desde ahí mismo puedes crear un ajuste. En una cuenta vinculada al banco, el ajuste pone directamente el saldo real del banco, sin crear ningún movimiento.

**Compro acciones y me sube el gasto del mes.** Pon esos movimientos en una categoría llamada **Inversión** (o Inversiones): Kash los excluye de las métricas de gasto e ingreso.

**¿Puedo deshacer una importación?** Sí, con *Deshacer importación* al terminar. Más tarde, filtra por fecha en Gastos o Ingresos y borra lo que sobre.

**¿Mis datos están seguros?** El acceso va con tu usuario y contraseña, y cada usuario solo ve sus datos. Puedes descargar una copia de seguridad cuando quieras desde tu perfil.

**¿Funciona en el móvil?** Sí. Desde el navegador del móvil puedes añadirla a la pantalla de inicio y usarla como una app.

¿Más dudas? Pulsa el icono **?** de cada pantalla para ver su glosario, o entra en *Ayuda → Centro de Ayuda*.
