import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { PosTerminalStore } from '../services/pos-terminal.store';
import { OrderSummaryCardComponent } from './order-summary-card.component';
import { IconLucideComponent } from '../../../shared/atoms/icon-lucide/icon-lucide.component';

/**
 * Contenido de la tarjeta de mesas: grilla responsive de tarjetas (2 columnas
 * en móvil, 3 en tablet, 4 en escritorio, 5 en pantallas anchas) que envuelve
 * y hace scroll vertical — reemplaza el carrusel de una sola fila de la spec
 * 036. Las pestañas de tipo de orden (Mesas/Domicilios/Para llevar), el
 * buscador y el filtro de ocupación viven un nivel arriba, en la misma franja
 * de la sub-barra de `table-sessions.component.ts` (spec 131, fidelidad al
 * mockup de referencia: ahí es donde viven juntos en `isTerminal`) -- este
 * componente ya no los renderiza, solo reacciona a `store.orderTypeTab()`/
 * `store.filter()`/`store.search()`.
 */
@Component({
  selector: 'app-pos-tables-panel',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [OrderSummaryCardComponent, IconLucideComponent],
  template: `
    <div
      class="w-full min-w-0 h-full flex flex-col bg-[var(--terminal-color-canvas,#f4f6f9)] sm:bg-[var(--terminal-color-surface)]"
    >
      @if (store.orderTypeTab() === 'mesas') {
        <!-- Grilla que envuelve y hace scroll vertical (no un carrusel de una
             sola fila): auto-fill con celdas de 240px mínimo (mismo patrón que
             el mockup de referencia, isTerminal). En móvil, fondo del body (no
             el blanco de la tarjeta) para que las tarjetas de mesa resalten, y
             celdas más angostas + menos espaciado (ver order-summary-card.
             component.ts) para que quepan más mesas visibles a la vez. -->
        <div class="flex-1 min-w-0 overflow-y-auto p-3 sm:p-4">
          <div
            data-testid="mesas-grid"
            class="grid gap-2.5 sm:gap-4 grid-cols-[repeat(auto-fill,minmax(min(100%,190px),1fr))] sm:grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))]"
          >
            @for (t of store.tablesView(); track t.id) {
              <app-order-summary-card
                [title]="'Mesa ' + t.number"
                [statusLabel]="t.statusLabelShort"
                [statusClass]="t.chipClass"
                [statusSeverity]="t.chipSeverity"
                [paymentStatusLabel]="t.paymentStatusLabel"
                [paymentStatusClass]="t.paymentStatusClass"
                [paymentStatusSeverity]="t.paymentStatusSeverity"
                [kitchenStatusLabel]="t.kitchenStatusLabel"
                [kitchenStatusClass]="t.kitchenStatusClass"
                [kitchenStatusSeverity]="t.kitchenStatusSeverity"
                [secondaryLabel]="t.itemsLabel"
                [elapsedLabel]="t.elapsedLabel"
                [totalLabel]="t.totalLabel"
                [ordersCount]="t.ordersCount"
                [attendedByLabel]="t.attendedByLabel"
                [attendedByValue]="t.attendedByValue"
                [channelLabel]="t.channelLabel"
                [channelIcon]="t.channelIcon"
                [selected]="t.selected"
                (select)="goToTable(t)"
              />
            }
          </div>
          @if (store.noTablesFound()) {
            <p class="text-center text-[13px] py-8" style="color:var(--terminal-color-text-muted)">Sin resultados</p>
          }
        </div>
      } @else if (store.ordersByType(store.orderTypeTab()).length > 0) {
        <!-- Spec 059, Historia 2/3: pedidos Domicilio/Para llevar pendientes
             de cobro, mismo formato de tarjeta y de grilla que las mesas —
             seleccionar una abre su detalle y su cobro (Historia 3). -->
        <div class="flex-1 min-w-0 overflow-y-auto p-3 sm:p-4">
          <div
            class="grid gap-2.5 sm:gap-4 grid-cols-[repeat(auto-fill,minmax(min(100%,190px),1fr))] sm:grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))]"
          >
            @for (o of store.ordersByType(store.orderTypeTab()); track o.id) {
              <app-order-summary-card
                [title]="o.title"
                [statusLabel]="o.statusLabel"
                [statusClass]="o.statusClass"
                [statusSeverity]="o.statusSeverity"
                [paymentStatusLabel]="o.paymentStatusLabel"
                [paymentStatusClass]="o.paymentStatusClass"
                [paymentStatusSeverity]="o.paymentStatusSeverity"
                [kitchenStatusLabel]="o.kitchenStatusLabel"
                [kitchenStatusClass]="o.kitchenStatusClass"
                [kitchenStatusSeverity]="o.kitchenStatusSeverity"
                [secondaryLabel]="o.secondaryLabel"
                [elapsedLabel]="o.elapsedLabel"
                [totalLabel]="o.totalLabel"
                [attendedByLabel]="o.attendedByLabel"
                [attendedByValue]="o.attendedByValue"
                [channelLabel]="o.channelLabel"
                [channelIcon]="o.channelIcon"
                [selected]="o.id === store.selectedOrderId() && !store.selectedTableId()"
                (select)="goToStandaloneOrder(o.id)"
              />
            }
          </div>
        </div>
      } @else {
        <!-- FR-003/FR-009: listado vacío con mensaje claro, no un error ni
             una grilla en blanco sin explicación. -->
        <div class="flex flex-col items-center justify-center text-center p-8 gap-3" style="color:var(--terminal-color-text-muted)">
          <app-lucide-icon name="receipt" [size]="40" />
          <p class="text-[13px] max-w-xs">
            Todavía no hay ningún pedido de
            {{ store.orderTypeTab() === 'domicilios' ? 'domicilio' : 'para llevar' }} pendiente de
            cobro.
          </p>
        </div>
      }
    </div>
  `,
})
export class PosTablesPanelComponent {
  readonly store = inject(PosTerminalStore);
  private readonly router = inject(Router);

  /** El detalle de un pedido de mesa vive en su propia ruta
   *  (`table-order-detail.component.ts`). Pero una mesa libre (sin ningún
   *  pedido todavía) no tiene ningún detalle al que navegar -- a pedido del
   *  usuario, el click ahí solo selecciona la mesa en esta misma instancia de
   *  store (resalta la tarjeta vía `t.selected`), igual que antes del
   *  refactor por rutas; el CTA "Crear pedido nuevo" de la sub-barra ya usa
   *  `store.newOrderTableId()` (= `selectedTableId()`) para llevar esa mesa
   *  preseleccionada al formulario de orden manual.
   *
   * Una mesa "ocupada" sin pedidos (el comensal escaneó el QR y abrió una
   * sesión, pero nunca envió ningún pedido) SÍ tiene detalle al que navegar:
   * `pos-checkout-panel.component.ts` ya carga `sessionBill()` por mesa (no
   * por pedido) y ya ofrece "Liberar Mesa" con `bill.total === 0` -- antes de
   * este fix el cajero no tenía ningún camino para llegar ahí y liberarla si
   * el comensal se iba sin pedir nada. */
  goToTable(t: { id: string; ordersCount: number; status: string }): void {
    if (t.ordersCount > 0 || t.status === 'ocupada') {
      this.router.navigate(['/dashboard/mesas-sesiones', t.id]);
    } else {
      this.store.selectTable(t.id);
    }
  }

  /** Mismo criterio para un pedido sin mesa (Domicilio/Para llevar). */
  goToStandaloneOrder(orderId: string): void {
    this.router.navigate(['/dashboard/mesas-sesiones', 'pedido', orderId]);
  }
}
