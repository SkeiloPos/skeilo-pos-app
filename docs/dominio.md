# Dominio de SkeiloPOS

> Dominio **real**, extraído del código (`src/app/modules/*/interfaces/*.ts`, `src/app/core/**`),
> cruzado con `docs/prd.md`, `docs/ficha-producto.md` y `docs/auditoria-legado.md`. No describe
> comportamiento ideal: describe lo que el frontend ya modela y consume hoy de la API REST
> (`/api/v1/*`). Este repo es solo frontend; los nombres "reales" de tablas/columnas se infieren de
> los comentarios `Mirrors backend X` y de los nombres de payload en snake_case que viajan a la API.

## 0. Cómo leer este documento

- **Negrita** en una definición = el término que hay que usar en código, specs y conversación — el
  lenguaje ubicuo.
- `código` = nombre literal en TypeScript/API.
- Cada entidad cita el archivo de interfaces donde vive.
- La sección 5 junta las inconsistencias entre PRD/ficha de producto y el código real: no se
  resolvieron por decisión propia, quedan para decidir con el responsable de producto.

---

## 1. Glosario (lenguaje ubicuo)

| Término                                                       | Definición                                                                                                                                                                                                                         | Ejemplo en el código                                                                 |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | --------- | ------- |
| **Tenant**                                                    | Un negocio cliente del SaaS (una heladería). Aísla datos vía esquema/host.                                                                                                                                                         | `Tenant` (`super-admin/interfaces/tenant.interface.ts`): `schema`, `host`, `plan_id` |
| **Plan**                                                      | Suscripción del tenant; limita recursos y módulos habilitados.                                                                                                                                                                     | `PlanSummary.modules: { inventario, promociones, cocina }`                           |
| **Mesa** (`Table`)                                            | Mesa física del local, identificada por número y con un QR propio.                                                                                                                                                                 | `Table` (`tables/interfaces/table.interface.ts`): `number`, `qr_token`, `status`     |
| **Sesión de mesa** (`TableSession`)                           | El tiempo en que una mesa está "abierta" para un grupo de comensales; agrupa sus pedidos y su cuenta. Una activa por mesa.                                                                                                         | `TableSession` (`tables/interfaces/dining.interface.ts`)                             |
| **Comensal / participante** (`SessionParticipant`)            | Una persona sentada en la mesa dentro de una sesión; puede entrar por QR o ser creada por el staff (sin QR) para dividir cuenta.                                                                                                   | `SessionParticipant`: `display_name`, `display_label`                                |
| **Pedido** (`DiningOrder` / `Order`)                          | Un pedido de productos, de mesa, mostrador o domicilio. Tiene ciclo de vida propio, independiente del pago.                                                                                                                        | `DiningOrder` (`tables/interfaces/dining.interface.ts`): `status`, `payment_status`  |
| **Ítem de pedido** (`DiningOrderItem`)                        | Una línea del pedido: una variante, su cantidad, opciones y adiciones.                                                                                                                                                             | `DiningOrderItem.estado_cocina`                                                      |
| **Carrito** (`CartResponse`)                                  | El pedido en construcción del comensal anónimo por QR, antes de enviarlo (`submit`). Vive en el backend, no en el navegador.                                                                                                       | `tables/interfaces/diner.interface.ts`                                               |
| **Producto** (`Product`)                                      | Un artículo vendible del menú (ej. "Ensalada de frutas").                                                                                                                                                                          | `products/interfaces/product.interface.ts`                                           |
| **Presentación** (catálogo, `Presentation`)                   | Un tamaño/formato reutilizable del catálogo del negocio (ej. "Pequeño", "Mediano"), compartido entre productos.                                                                                                                    | `presentations/interfaces/presentation.interface.ts`                                 |
| **Variante** (`Variant`)                                      | El punto de precio concreto de un producto para una presentación (ej. "Ensalada · Pequeño = $8.000"). El negocio la llama **"presentación" del producto**; el código la llama `Variant`/`VariantResponse` — ver inconsistencia §5. | `products/interfaces/product.interface.ts`                                           |
| **Grupo de opciones** (`OptionGroup`)                         | Un conjunto de opciones que el cliente elige dentro de una variante (ej. "Sabores"), con cuántas debe elegir.                                                                                                                      | `OptionGroup`: `min_select`, `max_select`, `pricing_type`                            |
| **Opción** (`Option`)                                         | Un valor elegible dentro de un grupo (ej. "Fresa"); puede descontar inventario y cobrar recargo.                                                                                                                                   | `Option.inventory_item_id`                                                           |
| **Adición / topping** (`MenuTopping` / producto `is_topping`) | Un producto marcado como adición, ofrecible dentro de otro producto además de venderse solo.                                                                                                                                       | `Product.is_topping`, `topping_ids`                                                  |
| **Receta** (`RecipeItem`)                                     | Insumos fijos que una variante consume siempre, sin que el cliente elija.                                                                                                                                                          | `RecipeItem`: `inventory_item_id`, `quantity`                                        |
| **Insumo** (`InventoryItem`)                                  | Materia prima o producto empacado que se controla en inventario y se descuenta al vender.                                                                                                                                          | `inventory/interfaces/inventory.interface.ts`                                        |
| **Movimiento (de inventario)** (`InventoryMovement`)          | Una entrada/salida del kardex de un insumo (ajuste, compra, consumo).                                                                                                                                                              | `InventoryMovement.signed_quantity`                                                  |
| **Compra** (`Purchase`)                                       | Una compra de insumos a un proveedor, con sus líneas.                                                                                                                                                                              | `inventory/interfaces/inventory.interface.ts`                                        |
| **Proveedor** (`Supplier`)                                    | Entidad externa a la que se le compran insumos.                                                                                                                                                                                    | `suppliers/interfaces/supplier.interface.ts`                                         |
| **Insumo-proveedor** (`SupplierItem`)                         | La relación proveedor↔insumo: en qué presentación, a qué costo y si es el proveedor preferido.                                                                                                                                     | `supplier-items/interfaces/supplier-item.interface.ts`                               |
| **Unidad de medida** (`UnitMeasure`)                          | Unidad de un insumo o de una línea de compra, con su factor de conversión a la unidad base de su grupo.                                                                                                                            | `core/interfaces/unit-measure.interface.ts`                                          |
| **Promoción** (`Promotion`)                                   | Descuento vigente sobre un conjunto de variantes; agrupa una o más reglas.                                                                                                                                                         | `promotions/interfaces/promotion.interface.ts`                                       |
| **Regla (de promoción)** (`PromotionRule`)                    | Combinación concreta de tipo/valor/cantidad mínima + su propio conjunto de variantes, dentro de una promoción.                                                                                                                     | `PromotionRule.variants`                                                             |
| **Caja** (`CashRegister`)                                     | Una caja física/lógica del negocio, independiente de quién la usa.                                                                                                                                                                 | `cash-register/interfaces/cash.interface.ts`                                         |
| **Turno (de caja)** (`CashShift`)                             | El período entre abrir y cerrar una caja; **arqueo** y **cierre** pertenecen al turno, no a la caja.                                                                                                                               | `CashShift`: `opening_amount`, `status: 'open'                                       | 'closed'` |
| **Movimiento de caja** (`CashMovement`)                       | Ingreso, egreso o retiro manual de efectivo/dinero dentro de un turno, fuera del flujo de venta.                                                                                                                                   | `CashMovement.kind: MovementKind`                                                    |
| **Arqueo** (`Reconciliation`)                                 | El cálculo que compara lo esperado contra lo contado al cerrar el turno. El cliente nunca envía el efectivo contado; lo calcula el servidor a partir de las denominaciones.                                                        | `cash-register/interfaces/cash.interface.ts`                                         |
| **Venta** (`Sale`)                                            | El comprobante emitido y pagado de un cobro — lo que PRD/ficha llaman "cobro". Tiene su propio consecutivo fiscal.                                                                                                                 | `sales/interfaces/sales.interface.ts`: `Sale.status: 'issued'                        | 'paid'    | 'void'` |
| **Método de pago** (`PaymentMethod`)                          | Un medio de pago activo del tenant (efectivo, tarjeta, transferencia…), tomado de un catálogo de plataforma.                                                                                                                       | `sales/interfaces/sales.interface.ts`                                                |
| **Intento de pago** (`PaymentAttempt`)                        | Un intento de pago de un pedido (sobre todo del menú QR): puede quedar pendiente, confirmarse o rechazarse antes de convertirse en venta.                                                                                          | `tables/interfaces/dining.interface.ts`                                              |
| **Usuario** (`TenantUser` / `User`)                           | Una persona con acceso al sistema dentro de un tenant, con un rol.                                                                                                                                                                 | `users/interfaces/user-profile.interface.ts`, `core/interfaces/user.interface.ts`    |
| **Rol** (`RoleName`)                                          | `ADMIN`, `CASHIER`, `MESERO` o `KITCHEN`; determina qué puede hacer y ver el usuario.                                                                                                                                              | `RoleName`                                                                           |
| **Tablero de cocina** (`KitchenBoard`)                        | Vista de las tarjetas de pedidos agrupadas por estado de preparación, para el rol `KITCHEN`.                                                                                                                                       | `kitchen/interfaces/kitchen-board.interface.ts`                                      |
| **Categoría** (`Category`)                                    | Agrupador de productos en el menú/carta.                                                                                                                                                                                           | `categories/interfaces/category.interface.ts`                                        |

---

## 2. Entidades y objetos de valor

Convención: **Entidad** tiene `id` propio y ciclo de vida; **Objeto de valor** no tiene identidad
propia, solo importa por sus atributos (va embebido en una entidad o en un payload).

### 2.1 Catálogo / menú

- **Entidad `Product`** (`product.interface.ts`): `id, category_id, name, preparation_type
('prepared'|'packaged'), image_url, active, available, created_at`. El detalle (`ProductDetail`)
  añade `code, description, tracks_inventory, is_topping, visible_en_qr, variants[], topping_ids[]`.
- **Entidad `Variant`**: `id, product_id, sku, price, active, presentation_id, presentation_name,
name?`. Vive dentro de un `Product`; no se vende suelta.
- **Entidad `OptionGroup`**: `id, name, min_select, max_select, pricing_type
('incluido'|'con_recargo'), selection_mode ('conteo'|'cantidad'), options[]`.
- **Entidad `Option`**: `id, option_group_id, name, extra_price, inventory_item_id?,
item_quantity, active`.
- **Entidad `Category`**: `id, name, description, active, visible_en_qr, display_order,
presentations[]`.
- **Entidad `Presentation`** (catálogo): `id, name, active`.
- **Objeto de valor `RecipeItem`**: `{ inventory_item_id, quantity }` — fijo, sin id propio, vive
  embebido en una `Variant`.
- **Objeto de valor `VariantOptionGroup`**: `{ option_group_id, min_select, max_select,
quantity_per_option }` — cuánto descuenta cada grupo **en esta variante concreta**; el mismo
  grupo puede descontar distinto en una presentación pequeña que en una grande.
- **Entidad `Promotion`**: `id, name, status ('draft'|'active'|'paused'|'finished'), starts_at,
ends_at, days_of_week, start_time, end_time, visible_en_qr, rules[]`.
- **Entidad `PromotionRule`**: `id, type ('percent'|'package_price'), value, min_qty,
condition_text, variants[]` — vive dentro de una `Promotion`, pero tiene `id` propio porque se
  referencia en conflictos (409) y en el snapshot de venta.
- **Objeto de valor `PromotionVariant`**: `{ product_variant_id, description, unit_price }`.

### 2.2 Inventario y compras

- **Entidad `InventoryItem`** (insumo): `id, code, name, unit_measure_id, type
('raw_material'|'packaged'), current_stock, min_stock, unit_cost, active,
preferred_supplier_name`. `current_stock` es de solo lectura tras crear: solo cambia por
  movimientos.
- **Entidad `InventoryMovement`**: `id, inventory_item_id, type, quantity, signed_quantity, reason,
reference_type, reference_id, moved_at` — el kardex; nunca se edita, solo se agrega.
- **Entidad `Purchase`**: `id, supplier_id, invoice_number, status
('draft'|'partial'|'received'), total, purchased_at, voided_at, voided_by, isIncomplete, items[]`.
- **Objeto de valor `PurchaseItem`**: línea de una compra, con su propia conversión de unidad
  (`conversion_factor_applied`, `quantity_base`, `cost_base`) — no existe fuera de su `Purchase`.
- **Entidad `Supplier`**: `id, name, tax_id, phone, email, active, is_system`.
- **Entidad `SupplierItem`**: `id, supplier_id, inventory_item_id, unit_measure_id, presentation,
conversion_factor, last_cost, active, preferred` — relación proveedor↔insumo con identidad
  propia (se referencia por `id` en compras).
- **Entidad `UnitMeasure`**: `id, name, abbreviation, factor_to_base, group_id, is_base, active`.
- **Entidad `UnitMeasureGroup`**: `id, name, units[]` — agrupa unidades que se pueden convertir
  entre sí (ej. gramos↔kilos); `base_unit` es la de referencia del grupo.

### 2.3 Mesas, sesiones y pedidos

- **Entidad `Table`**: `id, number, name, qr_token, active, status
('libre'|'ocupada'|'reservada'|'pendiente_pago')`.
- **Entidad `TableSession`**: `id, dining_table_id, status, opened_at, closed_at,
billing_mode ('unified'|'split'), participants[]`.
- **Entidad `SessionParticipant`**: `id, display_name, display_label, status, joined_at,
expires_at, closed_at` — identidad del comensal dentro de la sesión; `display_label` (no
  `display_name`) es lo que se muestra, porque se desambigua ("Ana (2)").
- **Entidad `DiningOrder`**: `id, channel ('POS'|'QR_MENU'|'WHATSAPP'|'API'), order_type
('DINE_IN'|'TAKEAWAY'|'DELIVERY'), status, payment_status, table_session_id, participant_id,
dining_table_id, items[], billing, kitchen_status`.
- **Entidad `DiningOrderItem`**: `id, product_variant_id, combo_id?, participant_id, quantity,
unit_price, estado_cocina, options[], toppings[]`. La asignación a comensal es **por ítem**, no
  por pedido (lo que permite dividir cuenta exacto).
- **Objeto de valor `DiningOrderItemOption` / `DiningOrderItemTopping`**: selección congelada en
  el ítem, con nombre resuelto por el backend como respaldo si la opción cambia después.
- **Objeto de valor `OrderBilling`**: desglose económico ya resuelto por el servidor
  (`state, source, subtotal, discount, total, promotions[]`) — la UI nunca recalcula.
- **Entidad `PaymentAttempt`**: `id, order_id, payment_method_id, status
('pendiente'|'confirmado'|'rechazado'), amount_received, change_amount, rejection_reason,
cash_amount, transfer_amount` — vive mientras el pedido del QR espera validación humana.
- **Objeto de valor `KitchenCard`**: proyección de solo lectura de un pedido para el tablero de
  cocina (`kitchen/interfaces/kitchen-board.interface.ts`); no se persiste aparte, se deriva de
  `DiningOrder`+`items`.

### 2.4 Comensal (QR, anónimo)

- **Objeto de valor `CartResponse`**: el carrito completo del comensal; cada mutación devuelve el
  objeto entero (no hay operaciones incrementales en el cliente).
- **Objeto de valor `SessionOpenResponse`**: identidad temporal del comensal (`participant_id,
session_token, display_label`) — no hay cuenta ni contraseña; el `session_token` firmado es la
  única credencial.
- **Entidad `CartItemResponse`**: `id, product_variant_id, quantity, unit_price, options[],
toppings[]` — línea del carrito, con `id` propio porque se edita/elimina individualmente.

### 2.5 Caja y ventas

- **Entidad `CashRegister`**: `id, name, active`.
- **Entidad `CashShift`**: `id, cash_register_id, user_id, opening_amount, opened_at, closed_at,
counted_amount, status ('open'|'closed'), closed_by_user_id`.
- **Entidad `CashMovement`**: `id, cash_shift_id, kind ('ingreso'|'egreso'|'retiro'), amount,
payment_method_id, category, occurred_at`.
- **Objeto de valor `Reconciliation`**: el arqueo calculado del turno (`sales_by_method[],
ingresos, egresos, retiros, expected, counted_amount, difference`) — no tiene `id` propio, se
  deriva 1:1 de un `CashShift`.
- **Entidad `Sale`**: `id, cash_shift_id, user_id, subtotal, discount, tax, tip, total,
paid_amount, change_given, status ('issued'|'paid'|'void'), items[], payments[], invoice,
dining_table`.
- **Objeto de valor `SaleInvoice`**: `{ prefix, number }` — el consecutivo fiscal.
- **Entidad `PaymentMethod`**: `id, catalog_id, name, type, is_cash, active, is_complete,
payment_info`.

### 2.6 Identidad y plataforma

- **Entidad `Tenant`**: `id, name, schema, plan_id, host, timezone, created_at`.
- **Entidad `TenantUser`**: `id, name, email, phone, active, role_name, tenant_id`.
- **Objeto de valor `BackendUser`** (claims del JWT): `email, name, uid, tenant_id,
is_super_admin, role, must_change_password` — no es la entidad `TenantUser`, es la identidad tal
  como viaja en el token.
- **Entidad `PendingInvitation`**: `id, name, email, role_name, sent_at` — un usuario invitado que
  aún no activó su cuenta.
- **Objeto de valor `PlanSummary`**: `plan_name, ciclo_facturacion, plan_vence_en, vencido,
resources (Record<string, ResourceUsage>), modules (ModuleAccess)`.

---

## 3. Agregados y la regla que protege cada uno

Un agregado es lo que se guarda/valida junto, con una raíz que protege su regla. Marcado 🔒 la
invariante tal como el código y los comentarios de spec la documentan.

| Agregado (raíz)               | Miembros                                                                 | Regla que protege                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------------------------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`Product`**                 | `Variant[]`, y por variante `RecipeItem[]` + `VariantOptionGroup[]`      | 🔒 El backend no admite creación anidada real, pero el **guardado** (`POST`/`PATCH /products`) es transaccional sobre el árbol completo: nombre de presentación único por producto, reemplazo total de `variants[]` al editar (ausente = no tocar, presente = reemplazo). El frontend lo modela como un _draft_ (`ProductDraft`) justamente porque el agregado real vive en el backend, no en varias llamadas sueltas.                                                                                                |
| **`TableSession`**            | `SessionParticipant[]`, y transitivamente los `DiningOrder` de la sesión | 🔒 Como máximo una sesión **activa** por mesa. El cierre (`POST /table-sessions/{id}/close`) exige `billing_mode` y cobra **todas** las órdenes facturables de la sesión salvo que se use `/charge` con `order_ids` (spec 156) — `/close` nunca cobra un subconjunto.                                                                                                                                                                                                                                                 |
| **`DiningOrder`**             | `DiningOrderItem[]` (con sus `options[]`/`toppings[]`)                   | 🔒 `version` es un backstop de doble clic: toda mutación que compromete dinero (`block`, `checkout-and-send`) exige el `version` vigente y responde `409` si no coincide — nadie paga/bloquea dos veces el mismo pedido en una carrera. El estado de cocina de cada ítem **sigue** al del pedido (no tiene transición propia), salvo un ítem agregado después de `entregado`.                                                                                                                                         |
| **`CashShift`**               | `CashMovement[]`, `Reconciliation` (derivada)                            | 🔒 El cliente **nunca** envía el efectivo contado: el cierre (`POST /cash/shifts/{id}/close`) solo acepta `denominations[]` y el servidor calcula `counted_amount`/`difference`. Enviar un total directo se rechaza con `422` (spec 121, D-1). Un turno cerrado es inmutable; solo se le puede leer el reporte.                                                                                                                                                                                                       |
| **`Purchase`**                | `PurchaseItem[]`                                                         | 🔒 Un borrador (`status: 'draft'`) puede quedar incompleto (`isIncomplete`) solo si se pidió explícitamente (`allow_incomplete`, spec 140); de lo contrario toda línea debe cuadrar. Una compra anulada (`voided_at`) no se reabre: anular es terminal.                                                                                                                                                                                                                                                               |
| **`Promotion`**               | `PromotionRule[]` (y por regla, `PromotionVariant[]`)                    | 🔒 Solo en `draft` se agregan/quitan/editan reglas; la máquina de estados es fija (`PROMOTION_TRANSITIONS`: `draft→{active,finished}`, `active→{paused,finished}`, `paused→{active,finished}`, `finished` terminal). Dos reglas de la **misma** promoción no pueden compartir variante (409 `RuleVariantConflictError`); dos promociones activas tampoco pueden solaparse en una variante (409 `OverlapConflictError`). Un precio de paquete que no sea un descuento real se rechaza (409 `PackageNotDiscountError`). |
| **`Sale`**                    | `SaleItem[]`, `SalePayment[]`, `SaleInvoice`                             | 🔒 Es un comprobante emitido: una vez `issued`/`paid`, sus líneas y pagos son snapshot congelado (los nombres de opción y de método de pago se guardan por si el catálogo cambia después). Solo `status` puede moverse a `void`, nunca se "edita" una venta.                                                                                                                                                                                                                                                          |
| **`CartResponse`** (comensal) | `CartItemResponse[]` (con `options[]`/`toppings[]`)                      | 🔒 Vive en el backend, no en el navegador: toda mutación devuelve el carrito completo recalculado (precios, descuentos, ajustes automáticos de cantidad) — el cliente nunca es la fuente de verdad del total.                                                                                                                                                                                                                                                                                                         |
| **`UnitMeasureGroup`**        | `UnitMeasure[]`                                                          | 🔒 Siempre hay exactamente una unidad `is_base` por grupo; reasignar la base o borrar una unidad en uso se bloquea con `409` y la lista de `blocking_units`.                                                                                                                                                                                                                                                                                                                                                          |

---

## 4. Eventos de dominio

El código **ya emite** eventos de dominio en tiempo real — no hay que inventarlos, están en
`core/realtime/realtime-event.model.ts` como espejo de `app/core/events.py` del backend. Todos
están en pasado, llevan versión monótona (`v`) y son delgados (ids + lo mínimo, nunca el objeto
completo):

| Evento                         | Dispara cuando                                                                         | Payload (sin el id/versión)                             |
| ------------------------------ | -------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `order.created`                | Se crea un pedido                                                                      | `table_session_id, dining_table_id, items_count, total` |
| `order.confirmed`              | El cajero "Recibe" el pedido (`pendiente → confirmado`)                                | `table_session_id, status`                              |
| `order.delivered`              | Se "Entrega" el pedido completo                                                        | `table_session_id, status`                              |
| `order.item_kitchen_changed`   | Cambia `estado_cocina` de un ítem                                                      | `item_id, estado_cocina`                                |
| `order.item_addon_added`       | Se agrega una adición a una línea ya persistida                                        | `item_id, option_name, quantity`                        |
| `order.item_voided`            | Se anula un ítem                                                                       | `item_id, motivo, replacement_item_id`                  |
| `order.cancelled`              | Se cancela el pedido completo                                                          | `motivo`                                                |
| `order.sent_to_kitchen`        | El pedido entra a la cola de cocina (primera vez)                                      | `kitchen_status: 'SIN_PREPARAR'`                        |
| `order.kitchen_status_changed` | Una tarjeta del tablero de cocina cambia de columna                                    | `kitchen_status, version`                               |
| `session.bill_changed`         | La cuenta de la sesión quedó desactualizada (sin recalcularla en el evento)            | `table_session_id`                                      |
| `payment.completed`            | Se emite una venta/pago                                                                | `sale_id, total, billing_mode, invoice`                 |
| `session.closed`               | Se cierra la sesión de mesa (pagada, barrida o liberada)                               | `dining_table_id, reason`                               |
| `table.status_changed`         | Cambia el estado visible de una mesa                                                   | `table_number, status`                                  |
| `notification.created`         | El centro de notificaciones genera un aviso                                            | `event_type, related_entity_type/id, summary`           |
| `menu.updated`                 | Un admin cambia visibilidad del menú QR (categoría/producto/promoción)                 | _(sin payload adicional — recarga por REST)_            |
| `availability.changed`         | Cambia la disponibilidad (manual o por inventario) de uno o varios productos/variantes | `changes[], refresh`                                    |

Además, `core/notifications/notification.model.ts` persiste estos mismos eventos como
`NotificationItem` (histórico, con `attended_at`) para el centro de notificaciones — es la
proyección "leída/pendiente" de los mismos eventos de dominio, no un evento distinto.

**Eventos que tendría sentido introducir** (hoy no existen ni como evento ni como campo explícito,
se infieren de comentarios de spec que describen el mismo hecho de otra forma):

- `cash_shift.closed` / `cash_shift.opened`: el cierre/apertura de turno no emite evento de
  tiempo real hoy (solo se refleja al recargar caja); sería simétrico con `session.closed`.
- `purchase.received`: la recepción de una compra (`PurchaseReceivePayload`) tampoco emite evento;
  el inventario se refresca por recarga manual, no por push.

---

## 5. Contextos delimitados

El código no está organizado en "bounded contexts" explícitos (es una app Angular con módulos por
pantalla), pero el lenguaje y los agregados ya se agrupan naturalmente en estos contextos. Las
fronteras son las de la API real (prefijos de ruta), no una propuesta nueva:

1. **Catálogo / Menú** — `products`, `categories`, `option-groups`, `presentations`,
   `promotions`, `unit-measures`. Dueño de `Product`, `Variant`, `OptionGroup`, `Promotion`.
   Expone `GET /menu` como vista pública de solo lectura hacia el contexto de Comensal.
2. **Inventario y Compras** — `inventory`, `suppliers`, `supplier-items`. Dueño de
   `InventoryItem`, `Purchase`, `Supplier`. Se relaciona con Catálogo solo por `inventory_item_id`
   (una `Option`/`RecipeItem` referencia un insumo, no lo contiene).
3. **Mesas, Sesiones y Pedidos** (staff) — `tables`, `orders`, `kitchen`. Dueño de `Table`,
   `TableSession`, `DiningOrder`, y de la proyección `KitchenCard`. Es, según la auditoría, el
   contexto más grande y más cambiado del repo (`pos-terminal.store.ts`, 3 970 líneas).
4. **Comensal (QR)** — mitad de `tables/interfaces/diner.interface.ts` + `menu` público. Modelo de
   identidad y auth **distinto** (anónimo, `session_token`) del resto del sistema; reutiliza
   `DiningOrder` en lectura pero tiene su propio `CartResponse` como agregado de escritura.
5. **Caja y Ventas** — `cash-register`, `sales`. Dueño de `CashShift`, `CashMovement`, `Sale`,
   `PaymentMethod`. Es quien **emite** el comprobante final; Mesas/Pedidos solo dispara el cobro
   (`pay`, `checkout-and-send`, `close`) pero no es dueño de `Sale`.
6. **Identidad y Plataforma** — `auth`, `users`, `super-admin`, `plan`, `settings`
   (`tenant-legal`). Dueño de `Tenant`, `TenantUser`, `BackendUser`/JWT, `PlanSummary`. Es
   transversal: todos los demás contextos dependen de su `tenant_id`/rol, pero él no depende de
   ninguno.
7. **Reportes** — `reports`, `dashboard`. Contexto de solo lectura: no tiene agregados propios,
   proyecta datos de Caja/Ventas e Inventario (`SalesSummary`, `ProfitabilityReport`,
   `LowStockIngredient`).

La auditoría (`docs/auditoria-legado.md` §5) ya señala el problema de frontera más concreto: `core`
y `shared` (que deberían ser transversales) importan hoy directo de módulos de negocio concretos
(`modules/plan`, `modules/tables`, `modules/products`) — las fronteras de contexto de arriba están
en el lenguaje y en la API, pero no todavía en las dependencias de carpetas del frontend.

---

## 6. Inconsistencias entre PRD/ficha de producto y el código (sin resolver por mi cuenta)

- **"Presentación" vs `Variant`.** El negocio (PRD, ficha de producto, UI) llama **presentación**
  al punto de precio de un producto ("Ensalada · Pequeño"). El código lo modela como `Variant` /
  `VariantResponse` en la API, y reserva el nombre `Presentation` para el catálogo de tamaños
  reutilizables (`presentations` module). Son dos conceptos relacionados con nombres parecidos en
  español pero distintos en inglés — fuente real de confusión al hablar con el agente o con
  negocio. **Pendiente de decidir**: ¿renombrar `Variant`→algo más explícito en el código, o
  aceptar que "presentación" (negocio) = `Variant` (código) y documentarlo así de una vez?
- **`KitchenStatus` significa dos cosas distintas según el módulo.** En
  `tables/interfaces/dining.interface.ts`, `KitchenStatus` es el estado de un **ítem**
  (`'pendiente'|'entregado'|'cancelado'`). En `kitchen/interfaces/kitchen-board.interface.ts`,
  el mismo nombre de tipo describe el estado del **pedido completo** en la cola de cocina
  (`'SIN_PREPARAR'|'EN_PROGRESO'|'LISTO'`) — y de hecho el campo del pedido se llama
  `kitchen_status`, distinto de `estado_cocina` del ítem. Mismo nombre de tipo, dos dominios de
  valores y dos niveles (ítem vs. pedido) completamente distintos. **Pendiente**: renombrar uno de
  los dos tipos para que dejen de competir por el mismo nombre.
- **"Cobro" (PRD/ficha) cubre dos entidades distintas en el código: `PaymentAttempt` y `Sale`.**
  El ciclo "mesa → pedido → cocina → **cobro** → caja" de la ficha de producto no distingue el
  intento de pago (QR, pendiente de validar por el cajero) de la venta ya emitida. El código sí
  distingue: un `PaymentAttempt` puede **rechazarse** y nunca convertirse en `Sale`. Vale la pena
  que la próxima spec que toque "cobro" aclare cuál de los dos es.
- **Combos existen en el código pero no tienen entidad propia documentada.** `DiningOrderItem` y
  `OrderItemPayload` aceptan un `combo_id` (alternativa a `product_variant_id`), pero no hay
  ningún módulo ni interfaz de "Combo" en el frontend — el concepto vive solo como un id suelto
  que viaja a una API que el frontend no modela. Ni el PRD ni la ficha de producto mencionan
  combos. **Pendiente**: confirmar si combos es una feature viva (y entonces falta modelarla en el
  frontend) o deuda de un feature retirado.
- **"Inventario" (ficha de producto, paso 5 del ciclo) no distingue Insumos de Compras/Proveedores
  como lo hace el código.** El PRD (`docs/prd.md` hallazgo del ítem 16) y la memoria del proyecto
  confirman que "Insumos" ya es su propio módulo (`/inventory/items`) separado de "Proveedores"
  (`suppliers`) — la ficha de producto, al describir el ciclo en una frase, los funde en un solo
  paso "inventario". No es un error, pero una spec nueva sobre inventario debe decidir contra cuál
  de los tres (insumos, proveedores, relación insumo-proveedor) escribe sus reglas.
