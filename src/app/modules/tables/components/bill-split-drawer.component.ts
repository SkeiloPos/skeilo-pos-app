import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { PosTerminalStore } from '../services/pos-terminal.store';
import { splitVariantLabel } from '../services/menu-lookup';
import { CartItemOptionsComponent } from './cart-item-options.component';
import { QuantityStepperComponent } from './quantity-stepper.component';
import { ButtonComponent } from '../../../shared/atoms/button/button.component';
import { CheckboxComponent } from '../../../shared/atoms/checkbox/checkbox.component';
import { FormsModule } from '@angular/forms';

/**
 * HU-018 ("Dividir cuenta"): borrador local de cuentas de pago -- crear,
 * mover productos completos, repartir cantidades de una línea repetida,
 * unir y eliminar cuentas, todo instantáneo (sin llamada al backend, ver
 * `pos-terminal.store.ts` "HU-018"), y cobrar una cuenta o varias juntas.
 *
 * Reemplaza el carrito mientras está abierto (embebido en
 * `pos-order-panel.component.ts`, mismo patrón que `pos-catalog-drawer`).
 *
 * Sin modal por producto (a pedido del usuario): mover un producto completo
 * a una cuenta es un solo clic sobre su chip de letra en el pool; repartir
 * cantidades de una línea repetida entre dos cuentas es: asignarla entera a
 * una cuenta, bajarla con el stepper de esa cuenta (el sobrante vuelve al
 * pool automáticamente, `billSplitPoolLines()` ya lo deriva) y asignar ese
 * resto a otra cuenta -- sin cantidad a escribir a mano.
 */
@Component({
  selector: 'app-bill-split-drawer',
  standalone: true,
  imports: [
    FormsModule,
    CartItemOptionsComponent,
    QuantityStepperComponent,
    ButtonComponent,
    CheckboxComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex-1 flex flex-col min-h-0">
      <div
        class="flex items-center justify-between px-4 py-3 border-b shrink-0"
        style="border-color:var(--terminal-color-border)"
      >
        <h3
          style="font-family:Sora,ui-sans-serif,system-ui,sans-serif;font-size:16px;font-weight:700;color:var(--terminal-color-text-primary)"
        >
          Dividir cuenta
        </h3>
        <app-button
          variant="secondary"
          size="sm"
          icon="arrow_back"
          [disabled]="store.submitting()"
          (clicked)="store.closeBillSplit()"
        >
          Volver
        </app-button>
      </div>

      <!-- Totales siempre visibles (recomendación UX del pedido original):
           total del pedido que se está dividiendo y cuánto queda sin
           asignar a ninguna cuenta todavía. -->
      <div
        class="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 border-b shrink-0 text-[13px]"
        style="border-color:var(--terminal-color-border);color:var(--terminal-color-text-secondary)"
      >
        <span>Total pedido: <strong style="color:var(--terminal-color-text-primary)">{{ store.fmt(originalTotal()) }}</strong></span>
        <span>Sin asignar: <strong style="color:var(--terminal-color-text-primary)">{{ store.fmt(unassignedTotal()) }}</strong></span>
      </div>

      <div class="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-5">
        <!-- Pool: productos del pedido todavía sin asignar a ninguna cuenta,
             o parcialmente asignados (availableQty < qty original). -->
        <section>
          <div class="flex items-center justify-between gap-2 mb-2">
            <h4 class="text-[13px] font-semibold" style="color:var(--terminal-color-text-primary)">
              Productos disponibles
            </h4>
            @if (selectedPoolKeys().size > 0) {
              <app-button
                variant="primary"
                size="sm"
                icon="add"
                (clicked)="createAccountFromSelection()"
              >
                Nueva cuenta con {{ selectedPoolKeys().size }} seleccionados
              </app-button>
            }
          </div>

          <div class="divide-y divide-[var(--terminal-color-border)]">
            @for (row of pool(); track row.key) {
              @let parts = splitVariantLabel(row.name);
              <div class="py-2.5 flex items-start gap-2.5">
                <div class="w-5 h-5 shrink-0 mt-0.5">
                  @if (row.availableQty > 0) {
                    <app-checkbox
                      [ngModel]="selectedPoolKeys().has(row.key)"
                      (ngModelChange)="togglePoolKey(row.key)"
                      [ngModelOptions]="{ standalone: true }"
                    />
                  }
                </div>
                <div class="flex-1 min-w-0">
                  <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0">
                      <div class="flex items-center gap-1.5 flex-wrap">
                        <span class="font-bold text-[15px]" style="color:var(--terminal-color-text-primary)">
                          {{ row.availableQty }}x
                        </span>
                        <span class="font-semibold text-[14px]" style="color:var(--terminal-color-text-primary)">
                          {{ parts.product }}
                        </span>
                        @if (parts.variant) {
                          <span
                            class="text-[11px] font-semibold px-1.5 py-0.5 rounded-full"
                            style="background:var(--terminal-color-surface-elevated);color:var(--terminal-color-text-secondary)"
                            >{{ parts.variant }}</span
                          >
                        }
                        @if (row.availableQty < row.qty) {
                          <span class="text-[11px]" style="color:var(--terminal-color-text-muted)">
                            ({{ row.qty - row.availableQty }} ya asignadas de {{ row.qty }})
                          </span>
                        }
                      </div>
                      <app-cart-item-options [options]="row.options" [notes]="row.notes" />
                    </div>
                    <div class="text-right shrink-0 font-bold text-[14px]" style="color:var(--terminal-color-primary-text)">
                      {{ store.fmt(lineAvailableSubtotal(row)) }}
                    </div>
                  </div>

                  @if (row.availableQty > 0) {
                    <!-- Mover producto completo a una cuenta existente en un
                         clic (chip con la letra de la cuenta), o crear una
                         cuenta nueva solo con esta línea. -->
                    <div class="flex flex-wrap items-center gap-1.5 mt-1.5">
                      <span class="text-[11px]" style="color:var(--terminal-color-text-muted)">Mover a:</span>
                      @for (acc of accounts(); track acc.id) {
                        <button
                          type="button"
                          class="text-[11px] font-semibold w-6 h-6 rounded-full border"
                          style="border-color:var(--terminal-color-border);color:var(--terminal-color-text-secondary)"
                          [attr.aria-label]="'Mover todo a ' + acc.label"
                          [title]="'Mover todo a ' + acc.label"
                          (click)="store.assignAllToDraftAccount(acc.id, row.key)"
                        >
                          {{ acc.label.slice(-1) }}
                        </button>
                      }
                      <app-button
                        variant="ghost"
                        size="sm"
                        icon="add"
                        (clicked)="store.createDraftAccountFromLines([row.key])"
                      >
                        Nueva cuenta
                      </app-button>
                    </div>
                  }
                </div>
              </div>
            }
            @if (pool().length === 0) {
              <p class="py-6 text-center text-sm" style="color:var(--terminal-color-text-muted)">
                No hay productos en este pedido.
              </p>
            }
          </div>

          @if (selectedPoolKeys().size === 0) {
            <div class="mt-2">
              <app-button variant="ghost" size="sm" icon="add" (clicked)="store.createDraftAccount()">
                Cuenta vacía
              </app-button>
            </div>
          }
        </section>

        <!-- Cuentas en construcción -- cada una ya lista para cobrarse
             sola, o junto con otras (casilla de abajo). -->
        @if (accounts().length > 0) {
          <section>
            <h4 class="text-[13px] font-semibold mb-2" style="color:var(--terminal-color-text-primary)">
              Cuentas
            </h4>
            <div class="space-y-3">
              @for (acc of accounts(); track acc.id) {
                <div
                  class="border rounded-md p-3"
                  style="border-color:var(--terminal-color-border)"
                >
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
                      <span class="font-bold text-[14px]" style="color:var(--terminal-color-primary-text)">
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

                  <div class="mt-2 divide-y divide-[var(--terminal-color-border)]">
                    @for (line of acc.lines; track line.lineKey) {
                      <div class="py-2 flex items-center justify-between gap-2">
                        <div class="min-w-0 flex-1">
                          <div class="text-[13px] font-semibold truncate" style="color:var(--terminal-color-text-primary)">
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

                  <div class="mt-2">
                    <!-- HU-018: este clic NO completa el pago -- separa esta
                         cuenta en su propio pedido real y la deja
                         seleccionada para el panel de cobro ya existente
                         ("Cuenta de la mesa"), donde el cajero todavía elige
                         método de pago y confirma. "Cobrar esta cuenta"
                         sugería que el pago ya quedaba procesado en este
                         clic (a pedido del usuario). -->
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
          </section>
        }
      </div>

      @if (checkedAccountIds().size > 1) {
        <!-- HU-018: cobrar varias cuentas ya creadas en el borrador juntas,
             en una sola operación -- el requisito explícito de "menor
             fricción" del pedido original. -->
        <div
          class="px-4 py-3 border-t shrink-0"
          style="border-color:var(--terminal-color-border)"
        >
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
    </div>
  `,
})
export class BillSplitDrawerComponent {
  readonly store = inject(PosTerminalStore);
  readonly splitVariantLabel = splitVariantLabel;

  readonly pool = computed(() => this.store.billSplitPoolLines());
  readonly accounts = computed(() => this.store.draftAccountViews());

  readonly originalTotal = computed(() => this.pool().reduce((s, r) => s + r.subtotal, 0));
  readonly unassignedTotal = computed(() =>
    this.pool().reduce((s, r) => s + this.lineAvailableSubtotal(r), 0),
  );

  /** Estado puramente de esta pantalla (qué hay marcado ahora mismo) -- no
   *  vive en el store porque no describe el borrador en sí, solo cómo lo
   *  está mirando el cajero en este momento. */
  readonly selectedPoolKeys = signal<Set<string>>(new Set());
  readonly checkedAccountIds = signal<Set<string>>(new Set());

  lineAvailableSubtotal(row: ReturnType<PosTerminalStore['billSplitPoolLines']>[number]): number {
    const addonsShare = row.qty > 0 ? (row.addonsTotal / row.qty) * row.availableQty : 0;
    return row.unitPrice * row.availableQty + addonsShare;
  }

  lineHasMoreAvailable(lineKey: string): boolean {
    return (this.pool().find((r) => r.key === lineKey)?.availableQty ?? 0) > 0;
  }

  otherAccounts(accountId: string) {
    return this.accounts().filter((a) => a.id !== accountId);
  }

  togglePoolKey(key: string): void {
    this.selectedPoolKeys.update((set) => {
      const next = new Set(set);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  toggleAccountChecked(id: string): void {
    this.checkedAccountIds.update((set) => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  createAccountFromSelection(): void {
    const keys = [...this.selectedPoolKeys()];
    if (keys.length === 0) return;
    this.store.createDraftAccountFromLines(keys);
    this.selectedPoolKeys.set(new Set());
  }

  async chargeCheckedAccounts(): Promise<void> {
    const ids = [...this.checkedAccountIds()];
    if (ids.length === 0) return;
    await this.store.chargeDraftAccounts(ids);
    this.checkedAccountIds.set(new Set());
  }
}
