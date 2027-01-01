import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import {
  MenuCategory,
  MenuOption,
  MenuProduct,
  MenuVariant,
  MenuVariantPromotion,
} from '../../products/interfaces/product.interface';
import { PaymentMethod, Sale } from '../../sales/interfaces/sales.interface';
import { MenuService } from '../../../core/services/menu.service';
import {
  affectedElement,
  buildAvailabilityIndex,
  changesFromConflict,
  isProductSoldOut,
  parseSoldOutConflict,
  soldOutMessage,
} from '../../../core/availability/availability.util';
import { AvailabilitySyncService } from '../../../core/availability/availability-sync.service';
import { SoldOutConflict } from '../../../core/availability/availability.model';
import { Promotion } from '../../promotions/interfaces/promotion.interface';
import { PlanSummaryService } from '../../plan/services/plan-summary.service';
import {
  effectivePrice,
  hasPromotion,
  packagePrice,
} from '../../promotions/services/promotion-pricing.util';
import { PaymentMethodService } from '../../sales/services/payment-method.service';
import { CashService } from '../../cash-register/services/cash.service';
import { ToastService } from '../../../shared/molecules/feedback/toast.service';
import { ConfirmService } from '../../../shared/molecules/feedback/confirm.service';
import { PrinterSettingsStore } from '../../../core/printing/printer-settings.store';
import { VisibleInterval, startVisibleInterval } from '../../../core/realtime/visible-interval';
import { RealtimeService } from '../../../core/realtime/realtime.service';
import { UpdateGateService } from '../../../core/update/update-gate.service';
import { Table, TableStatus } from '../interfaces/table.interface';
import {
  CheckoutPreview,
  CloseSessionResponse,
  DiningOrder,
  DiningOrderItem,
  DraftPreviewPayload,
  KitchenStatus,
  lineTotalGross,
  PaymentLine,
  SessionBill,
} from '../interfaces/dining.interface';
import {
  hasPendingKitchenWork,
  kitchenBoardStatusClass,
  kitchenBoardStatusLabel,
  kitchenBoardStatusSeverity,
  orderAttendedBy,
  orderChannelIcon,
  orderChannelLabel,
  orderStatusClass,
  orderStatusLabel,
  orderStatusSeverity,
  paymentStatusClass,
  paymentStatusLabel,
  paymentStatusSeverity,
} from '../../orders/order-status.util';
import { TagSeverity } from '../../../shared/atoms/tag/tag.component';
import {
  ChosenMenuOption,
  ChosenMenuTopping,
  ProductSelection,
} from '../components/product-select.component';
import { buildMenuLookup, formatQuantifiedLabel, MenuLookup } from './menu-lookup';
import { TableService } from './table.service';
import { DiningSessionService } from './dining-session.service';
import { TableSessionService } from './table-session.service';
import { SalesService } from '../../sales/services/sales.service';
import { TenantInfoService } from '../../../core/tenant/tenant-info.service';
import { formatInZone } from '../../../shared/date-format.util';
import {
  ReceiptContext,
  ReceiptData,
  buildReceiptHtml,
  formatMoney,
  printReceiptHtml,
  saleToReceipt,
  sessionBillToReceipt,
} from './receipt.util';

/** Una línea de pedido nueva sin guardar (draft del staff): producto o combo. */
interface ProductDraftLine {
  kind: 'product';
  key: string;
  product: MenuProduct;
  variant: MenuVariant;
  options: ChosenMenuOption[];
  /** spec 129 (FR-009): adiciones (productos-topping) elegidas para esta línea.
   *  Opcional (mismo criterio que `ProductSelection.toppings`): no obliga a los
   *  fixtures de test ya existentes a declararlo -- ausente se trata como `[]`. */
  toppings?: ChosenMenuTopping[];
  quantity: number;
  notes: string | null;
  unitPrice: number;
  /** spec 117 (A-126): Σ(extra × cantidad) de las opciones de grupos "cantidad" --
   *  nunca multiplicadas por `quantity`, a diferencia de `unitPrice` (presentación +
   *  opciones "conteo"). spec 129: suma también el precio de catálogo de cada
   *  adición-producto elegida (FR-007/FR-017), siempre por línea. */
  addonsTotal: number;
}

/**
 * Selección explícita de un combo. `unitPrice` es el precio del bundle (solo
 * para el total en pantalla): al guardar se manda `combo_id` y el backend lo
 * expande en sus componentes reales a precio normal, calculando el ahorro
 * recién al cobrar — el draft nunca reescribe precios de producto.
 */
interface ComboDraftLine {
  kind: 'combo';
  key: string;
  comboId: string;
  comboName: string;
  quantity: number;
  notes: string | null;
  unitPrice: number;
}

type DraftLine = ProductDraftLine | ComboDraftLine;

/**
 * Descuento por línea del rediseño (`create-order/code.html`): tachado +
 * insignia + "Ahorras $X" cuando la variante tiene una promoción vigente Y
 * la cantidad del borrador ya alcanza su `min_qty` -- mismo guardia que usa
 * `product-select.component.ts` (`qualifiesForDiscount`) para no prometer un
 * descuento que el backend no aplicaría. Es puramente presentacional: NO
 * toca `unitPrice`/`subtotal` de la línea (esos siguen a precio completo,
 * spec 063 FR-023) -- el total real sigue viniendo solo de `draftPreview()`.
 */
interface CartLinePromo {
  badge: string;
  originalAmount: number;
  discountedAmount: number;
  savings: number;
}

/**
 * Una opción elegida de una línea de carrito, ya resuelta a texto para
 * mostrar. `groupLabel` es el nombre del grupo dueño de la opción (p. ej.
 * "Toppings", "Sabores") para que el detalle del pedido pueda agruparlas
 * visualmente por su nombre real -- `null` cuando no aplica (componentes de
 * un combo, o una opción de un menú ya cambiado que no se puede resolver).
 */
export interface CartOptionLine {
  groupLabel: string | null;
  text: string;
}

/**
 * HU-018 ("Dividir cuenta"): cuánto de una línea del pool (`key` de
 * `persistedItemsView`) tiene asignada una cuenta borrador. Puramente local
 * -- nada de esto existe en el backend hasta que la cuenta se cobra
 * (`chargeDraftAccounts`), momento en que se traduce a llamadas reales de
 * `splitItemToNewOrder`/`moveItem` (spec 164).
 */
interface BillSplitDraftAllocation {
  lineKey: string;
  quantity: number;
}

/** Una cuenta en construcción dentro del borrador de "Dividir cuenta". */
interface BillSplitDraftAccount {
  id: string;
  label: string;
  allocations: BillSplitDraftAllocation[];
}

/** Estado de mesa derivado para la vista. */
type TableDisplayStatus =
  | 'libre'
  | 'por_confirmar'
  | 'en_preparacion'
  | 'pagado'
  | 'listo'
  | 'pago_pendiente'
  | 'ocupada'
  | 'reservada';

type TableFilter = 'todas' | 'libres' | 'ocupadas' | 'pendientes';

/**
 * Pestaña de tipo de orden (spec 036, FR-001/FR-003), independiente del
 * `filter` de ocupación de arriba. Desde spec 059, "domicilios"/"para-llevar"
 * sí tienen datos reales — pedidos `DELIVERY`/`TAKEAWAY` ya creados desde
 * `manual-order-page.component.ts` (spec 055/056), filtrados de `orders()`
 * (`ordersByType()`), sin ningún endpoint nuevo.
 */
export type OrderTypeTab = 'mesas' | 'domicilios' | 'para-llevar';

/**
 * Tarjeta de pedido sin mesa (Domicilio/Para llevar, spec 059) — mismo shape
 * que consume `<app-order-summary-card>` (contracts/ui-contracts.md,
 * Contrato 1), mapeado aquí para que `pos-tables-panel.component.ts` no
 * tenga que conocer `DiningOrder` directamente.
 */
export interface OrderSummaryCardView {
  id: string;
  title: string;
  statusLabel: string;
  statusClass: string;
  /** Severidad semántica equivalente a `statusClass`, para `app-tag` (rediseño
   *  visual de la tarjeta) — mismo valor, otro vocabulario. */
  statusSeverity: TagSeverity;
  /** spec 146 (FR-002, A-150): presentes solo cuando la tarjeta representa
   *  una orden única — ver `order-summary-card.component.ts`. */
  paymentStatusLabel?: string;
  paymentStatusClass?: string;
  paymentStatusSeverity?: TagSeverity;
  secondaryLabel: string;
  elapsedLabel: string;
  totalLabel: string;
  /** spec 147: quién generó el pedido (mesero/cajero de staff, o comensal si
   *  lo envió por QR) y el canal por el que entró — ver `order-status.util.ts`.
   *  `attendedByLabel` ya es "Atendido por"/"Cliente" según el origen. */
  attendedByLabel?: string;
  attendedByValue?: string;
  channelLabel?: string;
  /** Ícono de `app-lucide-icon` para `channelLabel` (jerarquía ícono + texto
   *  corto a pedido del usuario: caja/menú QR/WhatsApp/API). */
  channelIcon?: string;
  /** spec 151 (ajuste post-implementación): estado del tablero de cocina,
   *  presente solo con el módulo "cocina" activo — ver `order-status.util.ts`. */
  kitchenStatusLabel?: string;
  kitchenStatusClass?: string;
  kitchenStatusSeverity?: TagSeverity;
}

const STATUS_META: Record<
  TableDisplayStatus,
  { label: string; chip: string; severity: TagSeverity }
> = {
  libre: { label: 'Libre', chip: 'bg-gray-100 text-gray-600', severity: 'secondary' },
  por_confirmar: {
    label: 'Por confirmar',
    chip: 'bg-[var(--terminal-color-warning,#f59e0b)] text-[var(--terminal-color-canvas,#090d16)]',
    severity: 'warn',
  },
  en_preparacion: {
    label: 'En preparación',
    chip: 'bg-[var(--terminal-color-success-soft,rgba(0,255,135,0.1))] text-[var(--terminal-color-success,#00ff87)]',
    severity: 'success',
  },
  // Ya se cobró, pero cocina todavía no termina -- distinto de 'listo' (paga
  // Y lista) y de 'en_preparacion' a secas (sin pagar todavía). Sin esto, un
  // pedido Pagado se veía igual que uno sin pagar mientras cocina sigue.
  pagado: {
    label: 'Pagado',
    chip: 'bg-[var(--terminal-color-info-soft,rgba(96,165,250,0.12))] text-[var(--terminal-color-info,#60a5fa)]',
    severity: 'info',
  },
  listo: { label: 'Listo', chip: 'bg-green-100 text-green-700', severity: 'success' },
  pago_pendiente: { label: 'Pago pendiente', chip: 'bg-violet-600 text-white', severity: 'danger' },
  ocupada: { label: 'Ocupada', chip: 'bg-sky-100 text-sky-700', severity: 'info' },
  reservada: { label: 'Reservada', chip: 'bg-gray-200 text-gray-700', severity: 'secondary' },
};

/**
 * Etiqueta abreviada de cada estado -- solo para la tarjeta de la grilla de
 * mesas (mockup de referencia, terminal-de-mesas/code.html), donde el ancho
 * de la celda no alcanza para el nombre completo. El resto de la app
 * (cabecera del panel de pedido, etc.) sigue usando `STATUS_META.label`
 * completo, sin abreviar.
 */
const SHORT_STATUS_LABEL: Record<TableDisplayStatus, string> = {
  libre: 'Libre',
  por_confirmar: 'Por conf.',
  en_preparacion: 'En prep.',
  pagado: 'Pagado',
  listo: 'Listo',
  pago_pendiente: 'Pago',
  ocupada: 'Ocupada',
  reservada: 'Reservada',
};

/** Estados que reclaman que el personal haga algo ya. */
const NEEDS_STAFF: TableDisplayStatus[] = ['por_confirmar', 'listo', 'pago_pendiente'];

/**
 * Estado de una línea de combo: el **menos avanzado** de sus componentes.
 *
 * Un combo son N `order_items` que se pintan como una sola línea, así que
 * mostrarlo listo mientras a uno le falta prepararse mentiría al cajero.
 */
function leastAdvanced(items: DiningOrderItem[]): KitchenStatus | null {
  const orden: KitchenStatus[] = ['pendiente', 'entregado'];
  const estados = items.map((i) => i.estado_cocina);
  return orden.find((e) => estados.includes(e)) ?? null;
}

/** Sondeo de respaldo cuando el stream de tiempo real está caído. */
const ORDERS_POLL_MS = 10_000;
/** Agrupa la ráfaga de una misma acción (y el replay al reconectar). */
const RELOAD_DEBOUNCE_MS = 250;

/**
 * Nombre de cliente para Mesa/Para llevar cuando el cajero no escribe ninguno (spec 091, A-99;
 * reabre A-88 de spec 087). Distinto y sin relación con "Consumidor Final" (F mayúscula), el
 * nombre por defecto de la *factura* que ya usa `resetTransient()`/`checkout.py`.
 */
const DEFAULT_CUSTOMER_NAME = 'Consumidor final';

/**
 * Estado que se pinta en la tarjeta de la mesa, por orden de urgencia.
 *
 * `orders` son los pedidos vivos de la mesa **incluidos los `pendiente`**: un
 * pedido esperando confirmación ocupa la mesa igual que cualquier otro, y
 * dejarlo fuera era lo que hacía que toda mesa con pedido del QR se viera libre.
 *
 * Cuando no hay ningún pedido manda `tableStatus`, el estado que guarda el
 * backend: un comensal puede haber escaneado el QR y no haber pedido todavía.
 */
export function deriveTableStatus(
  orders: DiningOrder[],
  tableStatus: TableStatus,
): TableDisplayStatus {
  // Solo el canal QR pasa por revisión de pago del cajero (feature 028): un
  // pedido de mostrador `hold_for_payment` también vive en `pendiente` mientras
  // se arma, y ese no es un pago por confirmar — es el cajero armando su
  // propio pedido, y mostrarlo como "Por confirmar" sería una falsa alarma.
  if (orders.some((o) => o.status === 'pendiente' && o.channel === 'QR_MENU'))
    return 'por_confirmar';

  // Spec 147: ya no existe 'bloqueada' (la entrega es la única acción de
  // pedido completo, `POST /orders/{id}/deliver`, y el cobro ya no depende de
  // un status intermedio) -- "cocina" ahora solo aplica a pedidos ya
  // `entregado`; uno `pendiente` nunca tiene ítems fuera de `pendiente`
  // (salvo los que ya se anularon, excluidos abajo) porque la entrega mueve
  // pedido e ítems juntos, de una vez. Los ítems `pendiente` que puede tener
  // un pedido YA `entregado` son los agregados después (FR-002a) -- esperan
  // la siguiente "Entregar".
  const ordenesEnCocina = orders.filter((o) => o.status === 'entregado');
  const items = ordenesEnCocina.flatMap((o) =>
    (o.items ?? []).filter((i) => i.estado_cocina !== 'cancelado'),
  );
  if (items.some((i) => i.estado_cocina === 'pendiente')) {
    // Ya entregado (al menos en su primera ronda) pero con ítems nuevos
    // todavía sin la siguiente entrega: sin este chequeo se veía igual que
    // un pedido recién creado.
    const conConsumo = ordenesEnCocina.filter((o) =>
      (o.items ?? []).some((i) => i.estado_cocina !== 'cancelado'),
    );
    if (conConsumo.length > 0 && conConsumo.every((o) => o.paid === true)) return 'pagado';
    return 'en_preparacion';
  }
  if (items.length > 0 && items.every((i) => i.estado_cocina === 'entregado')) {
    // Spec 029, Historia 3: "Listo" exige pago Y cocina, las dos a la vez —
    // no basta con que cocina termine. La señal real sigue siendo
    // `order.paid` (D2 de research.md), no `status`/`payment_status`
    // directamente: `tableOrders()` incluye cualquier orden `'entregado'`
    // sin importar si ya se cobró, y `paid` es la comprobación explícita que
    // no depende de en qué momento cambió. Mientras falte el pago, se
    // muestra "Pago pendiente".
    const conConsumo = ordenesEnCocina.filter((o) =>
      (o.items ?? []).some((i) => i.estado_cocina !== 'cancelado'),
    );
    return conConsumo.every((o) => o.paid === true) ? 'listo' : 'pago_pendiente';
  }
  if (orders.length > 0) return 'ocupada';

  if (tableStatus === 'ocupada') return 'ocupada';
  if (tableStatus === 'reservada') return 'reservada';
  return 'libre';
}

/** Normaliza para comparar nombres de producto sin distinguir mayúsculas ni
 *  acentos (spec 036, FR-007: buscador por nombre del catálogo embebido). */
export function normalizeSearchTerm(value: string): string {
  const decomposed = value.trim().toLowerCase().normalize('NFD');
  // Tras NFD, cada acento queda como su letra base seguida de una marca
  // diacrítica combinante (U+0300–U+036F) — se descartan para comparar.
  return Array.from(decomposed)
    .filter((ch) => {
      const code = ch.codePointAt(0) ?? 0;
      return code < 0x300 || code > 0x36f;
    })
    .join('');
}

/**
 * Store de la terminal POS de mesas (staff). Orquesta el catálogo, el armado del
 * pedido (draft + ítems persistidos), y la cuenta de la mesa. El cobro lo cierra
 * `SessionBillPanelComponent` contra la **sesión de mesa**, no pedido a pedido.
 * Se provee a nivel de la página.
 */
@Injectable()
export class PosTerminalStore {
  private readonly tableService = inject(TableService);
  private readonly api = inject(DiningSessionService);
  private readonly menuService = inject(MenuService);
  private readonly planSummary = inject(PlanSummaryService);
  private readonly tableSessions = inject(TableSessionService);
  private readonly paymentMethodService = inject(PaymentMethodService);
  private readonly cash = inject(CashService);
  private readonly sales = inject(SalesService);
  private readonly tenantInfo = inject(TenantInfoService);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly printer = inject(PrinterSettingsStore);
  private readonly realtime = inject(RealtimeService);
  private readonly availabilitySync = inject(AvailabilitySyncService);
  private readonly updateGate = inject(UpdateGateService);

  constructor() {
    // El sondeo es puro respaldo: solo corre mientras hay sesión de terminal
    // viva y el stream de tiempo real está caído; se apaga del todo en
    // cuanto el stream está sano, y vuelve a los 10s en cuanto se cae.
    effect(() => {
      const live = this.sessionLive();
      const abierto = this.realtime.status() === 'open';
      if (!live || abierto) {
        this.stopPolling();
      } else if (!this.pollHandle) {
        this.startPolling();
      }
    });

    // Spec 156 (D7 de research.md), redefinido a pedido del usuario: la
    // selección de cobro se resincroniza al cambiar de mesa, o cuando el
    // CONJUNTO de pedidos cobrables de la mesa actual cambia de verdad (uno
    // nuevo llega, uno se paga en otra terminal, o "Dividir cuenta"/"Mover a
    // cuenta..." borra pedidos viejos y crea otros) -- `chargeableOrderIds()`
    // ya tiene igualdad por contenido (ver su definición), así que un
    // refresco en segundo plano sin cambios reales ya no dispara este reset.
    //
    // A diferencia de antes, el destino NO es siempre "todos": con la mesa
    // dividida en 2+ pedidos, se acota al pedido que se está viendo
    // (`selectedOrderId()`) -- a menos que el cajero haya elegido
    // explícitamente "Cobrar toda la mesa" (`chargeAllExplicit()`), en cuyo
    // caso un cambio real del conjunto sigue incluyendo a todos los pedidos
    // actuales. Se lee `selectedTableId()` fuera de `untracked` a propósito:
    // cambiar de mesa debe resincronizar siempre, incluso en el caso límite
    // de que ambas mesas tengan el mismo conjunto (vacío) de pedidos
    // cobrables -- y apaga `chargeAllExplicit`, que es por-mesa. Sin red:
    // solo sincroniza un `Set` local, no dispara ningún fetch.
    effect(() => {
      this.selectedTableId();
      const unpaidIds = this.chargeableOrderIds();
      untracked(() => {
        // HU-018: con una selección explícita de un subconjunto arbitrario
        // de cuentas (`toggleChargeOrderSelection`, o recién materializada
        // por `chargeDraftAccounts`), este reset no la pisa solo porque el
        // conjunto de pedidos cobrables cambió -- se apaga al entrar a otra
        // mesa/pedido (`resetTransient()`) o con una elección distinta
        // (`selectChargeOrderOnly()`/`chargeAllOrders()`).
        if (this.chargeSelectionPinned()) return;
        if (!this.chargeAllExplicit()) {
          const viewed = this.selectedOrderId();
          if (unpaidIds.length > 1 && viewed != null && unpaidIds.includes(viewed)) {
            this.selectedChargeOrderIds.set(new Set([viewed]));
            return;
          }
        }
        this.selectedChargeOrderIds.set(new Set(unpaidIds));
      });
    });

    // Spec 134 (FR-019, M6): el borrador solo vive en memoria; una recarga automática
    // por versión nueva lo perdería. Mientras haya líneas sin enviar, no es un momento
    // seguro. La orden manual usa su propia instancia de este store, así que queda cubierta.
    inject(DestroyRef).onDestroy(
      this.updateGate.registerBlocker('pos-terminal-draft', () => this.hasDraft()),
    );
  }

  /** IDs de pedido ya intentados (con éxito o no) — evita reintentar y volver
   *  a mostrar un toast de error cada vez que se reselecciona la mesa. */
  private readonly saleFetchAttempted = new Set<string>();

  /**
   * Precarga en segundo plano la venta de cada pedido Pagado de una mesa,
   * para poder mostrar en "Cuenta de la mesa" el consumo ya cobrado (bugfix
   * reportado sobre spec 049): reutiliza `resolveSaleForOrder` (T033, ya
   * usado para reimprimir factura) en vez de recalcular subtotal/descuento
   * en el frontend — esa cuenta ya la hizo el backend al cobrar.
   *
   * Se llama explícitamente desde `selectTable()` (no un `effect()` global
   * sobre `selectedTableId()`/`orders()`): un efecto así dispara este fetch
   * en **cualquier** test que arme un `PosTerminalStore` con un pedido
   * `paid`, sin que ese test lo espere ni lo mockee — rompía decenas de
   * specs ajenos a esta pantalla. Llamarlo solo al seleccionar una mesa
   * acota el efecto a quien realmente navega a "Cuenta de la mesa".
   */
  private prefetchPaidOrderSales(tableId: string): void {
    for (const order of this.tableOrders(tableId)) {
      if (!order.paid || this.saleFetchAttempted.has(order.id)) continue;
      this.saleFetchAttempted.add(order.id);
      this.api
        .findSaleForOrder(order.id)
        .then((found) => {
          if (found) this.checkoutSaleByOrderId.update((m) => ({ ...m, [order.id]: found }));
        })
        .catch(() => {
          // Precarga silenciosa: un pedido pagado sin venta encontrada (o un
          // error de red) no debe interrumpir al cajero con un toast — solo
          // deja de sumar su parte en el resumen de "Pagado".
        });
    }
  }

  /**
   * Resumen de lo ya cobrado de la mesa seleccionada, sumando las ventas
   * reales de sus pedidos `paid` (mismos datos que ya usa "Imprimir
   * Factura", T033) — no un recálculo propio de descuento por
   * promoción/combo, que solo el backend conoce con certeza al cobrar.
   * `null` sin mesa seleccionada, sin ningún pedido pagado, o mientras las
   * ventas todavía se están precargando.
   */
  readonly selectedTablePaidSummary = computed(() => {
    const tableId = this.selectedTableId();
    if (!tableId) return null;
    const cache = this.checkoutSaleByOrderId();
    const sales = this.tableOrders(tableId)
      .filter((o) => o.paid)
      .map((o) => cache[o.id])
      .filter((s): s is Sale => !!s);
    if (sales.length === 0) return null;
    return {
      subtotal: sales.reduce((s, sale) => s + Number(sale.subtotal), 0),
      discount: sales.reduce((s, sale) => s + Number(sale.discount), 0),
      total: sales.reduce((s, sale) => s + Number(sale.total), 0),
    };
  });

  /**
   * Desglose por método de pago de lo ya cobrado de la mesa seleccionada,
   * sumando `Sale.payments` de cada pedido `paid` (mismas ventas cacheadas
   * que usa `selectedTablePaidSummary`) — así un pago mixto (ej. efectivo +
   * tarjeta) se ve como dos filas en vez de un único nombre colapsado.
   */
  readonly selectedTablePaymentBreakdown = computed(() => {
    const tableId = this.selectedTableId();
    if (!tableId) return [];
    const cache = this.checkoutSaleByOrderId();
    const sales = this.tableOrders(tableId)
      .filter((o) => o.paid)
      .map((o) => cache[o.id])
      .filter((s): s is Sale => !!s);
    const byMethod = new Map<string, number>();
    for (const sale of sales) {
      for (const p of sale.payments ?? []) {
        byMethod.set(
          p.payment_method_name,
          (byMethod.get(p.payment_method_name) ?? 0) + Number(p.amount),
        );
      }
    }
    return Array.from(byMethod, ([name, amount]) => ({ name, amount }));
  });

  // ─── Estado ────────────────────────────────────────────────────────────────
  readonly orders = signal<DiningOrder[]>([]);
  readonly selectedTableId = signal<string | null>(null);
  readonly selectedOrderId = signal<string | null>(null);
  /**
   * Spec 156 (US1/US2): pedidos de la mesa seleccionada que el cajero quiere
   * incluir en la próxima transacción de cobro. Con un único pedido da igual
   * (`chargeableOrderIds()` tiene como mucho ese id).
   *
   * A pedido del usuario: con la mesa dividida en 2+ pedidos, el valor por
   * defecto ya NO es "todos" -- es el pedido que se está viendo
   * (`selectedOrderId()`). Antes, si el cajero olvidaba elegir una pestaña
   * antes de cobrar, terminaba cobrando TODA la mesa de una sola vez con un
   * solo método de pago, aunque cada cuenta debía pagarse aparte. "Todos" solo
   * se vuelve a elegir de forma explícita con `chargeAllOrders()` (ver
   * `chargeAllExplicit`) -- ya no es el resultado de "no elegir ninguna
   * pestaña".
   */
  readonly selectedChargeOrderIds = signal<Set<string>>(new Set());
  /** true solo tras `chargeAllOrders()` (el cajero eligió explícitamente
   *  "Cobrar toda la mesa") -- mientras esté activo, el efecto de reset de
   *  abajo mantiene la selección en "todos" incluso si el conjunto de
   *  pedidos cobrables cambia de verdad. Se apaga al cambiar de mesa o al
   *  volver a acotar a un solo pedido (`selectChargeOrderOnly`). */
  private readonly chargeAllExplicit = signal(false);
  /**
   * HU-018: `true` mientras el cajero tiene una selección de cobro explícita
   * de un subconjunto arbitrario de cuentas (`toggleChargeOrderSelection`,
   * o recién materializada por `chargeDraftAccounts`) -- distinto de
   * `chargeAllExplicit` (que siempre apunta a "todas"). Mientras esté
   * activo, el efecto de reset de abajo no la resincroniza a "el pedido que
   * se está viendo" ni a "todas" cada vez que `chargeableOrderIds()` cambia
   * de verdad (p. ej. al terminar de materializar una cuenta). Se apaga al
   * cambiar de mesa, o con `selectChargeOrderOnly()`/`chargeAllOrders()`
   * (una elección explícita distinta reemplaza a la anterior).
   */
  private readonly chargeSelectionPinned = signal(false);
  /** HU-018: pedido abierto en el borrador de "Dividir cuenta" (`null` =
   *  panel cerrado). */
  private readonly billSplitOrderId = signal<string | null>(null);
  /** HU-018: cuentas en construcción del borrador -- ver `BillSplitDraftAccount`. */
  private readonly draftAccounts = signal<BillSplitDraftAccount[]>([]);
  private draftAccountSeq = 0;
  readonly draftLines = signal<DraftLine[]>([]);
  readonly customerName = signal('');
  /** Datos de entrega del borrador "Domicilio" (spec 056) — solo relevantes
   *  con `orderTypeTab() === 'domicilios'`. Sin valor por defecto. */
  readonly deliveryAddress = signal('');
  readonly deliveryPhone = signal('');
  readonly deliveryFee = signal<number | null>(null);

  readonly search = signal('');
  readonly filter = signal<TableFilter>('todas');
  /** Pestaña de tipo de orden (spec 036, FR-001) — independiente de `filter`. */
  readonly orderTypeTab = signal<OrderTypeTab>('mesas');

  // Catálogo
  readonly catalogOpen = signal(false);
  readonly catalogCategoryId = signal<string | null>(null);
  readonly configuringProduct = signal<MenuProduct | null>(null);
  /** Spec 148 (D10/H11, T036): el producto que se está configurando resuelto
   *  por id contra el menú **vivo** (`categories()`), con la copia de
   *  `configuringProduct()` como respaldo. Igual rol que
   *  `selectedProductLive` en `public-menu.component.ts`. */
  readonly configuringProductLive = computed<MenuProduct | null>(() => {
    const base = this.configuringProduct();
    if (!base) return null;
    for (const cat of this.categories()) {
      const found = cat.products.find((p) => p.id === base.id);
      if (found) return found;
    }
    return base;
  });
  /** spec 115 (FR-004): `true` cuando `configuringProduct` se abrió desde la
   *  pestaña "Promociones" — gobierna el `[fromPromotions]` de
   *  `<app-product-select>`, que a su vez decide el paso de cantidad forzado. */
  readonly configuringProductFromPromotions = signal(false);

  /** Spec 148 (US2, T047): índice de disponibilidad del menú vivo, para
   *  resolver la "línea afectada" de cada borrador por id (nunca contra las
   *  copias que `DraftLine` guarda de cuando se agregó, research.md H11). */
  readonly availabilityIndex = computed(() => buildAvailabilityIndex(this.categories()));

  /** Claves de `quantityConflicts`: borradores marcados por el servidor con
   *  `motivo: 'cantidad'` en un 409 (US3) -- no se derivan del menú vivo como
   *  el resto, porque "no alcanza para 5" no es un estado del catálogo. Se
   *  limpian al quitar la línea o al cambiar su cantidad. */
  readonly quantityConflicts = signal<ReadonlySet<string>>(new Set());

  /** Claves de `draftLines` cuyo producto, presentación, opción o adición ya
   *  no se puede pedir (o que el servidor marcó por cantidad). Solo mira
   *  líneas `kind: 'product'` -- los combos no se derivan (brecha conocida,
   *  tasks.md Notas #5). */
  readonly affectedDraftKeys = computed<ReadonlySet<string>>(() => {
    const index = this.availabilityIndex();
    const conflicts = this.quantityConflicts();
    const out = new Set<string>();
    for (const line of this.draftLines()) {
      if (line.kind !== 'product') continue;
      const label = affectedElement(
        {
          variantId: line.variant.id,
          optionIds: line.options.map((c) => c.option.id),
          toppingIds: (line.toppings ?? []).map((c) => c.topping.id),
        },
        index,
        conflicts.has(line.key),
      );
      if (label !== null) out.add(line.key);
    }
    return out;
  });

  readonly hasAffectedLines = computed(() => this.affectedDraftKeys().size > 0);

  /** Mensaje de FR-024 para TODAS las líneas de borrador afectadas a la vez
   *  (bloqueo de envío, T047/T048/T049). */
  readonly affectedDraftMessage = computed<string | null>(() => {
    const index = this.availabilityIndex();
    const conflicts = this.quantityConflicts();
    const affected = this.affectedDraftKeys();
    if (affected.size === 0) return null;
    const labels: string[] = [];
    for (const line of this.draftLines()) {
      if (line.kind !== 'product' || !affected.has(line.key)) continue;
      const label = affectedElement(
        {
          variantId: line.variant.id,
          optionIds: line.options.map((c) => c.option.id),
          toppingIds: (line.toppings ?? []).map((c) => c.topping.id),
        },
        index,
        conflicts.has(line.key),
      );
      if (label) labels.push(label);
    }
    return soldOutMessage(labels);
  });
  /**
   * Contador que sube en cada `openConfig`/`openConfigForEdit` (bugfix: reabrir el
   * modal de selección para el mismo producto quedaba a merced de que Angular
   * destruyera y recreara la instancia de `app-product-select-pos` entre una
   * apertura y otra -- el `@if` del template normalmente sí lo hace, pero un
   * reclic rápido puede coalescer las dos escrituras de señal (cerrar + volver a
   * abrir) en un solo ciclo de detección de cambios, sin pasar por el estado
   * falso intermedio, y la instancia se reutiliza con las adiciones/sabores de
   * la sesión anterior todavía marcados. Un número que SIEMPRE cambia en cada
   * apertura, ligado a `[openToken]`, obliga a `ngOnChanges` del modal a
   * reiniciar su selección sin importar si la instancia se recreó o no. */
  readonly configuringToken = signal(0);
  /** `key` de la línea de `draftLines` que se está editando (rediseño de
   *  `create-order/code.html`) -- `null` cuando `configuringProduct` abre el
   *  modal para AGREGAR un producto nuevo en vez de editar uno ya en el
   *  carrito. Solo aplica a líneas `kind: 'product'`; los combos son código
   *  muerto (ver comentario junto a `comboBullets`). */
  readonly editingDraftKey = signal<string | null>(null);
  /** Buscador por nombre de la grilla de "+ Agregar producto" (spec 036, FR-007). */
  readonly catalogSearchText = signal('');

  /**
   * spec 123: ítem (`OrderItem` concreto, ya persistido) al que se le está
   * agregando una adición ahora mismo — `null` cuando el selector está
   * cerrado. Se abre con `openAdditionPicker`.
   */
  readonly additionPickerItemId = signal<string | null>(null);
  private readonly additionPickerVariantId = signal<string | null>(null);

  readonly loading = signal(false);
  readonly submitting = signal(false);
  readonly error = signal<string | null>(null);

  readonly successOpen = signal(false);
  readonly lastSale = signal<{ total: number; customer: string } | null>(null);
  /** Facturas del último cobro (una por venta) listas para imprimir. */
  readonly lastReceipts = signal<ReceiptData[]>([]);

  /** A nombre de quién se factura el cobro de mostrador; el cajero puede
   *  cambiarlo, pero por defecto va sin identificar (feature 028, T024). */
  readonly billingCustomerName = signal('Consumidor Final');

  readonly checkoutSubmitting = signal(false);
  /**
   * Ventas de pedidos de mostrador cobrados en esta sesión de pantalla, para
   * poder reimprimir la factura (T033) sin que el backend exponga un
   * "venta por pedido" — solo se guarda lo que esta pestaña cobró.
   */
  readonly checkoutSaleByOrderId = signal<Record<string, Sale>>({});

  private readonly nowTick = signal(Date.now());
  private timer?: VisibleInterval;
  private pollHandle: VisibleInterval | null = null;
  /** Si hay una sesión de terminal activa (entre `init({ live: true })` y `stop()`). */
  private readonly sessionLive = signal(false);
  private rtOff: (() => void)[] = [];
  private reloadHandle: ReturnType<typeof setTimeout> | null = null;

  /**
   * La Terminal de Mesas separa grilla y detalle por ruta: `TableSessionsComponent`
   * (la grilla, `mesas-sesiones`) nunca pasa esto, así que su instancia de
   * `PosTerminalStore` siempre queda `null` aquí y carga el negocio completo,
   * de por vida. `TableOrderDetailComponent` (`mesas-sesiones/:mesa` o
   * `mesas-sesiones/pedido/:pedido`) sí lo pasa en `init()`, y su instancia
   * queda acotada a esa mesa/pedido de por vida -- cada ruta instancia su
   * propio store (`providers: [PosTerminalStore]` a nivel de componente), así
   * que no hace falta "actualizar a completo más tarde" dentro de la misma
   * instancia (a diferencia de un intento anterior de resolver esto sin
   * separar rutas).
   */
  private readonly scope = signal<{ tableId: string } | { orderId: string } | null>(null);
  /**
   * Sesión activa de la mesa acotada -- la puebla `reloadOrders()` junto con
   * `tables()`/`orders()`, de la misma respuesta agregada
   * (`TableService.getTableDetail`), en vez de pedir `/table-sessions` sin
   * filtro para buscarla. Asume una instancia acotada a una mesa de verdad:
   * la instancia de la grilla nunca selecciona ninguna mesa, así que nunca
   * ejercita `loadSessionBill()` con un `tableId` real y este signal se queda
   * en su default `null` sin que nadie lo note.
   *
   * Público (no `private`) a propósito, mismo criterio que `orders`/
   * `selectedTableId`: los tests de este store simulan escenarios fijando
   * signals directo, sin pasar por `reloadOrders()`/HTTP real.
   */
  readonly activeSessionId = signal<string | null>(null);

  // ─── Derivados ───────────────────────────────────────────────────────────────
  readonly tables = this.tableService.tables;
  /** Solo los disponibles para cobrar ahora mismo (activos, completos, con el
   * catálogo activo) y sin datos de integración — lo que consume el panel de
   * cobro (spec 032, FR-012/FR-012a). */
  readonly paymentMethodsAvailable = this.paymentMethodService.checkoutOptions;
  readonly categories = this.menuService.categories;

  /** spec 063 (FR-024): el tipo `combo` se retira. Ya no hay combos vendibles.
   *  Se conserva la señal (vacía) para no romper las plantillas que la leen. */
  readonly combos = computed<Promotion[]>(() => []);

  /**
   * spec 063 (FR-023, research.md D10): el descuento efectivo lo resuelve el
   * backend (`discounted_unit_price` de la línea, poblado por el preview del
   * cobro). El cliente solo elige qué número pintar, no lo recalcula.
   */
  private itemUnitPrice(i: DiningOrderItem): number {
    return i.discounted_unit_price != null ? Number(i.discounted_unit_price) : Number(i.unit_price);
  }

  /**
   * spec 089 (A-94): total de la línea tal como se cobra. `discounted_line_total` (ya incluye los
   * adicionales) si el backend lo congeló; si no, el precio por unidad efectivo × cantidad **más**
   * los adicionales cobrados una vez por línea (`addons_total`, 0 en toda línea histórica y en las
   * de la terminal POS). Nunca `unit_price × quantity` suelto: subcobraría los adicionales.
   */
  private itemLineTotal(i: DiningOrderItem): number {
    if (i.discounted_line_total != null) return Number(i.discounted_line_total);
    return this.itemUnitPrice(i) * i.quantity + Number(i.addons_total ?? 0);
  }

  /**
   * spec 073, FR-016/FR-017 (US6): la condición legible de la promoción para la
   * tarjeta del catálogo — la **misma** que ya publica el backend para el menú
   * QR (`MenuVariantPromotion`, spec 066), en lugar de la insignia local
   * "-50%" que se recalculaba aquí. Ya no hay ninguna evaluación de vigencia
   * en el frontend: el backend ya resolvió qué promoción cubre cada variante
   * (`variant.promotion`) y cómo se lee (`short_condition`/`display_text`,
   * con el equivalente por unidad y la marca de "≈" cuando `min_qty > 1` —
   * FR-017 sin rama especial aquí). `null` si ninguna variante del producto
   * tiene promoción vigente.
   */
  cardPromotionText(variants: MenuVariant[]): string | null {
    return variants.find((v) => v.promotion != null)?.promotion?.short_condition ?? null;
  }

  /**
   * Ver `CartLinePromo`.
   *
   * spec 115 (A-125): `effectivePrice(variant.price, variant.discounted_price)`
   * solo sirve cuando `min_qty == 1` -- el backend puebla `discounted_price`
   * directamente ahí (`menu_unit_discount`), pero lo deja en `null` cuando
   * `min_qty > 1` (p. ej. "2 x $15.000"), porque no puede prometer un precio
   * por unidad que depende de una cantidad que el cajero todavía no eligió
   * (mismo motivo documentado en `product-select.component.ts`). Para ese
   * caso se usa `packagePrice()` -- el mismo cálculo por bloques de
   * `min_qty` que ya usa el modal de selección, importado del util
   * compartido en vez de reimplementarlo aquí.
   */
  private cartLinePromo(
    variant: MenuVariant,
    quantity: number,
    addonsTotal = 0,
  ): CartLinePromo | null {
    const promo = variant.promotion;
    if (!promo || quantity < promo.min_qty) return null;
    // Las adiciones (toppings/opciones "cantidad") se cobran a precio de catálogo,
    // sin descuento -- se suman igual a ambos lados para que el tachado/insignia
    // sigan reflejando solo el descuento de la presentación, pero el total con
    // descuento ("$X") que ve el cajero sí cuadre con `it.subtotal` (que SÍ las
    // incluye, ver `addDraftFromSelection`). Sin esto, "Subtotal"/"TOTAL ORDEN"
    // quedaban más altos que la suma de los precios mostrados por línea.
    const originalAmount = variant.price * quantity + addonsTotal;
    const discountedAmount =
      (promo.min_qty === 1
        ? effectivePrice(variant.price, variant.discounted_price) * quantity
        : packagePrice(variant.price, promo, quantity)) + addonsTotal;
    if (discountedAmount >= originalAmount) return null;
    return {
      badge: promo.short_condition,
      originalAmount,
      discountedAmount,
      savings: originalAmount - discountedAmount,
    };
  }

  /**
   * Igual que `cartLinePromo()` pero para un grupo de una o más filas ya
   * persistidas de la misma presentación+opciones+notas (spec 118,
   * research.md D4 — el agrupamiento visual vive en `persistedItemsView()`,
   * que llama a este método con las filas del grupo).
   *
   * `OrderItem.discounted_unit_price`/`.discounted_line_total` (spec 038) se
   * recalculan y persisten en `refresh_order_item_discounts`
   * (`pos-backend/app/api/v1/orders/checkout.py`, spec 118), llamada al
   * final de cada mutación de líneas de un pedido abierto —
   * `orders.service.create_order`, `orders.consolidation.consolidate_table`/
   * `add_item_to_order` y `orders.kitchen.void_item` — y también en
   * `cart.service.submit_cart` (canal QR, sin cambio de comportamiento desde
   * spec 089). Antes de esta spec, solo `submit_cart` los escribía: toda
   * línea creada por la Terminal (mostrador/mesero) quedaba en `NULL`.
   *
   * Mientras alguna fila del grupo no tenga `discounted_unit_price` (pedido
   * histórico creado antes de esta spec, aún sin ninguna mutación nueva que
   * dispare el recálculo — research.md D7), este método cae a `catalogPromo`
   * (la promoción vigente de esta variante en el catálogo, vía
   * `lk.variantPromotion()`) para ESTIMAR la insignia/tachado con el mismo
   * cálculo por bloques de `cartLinePromo()` (`packagePrice()`) — una
   * estimación visible para el personal antes de cobrar, nunca el importe
   * autoritativo (spec 115, hallazgo adicional).
   */
  private persistedLinePromo(
    rows: DiningOrderItem[],
    catalogPromo: MenuVariantPromotion | null = null,
  ): CartLinePromo | null {
    const totalQty = rows.reduce((s, r) => s + r.quantity, 0);
    const originalAmount = rows.reduce(
      (s, r) => s + Number(r.unit_price) * r.quantity + Number(r.addons_total ?? 0),
      0,
    );
    const anyDiscounted = rows.some((r) => r.discounted_unit_price != null);
    if (anyDiscounted) {
      const discountedAmount = rows.reduce((s, r) => s + this.itemLineTotal(r), 0);
      if (discountedAmount >= originalAmount) return null;
      const percent = Math.round((1 - discountedAmount / originalAmount) * 100);
      if (percent <= 0) return null;
      return {
        badge: `-${percent}%`,
        originalAmount,
        discountedAmount,
        savings: originalAmount - discountedAmount,
      };
    }
    if (!catalogPromo || totalQty < catalogPromo.min_qty) return null;
    // Misma presentación+opciones ⇒ mismo `unit_price` en todas las filas del grupo.
    const unitPrice = Number(rows[0].unit_price);
    const addonsTotal = rows.reduce((s, r) => s + Number(r.addons_total ?? 0), 0);
    const discountedAmount = packagePrice(unitPrice, catalogPromo, totalQty) + addonsTotal;
    if (discountedAmount >= originalAmount) return null;
    return {
      badge: catalogPromo.short_condition,
      originalAmount,
      discountedAmount,
      savings: originalAmount - discountedAmount,
    };
  }

  private readonly lookup = computed<MenuLookup>(() =>
    buildMenuLookup(this.menuService.categories()),
  );

  /**
   * Pedidos QR que el comensal envió y esperan que el cajero valide su pago.
   *
   * Se excluyen del flujo del terminal (`activeOrders`) porque todavía no han
   * descontado inventario ni están en cocina: no se pueden editar ni cobrar
   * hasta confirmarlos.
   *
   * **Solo canal `qr`** (feature 028, T010): un pedido de mostrador creado con
   * `hold_for_payment` también vive en `pendiente` mientras el cajero lo arma,
   * pero no tiene ningún intento de pago que revisar — no debe aparecer en el
   * bloque de validación de pagos.
   */
  readonly pendingOrders = computed(() =>
    this.orders().filter((o) => o.status === 'pendiente' && o.channel === 'QR_MENU'),
  );

  /**
   * Órdenes activas por mesa: ni terminales ni QR sin confirmar. Un pedido de
   * mostrador `hold_for_payment` también vive en `'pendiente'` mientras se arma
   * (ver `pendingOrders` arriba) pero SÍ es editable/seleccionable — solo el
   * canal `QR_MENU` necesita `confirmOrder()` antes de entrar aquí. Sin esto,
   * `selectTable()` no auto-seleccionaba un pedido de mostrador recién creado
   * tras recargar la página (el store se recrea y pierde la selección en
   * memoria de `createManualOrderFromDraft()`).
   *
   * Bugfix (gap de spec 035, A-52): una orden `'pagada'` sigue contando como
   * activa **sin importar en qué vaya la cocina**. Antes se excluía en cuanto
   * `hasPendingKitchenWork(o)` se volvía `false` — o sea, justo al terminar de
   * cocinar (`marcarListo()`) — lo que hacía desaparecer un pedido ya cobrado
   * de mostrador mientras la sesión de mesa seguía abierta. Quién decide si el
   * pedido ya "no está" es el backend: `reload()` siempre pide
   * `GET /orders?active_sessions_only=true` (`dining-session.service.ts`), que
   * solo deja de devolver la orden cuando `TableSession.status !== 'active'`
   * (tras `Liberar Mesa`). No hace falta que el frontend repita ese criterio
   * mirando cocina.
   */
  private readonly activeOrders = computed(() =>
    this.orders().filter(
      (o) => o.status !== 'cancelada' && (o.status !== 'pendiente' || o.channel !== 'QR_MENU'),
    ),
  );

  /** Pedidos editables/cobrables de la mesa: los `pendiente` aún no lo son. */
  private ordersOfTable(tableId: string): DiningOrder[] {
    return this.activeOrders().filter((o) => o.dining_table_id === tableId);
  }

  /**
   * Todo lo que la mesa tiene vivo, **incluidos los pedidos por confirmar**.
   *
   * Es lo que alimenta el tablero: una mesa con un pedido del QR esperando
   * confirmación no está libre, y su consumo tampoco es cero. Desde spec 035
   * (A-52), una orden `'pagada'` (se cobró antes de enviarla a cocina, spec
   * 028) también sigue contando como consumo vivo — sin importar si a la
   * cocina ya le faltan ítems por terminar o no.
   *
   * Bugfix (gap de spec 035, A-52): antes solo contaba mientras
   * `hasPendingKitchenWork(o)` fuera `true`, así que en cuanto cocina
   * terminaba (`marcarListo()`) la orden `'pagada'` desaparecía de aquí — la
   * mesa se veía "libre" con la sesión todavía abierta y nadie había tocado
   * "Liberar Mesa". Una orden `'pagada'` solo deja de estar viva cuando el
   * backend cierra su sesión (`TableSessionService.release()`); ese filtro ya
   * lo aplica `reload()` al pedir `active_sessions_only=true`
   * (`dining-session.service.ts`), así que no hace falta duplicarlo aquí
   * mirando el estado de cocina.
   */
  private tableOrders(tableId: string): DiningOrder[] {
    return this.orders().filter((o) => o.dining_table_id === tableId && o.status !== 'cancelada');
  }

  /** Pedidos QR por confirmar de la mesa seleccionada. */
  readonly pendingOfSelectedTable = computed(() => {
    const id = this.selectedTableId();
    return id ? this.pendingOrders().filter((o) => o.dining_table_id === id) : [];
  });

  /**
   * Estado de la columna central de la terminal (feature 028, T003): reemplaza
   * las dos pestañas por una sola vista que se decide sola según lo que tiene
   * la mesa, en vez de que el cajero tenga que ir a buscarla.
   *
   * - `'validar-pago'`: hay al menos un pedido QR esperando que el cajero
   *   apruebe/rechace su comprobante o confirme el efectivo. Tiene prioridad
   *   sobre todo lo demás: es lo más urgente en pantalla.
   * - `'mesa-libre'`: la mesa no tiene ningún pedido vivo NI sesión abierta —
   *   bloque puramente informativo (spec 045); crear un pedido nuevo se hace
   *   desde el botón fijo de "Pedido de mostrador" o F3, que navegan a la
   *   vista dedicada (`manual-order-page.component.ts`), no desde aquí.
   * - `'ocupada-sin-pedido'` (spec 110): la mesa SÍ tiene una sesión abierta
   *   (`table.status === 'ocupada'`, mismo criterio que ya usa
   *   `deriveTableStatus`) pero cero pedidos vivos — p. ej. se rechazó el
   *   único pedido manual antes de que cocina recibiera algo. Antes esto
   *   colapsaba a `'mesa-libre'` y ocultaba toda la columna de detalle,
   *   dejando la mesa sin ninguna forma de liberarse desde la interfaz
   *   (bug en producción). Ahora sí se distingue de una mesa realmente
   *   libre, para que el panel de detalle se muestre con "Liberar Mesa"
   *   como única acción.
   * - `'armando-pedido'` / `'pedido-activo'`: se sigue mostrando el panel de
   *   carrito existente (`app-pos-order-panel`), que ya distingue internamente
   *   entre un draft sin guardar y un pedido persistido.
   */
  readonly centralState = computed<'validar-pago' | 'mesa-libre' | 'ocupada-sin-pedido' | 'pedido'>(
    () => {
      if (this.pendingOfSelectedTable().length > 0) return 'validar-pago';
      const tableId = this.selectedTableId();
      if (!tableId) return 'pedido'; // nada seleccionado: pos-order-panel pinta su placeholder
      const hasTableConsumption = this.tableOrders(tableId).length > 0;
      if (!hasTableConsumption && !this.hasDraft()) {
        const tableStatus = this.tables().find((t) => t.id === tableId)?.status;
        return tableStatus === 'ocupada' ? 'ocupada-sin-pedido' : 'mesa-libre';
      }
      return 'pedido';
    },
  );

  /**
   * Spec 048: cuál de las dos pestañas eligió el cajero cuando la mesa tiene
   * a la vez un pago pendiente de confirmar y un pedido pagado/activo — la
   * más urgente por defecto. Se reinicia en `resetTransient()` al cambiar de
   * selección; `reload()` NO la toca, así que un pago nuevo que llegue
   * mientras el cajero ya está viendo "Pedido de la mesa" no lo saca de ahí.
   */
  readonly centralPanelTab = signal<'validar-pago' | 'pedido'>('validar-pago');

  /**
   * ¿La mesa seleccionada tiene A LA VEZ algún pago pendiente de confirmar y
   * algún pedido pagado/activo? (spec 048, FR-001). `ordersOfTable` ya
   * excluye exactamente lo que hay en `pendingOfSelectedTable` (misma
   * frontera `pendiente`+`qr`), así que basta con combinar ambos.
   */
  readonly hasPendingAndActiveOrders = computed(() => {
    const tableId = this.selectedTableId();
    if (!tableId) return false;
    return this.pendingOfSelectedTable().length > 0 && this.ordersOfTable(tableId).length > 0;
  });

  /**
   * Qué debe renderizar el panel central (spec 048, FR-002/FR-003/FR-005):
   * la pestaña elegida por el cajero cuando hay ambos tipos de pedido a la
   * vez, o `centralState()` sin cambios en cualquier otro caso — mismo tipo
   * de valor que ya consume el `@switch` de la plantilla.
   */
  readonly effectiveCentralView = computed<
    'validar-pago' | 'mesa-libre' | 'ocupada-sin-pedido' | 'pedido'
  >(() => (this.hasPendingAndActiveOrders() ? this.centralPanelTab() : this.centralState()));

  readonly selectedTable = computed<Table | null>(
    () => this.tables().find((t) => t.id === this.selectedTableId()) ?? null,
  );

  readonly selectedOrder = computed<DiningOrder | null>(
    () => this.orders().find((o) => o.id === this.selectedOrderId()) ?? null,
  );

  /**
   * A pedido del usuario: el pedido seleccionado es uno de los pagos QR por
   * confirmar (mismo criterio que `pendingOrders` -- `pendiente` + canal
   * `QR_MENU`) -- todavía no se envió a cocina ni tiene un pago resuelto, así
   * que `app-pos-order-panel` lo muestra de sólo lectura (sin "+ Agregar
   * producto" ni "Marcar pedido listo") y `app-pos-checkout-panel` no ofrece
   * ningún cobro para él -- su único camino es la tarjeta de
   * `app-payment-attempt-review-panel`, que ya se ve siempre que la mesa
   * tenga algún pago pendiente, sin importar cuál pestaña "Pedido N" esté
   * activa.
   */
  readonly selectedOrderPending = computed(() => {
    const o = this.selectedOrder();
    return !!o && o.status === 'pendiente' && o.channel === 'QR_MENU';
  });

  /**
   * Spec 059, Historia 3: reemplaza a `hasActiveOrder` (que solo miraba
   * `selectedTableId()`) — un pedido de Domicilio/Para llevar seleccionado
   * vía `selectStandaloneOrder()` no tiene mesa, pero sí debe mostrar su
   * detalle en `pos-order-panel.component.ts` en vez del placeholder.
   */
  readonly hasActiveSelection = computed(
    () => !!this.selectedTableId() || !!this.selectedOrderId(),
  );

  /**
   * Mesa destino del CTA "+ Crear pedido nuevo" cuando ya hay una mesa
   * seleccionada (p. ej. panel de cobro con una mesa libre enfocada, o
   * detalle de una mesa). `null` si no hay ninguna seleccionada -- en ese
   * caso table-sessions.component.ts navega a la ruta genérica (sin
   * `:tableId`) para que el usuario elija la mesa en el propio formulario, en
   * vez de auto-asignar la primera mesa libre (bug: el cajero terminaba en el
   * detalle de una mesa que nunca tocó).
   */
  readonly newOrderTableId = computed(() => this.selectedTableId());

  /**
   * Pestañas de pedido (cuando la mesa tiene >1 orden viva). Rotuladas
   * "Pedido N" con el `table_order_number` que asigna el backend una sola
   * vez al crear el pedido (spec 087, FR-006/FR-009, A-86) — ya no por
   * posición en el arreglo (bug: `tableOrders()` hereda el orden descendente
   * por `created_at` de `GET /orders`, así que el pedido más nuevo aparecía
   * como "Pedido 1" y desplazaba los números de los demás). Un pedido
   * histórico sin número (creado antes de esta spec) se rotula solo "Pedido",
   * sin número. El nombre del cliente ya se muestra una sola vez en la
   * cabecera, no repetido por pestaña.
   *
   * A pedido del usuario: fuente `tableOrders()` (incluye los pagos QR por
   * confirmar), no `ordersOfTable()` (los excluye a propósito, ver su
   * docstring) — antes un pago pendiente no tenía pestaña propia, así que su
   * detalle de ítems solo se veía mezclado en el bloque aparte "Cuenta de la
   * mesa" en vez del carrito normal. Ahora es una pestaña más, marcada
   * `pending` para la insignia "Por confirmar" — clic y se ve como cualquier
   * otro pedido (de sólo lectura, ver `selectedOrderPending`).
   */
  /** Lista ordenada de pedidos de la cuenta activa -- los de la mesa
   *  seleccionada (`tableOrders()`, incluye pagos QR por confirmar) o, sin
   *  mesa, el único pedido seleccionado (mostrador/Domicilio/Para llevar).
   *  Base común de `orderTabs()` (pestañas, solo con 2+ pedidos) y
   *  `orderStatuses()` (estado de cada pedido, con cualquier cantidad). */
  private selectedAccountOrders(): DiningOrder[] {
    const t = this.selectedTableId();
    if (t) {
      return [...this.tableOrders(t)].sort((a, b) => {
        const an = a.table_order_number,
          bn = b.table_order_number;
        if (an != null && bn != null) return an - bn;
        if (an == null && bn == null) return a.created_at.localeCompare(b.created_at);
        return an == null ? 1 : -1;
      });
    }
    const order = this.selectedOrder();
    return order ? [order] : [];
  }

  readonly orderTabs = computed(() => {
    const list = this.selectedAccountOrders();
    return list.length > 1
      ? list.map((o) => ({
          id: o.id,
          label: o.table_order_number != null ? `Pedido ${o.table_order_number}` : 'Pedido',
          pending: o.status === 'pendiente' && o.channel === 'QR_MENU',
          // Spec 156 (US3): estado de pago por pestaña -- mismo par ya usado
          // en `tablesView()`/`order-summary-card.component.ts`, ahora
          // también visible aquí, donde el cajero elige qué cobrar.
          paid: o.paid,
          paymentStatusLabel: o.payment_status ? paymentStatusLabel(o.payment_status) : undefined,
          paymentStatusClass: o.payment_status ? paymentStatusClass(o.payment_status) : undefined,
          paymentStatusSeverity: o.payment_status
            ? paymentStatusSeverity(o.payment_status)
            : undefined,
        }))
      : [];
  });

  /** A pedido del usuario: status/payment_status del pedido SELECCIONADO
   *  únicamente (no de toda la cuenta) -- visible debajo del título "Cuenta
   *  de la mesa" (session-bill-panel.component.ts). Con 2+ pestañas
   *  "Pedido N", cambiar de pestaña cambia este estado -- nunca lista las
   *  demás órdenes de la mesa a la vez, para no mezclar el estado del
   *  pedido que el cajero está mirando con el de otro que no eligió. Array
   *  de 0 o 1 elemento, no un valor plano, para que el `@for` del template
   *  no necesite una rama aparte. */
  readonly orderStatuses = computed(() => {
    const o = this.selectedOrder();
    if (!o) return [];
    return [
      {
        id: o.id,
        label: o.table_order_number != null ? `Pedido ${o.table_order_number}` : 'Pedido',
        statusLabel: orderStatusLabel(o.status),
        statusSeverity: orderStatusSeverity(o.status),
        // Crudo (no traducido), para que quien consuma este computed pueda
        // comparar contra 'PAID'/'UNPAID' sin depender de la etiqueta en
        // español (p. ej. ocultar "Subtotal mesa/Total a cobrar" cuando ya
        // está pagado -- a pedido del usuario, session-bill-panel.component.ts).
        paymentStatus: o.payment_status,
        paymentStatusLabel: o.payment_status ? paymentStatusLabel(o.payment_status) : undefined,
        paymentStatusSeverity: o.payment_status
          ? paymentStatusSeverity(o.payment_status)
          : undefined,
      },
    ];
  });

  /**
   * Ids de los pedidos de la mesa seleccionada aún sin cobrar -- universo de
   * selección de `selectedChargeOrderIds`/`chargeOrderIdsParam` (spec 156).
   *
   * Bugfix: `equal` por contenido (no la igualdad por referencia por
   * defecto) -- sin esto, cualquier refresco de `orders()` en segundo plano
   * (sondeo, o un evento de tiempo real de OTRA mesa del negocio) produce un
   * arreglo nuevo aunque el conjunto de ids no cambie, y el efecto de reset
   * del constructor lo toma como "cambió de verdad" -- borra la selección de
   * un pedido específico a mitad de que el cajero revisa su pago (spec 153,
   * "cobrar sin entregar": esa revisión alarga la ventana de la carrera) y
   * termina cobrando TODOS los pedidos en vez de solo el elegido.
   */
  private readonly chargeableOrderIds = computed(
    () =>
      this.orderTabs()
        .filter((t) => !t.paid)
        .map((t) => t.id),
    { equal: (a, b) => a.length === b.length && a.every((id) => b.includes(id)) },
  );

  /**
   * Acota la selección a un único pedido (spec 156, US1): elegir una pestaña
   * "Pedido N" para verla no solo enfoca su carrito (`selectOrder()`) --
   * también deja ESE pedido como el único a cobrar. Con 2+ pedidos esto ya
   * era el comportamiento por defecto (ver el efecto de reset del
   * constructor) -- este método vuelve a acotar si antes se había elegido
   * "Cobrar toda la mesa" (`chargeAllOrders()`).
   *
   * Bugfix (a pedido del usuario): si el pedido ya está pagado, no hay nada
   * que cobrar de él -- no toca la selección (ni dispara un refresco). Sin
   * este guard, elegir la pestaña de un pedido Pagado (solo para ver su
   * detalle) lo dejaba como único seleccionado para cobrar, y el backend lo
   * rechazaba con 409 ("Algunos pedidos seleccionados no se pueden
   * cobrar."), aunque el cajero no tuviera ninguna intención de cobrarlo.
   */
  selectChargeOrderOnly(orderId: string): void {
    if (!this.chargeableOrderIds().includes(orderId)) return;
    this.chargeAllExplicit.set(false);
    this.chargeSelectionPinned.set(false);
    this.selectedChargeOrderIds.set(new Set([orderId]));
    void this.loadSessionBill(this.selectedTableId());
  }

  /**
   * HU-018: alterna `orderId` dentro de la selección de cobro, para marcar
   * un subconjunto arbitrario de 2+ cuentas de la mesa -- no solo "una"
   * (`selectChargeOrderOnly`) o "todas" (`chargeAllOrders`) -- y cobrarlas
   * juntas en una sola transacción (spec 156, `order_ids`). Fija
   * `chargeSelectionPinned` para que el efecto de reset del constructor no
   * la resincronice mientras el cajero sigue marcando/desmarcando cuentas.
   *
   * La primera llamada (todavía sin fijar) arranca de una selección VACÍA,
   * sin importar qué hubiera seleccionado antes (el default de "todas" o
   * "la que se está viendo") -- es "entrar al modo de selección múltiple y
   * marcar la primera", no alternar contra un estado previo que el cajero
   * nunca eligió a propósito. Las siguientes, ya fijadas, alternan contra lo
   * ya marcado en esta misma selección.
   */
  toggleChargeOrderSelection(orderId: string): void {
    if (!this.chargeableOrderIds().includes(orderId)) return;
    this.chargeAllExplicit.set(false);
    const wasPinned = this.chargeSelectionPinned();
    this.chargeSelectionPinned.set(true);
    const current = wasPinned ? new Set(this.selectedChargeOrderIds()) : new Set<string>();
    if (current.has(orderId)) current.delete(orderId);
    else current.add(orderId);
    this.selectedChargeOrderIds.set(current);
    void this.loadSessionBill(this.selectedTableId());
  }

  /**
   * Cobra TODOS los pedidos pendientes de la mesa juntos, en una sola
   * transacción (spec 156, US2) -- a pedido del usuario, ahora es la ÚNICA
   * forma de llegar a "todos" con 2+ pedidos: ya no basta con no elegir
   * ninguna pestaña, porque eso cobraba por accidente toda la mesa de una
   * vez (con un solo método de pago) cuando el cajero solo quería cobrar el
   * pedido que tenía abierto. Marca `chargeAllExplicit` para que el efecto
   * de reset del constructor no lo vuelva a acotar si el conjunto de
   * pedidos cobrables cambia de verdad mientras tanto.
   */
  chargeAllOrders(): void {
    this.chargeAllExplicit.set(true);
    this.chargeSelectionPinned.set(false);
    this.selectedChargeOrderIds.set(new Set(this.chargeableOrderIds()));
    void this.loadSessionBill(this.selectedTableId());
  }

  /**
   * `order_ids` a mandar en el próximo `/bill`/`/charge` (spec 156).
   * `undefined` si la selección cubre exactamente todos los pedidos
   * facturables actuales -- para no romper el contrato existente del
   * backend ("sin `order_ids`" = cobrar todo). El arreglo de ids
   * seleccionados en cualquier otro caso.
   */
  readonly chargeOrderIdsParam = computed<string[] | undefined>(() => {
    const selected = this.selectedChargeOrderIds();
    const all = this.chargeableOrderIds();
    if (selected.size === 0) return undefined;
    if (selected.size === all.length && all.every((id) => selected.has(id))) return undefined;
    return [...selected];
  });

  /**
   * A pedido del usuario: el total del pedido enfocado por su propia pestaña
   * "Pedido N" -- lo consume "Cuenta de la mesa" (session-bill-panel) para
   * acompañar al desglose de TODA la mesa que ya mostraba, sin pista de
   * cuánto sumaba el pedido que el cajero tenía enfocado a la izquierda.
   * Mismo `subtotal()` que ya usa el carrito (`cartView()` del pedido
   * seleccionado, con el descuento por ítem ya aplicado si lo hay) — `null`
   * con un único pedido en la mesa (sin pestañas, sería el mismo número que
   * el del resto del panel).
   */
  readonly selectedOrderTotal = computed(() =>
    this.orderTabs().length > 0 ? this.subtotal() : null,
  );

  /**
   * A pedido del usuario: suma de referencia de TODOS los pedidos sin cobrar
   * de la mesa, independiente de a cuál(es) esté acotado el cobro
   * (`chargeOrderIdsParam()`/`selectedChargeOrderIds`) -- desde que el
   * cobro por defecto con 2+ pedidos pasó a ser por-pedido en vez de toda la
   * mesa junta, "Total a cobrar" ya no refleja necesariamente el consumo
   * completo de la mesa, y el cajero no debe perder de vista cuánto suma en
   * total mientras cobra cuenta por cuenta. `null` con 0 o 1 pedido (ahí
   * "Total a cobrar" YA es el total de la mesa, mostrar esto sería
   * redundante). Mismo criterio de `subtotal()` (neto, con descuentos por
   * ítem ya aplicados), pero sumado sobre cada pedido no pagado en vez de
   * solo el enfocado.
   */
  readonly tableSubtotalAllOrders = computed(() => {
    if (this.orderTabs().length <= 1) return null;
    return this.ordersView()
      .filter((v) => !v.order.paid)
      .reduce((sum, v) => sum + v.items.reduce((s, it) => s + it.subtotal, 0), 0);
  });

  /**
   * Vista "Todos los pedidos" activa (spec 049, FR-009/FR-011): por defecto
   * cuando la mesa tiene más de un pedido — coincide con el mockup, donde esa
   * pestaña ya viene activa. Se reinicia junto al resto del estado transitorio
   * de la selección en `selectTable()`.
   */
  readonly showAllOrders = signal(false);

  /**
   * Una tarjeta por pedido de la mesa seleccionada (spec 049, D4/D5): sus
   * ítems ya persistidos (sin draft, que solo aplica al pedido en edición),
   * la hora de creación y si le falta algo por preparar.
   */
  readonly ordersView = computed(() => {
    const t = this.selectedTableId();
    if (!t) return [];
    return this.ordersOfTable(t).map((order) => ({
      order,
      items: this.persistedItemsView(order),
      // spec 138 (FR-008): la hora del pedido en la zona del negocio, no en la del navegador.
      createdAtLabel: formatInZone(order.created_at, this.tenantInfo.timezone(), {
        hour: '2-digit',
        minute: '2-digit',
      }),
      pending: hasPendingKitchenWork(order),
    }));
  });

  /**
   * Chip de estado de la mesa seleccionada (spec 049, D7) — mismo par
   * `STATUS_META`/`deriveTableStatus` que ya usa `tablesView()`, pero
   * calculado directo sobre la mesa seleccionada, sin depender del
   * filtro/búsqueda de la grilla (que podría excluirla de `tablesView()`).
   *
   * Spec 059, Historia 3: sin mesa pero con un pedido de Domicilio/Para
   * llevar seleccionado, cae al mismo cálculo de un solo pedido que ya usa
   * `toOrderCardView()` (research.md §5), en vez de devolver `null`.
   */
  readonly selectedTableStatusMeta = computed(() => {
    const table = this.selectedTable();
    if (table) {
      const status = deriveTableStatus(this.tableOrders(table.id), table.status);
      return STATUS_META[status];
    }
    const order = this.selectedOrder();
    if (!order) return null;
    return STATUS_META[deriveTableStatus([order], 'ocupada')];
  });

  readonly tablesView = computed(() => {
    this.nowTick();
    const term = this.search().trim();
    const f = this.filter();
    return this.tables()
      .filter((t) => {
        const status = deriveTableStatus(this.tableOrders(t.id), t.status);
        if (f === 'libres' && status !== 'libre') return false;
        if (f === 'ocupadas' && status === 'libre') return false;
        if (f === 'pendientes' && !NEEDS_STAFF.includes(status)) return false;
        if (term && !String(t.number).includes(term)) return false;
        return true;
      })
      .map((t) => {
        const list = this.tableOrders(t.id);
        const status = deriveTableStatus(list, t.status);
        const meta = STATUS_META[status];
        const items = list.reduce(
          (n, o) =>
            n +
            (o.items ?? [])
              .filter((i) => i.estado_cocina !== 'cancelado')
              .reduce((x, i) => x + i.quantity, 0),
          0,
        );
        const subtotal = list.reduce((s, o) => s + this.orderSubtotal(o), 0);
        const oldest = list.length
          ? Math.min(...list.map((o) => new Date(o.created_at).getTime()))
          : null;
        // spec 146 (FR-002/FR-008, A-150), ampliado a pedido del usuario: la
        // tarjeta muestra el status/payment_status crudos del último pedido
        // (el más reciente) en vez del badge sintético de ocupación -- mismo
        // criterio que `selectedSingleOrder()`. `list[0]` ya es el más
        // reciente porque `tableOrders()` hereda el orden descendente por
        // `created_at` de `GET /orders` (ver nota en `orderTabs()`). Con cero
        // pedidos se conserva tal cual `statusLabel`/`chipClass` (también
        // usados por `manual-order-page.component.ts` para "Libre"/
        // deshabilitar mesas); con varios, `ordersCount` sigue marcando el
        // badge "N pedidos" para no confundirlo con el único pedido vivo.
        const latest = list.length > 0 ? list[0] : null;
        const attendedBy = latest ? orderAttendedBy(latest) : undefined;
        return {
          id: t.id,
          number: t.number,
          name: t.name,
          // Estado crudo (sin derivar a etiqueta): `pos-tables-panel.
          // component.ts` lo usa para distinguir "ocupada por una sesión de
          // mesa activa sin comanda todavía" (status 'ocupada', ordersCount
          // 0) de una mesa genuinamente libre -- la primera sí tiene a dónde
          // navegar (la sesión existe y se puede liberar), la segunda no.
          status,
          statusLabel: meta.label,
          statusLabelShort: latest ? orderStatusLabel(latest.status) : SHORT_STATUS_LABEL[status],
          chipClass: latest ? orderStatusClass(latest.status) : meta.chip,
          chipSeverity: latest ? orderStatusSeverity(latest.status) : meta.severity,
          paymentStatusLabel: latest?.payment_status
            ? paymentStatusLabel(latest.payment_status)
            : undefined,
          paymentStatusClass: latest?.payment_status
            ? paymentStatusClass(latest.payment_status)
            : undefined,
          paymentStatusSeverity: latest?.payment_status
            ? paymentStatusSeverity(latest.payment_status)
            : undefined,
          // spec 151 (ajuste post-implementación): estado del tablero de
          // cocina del último pedido, visible solo con el módulo "cocina"
          // activo para el tenant.
          kitchenStatusLabel:
            this.planSummary.includes('cocina') && latest?.kitchen_status
              ? kitchenBoardStatusLabel(latest.kitchen_status)
              : undefined,
          kitchenStatusClass:
            this.planSummary.includes('cocina') && latest?.kitchen_status
              ? kitchenBoardStatusClass(latest.kitchen_status)
              : undefined,
          kitchenStatusSeverity:
            this.planSummary.includes('cocina') && latest?.kitchen_status
              ? kitchenBoardStatusSeverity(latest.kitchen_status)
              : undefined,
          // spec 147: igual que paymentStatusLabel, del último pedido de la
          // mesa -- con varios, a quién atendió el pedido más reciente sigue
          // siendo un dato útil en la tarjeta.
          attendedByLabel: attendedBy?.label,
          attendedByValue: attendedBy?.value,
          channelLabel: latest ? orderChannelLabel(latest.channel) : undefined,
          channelIcon: latest ? orderChannelIcon(latest.channel) : undefined,
          itemsLabel: `${items} ${items === 1 ? 'producto' : 'productos'}`,
          elapsedLabel: this.sinceLabel(oldest),
          // Mockup de referencia (terminal-de-mesas/code.html): una mesa sin
          // ningún pedido muestra "—", no "$0" -- distingue a simple vista
          // "sin consumo" de "consumo por $0" (que no ocurre en la práctica,
          // pero "—" es la lectura correcta de "nada que cobrar todavía").
          totalLabel: list.length === 0 ? '—' : this.fmt(subtotal),
          ordersCount: list.length,
          selected: t.id === this.selectedTableId(),
        };
      });
  });

  readonly noTablesFound = computed(() => this.tablesView().length === 0);

  /**
   * Conteos por ocupación de TODAS las mesas (sin aplicar `search()`), para
   * los badges de la franja de filtros. Usa los mismos predicados que
   * `tablesView()` para que el número de cada badge coincida exactamente con
   * lo que ese filtro va a mostrar.
   */
  readonly tableCounts = computed(() => {
    const list = this.tables();
    let libres = 0;
    let ocupadas = 0;
    let pendientes = 0;
    for (const t of list) {
      const status = deriveTableStatus(this.tableOrders(t.id), t.status);
      if (status === 'libre') libres++;
      else ocupadas++;
      if (NEEDS_STAFF.includes(status)) pendientes++;
    }
    return { total: list.length, libres, ocupadas, pendientes };
  });

  /**
   * Spec 059, Historia 2: pedidos `DELIVERY`/`TAKEAWAY` pendientes de cobro
   * y/o de cocina (`status !== 'cancelada'`), mapeados al mismo shape que
   * consumen las tarjetas de mesa. Filtra sobre `orders()`, ya poblado por
   * `reloadOrders()` sin ningún endpoint nuevo (research.md §4).
   *
   * Criterio de salida de la lista (spec 157, A-160, ajuste 2026-11-12 pedido
   * por el usuario, corregido el mismo día): sin el módulo de Cocina activo,
   * se mantiene el criterio original de spec 036/059 -- `!paid` (desaparece
   * apenas se cobra, no hay ningún paso de cocina que esperar). Con el
   * módulo activo, un pedido sin mesa sigue su propio ciclo de cocina igual
   * que una mesa (ver `checkout.checkout_and_send`/`kitchen.deliver_order`):
   * desaparece únicamente cuando `paid && status === 'entregado'`.
   *
   * Importante: NO se oculta solo por `kitchen_status === 'LISTO'` -- un
   * intento anterior lo hacía, y producía un candado sin salida: al
   * desaparecer de esta pestaña en cuanto llegaba a `'LISTO'`, nadie podía
   * volver a seleccionar el pedido para pulsar "Entregar" (ese botón vive
   * en el detalle, que requiere tenerlo seleccionado aquí), así que se
   * quedaba atascado para siempre en la columna "LISTO" del tablero de
   * cocina. Debe seguir visible y seleccionable en toda la fase
   * `SIN_PREPARAR`/`EN_PROGRESO`/`LISTO` -- solo se va una vez entregado de
   * verdad.
   */
  private ordersByTypeFiltered(type: 'DELIVERY' | 'TAKEAWAY'): OrderSummaryCardView[] {
    const cocinaAccess = this.planSummary.includes('cocina');
    return this.orders()
      .filter((o) => o.order_type === type && o.status !== 'cancelada')
      .filter((o) => (cocinaAccess ? !(o.paid && o.status === 'entregado') : !o.paid))
      .map((o) => this.toOrderCardView(o));
  }

  private readonly deliveryOrders = computed(() => this.ordersByTypeFiltered('DELIVERY'));
  private readonly takeawayOrders = computed(() => this.ordersByTypeFiltered('TAKEAWAY'));

  /**
   * Usado por `pos-tables-panel.component.ts` para las pestañas
   * "Domicilios"/"Para llevar" — acepta `OrderTypeTab` completo (no solo las
   * dos pestañas de pedido sin mesa) para que el template no necesite
   * angostar `store.orderTypeTab()` él mismo; `'mesas'` simplemente no
   * corresponde a ningún pedido sin mesa.
   */
  ordersByType(tab: OrderTypeTab): OrderSummaryCardView[] {
    if (tab === 'domicilios') return this.deliveryOrders();
    if (tab === 'para-llevar') return this.takeawayOrders();
    return [];
  }

  /**
   * spec 146 (FR-008, A-150): a diferencia de la tarjeta de **mesa** (agregado
   * de varias órdenes, que sí sigue usando `deriveTableStatus`/`STATUS_META`
   * como heurística de ocupación), esta es la tarjeta de una orden
   * **individual** (domicilio/para llevar) — muestra siempre el `status`
   * crudo de esa orden específica, sin pasar por `deriveTableStatus`.
   */
  private toOrderCardView(o: DiningOrder): OrderSummaryCardView {
    const attendedBy = orderAttendedBy(o);
    return {
      id: o.id,
      title: o.order_type === 'DELIVERY' ? 'Domicilio' : 'Para llevar',
      statusLabel: orderStatusLabel(o.status),
      statusClass: orderStatusClass(o.status),
      statusSeverity: orderStatusSeverity(o.status),
      // spec 146 (FR-002, A-150): siempre una orden única aquí -- mismo
      // criterio que `tablesView()` con una sola orden.
      paymentStatusLabel: o.payment_status ? paymentStatusLabel(o.payment_status) : undefined,
      paymentStatusClass: o.payment_status ? paymentStatusClass(o.payment_status) : undefined,
      paymentStatusSeverity: o.payment_status ? paymentStatusSeverity(o.payment_status) : undefined,
      // spec 151 (ajuste post-implementación): mismo criterio que
      // `tablesView()` -- visible solo con el módulo "cocina" activo.
      kitchenStatusLabel:
        this.planSummary.includes('cocina') && o.kitchen_status
          ? kitchenBoardStatusLabel(o.kitchen_status)
          : undefined,
      kitchenStatusClass:
        this.planSummary.includes('cocina') && o.kitchen_status
          ? kitchenBoardStatusClass(o.kitchen_status)
          : undefined,
      kitchenStatusSeverity:
        this.planSummary.includes('cocina') && o.kitchen_status
          ? kitchenBoardStatusSeverity(o.kitchen_status)
          : undefined,
      secondaryLabel: o.customer_name || 'Consumidor final',
      elapsedLabel: this.sinceLabel(new Date(o.created_at).getTime()),
      attendedByLabel: attendedBy?.label,
      attendedByValue: attendedBy?.value,
      channelLabel: orderChannelLabel(o.channel),
      channelIcon: orderChannelIcon(o.channel),
      // spec 078 (US1, FR-001/FR-002; research.md D1; A-71 punto 2): la tarjeta
      // muestra el total **real a cobrar** = subtotal de productos post-descuento
      // + valor del domicilio, el mismo importe que `GET /orders/{id}/checkout-preview`
      // (`max(0, subtotal − descuento + domicilio)`; estos pedidos no llevan
      // impuesto ni propina). `orderSubtotal(o)` ya es post-descuento
      // (`discounted_unit_price` congelado por línea al confirmar). `delivery_fee`
      // es `null` para mesa/`TAKEAWAY` → `+ 0`, sin cambio para esos tipos (FR-005);
      // un `delivery_fee` nulo por pedido histórico anterior a spec 056 → cero,
      // igual que el cobro. **Revierte** la fila `totalLabel` de
      // `specs/059-terminal-mesas-carga-y-pedidos/data-model.md` (tarjeta = solo
      // productos), de forma trazable.
      // Bugfix: `delivery_fee` llega del backend como string (Decimal
      // serializado, igual que `unit_price`/`discounted_line_total`) pese al
      // tipo `number | null` de `DiningOrder` -- sin `Number()`, el `+` de
      // abajo concatenaba en vez de sumar ("45000" + "5000.00" =
      // "450005000.00"), inflando la tarjeta a $450.005.000 en vez de los
      // $50.000 reales.
      totalLabel: this.fmt(this.orderSubtotal(o) + Number(o.delivery_fee ?? 0)),
    };
  }

  /**
   * Líneas de los ítems ya persistidos de **un** pedido (sin el draft nuevo,
   * que solo tiene sentido para el pedido seleccionado) — extraído de
   * `cartView()` (spec 049, D4) para poder construir tanto el carrito del
   * pedido seleccionado como una tarjeta por cada pedido de la mesa
   * (`ordersView`), reutilizando la misma lógica de combos/descuento por
   * promoción en vez de duplicarla.
   *
   * Cada opción guardada resuelve su nombre con el menú vigente y, si ya no
   * está (producto retirado/desactivado), con el `name`/`group_name` que trae
   * el backend (spec 087, FR-015/D12): un adicional guardado nunca se pinta
   * como `" x1"` ni se descarta por no estar en el menú actual.
   */
  private persistedItemsView(order: DiningOrder | null) {
    const lk = this.lookup();
    const items = (order?.items ?? []).filter((i) => i.estado_cocina !== 'cancelado');

    // spec 118 (research.md D4, FR-005): varias filas de la misma
    // presentación+opciones+notas, agregadas en momentos distintos, se
    // presentan como una sola card -- igual que ya hace `groupByCombo()`
    // para combos, pero sin fusionar ningún `OrderItem` real (FR-008): cada
    // `id` original sigue vivo en `itemIds`.
    const plainItems = items.filter((i) => !i.combo_id);
    const plainGroups = this.groupPlainItems(plainItems);
    const persistedPlain = [...plainGroups.entries()].map(([key, rows]) => {
      const first = rows[0];
      return {
        kind: 'persisted' as const,
        // `order.id` entra en la clave porque `tableItemsView()` aplana las
        // líneas de TODOS los pedidos de la mesa (spec 049, D6): sin el id
        // del pedido, dos pedidos distintos con la misma presentación suelta
        // (p. ej. ambos con 1x "Fresa boom" sin opciones) producirían la
        // misma clave sintética y `avanzarItem`/`voidPersistedCombo`
        // ubicarían la línea del pedido equivocado.
        key: `plain:${order?.id}:${key}`,
        comboId: undefined as string | undefined,
        itemIds: rows.map((r) => r.id),
        // spec 123: para abrir el selector de "Agregar adición" con las
        // opciones de la variante correcta.
        variantId: first.product_variant_id,
        // spec 123/129: `true` si alguna fila de la línea tiene una adición
        // (opción o topping) agregada después de facturar -- pinta el badge
        // "Modificada".
        modificada: rows.some(
          (r) =>
            (r.options ?? []).some((o) => o.added_after_sale) ||
            (r.toppings ?? []).some((t) => t.added_after_sale),
        ),
        qty: rows.reduce((s, r) => s + r.quantity, 0),
        name: lk.variantLabel(first.product_variant_id),
        options: [
          ...(first.options ?? [])
            .map((o) => ({ o, name: lk.optionLabel(o.option_id) || o.name || '' }))
            .filter(({ name }) => !!name)
            .map(({ o, name }): CartOptionLine => ({
              groupLabel: lk.optionGroupLabel(o.option_id) ?? o.group_name ?? null,
              text: formatQuantifiedLabel(name, o.quantity ?? 1),
            })),
          // spec 129: adiciones-producto (toppings) de la línea -- traen su
          // propio `name` del backend, no se resuelven contra el menú.
          ...(first.toppings ?? [])
            .filter((t) => !!(t.name ?? '').trim())
            .map((t): CartOptionLine => ({
              groupLabel: 'Toppings',
              text: formatQuantifiedLabel(t.name!, t.quantity),
            })),
        ],
        notes: first.notes || null,
        unitPrice: this.itemUnitPrice(first),
        addonsTotal: rows.reduce((s, r) => s + Number(r.addons_total ?? 0), 0),
        subtotal: rows.reduce((s, r) => s + this.itemLineTotal(r), 0),
        ready: rows.every((r) => r.estado_cocina !== 'pendiente'),
        kitchenStatus: leastAdvanced(rows),
        pendingItemIds: rows.filter((r) => r.estado_cocina === 'pendiente').map((r) => r.id),
        promo: this.persistedLinePromo(rows, lk.variantPromotion(first.product_variant_id)),
      };
    });

    // Un combo son N order_items reales (uno por componente) que comparten
    // combo_id: se agrupan en una sola línea de carrito, como lo ve el cajero.
    const comboGroups = this.groupByCombo(items);
    const persistedCombos = [...comboGroups.entries()].map(([comboId, its]) => {
      const promo = this.combos().find((p) => p.id === comboId);
      const units = this.comboUnitsPresent(comboId, its);
      const subtotal = this.comboDisplaySubtotal(promo, its, units);
      return {
        kind: 'persisted' as const,
        key: 'combo:' + comboId,
        comboId,
        itemIds: its.map((it) => it.id),
        variantId: undefined as string | undefined,
        modificada: false,
        qty: units > 0 ? units : 1,
        name: `🎁 ${promo?.name ?? 'Combo'}`,
        // Los componentes de un combo no pertenecen a un grupo de opciones
        // -- son productos completos, no selecciones dentro de un grupo.
        options: its.map((it): CartOptionLine => ({
          groupLabel: null,
          text: `${it.quantity}x ${lk.variantLabel(it.product_variant_id)}`,
        })),
        notes: null as string | null,
        unitPrice: units > 0 ? subtotal / units : subtotal,
        addonsTotal: 0,
        subtotal,
        ready: its.every((it) => it.estado_cocina !== 'pendiente'),
        kitchenStatus: leastAdvanced(its),
        pendingItemIds: its.filter((it) => it.estado_cocina === 'pendiente').map((it) => it.id),
        promo: null as CartLinePromo | null,
      };
    });

    return [...persistedPlain, ...persistedCombos];
  }

  /**
   * Líneas del carrito: ítems persistidos de la orden + draft nuevo.
   *
   * A pedido del usuario: un pago QR seleccionado por su pestaña "Pedido N"
   * (`selectedOrderPending()`) marca sus ítems `kind: 'pending-review'` en
   * vez de `'persisted'` -- mismo criterio que antes solo aplicaba
   * `pendingOrderCartView()` (retirado) para el caso especial de "nada
   * seleccionado, cae al primer pago pendiente". Ahora es el mismo
   * `cartView()` de siempre el que lo resuelve, porque un pago pendiente ya
   * es una selección real (`selectedOrderId` apunta a él). `app-pos-order-
   * panel` usa ese `kind` para no ofrecer "Marcar listo"/"Anular" -- el
   * pedido todavía no se envió a cocina, eso pasa recién al confirmar el
   * pago.
   */
  readonly cartView = computed(() => {
    const lk = this.lookup();
    const persistedRaw = this.persistedItemsView(this.selectedOrder());
    const persisted = this.selectedOrderPending()
      ? persistedRaw.map((it) => ({ ...it, kind: 'pending-review' as const }))
      : persistedRaw;

    // Spec 148 (US2, T047): índice vivo + conflictos de cantidad, resueltos UNA
    // vez por línea aquí -- nunca contra las copias que `DraftLine` guarda.
    const availIndex = this.availabilityIndex();
    const qtyConflicts = this.quantityConflicts();

    const draft = this.draftLines().map((l) => {
      if (l.kind === 'combo') {
        return {
          kind: 'draft' as const,
          key: l.key,
          comboId: l.comboId,
          qty: l.quantity,
          name: `🎁 ${l.comboName}`,
          options: this.comboBullets(l.comboId).map((text): CartOptionLine => ({
            groupLabel: null,
            text,
          })),
          notes: null as string | null,
          unitPrice: l.unitPrice,
          addonsTotal: 0,
          subtotal: l.unitPrice * l.quantity,
          ready: true,
          kitchenStatus: null,
          pendingItemIds: [] as string[],
          promo: null as CartLinePromo | null,
          // Brecha conocida (tasks.md Notas #5): las líneas de combo no se
          // derivan contra el índice de disponibilidad.
          soldOut: null as string | null,
        };
      }
      // spec 063: los draft sin guardar todavía no tienen descuento del backend;
      // el efectivo aparece en el preview del cobro (FR-023) -- `unitPrice`/
      // `subtotal` de ESTA línea se quedan a precio completo a propósito.
      // `promo` de abajo es aparte: solo pinta la insignia/tachado/"Ahorras"
      // del rediseño, con el mismo guardia de `min_qty` que ya usa
      // `product-select.component.ts` -- si no califica, no se muestra nada.
      const unitPrice = l.unitPrice;
      const promo = this.cartLinePromo(l.variant, l.quantity, l.addonsTotal);
      return {
        kind: 'draft' as const,
        key: l.key,
        comboId: undefined as string | undefined,
        qty: l.quantity,
        // Mismo formato y mismo umbral que `menu-lookup.ts::indexVariants()`
        // ("Producto · Variante" solo si el producto tiene más de una
        // presentación), pero resuelto desde el propio draft en vez de `lk`:
        // `lk` depende de que `menuService.categories()` ya tenga este
        // producto indexado, y un borrador recién agregado no debe mostrar el
        // fallback genérico `'Producto'` de `variantLabel()` si ese índice
        // aún no está listo -- el draft ya trae `product`/`variant` completos.
        name:
          (l.product.variants?.length ?? 0) > 1
            ? `${l.product.name} · ${l.variant.name}`
            : l.product.name,
        options: [
          ...l.options.map((c): CartOptionLine => ({
            groupLabel: c.groupName,
            text: formatQuantifiedLabel(c.option.name, c.quantity),
          })),
          // spec 129: adiciones-producto elegidas para esta línea -- mismo
          // `groupLabel: 'Toppings'` que `persistedItemsView()` usa para una
          // línea ya guardada, para que el draft sin guardar también las
          // muestre (y no solo el "+ $X adicionales" del total).
          ...(l.toppings ?? []).map((t): CartOptionLine => ({
            groupLabel: 'Toppings',
            text: formatQuantifiedLabel(t.topping.name, t.quantity),
          })),
        ],
        notes: l.notes || null,
        unitPrice,
        // spec 117 (A-126): los extras de un grupo "cantidad" ya se separaron en
        // `l.addonsTotal` (addDraftFromSelection) -- se cobran una vez por línea, no por
        // unidad de producto, igual que en el backend.
        addonsTotal: l.addonsTotal,
        subtotal: unitPrice * l.quantity + l.addonsTotal,
        ready: true,
        kitchenStatus: null,
        pendingItemIds: [] as string[],
        promo,
        soldOut: affectedElement(
          {
            variantId: l.variant.id,
            optionIds: l.options.map((c) => c.option.id),
            toppingIds: (l.toppings ?? []).map((c) => c.topping.id),
          },
          availIndex,
          qtyConflicts.has(l.key),
        ),
      };
    });
    return [...persisted, ...draft];
  });

  /**
   * Suma de las líneas de combo (guardadas + borrador), a su precio de combo.
   * Los combos no pasan por `draft-preview` (D13), así que la pantalla de
   * pedido manual los suma al `total` del desglose sin descuento promocional
   * adicional — igual que el cobro (spec 087, FR-016).
   */
  readonly combosSubtotal = computed(() =>
    this.cartView()
      .filter((r) => !!r.comboId)
      .reduce((s, r) => s + r.subtotal, 0),
  );

  /**
   * spec 129: suma del precio de catálogo de las adiciones-producto (guardadas +
   * borrador), a sumar aparte sobre `draftPreview()` -- mismo motivo que
   * `combosSubtotal` (D13): `OrderItemIn`/`DraftPreviewIn` no aceptan `toppings`
   * (son líneas ya persistidas, vía `POST /orders/items/{id}/toppings`, no el
   * payload del borrador), así que el backend las omite al recalcular el
   * subtotal/total del borrador. Sin esto, "Subtotal"/"TOTAL ORDEN" no
   * coinciden con el "Costo" por línea que sí las incluye (`cartView().subtotal`).
   */
  readonly toppingsSubtotal = computed(() => {
    const guardadas = (this.selectedOrder()?.items ?? [])
      .filter((i) => i.estado_cocina !== 'cancelado' && !i.combo_id)
      .reduce(
        (s, i) =>
          s + (i.toppings ?? []).reduce((ss, t) => ss + Number(t.unit_price) * t.quantity, 0),
        0,
      );
    const borrador = this.draftLines()
      .filter((l): l is ProductDraftLine => l.kind === 'product')
      .reduce(
        (s, l) =>
          s + (l.toppings ?? []).reduce((ss, t) => ss + t.topping.unit_price * t.quantity, 0),
        0,
      );
    return guardadas + borrador;
  });

  readonly cartEmpty = computed(() => this.cartView().length === 0);
  readonly hasDraft = computed(() => this.draftLines().length > 0);

  readonly subtotal = computed(() => this.cartView().reduce((s, i) => s + i.subtotal, 0));

  /**
   * Total LOCAL, **sin descuento por promoción** (`discount` siempre 0).
   *
   * spec 073: el panel de cobro (US1) y el resumen del borrador (US5) ya NO lo
   * consumen — leen `checkoutPreview()`/`draftPreview()` del backend. Se
   * conserva porque `manual-order-page.component.ts` lo usa como **respaldo de
   * FR-015**: si el `draft-preview` no se puede consultar (sin conexión), la
   * pantalla muestra este subtotal sin descuento + el aviso "el descuento se
   * confirma al cobrar", sin bloquear la creación del pedido.
   */
  readonly totals = computed(() => {
    const subtotal = this.subtotal();
    // Spec 029, Historia 2: sin descuento manual. spec 073: el descuento por
    // promoción lo calcula el backend (checkoutPreview/draftPreview), no este
    // total local — que es solo el respaldo de FR-015.
    const discount = 0;
    const tax = 0; // Impuestos deprecado: se guarda/calcula siempre en 0.
    // Spec 056, FR-009/FR-012: el valor del domicilio se suma al total en
    // pantalla solo con "Domicilio" seleccionado — 0 para cualquier otro
    // tipo de orden, sin afectar su total.
    const deliveryFee = this.orderTypeTab() === 'domicilios' ? (this.deliveryFee() ?? 0) : 0;
    const total = Math.max(0, Math.round(subtotal - discount + tax + deliveryFee));
    return { subtotal, discount, tax, deliveryFee, total };
  });

  /** ¿Todos los ítems persistidos están listos para cobrar? */
  readonly kitchenReady = computed(() => {
    const order = this.selectedOrder();
    const items = (order?.items ?? []).filter((i) => i.estado_cocina !== 'cancelado');
    return items.length > 0 && items.every((i) => i.estado_cocina !== 'pendiente');
  });

  readonly catalogProducts = computed<MenuProduct[]>(() => {
    const cat = this.menuService.categories().find((c) => c.id === this.catalogCategoryId());
    return cat?.products ?? [];
  });

  /** Intersección categoría + nombre (spec 036, FR-007): extiende
   *  `catalogProducts` con el buscador por nombre, insensible a mayúsculas y
   *  acentos. Lista vacía cuando no hay coincidencias — el componente
   *  renderiza el estado vacío, este computed no decide qué mostrar. */
  readonly catalogProductsFiltered = computed<MenuProduct[]>(() => {
    const term = normalizeSearchTerm(this.catalogSearchText());
    const products = this.catalogProducts();
    if (!term) return products;
    return products.filter((p) => normalizeSearchTerm(p.name).includes(term));
  });

  /**
   * Pestaña "Todos" del rediseño (`create-order/code.html`): junta los
   * productos de TODAS las categorías en una sola grilla, con el mismo
   * buscador por nombre que `catalogProductsFiltered`. Es un computed
   * separado -- no cambia el significado de `catalogCategoryId`/
   * `catalogProducts`/`catalogProductsFiltered` (`pos-catalog-drawer.component.ts`
   * también los usa y no tiene pestaña "Todos"), así que esta pantalla decide
   * por su cuenta cuándo mostrar esta lista en vez de la filtrada por
   * categoría (ver `ManualOrderPageComponent.showingAllCategories`).
   */
  readonly catalogProductsAllFiltered = computed<MenuProduct[]>(() => {
    const term = normalizeSearchTerm(this.catalogSearchText());
    const products = this.categories().flatMap((c) => c.products);
    if (!term) return products;
    return products.filter((p) => normalizeSearchTerm(p.name).includes(term));
  });

  /**
   * spec 115 (FR-002): pestaña "Promociones" del catálogo de la orden manual —
   * misma forma que `catalogProductsAllFiltered` (vista agregada de todas las
   * categorías + buscador), pero filtrando por `hasPromotion(p)` en vez de
   * mostrar el catálogo completo. Usado tanto por `manual-order-page.component.ts`
   * (crear pedido nuevo) como por `pos-catalog-drawer.component.ts` (agregar
   * productos a un pedido ya existente, FR-014) — ambos consumen este mismo
   * computed, así que el criterio nunca puede divergir entre esas dos pantallas.
   */
  readonly catalogProductsPromotionsFiltered = computed<MenuProduct[]>(() => {
    const term = normalizeSearchTerm(this.catalogSearchText());
    const products = this.categories()
      .flatMap((c) => c.products)
      .filter((p) => hasPromotion(p));
    if (!term) return products;
    return products.filter((p) => normalizeSearchTerm(p.name).includes(term));
  });

  // ─── Ciclo de vida ───────────────────────────────────────────────────────────
  /**
   * Spec 059, Historia 1: métodos de pago y turno de caja ya NO se cargan
   * aquí — solo se necesitan dentro del panel de cobro, una vez que hay un
   * pedido real seleccionado (`ensureCheckoutDataLoaded()`, invocado desde
   * `selectTable()`/`selectStandaloneOrder()`). Diferirlos evita una
   * petición HTTP que, en este punto, el cajero todavía no va a usar.
   *
   * `live` (default `true`): arranca el sondeo y la suscripción en tiempo
   * real tras la carga inicial. `ManualOrderPageComponent` pasa `false` --
   * esa pantalla siempre arma un pedido NUEVO desde cero, nunca sigue uno ya
   * creado, así que no hay nada vivo que sincronizar; mantener el sondeo ahí
   * solo gastaba red y, peor, podía deshabilitarle al cajero a mitad de
   * llenado los campos de mesa/tipo de orden si otra mesa cambiaba de estado
   * (`mesaConPedidoExistente()`, ver manual-order-page.component.ts).
   *
   * `skipOrders` (default `false`): no pide `reloadOrders()` -- `orders()`
   * queda tal cual estaba (vacío, normalmente). `ManualOrderPageComponent`
   * también pasa `true`: esta pantalla arma siempre un pedido nuevo, nunca
   * lee el negocio de pedidos para nada propio -- lo único que lo
   * necesitaba (si la mesa de la URL ya tenía otro pedido) ya se lo dice
   * quien navegó aquí por `?existente=1` (ver doc de
   * `mesaConPedidoExistente` en ese componente), así que pedirlo de nuevo acá
   * sería puro sobre-fetch.
   */
  async init(opts?: {
    tableId?: string;
    orderId?: string;
    live?: boolean;
    skipOrders?: boolean;
  }): Promise<void> {
    const live = opts?.live ?? true;
    this.timer ??= startVisibleInterval(() => this.nowTick.set(Date.now()), 30000);
    this.loading.set(true);
    this.error.set(null);
    const scope: { tableId: string } | { orderId: string } | null = opts?.tableId
      ? { tableId: opts.tableId }
      : opts?.orderId
        ? { orderId: opts.orderId }
        : null;
    this.scope.set(scope);
    // Con `tableId`, la mesa llega junto con los pedidos y la sesión en la
    // misma respuesta agregada -- ver `reloadOrders()`. Sin eso no hace falta
    // ningún fetch aparte de `tableService` acá.
    const loadTables = scope === null ? this.tableService.loadTables() : Promise.resolve();
    try {
      await Promise.all([
        loadTables,
        opts?.skipOrders ? Promise.resolve() : this.reloadOrders(),
        this.menuService.categories().length === 0 ? this.menuService.loadMenu() : null,
      ]);
      const cats = this.menuService.categories();
      if (cats.length && !this.catalogCategoryId()) this.catalogCategoryId.set(cats[0].id);
    } catch (err) {
      this.error.set(this.api.extractError(err, 'No se pudo cargar la terminal.'));
    } finally {
      this.loading.set(false);
    }
    if (live) {
      // El `effect` del constructor decide si hace falta arrancar el sondeo
      // según el estado actual del stream de tiempo real.
      this.sessionLive.set(true);
      this.connectRealtime();
    }
  }

  /**
   * Spec 059, Historia 1: agrupa las tres peticiones de datos de cobro que
   * antes vivían en `init()` — se invoca en cambio la primera vez que el
   * cajero selecciona un pedido real (mesa con pedido, o pedido de
   * Domicilio/Para llevar sin mesa), nunca por seleccionar una mesa libre.
   * Mismo criterio de caché que ya usaba `init()`
   * (`methods().length === 0 ? load() : null`): estos tres servicios son
   * `providedIn: 'root'`, así que una vez cargados en la sesión de la app no
   * se vuelven a pedir sin importar cuántas veces cambie la selección.
   */
  private async ensureCheckoutDataLoaded(): Promise<void> {
    await Promise.all([
      this.paymentMethodService.checkoutOptions().length === 0
        ? this.paymentMethodService.loadAvailableForCheckout()
        : null,
      this.cash.shift() ? null : this.cash.discoverOpenShift(),
    ]);
  }

  stop(): void {
    this.timer?.stop();
    this.timer = undefined;
    this.sessionLive.set(false);
    this.stopPolling();
    this.disconnectRealtime();
  }

  /**
   * Sondea los pedidos: sin esto la terminal no se entera de que un comensal
   * envió algo desde el QR hasta que el cajero toca cualquier otra cosa.
   * Solo corre con el stream de tiempo real caído (ver el `effect` del
   * constructor, que lo apaga del todo en cuanto `realtime.status()` vuelve
   * a `'open'`): con el stream sano, los eventos ya hacen ese trabajo.
   *
   * Recarga **solo los pedidos**, no la cuenta: `SessionBillPanelComponent`
   * resetea el método de pago y el efectivo recibido cada vez que cambia el
   * objeto `bill`, así que refrescarla cada 10 s le borraría al cajero lo que
   * está tecleando. El tablero de mesas se actualiza igual porque su estado se
   * deriva de los pedidos.
   *
   * El intervalo se pausa con la pestaña oculta: un cajero que cambia de
   * ventana no tiene por qué seguir trayéndose todos los pedidos del local.
   */
  private startPolling(): void {
    this.stopPolling();
    this.pollHandle = startVisibleInterval(() => {
      // Un fallo de red pasajero no debe pintar un error sobre la terminal.
      void this.reloadOrders().catch(() => undefined);
      // También las mesas: su `status` es lo que delata a un comensal que
      // escaneó el QR y todavía no ha pedido nada.
      void this.reloadTables().catch(() => undefined);
    }, ORDERS_POLL_MS);
  }

  /** Recarga `tables()` completa cuando `scope()` es `null` (grilla). Con
   *  `tableId` no hace nada a propósito: `reloadOrders()` ya trae la mesa (y
   *  la sesión) en la misma respuesta agregada -- ver su doc. Con `orderId`
   *  (pedido sin mesa) tampoco hay nada que traer de `tableService`. */
  private async reloadTables(): Promise<void> {
    if (this.scope() === null) {
      await this.tableService.loadTables();
    }
  }

  private stopPolling(): void {
    this.pollHandle?.stop();
    this.pollHandle = null;
  }

  // ── Tiempo real ───────────────────────────────────────────────────────────

  /**
   * Se suscribe a los eventos del stream del staff.
   *
   * Spec 077: la conexión SSE en sí (`connectStaff()`/`disconnect()`) ya no la
   * abre ni la cierra este store — vive en `DashboardLayoutComponent` (el
   * shell), para que sobreviva a la navegación entre secciones del POS. Este
   * store solo se suscribe/desuscribe a los tipos de evento que le importan,
   * usando la conexión que el shell ya mantiene abierta.
   *
   * La campanita de "pedido nuevo" ya NO vive acá -- también se movió al
   * shell (reacciona directo a `order.created`, sin REST de por medio). Este
   * store solo usa los eventos para decidir cuándo recargar sus propios
   * datos (`scheduleReload()`).
   */
  private connectRealtime(): void {
    const recargar = () => this.scheduleReload();
    this.rtOff.push(
      this.realtime.on('order.created', recargar),
      this.realtime.on('order.confirmed', recargar),
      // Spec 147 (FR-020, R8): la acción única "Entregar" emite este evento.
      this.realtime.on('order.delivered', recargar),
      this.realtime.on('order.cancelled', recargar),
      // Spec 150/151 (ajuste post-implementación): sin esto, el badge
      // "Cocina" de tablesView() (derivado de kitchen_status) solo se
      // actualiza si otro evento ya suscrito dispara una recarga -- el
      // cajero/admin tenía que refrescar la página a mano para ver un
      // movimiento hecho desde el tablero de cocina.
      this.realtime.on('order.sent_to_kitchen', recargar),
      this.realtime.on('order.kitchen_status_changed', recargar),
      this.realtime.on('order.item_kitchen_changed', recargar),
      this.realtime.on('order.item_voided', recargar),
      // spec 123: una adición se agregó a una línea -- recarga para traer el
      // badge "Modificada" (pintado por `pos-order-panel.component.ts` desde
      // `added_after_sale`, ya incluido en la respuesta de los pedidos).
      this.realtime.on('order.item_addon_added', recargar),
      this.realtime.on('table.status_changed', recargar),
      this.realtime.on('session.closed', recargar),
      this.realtime.on('payment.completed', recargar),
      this.realtime.on('resync', recargar),
      this.realtime.on('reconnected', recargar),
      // La cuenta se marca obsoleta, JAMÁS se recarga sola (ver `billStale`).
      this.realtime.on('session.bill_changed', (ev) => {
        if (ev.table_session_id === this.sessionBill()?.table_session_id) {
          this.billStale.set(true);
        }
        // spec 073, FR-007a: el preview del cobro de mostrador se marca
        // obsoleto igual que la cuenta de sesión — misma regla (se marca, no
        // se recarga sola). El pedido de mostrador puede no tener
        // `table_session_id`, así que si hay un preview cargado y un pedido
        // seleccionado, se marca sin más.
        //
        // spec 123 (hotfix): salvo mientras `checkoutPreviewEstimate()` ya
        // está publicado -- ahí el propio cajero disparó el cambio (agregar
        // producto, agregar/editar/quitar una adición) y ya hay un
        // `settleEstimate()` en vuelo que va a traer el total real en
        // cuanto termine. Sin este guardia, el eco por tiempo real del
        // mismo cambio llega a mitad de esa espera y prende el banner "El
        // total cambió" un instante, justo antes de que `settleEstimate` lo
        // vuelva a apagar -- un parpadeo falso de algo que el cajero mismo
        // acaba de hacer, no un cambio externo que de verdad haya que avisar.
        if (
          this.checkoutPreview() &&
          this.selectedOrderId() &&
          this.checkoutPreviewEstimate() === null
        ) {
          this.checkoutPreviewStale.set(true);
        }
      }),
    );
  }

  private disconnectRealtime(): void {
    for (const off of this.rtOff) off();
    this.rtOff = [];
    if (this.reloadHandle !== null) {
      clearTimeout(this.reloadHandle);
      this.reloadHandle = null;
    }
  }

  /** Agrupa la ráfaga de una misma acción (y el replay al reconectar). */
  private scheduleReload(): void {
    if (this.reloadHandle !== null) return;
    this.reloadHandle = setTimeout(() => {
      this.reloadHandle = null;
      void this.reloadOrders().catch(() => undefined);
      void this.reloadTables().catch(() => undefined);
    }, RELOAD_DEBOUNCE_MS);
  }

  /** Recarga la cuenta a petición del cajero, tras un `session.bill_changed`. */
  async refreshBill(): Promise<void> {
    await this.loadSessionBill(this.selectedTableId());
  }

  /**
   * Acota por `scope()`: la instancia de la grilla (`scope() === null`) trae
   * todos los pedidos activos del negocio, igual que siempre. La del detalle
   * de una mesa trae mesa + sesión activa + pedidos en una sola petición
   * agregada (`TableService.getTableDetail`, reemplaza 3 peticiones sueltas
   * que siempre se pedían juntas) -- de ahí sale también `activeSessionId`,
   * que `loadSessionBill()` usa en vez de pedir `/table-sessions` sin filtro
   * para buscarla. Para un pedido sin mesa, solo ese pedido
   * (`DiningSessionService.getOrder`, ya existe para la reimpresión/detalle
   * puntual).
   */
  private async reloadOrders(): Promise<void> {
    const scope = this.scope();
    if (scope === null) {
      // Spec 029, hotfix: `activeSessionsOnly` evita que un pedido ya cobrado
      // de una visita anterior (mesa ya liberada y reabierta por QR) vuelva
      // a mezclarse con la sesión activa de la misma mesa física.
      this.orders.set(await this.api.listOrders(undefined, true));
    } else if ('tableId' in scope) {
      const detail = await this.tableService.getTableDetail(scope.tableId);
      this.tableService.upsertTable(detail.table);
      this.activeSessionId.set(detail.session?.id ?? null);
      this.orders.set(detail.orders);
    } else {
      this.orders.set([await this.api.getOrder(scope.orderId)]);
    }
    // spec 072 (FR-005 a FR-007): el pedido puede llegar por esta misma
    // recarga (sondeo o tiempo real) a una mesa que el cajero ya tenía
    // seleccionada vacía — sin esto, el chequeo de turno de caja solo se
    // disparaba al volver a seleccionar activamente la mesa.
    if (this.hasChargeableOrderNow()) {
      void this.ensureCheckoutDataLoaded();
    }
  }

  /**
   * Refresca mesas, pedidos **y la cuenta de la mesa seleccionada**.
   *
   * La cuenta tiene que ir aquí: es el embudo por el que pasan guardar el pedido,
   * anular ítems, marcarlo listo y confirmar/rechazar desde el panel de pendientes.
   * Si no, se cobraría con un total viejo y el backend responde
   * "El pago no cubre el total".
   */
  async reload(): Promise<void> {
    await Promise.all([this.reloadTables(), this.reloadOrders()]);
    this.resyncSelectedOrder();
    await this.loadSessionBill(this.selectedTableId());
  }

  /**
   * Spec 044: tras un `reload()`, si la mesa seleccionada sigue teniendo
   * pedidos vivos pero el pedido seleccionado ya no es válido, vuelve a
   * elegir uno (mismo criterio que `selectTable()`). Cubre el caso de que un
   * pedido se cancele/rechace mientras el cajero lo tenía seleccionado. Si la
   * selección actual sigue vigente (p. ej. el cajero ya eligió una pestaña
   * concreta entre varios pedidos, incluido un pago QR pendiente), no se
   * toca — así aprobar/rechazar un pago sin cambiar de pestaña no lo saca de
   * donde estaba mirando.
   *
   * Fuente `tableOrders()` (incluye los pagos QR por confirmar), igual que
   * `orderTabs()` y `selectTable()` — a pedido del usuario, un pago pendiente
   * ya es una pestaña "Pedido N" más, seleccionable como cualquier otra.
   */
  private resyncSelectedOrder(): void {
    const tableId = this.selectedTableId();
    if (!tableId) return;
    const list = this.tableOrders(tableId);
    const current = this.selectedOrderId();
    if (current !== null && list.some((o) => o.id === current)) return;
    const next = list[0] ?? null;
    this.selectedOrderId.set(next?.id ?? null);
    this.customerName.set(next?.customer_name || '');
  }

  /** Único punto de escritura de `orderTypeTab` (spec 036, FR-001/FR-003). */
  setOrderTypeTab(tab: OrderTypeTab): void {
    this.orderTypeTab.set(tab);
    this.applyCustomerNameDefaultForTab(tab);
  }

  /**
   * Regla de valor por defecto del campo "Cliente" al entrar/cambiar a una pestaña (spec 091,
   * A-99; research.md D2/D3). Público porque además de `setOrderTypeTab()` lo invoca
   * `ManualOrderPageComponent.ngOnInit()` directamente: la ruta de Mesa sin `?tipo=` nunca pasa
   * por `setOrderTypeTab()`, así que depender solo de ese método dejaría el campo vacío en vez de
   * "Consumidor final" para el camino más común.
   *
   * - `mesas`/`para-llevar` con el campo vacío (o solo espacios) ⇒ se precarga el valor por
   *   defecto (FR-001/FR-004/FR-010).
   * - `domicilios` con el campo en **exactamente** el valor por defecto (sin editar) ⇒ se vacía,
   *   para que nunca llegue "Consumidor final" como nombre real de una entrega (FR-008).
   * - Cualquier otro valor (un nombre propio, o ya vacío en Domicilio) se conserva tal cual
   *   (FR-009).
   */
  applyCustomerNameDefaultForTab(tab: OrderTypeTab): void {
    const value = this.customerName().trim();
    if (tab !== 'domicilios') {
      if (!value) this.customerName.set(DEFAULT_CUSTOMER_NAME);
    } else if (value === DEFAULT_CUSTOMER_NAME) {
      this.customerName.set('');
    }
  }

  /**
   * spec 072 (contracts/disparador-reactivo-cobro.md §1): mismo umbral que ya
   * usaba `selectTable()` (spec 059, Historia 1) para decidir si hay algo
   * real que cobrar — extraído para reutilizarlo también desde
   * `reloadOrders()`, cuando el pedido llega de forma reactiva (sondeo o
   * tiempo real) a una mesa que el cajero ya tenía seleccionada, en vez de
   * por una nueva selección activa.
   */
  private hasChargeableOrderNow(): boolean {
    if (this.pendingOrders().length > 0) return true;
    const tableId = this.selectedTableId();
    if (tableId && this.ordersOfTable(tableId).length > 0) return true;
    return !!this.selectedOrderId();
  }

  // ─── Selección de mesa / pedido ───────────────────────────────────────────────
  /**
   * `preserveDraft` es solo para `ManualOrderPageComponent`: esa pantalla
   * arma siempre un pedido nuevo y reutiliza `selectTable()` únicamente para
   * reasignar a qué mesa se atará ese pedido, sin que eso deba vaciar el
   * carrito en curso. `pos-tables-panel`/`table-sessions` (Terminal de
   * Mesas) NO deben pasarlo: ahí cambiar de mesa sí es cambiar de
   * sesión/pedido y el borrador debe limpiarse.
   */
  selectTable(tableId: string, options?: { preserveDraft?: boolean }): void {
    // Fuente `tableOrders()` (incluye los pagos QR por confirmar) -- a pedido
    // del usuario, una mesa con un único pago pendiente y nada más ya
    // arranca con ese pedido seleccionado (mismo pipeline de carrito que
    // cualquier otro, de sólo lectura vía `selectedOrderPending()`), en vez
    // de quedar sin selección hasta que el cajero tocara la tarjeta de nuevo.
    const list = this.tableOrders(tableId);
    this.selectedTableId.set(tableId);
    void this.loadSessionBill(tableId);
    this.prefetchPaidOrderSales(tableId);
    this.resetTransient(options);
    if (list.length > 0) {
      this.selectedOrderId.set(list[0].id);
      this.customerName.set(list[0].customer_name || '');
      this.syncBillingCustomerNameWithOrder(list[0].customer_name);
    } else {
      this.selectedOrderId.set(null);
      // Vacío a propósito: lo que haya aquí se graba como nombre en la factura,
      // así que un relleno tipo "Cliente Mesa 3" quedaría en el documento fiscal
      // en vez de los comensales reales. La pista va en el `placeholder`.
      this.customerName.set('');
    }
    // Spec 059, Historia 1: solo con algo real seleccionado — nunca por una
    // mesa libre sin pedido.
    if (this.hasChargeableOrderNow()) {
      void this.ensureCheckoutDataLoaded();
    }
  }

  selectOrder(orderId: string): void {
    this.selectedOrderId.set(orderId);
    this.customerName.set(this.selectedOrder()?.customer_name || '');
    this.syncBillingCustomerNameWithOrder(this.selectedOrder()?.customer_name);
    this.draftLines.set([]);
  }

  /**
   * Spec 059, Historia 3: selecciona un pedido de Domicilio/Para llevar (sin
   * mesa) desde su tarjeta — mismo patrón que `selectTable()` pero sin
   * `loadSessionBill`/`prefetchPaidOrderSales` (conceptos de sesión de
   * mesa, no aplican aquí) y disparando la misma carga diferida de datos de
   * cobro (Historia 1) que hoy solo vivía en `selectTable()`.
   */
  selectStandaloneOrder(orderId: string): void {
    this.selectedTableId.set(null);
    this.selectedOrderId.set(orderId);
    this.resetTransient();
    this.showAllOrders.set(false);
    this.customerName.set(this.selectedOrder()?.customer_name || '');
    this.syncBillingCustomerNameWithOrder(this.selectedOrder()?.customer_name);
    void this.ensureCheckoutDataLoaded();
  }

  /**
   * Crea el pedido de mostrador armado en `draftLines`, en una sola llamada
   * (feature 028, T023) — a diferencia de `saveOrder()` (que usa
   * `addOrderItems`, un POST por línea, y descuenta inventario al toque), este
   * pedido se manda con `hold_for_payment: true`: no llega a cocina ni toca
   * inventario hasta que se cobre con `checkoutAndSend()`.
   */
  /**
   * spec 111 (FR-011, RN4): un solo id por intento de "Crear pedido" — se genera la primera
   * vez y se reenvía sin cambios si ese mismo intento se reintenta (p. ej. tras un error de
   * red), para que el backend pueda deduplicar. Se limpia al crear con éxito: el siguiente
   * intento es, por definición, un pedido distinto.
   */
  private pendingCreateRequestId: string | null = null;

  async createManualOrderFromDraft(): Promise<boolean> {
    // spec 055: "Para Llevar" no exige mesa (FR-009) — solo "En Mesa" (tab
    // 'mesas') sigue exigiéndola. spec 056: "Domicilio" tampoco exige mesa,
    // pero sí exige cliente/dirección/valor del domicilio (FR-007) — segunda
    // capa de protección, además del botón deshabilitado del componente.
    // spec 111 (FR-006): guarda defensiva contra una segunda invocación mientras la primera
    // está en curso — antes solo dependía de que el botón quedara deshabilitado en la interfaz.
    if (this.submitting()) return false;
    const esParaLlevar = this.orderTypeTab() === 'para-llevar';
    const esDomicilio = this.orderTypeTab() === 'domicilios';
    const tableId = this.selectedTableId();
    if ((!esParaLlevar && !esDomicilio && !tableId) || this.draftLines().length === 0) return false;
    if (
      esDomicilio &&
      (!this.customerName().trim() || !this.deliveryAddress().trim() || this.deliveryFee() == null)
    )
      return false;
    // Spec 148 (US2, T047): defensa en profundidad -- la interfaz ya deshabilita
    // "Crear pedido" mientras haya líneas agotadas, pero nunca se llama al
    // servidor con el carrito en ese estado aunque algo más lo dispare.
    if (this.hasAffectedLines()) {
      this.error.set(this.affectedDraftMessage());
      this.toast.error(this.error()!);
      return false;
    }
    this.submitting.set(true);
    this.error.set(null);
    try {
      const items = this.draftLines().map((l) =>
        l.kind === 'combo'
          ? { combo_id: l.comboId, quantity: l.quantity, notes: l.notes }
          : {
              product_variant_id: l.variant.id,
              quantity: l.quantity,
              options: l.options.map((c) => ({ option_id: c.option.id, quantity: c.quantity })),
              // spec 129: `OrderItemIn` acepta `toppings` -- se resuelven en la MISMA
              // transacción que crea el pedido, sin una llamada aparte por adición
              // después de crearlo (evita el N+1 de escrituras).
              ...((l.toppings ?? []).length > 0
                ? {
                    toppings: (l.toppings ?? []).map((c) => ({
                      topping_product_id: c.topping.id,
                      quantity: c.quantity,
                    })),
                  }
                : {}),
              notes: l.notes,
            },
      );
      this.pendingCreateRequestId ??= crypto.randomUUID();
      const order = await this.api.createManualOrder({
        channel: 'POS',
        order_type: esDomicilio ? 'DELIVERY' : esParaLlevar ? 'TAKEAWAY' : 'DINE_IN',
        dining_table_id: esParaLlevar || esDomicilio ? null : tableId,
        customer_name: this.customerName().trim() || null,
        delivery_address: esDomicilio ? this.deliveryAddress().trim() : null,
        delivery_phone: esDomicilio ? this.deliveryPhone().trim() || null : null,
        delivery_fee: esDomicilio ? this.deliveryFee() : null,
        items,
        hold_for_payment: true,
        client_request_id: this.pendingCreateRequestId,
      });
      this.pendingCreateRequestId = null;
      this.draftLines.set([]);
      await this.reload();
      this.selectedOrderId.set(order.id);
      this.syncBillingCustomerNameWithOrder(this.customerName());
      this.toast.success('Pedido creado — cóbralo desde el panel de la derecha.');
      return true;
    } catch (err) {
      // Spec 148 (US3, T078): un 409 unificado por agotado se trata aparte --
      // nunca se vacía `draftLines`, solo se marca lo afectado y se reconcilia.
      const conflict = parseSoldOutConflict(err);
      if (conflict) {
        this.applySoldOutConflict(conflict);
        return false;
      }
      // spec 111 (FR-004): texto exacto exigido por la spec, no solo "No se pudo crear el pedido."
      this.error.set(this.api.extractError(err, 'No se pudo crear el pedido. Intenta de nuevo.'));
      this.toast.error(this.error()!);
      return false;
    } finally {
      this.submitting.set(false);
    }
  }

  cancelSelection(): void {
    this.selectedTableId.set(null);
    this.selectedOrderId.set(null);
    this.resetTransient();
  }

  private resetTransient(options?: { preserveDraft?: boolean }): void {
    if (!options?.preserveDraft) this.draftLines.set([]);
    this.catalogOpen.set(false);
    this.catalogSearchText.set('');
    this.configuringProduct.set(null);
    this.error.set(null);
    this.billingCustomerName.set('Consumidor Final');
    this.centralPanelTab.set('validar-pago');
    this.showAllOrders.set(false);
    // "Cobrar toda la mesa" es una elección explícita por-mesa -- no debe
    // sobrevivir a entrar a otra mesa/pedido.
    this.chargeAllExplicit.set(false);
    // HU-018: mismo criterio para una selección explícita de varias cuentas.
    this.chargeSelectionPinned.set(false);
  }

  /** El pedido seleccionado ya trae un cliente real (domicilio/para llevar,
   *  o mesa con nombre capturado por QR) — úsalo como nombre de factura por
   *  defecto en vez del "Consumidor Final" genérico de `resetTransient()`. */
  private syncBillingCustomerNameWithOrder(customerName: string | null | undefined): void {
    const name = (customerName || '').trim();
    if (name && name.toLowerCase() !== 'consumidor final') this.billingCustomerName.set(name);
  }

  // ─── Catálogo / draft ─────────────────────────────────────────────────────────
  openCatalog(): void {
    this.catalogOpen.set(true);
    this.configuringProduct.set(null);
    if (!this.catalogCategoryId() && this.categories().length) {
      this.catalogCategoryId.set(this.categories()[0].id);
    }
  }
  closeCatalog(): void {
    this.catalogOpen.set(false);
    this.catalogSearchText.set('');
    this.configuringProduct.set(null);
  }
  setCatalogCategory(id: string): void {
    this.catalogCategoryId.set(id);
  }
  setCatalogSearchText(text: string): void {
    this.catalogSearchText.set(text);
  }
  /**
   * spec 115 (FR-001/FR-004, Decisión 4): `fromPromotions` se congela al
   * momento de abrir, con el valor de la pestaña activa en ese instante — no
   * se deriva reactivamente, para no alterar la promoción que ya se está
   * configurando si el cajero cambia de pestaña con el modal abierto.
   */
  openConfig(product: MenuProduct, fromPromotions = false): void {
    // Spec 148 (T035): defensa para cualquier llamador -- la tarjeta ya
    // deshabilita el click, pero esto cubre otros caminos futuros.
    if (isProductSoldOut(product)) return;
    this.configuringProduct.set(product);
    this.configuringProductFromPromotions.set(fromPromotions);
    this.configuringToken.update((n) => n + 1);
  }
  closeConfig(): void {
    this.configuringProduct.set(null);
    this.editingDraftKey.set(null);
    this.configuringProductFromPromotions.set(false);
  }

  /** Reabre el modal de configuración para EDITAR una línea de `draftLines`
   *  ya agregada al carrito (rediseño de `create-order/code.html`) -- a
   *  diferencia de `openConfig`, que siempre agrega una línea nueva,
   *  `addDraftFromSelection` reemplaza esta línea al confirmar. Solo
   *  `kind: 'product'` es editable -- los combos son código muerto (ver
   *  `comboBullets` más abajo). */
  openConfigForEdit(key: string): void {
    const line = this.draftLines().find(
      (l): l is ProductDraftLine => l.kind === 'product' && l.key === key,
    );
    if (!line) return;
    this.configuringProduct.set(line.product);
    this.editingDraftKey.set(key);
    this.configuringToken.update((n) => n + 1);
  }

  /** Selección vigente en modo edición, en la forma que espera
   *  `[initialSelection]` de `<app-product-select>`; `null` fuera de modo
   *  edición (agregar un producto nuevo). */
  readonly editingSelection = computed<ProductSelection | null>(() => {
    const key = this.editingDraftKey();
    if (!key) return null;
    const line = this.draftLines().find(
      (l): l is ProductDraftLine => l.kind === 'product' && l.key === key,
    );
    if (!line) return null;
    return {
      product: line.product,
      variant: line.variant,
      options: line.options,
      toppings: line.toppings,
      quantity: line.quantity,
      notes: line.notes,
    };
  });

  /** Identidad de una línea de producto (variante+opciones+notas) -- la misma fórmula que
   *  construye `key`, extraída para poder usarla como predicado sobre los campos de cualquier
   *  línea (incluida una ya sufijada "#N" por `nextAvailableDraftKey`), no solo como
   *  comparación exacta de `key` (spec 115, A-134). */
  private productIdentityKey(
    variantId: string,
    options: ChosenMenuOption[],
    notes: string | null,
    toppings: ChosenMenuTopping[] = [],
  ): string {
    return (
      variantId +
      '|' +
      options
        .map((c) => `${c.option.id}:${c.quantity}`)
        .sort()
        .join(',') +
      '|' +
      (notes ?? '') +
      '|' +
      // spec 129: dos selecciones con las mismas opciones pero distintas adiciones
      // NO son la misma línea -- sin esto, fusionarlas (abajo) descartaría en
      // silencio los toppings de la selección nueva (solo se conservan los de
      // `existing`).
      toppings
        .map((t) => `${t.topping.id}:${t.quantity}`)
        .sort()
        .join(',')
    );
  }

  /** Primer `#N` libre para `baseKey` que no colisione con ningún `key` ya en uso en `lines` --
   *  la primera línea de una identidad conserva `baseKey` sin sufijo (compatibilidad); una línea
   *  hermana (misma identidad, no fusionable por no mezclar paquete con suelto, A-134) recibe el
   *  primer sufijo libre. */
  private nextAvailableDraftKey(baseKey: string, lines: DraftLine[]): string {
    const used = new Set(lines.map((l) => l.key));
    let n = 2;
    while (used.has(`${baseKey}#${n}`)) n++;
    return `${baseKey}#${n}`;
  }

  addDraftFromSelection(sel: ProductSelection): void {
    const toppings = sel.toppings ?? [];
    // spec 117 (A-126): una opción de un grupo "cantidad" se cobra por línea, no por
    // unidad de producto -- separada de `unitPrice` (presentación + opciones "conteo")
    // en su propio `addonsTotal`, igual que ya hace el backend (`compute_unit_price`/
    // `compute_addons_total`).
    const unitPrice =
      sel.variant.price +
      sel.options.reduce(
        (s, c) => s + (c.selectionMode === 'cantidad' ? 0 : c.option.extra_price * c.quantity),
        0,
      );
    // spec 129 (FR-007/FR-017): cada adición-producto se cobra una vez por línea, a
    // su precio de catálogo -- misma columna `addonsTotal` que ya usan las opciones
    // "cantidad", nunca multiplicada por `quantity`.
    const addonsTotal =
      sel.options.reduce(
        (s, c) => s + (c.selectionMode === 'cantidad' ? c.option.extra_price * c.quantity : 0),
        0,
      ) + toppings.reduce((s, c) => s + c.topping.unit_price * c.quantity, 0);
    const key = this.productIdentityKey(sel.variant.id, sel.options, sel.notes, toppings);
    const line: ProductDraftLine = {
      kind: 'product',
      key,
      product: sel.product,
      variant: sel.variant,
      options: sel.options,
      toppings,
      quantity: sel.quantity,
      notes: sel.notes,
      unitPrice,
      addonsTotal,
    };
    const editKey = this.editingDraftKey();
    if (editKey) {
      // Edición de una línea ya agregada: se reemplaza en su misma posición
      // por la versión actualizada -- no se suma a la cantidad anterior (a
      // diferencia del flujo de "agregar", aquí `sel.quantity` YA es la
      // cantidad final que el cajero dejó en el modal). Caso borde aceptado:
      // si la edición produce un `key` igual al de OTRA línea existente,
      // quedan dos líneas con el mismo `key` en vez de fusionarse -- no
      // bloquea, es un caso raro que no amerita lógica adicional ahora.
      this.draftLines.update((lines) => lines.map((l) => (l.key === editKey ? line : l)));
    } else {
      // FR-014 (spec 117, A-126): si la fusión combina la cantidad de producto de una
      // línea con al menos una adición "Por cantidad" ya elegida, no se aplica la suma
      // tácitamente -- se reabre el modal en modo edición para que el cajero confirme o
      // reingrese la cantidad de cada adición "cantidad" para la cantidad combinada.
      let reopenForQuantityConfirm: string | null = null;
      this.draftLines.update((lines) => {
        // spec 115 (A-134): no mezclar paquete con suelto en la misma línea -- se busca la
        // ÚLTIMA línea de la MISMA identidad (puede no ser la única si ya hay una hermana por
        // una promoción de paquete).
        let lastIdx = -1;
        for (let i = lines.length - 1; i >= 0; i--) {
          const l = lines[i];
          if (
            l.kind === 'product' &&
            this.productIdentityKey(l.variant.id, l.options, l.notes, l.toppings) === key
          ) {
            lastIdx = i;
            break;
          }
        }
        if (lastIdx === -1) return [...lines, line];

        const existing = lines[lastIdx] as ProductDraftLine;
        const minQty = sel.variant.promotion?.min_qty ?? 0;
        const existingIsCompletePackage = minQty > 1 && existing.quantity % minQty === 0;
        if (existingIsCompletePackage) {
          // La línea encontrada ya es un paquete completo: sumarle rompería el paquete -- la
          // cantidad nueva nace como línea hermana, junto a ella (no al final del carrito).
          const sibling: ProductDraftLine = {
            ...line,
            key: this.nextAvailableDraftKey(key, lines),
          };
          const next = [...lines];
          next.splice(lastIdx + 1, 0, sibling);
          return next;
        }
        // Sin promoción min_qty>1, o paquete incompleto: fusiona como siempre.
        const next = [...lines];
        next[lastIdx] = { ...existing, quantity: existing.quantity + sel.quantity };
        if (existing.options.some((o) => o.selectionMode === 'cantidad')) {
          reopenForQuantityConfirm = existing.key;
        }
        return next;
      });
      if (reopenForQuantityConfirm) {
        this.openConfigForEdit(reopenForQuantityConfirm);
        this.catalogOpen.set(false);
        this.catalogSearchText.set('');
        return;
      }
    }
    this.configuringProduct.set(null);
    this.editingDraftKey.set(null);
    this.configuringProductFromPromotions.set(false);
    this.catalogOpen.set(false);
    this.catalogSearchText.set('');
  }

  // spec 063 (FR-024, A-61): el mecanismo de combo se retira. `addComboDraft`
  // (paralelo a `addDraftFromSelection`) ya no tenía ningún caller —
  // `combos` es un stub vacío permanente desde A-61 — y referenciaba
  // `Promotion.value`, retirado por la partición Promoción/Regla (revisión
  // 2026-09-01): se borra en vez de parchear una referencia a un campo que
  // ya no representa nada (el valor ahora vive en cada `PromotionRule`, no
  // en la promoción). Los helpers de abajo se conservan como no-ops para las
  // columnas históricas (`combo_id`), que se pintan a su precio normal —
  // ninguna línea nueva lleva `combo_id`.
  private comboBullets(_comboId: string): string[] {
    return [];
  }

  private groupByCombo(items: DiningOrderItem[]): Map<string, DiningOrderItem[]> {
    const groups = new Map<string, DiningOrderItem[]>();
    for (const it of items) {
      if (!it.combo_id) continue;
      const arr = groups.get(it.combo_id) ?? [];
      arr.push(it);
      groups.set(it.combo_id, arr);
    }
    return groups;
  }

  /**
   * spec 118 (research.md D4, contracts/detail-panel-line-grouping.md):
   * agrupa ítems "planos" (sin `combo_id`) por `(product_variant_id, notes,
   * firma_de_opciones)` -- misma presentación, mismas notas y exactamente
   * las mismas opciones con la misma cantidad cada una. Análogo a
   * `groupByCombo()`, pero por presentación+opciones en vez de por
   * `combo_id`: resuelve que varias adiciones sucesivas de la misma
   * presentación (agregadas en momentos distintos, FR-005) se presenten
   * como una sola card del detalle.
   */
  private groupPlainItems(items: DiningOrderItem[]): Map<string, DiningOrderItem[]> {
    const groups = new Map<string, DiningOrderItem[]>();
    for (const it of items) {
      const firma = (it.options ?? [])
        .map((o) => [o.option_id, o.quantity] as const)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([id, qty]) => `${id}:${qty}`)
        .join(',');
      // spec 129: los toppings (adiciones-producto) también distinguen la
      // línea -- dos agregados sucesivos de la misma presentación con
      // distintos toppings no deben fusionarse en una sola card.
      const firmaToppings = (it.toppings ?? [])
        .map((t) => [t.id, t.quantity] as const)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([id, qty]) => `${id}:${qty}`)
        .join(',');
      const key = `${it.product_variant_id}|${it.notes ?? ''}|${firma}|${firmaToppings}`;
      const arr = groups.get(key) ?? [];
      arr.push(it);
      groups.set(key, arr);
    }
    return groups;
  }

  private comboUnitsPresent(_comboId: string, _items: DiningOrderItem[]): number {
    return 0;
  }

  private comboDisplaySubtotal(
    _promo: Promotion | undefined,
    its: DiningOrderItem[],
    _units: number,
  ): number {
    return its.reduce((s, it) => s + lineTotalGross(it), 0);
  }

  /** spec 115 (A-126): el control +/- de una línea ya agregada avanza de a una
   *  unidad, sin importar si tiene una promoción vigente -- a diferencia del
   *  menú QR (`DiningCartService.stepFor`), el personal necesita control
   *  manual total sobre la cantidad ya agregada al pedido. Solo el primer
   *  agregado desde "Promociones" (el modal, `fromPromotions`) entra
   *  directamente con la cantidad mínima de la regla; eso no cambia.
   *
   *  spec 115 (A-134): EXCEPCIÓN -- si la línea ya es un paquete completo
   *  (cantidad múltiplo exacto de `min_qty`), el "+" no la rompe sumándole 1:
   *  esa unidad nace en una línea hermana nueva, junto a esta, para no volver
   *  a mezclar paquete con suelto en la misma línea (el problema que A-130/
   *  A-133 tuvieron que parchar en la presentación en vez de resolver acá).
   *  Esa línea hermana nace SIN nota ni adiciones: son elección manual del
   *  cajero para una línea puntual, no algo que la unidad nueva deba heredar
   *  en silencio con solo tocar "+" -- si el cajero quiere las mismas
   *  adiciones ahí también, las agrega él mismo con "Editar". */
  /** Quita `key` de `quantityConflicts` (T047): un 409 por cantidad del
   *  servidor deja de aplicar en cuanto la cantidad de esa línea cambia. */
  private clearQuantityConflict(key: string): void {
    if (!this.quantityConflicts().has(key)) return;
    this.quantityConflicts.update((s) => {
      const next = new Set(s);
      next.delete(key);
      return next;
    });
  }

  /** Spec 148 (US3, T078): un 409 unificado llegó al enviar/guardar. Marca el
   *  menú en vivo con los elementos `manual`/`inventario` (sin esperar al
   *  evento), marca por cantidad las líneas de borrador cuya presentación
   *  coincide con un `motivo: 'cantidad'`, fija el mensaje de FR-024 y
   *  dispara una reconciliación -- el servidor es la verdad. Nunca toca
   *  `draftLines` (FR-018: el carrito no se vacía por esto). */
  private applySoldOutConflict(conflict: SoldOutConflict): void {
    this.availabilitySync.applyLocal(changesFromConflict(conflict, this.availabilityIndex()));

    const cantidadIds = new Set(
      conflict.agotados.filter((a) => a.motivo === 'cantidad').map((a) => a.id),
    );
    if (cantidadIds.size > 0) {
      this.quantityConflicts.update((prev) => {
        const next = new Set(prev);
        for (const line of this.draftLines()) {
          if (line.kind !== 'product') continue;
          if (cantidadIds.has(line.variant.id)) next.add(line.key);
        }
        return next;
      });
    }

    this.error.set(conflict.error);
    this.toast.error(conflict.error);
    void this.availabilitySync.reconcile();
  }

  incDraft(key: string): void {
    this.clearQuantityConflict(key);
    this.draftLines.update((lines) => {
      const idx = lines.findIndex((x) => x.key === key);
      const target = idx === -1 ? undefined : lines[idx];
      if (!target || target.kind !== 'product') {
        return lines.map((x) => (x.key === key ? { ...x, quantity: x.quantity + 1 } : x));
      }
      const minQty = target.variant.promotion?.min_qty ?? 0;
      if (!(minQty > 1 && target.quantity % minQty === 0)) {
        return lines.map((x) => (x.key === key ? { ...x, quantity: x.quantity + 1 } : x));
      }
      const baseKey = this.productIdentityKey(target.variant.id, target.options, null, []);
      const sibling: ProductDraftLine = {
        ...target,
        quantity: 1,
        key: this.nextAvailableDraftKey(baseKey, lines),
        notes: null,
        toppings: [],
        addonsTotal: target.options.reduce(
          (s, c) => s + (c.selectionMode === 'cantidad' ? c.option.extra_price * c.quantity : 0),
          0,
        ),
      };
      const next = [...lines];
      next.splice(idx + 1, 0, sibling);
      return next;
    });
  }
  decDraft(key: string): void {
    this.clearQuantityConflict(key);
    this.draftLines.update((l) =>
      l.map((x) => (x.key === key ? this.decProductDraftLine(x) : x)).filter((x) => x.quantity > 0),
    );
  }

  /** Spec 117 (A-126, D4): mismo criterio determinista que `product-select.
   *  component.ts::autoAdjustCantidadOptions` -- al reducir la cantidad de producto
   *  de una línea draft ya enviada al carrito de Terminal POS, las adiciones
   *  "cantidad" que excedan su nuevo tope escalado se reducen automáticamente antes
   *  de que la línea llegue al backend (`createManualOrderFromDraft`/`saveOrder`).
   *  100% client-side (research.md D3). Los combos no tienen este concepto. */
  private decProductDraftLine(x: DraftLine): DraftLine {
    const quantity = x.quantity - 1;
    if (x.kind !== 'product' || quantity <= 0) {
      return { ...x, quantity };
    }
    // Grupo dueño de cada opción "cantidad" elegida, para leer sus topes.
    const groupsById = new Map(x.variant.option_groups?.map((g) => [g.id, g] as const) ?? []);
    const groupOf = new Map<string, string>(); // option_id -> group_id
    for (const group of x.variant.option_groups ?? []) {
      for (const opt of group.options) groupOf.set(opt.id, group.id);
    }
    const byGroup = new Map<string, ChosenMenuOption[]>();
    for (const c of x.options) {
      if (c.selectionMode !== 'cantidad') continue;
      const groupId = groupOf.get(c.option.id);
      if (!groupId) continue;
      byGroup.set(groupId, [...(byGroup.get(groupId) ?? []), c]);
    }

    let options = x.options;
    for (const [groupId, chosenInGroup] of byGroup) {
      const group = groupsById.get(groupId)!;
      const adjusted = new Map(chosenInGroup.map((c) => [c.option.id, c.quantity]));

      if (group.max_quantity_per_option !== null) {
        const tope = group.max_quantity_per_option * quantity;
        for (const [optId, qty] of adjusted) {
          if (qty > tope) adjusted.set(optId, tope);
        }
      }
      if (group.max_total_quantity !== null) {
        const topeTotal = group.max_total_quantity * quantity;
        let total = [...adjusted.values()].reduce((s, q) => s + q, 0);
        if (total > topeTotal) {
          const ordered = chosenInGroup
            .filter((c) => (adjusted.get(c.option.id) ?? 0) > 0)
            .sort((a, b) => {
              const an = a.option.name.toLocaleLowerCase('es-CO');
              const bn = b.option.name.toLocaleLowerCase('es-CO');
              if (an !== bn) return an < bn ? 1 : -1; // descendente
              return a.option.id < b.option.id ? 1 : -1;
            });
          let pos = 0;
          while (total > topeTotal && pos < ordered.length) {
            const optId = ordered[pos].option.id;
            const current = adjusted.get(optId) ?? 0;
            if (current <= 0) {
              pos++;
              continue;
            }
            adjusted.set(optId, current - 1);
            total -= 1;
            if (current - 1 <= 0) pos++;
          }
        }
      }

      options = options
        .map((c) =>
          adjusted.has(c.option.id) ? { ...c, quantity: adjusted.get(c.option.id)! } : c,
        )
        .filter((c) => c.quantity > 0 || !adjusted.has(c.option.id));
    }

    // Bugfix: antes solo sumaba las opciones "cantidad" ya reescaladas arriba, perdiendo en
    // silencio el aporte de `x.toppings` (adiciones-producto, spec 129) -- `unitPrice*quantity +
    // addonsTotal` (cartView()) terminaba cobrando $0 por las adiciones en cuanto el cajero movía
    // el "-" de la línea, aunque siguieran listadas en el carrito. Las adiciones no dependen de
    // `quantity` (se cobran una vez por línea, igual que las opciones "cantidad" antes de
    // reescalarse), así que su aporte es el mismo de siempre.
    const addonsTotal =
      options.reduce(
        (s, c) => s + (c.selectionMode === 'cantidad' ? c.option.extra_price * c.quantity : 0),
        0,
      ) + (x.toppings ?? []).reduce((s, c) => s + c.topping.unit_price * c.quantity, 0);
    return { ...x, quantity, options, addonsTotal };
  }
  removeDraft(key: string): void {
    this.clearQuantityConflict(key);
    this.draftLines.update((l) => l.filter((x) => x.key !== key));
  }

  /** Rediseño (design/nueva-orden.html): edición rápida de la nota de una
   *  línea ya agregada, directamente desde el carrito -- sin reabrir el
   *  modal completo de sabor/opciones/toppings (`openConfigForEdit`, que
   *  sigue disponible aparte para eso). No cambia `key`: la nota participa
   *  de `productIdentityKey` solo al agregar/fusionar líneas nuevas, no al
   *  editar una ya existente por su `key`. */
  setDraftNote(key: string, notes: string | null): void {
    const trimmed = notes?.trim() || null;
    this.draftLines.update((l) => l.map((x) => (x.key === key ? { ...x, notes: trimmed } : x)));
  }

  /** Anexa el draft al pedido ya seleccionado (spec 087/A-85 — "Agregar
   *  producto" ya no crea la orden: opera siempre sobre un `order_id`
   *  específico, porque una mesa puede tener más de un pedido paralelo). Sin
   *  un pedido seleccionado, no llama al backend y guía a "Crear pedido
   *  manual". */
  async saveOrder(): Promise<boolean> {
    const orderId = this.selectedOrderId();
    if (this.draftLines().length === 0) return true;
    if (!orderId) {
      this.error.set('Selecciona un pedido o usa "Crear pedido manual" para empezar uno.');
      this.toast.error(this.error()!);
      return false;
    }
    // Serializa las altas: un segundo guardado no arranca sobre uno en vuelo (su estimado se
    // calcularía sobre un total confirmado que aún no incluye lo primero).
    if (this.submitting()) return false;
    // Spec 148 (US2, T047): misma defensa en profundidad que
    // `createManualOrderFromDraft` -- nunca se llama al servidor con líneas
    // agotadas, aunque la interfaz ya deshabilite "Guardar pedido".
    if (this.hasAffectedLines()) {
      this.error.set(this.affectedDraftMessage());
      this.toast.error(this.error()!);
      return false;
    }
    this.submitting.set(true);
    this.error.set(null);

    // spec 089 (A-96): la cifra del panel de cobro se actualiza al instante con un ESTIMADO local
    // (último total confirmado + las líneas que se van a guardar) y el servidor lo confirma al
    // terminar. Sin un total confirmado que estimar (el panel no está en modo cobro) no se toca.
    const lines = [...this.draftLines()];
    const hadPreview = this.checkoutPreview() != null;
    if (hadPreview) {
      this.publishEstimate(
        lines.reduce(
          (sum, l) => sum + l.unitPrice * l.quantity + (l.kind === 'product' ? l.addonsTotal : 0),
          0,
        ),
      );
    }

    const savedKeys = new Set<string>();
    try {
      let order: DiningOrder | null = null;
      for (const l of lines) {
        // spec 129: `OrderItemIn` acepta `toppings` -- se resuelven en la MISMA
        // transacción que crea la línea (sin llamada aparte por adición después).
        const toppings = l.kind === 'product' ? (l.toppings ?? []) : [];
        order = await this.api.addOrderItems(
          orderId,
          l.kind === 'combo'
            ? { combo_id: l.comboId, quantity: l.quantity, notes: l.notes }
            : {
                product_variant_id: l.variant.id,
                quantity: l.quantity,
                options: l.options.map((c) => ({ option_id: c.option.id, quantity: c.quantity })),
                ...(toppings.length > 0
                  ? {
                      toppings: toppings.map((c) => ({
                        topping_product_id: c.topping.id,
                        quantity: c.quantity,
                      })),
                    }
                  : {}),
                notes: l.notes,
              },
        );
        savedKeys.add(l.key);
      }
      this.draftLines.set([]);
      await this.reload();
      if (order) this.selectedOrderId.set(order.id);
      // La cifra visible pasa a ser la del servidor, sin diálogo aunque difiera del estimado.
      if (hadPreview) await this.settleEstimate(order?.id ?? orderId);
      else this.checkoutPreviewEstimate.set(null);
      this.toast.success('Pedido guardado');
      return true;
    } catch (err) {
      // Spec 148 (US3, T078): 409 unificado -- marca lo afectado y reconcilia,
      // sin tocar las líneas (las que ya se guardaron, abajo, se quitan igual
      // que siempre: eso es independiente de este caso).
      const conflict = parseSoldOutConflict(err);
      if (conflict) this.applySoldOutConflict(conflict);
      // El nombre del producto agotado (backend, spec 089) llega en `detail.error`.
      else {
        this.error.set(this.api.extractError(err, 'No se pudo guardar el pedido.'));
        this.toast.error(this.error()!);
      }
      // Las líneas que sí se guardaron antes del fallo ya son del pedido: se quitan del borrador
      // para que reintentar no las duplique, y el total vuelve al confirmado real (incluyéndolas).
      if (savedKeys.size > 0) {
        this.draftLines.update((cur) => cur.filter((x) => !savedKeys.has(x.key)));
        try {
          await this.reload();
        } catch {
          /* la recarga es best-effort: el error que se muestra es el de guardar */
        }
      }
      if (hadPreview) await this.settleEstimate(orderId);
      else this.checkoutPreviewEstimate.set(null);
      return false;
    } finally {
      this.submitting.set(false);
    }
  }

  /**
   * Anula todos los componentes reales de un combo agrupado en una sola
   * acción. Busca el pedido dueño recorriendo `orders()` en vez de asumir
   * `selectedOrder()` (spec 049, D6): en la vista "Todos los pedidos" el
   * combo puede pertenecer a una tarjeta distinta de la seleccionada, y un
   * `combo_id` es único dentro de su pedido.
   */
  async voidPersistedCombo(comboId: string): Promise<void> {
    const order = this.orders().find((o) => (o.items ?? []).some((i) => i.combo_id === comboId));
    if (!order) return;
    const ids = (order.items ?? [])
      .filter((i) => i.combo_id === comboId && i.estado_cocina !== 'cancelado')
      .map((i) => i.id);
    if (ids.length === 0) return;
    const ok = await this.confirm.ask({
      title: 'Anular combo',
      message:
        '¿Anular todos los productos de este combo? Se revierte el inventario de lo que aún no se preparó.',
      confirmText: 'Anular',
    });
    if (!ok) return;
    this.submitting.set(true);
    try {
      for (const id of ids) await this.api.voidItem(id, 'Combo anulado desde terminal');
      await this.reload();
    } catch (err) {
      this.toast.error(this.api.extractError(err, 'No se pudo anular el combo.'));
    } finally {
      this.submitting.set(false);
    }
  }

  /**
   * spec 118 (FR-008, contracts/detail-panel-line-grouping.md): el `OrderItem.id`
   * a anular -- para una card agrupada (varias adiciones sucesivas de la misma
   * presentación), el caller pasa **una** de sus filas (`itemIds[0]`, ver
   * `pos-order-panel.component.ts`), nunca un id sintético del grupo. Anular
   * siempre afecta una fila completa, no una cantidad parcial de una fila;
   * las demás filas del grupo siguen intactas, con su propio historial de
   * cocina.
   */
  async voidPersistedItem(itemId: string): Promise<void> {
    const ok = await this.confirm.ask({
      title: 'Anular ítem',
      message: '¿Anular este ítem del pedido? Se revierte el inventario si aún no se preparó.',
      confirmText: 'Anular',
    });
    if (!ok) return;
    this.submitting.set(true);

    // spec 089 (A-96, FR-025): quitar un producto también baja el total al instante (estimado
    // local: confirmado − la línea) y el servidor lo confirma después; la confirmación de arriba
    // "¿Anular este ítem?" se conserva, no es el aviso de total. Solo si la línea es del pedido
    // cuyo total muestra el panel de cobro.
    const selectedId = this.selectedOrderId();
    const owner = this.orders().find((o) => (o.items ?? []).some((i) => i.id === itemId));
    const line = owner?.items?.find((i) => i.id === itemId);
    const refresh = !!selectedId && owner?.id === selectedId && this.checkoutPreview() != null;
    if (refresh && line) this.publishEstimate(-this.itemLineTotal(line));
    try {
      await this.api.voidItem(itemId, 'Anulado desde terminal');
      await this.reload();
      if (refresh) await this.settleEstimate(selectedId);
    } catch (err) {
      this.toast.error(this.api.extractError(err, 'No se pudo anular el ítem.'));
      // Fallo o servidor sin respuesta: se descarta el estimado y se vuelve a lo confirmado.
      if (refresh) await this.settleEstimate(selectedId);
    } finally {
      this.checkoutPreviewEstimate.set(null);
      this.submitting.set(false);
    }
  }

  /**
   * Spec 164 (US1): divide la orden `orderId` en una cuenta independiente
   * por línea, y elimina la original. `reload()` ya resincroniza
   * `selectedOrderId` (`resyncSelectedOrder()`) si la orden seleccionada
   * desapareció -- no hace falta limpiarla aquí a mano.
   */
  async splitOrder(orderId: string): Promise<void> {
    const ok = await this.confirm.ask({
      title: 'Dividir cuenta',
      message: '¿Dividir este pedido en una cuenta independiente por cada producto?',
      confirmText: 'Dividir',
    });
    if (!ok) return;
    this.submitting.set(true);
    try {
      await this.tableService.splitOrder(orderId);
      // Bugfix A-156 (mismo patrón que `onCharged()`): limpia la selección de
      // cobro ANTES de `reload()` -- si no, `loadSessionBill()` (dentro de
      // `reload()`) puede leer `chargeOrderIdsParam()` todavía con el id de la
      // orden que este split acaba de borrar (el `effect()` que resincroniza
      // `selectedChargeOrderIds` con `chargeableOrderIds()` corre async, no
      // antes de que `reload()` siga). El backend la rechaza con 409
      // ("Algunos pedidos seleccionados no se pueden cobrar.") aunque no haya
      // ningún problema real -- vaciar el set hace que `chargeOrderIdsParam()`
      // caiga a `undefined` (= cobrar todos los facturables actuales).
      this.selectedChargeOrderIds.set(new Set());
      await this.reload();
    } catch (err) {
      this.toast.error(this.api.extractError(err, 'No se pudo dividir la cuenta.'));
    } finally {
      this.submitting.set(false);
    }
  }

  /**
   * Spec 164 (US2): mueve un ítem (completo o parcial) de `orderId` hacia
   * `targetOrderId`, dentro de la misma mesa. Mismo patrón que
   * `splitOrder()` -- `reload()` resincroniza la selección si la orden
   * origen quedó vacía y se eliminó.
   */
  async moveItem(
    orderId: string,
    itemId: string,
    targetOrderId: string,
    quantity?: number,
  ): Promise<void> {
    this.submitting.set(true);
    try {
      await this.tableService.moveItem(orderId, itemId, targetOrderId, quantity);
      // Bugfix A-156 (ver comentario igual en `splitOrder()`): evita el 409
      // de "Algunos pedidos seleccionados no se pueden cobrar." cuando la
      // orden origen queda vacía y se borra.
      this.selectedChargeOrderIds.set(new Set());
      await this.reload();
    } catch (err) {
      this.toast.error(this.api.extractError(err, 'No se pudo mover el ítem.'));
    } finally {
      this.submitting.set(false);
    }
  }

  /**
   * Spec 164 (US3): separa un ítem (completo o parcial) de `orderId` en una
   * cuenta nueva de la misma mesa. Mismo patrón que `splitOrder()`/`moveItem()`.
   */
  async splitItemToNewOrder(orderId: string, itemId: string, quantity?: number): Promise<void> {
    this.submitting.set(true);
    try {
      await this.tableService.splitItemToNewOrder(orderId, itemId, quantity);
      // Bugfix A-156 (ver comentario igual en `splitOrder()`).
      this.selectedChargeOrderIds.set(new Set());
      await this.reload();
    } catch (err) {
      this.toast.error(this.api.extractError(err, 'No se pudo crear la cuenta nueva.'));
    } finally {
      this.submitting.set(false);
    }
  }

  /**
   * HU-018: fusiona `orderIds` (2 o más) en una sola cuenta (spec 164,
   * `POST /orders/merge`) -- para unir de vuelta cuentas de la mesa que ya
   * son pedidos reales (de una división anterior, en esta sesión o no).
   * Distinto de `mergeDraftAccounts()`, que fusiona cuentas borrador que
   * todavía no tocaron el backend.
   */
  async mergeOrders(orderIds: string[]): Promise<void> {
    if (orderIds.length < 2) return;
    const ok = await this.confirm.ask({
      title: 'Unir cuentas',
      message: '¿Unir estas cuentas en una sola?',
      confirmText: 'Unir',
    });
    if (!ok) return;
    this.submitting.set(true);
    try {
      await this.tableService.mergeOrders(orderIds);
      // Mismo bugfix A-156 que `splitOrder()`: las cuentas fusionadas dejan
      // de existir con su id anterior.
      this.selectedChargeOrderIds.set(new Set());
      this.chargeSelectionPinned.set(false);
      await this.reload();
    } catch (err) {
      this.toast.error(this.api.extractError(err, 'No se pudieron unir las cuentas.'));
    } finally {
      this.submitting.set(false);
    }
  }

  // ─── HU-018: "Dividir cuenta" -- borrador local, materializado solo al cobrar ──
  //
  // Crear/mover/repartir/fusionar/eliminar una cuenta borrador son
  // operaciones SÍNCRONAS sobre `draftAccounts`, sin ningún HTTP -- nada de
  // esto existe en el backend hasta `chargeDraftAccounts()`, que traduce el
  // borrador a llamadas reales de `splitItemToNewOrder()`/`moveItem()` (spec
  // 164) justo antes de dejar esas cuentas listas para cobrar.

  /**
   * El pedido seleccionado admite "Dividir cuenta" hoy: sin ningún pago
   * registrado y con más de una UNIDAD facturable entre sus líneas no
   * canceladas/combo (HU-018 §4 R1) -- no "más de una línea" (`items.length`):
   * el escenario que motivó esta historia ("3 hamburguesas iguales" en 2
   * cuentas) suele llegar como un solo `OrderItem` con `quantity: 3`, no como
   * 2 filas separadas, y el backend ya permite repartir la cantidad de una
   * sola línea entre varios pedidos hermanos (`split-to-new`/`move` con
   * `quantity` parcial, spec 164) -- bastaba con 2+ unidades para ofrecerlo,
   * sin importar en cuántas filas vengan repartidas.
   */
  readonly canSplitSelectedOrder = computed(() => {
    const o = this.selectedOrder();
    if (!o || o.paid) return false;
    const items = (o.items ?? []).filter((i) => i.estado_cocina !== 'cancelado' && !i.combo_id);
    return items.reduce((sum, i) => sum + i.quantity, 0) > 1;
  });

  /** `true` mientras el panel de "Dividir cuenta" está abierto. */
  readonly billSplitOpen = computed(() => this.billSplitOrderId() !== null);

  /** Ítems reales (sin cancelados ni combos) del pedido en borrador. */
  private readonly billSplitSourceItems = computed<DiningOrderItem[]>(() => {
    const order = this.orders().find((o) => o.id === this.billSplitOrderId());
    return (order?.items ?? []).filter((i) => i.estado_cocina !== 'cancelado' && !i.combo_id);
  });

  /** Cantidad ya asignada a CUALQUIER cuenta borrador, por `lineKey`
   *  (`persistedItemsView().key`). */
  private readonly billSplitAllocatedByLine = computed<Map<string, number>>(() => {
    const map = new Map<string, number>();
    for (const acc of this.draftAccounts()) {
      for (const a of acc.allocations) {
        map.set(a.lineKey, (map.get(a.lineKey) ?? 0) + a.quantity);
      }
    }
    return map;
  });

  /**
   * Filas del "pool" disponible: la misma agrupación visual que ya usa el
   * carrito (`persistedItemsView()`, spec 118) para el pedido en borrador,
   * sin combos, con `availableQty` = lo que todavía no está en ninguna
   * cuenta borrador.
   */
  readonly billSplitPoolLines = computed(() => {
    const order = this.orders().find((o) => o.id === this.billSplitOrderId()) ?? null;
    const allocated = this.billSplitAllocatedByLine();
    return this.persistedItemsView(order)
      .filter((row) => !row.comboId)
      .map((row) => ({
        ...row,
        availableQty: Math.max(0, row.qty - (allocated.get(row.key) ?? 0)),
      }));
  });

  /**
   * Subtotal LOCAL estimado de `quantity` unidades de una línea del pool --
   * precio por unidad + su parte proporcional de adicionales. Estimado
   * nada más mientras se arma el borrador, igual que el resto del store
   * (spec 063, FR-023): el backend recalcula el número real al materializar
   * y cobrar.
   */
  private billSplitLineEstimate(
    row: ReturnType<PosTerminalStore['billSplitPoolLines']>[number],
    quantity: number,
  ): number {
    const addonsShare = row.qty > 0 ? (row.addonsTotal / row.qty) * quantity : 0;
    return row.unitPrice * quantity + addonsShare;
  }

  /** Cuentas borrador, con sus líneas resueltas contra el pool (nombre,
   *  opciones, precio, subtotal estimado) y su total. */
  readonly draftAccountViews = computed(() => {
    const pool = this.billSplitPoolLines();
    const byKey = new Map(pool.map((row) => [row.key, row]));
    return this.draftAccounts().map((acc) => {
      const lines = acc.allocations
        .map((a) => {
          const row = byKey.get(a.lineKey);
          if (!row) return null;
          return {
            lineKey: a.lineKey,
            name: row.name,
            options: row.options,
            notes: row.notes,
            qty: a.quantity,
            unitPrice: row.unitPrice,
            subtotal: this.billSplitLineEstimate(row, a.quantity),
          };
        })
        .filter((l): l is NonNullable<typeof l> => l !== null);
      return {
        id: acc.id,
        label: acc.label,
        lines,
        total: lines.reduce((s, l) => s + l.subtotal, 0),
      };
    });
  });

  /** Abre el borrador de "Dividir cuenta" para el pedido seleccionado.
   *  No-op si `canSplitSelectedOrder()` es falso. */
  openBillSplit(): void {
    if (!this.canSplitSelectedOrder()) return;
    this.billSplitOrderId.set(this.selectedOrderId());
    this.draftAccounts.set([]);
    this.draftAccountSeq = 0;
  }

  /** Cierra el borrador sin cobrar nada -- el pedido original no se tocó. */
  closeBillSplit(): void {
    this.billSplitOrderId.set(null);
    this.draftAccounts.set([]);
  }

  /** Crea una cuenta borrador vacía y devuelve su id local. */
  createDraftAccount(): string {
    const index = this.draftAccountSeq++;
    const id = `draft-${index}`;
    const label = `Cuenta ${String.fromCharCode(65 + (index % 26))}`;
    this.draftAccounts.update((list) => [...list, { id, label, allocations: [] }]);
    return id;
  }

  /** Crea una cuenta borrador y le asigna de una vez toda la cantidad
   *  disponible de cada línea dada -- "seleccionar varios productos y
   *  agruparlos en una nueva cuenta" en un solo paso. */
  createDraftAccountFromLines(lineKeys: string[]): string {
    const id = this.createDraftAccount();
    for (const lineKey of lineKeys) this.assignAllToDraftAccount(id, lineKey);
    return id;
  }

  /** Elimina una cuenta borrador -- sus productos vuelven al pool de
   *  disponibles (derivado, no hace falta tocar nada más). */
  removeDraftAccount(accountId: string): void {
    this.draftAccounts.update((list) => list.filter((a) => a.id !== accountId));
  }

  /** Fusiona `fromId` dentro de `intoId` (suma cantidades si coinciden en
   *  la misma línea) y hace desaparecer `fromId` del borrador. */
  mergeDraftAccounts(fromId: string, intoId: string): void {
    if (fromId === intoId) return;
    this.draftAccounts.update((list) => {
      const from = list.find((a) => a.id === fromId);
      const into = list.find((a) => a.id === intoId);
      if (!from || !into) return list;
      const merged = new Map(into.allocations.map((a) => [a.lineKey, a.quantity]));
      for (const a of from.allocations) {
        merged.set(a.lineKey, (merged.get(a.lineKey) ?? 0) + a.quantity);
      }
      const nextInto: BillSplitDraftAccount = {
        ...into,
        allocations: [...merged.entries()].map(([lineKey, quantity]) => ({ lineKey, quantity })),
      };
      return list.filter((a) => a.id !== fromId).map((a) => (a.id === intoId ? nextInto : a));
    });
  }

  /**
   * Asigna `quantity` de `lineKey` a `accountId`, acotada entre 0 y lo que
   * esa cuenta puede tener (lo que ya tenía + lo disponible del pool --
   * nunca más de la cantidad original de la línea, nunca menos de 0). Base
   * de `incDraftAllocation`/`decDraftAllocation`/`assignAllToDraftAccount`/
   * `unassignFromDraftAccount` -- todas delegan aquí.
   */
  setDraftAllocation(accountId: string, lineKey: string, quantity: number): void {
    const row = this.billSplitPoolLines().find((r) => r.key === lineKey);
    if (!row) return;
    this.draftAccounts.update((list) => {
      const account = list.find((a) => a.id === accountId);
      if (!account) return list;
      const currentInThisAccount =
        account.allocations.find((a) => a.lineKey === lineKey)?.quantity ?? 0;
      const maxAllowed = row.availableQty + currentInThisAccount;
      const clamped = Math.max(0, Math.min(quantity, maxAllowed));
      const nextAllocations = account.allocations.filter((a) => a.lineKey !== lineKey);
      if (clamped > 0) nextAllocations.push({ lineKey, quantity: clamped });
      const nextAccount: BillSplitDraftAccount = { ...account, allocations: nextAllocations };
      return list.map((a) => (a.id === accountId ? nextAccount : a));
    });
  }

  private draftAllocationQty(accountId: string, lineKey: string): number {
    return (
      this.draftAccounts()
        .find((a) => a.id === accountId)
        ?.allocations.find((x) => x.lineKey === lineKey)?.quantity ?? 0
    );
  }

  incDraftAllocation(accountId: string, lineKey: string): void {
    this.setDraftAllocation(accountId, lineKey, this.draftAllocationQty(accountId, lineKey) + 1);
  }

  decDraftAllocation(accountId: string, lineKey: string): void {
    this.setDraftAllocation(accountId, lineKey, this.draftAllocationQty(accountId, lineKey) - 1);
  }

  /** Mueve de un golpe TODA la cantidad disponible de `lineKey` hacia
   *  `accountId` -- "mover producto completo" en un clic. */
  assignAllToDraftAccount(accountId: string, lineKey: string): void {
    const row = this.billSplitPoolLines().find((r) => r.key === lineKey);
    if (!row) return;
    this.setDraftAllocation(
      accountId,
      lineKey,
      this.draftAllocationQty(accountId, lineKey) + row.availableQty,
    );
  }

  /** Quita `lineKey` de `accountId` por completo -- vuelve al pool. */
  unassignFromDraftAccount(accountId: string, lineKey: string): void {
    this.setDraftAllocation(accountId, lineKey, 0);
  }

  /**
   * Resuelve cuánto tomar de cada `OrderItem` real detrás de `lineKey` para
   * cubrir `quantity`, consumiendo de `remainingByItemId` (compartido entre
   * TODAS las cuentas que se están cobrando en el mismo `chargeDraftAccounts`,
   * para que dos cuentas que reparten la misma línea repetida nunca pidan la
   * misma unidad dos veces).
   */
  private resolveLineConsumption(
    lineKey: string,
    quantity: number,
    remainingByItemId: Map<string, number>,
  ): { itemId: string; quantity: number }[] {
    const row = this.billSplitPoolLines().find((r) => r.key === lineKey);
    if (!row) return [];
    const parts: { itemId: string; quantity: number }[] = [];
    let left = quantity;
    for (const itemId of row.itemIds) {
      if (left <= 0) break;
      const available = remainingByItemId.get(itemId) ?? 0;
      const take = Math.min(available, left);
      if (take <= 0) continue;
      parts.push({ itemId, quantity: take });
      remainingByItemId.set(itemId, available - take);
      left -= take;
    }
    return parts;
  }

  /**
   * Separa una o varias cuentas borrador en sus propios pedidos reales (en
   * orden, con `splitItemToNewOrder`/`moveItem` ya existentes, spec 164) --
   * esto NO cobra nada todavía, solo materializa la cuenta y la deja
   * seleccionada para el cobro ya existente (`chargeOrderIdsParam`, spec
   * 156) -- con `billing_mode='unified'`, nunca por comensal (spec 046 sigue
   * retirado). Las cuentas NO incluidas en `accountIds` (o sin ninguna línea
   * asignada) quedan tal como estaban.
   */
  async chargeDraftAccounts(accountIds: string[]): Promise<void> {
    const sourceOrderId = this.billSplitOrderId();
    if (!sourceOrderId) return;
    const accounts = this.draftAccounts().filter(
      (a) => accountIds.includes(a.id) && a.allocations.some((x) => x.quantity > 0),
    );
    if (accounts.length === 0) return;

    const ok = await this.confirm.ask({
      title: accounts.length > 1 ? 'Separar cuentas' : 'Separar cuenta',
      message:
        accounts.length > 1
          ? `¿Separar estas ${accounts.length} cuentas en pedidos independientes? Todavía no se cobran -- podrás cobrarlas después desde el panel de cobro.`
          : '¿Separar esta cuenta en un pedido independiente? Todavía no se cobra -- podrás hacerlo después desde el panel de cobro.',
      confirmText: 'Separar',
    });
    if (!ok) return;

    this.submitting.set(true);
    const remaining = new Map<string, number>();
    for (const item of this.billSplitSourceItems()) remaining.set(item.id, item.quantity);
    const createdOrderIds: string[] = [];
    try {
      for (const account of accounts) {
        let targetOrderId: string | null = null;
        for (const alloc of account.allocations) {
          if (alloc.quantity <= 0) continue;
          const parts = this.resolveLineConsumption(alloc.lineKey, alloc.quantity, remaining);
          for (const part of parts) {
            if (targetOrderId === null) {
              const res = await this.tableService.splitItemToNewOrder(
                sourceOrderId,
                part.itemId,
                part.quantity,
              );
              targetOrderId = res.new_order.order_id;
            } else {
              await this.tableService.moveItem(sourceOrderId, part.itemId, targetOrderId, part.quantity);
            }
          }
        }
        if (targetOrderId) createdOrderIds.push(targetOrderId);
      }
      this.draftAccounts.update((list) => list.filter((a) => !accountIds.includes(a.id)));
      if (this.draftAccounts().length === 0) this.billSplitOrderId.set(null);
      this.chargeAllExplicit.set(false);
      this.chargeSelectionPinned.set(createdOrderIds.length > 0);
      this.selectedChargeOrderIds.set(new Set(createdOrderIds));
      await this.reload();
    } catch (err) {
      // Una llamada de materialización falló a mitad de camino: el borrador
      // ya no describe con certeza lo que quedó en el backend (algunas
      // cuentas pueden haberse separado de verdad y otras no) -- se
      // descarta entero en vez de arriesgar una cuenta borrador que ya no
      // corresponde a ningún ítem real, y se avisa al cajero que revise la
      // mesa antes de seguir.
      this.toast.error(
        this.api.extractError(
          err,
          'No se pudo terminar de separar las cuentas. Revisa la mesa antes de seguir.',
        ),
      );
      this.draftAccounts.set([]);
      this.selectedChargeOrderIds.set(new Set());
      this.chargeSelectionPinned.set(false);
      await this.reload();
      if (!this.orders().some((o) => o.id === sourceOrderId)) this.billSplitOrderId.set(null);
    } finally {
      this.submitting.set(false);
    }
  }

  /**
   * Grupos/opciones configurados para una variante, leídos del catálogo ya
   * cacheado (`MenuService.categories()`) -- TODAS las categorías, no solo
   * `catalogProducts()` (acotada a la categoría que el cajero tiene abierta
   * en "+ Agregar producto"): la línea cuya adición se está editando puede
   * ser de cualquier categoría, sin relación con cuál esté abierta ahora.
   */
  private variantAdditionOptions(variantId: string | null | undefined): {
    groupName: string;
    option: MenuOption;
  }[] {
    if (!variantId) return [];
    for (const category of this.categories()) {
      const product = category.products.find((p) => p.variants.some((v) => v.id === variantId));
      const variant = product?.variants.find((v) => v.id === variantId);
      if (!variant) continue;
      return variant.option_groups.flatMap((g) =>
        g.options.map((option) => ({ groupName: g.name, option })),
      );
    }
    return [];
  }

  /** Opciones elegibles para "Agregar adición" sobre la variante de la línea
   *  abierta (spec 123) -- plana, con el nombre de su grupo. */
  readonly additionPickerOptions = computed(() =>
    this.variantAdditionOptions(this.additionPickerVariantId()),
  );

  /** La variante tiene al menos un grupo de opciones configurado -- el botón
   *  "Agregar adición" solo tiene sentido ofrecerlo cuando hay algo que
   *  elegir; si no, abrir el selector solo mostraría el estado vacío. */
  variantHasAdditionOptions(variantId: string | null | undefined): boolean {
    return this.variantAdditionOptions(variantId).length > 0;
  }

  /** Cantidad ya persistida, por `option_id`, en la línea que tiene abierto el
   *  selector de "Agregar adición" -- distingue en el picker entre agregar una
   *  opción nueva (POST) y subir la cantidad de una que ya está (PATCH), en vez
   *  de que el backend rechace el POST con "ya está en la línea". */
  readonly additionPickerExistingQty = computed(() => {
    const itemId = this.additionPickerItemId();
    const map = new Map<string, number>();
    if (!itemId) return map;
    const item = this.selectedOrder()?.items?.find((i) => i.id === itemId);
    for (const o of item?.options ?? []) map.set(o.option_id, o.quantity);
    return map;
  });

  /** Abre el selector de "Agregar adición" para un `OrderItem` concreto ya
   *  persistido (spec 123) — mientras siga "pendiente"/"en_preparacion". */
  openAdditionPicker(itemId: string, variantId: string): void {
    this.additionPickerItemId.set(itemId);
    this.additionPickerVariantId.set(variantId);
  }

  closeAdditionPicker(): void {
    this.additionPickerItemId.set(null);
    this.additionPickerVariantId.set(null);
  }

  /** Precio estimado de `quantity` unidades de una opción del picker, para
   *  publicar un estimado local del cobro (`publishEstimate`) sin esperar la
   *  respuesta del servidor -- mismo patrón que `saveOrder()`/`voidItem()`,
   *  nunca exacto al centavo (no distingue `per_line`) pero lo bastante
   *  cercano para la cifra transitoria: `settleEstimate` la reemplaza por la
   *  real en cuanto el servidor responde. */
  private additionOptionPrice(optionId: string): number {
    return (
      this.additionPickerOptions().find((e) => e.option.id === optionId)?.option.extra_price ?? 0
    );
  }

  /** Confirma la adición elegida (spec 123). Funciona igual para un pedido
   *  sin pagar (recalcula normal) que para uno ya facturado (genera saldo
   *  pendiente) — el backend decide, esta acción no distingue el caso.
   *
   *  spec 123 (hotfix): el total del panel de cobro se actualiza solo, con un
   *  estimado local (mismo mecanismo que agregar/anular un producto,
   *  `publishEstimate`/`settleEstimate`) -- antes quedaba en "El total
   *  cambió" esperando que el cajero pulsara "Actualizar" a mano. */
  async confirmAddition(optionId: string, quantity: number): Promise<void> {
    const itemId = this.additionPickerItemId();
    if (!itemId) return;
    this.submitting.set(true);
    const orderId = this.selectedOrderId();
    const hadPreview = this.checkoutPreview() != null;
    if (hadPreview) this.publishEstimate(this.additionOptionPrice(optionId) * quantity);
    try {
      await this.api.addAddition(itemId, { option_id: optionId, quantity });
      await this.reload();
      this.closeAdditionPicker();
      if (hadPreview) await this.settleEstimate(orderId);
    } catch (err) {
      this.toast.error(this.api.extractError(err, 'No se pudo agregar la adición.'));
      if (hadPreview) await this.settleEstimate(orderId);
    } finally {
      this.submitting.set(false);
    }
  }

  /** Sube o baja la cantidad de una adición que ya está en la línea (spec 123) -- lo
   *  que el picker usa en vez de `confirmAddition` cuando `additionPickerExistingQty`
   *  ya trae esa opción, para no chocar con el "ya está en la línea" del backend.
   *  Mismo auto-actualizado del total que `confirmAddition` (ver su comentario). */
  async updateAdditionQuantity(optionId: string, quantity: number): Promise<void> {
    const itemId = this.additionPickerItemId();
    if (!itemId) return;
    this.submitting.set(true);
    const orderId = this.selectedOrderId();
    const hadPreview = this.checkoutPreview() != null;
    if (hadPreview) {
      const existingQty = this.additionPickerExistingQty().get(optionId) ?? 0;
      this.publishEstimate(this.additionOptionPrice(optionId) * (quantity - existingQty));
    }
    try {
      await this.api.updateAdditionQuantity(itemId, optionId, quantity);
      await this.reload();
      this.closeAdditionPicker();
      if (hadPreview) await this.settleEstimate(orderId);
    } catch (err) {
      this.toast.error(this.api.extractError(err, 'No se pudo actualizar la adición.'));
      if (hadPreview) await this.settleEstimate(orderId);
    } finally {
      this.submitting.set(false);
    }
  }

  /** Quita del todo una adición que ya está en la línea (spec 123) -- lo que faltaba
   *  junto a agregar/editar cantidad: antes la única forma de deshacerla era anular la
   *  línea entera. El backend rechaza quitar una opción obligatoria que dejaría la
   *  línea sin el mínimo exigido (p. ej. un sabor). Mismo auto-actualizado del total
   *  que `confirmAddition` (ver su comentario). */
  async removeAddition(optionId: string): Promise<void> {
    const itemId = this.additionPickerItemId();
    if (!itemId) return;
    this.submitting.set(true);
    const orderId = this.selectedOrderId();
    const hadPreview = this.checkoutPreview() != null;
    if (hadPreview) {
      const existingQty = this.additionPickerExistingQty().get(optionId) ?? 0;
      this.publishEstimate(-(this.additionOptionPrice(optionId) * existingQty));
    }
    try {
      await this.api.removeAddition(itemId, optionId);
      await this.reload();
      this.closeAdditionPicker();
      if (hadPreview) await this.settleEstimate(orderId);
    } catch (err) {
      this.toast.error(this.api.extractError(err, 'No se pudo quitar la adición.'));
      if (hadPreview) await this.settleEstimate(orderId);
    } finally {
      this.submitting.set(false);
    }
  }

  /**
   * Cobra el saldo pendiente de un pedido como pago complementario (spec
   * 123): genera una factura independiente, sin tocar la original. Siempre
   * un único pago (FR-018) — el backend lo valida igual, esto solo evita el
   * viaje si falta el turno de caja.
   */
  async settlePendingBalance(orderId: string, payment: PaymentLine): Promise<void> {
    const shiftId = this.cashShiftId();
    if (!shiftId) {
      this.toast.error('No hay un turno de caja abierto.');
      return;
    }
    this.submitting.set(true);
    try {
      await this.api.settleComplementaryPayment(orderId, {
        cash_shift_id: shiftId,
        payments: [payment],
      });
      this.toast.success('Saldo pendiente cobrado');
      this.selectedChargeOrderIds.set(new Set());
      await this.reload();
    } catch (err) {
      this.toast.error(this.api.extractError(err, 'No se pudo cobrar el saldo pendiente.'));
    } finally {
      this.submitting.set(false);
    }
  }

  // `marcarListo`/`avanzarItem` (PATCH por ítem/línea) se retiraron junto con
  // `updateItemKitchen` (spec 147, FR-002): ya no hay entrega por ítem ni por
  // línea, solo la acción única `deliverOrder` sobre el pedido completo.

  /**
   * Deja la mesa en condiciones de cobrarse. Devuelve `false` si el cajero
   * decide no cobrar todavía.
   *
   * Spec 147 (FR-004): cobrar ya no exige que el pedido esté entregado --
   * `pay_order`/`checkout_and_send` aceptan cualquier status salvo
   * `cancelada`, sin mirar `estado_cocina`. Este paso sigue existiendo solo
   * como ayuda operativa: entrega de una vez, con la acción única
   * `deliverOrder`, lo que el cajero vaya a cobrar y todavía no marcó.
   *
   * Spec 153 (FR-001/FR-003): con el módulo de Cocina activo, cobrar y
   * enviar a cocina es un solo paso -- el backend (`_charge_session`) ya
   * envía el pedido a cocina tras el pago, sin pasar antes por "Entregar".
   * Mostrar aquí el diálogo "Entregar y cobrar" revivía la causa raíz del
   * bug reportado (cobro y entrega mezclados sin relación con el estado
   * real de cocina), así que con `cocinaAccess` se omite por completo y el
   * cobro procede directo.
   *
   * Refresca **solo los pedidos**, nunca la cuenta: llega con el efectivo ya
   * tecleado, y un `bill` nuevo se lo borraría justo antes de cobrar.
   */
  readonly ensureReadyToCharge = async (): Promise<boolean> => {
    if (this.planSummary.includes('cocina')) return true;

    const pedidos = this.ordersToCharge().filter((o) =>
      (o.items ?? []).some((i) => i.estado_cocina === 'pendiente'),
    );
    const n = pedidos.reduce(
      (total, o) => total + (o.items ?? []).filter((i) => i.estado_cocina === 'pendiente').length,
      0,
    );
    if (n === 0) return true;

    const ok = await this.confirm.ask({
      title: 'Quedan productos sin entregar',
      message:
        `${n} ${n === 1 ? 'producto sigue' : 'productos siguen'} sin entregar. Se ` +
        `${n === 1 ? 'entregará' : 'entregarán'} y se cobrará la mesa.`,
      confirmText: 'Entregar y cobrar',
    });
    if (!ok) return false;

    try {
      for (const o of pedidos) {
        await this.api.deliverOrder(o.id);
      }
      await this.reloadOrders();
      return true;
    } catch (err) {
      this.toast.error(this.api.extractError(err, 'No se pudieron entregar los productos.'));
      return false;
    }
  };

  /**
   * Los pedidos que entran en el cobro en curso.
   *
   * `sessionBill().order_ids` sale de la misma `compute_bill` que produce el
   * desglose, así que marcar listo y cobrar no pueden discrepar. Sin cuenta
   * cargada se cae a los pedidos activos de la mesa.
   */
  private ordersToCharge(): DiningOrder[] {
    const bill = this.sessionBill();
    if (bill) {
      const ids = new Set(bill.order_ids);
      return this.orders().filter((o) => ids.has(o.id));
    }
    const tableId = this.selectedTableId();
    return tableId ? this.ordersOfTable(tableId) : [];
  }

  // ─── Pago ─────────────────────────────────────────────────────────────────────

  // ─── Cuenta y cobro por sesión de mesa ────────────────────────────────────────

  /** Turno de caja abierto, o `null` si no hay: sin él no se puede cobrar. */
  readonly cashShiftId = computed(() =>
    this.cash.isOpen() ? (this.cash.shift()?.id ?? null) : null,
  );

  /** Fachada de solo lectura sobre `CashService` para el indicador de turno
   *  de caja de la barra superior de la terminal. */
  readonly cashIsOpen = computed(() => this.cash.isOpen());
  readonly cashShift = computed(() => this.cash.shift());

  /** Estado del stream en tiempo real, para el punto de conexión de la barra
   *  superior — mismo signal que ya decide el ritmo de sondeo de respaldo. */
  readonly realtimeStatus = computed(() => this.realtime.status());

  /** Cuenta de la sesión de la mesa seleccionada (total + desglose por comensal). */
  readonly sessionBill = signal<SessionBill | null>(null);
  readonly billLoading = signal(false);
  /**
   * La mesa tiene consumo pero no hay sesión activa de la que colgar la cuenta.
   *
   * Es un descuadre: sin esto el panel decía "Selecciona una mesa con consumo"
   * —que es falso— y el cajero se quedaba sin saber por qué no puede cobrar.
   */
  readonly billOrphan = signal(false);
  /**
   * La cuenta cambió en el servidor y lo que se ve está desactualizado.
   *
   * **Solo marca, nunca recarga.** `SessionBillPanelComponent` resetea el método
   * de pago y el efectivo recibido cada vez que cambia la identidad del objeto
   * `bill`, así que recargar al recibir el evento le borraría al cajero lo que
   * está tecleando —justo cuando entra un pedido nuevo, que es cuando más ocupado
   * está—. La recarga la decide él con el botón "Actualizar".
   */
  readonly billStale = signal(false);

  /** Secuencia de la última consulta de la cuenta: una respuesta (o error) de
   *  una consulta anterior, resuelta fuera de orden, no debe pisar el estado
   *  (`sessionBill`/`error`/`billOrphan`) que ya dejó una consulta más
   *  reciente (mismo patrón que `draftPreviewSeq`). */
  private sessionBillSeq = 0;

  /**
   * Carga la cuenta de la mesa seleccionada.
   *
   * La unidad de cobro ya no es el pedido sino la **sesión de mesa**: cerrarla
   * cobra todos sus pedidos, cierra a los comensales y libera la mesa en una
   * sola operación, en vez del antiguo `block` → `pay` → `release` por orden.
   */
  async loadSessionBill(tableId: string | null): Promise<void> {
    const seq = ++this.sessionBillSeq;
    this.billStale.set(false);
    if (!tableId) {
      this.sessionBill.set(null);
      this.billOrphan.set(false);
      return;
    }
    this.billLoading.set(true);
    try {
      // `activeSessionId` ya viene poblado por `reloadOrders()` (parte de la
      // misma respuesta agregada de `TableService.getTableDetail`) -- ya no
      // hace falta pedir `/table-sessions` sin filtro para buscarla acá.
      const sessionId = this.activeSessionId();
      // Spec 156 (D5 de research.md): acota el preview al subconjunto que el
      // cajero tenga seleccionado -- `undefined` (selección = "todos") deja
      // el comportamiento actual sin cambios.
      const bill = sessionId
        ? await this.tableSessions.bill(sessionId, this.chargeOrderIdsParam())
        : null;
      if (seq !== this.sessionBillSeq) return;
      this.sessionBill.set(bill);
      // Una carga exitosa invalida cualquier error previo (p. ej. el 409
      // transitorio de `_resolve_orders_to_charge`); si no se limpia acá, el
      // banner queda pegado aunque la selección ya se haya autocorregido.
      this.error.set(null);
      // Sin sesión pero con pedidos vivos SIN PAGAR: la mesa no se puede
      // cobrar y hay que decirlo, no dejar el panel como si estuviera vacía.
      // Spec 029 hotfix: antes contaba cualquier pedido no terminal, sin
      // mirar `paid` — un pedido QR/mostrador Pagado nunca llega a
      // `status === 'pagada'` (research.md D2), así que se marcaba huérfano
      // aunque ya estuviera resuelto.
      this.billOrphan.set(!sessionId && this.tableOrders(tableId).some((o) => !o.paid));
    } catch (err) {
      if (seq !== this.sessionBillSeq) return;
      this.sessionBill.set(null);
      // Spec 156 (bugfix A-156): antes fijo en `false` sin condición -- un
      // error transitorio (p. ej. el 409 de `_resolve_orders_to_charge` en
      // la carrera de `onCharged`) tapaba un huérfano real y mostraba
      // "Selecciona una mesa con consumo." aunque la mesa sí tuviera consumo
      // sin cobrar. Mismo criterio que la rama de éxito (arriba): huérfano
      // si hay algún pedido vivo de la mesa sin pagar.
      this.billOrphan.set(!!tableId && this.tableOrders(tableId).some((o) => !o.paid));
      this.error.set(this.tableSessions.extractError(err, 'No se pudo cargar la cuenta.'));
    } finally {
      if (seq === this.sessionBillSeq) this.billLoading.set(false);
    }
  }

  // ─── Preview autoritativo del cobro (spec 073) ────────────────────────────────

  /**
   * Desglose autoritativo del cobro del pedido seleccionado — `{subtotal,
   * discount, delivery_fee, total}` calculado por el backend
   * (`GET /orders/{id}/checkout-preview`), **nunca** por el navegador (spec 063,
   * FR-023). Es lo que `PosCheckoutPanelComponent` muestra y valida en la rama
   * de cobro de mostrador (mesa individual, para llevar, domicilio), en lugar
   * de `totals()`.
   *
   * Mismo molde exacto que `sessionBill`/`billLoading`/`billStale`: señal
   * resultado + señal loading + señal stale que **solo se marca, nunca se
   * recarga sola** (misma razón que `billStale`: `PaymentInputComponent`
   * resetea el efectivo tecleado al cambiar el total, y recargar al recibir el
   * evento le borraría al cajero lo que está escribiendo). La recarga la
   * decide el flujo del panel, no un evento.
   */
  readonly checkoutPreview = signal<CheckoutPreview | null>(null);
  readonly checkoutPreviewLoading = signal(false);
  readonly checkoutPreviewStale = signal(false);

  /**
   * Carga (o recarga) el preview del cobro de un pedido ya creado. `null`
   * limpia el preview (sin pedido seleccionado). Un fallo deja
   * `checkoutPreview()` en `null` y expone el error — el panel de cobro no
   * permite cobrar contra un total no verificado (FR-007a, Edge Case "Sin
   * conexión al consultar el total del cobro").
   */
  /**
   * spec 089 (A-96, contracts/pos-total-immediate.md): cifra **estimada** que el panel de cobro
   * muestra al instante mientras el servidor confirma un cambio en la orden (agregar o quitar un
   * producto): último total confirmado ± las líneas tocadas. `null` = no hay estimación, la cifra
   * visible es la confirmada. **Mientras haya estimado, Cobrar queda deshabilitado**: solo la cifra
   * que confirmó el servidor se cobra (nunca un importe que el cajero no vio).
   */
  readonly checkoutPreviewEstimate = signal<{ subtotal: number; total: number } | null>(null);

  /** Publica el estimado `confirmado + delta` (síncrono). No hace nada sin un total confirmado. */
  private publishEstimate(delta: number): void {
    const confirmed = this.checkoutPreview();
    if (!confirmed) return;
    this.checkoutPreviewEstimate.set({
      subtotal: Math.max(0, Number(confirmed.subtotal) + delta),
      total: Math.max(0, Number(confirmed.total) + delta),
    });
  }

  /**
   * Cierra el estimado con la cifra del servidor: pide el preview real y limpia el estimado
   * **siempre** (éxito, fallo o servidor sin respuesta), de modo que nunca quede un importe
   * fantasma. Si el preview falla, `loadCheckoutPreview` deja `checkoutPreview = null` y el panel
   * vuelve a "Calculando el total…" con Cobrar deshabilitado (FR-031).
   */
  private async settleEstimate(orderId: string | null): Promise<void> {
    try {
      await this.loadCheckoutPreview(orderId);
    } finally {
      this.checkoutPreviewEstimate.set(null);
    }
  }

  async loadCheckoutPreview(orderId: string | null): Promise<void> {
    this.checkoutPreviewStale.set(false);
    if (!orderId) {
      this.checkoutPreview.set(null);
      return;
    }
    this.checkoutPreviewLoading.set(true);
    try {
      this.checkoutPreview.set(await this.api.checkoutPreview(orderId));
    } catch (err) {
      this.checkoutPreview.set(null);
      this.error.set(this.api.extractError(err, 'No se pudo calcular el total del cobro.'));
    } finally {
      this.checkoutPreviewLoading.set(false);
    }
  }

  // ─── Preview del borrador de orden manual (spec 073, US5) ─────────────────────

  /**
   * Desglose del **conjunto vigente** de una orden manual — `{subtotal,
   * discount, delivery_fee, total}` que aplicaría a los ítems ya guardados del
   * pedido seleccionado (sin anular, sin combos) más el borrador que el cajero
   * viene armando (`POST /orders/draft-preview`), sin crear ningún pedido.
   * Se recalcula en cada cambio del borrador o de los ítems guardados
   * (FR-013; spec 087 FR-016/D13 — antes cubría solo el borrador, así que al
   * guardar el total caía al subtotal local, sin promociones). Los combos
   * quedan fuera del endpoint: la pantalla los suma aparte (`combosSubtotal`).
   *
   * A diferencia del panel de cobro (FR-007a), si esto falla la pantalla NO se
   * bloquea: muestra el subtotal local con un aviso (`draftPreviewError`) y deja
   * confirmar el pedido igual (FR-015) — aquí no hay dinero comprometiéndose.
   */
  readonly draftPreview = signal<CheckoutPreview | null>(null);
  readonly draftPreviewLoading = signal(false);
  readonly draftPreviewError = signal(false);

  /** Cuerpo de `POST /orders/draft-preview` armado desde el borrador actual —
   *  las mismas líneas que `createManualOrderFromDraft()` mandaría al crear. */
  private draftPreviewPayload(): DraftPreviewPayload {
    // spec 087, FR-016: primero lo ya guardado (vigente = no anulado y sin
    // combo), luego el borrador — el backend reevalúa las promociones sobre el
    // conjunto completo (una promoción `min_qty` depende de la cantidad conjunta).
    const guardados = (this.selectedOrder()?.items ?? [])
      .filter((i) => i.estado_cocina !== 'cancelado' && !i.combo_id)
      .map((i) => ({
        product_variant_id: i.product_variant_id,
        quantity: i.quantity,
        options: (i.options ?? []).map((o) => ({
          option_id: o.option_id,
          quantity: o.quantity ?? 1,
        })),
      }));
    const borrador = this.draftLines()
      .filter((l) => l.kind === 'product')
      .map((l) => ({
        product_variant_id: l.variant.id,
        quantity: l.quantity,
        options: l.options.map((c) => ({ option_id: c.option.id, quantity: c.quantity })),
      }));
    const items = [...guardados, ...borrador];
    return {
      items,
      delivery_fee: this.orderTypeTab() === 'domicilios' ? (this.deliveryFee() ?? null) : null,
    };
  }

  /** Secuencia de la última consulta del desglose: una respuesta (o error) de
   *  una consulta anterior no debe pisar a la más reciente (spec 087, D13). */
  private draftPreviewSeq = 0;

  async loadDraftPreview(): Promise<void> {
    const seq = ++this.draftPreviewSeq;
    const payload = this.draftPreviewPayload();
    if (payload.items.length === 0) {
      // Ningún ítem vigente: total $0, y una respuesta pendiente no reaparece.
      this.draftPreview.set(null);
      this.draftPreviewError.set(false);
      this.draftPreviewLoading.set(false);
      return;
    }
    this.draftPreviewLoading.set(true);
    this.draftPreviewError.set(false);
    try {
      const result = await this.api.draftPreview(payload);
      if (seq === this.draftPreviewSeq) this.draftPreview.set(result);
    } catch {
      // FR-015: sin descuento verificado, pero NO se bloquea la pantalla.
      if (seq === this.draftPreviewSeq) {
        this.draftPreview.set(null);
        this.draftPreviewError.set(true);
      }
    } finally {
      if (seq === this.draftPreviewSeq) this.draftPreviewLoading.set(false);
    }
  }

  /**
   * Tras cobrar: arma las facturas y refresca todo.
   *
   * A pedido del usuario: ya no suelta la mesa seleccionada — cobrar no debe
   * expulsar al cajero de vuelta a la grilla de la Terminal; se queda en la
   * misma mesa (con el estado ya actualizado por `reload()`: liberada si no
   * quedaba nada más por cobrar, o con el resto de sus pedidos si la mesa
   * tenía varios en paralelo, A-138). Solo se limpia la selección por
   * completo cuando el pedido cobrado no tenía mesa (mostrador/domicilio/
   * para llevar), donde no hay ninguna página de detalle de mesa en la que
   * quedarse.
   */
  async onCharged(closed: CloseSessionResponse): Promise<void> {
    // Spec 156 (bugfix A-156): limpia la selección de cobro parcial ANTES de
    // cualquier `await` -- si no, un `loadSessionBill` disparado por el
    // refresco de abajo puede leer todavía el pedido recién cobrado en
    // `selectedChargeOrderIds` (el efecto de reset, más arriba en el
    // constructor, solo corre cuando `chargeableOrderIds()` cambia de valor,
    // es decir, después de que `orders()` se recargue) y el backend lo
    // rechaza con 409 (`_resolve_orders_to_charge`, ya no es facturable) --
    // el cajero veía "Algunos pedidos seleccionados no se pueden cobrar."/
    // "Selecciona una mesa con consumo." sin que hubiera ningún problema
    // real.
    this.selectedChargeOrderIds.set(new Set());
    const total = Number(this.sessionBill()?.total ?? 0);
    this.lastSale.set({ total, customer: this.customerName() || 'Mesa' });
    this.successOpen.set(true);
    this.sessionBill.set(null);
    const tableId = this.selectedTableId();
    // Spec 147 ciclo 2 (bugfix): con `keepTableOpen`, cobrar ya no cierra la
    // sesión -- la mesa se queda seleccionada y "Liberar Mesa" (footer de
    // `pos-checkout-panel.component.ts`) depende de `sessionBill()`.
    // `reload()` (más abajo) ya refresca `sessionBill` por su cuenta, DESPUÉS
    // de recargar `orders()` -- spec 156 (bugfix A-156): llamar aquí también
    // a `loadSessionBill` en paralelo era redundante y competía con esa
    // secuencia; si este round-trip resolvía primero, `chargeOrderIdsParam()`
    // todavía apuntaba al pedido recién cobrado (ver el `set` de arriba).
    await Promise.all([this.loadReceipts(closed), this.reload()]);
    // Reporte del usuario: sin esto, "Cuenta de la mesa" se veía en blanco
    // (sin el bloque "Pagado") hasta recargar la página a mano --
    // `prefetchPaidOrderSales()` solo se llama desde `selectTable()`, y el
    // pedido recién cobrado no estaba `paid` la última vez que se seleccionó
    // la mesa, así que nunca se intentó traer su venta.
    if (tableId) this.prefetchPaidOrderSales(tableId);
    // No se toca `selectedOrderId`: si el pedido seleccionado seguía
    // existiendo tras el cierre (p. ej. la mesa tenía otro pedido en
    // paralelo sin incluir en este cobro, A-138), `selectedOrder()` lo sigue
    // resolviendo tal cual; si ya no existe (se cobró y la sesión se
    // cerró), `selectedOrder()` cae a `null` por su cuenta y
    // `centralState()` decide solo, por `tableOrders(tableId)`, si queda
    // algo que mostrar o si la mesa pasa a verse libre.
    if (!tableId) this.cancelSelection();
  }

  /**
   * El POST de cobro (`/charge`/`/close`) mismo devolvió el 409 de
   * `_resolve_orders_to_charge` ("Algunos pedidos seleccionados no se pueden
   * cobrar.") -- la misma carrera de `onCharged` arriba, pero esta vez el
   * cobro nunca llegó a completarse, así que `onCharged()` nunca se dispara
   * y `reload()` tampoco. `SessionBillPanelComponent` solo limpia su propio
   * banner de error cuando `[bill]` recibe una referencia nueva (su
   * `ngOnChanges`), así que sin este refresco explícito el banner queda
   * pegado para siempre, aunque la selección en sí ya esté resuelta.
   */
  async onChargeBlocked(): Promise<void> {
    this.selectedChargeOrderIds.set(new Set());
    await this.reload();
  }

  /**
   * Trae las ventas recién emitidas para poder imprimirlas.
   *
   * Un fallo aquí **no invalida el cobro** —ya está registrado—: solo deja el
   * diálogo sin botón de imprimir. Desde Ventas se puede reimprimir después.
   */
  private async loadReceipts(closed: CloseSessionResponse): Promise<void> {
    this.lastReceipts.set([]);
    try {
      const sales = await Promise.all(closed.sale_ids.map((id) => this.sales.get(id)));
      this.lastReceipts.set(sales.map((sale) => saleToReceipt(sale, this.receiptContext())));
    } catch {
      this.toast.error('El cobro se registró, pero no se pudo preparar la factura.');
    }
  }

  private receiptContext(): ReceiptContext {
    return {
      businessName: this.tenantInfo.businessName(),
      logoUrl: this.tenantInfo.logoUrl(),
      message: this.tenantInfo.receiptMessage(),
    };
  }

  closeSuccess(): void {
    this.successOpen.set(false);
  }

  /**
   * Cobra y factura un pedido de mostrador (feature 028, T024/T025). A
   * diferencia de `SessionBillPanelComponent.charge()` (que cierra la
   * **sesión de mesa** completa, unified/split), esto paga **un pedido** —
   * el que crea `createManualOrderFromDraft()` — con
   * `POST /orders/{id}/checkout-and-send`.
   *
   * `version` viaja siempre: es el backstop del backend contra doble clic si
   * el guardado del botón deshabilitado fallara por lo que sea.
   *
   * Historia "envío a cocina opcional al cobrar": este endpoint nunca envía a
   * cocina por sí solo -- eso ya era manual (`sendToKitchen`) de todos modos.
   * `sendToKitchen` (parámetro) deja que el cajero lo pida en el mismo paso:
   * si es `true` y el cobro tuvo éxito, se encadena una llamada a
   * `this.sendToKitchen(order.id)` justo después.
   */
  async checkoutAndSend(payments: PaymentLine[], sendToKitchen = false): Promise<boolean> {
    const order = this.selectedOrder();
    const shiftId = this.cashShiftId();
    if (!order || !shiftId) {
      this.error.set('No hay un turno de caja abierto.');
      return false;
    }
    this.checkoutSubmitting.set(true);
    this.error.set(null);
    try {
      // Spec 029, Historia 2: sin descuento manual — `discount` ni se envía,
      // el backend lo exige en 0 (`CheckoutAndSendIn.discount`, `le=0`).
      const sale = await this.api.checkoutAndSend(order.id, {
        version: order.version ?? 0,
        cash_shift_id: shiftId,
        payments,
        billing_customer_name: this.billingCustomerName().trim() || 'Consumidor Final',
        origin_client_id: this.realtime.clientId,
      });
      this.lastSale.set({ total: Number(sale.total), customer: sale.customer_name || 'Mostrador' });
      this.lastReceipts.set([saleToReceipt(sale, this.receiptContext())]);
      this.checkoutSaleByOrderId.update((m) => ({ ...m, [order.id]: sale }));
      this.successOpen.set(true);
      // Bugfix A-156 (mismo patrón que `onCharged`/`splitOrder`/`moveItem`/
      // `splitItemToNewOrder`/`settlePendingBalance`): el pedido recién
      // cobrado puede seguir en `selectedChargeOrderIds` -- si el `reload()`
      // de abajo dispara `loadSessionBill()` con ese id todavía seleccionado,
      // el backend lo rechaza (ya tiene una `Sale`) con 409 ("Algunos
      // pedidos seleccionados no se pueden cobrar.") aunque el cobro ya
      // haya sido exitoso.
      this.selectedChargeOrderIds.set(new Set());
      // Spec 125 (FR-001): el modal de éxito que se abre arriba ya es la única
      // confirmación — este toast duplicaba el mismo aviso.
      await this.reload();
      // A pedido del usuario: cobrar un pedido de una mesa ya no suelta la
      // selección por completo -- el cajero se queda en esa misma mesa y en
      // ese mismo pedido, ahora visto con el estado actualizado (Pagado);
      // si la mesa tenía otros pedidos en paralelo (A-138), siguen ahí para
      // cobrarlos sin tener que volver a buscar la mesa en la grilla. Un
      // pedido sin mesa (mostrador/domicilio/para llevar) sí suelta la
      // selección por completo, como antes: no hay ninguna página de
      // detalle de mesa en la que quedarse.
      if (!order.dining_table_id) this.cancelSelection();
      if (sendToKitchen) await this.sendToKitchen(order.id);
      return true;
    } catch (err) {
      // Spec 125 (FR-008): un solo mensaje de error — antes también disparaba
      // un toast con el mismo texto que ya muestra el panel (`store.error()`).
      this.error.set(this.api.extractError(err, 'No se pudo cobrar el pedido.'));
      return false;
    } finally {
      this.checkoutSubmitting.set(false);
    }
  }

  /**
   * Rechaza el pedido seleccionado en vez de cobrarlo (spec 029, hotfix #4):
   * no genera venta ni movimiento de caja — `checkout.cancel_order` en el
   * backend, que ya garantiza eso por diseño y ahora además rechaza con 409
   * si el pedido ya tiene una `Sale` asociada. Mismo patrón de confirmación
   * con motivo fijo que `voidPersistedItem`/`voidPersistedCombo`.
   */
  async rejectOrder(): Promise<void> {
    const order = this.selectedOrder();
    if (!order) return;
    const ok = await this.confirm.ask({
      title: 'Rechazar pedido',
      message: '¿Rechazar este pedido? No se registrará venta ni movimiento de caja.',
      confirmText: 'Rechazar',
    });
    if (!ok) return;
    this.submitting.set(true);
    try {
      await this.api.cancelOrder(order.id, 'Rechazado desde terminal');
      this.selectedOrderId.set(null);
      await this.reload();
    } catch (err) {
      this.toast.error(this.api.extractError(err, 'No se pudo rechazar el pedido.'));
    } finally {
      this.submitting.set(false);
    }
  }

  /**
   * A pedido del usuario: "Recibe" el pedido QR apenas llega (`pendiente` →
   * `confirmado`), idempotente -- informativo, no toca cocina ni pago. Paso
   * previo a `deliverOrder`. Distinto del `confirmOrder` de
   * `DiningSessionService` (descuenta inventario, exige un pago ya
   * confirmado) -- este llama a `receiveOrder`, su propio endpoint.
   */
  async receiveOrder(orderId?: string): Promise<void> {
    const order = orderId ? this.orders().find((o) => o.id === orderId) : this.selectedOrder();
    if (!order) return;
    this.submitting.set(true);
    try {
      await this.api.receiveOrder(order.id);
      await this.reload();
    } catch (err) {
      this.toast.error(this.api.extractError(err, 'No se pudo recibir el pedido.'));
    } finally {
      this.submitting.set(false);
    }
  }

  /**
   * Spec 147 (FR-001/FR-002/FR-002a/FR-011): entrega el pedido completo con
   * una sola acción, idempotente -- reemplaza `acceptOrderForKitchen`
   * ("aceptar sin cobrar") y el "marcar listo" por ítem/línea, retirados
   * junto con sus endpoints. No toca `payment_status`: cobrar y entregar son
   * ejes independientes.
   */
  async deliverOrder(orderId?: string): Promise<void> {
    const order = orderId ? this.orders().find((o) => o.id === orderId) : this.selectedOrder();
    if (!order) return;
    this.submitting.set(true);
    try {
      await this.api.deliverOrder(order.id);
      await this.reload();
    } catch (err) {
      this.toast.error(this.api.extractError(err, 'No se pudo entregar el pedido.'));
    } finally {
      this.submitting.set(false);
    }
  }

  /**
   * Spec 150 (FR-001/FR-003/FR-004/FR-007): envía un pedido confirmado y
   * pagado a la cola de preparación de cocina. `ALREADY_IN_KITCHEN` (409 —
   * doble clic o reintento de red sobre un pedido que ya quedó en la cola,
   * clarificación 2 de spec.md) se maneja en silencio: solo refresca, sin
   * `toast.error`, porque el pedido ya está correctamente en la cola.
   * Cualquier otro error sí muestra el toast, mismo molde que `deliverOrder`.
   */
  async sendToKitchen(orderId?: string): Promise<void> {
    const order = orderId ? this.orders().find((o) => o.id === orderId) : this.selectedOrder();
    if (!order) return;
    this.submitting.set(true);
    try {
      await this.api.sendToKitchen(order.id);
      await this.reload();
    } catch (err) {
      const body =
        err instanceof HttpErrorResponse ? (err.error as { error?: { code?: string } }) : null;
      if (body?.error?.code === 'ALREADY_IN_KITCHEN') {
        await this.reload();
        return;
      }
      this.toast.error(this.api.extractError(err, 'No se pudo enviar el pedido a cocina.'));
    } finally {
      this.submitting.set(false);
    }
  }

  /**
   * Libera una mesa ya cobrada por completo, sin cobrar nada (feature 028,
   * T034/T035) — reemplaza tener que pasar por "Cobrar y cerrar mesa" en una
   * mesa que ya no debe nada, que era justo el botón que fallaba con un error
   * en una orden QR ya pagada (el bug de origen de esta pantalla).
   */
  async releaseTable(): Promise<void> {
    const bill = this.sessionBill();
    if (!bill) return;
    const ok = await this.confirm.ask({
      title: 'Liberar mesa',
      message: '¿Liberar esta mesa? Se cerrará la sesión actual.',
      confirmText: 'Liberar',
      tone: 'danger',
    });
    if (!ok) return;
    this.submitting.set(true);
    try {
      await this.tableSessions.release(bill.table_session_id);
      this.toast.success('Mesa liberada');
      await this.reload();
      this.cancelSelection();
    } catch (err) {
      // Spec 147 (FR-017/SC-004): si el 409 trae la lista de órdenes
      // abiertas, se nombran una por una -- el cajero no tiene que ir a
      // buscarlas aparte para saber qué cobrar o cancelar.
      const blocked = this.tableSessions.releaseBlocked(err);
      if (blocked) {
        const detalle = blocked.orders
          .map((o) => `#${o.id.slice(-6).toUpperCase()} (${o.status}/${o.payment_status})`)
          .join(', ');
        this.toast.error(`${blocked.error}: ${detalle}`);
      } else {
        this.toast.error(this.tableSessions.extractError(err, 'No se pudo liberar la mesa.'));
      }
    } finally {
      this.submitting.set(false);
    }
  }

  /**
   * Imprime la factura. Sin argumento salen todas; con índice, solo la de ese
   * comensal — que es como se pide en el mostrador cuando la cuenta va dividida.
   */
  printReceipt(index?: number): void {
    const todas = this.lastReceipts();
    const receipts = index == null ? todas : todas.slice(index, index + 1);
    if (receipts.length === 0) return;
    printReceiptHtml(
      buildReceiptHtml(receipts, {
        paperWidthMm: this.printer.paperWidthMm(),
        timezone: this.tenantInfo.timezone(),
      }),
    );
  }

  /** "Mesa 4", para el encabezado del ticket de pre-cuenta y de la factura. */
  private tableLabel(): string {
    const t = this.selectedTable();
    return t ? `Mesa ${t.number}${t.name ? ' · ' + t.name : ''}` : '';
  }

  /**
   * Resuelve la venta ya facturada de un pedido, sea de origen QR o de
   * mostrador (feature 028, T033; FR-012 — "cualquier orden que ya tenga un
   * documento de venta emitido", sin importar quién la cobró ni en qué
   * pestaña). Primero mira la caché local (`checkoutSaleByOrderId`, la venta
   * que esta misma pantalla acaba de cobrar) para no golpear la red de
   * inmediato después de cobrar; si no está ahí —pedido QR, recarga de
   * página, u otra caja— la busca en el backend
   * (`DiningSessionService.findSaleForOrder`, que resuelve `order_id` →
   * factura → venta completa). Separado de `printOrderInvoice` para poder
   * probar esta parte (caché/red/errores) sin disparar el mecanismo real de
   * impresión (iframe + `window.print`), que ningún test de esta pantalla
   * ejercita de punta a punta.
   */
  async resolveSaleForOrder(orderId: string): Promise<Sale | null> {
    const cached = this.checkoutSaleByOrderId()[orderId];
    if (cached) return cached;
    try {
      const found = await this.api.findSaleForOrder(orderId);
      if (!found) {
        this.toast.error('Este pedido todavía no tiene una factura emitida.');
        return null;
      }
      this.checkoutSaleByOrderId.update((m) => ({ ...m, [orderId]: found }));
      return found;
    } catch (err) {
      this.toast.error(this.api.extractError(err, 'No se pudo buscar la factura.'));
      return null;
    }
  }

  /** Reimprime la factura de un pedido ya facturado (feature 028, T033) —
   *  ver `resolveSaleForOrder` para cómo se consigue la venta. */
  async printOrderInvoice(orderId: string): Promise<void> {
    const sale = await this.resolveSaleForOrder(orderId);
    if (!sale) return;
    printReceiptHtml(
      buildReceiptHtml([saleToReceipt(sale, this.receiptContext())], {
        paperWidthMm: this.printer.paperWidthMm(),
        timezone: this.tenantInfo.timezone(),
      }),
    );
  }

  // ─── Helpers ─────────────────────────────────────────────────────────────────
  fmt(n: number): string {
    return formatMoney(n);
  }

  /** Spec 125 (FR-002): nombre(s) del/los método(s) de pago de un recibo, para
   * el modal "Pago registrado" — varios métodos (cobro mixto, spec 112) se
   * muestran unidos con " + ". */
  paymentMethodLabel(receipt: ReceiptData): string {
    return receipt.payments.map((p) => p.name).join(' + ');
  }

  private orderSubtotal(o: DiningOrder): number {
    const lk = this.lookup();
    const items = (o.items ?? []).filter((i) => i.estado_cocina !== 'cancelado');
    const plain = items.filter((i) => !i.combo_id);
    // spec 078 (US1, research.md D1 riesgo 3): cuando el backend persiste el
    // total de línea post-descuento (`discounted_line_total`), es la cifra
    // autoritativa — usarla evita perder céntimos frente a
    // `discounted_unit_price * quantity` en líneas con descuento y `quantity > 1`.
    // Sin ese campo (pedido histórico, o sin promoción), se cae al cálculo de
    // siempre, así que no cambia el total de ninguna tarjeta que hoy pase por aquí.
    let total = plain.reduce((s, i) => s + this.itemLineTotal(i), 0);
    // spec 063: `combo_id` histórico — los componentes se cobran a su precio.
    for (const it of items.filter((i) => i.combo_id)) {
      total += lineTotalGross(it);
    }
    return total;
  }

  private elapsedLabel(ts: number | null): string {
    if (!ts) return '—';
    const m = Math.floor((Date.now() - ts) / 60000);
    if (m < 1) return 'ahora';
    if (m < 60) return `${m} min`;
    return `${Math.floor(m / 60)}h ${m % 60}m`;
  }

  /** Mismo dato que `elapsedLabel()`, con el prefijo "Hace" que usa el
   *  mockup de referencia -- "Sin comanda" cuando la mesa no tiene ningún
   *  pedido, en vez de un guion suelto. */
  private sinceLabel(ts: number | null): string {
    if (!ts) return 'Sin comanda';
    const e = this.elapsedLabel(ts);
    return e === 'ahora' ? 'Hace un momento' : `Hace ${e}`;
  }

  setTableStatus(id: string, status: TableStatus): Promise<boolean> {
    return this.tableService.setStatus(id, status);
  }
}
