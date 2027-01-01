import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { PosTerminalStore } from '../services/pos-terminal.store';
import { DiningOrder, getSidebarMode } from '../interfaces/dining.interface';
import {
  canDeliverOrder,
  canSendToKitchen,
  kitchenBoardStatusLabel,
  kitchenBoardStatusSeverity,
} from '../../orders/order-status.util';
import { PlanSummaryService } from '../../plan/services/plan-summary.service';
import { PosCatalogDrawerComponent } from './pos-catalog-drawer.component';
import { CartItemRowComponent } from './cart-item-row.component';
import { BillSplitDrawerComponent } from './bill-split-drawer.component';
import { IconLucideComponent } from '../../../shared/atoms/icon-lucide/icon-lucide.component';
import { ButtonComponent } from '../../../shared/atoms/button/button.component';
import { TagComponent } from '../../../shared/atoms/tag/tag.component';
import { CheckboxComponent } from '../../../shared/atoms/checkbox/checkbox.component';
import { Tab, TabList, Tabs } from 'primeng/tabs';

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
  imports: [
    FormsModule,
    PosCatalogDrawerComponent,
    CartItemRowComponent,
    BillSplitDrawerComponent,
    IconLucideComponent,
    ButtonComponent,
    TagComponent,
    CheckboxComponent,
    Tabs,
    TabList,
    Tab,
  ],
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
        <p class="text-sm max-w-xs">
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
        <p class="text-sm max-w-xs">
          Esta mesa todavía no tiene ningún pedido. Usa "Crear pedido manual" para empezar uno.
        </p>
      </div>
    } @else {
      <div class="flex flex-col">
        <!-- Header: identidad + estados en una fila, acciones en su propia
             fila debajo (a pedido del usuario: antes compartían una sola
             franja y los estados competían visualmente con los botones) --
             siempre de solo lectura (spec 049, FR-006/FR-008). Banda propia
             con su propio border-bottom (mockup de referencia, tDetOn): no
             comparte padding/borde con el bloque "Cuentas" de abajo, que es
             una franja aparte. -->
        <!-- HU-018: toda esta franja (insignia/título/cliente, Entregar/
             Nueva cuenta/Dividir cuenta, "Enviar a cocina" y el renglón de
             domicilio) se oculta -- padding y borde incluidos, no solo su
             contenido -- mientras el borrador de "Dividir cuenta" está
             abierto, para no dejar una barra vacía encima -- sus acciones no
             aplican ahí (a pedido del usuario); el indicador de mesa +
             cliente se conserva en la cabecera del propio drawer
             (bill-split-drawer.component.ts). -->
        @if (!store.billSplitOpen()) {
        <div class="p-3 sm:p-4 border-b shrink-0" style="border-color:var(--terminal-color-border)">
          <div class="flex flex-col gap-2">
            <div class="flex items-start justify-between gap-2.5 flex-wrap">
              <!-- Título (insignia + nombre + cliente), siempre a la
                   izquierda -- identidad de la cuenta, elemento de mayor
                   jerarquía de esta franja. -->
              <div class="flex items-center gap-2.5 min-w-0">
                <!-- Insignia numerada: solo tiene sentido con una mesa real
                     (Domicilio/Para llevar no tienen un número que mostrar). -->
                @if (store.selectedTable(); as t) {
                  <span
                    class="w-10 h-10 rounded-[8px] flex items-center justify-center text-lg font-bold shrink-0"
                    style="background:var(--terminal-color-primary);color:var(--terminal-color-on-primary)"
                    >{{ t.number }}</span
                  >
                }
                <div class="min-w-0">
                  <h3
                    class="truncate"
                    style="font-family:Sora,ui-sans-serif,system-ui,sans-serif;font-size:16px;font-weight:700;color:var(--terminal-color-text-primary)"
                  >
                    {{ headerTitle() }}
                  </h3>
                  <span
                    class="flex items-center gap-1.5 text-sm font-medium leading-none"
                    style="color:var(--terminal-color-text-muted)"
                  >
                    <app-lucide-icon
                      name="user"
                      [size]="16"
                      style="color:var(--terminal-color-text-muted)"
                    />
                    {{ displayCustomerName() }}
                  </span>
                </div>
              </div>
              <!-- Grupo de estados + acciones de cabecera -- a pedido del
                   usuario: ya no comparte fila con "Enviar a cocina" (de
                   abajo); es información secundaria (los tags) junto a las
                   acciones de mayor jerarquía (Entregar/Recibir, Nueva
                   cuenta), para que no compitan con la fila completa de
                   abajo. Las etiquetas de estado se ocultan en mobile
                   (hidden sm:flex): ahí los mismos estados ya se muestran
                   junto al título "Pedido de la mesa" de la barra superior
                   (table-order-detail.component.ts), sin duplicarlos aquí
                   abajo. "Entregar"/"Recibir" y "Nueva cuenta" (a pedido del
                   usuario: ambos vivían en su propia fila/menú debajo; ahora
                   van directo acá, sin popup) SÍ quedan visibles en todos
                   los tamaños -- no son decorativos como las etiquetas, así
                   que no pueden desaparecer en mobile. -->
              <div class="flex items-center gap-1.5 flex-wrap shrink-0">
                <div class="hidden sm:flex items-center gap-1.5 flex-wrap">
                  @if (store.selectedOrder(); as o) {
                    <!-- spec 146 (FR-002/FR-008, A-150), retirado de acá a
                         pedido del usuario: el status/payment_status crudos
                         de la orden ya no se muestran como chip junto a
                         "Entregar"/"Nueva cuenta" -- competían visualmente
                         con esos botones. Ahora viven como lista explícita
                         ("Estado del pedido: …" / "Estado de pago: …") debajo
                         del título "Cuenta de la mesa"
                         (pos-checkout-panel.component.ts), que es donde el
                         cajero realmente los necesita para decidir el cobro. -->
                    @if (showKitchenBadge(o)) {
                      <!-- Spec 151 (ajuste post-implementación): estado del
                           tablero de cocina, visible fuera del tablero solo
                           con el módulo "cocina" activo para el tenant. -->
                      <app-tag
                        [label]="kitchenBoardStatusLabel(o.kitchen_status!)"
                        [severity]="kitchenBoardStatusSeverity(o.kitchen_status!)"
                      />
                    }
                  } @else if (store.selectedTableStatusMeta(); as meta) {
                    <app-tag [label]="meta.label" [severity]="meta.severity" />
                  }
                </div>
                @if (store.selectedOrder(); as o) {
                  <!-- A pedido del usuario: en mobile se apilan en columna,
                       con el mismo ancho entre sí (align-items: stretch del
                       flex-col, más fullWidth en cada botón para que el
                       <button> interno llene ese ancho); desde sm vuelven a
                       la fila original, ancho automático cada uno -- mismo
                       patrón que "Enviar a cocina" más abajo. -->
                  <div class="flex flex-col sm:flex-row gap-1.5 shrink-0">
                    <!-- "Recibir" es el primer paso para un pedido recién
                         llegado (pendiente -> confirmado) -- informativo, no
                         toca cocina ni pago. "Entregar" (spec 147,
                         FR-001/FR-002a/FR-011, única acción de entrega para
                         todo el pedido, idempotente -- también sirve como
                         "re-entregar" con ítems nuevos tras una primera
                         entrega) solo se habilita después de recibir, nunca
                         directo desde pendiente. A pedido del usuario: antes
                         de "Nueva cuenta", no en su propia fila debajo. -->
                    @if (o.status === 'pendiente' && o.channel === 'QR_MENU') {
                      <app-button
                        variant="primary"
                        size="sm"
                        [fullWidth]="true"
                        class="sm:w-auto"
                        [disabled]="store.submitting()"
                        (clicked)="store.receiveOrder(o.id)"
                        >Recibir</app-button
                      >
                    } @else if (o.status !== 'cancelada' && canDeliver(o)) {
                      <app-button
                        variant="primary"
                        size="sm"
                        [fullWidth]="true"
                        class="sm:w-auto"
                        [disabled]="store.submitting()"
                        (clicked)="store.deliverOrder(o.id)"
                        >Entregar</app-button
                      >
                    }
                    @if (store.selectedTableId() && o.paid) {
                      <!-- A pedido del usuario: reemplaza el menú "Más"
                           (antes "Acciones") -- sin popup, un solo botón
                           directo para "Nueva cuenta". Solo se ofrece con el
                           pedido actual ya pagado (o.paid, mismo criterio que
                           canSplitSelectedOrder -- no el status/payment_status
                           crudos, ver nota en pos-terminal.store.ts): mientras
                           sigue abierto, el mesero/cajero agrega a ESE
                           pedido, no abre uno nuevo en paralelo; recién al
                           cerrarlo con el cobro tiene sentido ofrecer una
                           cuenta aparte para la mesa (p. ej. clientes nuevos
                           sentándose ahí). -->
                      <app-button
                        variant="secondary"
                        size="sm"
                        icon="add"
                        [fullWidth]="true"
                        class="sm:w-auto"
                        (clicked)="createNewOrderForTable()"
                      >
                        Nueva cuenta
                      </app-button>
                    }
                    @if (store.canSplitSelectedOrder()) {
                      <!-- HU-018: restaura el punto de entrada de "Dividir
                           cuenta" (retirado en 1ec18e0) -- abre el borrador
                           local (store.openBillSplit()), reemplazando el
                           carrito mientras está abierto, sin tocar el
                           backend hasta cobrar alguna cuenta. -->
                      <app-button
                        variant="secondary"
                        size="sm"
                        icon="split"
                        [fullWidth]="true"
                        class="sm:w-auto"
                        (clicked)="store.openBillSplit()"
                      >
                        Dividir cuenta
                      </app-button>
                    }
                  </div>
                }
              </div>
            </div>
          </div>

          <!-- Spec 150 (FR-001/FR-002/FR-006): independiente de
               "Recibir"/"Entregar" -- un pedido puede necesitar enviarse a
               cocina sin importar si ya se "recibió" o se "entregó".
               Desaparece apenas se envía (!o.kitchen_status, dentro de
               canSendToKitchen). Sola en su propia fila (a pedido del
               usuario: "Recibir"/"Entregar"/"Nueva cuenta" se subieron a la
               cabecera de arriba). -->
          @if (store.selectedOrder(); as o) {
            <div
              class="flex flex-wrap items-center gap-2 justify-end shrink-0"
              [class.mt-1]="hasPrimaryActions(o)"
              [class.pt-3]="hasPrimaryActions(o)"
              [class.border-t]="hasPrimaryActions(o)"
              style="border-color:var(--terminal-color-border)"
            >
              @if (canSendToKitchen(o)) {
                <app-button
                  variant="primary"
                  [fullWidth]="true"
                  class="sm:w-auto"
                  [disabled]="store.submitting()"
                  (clicked)="store.sendToKitchen(o.id)"
                  >Enviar a cocina</app-button
                >
              }
            </div>
          }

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
        }

        <!-- Bloque "Cuentas" (FR-022, research.md punto 4): pestañas
             "Pedido N" para cambiar entre las cuentas de la mesa -- a pedido
             del usuario, ahora con los componentes de tabs de PrimeNG (Tabs/
             TabList/Tab, antes botones armados a mano) para heredar su
             navegación por teclado y semántica ARIA ya resueltas, en vez de
             reimplementarlas acá. Sin panel de tabs: estas pestañas solo
             eligen qué pedido ver (onOrderTabChange -> selectOrderTab), el
             contenido no vive dentro de cada panel sino más abajo en este
             mismo componente.
             "Nueva cuenta" y "Dividir cuenta" ya no viven aquí -- "Nueva
             cuenta" se movió a la cabecera, como botón directo (a pedido
             del usuario); "Dividir cuenta" se retiró de la UI.
             El badge de estado de pago (spec 156, US3) se quitó de
             la pestaña (a pedido del usuario): ese estado ya se ve en el tag
             de la cabecera para el pedido activo, y repetirlo por pestaña
             sobrecargaba el chip. Solo se pinta esta franja con 2+ pedidos
             en la mesa (store.orderTabs() ya resuelve eso: lista vacía con 1
             solo pedido) -- sin "Nueva cuenta" dentro, una franja con una
             sola pestaña no aportaría nada. -->
        @if (store.orderTabs().length > 0) {
          <div
            aria-label="Cuentas de la mesa"
            class="px-3 sm:px-5 border-b shrink-0"
            style="border-color:var(--terminal-color-border)"
          >
            <!-- showNavigators=false: pocas pestañas (una por pedido de la
                 mesa, nunca una lista larga) -- no hace falta scrollear con
                 flechas prev/next. -->
            <p-tabs
              [value]="store.selectedOrderId() ?? undefined"
              [showNavigators]="false"
              (valueChange)="onOrderTabChange($event)"
            >
              <p-tablist>
                @for (ot of store.orderTabs(); track ot.id) {
                  <p-tab [value]="ot.id">
                    <span class="inline-flex items-center gap-1.5">
                      <!-- A pedido del usuario: un pago QR por confirmar es
                           una pestaña más (ver orderTabs() en el store) --
                           este punto la distingue de un pedido ya
                           consumido/activo de un vistazo, sin pantalla
                           aparte. -->
                      @if (ot.pending) {
                        <span
                          class="inline-block w-1.5 h-1.5 rounded-full shrink-0"
                          style="background:var(--terminal-color-warning)"
                        ></span>
                      }
                      {{ ot.label }}
                    </span>
                  </p-tab>
                }
              </p-tablist>
            </p-tabs>
            @if (unpaidOrderTabsCount() > 1) {
              <!-- HU-018: cobrar juntas 2+ cuentas ya creadas en la mesa, en
                   una sola transacción (spec 156, chargeOrderIdsParam
                   extendido a un subconjunto arbitrario). Fila separada de
                   p-tabs (no una casilla dentro de cada p-tab) porque el
                   click de la casilla competiría con el propio gesto de
                   "ver esta pestaña" del tab. Marcar cualquiera de estas
                   casillas no cambia qué pedido se ve, solo qué se cobrará
                   -- hacer clic en una pestaña desmarca esta selección
                   múltiple (store.selectChargeOrderOnly() se dispara desde
                   onOrderTabChange y apaga el pin). -->
              <div class="flex flex-wrap items-center gap-x-4 gap-y-1.5 pb-2.5 text-[12px]">
                @for (ot of store.orderTabs(); track ot.id) {
                  @if (!ot.paid) {
                    <label class="inline-flex items-center gap-1.5 cursor-pointer select-none">
                      <app-checkbox
                        [ngModel]="store.selectedChargeOrderIds().has(ot.id)"
                        (ngModelChange)="store.toggleChargeOrderSelection(ot.id)"
                        [ngModelOptions]="{ standalone: true }"
                      />
                      <span style="color:var(--terminal-color-text-secondary)">
                        Cobrar {{ ot.label }}
                      </span>
                    </label>
                  }
                }
              </div>
            }
          </div>
        }

        @if (store.billSplitOpen()) {
          <!-- HU-018: borrador de "Dividir cuenta" -- reemplaza el carrito
               mientras está abierto, igual que el catálogo embebido de
               abajo; "← Volver"/"Cerrar" del propio drawer descarta el
               borrador sin tocar el backend (store.closeBillSplit()). -->
          <app-bill-split-drawer />
        } @else if (showCatalog()) {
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
              <!-- Tarjeta de producto reutilizable (a pedido del usuario,
                   Impeccable): misma estructura de 3 niveles (principal,
                   secundario, acciones) con o sin variante/toppings/nota --
                   ver cart-item-row.component.ts. El picker "Mover a
                   cuenta…" es estado exclusivo entre filas (solo una
                   abierta a la vez) y sigue viviendo acá, en el padre. -->
              <app-cart-item-row
                [item]="it"
                [soldOut]="rowSoldOut(it)"
                [otherOrderTabs]="otherOrderTabs()"
                [movePickerOpen]="movingItemKey() === it.key"
                [transferQuantity]="transferQuantity()"
                [maxTransferQuantity]="itemQuantity(itemIdsOf(it))"
                (toggleMove)="toggleMovePicker(it.key, itemIdsOf(it))"
                (confirmMove)="confirmMove(itemIdsOf(it))"
                (cancelMove)="movingItemKey.set(null)"
                (transferTargetChange)="onTransferTargetChange($event)"
                (transferQuantityInput)="onTransferQuantityInput($event)"
              />
            }
            @if (cartIsEmpty()) {
              <div class="text-center py-10 text-sm" style="color:var(--terminal-color-text-muted)">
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
              <app-button
                variant="secondary"
                icon="add"
                [fullWidth]="true"
                (clicked)="store.openCatalog()"
                >Agregar producto</app-button
              >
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
            <div
              class="p-4 pt-3 border-t shrink-0 flex flex-col gap-1.5"
              style="border-color:var(--terminal-color-border)"
            >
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
              <app-button
                variant="primary"
                [fullWidth]="true"
                [disabled]="store.submitting() || store.hasAffectedLines()"
                (clicked)="store.saveOrder()"
                >{{ store.submitting() ? 'Guardando…' : 'Guardar pedido' }}</app-button
              >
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

  /** A pedido del usuario: la fila de "Enviar a cocina" (única acción que
   *  queda en esta franja -- "Recibir"/"Entregar"/"Nueva cuenta" se subieron
   *  a la cabecera) solo dibuja su divisor y espaciado cuando esa acción va
   *  a mostrarse -- evita una línea vacía/un borde suelto cuando el pedido
   *  ya se envió a cocina o el módulo no está activo. */
  hasPrimaryActions(order: DiningOrder): boolean {
    return this.canSendToKitchen(order);
  }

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
   *  y Para llevar quedan `entregado`+`PAID` de una vez al cobrar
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

  /**
   * Ítems del pedido seleccionado -- incluido un pago QR por confirmar,
   * ahora que `selectTable()`/`orderTabs()` ya lo seleccionan como cualquier
   * otro pedido (a pedido del usuario). `store.cartView()` ya marca sus
   * ítems `kind: 'pending-review'` (ver `selectedOrderPending()` en el
   * store), así que este panel no necesita distinguir el caso aquí.
   */
  readonly cartItems = computed(() => this.store.cartView());

  readonly cartIsEmpty = computed(() => this.cartItems().length === 0);

  /** HU-018: gate público de la fila de casillas "Cobrar junto con otra
   *  cuenta" -- store.chargeableOrderIds() es privado, así que se cuenta
   *  directo sobre orderTabs() (ya filtra a 2+ pedidos de la cuenta activa). */
  readonly unpaidOrderTabsCount = computed(
    () => this.store.orderTabs().filter((ot) => !ot.paid).length,
  );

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

  /** Adaptador para `(valueChange)` de `p-tabs` (PrimeNG): su `value` admite
   *  `string | number | undefined` en general, pero acá cada `p-tab` solo usa
   *  el `id` (string) de `orderTabs()` como valor -- nunca llega otra cosa. */
  onOrderTabChange(value: string | number | undefined): void {
    if (typeof value === 'string') this.selectOrderTab(value);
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

  /** spec 151 (ajuste post-implementación): estado del tablero de cocina. */
  readonly kitchenBoardStatusLabel = kitchenBoardStatusLabel;
  readonly kitchenBoardStatusSeverity = kitchenBoardStatusSeverity;

  /** Spec 148 (US2, T049): solo las filas de BORRADOR llevan `soldOut`. */
  rowSoldOut(it: ReturnType<PosTerminalStore['cartView']>[number]): string | null {
    return it.kind === 'draft' ? it.soldOut : null;
  }

  // ---------------------------------------------------------------------
  // Spec 164 (US2): "Mover a cuenta…" por ítem.
  // ---------------------------------------------------------------------

  /** Clave de la fila (`cartView()` key) cuyo picker de "Mover a cuenta…"
   *  está abierto; `null` si ninguno. */
  readonly movingItemKey = signal<string | null>(null);
  /** Cantidad elegida en el picker abierto; por defecto la cantidad total de
   *  la línea (mover todo). */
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

  /** `itemIds` solo existe en una fila `kind: 'persisted'`/`'pending-review'`
   *  -- un `'draft'` todavía no tiene ID del backend. `app-cart-item-row`
   *  recibe este valor para TODAS las filas (el picker "Mover a cuenta…"
   *  solo se ofrece en la rama `'persisted'` de su propia plantilla), así que
   *  acá se resuelve con un array vacío para las demás en vez de forzar el
   *  tipo -- inerte para ellas, nunca se usa. */
  itemIdsOf(it: ReturnType<PosTerminalStore['cartView']>[number]): string[] {
    return 'itemIds' in it ? it.itemIds : [];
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
    this.movingItemKey.set(key);
    this.transferQuantity.set(this.itemQuantity(itemIds));
    this.transferTargetOrderId.set(this.otherOrderTabs()[0]?.id ?? '');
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
}
