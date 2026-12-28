import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  HostBinding,
  Input,
  Output,
  inject,
} from '@angular/core';
import { PosTerminalStore } from '../services/pos-terminal.store';
import { kitchenStatusLabel } from '../../orders/order-status.util';
import { splitVariantLabel } from '../services/menu-lookup';
import { CartItemOptionsComponent } from './cart-item-options.component';
import { QuantityStepperComponent } from './quantity-stepper.component';
import { ButtonComponent } from '../../../shared/atoms/button/button.component';
import { TagComponent } from '../../../shared/atoms/tag/tag.component';

/** Una línea del carrito, tal cual la expone `PosTerminalStore.cartView()`. */
type CartViewItem = ReturnType<PosTerminalStore['cartView']>[number];

/**
 * Tarjeta de producto del carrito -- extraída de `pos-order-panel.component.ts`
 * (rediseño a pedido del usuario, Impeccable) para que toda línea (con o sin
 * variante/toppings/nota) comparta la misma estructura de 3 niveles: principal
 * (cantidad, nombre, variante, importe, estado de preparación), secundario
 * (precio unitario, adicionales, promo, personalizaciones/nota) y acciones
 * (siempre en la misma esquina, con menos protagonismo que antes -- `ghost` en
 * vez de `danger` para "Eliminar"/"Anular", ver skill Impeccable: craft-floor).
 *
 * Inyecta `PosTerminalStore` directamente (mismo patrón que
 * `pos-checkout-panel.component.ts`) para `fmt()` y las acciones propias de
 * CADA fila (incrementar/decrementar borrador, eliminar, anular) -- solo el
 * picker "Mover a cuenta…" sale por `@Output`, porque es estado EXCLUSIVO
 * entre filas (una sola fila con el picker abierto a la vez) que debe seguir
 * viviendo en el padre (`PosOrderPanelComponent`), igual que
 * `viewingCheckout`/`editandoFacturacion` en `pos-checkout-panel.component.ts`.
 */
@Component({
  selector: 'app-cart-item-row',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CartItemOptionsComponent, QuantityStepperComponent, ButtonComponent, TagComponent],
  host: { class: 'py-3 flex items-start gap-3' },
  // Nota: `[class.-mx-2]`/`[class.px-2]`/`[style.background/border-left]` del
  // host (abajo, vía @HostBinding) -- fuera de alcance de este rediseño: el
  // aviso de "Agotado" no lo toca el brief, se preserva tal cual estaba en
  // `pos-order-panel.component.ts`.
  template: `
    @let parts = splitVariantLabel(item.name);
    <div
      class="shrink-0 w-9 h-9 rounded-[8px] flex items-center justify-center text-sm font-bold"
      style="background:var(--terminal-color-primary-soft);color:var(--terminal-color-primary-text)"
    >
      {{ item.qty }}x
    </div>
    <div class="flex-1 min-w-0">
      @if (soldOut) {
        <div class="flex items-center justify-between gap-2">
          <span class="text-[12px] font-semibold" style="color:var(--terminal-color-error,#e11d48)"
            >Agotado: {{ soldOut }}</span
          >
          <app-button variant="danger" size="sm" (clicked)="store.removeDraft(item.key)"
            >Quitar</app-button
          >
        </div>
      }

      <!-- Nivel principal: cantidad (insignia, arriba) + nombre/variante a la
           izquierda, importe total a la derecha. -->
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="font-bold text-[16px]" style="color:var(--terminal-color-text-primary)">{{
              parts.product
            }}</span>
            @if (parts.variant) {
              <span
                class="text-[12px] font-semibold px-1.5 py-0.5 rounded-full"
                style="background:var(--terminal-color-surface-elevated);color:var(--terminal-color-text-secondary)"
                >{{ parts.variant }}</span
              >
            }
          </div>
        </div>
        <div class="text-right shrink-0">
          @if (item.promo; as promo) {
            <div class="flex items-center justify-end gap-1.5">
              <span
                class="line-through text-sm font-mono"
                style="color:var(--terminal-color-text-muted)"
                >{{ store.fmt(promo.originalAmount) }}</span
              >
              <span
                class="font-bold text-[16px]"
                style="color:var(--terminal-color-primary-text)"
                >{{ store.fmt(promo.discountedAmount) }}</span
              >
            </div>
          } @else {
            <!-- Mockup de referencia (tDetOn, l.sub): el importe de la línea
                 siempre va en el color de marca, con o sin promoción. -->
            <div class="font-bold text-[16px]" style="color:var(--terminal-color-primary-text)">
              {{ store.fmt(item.subtotal) }}
            </div>
          }
        </div>
      </div>

      <!-- Nivel secundario: precio unitario, adicionales y promo a la
           izquierda, estado de preparación a la derecha -- misma fila
           (items-center), para que el tag quede alineado verticalmente con
           ese texto aunque envuelva a dos líneas (a pedido del usuario). -->
      <div class="flex items-center justify-between gap-2 mt-1">
        <div
          class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm"
          style="color:var(--terminal-color-text-muted)"
        >
          <span>{{ store.fmt(item.unitPrice) }} c/u</span>
          @if (item.promo; as promo) {
            <!-- spec 115 (A-129): mismo formato de condición que ya usa
                 product-select.component.ts (data-testid="variant-promo"). -->
            <span
              class="inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded whitespace-nowrap w-fit"
              style="background:var(--terminal-color-primary-soft);color:var(--terminal-color-primary-text)"
              >{{ promo.badge }}</span
            >
          }
          @if (item.addonsTotal > 0) {
            <!-- spec 089 (A-94): adicionales del Menú QR, cobrados una vez por línea. -->
            <span>+ {{ store.fmt(item.addonsTotal) }} adicionales</span>
          }
        </div>
        @if (item.kitchenStatus; as estado) {
          <!-- A pedido del usuario: severidad fija "secondary" (gris), no el
               color semántico por estado -- el estado de preparación por
               ítem es informativo de bajo perfil, no debe competir
               visualmente con los estados reales de la orden (cabecera/lista
               "Cobrar pedido"). -->
          <app-tag class="shrink-0" [label]="kitchenStatusLabel(estado)" severity="secondary" />
        }
      </div>

      <!-- Personalizaciones (agrupadas por grupo) + nota de texto libre. -->
      <div class="mt-1.5">
        <app-cart-item-options [options]="item.options" [notes]="item.notes" />
      </div>

      <!-- Acciones: siempre en la misma esquina (abajo a la derecha), menos
           protagonismo que antes -- "Eliminar"/"Anular" en ghost, no danger
           grande (a pedido del usuario: no deben competir con "Entregar"). -->
      @if (item.kind === 'draft') {
        <div class="flex items-center justify-between pt-2">
          <app-quantity-stepper
            size="md"
            [value]="item.qty"
            minusLabel="Quitar uno"
            plusLabel="Añadir uno"
            (decrement)="store.decDraft(item.key)"
            (increment)="store.incDraft(item.key)"
          />
          <app-button variant="ghost" size="sm" (clicked)="store.removeDraft(item.key)">
            <span style="color:var(--terminal-color-error,#e11d48)">Eliminar</span>
          </app-button>
        </div>
      } @else if (item.kind === 'persisted') {
        <div class="flex items-center justify-end pt-2">
          <div class="flex items-center gap-2">
            <!-- Spec 164 (US2): "Mover a cuenta…" por ítem -- solo líneas
                 sueltas (no combos) de un pedido sin cobrar, con al menos otra
                 cuenta en la mesa. -->
            @if (!store.selectedOrder()?.paid && !item.comboId && otherOrderTabs.length > 0) {
              <app-button variant="secondary" size="sm" (clicked)="toggleMove.emit()"
                >Mover a cuenta…</app-button
              >
            }
            @if (!store.selectedOrder()?.paid && !item.ready) {
              <app-button
                variant="ghost"
                size="sm"
                (clicked)="
                  item.comboId
                    ? store.voidPersistedCombo(item.comboId)
                    : store.voidPersistedItem(item.itemIds[0])
                "
              >
                <span style="color:var(--terminal-color-error,#e11d48)">Anular</span>
              </app-button>
            }
          </div>
        </div>
        <!-- Picker inline de "Mover a cuenta…": destino (otra pestaña de la
             mesa) + cantidad si la línea tiene más de 1 unidad. -->
        @if (movePickerOpen) {
          <div
            class="mt-2 p-3 rounded-[8px] border flex flex-col gap-2"
            style="border-color:var(--terminal-color-border)"
          >
            <label class="text-sm font-semibold" style="color:var(--terminal-color-text-secondary)">
              Mover a
            </label>
            <select
              (change)="transferTargetChange.emit($event)"
              class="text-sm rounded-[6px] border px-2 py-1.5 bg-transparent"
              style="border-color:var(--terminal-color-border-strong);color:var(--terminal-color-text-primary)"
            >
              @for (t of otherOrderTabs; track t.id) {
                <option [value]="t.id">{{ t.label }}</option>
              }
            </select>
            @if (maxTransferQuantity > 1) {
              <label
                class="text-sm font-semibold"
                style="color:var(--terminal-color-text-secondary)"
              >
                Cantidad (máx. {{ maxTransferQuantity }})
              </label>
              <input
                type="number"
                min="1"
                [max]="maxTransferQuantity"
                [value]="transferQuantity"
                (input)="transferQuantityInput.emit($event)"
                class="text-sm rounded-[6px] border px-2 py-1.5 bg-transparent"
                style="border-color:var(--terminal-color-border-strong);color:var(--terminal-color-text-primary)"
              />
            }
            <div class="flex items-center gap-2 pt-1">
              <app-button
                variant="primary"
                size="sm"
                class="flex-1 block"
                [fullWidth]="true"
                [disabled]="store.submitting()"
                (clicked)="confirmMove.emit()"
                >Confirmar</app-button
              >
              <app-button
                variant="secondary"
                size="sm"
                class="flex-1 block"
                [fullWidth]="true"
                (clicked)="cancelMove.emit()"
                >Cancelar</app-button
              >
            </div>
          </div>
        }
        <!-- 'pending-review' (pago QR sin confirmar): sin fila de acciones --
             el pedido todavía no se envió a cocina. -->
      }
    </div>
  `,
})
export class CartItemRowComponent {
  readonly store = inject(PosTerminalStore);

  @Input({ required: true }) item!: CartViewItem;
  @Input() soldOut: string | null = null;
  @Input() otherOrderTabs: { id: string; label: string }[] = [];
  @Input() movePickerOpen = false;
  @Input() transferQuantity = 1;
  @Input() maxTransferQuantity = 1;

  @Output() readonly toggleMove = new EventEmitter<void>();
  @Output() readonly confirmMove = new EventEmitter<void>();
  @Output() readonly cancelMove = new EventEmitter<void>();
  @Output() readonly transferTargetChange = new EventEmitter<Event>();
  @Output() readonly transferQuantityInput = new EventEmitter<Event>();

  splitVariantLabel = splitVariantLabel;
  kitchenStatusLabel = kitchenStatusLabel;

  /** Mismo tratamiento de "Agotado" que tenía la fila inline en
   *  `pos-order-panel.component.ts` -- fuera de alcance de este rediseño,
   *  preservado tal cual sobre el host de la tarjeta. */
  @HostBinding('class.-mx-2') get soldOutMarginClass(): boolean {
    return !!this.soldOut;
  }
  @HostBinding('class.px-2') get soldOutPaddingClass(): boolean {
    return !!this.soldOut;
  }
  @HostBinding('style.background') get soldOutBackground(): string {
    return this.soldOut ? 'var(--terminal-color-error-soft,#fee2e2)' : '';
  }
  @HostBinding('style.border-left') get soldOutBorderLeft(): string {
    return this.soldOut ? '2px solid var(--terminal-color-error,#e11d48)' : '';
  }
}
