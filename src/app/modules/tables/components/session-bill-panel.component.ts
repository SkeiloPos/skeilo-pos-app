import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  SimpleChanges,
  Output,
  computed,
  inject,
  signal,
} from '@angular/core';
import {
  CloseSessionPayload,
  CloseSessionResponse,
  PaymentLine,
  SessionBill,
} from '../interfaces/dining.interface';
import { formatMoney } from '../../../shared/money';
import { PaymentMethodCheckoutOption } from '../../sales/interfaces/sales.interface';
import { TableSessionService } from '../services/table-session.service';
import { PaymentInputComponent } from './payment-input.component';
import { BillSummaryComponent } from './bill-summary.component';
import {
  PaymentDraft,
  emptyPaymentDraft,
  paymentIssue,
  paymentLines,
} from '../services/payment-draft.util';
import { ToastService } from '../../../shared/molecules/feedback/toast.service';
import { RealtimeService } from '../../../core/realtime/realtime.service';
import { PlanSummaryService } from '../../plan/services/plan-summary.service';
import { CheckboxComponent } from '../../../shared/atoms/checkbox/checkbox.component';
import { FormsModule } from '@angular/forms';
import { ButtonComponent } from '../../../shared/atoms/button/button.component';
import { TagComponent, TagSeverity } from '../../../shared/atoms/tag/tag.component';

/** Ver `PosTerminalStore.orderStatuses` -- forma mínima que este panel
 *  necesita de cada pedido de la cuenta activa, sin acoplarse al store. */
export interface OrderStatusEntry {
  id: string;
  label: string;
  statusLabel: string;
  statusSeverity: TagSeverity;
  /** Crudo ('PAID'|'UNPAID'), para decidir si el bloque de cobro se muestra
   *  -- ver uso debajo, junto a "Subtotal mesa"/"Total a cobrar". */
  paymentStatus?: string;
  paymentStatusLabel?: string;
  paymentStatusSeverity?: TagSeverity;
}

/**
 * Cuenta de la mesa y cobro.
 *
 * El desglose por comensal es exacto porque la asignación vive en cada ítem
 * (`order_items.participant_id`), no en el pedido: un pedido que mezcle
 * personas se reparte igualmente bien.
 */
@Component({
  selector: 'app-session-bill-panel',
  standalone: true,
  imports: [
    PaymentInputComponent,
    BillSummaryComponent,
    CheckboxComponent,
    FormsModule,
    ButtonComponent,
    TagComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col h-full">
      @if (showTitle) {
        <h2
          class="mb-4"
          style="font-family:Sora,ui-sans-serif,system-ui,sans-serif;font-size:18px;font-weight:700;color:var(--terminal-color-text-primary,#111827)"
        >
          Cuenta de la mesa
        </h2>
      }

      @if (orderStatuses.length > 0) {
        <!-- A pedido del usuario: estado de cada pedido de la cuenta,
             debajo del título -- con 2+ pedidos (mesa con varias pestañas
             "Pedido N"), una fila por cada uno; con uno solo, la misma fila
             sin que aporte nada repetir el número. -->
        <ul
          class="mb-4 text-sm flex flex-col gap-1.5"
          style="color:var(--terminal-color-text-secondary,#6b7280)"
        >
          @for (os of orderStatuses; track os.id) {
            <li class="flex items-center justify-between gap-2">
              <span>{{ os.label }}</span>
              <span class="flex items-center gap-1.5">
                <app-tag [label]="os.statusLabel" [severity]="os.statusSeverity" />
                @if (os.paymentStatusLabel && os.paymentStatusSeverity) {
                  <app-tag [label]="os.paymentStatusLabel" [severity]="os.paymentStatusSeverity" />
                }
              </span>
            </li>
          }
        </ul>
      }

      @if (
        (selectedOrderTotal !== null && !chargeOrderIds?.length) || tableSubtotalAllOrders !== null
      ) {
        <!-- Heurísticas Nielsen #6/#8: antes estas dos cifras de solo lectura
             vivían en dos cajas separadas con el mismo fondo gris que el
             bloque de "Total a cobrar" de más abajo -- competían visualmente
             con el único número accionable del panel. Agrupadas aquí, sin
             caja de fondo, se leen como contexto ("cuánto hay en la mesa"),
             no como otro total a tener en cuenta. -->
        <div
          class="mb-3 pb-3 border-b space-y-1.5"
          style="border-color:var(--terminal-color-border,#e5e7eb)"
        >
          @if (selectedOrderTotal !== null && !chargeOrderIds?.length) {
            <!-- A pedido del usuario: al navegar entre pestañas "Pedido N" (a
                 la izquierda), este total acompaña -- antes solo se veía el
                 de toda la mesa, sin pista de cuánto sumaba el pedido
                 enfocado.
                 Bugfix: con chargeOrderIds acotado a un único pedido, el
                 bloque de abajo ("Subtotal de este cobro"/"Total") ya muestra
                 ese mismo pedido -- repetirlo aquí arriba era el mismo número
                 tres veces en pantalla. Esta fila solo aporta algo cuando se
                 está cobrando la mesa entera (chargeOrderIds vacío) y el
                 cajero tiene otra pestaña enfocada para mirar su detalle. -->
          }
        </div>
      }

      @if (paidSummary; as pagado) {
        <!-- Bugfix reportado sobre spec 049: la mesa puede tener pedidos ya
             cobrados (p. ej. mostrador pagado por adelantado) que el total
             de abajo no incluye a propósito (evita cobrar dos veces) -- este
             bloque se ve incluso sin bill (mesa ya toda pagada, nada
             pendiente que desglosar). -->
        <div class="mb-3 pb-3 space-y-1">
          <p
            class="text-sm font-semibold uppercase tracking-wide"
            style="color:var(--terminal-color-text-muted,#6b7280)"
          >
            Pagado
          </p>
          <!-- A pedido del usuario: jerarquía de menor a mayor -- Subtotal y el
               desglose por método (detalle, tamaño chico) primero, "Total
               pagado" (el número que de verdad importa) al final, grande y en
               negrita. Antes "Total pagado" quedaba a la mitad, más grande que
               todo lo de abajo, rompiendo la progresión.
               spec 115 (A-132): sin la fila "Descuento" -- "Subtotal" ya se muestra neto, igual
               que A-125/A-127/A-131. -->
          <div
            class="flex justify-between items-center text-sm"
            style="color:var(--terminal-color-text-secondary,#6b7280)"
          >
            <span>Subtotal</span>
            <span
              class="font-mono font-medium tabular-nums"
              style="color:var(--terminal-color-text-primary,#111827)"
              >{{ fmt(pagado.subtotal - pagado.discount) }}</span
            >
          </div>
          @if (paidPaymentMethods && paidPaymentMethods.length > 0) {
            <div class="space-y-0.5">
              @for (metodo of paidPaymentMethods; track metodo.name) {
                <div
                  class="flex items-center justify-between text-sm"
                  style="color:var(--terminal-color-text-secondary,#6b7280)"
                >
                  <span>{{ metodo.name }}</span>
                  <span
                    class="font-mono tabular-nums"
                    style="color:var(--terminal-color-text-primary,#111827)"
                    >{{ fmt(metodo.amount) }}</span
                  >
                </div>
              }
            </div>
          }
          <div
            class="flex justify-between items-baseline border-t mt-0.5 pt-1.5"
            style="border-color:var(--terminal-color-border,#e5e7eb)"
          >
            <span
              class="font-bold tracking-tight text-sm"
              style="color:var(--terminal-color-text-primary,#111827)"
              >Total pagado</span
            >
            <span
              class="font-mono font-bold tabular-nums tracking-tight leading-none text-[24px]"
              style="color:var(--terminal-color-text-primary,#111827)"
              >{{ fmt(pagado.total) }}</span
            >
          </div>
        </div>
      }

      @if (!bill) {
        @if (orphan) {
          <div
            class="rounded-[8px] border px-3 py-3 space-y-1"
            style="background:var(--terminal-color-warning-soft,#fffbeb);border-color:var(--terminal-color-warning-soft,#fde68a)"
          >
            <p
              class="text-[14px] font-semibold"
              style="color:var(--terminal-color-warning,#92400e)"
            >
              No se puede cobrar esta mesa
            </p>
            <p class="text-sm" style="color:var(--terminal-color-warning,#b45309)">
              Tiene pedidos sin cobrar, pero su sesión está cerrada. Avisa al administrador.
            </p>
          </div>
        } @else {
          <p
            class="text-[14px] py-6 text-center"
            style="color:var(--terminal-color-text-muted,#9ca3af)"
          >
            Selecciona una mesa con consumo.
          </p>
        }
      } @else {
        <!-- Total de la transacción que realmente cobra el botón de abajo --
             YA NO es siempre "toda la mesa" (a pedido del usuario, ver
             tableSubtotalAllOrders arriba): con chargeOrderIds acotado a
             un subconjunto, bill llega ya filtrado por el backend
             (loadSessionBill/spec 156), así que este total es el de esos
             pedidos nada más. El detalle producto por producto de cada
             pedido se ve tabulando a su pestaña "Pedido N" en el carrito (a
             la izquierda), no aquí. Si no queda nada por cobrar (p. ej. mesa
             pagada entera por QR, ya cubierto arriba por "Pagado"), este
             bloque y el aviso de solo-lectura de abajo se omiten: repetir
             un $0 no aporta nada.
             A pedido del usuario: tampoco se muestra si el pedido
             seleccionado ya quedó en payment_status 'PAID' -- "Total a
             cobrar" no tiene sentido sobre algo que ya está pagado, aunque
             bill.total (de otro subconjunto de la mesa) siga en positivo. -->
        @if (+bill.total > 0 && selectedOrderPaymentStatus() !== 'PAID') {
          <div
            class="rounded-[8px] px-3 py-3 mb-4 space-y-1.5 border"
            style="background:var(--terminal-color-primary-soft,#ede9fe);border-color:var(--terminal-color-primary-border,#c4b5fd)"
          >
            @let summary = billSummary();
            <!-- Heurística Nielsen #8: es el único número accionable del
                 panel (lo que de verdad cobra el botón de abajo), así que
                 lleva el único fondo con color y el tamaño grande (size lg)
                 -- todo lo demás arriba es solo referencia (gris, tamaño
                 normal).
                 spec 115 (A-132): sin la fila "Descuento" -- el subtotal ya se muestra neto,
                 igual que A-125/A-127/A-131.
                 Bugfix: billSummary().subtotal suma bill.split[].subtotal, que el backend
                 ya entrega neto (compute_bill: subtotal = raw_subtotal - promo_discount) --
                 restarle discount otra vez aquí descontaba la promoción dos veces. -->
            <app-bill-summary
              [subtotal]="summary?.subtotal"
              [subtotalLabel]="chargeOrderIds?.length ? 'Subtotal de este cobro' : 'Subtotal mesa'"
              [total]="+bill.total"
              [totalLabel]="chargeOrderIds?.length ? 'Total' : 'Total a cobrar'"
              size="lg"
            />
          </div>
        }

        @if (readOnly) {
          <!--
            Feature 028, T004/T009: pedido de canal qr — el comensal ya pagó a
            distancia y el cajero solo valida el comprobante (en el bloque de
            validación de pagos, no aquí). Mostrar el selector de método y el
            botón "Cobrar"/"Cobrar y cerrar mesa" en este modo era justo el bug
            de origen: cobrar de nuevo una mesa ya pagada por QR fallaba con un
            error que el cajero no sabía interpretar.
          -->
        } @else if (+bill.total === 0) {
          <!-- A pedido del usuario (spec 147 ciclo 2): con keepTableOpen, cobrar ya
               no libera la mesa -- este pedido sigue seleccionado después, con nada
               más que cobrar (bill.total en 0). Sin este aviso se repetía el
               formulario de pago vacío para un $0; "Liberar Mesa" (fuera de este
               panel) es la acción que falta. -->
          <p class="text-sm py-2" style="color:var(--terminal-color-text-muted,#9ca3af)">
            Ya está cobrado. Usa "Liberar Mesa" cuando el cliente se vaya.
          </p>
        } @else {
          <!-- Pago -->
          <div class="flex-1 overflow-y-auto space-y-2 mb-3">
            <app-payment-input
              [total]="total()"
              [methods]="methods"
              [initialDraft]="prefillPayment"
              (changed)="unifiedPayment.set($event)"
            />
          </div>

          @if (error()) {
            <div
              class="rounded-[8px] border px-3 py-2 mb-3"
              style="border-color:var(--terminal-color-error-soft,#fecaca);background:var(--terminal-color-error-soft,#fef2f2)"
            >
              <p class="text-sm" style="color:var(--terminal-color-error,#b91c1c)">
                {{ error() }}
              </p>
            </div>
          }

          @if (showSendToKitchenOption()) {
            <!-- Historia "envío a cocina opcional al cobrar": antes, con el
                 módulo de Cocina activo, cobrar enviaba siempre el pedido a
                 cocina. Ahora es decisión del cajero, por eso arranca
                 desmarcado -- enviarlo después queda disponible desde el
                 tablero de cocina/pedido igual que hoy. -->
            <app-checkbox
              class="block mb-3"
              label="Enviar a cocina al cobrar"
              [ngModel]="sendToKitchen()"
              (ngModelChange)="sendToKitchen.set($event)"
              [ngModelOptions]="{ standalone: true }"
            />
          }

          <app-button
            variant="primary"
            [fullWidth]="true"
            [disabled]="!ready()"
            [loading]="submitting()"
            (clicked)="charge()"
          >
            {{ submitting() ? 'Cobrando...' : keepTableOpen ? 'Cobrar' : 'Cobrar y cerrar mesa' }}
          </app-button>
        }
      }
    </div>
  `,
})
export class SessionBillPanelComponent implements OnChanges {
  @Input() bill: SessionBill | null = null;
  @Input() methods: PaymentMethodCheckoutOption[] = [];
  @Input() cashShiftId: string | null = null;
  /** A nombre de quién se factura la cuenta única; vacío lo resuelve el backend. */
  @Input() customerName = '';
  /** La mesa tiene consumo pero ninguna sesión activa que cobrar. */
  @Input() orphan = false;
  /**
   * Consumo ya cobrado de la mesa (pedidos `paid`), sumado desde las ventas
   * reales — independiente de `bill` (que a propósito excluye lo Pagado).
   * `null` sin nada pagado. Ver `PosTerminalStore.selectedTablePaidSummary`.
   */
  @Input() paidSummary: { subtotal: number; discount: number; total: number } | null = null;
  /**
   * Desglose por método de lo ya cobrado (ej. efectivo + tarjeta en un pago
   * mixto), mismas ventas que `paidSummary`. Ver
   * `PosTerminalStore.selectedTablePaymentBreakdown`.
   */
  @Input() paidPaymentMethods: { name: string; amount: number }[] | null = null;
  /**
   * A pedido del usuario: el total del pedido enfocado por su propia pestaña
   * "Pedido N" (a la izquierda) -- distinto del total/lo pagado de TODA la
   * mesa que ya pinta el resto de este panel. `null` con un único pedido en
   * la mesa (sin pestañas que navegar, sería redundante repetir el mismo
   * número dos veces).
   */
  @Input() selectedOrderTotal: number | null = null;
  /**
   * Feature 028 (T004/T009): `true` cuando el pedido activo es de canal `qr`
   * — el comensal ya pagó a distancia. Oculta el selector de método y el
   * botón "Cobrar y cerrar mesa"; solo queda el desglose de lectura.
   */
  @Input() readOnly = false;
  /**
   * Gancho que corre justo antes de cerrar: si devuelve `false` no se cobra.
   *
   * Lo usa la terminal para resolver de una vez los productos que siguen sin
   * marcar como listos, que el backend rechazaría con un `409`. Va como
   * callback para no acoplar este panel al store de la terminal.
   */
  @Input() beforeCharge: (() => Promise<boolean>) | null = null;
  /**
   * A pedido del usuario (spec 147 ciclo 2): cobrar un pedido entregado no
   * debe liberar la mesa de inmediato -- el cliente puede seguir sentado.
   * `true` usa `TableSessionService.charge()` (cobra, deja la sesión activa
   * y la mesa ocupada) en vez de `close()` (cobra y libera en el mismo
   * paso); cambia también el texto del botón ("Cobrar" vs "Cobrar y cerrar
   * mesa"). La mesa se libera después con el botón "Liberar Mesa" aparte.
   */
  @Input() keepTableOpen = false;
  /**
   * A pedido del usuario (spec 147 ciclo 2): si el pedido es de un comensal
   * que ya eligió cómo pagar desde el Menú QR (`OrderPaymentAttempt` sin
   * resolver), el llamador arma este borrador con ese método -- o los dos,
   * si fue mixto, con sus montos reales -- para no arrancar el selector
   * vacío. Se reenvía tal cual como `initialDraft` a `app-payment-input`
   * (ver su template abajo), que es quien de verdad arranca el selector y
   * decide si aplicarlo -- solo mientras el cajero no haya tocado nada
   * todavía, porque llega de forma asíncrona y puede resolver después de
   * que ya se vea el panel.
   */
  @Input() prefillPayment: PaymentDraft | null = null;
  /**
   * Spec 156: subconjunto de pedidos a cobrar en esta transacción (`order_ids`
   * del body). `undefined` o vacío significa "todos" -- comportamiento
   * actual, sin selección. Solo tiene efecto real al cobrar vía `/charge`
   * (`keepTableOpen`); el backend ignora `order_ids` en `/close`, que siempre
   * cobra todo (D2 de research.md).
   */
  @Input() chargeOrderIds: string[] | undefined;
  /**
   * A pedido del usuario: suma de referencia de TODOS los pedidos sin cobrar
   * de la mesa, independiente de a cuáles esté acotado `chargeOrderIds` --
   * desde que el cobro por defecto con 2+ pedidos pasó a ser por-pedido en
   * vez de toda la mesa junta, "Total a cobrar" de abajo ya no es
   * necesariamente el consumo completo de la mesa. `null` con 0 o 1 pedido
   * (ahí "Total a cobrar" YA es el total de la mesa).
   */
  @Input() tableSubtotalAllOrders: number | null = null;
  /** A pedido del usuario: status/payment_status de cada pedido de la cuenta
   *  activa, visible debajo del título -- ver `PosTerminalStore.orderStatuses`. */
  @Input() orderStatuses: OrderStatusEntry[] = [];
  /** A pedido del usuario: `false` cuando quien lo embebe ya puso su propio
   *  título arriba (p. ej. la cabecera de la hoja inferior de móvil en
   *  pos-checkout-panel.component.ts) -- evita repetir "Cuenta de la mesa"
   *  dos veces en esa pantalla. `true` (por defecto) en cualquier otro uso,
   *  donde este <h2> sigue siendo el único título. */
  @Input() showTitle = true;

  /** payment_status crudo del pedido seleccionado (0 o 1 entradas en
   *  `orderStatuses`), o null sin pedido en contexto -- ver uso junto a
   *  "Subtotal mesa"/"Total a cobrar" más abajo. */
  selectedOrderPaymentStatus(): string | null {
    return this.orderStatuses[0]?.paymentStatus ?? null;
  }

  /** Cierre completo: sus `sale_ids` son la fuente de la factura impresa. */
  @Output() charged = new EventEmitter<CloseSessionResponse>();
  /**
   * El backend rechazó el cobro porque `chargeOrderIds` ya no coincide con lo
   * cobrable de la sesión (409 de `_resolve_orders_to_charge`) -- típicamente
   * una carrera: el pedido seleccionado quedó pagado/cancelado entre que se
   * armó la selección y que se envió el cobro. Este panel no tiene forma de
   * refrescar `[bill]` por su cuenta (es un `@Input`), así que avisa al padre
   * para que limpie la selección y recargue -- de lo contrario `this.error`
   * (arriba) queda pegado para siempre: solo se limpia cuando `[bill]`
   * cambia de referencia (`ngOnChanges`) o en el próximo click de "Cobrar".
   */
  @Output() chargeBlocked = new EventEmitter<void>();

  private readonly api = inject(TableSessionService);
  private readonly toast = inject(ToastService);
  private readonly realtime = inject(RealtimeService);
  private readonly planSummary = inject(PlanSummaryService);

  readonly submitting = signal(false);
  readonly error = signal<string | null>(null);

  /**
   * Historia "envío a cocina opcional al cobrar": el checkbox solo tiene
   * sentido con el módulo de Cocina activo -- mismo criterio que usaba el
   * backend para el auto-envío que esta historia retira.
   */
  readonly showSendToKitchenOption = computed(() => this.planSummary.includes('cocina'));

  /** Desmarcado por defecto: cobrar ya no envía a cocina por sí solo. */
  readonly sendToKitchen = signal(false);

  /**
   * Cómo se paga la cuenta única. **Es una señal**: `ready()` la lee, y un
   * `computed` solo se recalcula cuando cambia una señal. Como campo normal, el
   * botón de cobrar se quedaba deshabilitado para siempre.
   */
  readonly unifiedPayment = signal<PaymentDraft>(emptyPaymentDraft());

  /**
   * Espejo de la cuenta que llega por `@Input`.
   *
   * Los `computed` de abajo dependen de ella: leer `this.bill` directamente los
   * dejaría congelados en su primer valor, porque un campo normal no notifica
   * cambios (es el mismo fallo que tenía `unifiedMethod`).
   */
  private readonly currentBill = signal<SessionBill | null>(null);

  readonly total = computed(() => Number(this.currentBill()?.total ?? 0));

  /**
   * Subtotal/descuento agregados de toda la cuenta, sumando las mismas
   * columnas que ya trae `bill.split` por comensal (spec 049, FR-003/FR-004).
   * `bill.total` no cambia: esto solo agrega dos filas encima, sin recalcular
   * nada que el backend no haya entregado ya.
   */
  readonly billSummary = computed(() => {
    const bill = this.currentBill();
    if (!bill) return null;
    return {
      subtotal: bill.split.reduce((s, l) => s + Number(l.subtotal), 0),
      discount: bill.split.reduce((s, l) => s + Number(l.discount), 0),
    };
  });

  /** Mismo formato de dinero que `app-bill-summary` -- esta fila de
   *  referencia es texto plano, no otro desglose. */
  readonly fmt = formatMoney;

  /**
   * Solo se cobra si el bloque de pago no tiene incidencia: método sin
   * elegir, importe corto, o un cobro electrónico por encima de lo que se
   * debe (eso descuadraría el efectivo esperado del turno).
   */
  readonly ready = computed(
    () => paymentIssue(this.unifiedPayment(), this.total(), this.methods) === null,
  );

  /**
   * Resetea el pago **solo cuando cambia la cuenta**, no ante cualquier `@Input`.
   *
   * Sin mirar `changes`, un cambio en `methods`, `cashShiftId` o `customerName`
   * —o cualquier `@Input` que se añada mañana— borraba el efectivo que el cajero
   * estaba tecleando. Ese era el motivo real de que el sondeo no pudiera recargar
   * la cuenta, y por el que un `session.bill_changed` la marca obsoleta en vez de
   * recargarla: la recarga es una decisión del cajero, con el botón "Actualizar".
   *
   * Cuando la cuenta **sí** cambia, el pago se reinicia a propósito: los importes
   * anteriores son de un total que ya no existe, y cobrarlos descuadraría el
   * turno. (`PaymentInputComponent` lo reinicia por su cuenta de todos modos al
   * recibir otro `total` -- con `prefillPayment` si lo hay, spec 147 ciclo 2 --
   * y su `(changed)` deja a `unifiedPayment` con el valor correcto justo
   * después, así que este reset aquí es solo un estado intermedio, nunca el
   * final.)
   */
  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['bill']) return;

    this.error.set(null);
    this.currentBill.set(this.bill);
    this.unifiedPayment.set(emptyPaymentDraft());
    this.sendToKitchen.set(false);
  }

  async charge(): Promise<void> {
    if (!this.bill || !this.cashShiftId) {
      this.error.set('No hay un turno de caja abierto.');
      return;
    }
    this.submitting.set(true);
    this.error.set(null);
    try {
      // Antes del cierre, no después: el 409 por ítems sin terminar dejaría al
      // cajero con un error que solo puede resolver en otra pantalla.
      if (this.beforeCharge && !(await this.beforeCharge())) return;
      const payload = this.buildPayload(this.cashShiftId);
      const closed = this.keepTableOpen
        ? await this.api.charge(this.bill.table_session_id, payload)
        : await this.api.close(this.bill.table_session_id, payload);
      this.toast.success(this.keepTableOpen ? 'Cobrado' : 'Mesa cobrada y liberada');
      this.charged.emit(closed);
    } catch (err) {
      this.showChargeError(err);
    } finally {
      this.submitting.set(false);
    }
  }

  /**
   * En cada línea de efectivo se manda **lo que entregó el cliente**, no el
   * importe justo: el backend deriva de ahí `paid_amount`/`change_given`, y
   * sin eso el vuelto no se descuenta del efectivo esperado del turno.
   *
   * Spec 046 (FR-005): "Dividir por comensal" se retiró y sigue retirada —
   * el cierre siempre cobra la cuenta completa (`billing_mode: 'unified'`).
   * Lo que spec 112 reabre (`A-124`) es combinar métodos de pago dentro de
   * ese único cobro de la cuenta completa (hasta 3 líneas, RN3).
   */
  private buildPayload(cashShiftId: string): CloseSessionPayload {
    const payments: PaymentLine[] = paymentLines(this.unifiedPayment(), this.methods);
    const nombre = this.customerName.trim();
    return {
      cash_shift_id: cashShiftId,
      billing_mode: 'unified',
      payments,
      // Vacío no se manda: el backend cae a los comensales o a la mesa.
      ...(nombre ? { customer_name: nombre } : {}),
      origin_client_id: this.realtime.clientId,
      ...(this.chargeOrderIds?.length ? { order_ids: this.chargeOrderIds } : {}),
      send_to_kitchen: this.sendToKitchen(),
    };
  }

  /** Los rechazos al cerrar son accionables, no genéricos: o falta confirmar
   *  pedidos, o hay comida sin terminar. */
  private showChargeError(err: unknown): void {
    const blocked = this.api.closeBlocked(err);
    if (blocked) {
      this.error.set(blocked.error);
      this.chargeBlocked.emit();
      return;
    }
    this.error.set(this.api.extractError(err, 'No se pudo cobrar la mesa.'));
  }
}
