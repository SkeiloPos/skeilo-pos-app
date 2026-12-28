# Spec: HU-010 — Consultar datos de pago desde el menú QR

## 1. Contexto

El comensal solo veía el número de cuenta/QR de un método de transferencia (p. ej. Nequi) **una
sola vez**, en el paso 3 del checkout (`transfer-details-step.component.ts`, spec 092/130/132).
Si confirmaba "Enviar pedido" sin alcanzar a hacer la transferencia (petición original del
usuario: salió de esa pantalla con apuro), no existía ningún camino para volver a consultar esos
datos — el pedido queda "por transferencia — en verificación" en "Mis pedidos", pero esa tarjeta
no repite la cuenta ni el QR, y el checkout ya no es accesible una vez el pedido fue enviado
(`CheckoutProgressStore` se limpia tras `submitCart`).

Esta historia agrega una nueva opción "Pago" en la barra inferior del menú QR (mismo nivel que
"Inicio", "Mis pedidos", "Carrito" y "Salir"), que muestra en cualquier momento los datos de
**todos los métodos de transferencia activos del negocio** — no el de una orden puntual. Se
decidió así (no "solo el método de la orden pendiente") porque el resumen de orden que ve el
comensal (`CurrentPaymentAttemptSummary`, `dining.interface.ts`) no expone `payment_method_id` ni
`transfer_method_id`, solo `payment_method_name` — en un pago mixto ese nombre es "Pago mixto", no
el método de transferencia real, así que no hay forma de identificar con certeza la cuenta exacta
de una orden sin cambios de backend. Mostrar todos los métodos activos sí es 100% derivable del
lado del cliente con el contrato ya existente (`GET /cart/payment-methods`).

Este repo es solo frontend (Angular) — no hay cambios de backend en esta historia.

**Ampliación (a pedido del usuario, tras el primer QA):** la lista de cuentas sola responde
"dónde transferir", pero no "cuánto". Se agrega un recordatorio arriba de esa lista con el monto
exacto que el comensal aún debe transferir, cuando tiene un pedido propio con un intento de pago
sin confirmar que no es 100% en efectivo — reutilizando los únicos datos que
`CurrentPaymentAttemptSummary` ya expone (`payment_method_name`, `cash_amount`/
`transfer_amount` en pago mixto) más `orderTotal()` para una transferencia pura. Sigue sin
identificar la cuenta exacta de esa orden (ver Fuera de alcance): el recordatorio da el monto y
un nombre de método, la lista de abajo sigue dando las cuentas.

## 2. Criterios de aceptación

```gherkin
Escenario: Flujo feliz — consultar los datos de pago sin haber hecho ningún pedido
  Dado un comensal con sesión activa en el menú QR
  Cuando toca "Pago" en la barra inferior
  Entonces ve una tarjeta por cada método de transferencia activo del negocio (no en efectivo)
  Y cada tarjeta muestra sus campos de texto (p. ej. número de cuenta) con botón "Copiar"
  Y sus campos de imagen (p. ej. el QR) con botón "Guardar QR"

Escenario: Flujo feliz — volver a consultar los datos tras enviar un pedido por transferencia
  Dado un comensal que ya envió un pedido eligiendo "Nequi" y no alcanzó a transferir
  Cuando vuelve al menú QR y toca "Pago" en la barra inferior
  Entonces ve de nuevo el número de cuenta y el QR de Nequi, igual que en el paso 3 del checkout

Escenario: Caso de borde — negocio que solo acepta efectivo
  Dado un tenant sin ningún método de pago con is_cash=false activo
  Cuando el comensal toca "Pago"
  Entonces ve un estado vacío: "Este negocio solo acepta pagos en efectivo"

Escenario: Caso de borde — la sección persiste en la URL
  Dado un comensal en la sección "Pago"
  Cuando recarga la página
  Entonces sigue viendo la sección "Pago" (la sección viaja en el query param de la URL, no en
  estado suelto, igual que "Mis pedidos")

Escenario: Flujo feliz — recordatorio de cuánto falta transferir (ampliación)
  Dado un comensal con un pedido propio, no cancelado, con un intento de pago sin confirmar
  por transferencia pura (no en efectivo)
  Cuando toca "Pago"
  Entonces ve, antes de la lista de cuentas, "Tienes un pago pendiente" con el nombre del método
  y el monto exacto a transferir (el total del pedido)

Escenario: Flujo feliz — recordatorio en un pago mixto
  Dado un comensal con un pedido propio en pago mixto, con la porción de transferencia sin confirmar
  Cuando toca "Pago"
  Entonces el recordatorio muestra solo la porción a transferir (`transfer_amount`), no el total
  del pedido, con la etiqueta "Transferencia de tu pago mixto" (no "Pago mixto": ese nombre no
  identifica ninguna cuenta real)

Escenario: Caso de borde — sin recordatorio cuando no hace falta
  Dado que el comensal no tiene ningún pedido propio, o solo tiene pedidos Pagados, cancelados,
  o 100% en efectivo
  Cuando toca "Pago"
  Entonces no ve ningún recordatorio de pago pendiente, solo la lista de cuentas
```

## 3. Reglas de negocio

- **R1.** La pestaña "Pago" está siempre visible en la barra inferior, sin condición (igual que
  "Mis pedidos") — el estado vacío cubre el caso sin métodos de transferencia.
- **R2.** Lista únicamente los métodos con `type === 'transfer'` de
  `DinerService.getPaymentMethods()` (`GET /cart/payment-methods`) — ni los de efectivo
  (`is_cash: true`) ni "Pago mixto" (`type === 'mixed'`, mismo discriminador que ya usa
  `payment-method-step.component.ts:155/161/190`): ese último es `is_cash: false` pero no tiene
  cuenta propia (`payment_info` vacío, `cash-amount-step.component.ts:133` ya lo excluye con el
  mismo filtro por `type`), así que filtrar solo por `is_cash` pintaba una tarjeta vacía.
- **R2b.** Con al menos un método, un texto introductorio aclara que son "las cuentas habilitadas
  por el negocio para recibir transferencias" y recuerda transferir el valor exacto y mostrar el
  comprobante al personal — mismo copy en espíritu que el aviso ya existente del paso 3 del
  checkout, pero hablando de todas las cuentas a la vez, no de un pedido puntual.
- **R3.** Cada campo de `payment_info` se pinta según su `format` en `fields`
  (`PaymentMethodField`), mismo criterio que el paso 3 del checkout (FR-011/FR-012/FR-013 de
  spec 034): `text`/`numeric` → texto + botón "Copiar"; `image` → `<img>` + botón "Guardar QR".
- **R4.** No depende de ninguna orden ni de `current_payment_attempt`: es el estado vigente de
  medios de pago del tenant, no un historial por pedido — por diseño (ver Contexto), evita
  depender de datos que el backend no expone hoy del lado del comensal.
- **R5.** Reutiliza la caché en memoria de `CheckoutProgressStore.paymentMethods` si el comensal
  ya pasó por el checkout en esta sesión de navegador, para no repetir la llamada a red; si está
  vacía, la carga una sola vez al entrar por primera vez a la sección.
- **R6.** La sección viaja en el query param `v` de la URL (mismo mecanismo que `'pedidos'`), así
  que sobrevive a una recarga y al botón atrás.
- **R7 (ampliación).** Un recordatorio de "pago pendiente" aparece arriba de la lista de cuentas
  cuando `myOrders()` tiene al menos un pedido no cancelado con `current_payment_attempt` sin
  confirmar (`status !== 'confirmado'`) que no es 100% en efectivo (`!is_cash`). El monto a
  mostrar:
  - Transferencia pura (`cash_amount` ausente): `orderTotal(order)` — el total del pedido, porque
    todo se paga por ese único método.
  - Pago mixto (`cash_amount` presente): `transfer_amount` — solo la porción a transferir; la
    porción en efectivo se paga en persona, no es de interés en esta pantalla.
    La etiqueta del método es `payment_method_name` tal cual en transferencia pura (p. ej. "Nequi");
    en pago mixto se reemplaza por "Transferencia de tu pago mixto" porque "Pago mixto" no
    identifica ninguna cuenta real (ver Contexto/Fuera de alcance).

## 4. Contrato

Ninguno nuevo — reutiliza `GET /cart/payment-methods` (`DinerService.getPaymentMethods()`), ya
consumido por el checkout (`CheckoutProgressStore`, `transfer-details-step.component.ts`).

## 5. Fuera de alcance

- Cualquier cambio de backend (incluyendo exponer `payment_method_id`/`transfer_method_id` en
  `CurrentPaymentAttemptSummary` para identificar la cuenta exacta de una orden puntual).
- El recordatorio de monto (R7) no identifica CUÁL cuenta de la lista corresponde a esa orden —
  solo el monto y un nombre de método; la lista de cuentas sigue siendo general, no por pedido.
- Cualquier acción desde el recordatorio (reintentar pago, subir comprobante, ir al pedido): es
  de solo lectura, ese flujo sigue viviendo en la tarjeta de "Mis pedidos".
- Desglose del estado de la porción en efectivo de un pago mixto (confirmada o no) — eso ya lo
  muestra la tarjeta de "Mis pedidos"; aquí solo interesa lo que falta transferir.

## 6. Verificación

- Frontend: `src/app/modules/tables/components/payment-methods-info.component.spec.ts` (nuevo) —
  render de campos texto/imagen, copiar, descargar, caso sin métodos.
- Frontend: `public-menu.component.spec.ts` — casos nuevos para el botón "Pago" (navega a
  `?v=pago`, pinta la lista, estado vacío, conserva el token de sesión en la URL) y para el
  recordatorio de monto pendiente (transferencia pura, pago mixto, sin recordatorio cuando no
  aplica).
