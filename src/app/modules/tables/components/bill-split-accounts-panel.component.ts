import { ChangeDetectionStrategy, Component, Input, computed, inject, signal } from '@angular/core';
import { PosTerminalStore } from '../services/pos-terminal.store';
import { QuantityStepperComponent } from './quantity-stepper.component';
import { ButtonComponent } from '../../../shared/atoms/button/button.component';
import { CheckboxComponent } from '../../../shared/atoms/checkbox/checkbox.component';
import { FormsModule } from '@angular/forms';

/**
 * HU-018 ("Dividir cuenta"): lista de cuentas borrador + cobro (una o varias
 * juntas) -- vive en la columna derecha (`pos-checkout-panel.component.ts`,
 * reemplazando ahí el cobro normal mientras `store.billSplitOpen()`), no en
 * el propio drawer de la izquierda (`bill-split-drawer.component.ts`): a
 * pedido del usuario, antes se repetía la misma información de cuentas en
 * ambas columnas a la vez.
 */
@Component({
  selector: 'app-bill-split-accounts-panel',
  standalone: true,
  imports: [FormsModule, QuantityStepperComponent, ButtonComponent, CheckboxComponent],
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
              <label class="inline-flex items-center gap-2 cursor-pointer select-none min-w-0">
                @if (accounts().length > 1) {
                  <app-checkbox
                    [ngModel]="checkedAccountIds().has(acc.id)"
                    (ngModelChange)="toggleAccountChecked(acc.id)"
                    [ngModelOptions]="{ standalone: true }"
                  />
                }
                <span class="font-bold text-[14px]" style="color:var(--terminal-color-text-primary)">
                  {{ acc.label }}
                </span>
              </label>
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

            <div class="mt-3">
              <!-- HU-018: este clic NO completa el pago -- separa esta
                   cuenta en su propio pedido real y la deja seleccionada
                   para el panel de cobro ya existente ("Cuenta de la
                   mesa"), donde el cajero todavía elige método de pago y
                   confirma. -->
              <app-button
                variant="primary"
                size="sm"
                icon="split"
                [fullWidth]="true"
                [disabled]="store.submitting() || acc.lines.length === 0"
                (clicked)="store.chargeDraftAccounts([acc.id])"
              >
                Separar y cobrar
              </app-button>
            </div>
          </div>
        }
      </div>
    }

    @if (checkedAccountIds().size > 1) {
      <!-- HU-018: cobrar varias cuentas ya creadas en el borrador juntas, en
           una sola operación -- el requisito explícito de "menor fricción"
           del pedido original. -->
      <div class="pt-3 mt-3 border-t shrink-0" style="border-color:var(--terminal-color-border)">
        <app-button
          variant="primary"
          icon="split"
          [fullWidth]="true"
          [disabled]="store.submitting()"
          (clicked)="chargeCheckedAccounts()"
        >
          Separar y cobrar {{ checkedAccountIds().size }} cuentas juntas
        </app-button>
      </div>
    }
  `,
})
export class BillSplitAccountsPanelComponent {
  readonly store = inject(PosTerminalStore);

  @Input() showTitle = true;

  readonly accounts = computed(() => this.store.draftAccountViews());
  readonly checkedAccountIds = signal<Set<string>>(new Set());

  lineHasMoreAvailable(lineKey: string): boolean {
    return (this.store.billSplitPoolLines().find((r) => r.key === lineKey)?.availableQty ?? 0) > 0;
  }

  otherAccounts(accountId: string) {
    return this.accounts().filter((a) => a.id !== accountId);
  }

  toggleAccountChecked(id: string): void {
    this.checkedAccountIds.update((set) => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async chargeCheckedAccounts(): Promise<void> {
    const ids = [...this.checkedAccountIds()];
    if (ids.length === 0) return;
    await this.store.chargeDraftAccounts(ids);
    this.checkedAccountIds.set(new Set());
  }
}
