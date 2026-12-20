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

## 4. Contrato

Ninguno nuevo — reutiliza `GET /cart/payment-methods` (`DinerService.getPaymentMethods()`), ya
consumido por el checkout (`CheckoutProgressStore`, `transfer-details-step.component.ts`).

## 5. Fuera de alcance

- Cualquier cambio de backend (incluyendo exponer `payment_method_id`/`transfer_method_id` en
  `CurrentPaymentAttemptSummary` para identificar la cuenta exacta de una orden puntual).
- Vincular la pantalla de "Pago" a una orden específica o a su estado de verificación — eso sigue
  viviendo en la tarjeta de "Mis pedidos".

## 6. Verificación

- Frontend: `src/app/modules/tables/components/payment-methods-info.component.spec.ts` (nuevo) —
  render de campos texto/imagen, copiar, descargar, caso sin métodos.
- Frontend: `public-menu.component.spec.ts` — casos nuevos para el botón "Pago" (navega a
  `?v=pago`, pinta la lista, estado vacío, conserva el token de sesión en la URL).
