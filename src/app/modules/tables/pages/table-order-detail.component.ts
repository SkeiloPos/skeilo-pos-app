import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  OnDestroy,
  OnInit,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { PosTerminalStore } from '../services/pos-terminal.store';
import { PosOrderPanelComponent } from '../components/pos-order-panel.component';
import { PosCheckoutPanelComponent } from '../components/pos-checkout-panel.component';
import { IconMiComponent } from '../../../shared/atoms/icon-mi/icon-mi.component';
import { ButtonComponent } from '../../../shared/atoms/button/button.component';
import { TagComponent } from '../../../shared/atoms/tag/tag.component';
import { PlanSummaryService } from '../../plan/services/plan-summary.service';
import { DiningOrder } from '../interfaces/dining.interface';
import {
  kitchenBoardStatusLabel,
  kitchenBoardStatusSeverity,
  orderStatusLabel,
  orderStatusSeverity,
  paymentStatusLabel,
  paymentStatusSeverity,
} from '../../orders/order-status.util';

/**
 * Detalle de un pedido de la Terminal de Mesas, en su propia ruta
 * (`mesas-sesiones/:mesa` o `mesas-sesiones/pedido/:pedido`) -- extraído de
 * `table-sessions.component.ts` (la grilla), que antes mostraba esto mismo
 * ocultando la grilla con CSS en el mismo componente/instancia de store.
 * Separarlo en una ruta propia le da a esta instancia de `PosTerminalStore`
 * una carga SIEMPRE acotada a su mesa/pedido (`init({ tableId })`/
 * `init({ orderId })`), sin el negocio completo -- ver el comentario de
 * `scope` en `pos-terminal.store.ts`.
 */
@Component({
  selector: 'app-table-order-detail',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [PosTerminalStore],
  imports: [
    PosOrderPanelComponent,
    PosCheckoutPanelComponent,
    IconMiComponent,
    ButtonComponent,
    TagComponent,
  ],
  template: `
    <div class="terminal-theme flex flex-col -m-4 md:-m-6 bg-[var(--terminal-color-canvas)] ">
      <div class="flex-1 flex flex-col p-3 gap-3 min-h-0 overflow-hidden">
        <div class="h-11 shrink-0 flex items-center gap-3">
          <app-button
            variant="secondary"
            size="sm"
            icon="arrow_back"
            data-testid="page-back-button"
            ariaLabel="Volver a mesas"
            (clicked)="volver()"
          />
          <div class="min-w-0 leading-tight flex-1">
            <!-- A pedido del usuario: oculto en mobile (hidden sm:block) -- sin
                 espacio de sobra ahí, esta línea se sacrifica y el título pasa a
                 compartir fila con los estados (ver más abajo). -->
            <div
              class="hidden sm:block text-sm font-semibold uppercase tracking-wider"
              style="color:var(--terminal-color-text-muted)"
            >
              Terminal de mesas
            </div>
            <div class="flex items-center justify-between gap-2">
              <h2
                class="text-sm font-semibold tracking-tight truncate m-0"
                style="font-family:Sora,ui-sans-serif,system-ui,sans-serif;color:var(--terminal-color-text-primary)"
              >
                Pedido de la mesa
              </h2>
              <!-- A pedido del usuario: en mobile, los mismos estados que
                   app-pos-order-panel muestra en su propia cabecera (oculta
                   ahí en mobile, ver pos-order-panel.component.ts) se mueven
                   junto a este título, por falta de espacio propio más abajo.

                   HU-018 (a pedido del usuario): se ocultan mientras
                   store.billSplitOpen() -- ahí el mismo estado del pedido ya
                   se repite más abajo, junto a "Pedido N", dentro de
                   app-pos-checkout-panel (ver su rama billSplitOpen()). -->
              @if (!store.billSplitOpen()) {
                <div
                  class="flex sm:hidden items-center gap-2 flex-wrap shrink-0"
                  data-testid="header-status-tags"
                >
                  @if (store.selectedOrder(); as o) {
                    <app-tag
                      [label]="orderStatusLabel(o.status)"
                      [severity]="orderStatusSeverity(o.status)"
                    />
                    @if (o.payment_status) {
                      <app-tag
                        [label]="paymentStatusLabel(o.payment_status)"
                        [severity]="paymentStatusSeverity(o.payment_status)"
                      />
                    }
                    @if (showKitchenBadge(o)) {
                      <app-tag
                        [label]="kitchenBoardStatusLabel(o.kitchen_status!)"
                        [severity]="kitchenBoardStatusSeverity(o.kitchen_status!)"
                      />
                    }
                  } @else if (store.selectedTableStatusMeta(); as meta) {
                    <app-tag [label]="meta.label" [severity]="meta.severity" />
                  }
                </div>
              }
            </div>
          </div>
          <!-- CTA "Crear pedido nuevo" (spec 078, A-138): crear un segundo
               pedido en paralelo nunca se restringe. Solo tiene sentido acá
               para un pedido SIN mesa -- uno con mesa ya tiene "Nueva cuenta"
               dentro de app-pos-order-panel para lo mismo. -->
          @if (!store.selectedTableId()) {
            <app-button
              variant="primary"
              size="sm"
              icon="add"
              data-testid="standalone-new-order-cta"
              class="shrink-0"
              (clicked)="goToNewOrder()"
            >
              Crear pedido nuevo
            </app-button>
          }
        </div>
        <div
          class="flex-1 flex flex-col min-h-0 rounded-[16px] border overflow-hidden"
          style="background:var(--terminal-color-surface);border-color:var(--terminal-color-border)"
        >
          @if (store.loading()) {
            <div
              class="flex-1 flex items-center justify-center text-sm"
              style="color:var(--terminal-color-text-muted)"
            >
              Cargando terminal…
            </div>
          } @else {
            @if (store.error()) {
              <div class="bg-red-50 border-b border-red-200 px-4 py-2 text-sm text-red-700">
                {{ store.error() }}
              </div>
            }
            <div
              class="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden"
            >
              <div
                class="flex flex-col lg:pb-0 lg:w-[60%] lg:shrink-0 lg:min-h-0 lg:overflow-y-auto"
                [class.pb-20]="!store.billSplitOpen()"
              >
                <!-- HU-018 (a pedido del usuario): sin pb-20 mientras se
                     divide la cuenta -- ese padding reserva el espacio de la
                     barra fija de cobro de abajo, que no se usa en este modo
                     (app-pos-checkout-panel se apila inline justo debajo, sin
                     barra ni hoja); dejarlo dejaría un hueco vacío de 80px
                     entre el pool y las cuentas. -->
                <app-pos-order-panel />
              </div>
              <app-pos-checkout-panel />
            </div>
          }
        </div>
      </div>
    </div>

    <!-- Diálogo de éxito (igual que antes, ahora vive donde se usa). -->
    @if (store.successOpen()) {
      <div class="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
        <div class="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 space-y-4">
          <div class="text-center space-y-1">
            <app-mi-icon name="check_circle" [size]="40" class="text-green-600" />
            <h2 class="text-lg font-bold text-gray-900">Pago registrado</h2>
            @if (store.lastSale(); as s) {
              <p class="text-sm text-gray-500">
                @if (store.lastReceipts().length > 1) {
                  <span>
                    Cuenta dividida en {{ store.lastReceipts().length }} pagos ·
                    {{ store.fmt(s.total) }}. El inventario se actualizó.
                  </span>
                } @else if (store.lastReceipts()[0]; as r) {
                  <span>
                    {{ store.fmt(s.total) }} · {{ s.customer }} ·
                    {{ store.paymentMethodLabel(r) }}
                  </span>
                  @if (r.change != null) {
                    <span> · Vuelto {{ store.fmt(r.change) }} </span>
                  }
                }
              </p>
            }
          </div>

          @if (store.lastReceipts().length > 1) {
            <div class="border border-gray-100 rounded-xl divide-y divide-gray-100">
              @for (r of store.lastReceipts(); track r.saleId; let i = $index) {
                <div class="flex items-center justify-between gap-3 px-3 py-2">
                  <div class="min-w-0">
                    <p class="text-sm font-medium text-gray-900 truncate">
                      {{ r.customerName || 'Comensal ' + (i + 1) }}
                    </p>
                    <p class="text-xs text-gray-400">{{ store.fmt(r.total) }}</p>
                  </div>
                  <app-button
                    variant="secondary"
                    size="sm"
                    icon="receipt"
                    class="shrink-0"
                    (clicked)="store.printReceipt(i)"
                  >
                    Imprimir
                  </app-button>
                </div>
              }
            </div>
          }

          <div class="flex gap-2 justify-center pt-1">
            @if (store.lastReceipts().length > 1) {
              <app-button variant="secondary" icon="receipt" (clicked)="store.printReceipt()">
                Imprimir todos
              </app-button>
            } @else {
              <app-button
                variant="secondary"
                icon="receipt"
                (clicked)="store.printReceipt(); store.closeSuccess()"
              >
                Imprimir Factura
              </app-button>
            }
            <app-button variant="primary" (clicked)="store.closeSuccess()"> Cerrar </app-button>
          </div>
        </div>
      </div>
    }
  `,
})
export class TableOrderDetailComponent implements OnInit, OnDestroy {
  readonly store = inject(PosTerminalStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly planSummary = inject(PlanSummaryService);

  /** spec 146 (FR-002/FR-008, A-150): status/payment_status crudos de la
   *  orden de la pestaña activa, sin traducir — mismo criterio que
   *  `pos-order-panel.component.ts`, reusado aquí para el grupo de estados
   *  que en mobile se muestra junto al título en vez de en su cabecera. */
  readonly orderStatusLabel = orderStatusLabel;
  readonly orderStatusSeverity = orderStatusSeverity;
  readonly paymentStatusLabel = paymentStatusLabel;
  readonly paymentStatusSeverity = paymentStatusSeverity;
  readonly kitchenBoardStatusLabel = kitchenBoardStatusLabel;
  readonly kitchenBoardStatusSeverity = kitchenBoardStatusSeverity;

  /** Spec 151: ¿se muestra el badge de estado de cocina? Solo con el módulo
   *  "cocina" activo y una orden que ya entró al tablero -- mismo criterio
   *  que `pos-order-panel.component.ts`. */
  showKitchenBadge(order: DiningOrder): boolean {
    return this.planSummary.includes('cocina') && !!order.kitchen_status;
  }

  /** `true` recién después de la primera selección (éxito del `.then()` de
   *  `ngOnInit`). Antes de eso, `hasActiveSelection()` también es `false`
   *  -- simplemente todavía no hubo tiempo de seleccionar nada -- y el
   *  `effect()` de abajo no debe confundir "todavía cargando" con "la
   *  selección se perdió de verdad" (bug real: sin este flag, rebotaba a la
   *  grilla ANTES de que `selectTable()` llegara a correr). */
  private readonly selectedOnce = signal(false);

  constructor() {
    // Vuelve a la grilla en cuanto la selección se pierde -- cubre los casos
    // donde antes `cancelSelection()` "expulsaba" dentro de la misma
    // instancia (liberar mesa, pedido sin mesa resuelto, A-138): ahora es
    // una navegación real, no solo un cambio de signal.
    effect(() => {
      if (this.selectedOnce() && !this.store.hasActiveSelection()) {
        untracked(() => void this.router.navigate(['/dashboard/mesas-sesiones']));
      }
    });
  }

  ngOnInit(): void {
    const mesa = this.route.snapshot.paramMap.get('mesa');
    const pedidoParam = this.route.snapshot.paramMap.get('pedido');
    const pedidoQuery = this.route.snapshot.queryParamMap.get('pedido');
    // Hay que ESPERAR a que init() resuelva antes de seleccionar: a
    // diferencia de la grilla (que ya tenía `orders()` cargado de antes),
    // esta instancia del store siempre nace vacía -- `selectTable()` lee
    // `tableOrders(tableId)` de forma síncrona, así que si se llama antes de
    // que la carga acotada responda, encuentra la lista vacía, fija
    // `selectedOrderId` en `null` y nunca vuelve a intentarlo (no reacciona
    // a que `orders()` se llene después). Bug real, confirmado en vivo: la
    // mesa quedaba mostrando "todavía no tiene ningún pedido" aunque el
    // pedido sí estuviera en la respuesta del backend.
    void this.store.init(mesa ? { tableId: mesa } : { orderId: pedidoParam! }).then(() => {
      if (mesa) {
        this.store.selectTable(mesa);
        if (pedidoQuery) this.store.selectOrder(pedidoQuery);
      } else {
        this.store.selectStandaloneOrder(pedidoParam!);
      }
      this.selectedOnce.set(true);
    });
  }

  ngOnDestroy(): void {
    this.store.stop();
  }

  volver(): void {
    void this.router.navigate(['/dashboard/mesas-sesiones']);
  }

  /** CTA "Crear pedido nuevo" para un pedido SIN mesa -- preselecciona el
   *  mismo tipo (domicilio/para-llevar) del pedido que se está viendo, igual
   *  que `goToNewOrder()` hacía con la pestaña activa de la grilla (que ya
   *  no existe en esta ruta). */
  goToNewOrder(): void {
    const tipo =
      this.store.selectedOrder()?.order_type === 'DELIVERY' ? 'domicilio' : 'para-llevar';
    this.router.navigate(['/dashboard/mesas-sesiones/orden-manual'], { queryParams: { tipo } });
  }

  @HostListener('window:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      if (this.store.catalogOpen()) this.store.closeCatalog();
      else this.volver();
    } else if (
      !(document.activeElement?.tagName ?? '').match(/INPUT|TEXTAREA|SELECT/) &&
      e.key.toLowerCase() === 'p' &&
      (e.ctrlKey || e.metaKey)
    ) {
      // Spec 029, Historia 4: solo el caso de cuenta dividida imprime desde
      // el diálogo de éxito.
      if (this.store.successOpen() && this.store.lastReceipts().length > 1) {
        e.preventDefault();
        this.store.printReceipt();
      }
    }
  }
}
