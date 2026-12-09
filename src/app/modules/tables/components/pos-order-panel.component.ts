import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { PosTerminalStore } from '../services/pos-terminal.store';
import { DiningOrder, KitchenStatus, getSidebarMode } from '../interfaces/dining.interface';
import {
  canDeliverOrder,
  canSendToKitchen,
  kitchenBoardStatusClass,
  kitchenBoardStatusLabel,
  kitchenStatusLabel,
  orderStatusClass,
  orderStatusLabel,
  paymentStatusClass,
  paymentStatusLabel,
} from '../../orders/order-status.util';
import { PlanSummaryService } from '../../plan/services/plan-summary.service';
import { PosCatalogDrawerComponent } from './pos-catalog-drawer.component';
import { CartItemOptionsComponent } from './cart-item-options.component';
import { splitVariantLabel } from '../services/menu-lookup';
import { IconLucideComponent } from '../../../shared/atoms/icon-lucide/icon-lucide.component';

/**
 * Columna central: armado y edición del pedido de la mesa seleccionada.
 *
 * Spec 045: sin mesa seleccionada, esta es la única responsabilidad de este
 * panel — un placeholder informativo, nada más. Ya no muestra aquí "Pagos
 * por confirmar" (spec 036 FR-004, retirada) — ese listado global se
 * reemplaza por el filtro "Pendientes" de la grilla de mesas más el flujo
 * ya existente por mesa (`payment-validation-block.component.ts`, spec 044).
 */
@Component({
  selector: 'app-pos-order-panel',
  standalone: true,
  imports: [PosCatalogDrawerComponent, CartItemOptionsComponent, IconLucideComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // El host es `inline` por defecto: sin esto no se ve como una columna.
  // shrink-0 (no flex-1 min-h-0): a pedido del usuario, el carrito ya no
  // tiene su propio scroll interno -- crece a su alto natural y es la
  // columna de detalle (table-sessions.component.ts) la que scrollea el
  // bloque entero de una sola vez si no alcanza, en vez de que cada caja
  // (carrito, cuenta de la mesa) recorte su contenido por separado.
  host: { class: 'flex flex-col shrink-0' },
  template: `
    @if (!store.hasActiveSelection()) {
      <div
        class="flex-1 flex flex-col items-center justify-center text-center p-6 gap-2"
        style="color:var(--terminal-color-text-muted)"
      >
        <app-lucide-icon name="layout-grid" [size]="40" />
        <p class="text-[13px] max-w-xs">
          Selecciona una mesa para ver su pedido, o usa el filtro "Pendientes" de arriba para
          encontrar pagos por confirmar.
        </p>
      </div>
    } @else if (store.selectedTableId() && !store.selectedOrderId()) {
      <!-- Spec 087 (FR-008/FR-009, T014): mesa libre seleccionada, sin ningún
           pedido todavía -- "Agregar producto"/"Guardar pedido" ya no pueden
           crear la orden implícitamente (A-85), así que ofrecer el catálogo
           aquí solo llevaría a un guardado que falla. Se guía directo a
           "Crear pedido manual". -->
      <div
        class="flex-1 flex flex-col items-center justify-center text-center p-6 gap-2"
        style="color:var(--terminal-color-text-muted)"
      >
        <app-lucide-icon name="receipt" [size]="40" />
        <p class="text-[13px] max-w-xs">
          Esta mesa todavía no tiene ningún pedido. Usa "Crear pedido manual" para empezar uno.
        </p>
      </div>
    } @else {
      <div class="flex flex-col">
        <!-- Header: mesa + estado + cliente en una sola fila, siempre de solo
             lectura (spec 049, FR-006/FR-008) — el nombre ya no se edita
             desde aquí. Banda propia con su propio border-bottom (mockup de
             referencia, tDetOn): no comparte padding/borde con el bloque
             "Cuentas" de abajo, que es una franja aparte. -->
        <div class="p-3 sm:p-4 border-b shrink-0" style="border-color:var(--terminal-color-border)">
          <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
            <div class="flex items-center gap-2.5 min-w-0">
              <!-- Insignia numerada: solo tiene sentido con una mesa real
                   (Domicilio/Para llevar no tienen un número que mostrar). -->
              @if (store.selectedTable(); as t) {
                <span
                  class="w-8 h-8 rounded-[8px] flex items-center justify-center text-[13px] font-bold shrink-0"
                  style="background:var(--terminal-color-primary);color:var(--terminal-color-on-primary)"
                  >{{ t.number }}</span
                >
              }
              <div class="min-w-0 space-y-1">
                <div class="flex items-center gap-2 flex-wrap">
                  <h3
                    class="truncate"
                    style="font-family:Sora,ui-sans-serif,system-ui,sans-serif;font-size:16px;font-weight:700;color:var(--terminal-color-text-primary)"
                  >{{ headerTitle() }}</h3>
                  <!-- A pedido del usuario: en mobile los badges de estado
                       bajan a su propia línea (basis-full fuerza el salto
                       dentro de este mismo row flex-wrap) en vez de
                       amontonarse junto al título -- en sm:+ basis-auto
                       devuelve el comportamiento de siempre (misma línea si
                       hay espacio). -->
                  <div class="flex items-center gap-2 flex-wrap basis-full sm:basis-auto">
                    @if (store.selectedOrder(); as o) {
                      <!-- spec 146 (FR-002/FR-008, A-150): el header muestra los
                           dos ejes reales y crudos del pedido de la pestaña
                           activa -- status y payment_status -- en vez del badge
                           sintético de ocupación de mesa, que mezcla señales de
                           varias órdenes y no es "el estado de la orden". Antes
                           usaba selectedSingleOrder() (solo con exactamente 1
                           orden en la mesa): con 2+ pestañas "Pedido N" caía
                           siempre al badge de ocupación y el botón "Entregar" de
                           abajo desaparecía para cualquiera de los pedidos --
                           bug reportado, sin forma de entregar/cobrar un
                           segundo pedido en la misma mesa. -->
                      <span
                        class="px-2 py-0.5 rounded-[6px] text-[11px] font-medium"
                        [class]="orderStatusClass(o.status)"
                        >{{ orderStatusLabel(o.status) }}</span
                      >
                      @if (o.payment_status) {
                        <span
                          class="px-2 py-0.5 rounded-[6px] text-[11px] font-medium"
                          [class]="paymentStatusClass(o.payment_status)"
                          >{{ paymentStatusLabel(o.payment_status) }}</span
                        >
                      }
                      @if (showKitchenBadge(o)) {
                        <!-- Spec 151 (ajuste post-implementación): estado del
                             tablero de cocina, visible fuera del tablero solo
                             con el módulo "cocina" activo para el tenant. -->
                        <span
                          class="px-2 py-0.5 rounded-[6px] text-[11px] font-medium"
                          [class]="kitchenBoardStatusClass(o.kitchen_status!)"
                          >{{ kitchenBoardStatusLabel(o.kitchen_status!) }}</span
                        >
                      }
                    } @else if (store.selectedTableStatusMeta(); as meta) {
                      <span
                        class="px-2 py-0.5 rounded-[6px] text-[11px] font-medium"
                        [class]="meta.chip"
                        >{{ meta.label }}</span
                      >
                    }
                  </div>
                </div>
                <span class="flex items-center gap-1 text-[13px] font-semibold" style="color:var(--terminal-color-text-primary)">
                  <app-lucide-icon name="user" [size]="14" style="color:var(--terminal-color-primary)" />
                  {{ displayCustomerName() }}
                </span>
              </div>
            </div>
            <!-- A pedido del usuario: "Recibir" es el primer paso para un
                 pedido recién llegado (pendiente -> confirmado) --
                 informativo, no toca cocina ni pago. "Entregar" (spec 147,
                 FR-001/FR-002a/FR-011, única acción de entrega para todo el
                 pedido, idempotente -- también sirve como "re-entregar" con
                 ítems nuevos tras una primera entrega) solo se habilita
                 después de recibir, nunca directo desde pendiente. Todas las
                 acciones del pedido (Recibir/Entregar, Enviar a cocina,
                 Dividir cuenta) van agrupadas en un único clúster a la
                 derecha (a pedido del usuario) -- antes eran hijos sueltos
                 del row con justify-between, que los separaba visualmente
                 en vez de mostrarlos como un grupo. -->
            @if (store.selectedOrder(); as o) {
              <!-- A pedido del usuario: en mobile este clúster pasa a ancho
                   completo y apilado debajo del bloque de info, con un
                   divisor sutil arriba para que se lea como el cierre de la
                   tarjeta y no como un botón flotando solo. En sm:+ vuelve al
                   clúster compacto alineado a la derecha de siempre. -->
              <div
                class="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto shrink-0 sm:flex-wrap sm:justify-end"
                [class.mt-3]="hasHeaderActions(o)"
                [class.pt-3]="hasHeaderActions(o)"
                [class.border-t]="hasHeaderActions(o)"
                style="border-color:var(--terminal-color-border)"
              >
                @if (o.status === 'pendiente' && o.channel === 'QR_MENU') {
                  <button
                    type="button"
                    (click)="store.receiveOrder(o.id)"
                    [disabled]="store.submitting()"
                    class="w-full sm:w-auto shrink-0 px-4 py-2 rounded-[8px] text-white text-[13px] font-semibold transition-colors disabled:opacity-40"
                    style="background:var(--terminal-color-primary,#7c3aed)"
                  >
                    Recibir
                  </button>
                } @else if (o.status !== 'cancelada' && canDeliver(o)) {
                  <button
                    type="button"
                    (click)="store.deliverOrder(o.id)"
                    [disabled]="store.submitting()"
                    class="w-full sm:w-auto shrink-0 px-4 py-2 rounded-[8px] text-white text-[13px] font-semibold transition-colors disabled:opacity-40"
                    style="background:var(--terminal-color-primary,#7c3aed)"
                  >
                    Entregar
                  </button>
                }
                <!-- Spec 150 (FR-001/FR-002/FR-006): independiente de
                     "Recibir"/"Entregar" -- un pedido puede necesitar enviarse
                     a cocina sin importar si ya se "recibió" o se "entregó".
                     Desaparece apenas se envía (!o.kitchen_status, dentro de
                     canSendToKitchen). -->
                @if (canSendToKitchen(o)) {
                  <button
                    type="button"
                    (click)="store.sendToKitchen(o.id)"
                    [disabled]="store.submitting()"
                    class="w-full sm:w-auto shrink-0 px-4 py-2 rounded-[8px] text-white text-[13px] font-semibold transition-colors disabled:opacity-40"
                    style="background:var(--terminal-color-primary,#7c3aed)"
                  >
                    Enviar a cocina
                  </button>
                }
                <!-- Spec 164 (US1): convierte cada línea de este pedido en una
                     cuenta independiente -- solo tiene sentido con más de 1
                     línea, y nunca sobre un pedido ya cobrado. -->
                @if (!o.paid && (o.items?.length ?? 0) > 1) {
                  <button
                    type="button"
                    (click)="store.splitOrder(o.id)"
                    [disabled]="store.submitting()"
                    class="w-full sm:w-auto shrink-0 px-4 py-2 rounded-[8px] border text-[13px] font-semibold transition-colors disabled:opacity-40"
                    style="border-color:var(--terminal-color-border-strong);color:var(--terminal-color-text-secondary);background:var(--terminal-color-surface)"
                  >
                    Dividir cuenta
                  </button>
                }
              </div>
            }
          </div>

          <!-- Spec 059, Historia 3 (FR-012): datos propios de un pedido de
               Domicilio, capturados al crearlo (spec 056) — solo aplica sin
               mesa y con order_type DELIVERY.
               spec 078 (US5, FR-026–FR-030; research.md D6): fila compacta
               (flex flex-wrap) contigua a la insignia de estado, no un bloque
               vertical extenso. La dirección se muestra completa, envolviendo
               (break-words, sin truncate ni line-clamp). El valor del domicilio
               es el mismo delivery_fee que suma el total de la tarjeta (US1).
               shrink-0: parte del reparto de alto de US4. -->
          @if (!store.selectedTable() && store.selectedOrder()?.order_type === 'DELIVERY') {
            <div
              data-testid="delivery-info-row"
              class="text-[12px] flex flex-wrap items-start gap-x-3 gap-y-1 shrink-0 mt-3"
              style="color:var(--terminal-color-text-secondary)"
            >
              <span class="min-w-0 break-words inline-flex items-center gap-1">
                <app-lucide-icon name="map-pin" [size]="14" />
                {{ store.selectedOrder()?.delivery_address }}
              </span>
              @if (store.selectedOrder()?.delivery_phone; as phone) {
                <span class="whitespace-nowrap inline-flex items-center gap-1">
                  <app-lucide-icon name="phone" [size]="14" />
                  {{ phone }}
                </span>
              }
              <span class="whitespace-nowrap inline-flex items-center gap-1">
                <app-lucide-icon name="bike" [size]="14" />
                Domicilio: {{ store.fmt(store.selectedOrder()?.delivery_fee ?? 0) }}
              </span>
            </div>
          }
        </div>

        <!-- Bloque "Cuentas" (FR-022, research.md punto 4): reutiliza 1:1 el
             markup/estilo del bloque "accOn" del diseño de referencia —
             pestañas "Pedido N" tipo pill + badge, más el botón punteado
             "Nueva cuenta" al final, en su PROPIA franja con border-bottom
             (mockup: padding 12px 20px, separada de la cabecera de arriba y
             de la lista de líneas de abajo) — antes compartía el padding de
             la cabecera, sin ninguna línea que la separase de la lista de
             productos. Solo aplica dentro del detalle de una MESA (FR-022b,
             A-141): "Nueva cuenta" vive siempre que hay una mesa
             seleccionada (incluso con un solo pedido, sin pestañas visibles
             todavía) — es el único punto de entrada para crear un pedido
             nuevo en paralelo mientras se está aquí dentro, ya que la
             sub-barra oculta su propio CTA en ese caso (ver
             table-sessions.component.ts). -->
        @if (store.selectedTableId()) {
          <div
            role="tablist"
            aria-label="Cuentas de la mesa"
            class="flex items-center gap-1.5 sm:gap-2 flex-wrap px-3 py-2 sm:px-5 sm:py-3 border-b shrink-0"
            style="border-color:var(--terminal-color-border)"
          >
            @for (ot of store.orderTabs(); track ot.id) {
              <button
                type="button"
                role="tab"
                [attr.aria-selected]="store.selectedOrderId() === ot.id"
                (click)="selectOrderTab(ot.id)"
                class="h-9 px-3 rounded-full border text-[12px] font-semibold flex items-center gap-1.5 transition-colors"
                [style]="
                  store.selectedOrderId() === ot.id
                    ? 'border-color:var(--terminal-color-primary);background:var(--terminal-color-primary);color:#fff'
                    : 'border-color:var(--terminal-color-border-strong);background:var(--terminal-color-surface);color:var(--terminal-color-text-secondary)'
                "
              >
                <!-- A pedido del usuario: un pago QR por confirmar es
                     una pestaña más (ver orderTabs() en el store) --
                     este punto la distingue de un pedido ya
                     consumido/activo de un vistazo, sin pantalla aparte. -->
                @if (ot.pending) {
                  <span
                    class="inline-block w-1.5 h-1.5 rounded-full shrink-0"
                    [style.background]="store.selectedOrderId() === ot.id ? '#fff' : 'var(--terminal-color-warning)'"
                  ></span>
                }
                {{ ot.label }}
                <!-- Spec 156 (US3): estado de pago por pedido, visible
                     justo donde el cajero elige qué cobrar. -->
                @if (ot.paymentStatusLabel) {
                  <span
                    class="text-[10px] font-semibold px-1.5 py-0.5 rounded-full"
                    [class]="ot.paymentStatusClass"
                  >
                    {{ ot.paymentStatusLabel }}
                  </span>
                }
              </button>
            }
            <button
              type="button"
              (click)="createNewOrderForTable()"
              class="h-9 px-3 rounded-full border border-dashed text-[12px] font-semibold flex items-center gap-1.5 transition-colors"
              style="border-color:var(--terminal-color-primary-border);color:var(--terminal-color-primary-text);background:none"
            >
              <app-lucide-icon name="plus" [size]="14" />
              Nueva cuenta
            </button>
          </div>
        }

        @if (showCatalog()) {
          <!-- Catálogo embebido (spec 036, FR-006/FR-007): reemplaza la lista
               de ítems mientras se agrega un producto, sin overlay de
               pantalla completa — "← Volver" del catálogo regresa aquí sin
               perder lo ya agregado (store.closeCatalog()). -->
          <app-pos-catalog-drawer />
        } @else {
          <!-- Cart: sin scroll propio (a pedido del usuario) -- crece a su
               alto natural; es la columna de detalle
               (table-sessions.component.ts) la que scrollea todo el bloque
               de una sola vez si no alcanza.

               Rediseño de ítems (a pedido del usuario): sin tarjetas
               individuales (bg/border/rounded por ítem) -- una sola lista
               separada por líneas divisorias (divide-y), más compacta y sin
               tanto recuadro repetido. Cada grupo de opciones se muestra con
               su propio nombre (p. ej. "Toppings", "Sabores"), reutilizando
               el mismo que el comensal/mesero vio al elegir -- antes todas
               las opciones (y la nota) iban en una lista plana de "•", sin
               forma de distinguir de qué grupo venía cada una ni qué era
               nota y qué era una opción elegida. -->
          <!-- "divide-y" fija el ancho del borde, pero "border-color" no es
               heredado por CSS -- ponerlo como estilo del contenedor no
               llegaba a los hijos reales que dibujan la línea (caían a
               currentColor, casi blanco sobre este fondo oscuro). Clase de
               color de división con valor arbitrario, no inline style. -->
          <div class="px-4 divide-y divide-[var(--terminal-color-border)]">
            @for (it of cartItems(); track it.key) {
              <!-- Rediseño (a pedido del usuario): insignia de cantidad +
                   nombre/variante en pastillas + precio unitario debajo del
                   nombre + "qty × unitario" debajo del importe -- mismo
                   patrón visual en toda la fila, en vez de una sola línea
                   plana "3x Nombre ... $ Importe". -->
              @let parts = splitVariantLabel(it.name);
              @let soldOut = rowSoldOut(it);
              <div
                class="py-3 flex items-start gap-3"
                [class]="soldOut ? '-mx-2 px-2' : ''"
                [style]="soldOut ? 'background:var(--terminal-color-error-soft,#fee2e2);border-left:2px solid var(--terminal-color-error,#e11d48)' : ''"
              >
                <div
                  class="shrink-0 w-9 h-9 rounded-[8px] flex items-center justify-center text-[13px] font-bold"
                  style="background:var(--terminal-color-primary-soft);color:var(--terminal-color-primary-text)"
                >
                  {{ it.qty }}x
                </div>
                <div class="flex-1 min-w-0 space-y-2.5">
                  @if (soldOut) {
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-[12px] font-semibold" style="color:var(--terminal-color-error,#e11d48)"
                        >Agotado: {{ soldOut }}</span
                      >
                      <button
                        type="button"
                        (click)="store.removeDraft(it.key)"
                        class="text-[12px] font-semibold rounded-[8px] px-2.5 py-1 border"
                        style="border-color:var(--terminal-color-error,#e11d48);color:var(--terminal-color-error,#e11d48)"
                      >
                        Quitar
                      </button>
                    </div>
                  }
                  <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0 space-y-1.5">
                      <div class="flex items-center gap-1.5 flex-wrap">
                        <span class="font-bold text-[18px]" style="color:var(--terminal-color-text-primary)">{{ parts.product }}</span>
                        @if (parts.variant) {
                          <span
                            class="text-[14px] font-semibold px-1.5 py-0.5 rounded-full"
                            style="background:var(--terminal-color-surface-elevated);color:var(--terminal-color-text-secondary)"
                            >{{ parts.variant }}</span
                          >
                        }
                      </div>
                      <div class="text-[15px]" style="color:var(--terminal-color-text-muted)">{{ store.fmt(it.unitPrice) }} c/u</div>
                      @if (it.promo; as promo) {
                        <!-- spec 115 (A-129): mismo formato de condición que ya usa
                             product-select.component.ts (data-testid="variant-promo"), en vez
                             del esquema rojo/"Ahorras" anterior -- consistencia con el modal. -->
                        <span
                          class="inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded whitespace-nowrap"
                          style="background:var(--terminal-color-primary-soft);color:var(--terminal-color-primary-text)"
                          >{{ promo.badge }}</span
                        >
                      }
                      @if (it.addonsTotal > 0) {
                        <!-- spec 089 (A-94): adicionales del Menú QR, cobrados una vez por línea --
                             a la izquierda, junto al resto del detalle de la línea (a pedido del
                             usuario), no bajo el importe a la derecha. -->
                        <div class="text-[11px]" style="color:var(--terminal-color-text-muted)">+ {{ store.fmt(it.addonsTotal) }} adicionales</div>
                      }
                    </div>
                    <div class="text-right shrink-0">
                      @if (it.promo; as promo) {
                        <div class="flex items-center justify-end gap-1.5">
                          <span class="line-through text-[11px] font-mono" style="color:var(--terminal-color-text-muted)">{{
                            store.fmt(promo.originalAmount)
                          }}</span>
                          <span class="font-bold text-[14px]" style="color:var(--terminal-color-primary-text)">{{
                            store.fmt(promo.discountedAmount)
                          }}</span>
                        </div>
                      } @else {
                        <!-- Mockup de referencia (tDetOn, l.sub): el importe de
                             la línea siempre va en el color de marca, con o
                             sin promoción -- no solo cuando hay descuento. -->
                        <div class="font-bold text-[18px]" style="color:var(--terminal-color-primary-text)">{{ store.fmt(it.subtotal) }}</div>
                      }
                    </div>
                  </div>
                  <!-- Opciones elegidas (agrupadas por el nombre de su grupo,
                       p. ej. "Toppings", "Sabores") + nota de texto libre --
                       reutilizado tal cual en manual-order-page.component.ts. -->
                  <app-cart-item-options [options]="it.options" [notes]="it.notes" />
                  @if (it.kind === 'draft') {
                    <div class="flex items-center justify-between pt-2">
                      <div class="flex items-center gap-2">
                        <button
                          (click)="store.decDraft(it.key)"
                          class="w-7 h-7 rounded-[6px] border font-bold transition-colors"
                          style="border-color:var(--terminal-color-border-strong);color:var(--terminal-color-text-secondary)"
                        >
                          −
                        </button>
                        <span class="w-5 text-center font-bold text-[13px]" style="color:var(--terminal-color-text-primary)">{{ it.qty }}</span>
                        <button
                          (click)="store.incDraft(it.key)"
                          class="w-7 h-7 rounded-[6px] border font-bold transition-colors"
                          style="border-color:var(--terminal-color-border-strong);color:var(--terminal-color-text-secondary)"
                        >
                          +
                        </button>
                      </div>
                      <button
                        (click)="store.removeDraft(it.key)"
                        class="text-[11px] font-medium transition-colors"
                        style="color:var(--terminal-color-error)"
                      >
                        Eliminar
                      </button>
                    </div>
                  } @else if (it.kind === 'persisted') {
                    <div class="flex items-center justify-between pt-2">
                      <div class="flex items-center gap-2 text-[11px]">
                        @if (it.kitchenStatus; as estado) {
                          <span class="px-2 py-0.5 rounded-[6px] font-semibold" [style]="statusStyle(estado)">
                            {{ statusLabel(estado) }}
                          </span>
                        }
                      </div>
                      <div class="flex items-center gap-2">
                        <!-- Spec 147 (FR-002): ya no hay "Marcar listo" por
                           línea/ítem -- la entrega es una sola acción para
                           todo el pedido (botón "Entregar" del header). -->
                        <!-- Un pedido ya pagado se asume entregado: no se anula
                           (spec 029, FR-007). Tampoco una línea ya lista: una
                           vez preparada ya consumió su inventario y el cajero
                           la trata como entregada, igual que "Producto ya
                           preparado" de arriba bloquea tocarla de nuevo --
                           antes solo el pago bloqueaba "Anular", y una línea
                           lista en un pedido sin pagar aún mostraba el botón.
                           Mismo tratamiento outline que "Marcar listo", en su
                           color de peligro. -->
                        <!-- Spec 164 (US2/US3): "Mover a cuenta…"/"Nueva
                             cuenta" por ítem -- solo líneas sueltas (no
                             combos, fuera de alcance de esta feature) de un
                             pedido sin cobrar. A pedido del usuario: siguen
                             disponibles aunque la línea ya esté "entregada"
                             (!it.ready ya no las bloquea) -- a diferencia de
                             "Anular", mover/repartir una línea entregada
                             sigue teniendo sentido (no desconsume inventario,
                             solo cambia a qué cuenta se factura). "Mover"
                             exige al menos otra cuenta en la mesa.
                             "Nueva cuenta" solo con qty > 1 (a pedido del
                             usuario): "Dividir cuenta" del header (US1)
                             reparte TODO el pedido en cuentas independientes,
                             una por línea, pero no toca unidades DENTRO de
                             una misma línea -- con una sola línea de 3
                             unidades ("3x producto"), "Dividir cuenta" no
                             aparece (1 sola línea, nada que repartir por
                             línea) y sin esto no había forma de separar esas
                             3 unidades en cuentas aparte. Con qty === 1 no
                             hay nada que repartir dentro de la línea (el
                             100% de 1 unidad ya es la línea completa, lo
                             mismo que ya resuelve "Dividir cuenta" si hay más
                             líneas), así que se oculta para no duplicar esa
                             otra entrada. -->
                        @if (!store.selectedOrder()?.paid && !it.comboId) {
                          @if (otherOrderTabs().length > 0) {
                            <button
                              type="button"
                              (click)="toggleMovePicker(it.key, it.itemIds)"
                              class="min-h-11 px-3.5 rounded-[8px] border text-[13px] font-semibold transition-colors"
                              style="border-color:var(--terminal-color-border-strong);color:var(--terminal-color-text-secondary);background:var(--terminal-color-surface)"
                            >
                              Mover a cuenta…
                            </button>
                          }
                          @if (it.qty > 1) {
                            <button
                              type="button"
                              (click)="toggleSplitPicker(it.key, it.itemIds)"
                              class="min-h-11 px-3.5 rounded-[8px] border text-[13px] font-semibold transition-colors"
                              style="border-color:var(--terminal-color-border-strong);color:var(--terminal-color-text-secondary);background:var(--terminal-color-surface)"
                            >
                              Nueva cuenta
                            </button>
                          }
                        }
                        @if (!store.selectedOrder()?.paid && !it.ready) {
                          <button
                            (click)="
                              it.comboId
                                ? store.voidPersistedCombo(it.comboId)
                                : store.voidPersistedItem(it.itemIds[0])
                            "
                            class="min-h-11 px-3.5 rounded-[8px] border text-[13px] font-semibold transition-colors"
                            style="border-color:var(--terminal-color-error);color:var(--terminal-color-error);background:var(--terminal-color-surface)"
                          >
                            Anular
                          </button>
                        }
                      </div>
                    </div>
                    <!-- Picker inline de "Mover a cuenta…": destino (otra
                         pestaña de la mesa) + cantidad si la línea tiene
                         más de 1 unidad. -->
                    @if (movingItemKey() === it.key) {
                      <div
                        class="mt-2 p-3 rounded-[8px] border flex flex-col gap-2"
                        style="border-color:var(--terminal-color-border)"
                      >
                        <label class="text-[11px] font-semibold" style="color:var(--terminal-color-text-secondary)">
                          Mover a
                        </label>
                        <select
                          (change)="onTransferTargetChange($event)"
                          class="text-[13px] rounded-[6px] border px-2 py-1.5 bg-transparent"
                          style="border-color:var(--terminal-color-border-strong);color:var(--terminal-color-text-primary)"
                        >
                          @for (t of otherOrderTabs(); track t.id) {
                            <option [value]="t.id">{{ t.label }}</option>
                          }
                        </select>
                        @if (itemQuantity(it.itemIds) > 1) {
                          <label class="text-[11px] font-semibold" style="color:var(--terminal-color-text-secondary)">
                            Cantidad (máx. {{ itemQuantity(it.itemIds) }})
                          </label>
                          <input
                            type="number" min="1" [max]="itemQuantity(it.itemIds)"
                            [value]="transferQuantity()"
                            (input)="onTransferQuantityInput($event)"
                            class="text-[13px] rounded-[6px] border px-2 py-1.5 bg-transparent"
                            style="border-color:var(--terminal-color-border-strong);color:var(--terminal-color-text-primary)"
                          />
                        }
                        <div class="flex items-center gap-2 pt-1">
                          <button
                            type="button" (click)="confirmMove(it.itemIds)" [disabled]="store.submitting()"
                            class="flex-1 py-2 rounded-[6px] text-white text-[12px] font-semibold disabled:opacity-40"
                            style="background:var(--terminal-color-primary)"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button" (click)="movingItemKey.set(null)"
                            class="flex-1 py-2 rounded-[6px] border text-[12px] font-semibold"
                            style="border-color:var(--terminal-color-border-strong);color:var(--terminal-color-text-secondary)"
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                    }
                    <!-- Picker inline de "Nueva cuenta": solo cantidad si la
                         línea tiene más de 1 unidad -- el backend rechaza
                         (400) mover el 100% si es la única línea restante. -->
                    @if (splittingItemKey() === it.key) {
                      <div
                        class="mt-2 p-3 rounded-[8px] border flex flex-col gap-2"
                        style="border-color:var(--terminal-color-border)"
                      >
                        @if (itemQuantity(it.itemIds) > 1) {
                          <label class="text-[11px] font-semibold" style="color:var(--terminal-color-text-secondary)">
                            Cantidad (máx. {{ itemQuantity(it.itemIds) }})
                          </label>
                          <input
                            type="number" min="1" [max]="itemQuantity(it.itemIds)"
                            [value]="transferQuantity()"
                            (input)="onTransferQuantityInput($event)"
                            class="text-[13px] rounded-[6px] border px-2 py-1.5 bg-transparent"
                            style="border-color:var(--terminal-color-border-strong);color:var(--terminal-color-text-primary)"
                          />
                        }
                        <div class="flex items-center gap-2 pt-1">
                          <button
                            type="button" (click)="confirmSplitToNew(it.itemIds)" [disabled]="store.submitting()"
                            class="flex-1 py-2 rounded-[6px] text-white text-[12px] font-semibold disabled:opacity-40"
                            style="background:var(--terminal-color-primary)"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button" (click)="splittingItemKey.set(null)"
                            class="flex-1 py-2 rounded-[6px] border text-[12px] font-semibold"
                            style="border-color:var(--terminal-color-border-strong);color:var(--terminal-color-text-secondary)"
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                    }
                  }
                  <!-- 'pending-review' (pago QR sin confirmar): sin fila de
                       acciones -- el pedido todavía no se envió a cocina (eso
                       pasa recién al confirmar el pago, desde
                       app-pos-checkout-panel a la derecha), así que no hay
                       nada que anular ni marcar listo desde aquí todavía. -->
                </div>
              </div>
            }
            @if (cartIsEmpty()) {
              <div class="text-center py-10 text-[13px]" style="color:var(--terminal-color-text-muted)">
                Aún no hay productos en este pedido.
              </div>
            }
          </div>
          @if (!readOnly() && store.centralState() !== 'ocupada-sin-pedido') {
            <!--
              Fuera del divide-y de la lista (a propósito): con un borde
              propio en las 4 caras, si quedara adentro le sumaría el
              border-t de divide-y encima, una línea doble justo arriba.

              Spec 110: oculto cuando centralState() es 'ocupada-sin-pedido'
              -- esta mesa ya tiene sesión abierta sin ningún pedido vivo, y
              la única acción que debe verse en el panel de detalle es
              "Liberar Mesa" (pos-checkout-panel.component.ts); crear un
              pedido nuevo en esa mesa sigue disponible desde el CTA de la
              sub-barra ("+ Crear pedido nuevo" / F3), que no se toca.
            -->
            <div class="px-4 pb-4" [class]="cartIsEmpty() ? '' : 'pt-3'">
              <button
                (click)="store.openCatalog()"
                class="w-full py-2.5 rounded-[10px] border text-[13px] font-medium flex items-center justify-center gap-1 transition-colors"
                style="border-color:var(--terminal-color-border);color:var(--terminal-color-text-secondary);background:var(--terminal-color-surface)"
              >
                ＋ Agregar producto
              </button>
            </div>
          }

          <!-- Spec 049, FR-002: el resumen Subtotal/Descuento/Total se retiró
               de este panel — vive ahora en session-bill-panel.component.ts
               ("Cuenta de la mesa"). "Guardar pedido" no es de cobro, así que
               se queda aquí, solo sin el contenedor de totales alrededor.
               spec 078 (US4, FR-023): fuera de la lista scrolleable, shrink-0 —
               siempre alcanzable. "Marcar pedido listo" ya no vive aquí -- se
               subió a la cabecera, a la derecha de "Mesa N" (a pedido del
               usuario). -->
          @if (store.hasDraft()) {
            <div class="p-4 pt-3 border-t shrink-0 flex flex-col gap-1.5" style="border-color:var(--terminal-color-border)">
              @if (store.affectedDraftMessage(); as soldOutMsg) {
                <!-- Spec 148 (US2, T049, FR-024): mismo aviso que manual-order-page --
                     bloquea "Guardar pedido" mientras haya líneas agotadas. -->
                <div
                  role="alert"
                  data-testid="sold-out-cart-alert"
                  class="rounded-[6px] border border-[var(--terminal-color-error,#e11d48)] bg-[var(--terminal-color-error-soft,#fee2e2)] px-3 py-2 text-[12px]"
                  style="color:var(--terminal-color-error,#e11d48)"
                >
                  {{ soldOutMsg }}
                </div>
              }
              <button
                (click)="store.saveOrder()"
                [disabled]="store.submitting() || store.hasAffectedLines()"
                class="w-full py-2.5 text-white rounded-[8px] text-[13px] font-semibold disabled:opacity-50 transition-colors"
                style="background:var(--terminal-color-primary)"
              >
                {{ store.submitting() ? 'Guardando…' : 'Guardar pedido' }}
              </button>
            </div>
          }
        }
      </div>
    }
  `,
})
export class PosOrderPanelComponent {
  readonly store = inject(PosTerminalStore);
  private readonly router = inject(Router);
  private readonly planSummary = inject(PlanSummaryService);

  /** Botón "Nueva cuenta" del bloque de pestañas (FR-022, FR-022b; A-141):
   *  dispara exactamente la misma navegación que el CTA "+ Crear pedido
   *  nuevo" de la sub-barra (spec 087) — `store.newOrderTableId()` ya
   *  resuelve a `selectedTableId()` cuando hay una mesa seleccionada, así
   *  que dentro del detalle siempre apunta a la mesa actual. */
  createNewOrderForTable(): void {
    const tableId = this.store.newOrderTableId();
    if (!tableId) return;
    // `existente: '1'` -- este botón solo se pinta cuando la mesa ya tiene un
    // pedido vivo (ver `@if` que envuelve esta barra). Se lo avisamos a
    // `orden-manual` por la URL para que bloquee ahí mismo mesa/tipo de
    // orden, en vez de que esa pantalla tenga que volver a preguntárselo al
    // backend con un fetch de pedidos que, viniendo de aquí, es información
    // que ya tenemos.
    this.router.navigate(['/dashboard/mesas-sesiones', tableId, 'orden-manual'], {
      queryParams: { existente: '1' },
    });
  }

  /** Spec 147 (FR-001/FR-002a) + spec 151 (ajuste post-implementación): ¿puede
   *  entregarse este pedido? Sin el módulo "cocina" activo, solo aplica a
   *  pedidos de mesa (`dining_table_id`, manual o QR) -- mostrador, Domicilio
   *  y Para llevar quedan `entregada`+`PAID` de una vez al cobrar
   *  (`checkout_and_send`, `orders/checkout.py` backend), no tienen un paso
   *  de entrega propio que mostrar aquí. Con el módulo "cocina" activo
   *  (spec 157, A-160, hallazgo post-implementación), `checkout_and_send` ya
   *  no despacha automáticamente TAKEAWAY/DELIVERY -- siguen su propio ciclo
   *  de cocina igual que una mesa, así que `canDeliverOrder` exige
   *  `kitchen_status === 'LISTO'` sin importar si hay mesa o no. */
  canDeliver(order: DiningOrder): boolean {
    return canDeliverOrder(order, this.planSummary.includes('cocina'));
  }

  /** Spec 151: ¿se muestra el badge de estado de cocina en el header del
   *  pedido? Solo con el módulo "cocina" activo y una orden que ya entró al
   *  tablero (`kitchen_status` no nulo). */
  showKitchenBadge(order: DiningOrder): boolean {
    return this.planSummary.includes('cocina') && !!order.kitchen_status;
  }

  /** Spec 150: ¿puede enviarse este pedido a la cola de cocina? Resuelve el
   *  gating del módulo de plan aquí (`PlanSummaryService.includes('cocina')`)
   *  y delega el resto del criterio en el helper puro `canSendToKitchen`. */
  canSendToKitchen(order: DiningOrder): boolean {
    return canSendToKitchen(order, this.planSummary.includes('cocina'));
  }

  /** A pedido del usuario: el clúster de botones de la cabecera (Recibir/
   *  Entregar, Enviar a cocina, Dividir cuenta) solo dibuja su divisor y
   *  espaciado en mobile cuando al menos uno de ellos va a mostrarse --
   *  evita una línea vacía cuando un pedido (p. ej. `cancelada`) no ofrece
   *  ninguna acción. */
  hasHeaderActions(order: DiningOrder): boolean {
    return (
      (order.status === 'pendiente' && order.channel === 'QR_MENU') ||
      (order.status !== 'cancelada' && this.canDeliver(order)) ||
      this.canSendToKitchen(order) ||
      (!order.paid && (order.items?.length ?? 0) > 1)
    );
  }

  /**
   * Ítems del pedido seleccionado -- incluido un pago QR por confirmar,
   * ahora que `selectTable()`/`orderTabs()` ya lo seleccionan como cualquier
   * otro pedido (a pedido del usuario). `store.cartView()` ya marca sus
   * ítems `kind: 'pending-review'` (ver `selectedOrderPending()` en el
   * store), así que este panel no necesita distinguir el caso aquí.
   */
  readonly cartItems = computed(() => this.store.cartView());

  readonly cartIsEmpty = computed(() => this.cartItems().length === 0);

  /** spec 087 (FR-004, A-88): el nombre del cliente se destaca en la
   *  cabecera del pedido. Si el pedido no trae `customer_name` (p. ej. mesa
   *  sin cliente capturado), sigue lo que el cajero escriba en "Facturar a
   *  nombre de" del panel de cobro (`billingCustomerName`) -- es la única
   *  forma de nombrar al cliente en ese caso, así que la cabecera debe
   *  reflejarlo en vez de quedarse fija en "Consumidor Final". */
  readonly displayCustomerName = computed(
    () =>
      this.store.customerName().trim() ||
      this.store.billingCustomerName().trim() ||
      'Consumidor Final',
  );

  /** Spec 036, US2, escenario 5: mismo criterio que ya usa
   *  `pos-checkout-panel.component.ts` para su propio modo de solo lectura
   *  (`getSidebarMode`, `dining.interface.ts`) — una orden QR (pagada o
   *  todavía por confirmar) no ofrece "+ Agregar producto". */
  readonly readOnly = computed(() => getSidebarMode(this.store.selectedOrder()) === 'resumen');

  /** Catálogo embebido visible (spec 036, FR-006/FR-007): nunca en modo de
   *  solo lectura, aunque `catalogOpen()` hubiera quedado en `true` de una
   *  orden distinta seleccionada antes en la misma mesa. */
  readonly showCatalog = computed(() => this.store.catalogOpen() && !this.readOnly());

  /**
   * Elegir una pestaña "Pedido N" sale de la vista agregada y enfoca ese
   * pedido (spec 049, D5) — reusa `selectOrder()` tal cual.
   *
   * Spec 156 (US1, a pedido del usuario): además, deja ESE pedido como el
   * único seleccionado para cobrar (`selectChargeOrderOnly`) -- elegir una
   * pestaña ya acota el cobro a ese pedido, sin ningún control aparte que
   * marcar/desmarcar. Sin elegir ninguna pestaña, se sigue cobrando todo lo
   * pendiente de la mesa (comportamiento por defecto, sin cambios).
   */
  selectOrderTab(orderId: string): void {
    this.store.showAllOrders.set(false);
    this.store.selectOrder(orderId);
    this.store.selectChargeOrderOnly(orderId);
  }

  /**
   * Spec 059, Historia 3: título de la cabecera — "Mesa N" con mesa
   * seleccionada (sin cambios), o el tipo de pedido sin mesa
   * ("Domicilio"/"Para llevar") cuando se seleccionó desde su tarjeta.
   */
  headerTitle(): string {
    const table = this.store.selectedTable();
    if (table) return 'Mesa ' + table.number;
    return this.store.selectedOrder()?.order_type === 'DELIVERY' ? 'Domicilio' : 'Para llevar';
  }

  /** Las mismas etiquetas que ve el comensal en el menú del QR. */
  statusLabel(status: KitchenStatus): string {
    return kitchenStatusLabel(status);
  }

  /** spec 146 (FR-002/FR-008, A-150): status/payment_status crudos de la
   *  orden de la pestaña activa, sin traducir — ver `store.selectedOrder()`. */
  readonly orderStatusLabel = orderStatusLabel;
  readonly orderStatusClass = orderStatusClass;
  readonly paymentStatusLabel = paymentStatusLabel;
  readonly paymentStatusClass = paymentStatusClass;
  /** spec 151 (ajuste post-implementación): estado del tablero de cocina. */
  readonly kitchenBoardStatusLabel = kitchenBoardStatusLabel;
  readonly kitchenBoardStatusClass = kitchenBoardStatusClass;

  /** spec 131: color del badge de preparación con los tokens del rediseño
   *  (research.md, "modelo de caja") en vez de `kitchenStatusClass()`
   *  (`order-status.util.ts`) -- esa función es compartida con el tablero de
   *  Órdenes y el Menú QR del comensal (fuera de alcance de este spec), así
   *  que no se toca; este mapeo vive solo aquí, local a esta plantilla. */
  statusStyle(status: KitchenStatus): string {
    switch (status) {
      case 'pendiente':
        return 'background:var(--terminal-color-warning-soft);color:var(--terminal-color-warning)';
      case 'entregado':
        return 'background:var(--terminal-color-success-soft);color:var(--terminal-color-success)';
      case 'cancelado':
        return 'background:var(--terminal-color-surface-elevated);color:var(--terminal-color-text-muted)';
    }
  }

  /** Separa el nombre del producto de su variante -- ver `splitVariantLabel()` en `menu-lookup.ts`. */
  splitVariantLabel = splitVariantLabel;

  /** Spec 148 (US2, T049): solo las filas de BORRADOR llevan `soldOut`. */
  rowSoldOut(it: ReturnType<PosTerminalStore['cartView']>[number]): string | null {
    return it.kind === 'draft' ? it.soldOut : null;
  }

  // ---------------------------------------------------------------------
  // Spec 164 (US2/US3): "Mover a cuenta…" / "Nueva cuenta" por ítem.
  // ---------------------------------------------------------------------

  /** Clave de la fila (`cartView()` key) cuyo picker de "Mover a cuenta…"
   *  está abierto; `null` si ninguno. */
  readonly movingItemKey = signal<string | null>(null);
  /** Clave de la fila cuyo picker de "Nueva cuenta" está abierto. */
  readonly splittingItemKey = signal<string | null>(null);
  /** Cantidad elegida en el picker abierto (de "Mover" o "Nueva cuenta");
   *  por defecto la cantidad total de la línea (mover/separar todo). */
  readonly transferQuantity = signal<number>(1);
  /** Orden destino elegida en el picker de "Mover a cuenta…". */
  readonly transferTargetOrderId = signal<string>('');

  /** Pestañas de la mesa que no son la seleccionada ni ya están pagadas --
   *  universo de destinos válidos para "Mover a cuenta…" (`_assert_not_paid`
   *  del backend rechaza mover hacia una ya cobrada). */
  otherOrderTabs() {
    const current = this.store.selectedOrderId();
    return this.store.orderTabs().filter((t) => t.id !== current && !t.paid);
  }

  /** Cantidad real de la línea (`OrderItem.quantity`), resuelta contra
   *  `store.orders()` -- para una card agrupada (spec 118), la cantidad de
   *  **una** de sus filas (`itemIds[0]`), igual que `voidPersistedItem`. */
  itemQuantity(itemIds: string[]): number {
    const id = itemIds[0];
    for (const o of this.store.orders()) {
      const item = (o.items ?? []).find((i) => i.id === id);
      if (item) return item.quantity;
    }
    return 1;
  }

  toggleMovePicker(key: string, itemIds: string[]): void {
    if (this.movingItemKey() === key) {
      this.movingItemKey.set(null);
      return;
    }
    this.splittingItemKey.set(null);
    this.movingItemKey.set(key);
    this.transferQuantity.set(this.itemQuantity(itemIds));
    this.transferTargetOrderId.set(this.otherOrderTabs()[0]?.id ?? '');
  }

  toggleSplitPicker(key: string, itemIds: string[]): void {
    if (this.splittingItemKey() === key) {
      this.splittingItemKey.set(null);
      return;
    }
    this.movingItemKey.set(null);
    this.splittingItemKey.set(key);
    this.transferQuantity.set(this.itemQuantity(itemIds));
  }

  onTransferQuantityInput(ev: Event): void {
    const value = Number((ev.target as HTMLInputElement).value);
    if (Number.isFinite(value) && value > 0) this.transferQuantity.set(value);
  }

  onTransferTargetChange(ev: Event): void {
    this.transferTargetOrderId.set((ev.target as HTMLSelectElement).value);
  }

  /** `undefined` cuando la cantidad elegida es el total de la línea (mover
   *  todo) -- el contrato del backend trata `quantity` ausente como "mover
   *  la cantidad total", y acepta igual el valor explícito completo. */
  private quantityOrFull(itemIds: string[]): number | undefined {
    const full = this.itemQuantity(itemIds);
    const chosen = this.transferQuantity();
    return chosen === full ? undefined : chosen;
  }

  confirmMove(itemIds: string[]): void {
    const orderId = this.store.selectedOrderId();
    const targetOrderId = this.transferTargetOrderId();
    if (!orderId || !targetOrderId) return;
    void this.store.moveItem(orderId, itemIds[0], targetOrderId, this.quantityOrFull(itemIds));
    this.movingItemKey.set(null);
  }

  confirmSplitToNew(itemIds: string[]): void {
    const orderId = this.store.selectedOrderId();
    if (!orderId) return;
    void this.store.splitItemToNewOrder(orderId, itemIds[0], this.quantityOrFull(itemIds));
    this.splittingItemKey.set(null);
  }
}
