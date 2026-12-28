import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, Input, computed, signal } from '@angular/core';
import { CartOptionLine } from '../services/pos-terminal.store';
import { IconLucideComponent } from '../../../shared/atoms/icon-lucide/icon-lucide.component';

/**
 * Opciones elegidas de una línea de carrito (agrupadas por el nombre de su
 * grupo, p. ej. "Toppings", "Sabores") + su nota de texto libre, si tiene --
 * extraído de `pos-order-panel.component.ts` (rediseño de ítems, a pedido
 * del usuario) para reutilizarlo tal cual en `manual-order-page.component.ts`
 * (antes mostraba ahí un bullet plano por opción vía `bulletsOf()`, sin
 * distinguir de qué grupo venía cada una ni qué era nota).
 *
 * Sin ítems `[]` ni nota: no renderiza nada.
 *
 * spec 087 (FR-017, D14): la nota por producto se define **una sola vez**
 * (`#notaTpl`) con un único estilo legible — 16px, semibold, multilínea — y se
 * reutiliza en las dos ramas de la plantilla. La nota general del pedido
 * (`order.notes`) no pasa por este componente.
 *
 * Rediseño (a pedido del usuario, Impeccable): la nota pasa de los tokens de
 * advertencia (`--terminal-color-warning-soft`) a los de información
 * (`--terminal-color-info`/`-soft`, misma fórmula de contraste en
 * `tokens.css`) — es una observación del comensal/mesero para quien prepara,
 * no una alerta del sistema. El ícono deja de ser el emoji ℹ️ (glifo unicode
 * como ícono, baneado por el floor de craft) y pasa a `app-lucide-icon`.
 */
@Component({
  selector: 'app-cart-item-options',
  standalone: true,
  imports: [NgTemplateOutlet, IconLucideComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let grupos = optionGroups();
    @if (grupos.length > 0) {
      <div
        class="border rounded-md px-2.5 py-2 space-y-1.5"
        style="border-color:var(--terminal-color-border,#e5e7eb)"
      >
        @for (g of grupos; track g.label ?? $index) {
          <div class="text-sm" style="color:var(--terminal-color-text-secondary,#4b5563)">
            @if (g.label) {
              <span class="font-semibold" style="color:var(--terminal-color-text-primary,#374151)"
                >{{ g.label }}:</span
              >
            }
            {{ g.items.join(', ') }}
          </div>
        }
        @if (notes) {
          <ng-container [ngTemplateOutlet]="notaTpl" />
        }
      </div>
    } @else if (notes) {
      <ng-container [ngTemplateOutlet]="notaTpl" />
    }

    <ng-template #notaTpl>
      <p data-testid="item-note" class="flex gap-2">
        <app-lucide-icon name="info" />
        <span>Nota: {{ notes }}</span>
      </p>
    </ng-template>
  `,
})
export class CartItemOptionsComponent {
  private readonly optionsSignal = signal<CartOptionLine[]>([]);
  @Input() set options(value: CartOptionLine[]) {
    this.optionsSignal.set(value);
  }
  @Input() notes: string | null = null;

  /**
   * Agrupa las opciones elegidas por el nombre de su grupo -- así el detalle
   * muestra a qué grupo pertenece cada selección, reutilizando el mismo
   * nombre que el comensal/mesero vio al elegirla, en vez de una lista plana
   * sin distinguir. Los componentes de un combo (sin grupo, `groupLabel:
   * null`) van todos juntos al final, sin etiqueta. El orden de aparición de
   * los grupos es el orden en que llegan las opciones.
   */
  readonly optionGroups = computed(() => {
    const order: (string | null)[] = [];
    const byLabel = new Map<string | null, string[]>();
    for (const o of this.optionsSignal()) {
      if (!byLabel.has(o.groupLabel)) {
        byLabel.set(o.groupLabel, []);
        order.push(o.groupLabel);
      }
      byLabel.get(o.groupLabel)!.push(o.text);
    }
    return order.map((label) => ({ label, items: byLabel.get(label)! }));
  });
}
