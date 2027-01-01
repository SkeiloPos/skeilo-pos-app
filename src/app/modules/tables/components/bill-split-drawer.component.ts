import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { PosTerminalStore } from '../services/pos-terminal.store';
import { splitVariantLabel } from '../services/menu-lookup';
import { CartItemOptionsComponent } from './cart-item-options.component';
import { QuantityStepperComponent } from './quantity-stepper.component';
import { ButtonComponent } from '../../../shared/atoms/button/button.component';
import { CheckboxComponent } from '../../../shared/atoms/checkbox/checkbox.component';
import { FormsModule } from '@angular/forms';
import { InputNumber } from 'primeng/inputnumber';

const NEW_ACCOUNT = '__new__';

/**
 * HU-018 ("Dividir cuenta"): borrador local de cuentas de pago -- crear,
 * mover productos completos, repartir cantidades de una línea repetida,
 * unir y eliminar cuentas, todo instantáneo (sin llamada al backend, ver
 * `pos-terminal.store.ts` "HU-018"), y cobrar una cuenta o varias juntas.
 *
 * Reemplaza el carrito mientras está abierto (embebido en
 * `pos-order-panel.component.ts`, mismo patrón que `pos-catalog-drawer`).
 *
 * Rediseño visual (a pedido del usuario): la asignación de un producto del
 * pool a una cuenta pasa de chips de letra repetidos por fila a un único
 * picker inline "Asignar" -- mismo patrón que el "Mover a cuenta…" de
 * `cart-item-row.component.ts` (select de destino + cantidad opcional +
 * Confirmar/Cancelar, exclusivo: una sola fila abierta a la vez). Sin
 * modal por producto, y "+ Nueva cuenta" vive en un solo lugar (cabecera de
 * "Cuentas" o como destino dentro de ese mismo picker).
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
    InputNumber,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex-1 flex flex-col min-h-0">
      <div
        class="flex items-center justify-between gap-3 flex-wrap px-4 py-3 border-b shrink-0"
        style="border-color:var(--terminal-color-border)"
      >
        <!-- A pedido del usuario: la franja de mesa/cliente se oculta en
             pos-order-panel.component.ts mientras este borrador está
             abierto (sus acciones -- Entregar/Nueva cuenta/Dividir cuenta
             -- no aplican acá); ese indicador se conserva acá, junto al
             título, para no perder de vista sobre qué mesa se está
             trabajando. -->
        <div class="flex items-center gap-2.5 min-w-0">
          @if (store.selectedTable(); as t) {
            <span
              class="w-8 h-8 rounded-[8px] flex items-center justify-center text-sm font-bold shrink-0"
              style="background:var(--terminal-color-primary);color:var(--terminal-color-on-primary)"
              >{{ t.number }}</span
            >
          }
          <div class="min-w-0">
            <h3
              class="truncate"
              style="font-family:Sora,ui-sans-serif,system-ui,sans-serif;font-size:16px;font-weight:700;color:var(--terminal-color-text-primary)"
            >
              Dividir cuenta
            </h3>
            <span class="text-[12px] truncate block" style="color:var(--terminal-color-text-muted)">
              {{ displayCustomerName() }}
            </span>
          </div>
        </div>
        <!-- Resumen ("Total pedido"/"Sin asignar") subido a esta misma
             cabecera, junto al título (a pedido del usuario): no aportaba
             lo suficiente como para justificar su propia franja aparte --
             "Sin asignar" conserva la señal de color (ámbar mientras falta,
             neutro cuando ya todo tiene cuenta), solo que ahora más
             compacta, sin tocar el cálculo en sí. -->
        <div class="flex items-center gap-4 shrink-0">
          <div class="text-right">
            <div class="text-[11px]" style="color:var(--terminal-color-text-muted)">
              Total pedido
            </div>
            <div class="text-[14px] font-bold" style="color:var(--terminal-color-text-primary)">
              {{ store.fmt(originalTotal()) }}
            </div>
          </div>
          <div class="text-right">
            <div class="text-[11px]" style="color:var(--terminal-color-text-muted)">
              Sin asignar
            </div>
            <div
              class="text-[14px] font-bold"
              [style.color]="
                unassignedTotal() > 0
                  ? 'var(--terminal-color-warning)'
                  : 'var(--terminal-color-text-primary)'
              "
            >
              {{ store.fmt(unassignedTotal()) }}
            </div>
          </div>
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
      </div>

      <div class="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-6">
        <!-- Pool: solo lo que todavía queda por asignar (availableQty > 0)
             -- un producto ya totalmente asignado no aporta nada acá, ya
             está representado dentro de su cuenta. -->
        <section>
          <div class="flex items-center justify-between gap-2 mb-2">
            <h4 class="text-[13px] font-semibold" style="color:var(--terminal-color-text-primary)">
              Productos disponibles
            </h4>
            @if (selectedPoolKeys().size > 0) {
              <app-button
                variant="secondary"
                size="sm"
                icon="group"
                (clicked)="createAccountFromSelection()"
              >
                Agrupar {{ selectedPoolKeys().size }} en cuenta nueva
              </app-button>
            }
          </div>

          <div class="space-y-1">
            @for (row of pool(); track row.key) {
              @let parts = splitVariantLabel(row.name);
              <div class="py-2 flex items-start gap-2.5">
                <div class="w-5 h-5 shrink-0 mt-0.5">
                  <app-checkbox
                    [ngModel]="selectedPoolKeys().has(row.key)"
                    (ngModelChange)="togglePoolKey(row.key)"
                    [ngModelOptions]="{ standalone: true }"
                  />
                </div>
                <div class="flex-1 min-w-0">
                  <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0">
                      <div class="flex items-center gap-1.5 flex-wrap">
                        <span
                          class="font-semibold text-[14px]"
                          style="color:var(--terminal-color-text-primary)"
                        >
                          {{ parts.product }}
                        </span>
                        @if (parts.variant) {
                          <span
                            class="text-[11px] font-semibold px-1.5 py-0.5 rounded-full"
                            style="background:var(--terminal-color-surface-elevated);color:var(--terminal-color-text-secondary)"
                            >{{ parts.variant }}</span
                          >
                        }
                      </div>
                      <div class="text-[12px]" style="color:var(--terminal-color-text-muted)">
                        {{ row.availableQty }}x disponibles ·
                        {{ store.fmt(lineAvailableSubtotal(row)) }}
                        @if (row.availableQty < row.qty) {
                          · {{ row.qty - row.availableQty }} de {{ row.qty }} ya asignadas
                        }
                      </div>
                      <app-cart-item-options [options]="row.options" [notes]="row.notes" />
                    </div>
                    @if (accounts().length > 0) {
                      <!-- A pedido del usuario: sin ninguna cuenta creada
                           todavía no hay destino al que asignar (la opción
                           "+ Nueva cuenta" del picker solo tiene sentido como
                           destino ALTERNATIVO cuando ya existe al menos una)
                           -- se crea la primera desde "Nueva cuenta" arriba
                           o agrupando selección. -->
                      <app-button
                        variant="secondary"
                        size="sm"
                        icon="arrow-left-right"
                        (clicked)="assigningLineKey() === row.key ? closeAssign() : openAssign(row)"
                      >
                        Asignar
                      </app-button>
                    }
                  </div>

                  @if (assigningLineKey() === row.key) {
                    <!-- Mismo patrón que "Mover a cuenta…" de
                         cart-item-row.component.ts: select de destino +
                         cantidad opcional (solo si hay más de 1 disponible)
                         + Confirmar/Cancelar, sin modal. -->
                    <div
                      class="mt-2 p-3 rounded-[8px] border flex flex-col gap-2"
                      style="border-color:var(--terminal-color-border)"
                    >
                      <label
                        class="text-sm font-semibold"
                        style="color:var(--terminal-color-text-secondary)"
                      >
                        Asignar a
                      </label>
                      <!-- Preselección vía [selected] en cada <option>, no
                           [value] en el <select> -- con un único <option>
                           recién creado (sin otras cuentas todavía) el
                           binding [value] del <select> no alcanza a aplicar
                           sobre un hijo creado en la misma pasada (se
                           verificó con un test: el <select> quedaba vacío a
                           pesar de que la opción ya tenía el value
                           correcto). -->
                      <select
                        (change)="onAssignTargetChange($event)"
                        class="text-sm rounded-[6px] border px-2 py-1.5 bg-transparent"
                        style="border-color:var(--terminal-color-border-strong);color:var(--terminal-color-text-primary)"
                      >
                        @for (acc of accounts(); track acc.id) {
                          <option [value]="acc.id" [selected]="acc.id === assignTargetId()">
                            {{ acc.label }}
                          </option>
                        }
                        <option
                          [value]="newAccountValue"
                          [selected]="newAccountValue === assignTargetId()"
                        >
                          + Nueva cuenta
                        </option>
                      </select>
                      @if (row.availableQty > 1) {
                        <label
                          class="text-sm font-semibold"
                          style="color:var(--terminal-color-text-secondary)"
                        >
                          Cantidad (máx. {{ row.availableQty }})
                        </label>
                        <!-- PrimeNG InputNumber con botones +/- (a pedido del
                             usuario): más accesible en móvil que escribir un
                             número a mano -- el stepper ya usado para las
                             líneas de cada cuenta (quantity-stepper.component.ts)
                             no sirve acá porque ese es +/-1 sin edición
                             directa, y acá además hace falta un tope de
                             cantidad disponible que PrimeNG ya resuelve solo. -->
                        <p-inputnumber
                          [ngModel]="assignQuantity()"
                          (ngModelChange)="onAssignQuantityChange($event, row.availableQty)"
                          [showButtons]="true"
                          buttonLayout="horizontal"
                          [min]="1"
                          [max]="row.availableQty"
                          [step]="1"
                          [ngModelOptions]="{ standalone: true }"
                          inputStyleClass="text-center"
                          styleClass="w-full"
                        >
                          <!-- Mismos símbolos "+"/"−" que el stepper de cada
                               línea de cuenta (quantity-stepper.component.ts),
                               en vez de los chevrons por defecto de PrimeNG --
                               a pedido del usuario, para que se entienda que
                               suman/restan unidades. -->
                          <ng-template #incrementbuttonicon>+</ng-template>
                          <ng-template #decrementbuttonicon>−</ng-template>
                        </p-inputnumber>
                      }
                      <div class="flex items-center gap-2 pt-1">
                        <app-button
                          variant="primary"
                          size="sm"
                          class="flex-1 block"
                          [fullWidth]="true"
                          (clicked)="confirmAssign(row)"
                          >Confirmar</app-button
                        >
                        <app-button
                          variant="secondary"
                          size="sm"
                          class="flex-1 block"
                          [fullWidth]="true"
                          (clicked)="closeAssign()"
                          >Cancelar</app-button
                        >
                      </div>
                    </div>
                  }
                </div>
              </div>
            }
            @if (pool().length === 0) {
              <p class="py-6 text-center text-sm" style="color:var(--terminal-color-text-muted)">
                @if (poolAll().length === 0) {
                  No hay productos en este pedido.
                } @else {
                  Todos los productos ya están asignados a una cuenta.
                }
              </p>
            }
          </div>
        </section>

        <!-- Cuentas: siempre visible (no solo cuando ya hay alguna) -- único
             lugar para "+ Nueva cuenta", así no se repite por fila del
             pool. -->
        <section>
          <div class="flex items-center justify-between gap-2 mb-2">
            <h4 class="text-[13px] font-semibold" style="color:var(--terminal-color-text-primary)">
              Cuentas ({{ accounts().length }})
            </h4>
            <app-button
              variant="primary"
              size="sm"
              icon="add"
              (clicked)="store.createDraftAccount()"
            >
              Nueva cuenta
            </app-button>
          </div>

          @if (accounts().length === 0) {
            <p class="text-sm" style="color:var(--terminal-color-text-muted)">
              Todavía no hay ninguna cuenta. Crea una o asigna productos desde arriba.
            </p>
          } @else {
            <div class="space-y-3">
              @for (acc of accounts(); track acc.id) {
                <div
                  class="rounded-md p-3"
                  style="background:var(--terminal-color-surface-elevated)"
                >
                  <div class="flex items-center justify-between gap-2">
                    <label
                      class="inline-flex items-center gap-2 cursor-pointer select-none min-w-0"
                    >
                      @if (accounts().length > 1) {
                        <app-checkbox
                          [ngModel]="checkedAccountIds().has(acc.id)"
                          (ngModelChange)="toggleAccountChecked(acc.id)"
                          [ngModelOptions]="{ standalone: true }"
                        />
                      }
                      <span
                        class="font-bold text-[14px]"
                        style="color:var(--terminal-color-text-primary)"
                      >
                        {{ acc.label }}
                      </span>
                    </label>
                    <div class="flex items-center gap-2 shrink-0">
                      <span
                        class="font-bold text-[14px]"
                        style="color:var(--terminal-color-text-primary)"
                      >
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
                      <span class="text-[11px]" style="color:var(--terminal-color-text-muted)"
                        >Unir con:</span
                      >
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
                         cuenta en su propio pedido real y la deja
                         seleccionada para el panel de cobro ya existente
                         ("Cuenta de la mesa"), donde el cajero todavía elige
                         método de pago y confirma. -->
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
        </section>
      </div>

      @if (checkedAccountIds().size > 1) {
        <!-- HU-018: cobrar varias cuentas ya creadas en el borrador juntas,
             en una sola operación -- el requisito explícito de "menor
             fricción" del pedido original. -->
        <div class="px-4 py-3 border-t shrink-0" style="border-color:var(--terminal-color-border)">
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
  readonly newAccountValue = NEW_ACCOUNT;

  /** Pool completo (para los totales) y su recorte visible (solo lo que
   *  queda por asignar) -- separados acá, no en el store: la regla de
   *  negocio sigue siendo "disponible = cantidad - asignada", solo cambia
   *  qué filas se listan en pantalla. */
  readonly poolAll = computed(() => this.store.billSplitPoolLines());
  readonly pool = computed(() => this.poolAll().filter((r) => r.availableQty > 0));
  readonly accounts = computed(() => this.store.draftAccountViews());

  /** Mismo criterio que `displayCustomerName` de
   *  `pos-order-panel.component.ts` (spec 087, FR-004/A-88) -- duplicado acá
   *  a propósito: este header sigue visible mientras el de arriba se oculta
   *  (store.billSplitOpen()), así que necesita resolver el nombre por su
   *  cuenta, no heredarlo del otro componente. */
  readonly displayCustomerName = computed(
    () =>
      this.store.customerName().trim() ||
      this.store.billingCustomerName().trim() ||
      'Consumidor Final',
  );

  readonly originalTotal = computed(() => this.poolAll().reduce((s, r) => s + r.subtotal, 0));
  readonly unassignedTotal = computed(() =>
    this.poolAll().reduce((s, r) => s + this.lineAvailableSubtotal(r), 0),
  );

  /** Estado puramente de esta pantalla (qué hay marcado/abierto ahora mismo)
   *  -- no vive en el store porque no describe el borrador en sí, solo cómo
   *  lo está mirando el cajero en este momento. */
  readonly selectedPoolKeys = signal<Set<string>>(new Set());
  readonly checkedAccountIds = signal<Set<string>>(new Set());

  /** Picker "Asignar" -- exclusivo (una sola fila abierta a la vez), mismo
   *  patrón que `movePickerOpen` de cart-item-row.component.ts. */
  readonly assigningLineKey = signal<string | null>(null);
  readonly assignTargetId = signal<string>(NEW_ACCOUNT);
  readonly assignQuantity = signal(1);

  lineAvailableSubtotal(row: ReturnType<PosTerminalStore['billSplitPoolLines']>[number]): number {
    const addonsShare = row.qty > 0 ? (row.addonsTotal / row.qty) * row.availableQty : 0;
    return row.unitPrice * row.availableQty + addonsShare;
  }

  lineHasMoreAvailable(lineKey: string): boolean {
    return (this.poolAll().find((r) => r.key === lineKey)?.availableQty ?? 0) > 0;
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

  openAssign(row: ReturnType<PosTerminalStore['billSplitPoolLines']>[number]): void {
    this.assigningLineKey.set(row.key);
    this.assignTargetId.set(this.accounts().length > 0 ? this.accounts()[0].id : NEW_ACCOUNT);
    this.assignQuantity.set(row.availableQty);
  }

  closeAssign(): void {
    this.assigningLineKey.set(null);
  }

  onAssignTargetChange(event: Event): void {
    this.assignTargetId.set((event.target as HTMLSelectElement).value);
  }

  onAssignQuantityChange(value: number | null, maxQty: number): void {
    const clamped = Math.max(1, Math.min(maxQty, value ?? 1));
    this.assignQuantity.set(clamped);
  }

  confirmAssign(row: ReturnType<PosTerminalStore['billSplitPoolLines']>[number]): void {
    const qty = Math.max(1, Math.min(this.assignQuantity(), row.availableQty));
    let targetId = this.assignTargetId();
    if (!targetId || targetId === NEW_ACCOUNT) targetId = this.store.createDraftAccount();
    const current =
      this.accounts()
        .find((a) => a.id === targetId)
        ?.lines.find((l) => l.lineKey === row.key)?.qty ?? 0;
    this.store.setDraftAllocation(targetId, row.key, current + qty);
    this.closeAssign();
  }

  async chargeCheckedAccounts(): Promise<void> {
    const ids = [...this.checkedAccountIds()];
    if (ids.length === 0) return;
    await this.store.chargeDraftAccounts(ids);
    this.checkedAccountIds.set(new Set());
  }
}
