# Spec: HU-018 — Dividir la cuenta de un pedido de mesa y cobrarla con mínima fricción

## 1. Contexto

El cajero necesita repartir los productos de un pedido de mesa en varias "cuentas" de pago —no
necesariamente una por comensal— y cobrar cada una por separado, sin que eso le cueste más de
un puñado de clics.

Investigación previa a esta spec (entrevista + lectura de código, `pos-backend` y
`pos-heladeria`):

- El backend y el store de Angular ya implementan la mecánica de fondo (spec 164, nov-2026):
  `POST /orders/{id}/split` (una cuenta independiente por línea), `POST
  /orders/{id}/items/{itemId}/split-to-new` (cuenta nueva a partir de un ítem, cantidad parcial
  incluida), `POST /orders/{id}/items/{itemId}/move` (mover un ítem o cantidad parcial a una
  cuenta ya existente) y `POST /orders/merge` (fusionar cuentas). Los cuatro respetan pedidos ya
  pagados (los bloquean) y no generan efectos de cocina.
- `pos-terminal.store.ts` ya tiene `splitOrder()`/`moveItem()`/`splitItemToNewOrder()` llamando a
  esos endpoints, pero **ningún botón de la UI los invoca hoy** — un commit de rediseño visual
  (28-dic-2026) los retiró del panel de pedido al reestructurar el header. Solo sobrevivió el
  picker "Mover a cuenta…" (mover ítems completos uno por uno a una cuenta ya creada), el camino
  de alta fricción actual.
- Cobrar varias cuentas juntas en una sola transacción ya es posible en el backend (`order_ids`
  en `/charge`/`/close`, spec 156), pero en el store solo existen los extremos "cobrar
  exactamente una" (`selectChargeOrderOnly`) o "cobrar todas" (`chargeAllOrders`) — no hay forma
  de marcar un subconjunto arbitrario.
- **Precedente explícito ya descartado (spec 046, 28-ago-2026, decisión del dueño del
  producto)**: el reparto por comensal (`order_items.participant_id`, `billing_mode='split'`,
  factura individual por comensal) y "combinar método de pago" se eliminaron a propósito de toda
  la app. El backend aún los soporta, pero **esta historia no los reabre** — la cuenta dividida
  de esta spec siempre se cobra con `billing_mode='unified'`, un único método por cuenta.

El dueño del producto, entrevistado para esta spec, pidió explícitamente:

- Un sistema de agrupación **flexible**: el pedido arranca como una sola cuenta con todos sus
  productos; el cajero decide cómo agruparlos para cobrar, sin asumir 1 producto = 1 persona.
- Poder crear cuentas, agregar/mover productos entre ellas, repartir cantidades de una misma
  línea repetida (p. ej. 3 hamburguesas iguales → 2 y 1), fusionar y eliminar cuentas, todo
  editable antes de cobrar nada.
- Al cobrar, poder **seleccionar varias cuentas ya separadas y cobrarlas juntas** en una sola
  transacción.
- Alcance **solo mesas** (no pedidos de mostrador).
- No inventar funcionalidad de backend nueva — reutilizar lo ya implementado (spec 164/156) — y
  que ninguna agrupación se convierta en "un pedido independiente" mientras se sigue editando
  (solo al cobrarla).

## 2. Decisión de diseño: borrador en el frontend, materializado solo al cobrar

Para cumplir "reutilizar el backend ya existente" y "no convertir en pedido independiente hasta
cobrar" a la vez, las cuentas en construcción viven como **estado local del store** mientras se
editan — crear cuenta, mover/asignar producto, repartir cantidad, fusionar o eliminar una cuenta
borrador son operaciones síncronas, sin ninguna llamada al backend, reversibles con solo cerrar
el panel. Invariante que el store mantiene en todo momento:

```
cantidad_original_de_la_línea = Σ cantidades asignadas a cuentas borrador + cantidad disponible
```

Solo al pulsar "Cobrar" sobre una cuenta borrador (o sobre varias a la vez), el store la
materializa llamando, en el orden que haga falta, a `splitItemToNewOrder`/`moveItem` (ya
existentes) para crear el pedido hermano real con exactamente esos ítems/cantidades, y acto
seguido dirige al cajero al cobro ya existente, acotado a esos `order_id` nuevos. Si el cajero
cierra el panel sin cobrar nada, el pedido original queda intacto: nada se tocó en el backend.

## 3. Criterios de aceptación

```gherkin
Escenario: Flujo feliz — crear dos cuentas a partir de un pedido y cobrar una sin afectar la otra
  Dado un pedido de mesa entregado, sin ningún pago registrado, con 3 líneas de producto
  Cuando el cajero abre "Dividir cuenta", crea la Cuenta A con la línea 1, crea la Cuenta B con
    las líneas 2 y 3, y pulsa "Cobrar" solo sobre la Cuenta A
  Entonces se crea un pedido hermano real con la línea 1 y se cobra con un único método de pago
  Y la Cuenta B sigue pendiente, visible como su propia pestaña "Pedido N" de la mesa
  Y el pedido original (ahora solo con las líneas 2 y 3, si la Cuenta B no se materializó
    todavía) no se tocó en el backend hasta que la Cuenta B también se cobre

Escenario: Repartir cantidades de una misma línea repetida entre dos cuentas
  Dado un pedido con una línea "3x Hamburguesa clásica" sin pago registrado
  Cuando el cajero asigna 2 unidades a la Cuenta A y 1 unidad a la Cuenta B
  Entonces la cantidad disponible de esa línea en el pool baja a 0
  Y al cobrar ambas cuentas, cada pedido hermano resultante tiene su propia cantidad (2 y 1) de
    esa línea, con su precio proporcional

Escenario: Eliminar una cuenta borrador devuelve sus productos al pool
  Dado una cuenta borrador con 2 líneas asignadas, todavía sin cobrar
  Cuando el cajero la elimina
  Entonces esas 2 líneas vuelven a aparecer como cantidad disponible en el pool
  Y no se generó ninguna llamada al backend (la cuenta nunca se materializó)

Escenario: Fusionar dos cuentas borrador antes de cobrar
  Dado dos cuentas borrador, cada una con al menos una línea asignada
  Cuando el cajero fusiona la Cuenta B dentro de la Cuenta A
  Entonces la Cuenta A queda con la suma de las líneas de ambas (sumando cantidades si coincide
    la misma línea) y la Cuenta B desaparece del borrador

Escenario: Cobrar varias cuentas ya creadas juntas, en una sola transacción
  Dado una mesa con 3 pedidos (cuentas) ya separados, ninguno pagado
  Cuando el cajero marca 2 de esos 3 y pulsa "Cobrar selección"
  Entonces el cobro se hace en una sola operación para esos 2 pedidos (`order_ids`), sin afectar
    al tercero

Escenario: No se puede dividir un pedido ya cobrado, ni uno con una sola unidad facturable
  Dado un pedido de mesa ya con pago registrado, o un pedido con una sola unidad facturable en
    total (una única línea con cantidad 1, sin nada más que repartir)
  Cuando el cajero busca la opción "Dividir cuenta"
  Entonces no está disponible para ese pedido

Escenario: Una línea ya movida a una cuenta pagada no puede volver a tocarse
  Dado que la Cuenta A de un pedido dividido ya se cobró
  Cuando el cajero intenta mover o reasignar alguna de sus líneas
  Entonces el sistema lo impide (la misma regla que ya aplica el backend a un pedido pagado)
```

## 4. Reglas de negocio

- **R1.** Solo aplica a pedidos de mesa (`dining_table_id` no nulo) sin ningún pago registrado y
  con más de una unidad facturable en total entre sus líneas no canceladas/combo -- no "más de una
  línea" (`OrderItem` row): 3 unidades del mismo producto pueden llegar como una sola línea con
  `quantity: 3`, no como 3 filas separadas, y el backend ya reparte cantidad parcial de una sola
  línea entre cuentas (spec 164, `split-to-new`/`move` con `quantity`). Sin 2+ unidades en total,
  "Dividir cuenta" no se ofrece.
- **R2.** Las líneas de combo (`combo_id` no nulo) quedan fuera del borrador en esta primera
  versión — no se dividen ni se mueven por componente; siguen la vía normal del pedido que las
  contiene. Fuera de alcance, ver §5.
- **R3.** Crear, mover/asignar, repartir cantidad, fusionar y eliminar una cuenta borrador son
  operaciones **locales** (sin HTTP) mientras no se cobren — ver §2.
- **R4.** Al cobrar una o varias cuentas borrador, el store las materializa con
  `splitItemToNewOrder`/`moveItem` (spec 164) y abre el cobro ya existente acotado a los
  `order_id` resultantes, con `billing_mode='unified'` — nunca `'split'` por comensal (spec 046
  sigue retirado, no se reabre).
- **R5.** El cobro de varias cuentas ya existentes (materializadas en esta sesión o de una
  división anterior) en una sola transacción reutiliza `order_ids` (spec 156); la selección deja
  de ser solo "una" o "todas" — admite cualquier subconjunto marcado a mano.
- **R6.** Una cuenta borrador o ya materializada con algún pago registrado no admite más
  cambios (mover, repartir, fusionar, eliminar) — mismo guardia que ya aplica el backend
  (`_assert_not_paid`).
- **R7.** Cerrar el panel de división sin cobrar ninguna cuenta no dispara ninguna llamada al
  backend — el pedido original queda exactamente como estaba.

## 5. Fuera de alcance

- Reparto por comensal con factura individual y "combinar método de pago" (spec 046) — no se
  reabren.
- Pedidos de mostrador sin mesa.
- Dividir o mover líneas de combo por componente.
- Nuevos endpoints de backend: toda la materialización reutiliza `split-to-new`/`move`/`merge`
  ya existentes (spec 164) y el cobro por subconjunto ya existente (spec 156).
- Deshacer una cuenta ya cobrada (una vez pagada, es definitiva — igual que cualquier otro cobro
  del sistema).

## 6. Verificación

- Frontend: `pos-terminal.store.characterization.spec.ts` (fija el comportamiento actual de
  `splitOrder`/`moveItem`/`splitItemToNewOrder`/`selectChargeOrderOnly`/`chargeAllOrders` antes
  de esta historia) + `pos-terminal.store.spec.ts` (nuevos casos del borrador: crear/mover/
  repartir/fusionar/eliminar cuenta, materialización al cobrar, selección múltiple de cuentas ya
  existentes) + `bill-split-drawer.component.spec.ts` (nuevo componente).
- Manual (dev server): dividir un pedido entregado con 3 hamburguesas iguales en 2 cuentas
  (2/1), cobrar una sin afectar la otra, fusionar dos cuentas borrador, eliminar una cuenta
  borrador (los productos vuelven al pool), seleccionar 2 cuentas ya creadas y cobrarlas juntas
  en una sola transacción — confirmar el estado contra `GET /table-sessions/{id}/bill`.
