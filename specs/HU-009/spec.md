# Spec: HU-009 — Envío a cocina opcional al cobrar

> Implementada en dos repos: `pos-backend` (`feature/envio-cocina-opcional-cobro`, commit
> `1be1ecd`) y este repo, `pos-heladeria` (`feature/envio-cocina-opcional-cobro`, commit
> `76b5d9d`). Esta spec documenta el comportamiento ya construido — se escribe junto con el
> código, no antes, porque la historia llegó como una petición directa del usuario sin spec
> previa en `specs/`.

## 1. Contexto

Antes de esta historia, al cobrar una sesión de mesa con el módulo de Cocina activo, el backend
(`_charge_session`, `table_sessions/service.py`) enviaba el pedido a cocina automáticamente, en
el mismo paso del cobro — sin que el cajero pudiera decidirlo, y sin distinguir si el pedido
venía del menú QR o lo creó el propio cajero (canal `POS`). El usuario pidió descartar ese
automatismo: que el cajero decida, desde el mismo modal de cobro, si el pedido se envía a cocina
en ese momento o se queda cobrado a la espera de enviarlo manualmente (ya existente,
`POST /orders/{id}/send-to-kitchen`).

El cobro de pedido de mostrador (`checkout-and-send`/`pay`, sin mesa) ya era 100% manual desde
antes de esta historia (ajuste previo, spec interna 157) — no auto-enviaba. Aun así, el usuario
pidió que el checkbox exista también ahí, para que el cajero no tenga que salir del modal de
cobro a buscar el botón "Enviar a cocina" por separado.

## 2. Criterios de aceptación

```gherkin
Escenario: Flujo feliz — cobrar una mesa sin marcar el checkbox
  Dado que la mesa 4 tiene un pedido entregado, canal QR_MENU, con el módulo de Cocina activo
  Cuando el cajero cobra la cuenta sin marcar "Enviar a cocina al cobrar"
  Entonces el pedido queda con payment_status PAID y kitchen_status en NULL
  Y no aparece en el tablero de cocina hasta que alguien lo envíe manualmente

Escenario: Flujo feliz — cobrar una mesa marcando el checkbox
  Dado el mismo pedido de arriba
  Cuando el cajero marca "Enviar a cocina al cobrar" y cobra la cuenta
  Entonces el pedido queda PAID y kitchen_status en SIN_PREPARAR en la misma operación
  Y aparece de inmediato en el tablero de cocina

Escenario: Flujo feliz — cobrar un pedido de mostrador marcando el checkbox
  Dado un pedido de mostrador (canal POS, sin mesa) creado por el cajero, pendiente de cobro
  Cuando el cajero marca "Enviar a cocina al cobrar" y pulsa "Cobrar"
  Entonces el pedido se cobra (checkout-and-send) y, justo después, se envía a cocina
  (POST /orders/{id}/send-to-kitchen) en la misma interacción

Escenario: Caso de error — el checkbox no se ofrece sin el módulo de Cocina
  Dado un tenant cuyo plan no incluye el módulo "cocina"
  Cuando el cajero abre el modal de cobro (de sesión de mesa o de mostrador)
  Entonces no ve el checkbox "Enviar a cocina al cobrar"
```

## 3. Reglas de negocio

- **R1.** El checkbox arranca **desmarcado** siempre (decisión explícita del usuario): cobrar ya
  no envía a cocina por sí solo salvo que el cajero lo pida en esa misma operación.
- **R2.** El checkbox solo se muestra con el módulo de Cocina activo (`PlanSummaryService.includes('cocina')`
  en frontend, `has_module_access(db, tenant, "cocina")` en backend) — mismo criterio que ya
  usaba el auto-envío retirado.
- **R3.** Aplica igual a pedidos canal `POS` y `QR_MENU`: `_charge_session` nunca distinguió por
  canal para este chequeo (solo filtraba por `dining_table_id is not None`), y esta historia no
  cambia eso.
- **R4.** El cobro de pedido de mostrador (`checkout-and-send`) sigue sin enviar a cocina por sí
  mismo — el checkbox de ese modal no cambia el contrato de ese endpoint; en vez de eso, el
  frontend encadena una llamada aparte al endpoint manual ya existente
  (`store.sendToKitchen(orderId)`) solo si el cajero lo pidió.
- **R5.** Al cambiar de cuenta/pedido seleccionado, el checkbox vuelve a su default (desmarcado)
  — no debe arrastrar la elección de un cobro anterior a otro.

## 4. Contrato

**Backend — `CloseSessionIn` (`POST /table-sessions/{id}/charge` y `.../close`):**

```
send_to_kitchen: bool = False
```

Si `True` y el módulo de Cocina está activo, cada pedido de mesa que esa llamada deja en
`payment_status='PAID'` se envía a cocina de inmediato (reutilizando `_apply_kitchen_send`, ya
idempotente). Si `False` u omitido, el pedido queda cobrado con `kitchen_status=NULL`.

**Frontend — `CloseSessionPayload`** (`dining.interface.ts`): agrega `send_to_kitchen?: boolean`,
mapeado 1:1 al campo del backend.

**Frontend — `PosTerminalStore.checkoutAndSend`:**

```
checkoutAndSend(payments: PaymentLine[], sendToKitchen = false): Promise<boolean>
```

Si el cobro tiene éxito y `sendToKitchen` es `true`, encadena `this.sendToKitchen(order.id)`
(método ya existente, con su propio manejo de `ALREADY_IN_KITCHEN`).

## 5. Fuera de alcance

- Cualquier evento realtime/SSE nuevo para anunciar "cobrado, pendiente de enviar a cocina" — no
  existe hoy y esta historia no lo agrega; el tablero de cocina simplemente no muestra el pedido
  hasta el envío manual.
- Cambiar el comportamiento de `checkout-and-send`/`pay_order` (mostrador) en el backend — ya era
  manual antes de esta historia.

## 6. Verificación

- Backend: `app/characterization_tests/test_table_sessions_service.py` — casos
  `test_charge_session_con_cocina_activa_y_send_to_kitchen_envia_a_cocina_tras_cobrar` y
  `test_charge_session_con_cocina_activa_sin_send_to_kitchen_no_envia_a_cocina` (y los demás de
  ese archivo, sin regresiones).
- Frontend: `session-bill-panel.component.spec.ts`, `pos-checkout-panel.component.spec.ts` y
  `pos-terminal.store.spec.ts` (describe `checkbox "Enviar a cocina al cobrar"` y los dos nuevos
  casos de `PosTerminalStore.checkoutAndSend`).
