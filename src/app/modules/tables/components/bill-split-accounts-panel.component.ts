import { ChangeDetectionStrategy, Component, Input, computed, inject } from '@angular/core';
import { PosTerminalStore } from '../services/pos-terminal.store';
import { QuantityStepperComponent } from './quantity-stepper.component';
import { ButtonComponent } from '../../../shared/atoms/button/button.component';

/**
 * HU-018 ("Dividir cuenta"): lista de cuentas borrador -- vive en la columna
 * derecha (`pos-checkout-panel.component.ts`, reemplazando ahí el cobro
 * normal mientras `store.billSplitOpen()`), no en el propio drawer de la
 * izquierda (`bill-split-drawer.component.ts`): a pedido del usuario, antes
 * se repetía la misma información de cuentas en ambas columnas a la vez.
 *
 * Un solo botón abajo ("Separar cuenta"/"Separar en N pedidos") separa TODAS
 * las cuentas borrador existentes en sus propios pedidos reales de una sola
 * vez -- a pedido del usuario, un botón "Separar y cobrar" por cada tarjeta
 * (más una selección por checkbox para "varias juntas") era ruido
 * innecesario cuando siempre se quiere separar el borrador completo. El
 * cobro de verdad (método de pago, confirmar) pasa después, en el panel de
 * cobro normal -- este botón solo separa, nunca cobra (de ahí el copy, antes
 * "Separar y cobrar").
 */
@Component({
  selector: 'app-bill-split-accounts-panel',
  standalone: true,
  imports: [QuantityStepperComponent, ButtonComponent],
  host: { class: 'flex-1 min-h-0 flex flex-col' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (showTitle) {
      <div class="flex items-center justify-between gap-2 mb-3 shrink-0">
        <h2
          style="font-family:Sora,ui-sans-serif,system-ui,sans-serif;font-size:18px;font-weight:700;color:var(--terminal-color-text-primary,#111827)"
        >
          Cuentas ({{ accounts().length }})
        </h2>
        <app-button variant="primary" size="sm" icon="add" (clicked)="store.createDraftAccount()">
          Nueva cuenta
        </app-button>
      </div>
    }

    @if (accounts().length === 0) {
      <p class="text-sm" style="color:var(--terminal-color-text-muted,#9ca3af)">
        Todavía no hay ninguna cuenta. Créala o asigna productos desde el panel de productos.
      </p>
    } @else {
      <div class="space-y-3 flex-1 min-h-0 overflow-y-auto">
        @for (acc of accounts(); track acc.id) {
          <div class="rounded-md p-3" style="background:var(--terminal-color-surface-elevated)">
            <div class="flex items-center justify-between gap-2">
              <span class="font-bold text-[14px]" style="color:var(--terminal-color-text-primary)">
                {{ acc.label }}
              </span>
              <div class="flex items-center gap-2 shrink-0">
                <span class="font-bold text-[14px]" style="color:var(--terminal-color-text-primary)">
                  {{ store.fmt(acc.total) }}
                </span>
                <app-button
                  variant="ghost"
                  size="sm"
                  icon="delete"
                  [disabled]="store.submitting()"
                  (clicked)="store.removeDraftAccount(acc.id)"
                  ariaLabel="Eliminar cuenta"
                />
              </div>
            </div>

            <div class="mt-2 space-y-2">
              @for (line of acc.lines; track line.lineKey) {
                <div class="flex items-center justify-between gap-2">
                  <div class="min-w-0 flex-1">
                    <div
                      class="text-[13px] font-semibold truncate"
                      style="color:var(--terminal-color-text-primary)"
                    >
                      {{ line.name }}
                    </div>
                    <div class="text-[12px]" style="color:var(--terminal-color-text-muted)">
                      {{ store.fmt(line.unitPrice) }} c/u · {{ store.fmt(line.subtotal) }}
                    </div>
                  </div>
                  <app-quantity-stepper
                    size="md"
                    [value]="line.qty"
                    [minusDisabled]="store.submitting()"
                    [plusDisabled]="store.submitting() || !lineHasMoreAvailable(line.lineKey)"
                    minusLabel="Quitar una unidad de esta cuenta"
                    plusLabel="Agregar una unidad a esta cuenta"
                    (increment)="store.incDraftAllocation(acc.id, line.lineKey)"
                    (decrement)="store.decDraftAllocation(acc.id, line.lineKey)"
                  />
                </div>
              }
            </div>

            @if (otherAccounts(acc.id).length > 0) {
              <div class="flex flex-wrap items-center gap-1.5 mt-2">
                <span class="text-[11px]" style="color:var(--terminal-color-text-muted)">Unir con:</span>
                @for (other of otherAccounts(acc.id); track other.id) {
                  <app-button
                    variant="ghost"
                    size="sm"
                    (clicked)="store.mergeDraftAccounts(acc.id, other.id)"
                  >
                    {{ other.label }}
                  </app-button>
                }
              </div>
            }
          </div>
        }
      </div>
    }

    @if (accounts().length > 0) {
      <!-- HU-018 (a pedido del usuario): un solo botón separa TODAS las
           cuentas borrador en sus propios pedidos reales de una sola vez --
           esto NO completa ningún pago, el cajero todavía elige método de
           pago y confirma después, en el panel de cobro ya existente
           ("Cuenta de la mesa"). -->
      <div class="pt-3 mt-3 border-t shrink-0" style="border-color:var(--terminal-color-border)">
        <app-button
          variant="primary"
          icon="split"
          [fullWidth]="true"
          [disabled]="store.submitting()"
          (clicked)="separateAccounts()"
        >
          {{
            accounts().length > 1
              ? 'Separar en ' + accounts().length + ' pedidos'
              : 'Separar cuenta'
          }}
        </app-button>
      </div>
    }
  `,
})
export class BillSplitAccountsPanelComponent {
  readonly store = inject(PosTerminalStore);

  @Input() showTitle = true;

  readonly accounts = computed(() => this.store.draftAccountViews());

  lineHasMoreAvailable(lineKey: string): boolean {
    return (this.store.billSplitPoolLines().find((r) => r.key === lineKey)?.availableQty ?? 0) > 0;
  }

  otherAccounts(accountId: string) {
    return this.accounts().filter((a) => a.id !== accountId);
  }

  async separateAccounts(): Promise<void> {
    const ids = this.accounts().map((a) => a.id);
    if (ids.length === 0) return;
    await this.store.chargeDraftAccounts(ids);
  }
}
