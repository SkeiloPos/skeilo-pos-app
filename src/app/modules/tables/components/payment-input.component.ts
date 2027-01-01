import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PaymentMethodCheckoutOption } from '../../sales/interfaces/sales.interface';
import {
  MAX_PAYMENT_LINES,
  PaymentDraft,
  assignedTotal,
  changeDue,
  emptyPaymentDraft,
  emptyPaymentLineDraft,
  paymentIssue,
  paymentMethodIcon,
  pendingBalanceExcluding,
  roundingSuggestions,
} from '../services/payment-draft.util';
import { formatMoney } from '../services/receipt.util';
import { MoneyInputComponent } from '../../../shared/atoms/money-input/money-input.component';
import { IconMiComponent } from '../../../shared/atoms/icon-mi/icon-mi.component';
import { ButtonComponent } from '../../../shared/atoms/button/button.component';
import { ConfirmService } from '../../../shared/molecules/feedback/confirm.service';
import { SelectButton } from 'primeng/selectbutton';

/**
 * Cómo paga el cliente un cobro: de 1 a 3 líneas de pago (spec 112, RN3) --
 * reabre lo que spec 046 (FR-006/FR-007) había retirado (`A-124`, registro
 * de anomalías). Con una sola línea se comporta exactamente igual que antes
 * (FR-014): se precarga con el total y no pide nada más.
 *
 * Se usa igual para la cuenta única (mostrador/pedido manual) y para el
 * bloque de cada comensal en la cuenta dividida, así que el importe a
 * cubrir llega por `total`.
 */
@Component({
  selector: 'app-payment-input',
  standalone: true,
  imports: [FormsModule, MoneyInputComponent, IconMiComponent, ButtonComponent, SelectButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-3">
      @for (line of draft(); track $index; let i = $index) {
        <div
          class="space-y-2"
          [class.border-t]="i > 0"
          [class.pt-3]="i > 0"
          [style.border-color]="i > 0 ? 'var(--terminal-color-border, #e5e7eb)' : null"
        >
          <div class="flex items-center justify-between">
            <label
              class="block text-sm font-semibold"
              style="color:var(--terminal-color-text-secondary,#4b5563)"
            >
              {{ draft().length > 1 ? 'Método de pago ' + (i + 1) : 'Método de pago' }}
            </label>
            @if (draft().length > 1) {
              <app-button variant="danger" size="sm" (clicked)="removeLine(i)">
                Eliminar
              </app-button>
            }
          </div>
          <p-selectbutton
            class="block"
            data-testid="payment-method-group"
            [attr.aria-label]="'Método de pago' + (draft().length > 1 ? ' ' + (i + 1) : '')"
            [options]="availableMethods(i)"
            optionLabel="name"
            optionValue="id"
            [allowEmpty]="false"
            [ngModel]="line.methodId || null"
            (ngModelChange)="setMethod(i, $event)"
          >
            <ng-template #item let-m>
              <span
                class="inline-flex items-center gap-1.5"
                data-testid="payment-method-option"
                [attr.data-value]="m.id"
                [attr.aria-pressed]="line.methodId === m.id"
              >
                <app-mi-icon [name]="methodIcon(m)" [size]="16" />
                {{ m.name }}
              </span>
            </ng-template>
          </p-selectbutton>

          @if (line.methodId) {
            <label
              class="block text-sm font-semibold"
              style="color:var(--terminal-color-text-secondary,#4b5563)"
            >
              {{ isCash(line.methodId) ? 'Con cuánto paga' : 'Importe' }}
            </label>
            <app-money-input
              [ngModel]="line.amount || null"
              (ngModelChange)="setAmount(i, $event ?? 0)"
              sizeClass="min-h-11 px-3 py-2 rounded-[8px] text-base"
            />

            @if (isCash(line.methodId) && pendingBalance(i) > 0) {
              <!-- Spec 124 (FR-001 a FR-005): botones con redondeos a billetes comunes, para
                   cuando el cliente paga con uno de esos billetes -- el monto exacto ya NO es uno
                   de ellos (A-135 revertida a pedido del usuario): el campo ya nace con el saldo
                   pendiente precargado (ver setMethod), así que ofrecerlo también aquí como botón
                   sería redundante. -->
              <p
                class="text-[12px] font-medium mt-2 mb-1.5"
                style="color:var(--terminal-color-text-muted,#64748b)"
              >
                Billetes rápidos
              </p>
              <div class="flex flex-wrap gap-2">
                @for (sugerencia of suggestions(i); track sugerencia) {
                  <button
                    type="button"
                    data-testid="sugerencia-monto"
                    (click)="setAmount(i, sugerencia)"
                    class="quick-amount-chip min-h-9 px-3 py-1.5 rounded-[8px] text-sm font-semibold border flex items-center gap-1.5"
                    [class.quick-amount-chip--active]="sugerencia === line.amount"
                    [class.border-dashed]="sugerencia !== line.amount"
                  >
                    <app-mi-icon name="cash" [size]="14" />
                    <span data-testid="sugerencia-monto-valor">{{ money(sugerencia) }}</span>
                  </button>
                }
              </div>
            }

            @if (change(i) > 0) {
              <div
                class="flex items-center justify-between rounded-[8px] px-3 py-2"
                style="background:var(--terminal-color-success-soft,#ecfdf5)"
              >
                <span
                  class="text-sm font-medium"
                  style="color:var(--terminal-color-success,#065f46)"
                  >Cambio</span
                >
                <span
                  class="text-[18px] font-bold"
                  style="color:var(--terminal-color-success,#047857)"
                  >{{ money(change(i)) }}</span
                >
              </div>
            }
          }
        </div>
      }

      @if (draft().length < maxLines) {
        <app-button variant="secondary" icon="add" [fullWidth]="true" (clicked)="addLine()">
          Agregar otro método
        </app-button>
      }

      @if (issue(); as problema) {
        <p class="text-sm font-medium" style="color:var(--terminal-color-error,#dc2626)">
          {{ problema }}
        </p>
      }
    </div>
  `,
})
export class PaymentInputComponent implements OnChanges {
  private readonly confirm = inject(ConfirmService);

  /** Lo que hay que cubrir con este cobro. */
  @Input() total = 0;
  @Input() methods: PaymentMethodCheckoutOption[] = [];
  /**
   * A pedido del usuario (spec 147 ciclo 2): con qué arrancar en vez de un
   * selector vacío -- típicamente lo que el comensal ya eligió desde el
   * Menú QR (`paymentDraftFromAttempt`). Llega de forma asíncrona y puede
   * resolver después de que ya se vea el panel (ver `ngOnChanges`).
   */
  @Input() initialDraft: PaymentDraft | null = null;
  /** Estado del pago cada vez que cambia; el padre lo usa para validar y cobrar. */
  @Output() changed = new EventEmitter<PaymentDraft>();

  readonly maxLines = MAX_PAYMENT_LINES;
  readonly draft = signal<PaymentDraft>(emptyPaymentDraft());

  readonly issue = computed(() => paymentIssue(this.draft(), this.total, this.methods));

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['total'] || changes['methods']) {
      // Cambió la cuenta (otra mesa, otro importe): el pago anterior ya no vale.
      this.draft.set(this.initialDraft ?? emptyPaymentDraft());
      this.changed.emit(this.draft());
      return;
    }
    // `initialDraft` suele resolver DESPUÉS de `total` (requiere su propia
    // llamada al backend) -- si llega mientras el cajero no ha tocado nada
    // todavía, se aplica igual; si ya empezó a escribir, no se le pisa.
    if (changes['initialDraft'] && this.initialDraft && this.isUntouched()) {
      this.draft.set(this.initialDraft);
      this.changed.emit(this.draft());
    }
  }

  private isUntouched(): boolean {
    const d = this.draft();
    return d.length === 1 && d[0].methodId === '' && d[0].amount === 0;
  }

  money(n: number): string {
    return formatMoney(n);
  }

  isCash(methodId: string): boolean {
    return !!this.methods.find((m) => m.id === methodId)?.is_cash;
  }

  methodIcon(m: PaymentMethodCheckoutOption): string {
    return paymentMethodIcon(m);
  }

  /** spec 135 (A-146): los métodos ya elegidos en OTRA línea del mismo
   * borrador no se ofrecen de nuevo -- conserva el propio de esta línea en
   * la lista para no deseleccionarlo al abrir el `<select>`. No es la única
   * defensa: `paymentIssue` (`issue()`) sigue rechazando si de todos modos
   * ocurriera (p. ej. al eliminar y reordenar líneas). */
  availableMethods(index: number): PaymentMethodCheckoutOption[] {
    const usedByOtherLines = new Set(
      this.draft()
        .filter((_line, i) => i !== index)
        .map((line) => line.methodId),
    );
    return this.methods.filter((m) => !usedByOtherLines.has(m.id));
  }

  change(index: number): number {
    return changeDue(this.draft(), index, this.total, this.methods);
  }

  /** Saldo pendiente de esa línea (spec 124, FR-001/FR-009): el total si es
   * la única línea, o lo que falte por asignar excluyendo las anteriores. */
  pendingBalance(index: number): number {
    return pendingBalanceExcluding(this.draft(), index, this.total, this.methods);
  }

  /** Hasta 5 montos sugeridos para esa línea en efectivo (spec 124, FR-001 a
   * FR-004; FR-012 revertido, ver `setMethod`), calculados sobre
   * `pendingBalance(index)` -- nunca sobre el total cuando hay otras líneas
   * (FR-009). El monto exacto se excluye si coincide con alguno: el campo ya
   * nace con él precargado, repetirlo como botón sería redundante. */
  suggestions(index: number): number[] {
    const saldo = this.pendingBalance(index);
    return roundingSuggestions(saldo).filter((s) => s !== saldo);
  }

  /** Al elegir un método, la línea se precarga con el importe justo (saldo
   * pendiente) en cualquier caso -- efectivo incluido (spec 124, FR-010/
   * FR-012, revierte la decisión de negocio `A-135` a pedido del usuario:
   * antes el campo nacía vacío a propósito para forzar al cajero a teclear
   * el monto recibido; ahora se asume que paga exacto y el cajero solo lo
   * cambia si el cliente de verdad entrega otro billete). Las líneas
   * agregadas con "Agregar otro método" ya llegan precargadas con el saldo
   * pendiente (`addLine`), así que elegir su método no les toca el
   * importe si ya traían uno. */
  setMethod(index: number, methodId: string): void {
    this.patchLine(index, (line) => ({
      ...line,
      methodId,
      amount: line.amount === 0 ? this.pendingBalance(index) : line.amount,
    }));
  }

  setAmount(index: number, value: string | number): void {
    this.patchLine(index, (line) => ({ ...line, amount: this.toAmount(value) }));
  }

  /** RN3: hasta 3 líneas; la nueva se precarga con el saldo pendiente de las
   * que ya existen (escenario "Pago mixto... camino feliz"). Si a esa nueva
   * línea solo le queda UN método disponible (el resto ya elegidos en otras
   * líneas), se precarga también el método -- a pedido del usuario, para no
   * obligar a tocarlo cuando no hay nada que elegir. */
  addLine(): void {
    if (this.draft().length >= this.maxLines) return;
    this.draft.update((d) => {
      const saldoPendiente = Math.max(0, this.total - assignedTotal(d, this.total, this.methods));
      const nuevaLinea = emptyPaymentLineDraft(saldoPendiente);
      const usedByOtherLines = new Set(d.map((line) => line.methodId));
      const disponibles = this.methods.filter((m) => !usedByOtherLines.has(m.id));
      if (disponibles.length === 1) {
        nuevaLinea.methodId = disponibles[0].id;
      }
      return [...d, nuevaLinea];
    });
    this.changed.emit(this.draft());
  }

  /** FR-010: elimina la línea y el saldo pendiente se recalcula de
   * inmediato (es derivado de `draft()`, no hay nada más que tocar). Nunca
   * deja el borrador sin ninguna línea. Pide confirmación antes de borrar
   * para no perder por error un monto ya digitado. */
  async removeLine(index: number): Promise<void> {
    const ok = await this.confirm.ask({
      title: 'Eliminar método de pago',
      message: '¿Eliminar este método de pago? Se perderá el monto ingresado en esta línea.',
      confirmText: 'Eliminar',
      tone: 'danger',
    });
    if (!ok) return;
    this.draft.update((d) => (d.length > 1 ? d.filter((_line, i) => i !== index) : d));
    this.changed.emit(this.draft());
  }

  private toAmount(value: string | number): number {
    return Math.max(0, Number(value) || 0);
  }

  private patchLine(
    index: number,
    update: (line: PaymentDraft[number]) => PaymentDraft[number],
  ): void {
    this.draft.update((d) => d.map((line, i) => (i === index ? update(line) : line)));
    this.changed.emit(this.draft());
  }
}
