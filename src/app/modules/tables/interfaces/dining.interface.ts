// Tipos del lado **staff** del flujo de mesas (tags `orders` + `table-sessions`).
//
// El contrato del comensal (carrito, sesión, pedidos propios) vive en
// `diner.interface.ts`: son rutas públicas con un modelo de auth distinto y no
// deben mezclarse con estas.
//
// Ver `pos-backend/docs/flujo-qr.md`.

// ── Orders (`/orders`) ─────────────────────────────────────────────────────

export type OrderChannel = 'POS' | 'QR_MENU' | 'WHATSAPP' | 'API';

/** Cómo se atiende el pedido (spec 055). */
export type OrderType = 'DINE_IN' | 'TAKEAWAY' | 'DELIVERY';

/**
 * Ciclo de vida del **pedido**, independiente del de pago (spec 147: colapso
 * de 5 estados a 3; `confirmado` reintroducido después, a pedido del
 * usuario, como paso explícito de recepción).
 *
 * `pendiente` es el estado inicial de toda orden nueva, de cualquier canal;
 * "Recibir" (`POST /orders/{id}/confirm`, idempotente) la pasa a
 * `confirmado` -- el cajero la vio, sin tocar cocina ni pago. La única
 * acción "Entregar" (`POST /orders/{id}/deliver`) la pasa a `entregado`
 * junto con todos sus ítems (acepta tanto `pendiente` como `confirmado` como
 * origen). No hay paso intermedio por ítem.
 */
export type DiningOrderStatus =
  | 'pendiente'
  | 'confirmado'
  | 'entregado'
  | 'entregada'
  | 'cancelada';

/**
 * Estado de preparación por ítem (spec 147: colapso de 4 a 3). Sin acción
 * propia: siempre sigue el de su pedido (FR-022), salvo un ítem agregado
 * después de que el pedido ya está `entregado` (FR-002a), que nace
 * `pendiente` hasta la siguiente "Entregar".
 */
export type KitchenStatus = 'pendiente' | 'entregado' | 'cancelado';

/**
 * Una opción elegida junto con cuántas unidades de ella (spec 065,
 * `OptionSelectionIn`). `quantity` es opcional, default 1.
 */
export interface OrderOptionSelectionPayload {
  option_id: string;
  quantity?: number;
}

/**
 * spec 129: una adición (producto-topping) elegida para una línea de
 * `POST /orders` o `POST /orders/{id}/items` (`ToppingSelectionIn`, hermano de
 * `OrderOptionSelectionPayload`) -- resuelta en la MISMA transacción que crea
 * la línea, sin la llamada aparte que antes hacía `POST
 * /orders/items/{item_id}/toppings` por cada adición.
 */
export interface OrderToppingSelectionPayload {
  topping_product_id: string;
  quantity?: number;
}

/**
 * One line of a `POST /orders` (or `.../tables/{id}/items`) request
 * (`OrderItemIn`). Exactly one of `product_variant_id` / `combo_id` must be
 * set; a combo doesn't accept `options`.
 */
export interface OrderItemPayload {
  product_variant_id?: string;
  combo_id?: string;
  quantity?: number;
  options?: OrderOptionSelectionPayload[];
  toppings?: OrderToppingSelectionPayload[];
  notes?: string | null;
}

/** Body for `POST /orders` (`OrderCreate`). */
export interface OrderCreatePayload {
  channel?: OrderChannel;
  order_type?: OrderType;
  dining_session_id?: string | null;
  dining_table_id?: string | null;
  customer_name?: string | null;
  /** Solo aplican con `order_type: 'DELIVERY'` (spec 056). */
  delivery_address?: string | null;
  delivery_phone?: string | null;
  delivery_fee?: number | null;
  notes?: string | null;
  items: OrderItemPayload[];
  /**
   * Solo válido con `channel: 'POS'` (feature 028). El pedido se
   * crea **sin** descontar inventario ni ser visible en cocina — eso solo pasa
   * al llamar `POST /orders/{id}/checkout-and-send`. Así una orden de mostrador
   * que el cajero está armando no golpea cocina antes de estar pagada.
   */
  hold_for_payment?: boolean;
  /**
   * spec 111 (FR-011, RN4): un solo id por intento de "Crear pedido", reenviado sin cambios si
   * ese mismo intento se reintenta (p. ej. tras un error de red) — el backend lo usa para
   * devolver el pedido ya creado en vez de duplicarlo.
   */
  client_request_id?: string | null;
}

/** Selected option on an order item (`OrderItemOptionResponse`). */
export interface DiningOrderItemOption {
  id: string;
  option_id: string;
  quantity: number;
  /**
   * spec 089 (A-94): la opción es un adicional cobrado y consumido una sola vez por línea
   * (no por unidad de producto). Ausente = por unidad (líneas anteriores y de la terminal POS).
   */
  per_line?: boolean;
  /**
   * Nombre de la opción y de su grupo, resueltos por el backend en lectura
   * (spec 087, FR-015/A-89). Respaldo cuando la opción ya no está en el menú
   * vigente; opcionales porque un pedido recién creado puede traerlos en `null`.
   */
  name?: string | null;
  group_name?: string | null;
  /**
   * spec 123: `true` si esta adición se agregó después de que el pedido ya
   * tenía una `Sale` emitida -- se usa para pintar el badge "Modificada".
   */
  added_after_sale?: boolean;
}

/** spec 129: adición (producto-topping) adjunta a una línea -- hermano de
 *  `DiningOrderItemOption`, para sabores. */
export interface DiningOrderItemTopping {
  id: string;
  name?: string | null;
  quantity: number;
  unit_price: string;
  added_after_sale?: boolean;
}

/** One line of an order response (`OrderItemResponse`). Amounts are strings. */
export interface DiningOrderItem {
  id: string;
  product_variant_id: string;
  /**
   * Combo (selección explícita) que originó esta línea. Varias líneas del
   * mismo pedido comparten `combo_id`: son los componentes reales de un
   * mismo combo, cada uno con su propio `product_variant_id` y receta.
   */
  combo_id?: string | null;
  /**
   * Comensal al que se le cobra esta línea. La asignación es **por ítem**, no
   * por pedido: por eso la cuenta dividida es exacta aunque un pedido mezcle
   * personas. `null` = lo añadió el mesero.
   */
  participant_id?: string | null;
  quantity: number;
  unit_price: string;
  /**
   * spec 089 (A-94): adicionales cobrados UNA vez por línea (`unit_price` ya no los incluye en
   * las líneas nuevas del Menú QR). Ausente/`"0"` en toda línea anterior y en las de la terminal
   * POS: su `unit_price` sigue incluyendo los extras por unidad.
   */
  addons_total?: string;
  /** Total de la línea sin descuento: `unit_price × quantity + addons_total`. Ausente en respuestas de un backend anterior. */
  line_total?: string;
  /**
   * Precio/subtotal ya con el mejor descuento vigente aplicado al confirmar,
   * o `null`/ausente si ninguna promoción aplicó a esta línea (o es un
   * combo, que ahorra aparte), o si el pedido es anterior a esta spec.
   */
  discounted_unit_price?: string | null;
  discounted_line_total?: string | null;
  /** Estado de preparación de este ítem. */
  estado_cocina: KitchenStatus;
  /**
   * Versión del evento de tiempo real que emitió esta escritura. Solo lo
   * rellena `PATCH /orders/items/{id}/kitchen`, para que una pantalla que
   * parchee el ítem en local pueda descartar un evento en vuelo que lo
   * revertiría.
   */
  rt_v?: number | null;
  void_de?: string | null;
  notes?: string | null;
  options?: DiningOrderItemOption[];
  /** spec 129: adiciones (productos-topping) adjuntas a esta línea. */
  toppings?: DiningOrderItemTopping[];
}

/**
 * spec 089 (A-94): total de lista de una línea de pedido, sin descuento.
 *
 * `line_total` viene del backend; con un backend anterior (sin ese campo) se cae a
 * `unit_price × quantity + addons_total`, que para toda línea histórica (sin `addons_total`) es el
 * `unit_price × quantity` de siempre. **No** usar `unit_price × quantity` suelto: en las líneas
 * nuevas del Menú QR subcobraría los adicionales.
 */
export function lineTotalGross(
  item: Pick<DiningOrderItem, 'unit_price' | 'quantity' | 'addons_total' | 'line_total'>,
): number {
  if (item.line_total != null) return Number(item.line_total);
  return Number(item.unit_price) * item.quantity + Number(item.addons_total ?? 0);
}

/**
 * spec 089: total de la línea tal como se cobra — el `discounted_line_total` que el backend
 * congeló al confirmar (ya incluye los adicionales: una promoción no los descuenta) o, sin
 * descuento, el total de lista de `lineTotalGross`.
 */
export function lineTotal(
  item: Pick<
    DiningOrderItem,
    'unit_price' | 'quantity' | 'addons_total' | 'line_total' | 'discounted_line_total'
  >,
): number {
  return item.discounted_line_total != null
    ? Number(item.discounted_line_total)
    : lineTotalGross(item);
}

/** Body for `PATCH /orders/items/{id}/kitchen` (`KitchenTransitionIn`). */
export interface KitchenTransitionPayload {
  estado_cocina: KitchenStatus;
}

// ── Cobro / cierre (Fase 7) ────────────────────────────────────────────────

/** Una línea de pago (`PaymentIn`). */
export interface PaymentLine {
  payment_method_id: string;
  amount: number;
  reference?: string | null;
}

/** Body for `POST /orders/{id}/pay` (`PayIn`). */
export interface PayInPayload {
  cash_shift_id: string;
  discount: number;
  tax: number;
  tip: number;
  payments: PaymentLine[];
}

/** Body for `POST /orders/{id}/block` (`BlockIn`). */
export interface BlockPayload {
  version: number;
}

/** Body for `POST /orders/items/{id}/void` (`VoidItemIn`). */
export interface VoidItemPayload {
  motivo: string;
}

/** Body for `POST /orders/items/{id}/additions` (spec 123, `OptionSelectionIn`). */
export interface AddAdditionPayload {
  option_id: string;
  quantity: number;
}

/** Body for `POST /orders/items/{id}/toppings` (spec 129, `ToppingSelectionIn`). */
export interface AddToppingPayload {
  topping_product_id: string;
  quantity: number;
}

/** Body for `POST /orders/{id}/complementary-payment` (spec 123,
 *  `ComplementaryPaymentIn`) — siempre un único pago (FR-018). */
export interface ComplementaryPaymentPayload {
  cash_shift_id: string;
  payments: [PaymentLine];
}

// ── Pagos (spec 024) ────────────────────────────────────────────────────────

export type PaymentAttemptStatus = 'pendiente' | 'confirmado' | 'rechazado';

/**
 * Resumen del intento de pago vigente de la orden (`current_payment_attempt`
 * en `OrderResponse`). **No** trae `rejection_reason` — eso solo lo expone el
 * historial completo (`PaymentAttemptResponse`, `GET
 * /orders/{id}/payment-attempts`), que es la vista de cajero/back-office.
 */
export interface CurrentPaymentAttemptSummary {
  id: string;
  status: PaymentAttemptStatus;
  payment_method_name: string;
  is_cash: boolean;
  receipt_file_url: string | null;
  /**
   * Pago mixto (spec 130, FR-008) — `null`/ausente en cualquier intento no
   * mixto. Opcionales por el mismo motivo que en `DinerPaymentAttempt`: no
   * forzar a tocar cada literal ya escrito antes de esta spec.
   */
  cash_amount?: number | null;
  transfer_amount?: number | null;
  cash_confirmed_at?: string | null;
}

/** Vista de cajero de un intento de pago (`PaymentAttemptResponse`). */
export interface PaymentAttempt {
  id: string;
  order_id: string;
  payment_method_id: string;
  payment_method_name: string;
  is_cash: boolean;
  status: PaymentAttemptStatus;
  amount_received: string | null;
  change_amount: string | null;
  receipt_file_url: string | null;
  rejection_reason: string | null;
  resolved_by_user_id: string | null;
  resolved_at: string | null;
  created_at: string;
  /**
   * Pago mixto (spec 130, FR-008) — `null` en cualquier intento no mixto.
   * `cash_amount != null` es el mismo discriminador "este intento es mixto"
   * que usa el backend y el lado del comensal (`CurrentPaymentAttemptSummary`
   * arriba, `public-menu.component.ts`).
   */
  cash_amount: string | null;
  transfer_amount: string | null;
  transfer_method_id: string | null;
  cash_confirmed_at: string | null;
}

/**
 * Conjunto cerrado de motivos de rechazo (spec 132, FR-015) — espejo exacto
 * de `RejectionReason` (`pos-backend/app/models/order_payment_attempt.py`).
 * `422` desde el backend si se manda cualquier otro valor.
 */
export type RejectionReason =
  | 'cliente_no_muestra_app'
  | 'monto_no_coincide'
  | 'transferencia_no_completada'
  | 'cliente_se_niega_a_mostrar'
  | 'comprobante_sospechoso';

/** Etiquetas legibles para `RejectionReason`, en el mismo orden del selector. */
export const REJECTION_REASON_OPTIONS: { value: RejectionReason; label: string }[] = [
  { value: 'cliente_no_muestra_app', label: 'El cliente no muestra la app del banco' },
  { value: 'monto_no_coincide', label: 'El monto no coincide' },
  { value: 'transferencia_no_completada', label: 'La transferencia no se completó' },
  { value: 'cliente_se_niega_a_mostrar', label: 'El cliente se niega a mostrar el comprobante' },
  { value: 'comprobante_sospechoso', label: 'El comprobante parece sospechoso' },
];

/** Body de `POST /orders/payment-attempts/{id}/reject` (`PaymentAttemptRejectIn`). */
export interface PaymentAttemptRejectPayload {
  reason: RejectionReason;
}

/** Body de `POST /orders/payment-attempts/{id}/adjust-split` (spec 132, FR-013). */
export interface PaymentAttemptAdjustSplitPayload {
  cash_amount: number;
  transfer_amount: number;
  transfer_method_id?: string | null;
  payment_method_id?: string | null;
}

/** Una fila de `GET /orders/{order_id}/payment-events` (spec 132, FR-019). */
export interface PaymentEvent {
  action: string;
  entity: string;
  entity_id: string | null;
  user_name: string | null;
  at: string;
  payload: Record<string, unknown> | null;
}

/** Body de `POST /orders/payment-attempts/{id}/confirm-cash` (`PaymentAttemptConfirmCashIn`). */
export interface PaymentAttemptConfirmCashPayload {
  amount_received: number;
}

/**
 * Una entrada del snapshot de promociones aplicadas (`AppliedPromotionOut`).
 *
 * spec 094 (FR-011): es **una entrada por regla**, no por promoción — el motor
 * guarda una por cada regla que descontó, con su monto agregado. Por eso el
 * servidor agrupa por `promotion_id` antes de elegir la etiqueta de la fila de
 * descuento (research.md D6) y manda el resultado ya resuelto en
 * `OrderBilling.discount_label`. `rule_id` existe en el JSONB y el backend no
 * lo publica.
 */
export interface AppliedPromotion {
  promotion_id?: string | null;
  name?: string | null;
  /** Importe como `string`, igual que el resto de los montos de este archivo. */
  amount: string;
}

/**
 * Desglose económico del pedido, ya resuelto por el servidor (spec 094,
 * FR-024b, `OrderBillingSummary`).
 *
 * La pantalla **pinta lo que recibe**: no elige entre factura y pedido, no suma
 * y no resta (RN-001). `state` dice cuál de los tres casos de facturación es y
 * `source` de dónde salieron los importes (`'factura'` solo con
 * `state === 'factura_propia'`, donde FR-024 manda leer de la venta para que el
 * total sea idéntico al del módulo de Ventas por construcción).
 */
export interface OrderBilling {
  state: 'sin_factura' | 'factura_propia' | 'factura_agrupada';
  source: 'pedido' | 'factura';
  subtotal: string;
  discount: string;
  /** `null`/ausente ⇒ la fila de descuento usa la etiqueta "Descuento" (FR-009). */
  discount_label?: string | null;
  delivery_fee: string;
  total: string;
  promotions?: AppliedPromotion[];
  /** Condición de FR-018, resuelta en el servidor: hay ≥ 1 ítem no anulado y sus
   *  `line_total` suman `0`. Dispara el aviso de falta de detalle de precios. */
  sin_detalle_de_precios: boolean;
}

/** Estado de pago de la orden (spec 146, A-150; spec 147: colapso de 3 a 2
 * valores), independiente de `status`. */
export type OrderPaymentStatus = 'UNPAID' | 'PAID';

/** Response of `POST /orders` and `GET /orders` (`OrderResponse`). */
export interface DiningOrder {
  id: string;
  channel: string;
  order_type?: string | null;
  status: DiningOrderStatus;
  /** spec 146 (FR-002): independiente de `status` -- una orden puede estar
   *  `status='pendiente'` con `payment_status='PAID'` si el pago se confirmó
   *  en el mismo acto de creación. Opcional por compatibilidad con un
   *  backend anterior a esta spec, que no lo enviaba. */
  payment_status?: OrderPaymentStatus;
  version?: number;
  /** Sesión de mesa a la que pertenece (agrupa los pedidos de todos los comensales). */
  table_session_id?: string | null;
  /** Comensal que lo envió; `null` si lo creó el staff. */
  participant_id?: string | null;
  dining_table_id?: string | null;
  customer_name?: string | null;
  /** spec 076, Historia 4: nombre para mostrar del usuario de staff (Cajero o
   *  Mesero, sin distinción de rol) que creó el pedido. `null` si lo envió el
   *  comensal por QR (`user_id` nulo en el backend). */
  staff_user_name?: string | null;
  /** Solo presentes cuando `order_type === 'DELIVERY'` (spec 056). */
  delivery_address?: string | null;
  delivery_phone?: string | null;
  delivery_fee?: number | null;
  notes?: string | null;
  /** spec 087 (FR-006): número de pedido de mesa, estable dentro del turno de
   *  caja en que se creó. `null` para TAKEAWAY/DELIVERY y para pedidos
   *  anteriores a esta spec. */
  table_order_number?: number | null;
  created_at: string;
  items?: DiningOrderItem[];
  /** `null` si nunca se inició ningún intento de pago (spec 024). */
  current_payment_attempt?: CurrentPaymentAttemptSummary | null;
  /**
   * Computado (spec 029): `true` si ya existe una `Sale` para este pedido —
   * la señal real de "ya está pagado", distinta de `status` (que nunca llega
   * a `'pagada'` en los caminos QR/mostrador vigentes, ver `deriveTableStatus`).
   */
  paid?: boolean;
  /**
   * spec 123: saldo pendiente generado por adiciones agregadas a una línea
   * después de que el pedido ya tenía una `Sale` emitida, aún sin cobrar
   * (computado, no una columna). `"0"`/ausente cuando no hay saldo pendiente.
   */
  pending_balance?: string;
  /**
   * spec 154 (FR-005/FR-013/FR-014): modalidad de pago del menú QR del plan
   * vigente del tenant, computada por el servidor — solo viaja en las
   * respuestas de `cart/router.py` (comensal anónimo); `null`/ausente en
   * cualquier endpoint de staff (POS/caja/cocina/terminal de mesas).
   */
  qr_payment_instruction_mode?: 'PAY_AFTER_RECEIVING' | 'PAY_BEFORE_RECEIVING' | null;
  /**
   * spec 094 (FR-011): descuento agregado congelado en el pedido. Campo crudo,
   * publicado para otros consumidores — el Detalle de Orden **no lo consume**
   * (research.md D16).
   */
  discount?: string;
  /** spec 094 (FR-011): campo crudo, igual que `discount`. La pantalla no lo lee. */
  applied_promotions?: AppliedPromotion[];
  /**
   * spec 094 (FR-024b): desglose ya resuelto por el servidor. **Solo lo rellena
   * `GET /orders/{id}`**; en el listado llega `null` a propósito (D3).
   *
   * Los tres campos de arriba son **opcionales** para que un frontend nuevo
   * contra un backend anterior compile y funcione: ausente o `null` significa
   * "no pintar el resumen", **nunca** cero (D15). La pantalla lee `billing` y
   * nada más — es su única fuente, para no crear dos fuentes de verdad (D16).
   */
  billing?: OrderBilling | null;
  /**
   * spec 120 (corrección FR-012): referencia real de la factura emitida para
   * esta orden ("A-000004"), o `null`/ausente si todavía no tiene `Sale`.
   * **Solo lo rellena `GET /orders/{id}`** -- mismo criterio que `billing`
   * (D3/D15): no se calcula por fila en el listado, y su ausencia nunca se
   * reemplaza por un valor inventado.
   */
  invoice_reference?: string | null;
  /**
   * spec 120 (corrección FR-012): nombre real del método de pago usado, leído
   * de la venta (`Sale.payments`) -- a diferencia de `current_payment_attempt`,
   * que queda vacío para los pedidos cobrados por mostrador (nunca crean un
   * intento de pago). **Solo lo rellena `GET /orders/{id}`**.
   */
  payment_method_name?: string | null;
  /**
   * spec 121 (FR-001/FR-002): monto final de la orden, igual a `billing.total`
   * cuando ambos están presentes. Poblado en el detalle y en el listado
   * paginado de "Órdenes"; `null`/ausente en el listado sin paginar (Terminal
   * de Mesas/Dashboard) -- opcional también por compatibilidad con un backend
   * anterior a esta spec. Distinto del `total` del envoltorio `Page<T>` (el
   * conteo de resultados), que vive un nivel más arriba.
   */
  total?: string | null;
  /**
   * Spec 150 (data-model.md): `null` si el pedido nunca se envió a la cola
   * de preparación de cocina. Cualquier valor no nulo se trata como "ya
   * enviado" (sin cerrar el conjunto de valores posibles, igual que el
   * backend) -- nunca se compara contra el literal `"SIN_PREPARAR"` como si
   * fuera el único valor no nulo posible.
   */
  kitchen_status?: string | null;
  /** Hora del SERVIDOR en que se envió a cocina (ISO 8601); `null` hasta el
   *  primer envío exitoso. */
  sent_to_kitchen_at?: string | null;
}

// ── Terminal híbrida por origen (feature 028) ──────────────────────────────

/**
 * Qué panel muestra la barra lateral de cobro: `'resumen'` (solo lectura, para
 * pedidos `QR_MENU` — el comensal ya pagó a distancia y el cajero solo valida el
 * comprobante) o `'terminal-pos'` (editable, para pedidos creados/pagados en
 * el mostrador por el cajero, o una mesa libre donde todavía no hay pedido).
 */
export type SidebarMode = 'resumen' | 'terminal-pos';

/**
 * Decide el modo de la barra lateral a partir del pedido activo de la mesa.
 *
 * `null`/`undefined` (mesa libre, sin pedido seleccionado todavía) cae en
 * `'terminal-pos'`: es justo donde se arma un pedido manual nuevo. Un pedido
 * Pagado (`paid`, spec 029) va siempre a `'resumen'` —solo lectura—, sea
 * cual sea su canal: `status` nunca llega a `'pagada'` en los caminos QR ni
 * mostrador (research.md D2), así que sin este chequeo un pedido de
 * mostrador cobrado se quedaba editable para siempre (dividir cuenta,
 * selector de método de pago, "Rechazar pedido" sobre algo ya cobrado).
 *
 * A pedido del usuario (segunda vuelta): la pantalla de cobro ya no espera a
 * "Entregar" para aparecer -- un pedido QR sin pagar cae en `'terminal-pos'`
 * desde que llega (`'pendiente'`), no solo una vez `'entregado'`. Cobrar de
 * verdad sigue dependiendo del backend (`_assert_closable`,
 * `table_sessions/service.py`, que sigue exigiendo el pedido entregado); el
 * botón "Cobrar" puede estar visible antes de eso y fallar con su mensaje
 * propio si se intenta demasiado pronto.
 */
export function getSidebarMode(order: DiningOrder | null | undefined): SidebarMode {
  return order?.paid ? 'resumen' : 'terminal-pos';
}

/** Body de `POST /orders/{id}/checkout-and-send` (feature 028). Paga un pedido
 *  de mostrador, emite su venta/factura y lo envía a cocina en una sola
 *  llamada atómica. */
export interface CheckoutAndSendPayload {
  /** Backstop de doble clic: el backend rechaza con `409` si ya no coincide. */
  version: number;
  cash_shift_id: string;
  payments: PaymentLine[];
  discount?: number;
  tax?: number;
  tip?: number;
  /** A nombre de quién se factura; por defecto "Consumidor Final". */
  billing_customer_name?: string;
  /** Spec 125 (FR-007): `RealtimeService.clientId` de esta terminal. */
  origin_client_id?: string | null;
}

/**
 * `CheckoutPreviewResponse` (spec 073, FR-001/FR-004) — desglose autoritativo
 * del cobro de un pedido, calculado por el backend con el mismo motor que emite
 * la venta. **Nunca se recalcula en el navegador** (spec 063, FR-023). Lo
 * devuelven `GET /orders/{id}/checkout-preview` (pedido ya creado) y
 * `POST /orders/draft-preview` (borrador sin guardar). Los decimales llegan como
 * string, igual que en `SessionBill`/`Sale`.
 */
export interface CheckoutPreview {
  subtotal: string;
  /** Descuento automático por promoción, siempre ≥ 0. */
  discount: string;
  /** Valor del domicilio (0 si no es domicilio). El frontend pinta la fila solo si > 0. */
  delivery_fee: string;
  /** `max(0, subtotal − descuento + domicilio)`. */
  total: string;
  /** Instante contra el que se evaluó la vigencia temporal de las promociones. */
  promotion_evaluated_at: string;
}

/** Body de `POST /orders/draft-preview` (spec 073, FR-013). */
export interface DraftPreviewPayload {
  items: OrderItemPayload[];
  /** Solo en borradores de tipo domicilio (FR-003). */
  delivery_fee?: number | null;
}

// ── Sesión de mesa (`/table-sessions`) ─────────────────────────────────────

export type BillingMode = 'unified' | 'split';

/** Un comensal de la mesa (`ParticipantResponse`). */
export interface SessionParticipant {
  id: string;
  display_name: string;
  /** Nombre desambiguado ("Ana (2)"). **Es el que se muestra**, no `display_name`. */
  display_label: string | null;
  status: string;
  joined_at: string;
  expires_at?: string | null;
  closed_at?: string | null;
}

/** Sesión de mesa (`TableSessionResponse`). Una activa por mesa como máximo. */
export interface TableSession {
  id: string;
  dining_table_id: string;
  status: string;
  opened_at: string;
  closed_at?: string | null;
  closed_by_user_name?: string | null;
  billing_mode?: BillingMode | null;
  participants: SessionParticipant[];
}

/** Una línea del desglose de la cuenta (`SessionBillLine`). */
/** Ítem consumido, para el detalle de la cuenta (spec 026, FR-006). */
export interface SessionBillItem {
  description: string;
  quantity: string;
  unit_price: string;
  line_total: string;
}

export interface SessionBillLine {
  /** `null` = ítems añadidos por el mesero, sin comensal asignado. */
  participant_id: string | null;
  display_label: string | null;
  subtotal: string;
  /** spec 026, FR-006: detalle de ítems y descuento ya aplicado. */
  items: SessionBillItem[];
  discount: string;
}

/** Cuenta de la sesión (`SessionBillResponse`). */
export interface SessionBill {
  table_session_id: string;
  dining_table_id: string;
  total: string;
  order_ids: string[];
  split: SessionBillLine[];
  /** spec 123: saldo pendiente acumulado de todas las órdenes no canceladas
   *  de la sesión (adiciones agregadas después de facturar, aún sin
   *  cobrar). `"0"`/ausente cuando no hay saldo pendiente. */
  pending_balance?: string;
}

/** Pago de un comensal concreto en modo `split` (`SplitPaymentIn`). */
export interface SplitPayment {
  participant_id: string | null;
  payments: PaymentLine[];
  discount?: number;
  tax?: number;
  tip?: number;
}

/** Body de `POST /table-sessions/{id}/close` (`CloseSessionIn`). */
export interface CloseSessionPayload {
  cash_shift_id: string;
  billing_mode: BillingMode;
  /** Solo en `unified`. */
  payments?: PaymentLine[];
  discount?: number;
  tax?: number;
  tip?: number;
  /**
   * Solo en `unified`: a nombre de quién va la factura. Si se omite, el backend
   * usa los comensales de la sesión y, si no hay, la mesa.
   */
  customer_name?: string;
  /** Solo en `split`: uno por **cada** comensal con consumo. */
  splits?: SplitPayment[];
  /** Spec 125 (FR-007): `RealtimeService.clientId` de esta terminal. */
  origin_client_id?: string | null;
  /**
   * Spec 156: acota el cobro a este subconjunto de pedidos de la sesión. Solo
   * tiene efecto en `/charge` (no en `/close`, que siempre cobra todo). Sin
   * valor, comportamiento actual (cobra todos los facturables).
   */
  order_ids?: string[];
  /**
   * Historia "envío a cocina opcional al cobrar": si `true` y el módulo de
   * Cocina está activo, envía a cocina los pedidos de mesa cobrados en esta
   * misma llamada. Default `false` -- cobrar ya no envía a cocina por sí
   * solo, el cajero debe pedirlo explícitamente.
   */
  send_to_kitchen?: boolean;
}

/** Respuesta del cierre (`CloseSessionResponse`). */
export interface CloseSessionResponse {
  table_session: TableSession;
  /** Una venta en `unified`, una por comensal en `split`. */
  sale_ids: string[];
}

// ---------- División automática de cuenta por ítem (spec 164) ----------

/** Total recalculado de una orden afectada por una de las 3 operaciones
 *  nuevas (`OrderTotalSummary` del backend). `deleted: true` cuando la orden
 *  quedó sin ítems y se eliminó (FR-007/SC-002) -- `total` en ese caso es
 *  siempre `"0"`, no un valor real a mostrar. */
export interface OrderTotalSummary {
  order_id: string;
  deleted: boolean;
  total: string;
}

/** Una de las órdenes nuevas creadas por `POST /orders/{id}/split`. */
export interface SplitOrderCreatedItem {
  order_id: string;
  table_order_number: number | null;
  item: {
    product_variant_id: string;
    quantity: number;
    unit_price: string;
  };
}

/** Respuesta de `POST /orders/{id}/split` (contracts/orders-item-transfer.md §1). */
export interface SplitOrderResponse {
  original_order_id: string;
  created_orders: SplitOrderCreatedItem[];
}

/** Body de `POST /orders/{id}/items/{itemId}/move`. */
export interface MoveItemRequest {
  target_order_id: string;
  /** Si se omite, se mueve la cantidad total de la línea. */
  quantity?: number;
}

/** Respuesta de `POST /orders/{id}/items/{itemId}/move` (contracts/orders-item-transfer.md §2). */
export interface MoveItemResponse {
  source_order: OrderTotalSummary;
  target_order: OrderTotalSummary;
  /** `true` cuando la cantidad se fusionó con una línea compatible existente
   *  en la orden destino, en vez de crear una línea nueva. */
  merged: boolean;
}

/** Body de `POST /orders/{id}/items/{itemId}/split-to-new`. */
export interface SplitItemToNewRequest {
  /** Si se omite, se separa la cantidad total de la línea. */
  quantity?: number;
}

/** Respuesta de `POST /orders/{id}/items/{itemId}/split-to-new` (contracts/orders-item-transfer.md §3). */
export interface SplitItemToNewResponse {
  source_order: OrderTotalSummary;
  new_order: {
    order_id: string;
    table_order_number: number | null;
    total: string;
  };
}
