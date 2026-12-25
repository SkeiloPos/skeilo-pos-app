import { Component, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { DinerService, DinerSessionExpiredError } from '../../services/diner.service';
import { DinerTokenStore } from '../../services/diner-token.store';
import { DiningCartService } from '../../services/dining-cart.service';
import { DinerPaymentMethod } from '../../interfaces/diner.interface';
import { IconComponent } from '../../../../shared/atoms/icon/icon.component';
import { MoneyPipe } from '../../../../shared/money.pipe';
import { CheckoutStepIndicatorComponent } from './checkout-step-indicator.component';
import { CheckoutProgressBarComponent } from './checkout-progress-bar.component';
import { CheckoutProgressStore } from './checkout-progress.store';
import { SoldOutCartAlertComponent } from './sold-out-cart-alert.component';
import { parseSoldOutConflict } from '../../../../core/availability/availability.util';

/**
 * Paso 2 — elegir método de pago (spec 034, US2). Efectivo no tiene paso
 * siguiente: confirmar el método ya envía el pedido, igual que hacía
 * `reviewSelectMethod` en el modal retirado. Transferencia pasa al paso de
 * datos de pago + comprobante (`transfer-details-step`).
 */
@Component({
  selector: 'app-payment-method-step',
  standalone: true,
  imports: [IconComponent, MoneyPipe, CheckoutStepIndicatorComponent, CheckoutProgressBarComponent, SoldOutCartAlertComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <div class="min-h-screen flex flex-col" style="background:#F4F6F9">
      <div class="bg-white sticky top-0 z-10">
        <div class="max-w-lg mx-auto h-14 px-2 flex items-center justify-between gap-3">
          <button (click)="back()" aria-label="Volver" class="w-11 h-11 rounded-full grid place-items-center text-gray-500 hover:bg-gray-100 transition-colors">
            <span class="w-5 h-5 block"><app-icon name="back" /></span>
          </button>
          <app-checkout-step-indicator [step]="2" [total]="3" label="Método de pago" />
          <button (click)="exit()" aria-label="Salir sin enviar" class="w-11 h-11 rounded-full grid place-items-center text-gray-500 hover:bg-gray-100 transition-colors">
            <span class="w-5 h-5 block"><app-icon name="close" /></span>
          </button>
        </div>
        <app-checkout-progress-bar [step]="2" [total]="3" />
      </div>

      <div class="flex-1 max-w-lg w-full mx-auto px-4 py-6">
        <h1 class="font-sora text-xl font-bold text-gray-900 tracking-tight">¿Cómo vas a pagar?</h1>
        <p class="text-sm text-gray-500 mt-1 mb-5">Elige una opción. Pagas al recibir tu pedido.</p>

        @if (error()) {
          <p class="text-xs text-red-600 bg-red-50 px-3 py-2 rounded-lg mb-3" role="alert">{{ error() }}</p>
        }

        <!-- spec 148 (US2, T058): alerta compartida + bloqueo de la elección de método. -->
        <app-sold-out-cart-alert />
        <!-- spec 148 (US2, T062): el total cambió desde que este paso lo vio. -->
        @if (cart.totalChangedTo() !== null) {
          <p role="status" class="text-xs text-violet-700 mb-3">El total cambió a {{ cart.totalChangedTo() | money }}</p>
        }

        @if (methods().length === 0 && !error()) {
          <p class="text-sm text-gray-400 text-center py-8">Cargando métodos de pago…</p>
        } @else {
          <div class="space-y-3">
            @for (m of methods(); track m.id) {
              <button
                type="button"
                (click)="selectMethod(m)"
                [disabled]="submitting() || cart.hasAffectedLines()"
                class="w-full flex items-center gap-3 p-4 bg-white border rounded-md text-left transition-colors disabled:opacity-40"
                [class.border-violet-400]="selectedMethod()?.id === m.id"
                [class.ring-2]="selectedMethod()?.id === m.id"
                [class.ring-violet-100]="selectedMethod()?.id === m.id"
                [class.border-gray-300]="selectedMethod()?.id !== m.id"
              >
                <span class="w-10 h-10 rounded-xl bg-gray-50 border border-gray-300 grid place-items-center text-gray-700 shrink-0">
                  <span class="w-5 h-5 block"><app-icon [name]="methodIcon(m)" /></span>
                </span>
                <span class="min-w-0 flex-1">
                  <span class="block font-semibold text-gray-900 text-[15px]">{{ m.name }}</span>
                  <span class="block text-sm text-gray-500 mt-0.5">{{ methodDescription(m) }}</span>
                </span>
                <span
                  class="w-5 h-5 rounded-full border-2 shrink-0 grid place-items-center"
                  [class.border-violet-600]="selectedMethod()?.id === m.id"
                  [class.border-gray-300]="selectedMethod()?.id !== m.id"
                >
                  @if (selectedMethod()?.id === m.id) {
                    <span class="w-2.5 h-2.5 rounded-full bg-violet-600"></span>
                  }
                </span>
              </button>
            }
          </div>
        }
      </div>

      @if (methods().length > 0) {
        <div class="sticky bottom-0 bg-white border-t border-gray-300">
          <div class="max-w-lg mx-auto px-4 py-4">
            <div class="flex items-baseline justify-between mb-3">
              <span class="text-xs font-semibold text-gray-400 uppercase tracking-wide">Total</span>
              <span class="font-sora text-2xl font-bold text-gray-900 tabular-nums">{{ cart.total() | money }}</span>
            </div>
            <button
              (click)="confirm()"
              [disabled]="!selectedMethod() || submitting() || cart.hasAffectedLines()"
              class="w-full h-14 bg-violet-700 hover:bg-violet-800 text-white font-semibold rounded-md transition-colors disabled:bg-gray-200 disabled:text-gray-400"
            >
              @if (submitting()) {
                <span>Enviando pedido…</span>
              } @else if (selectedMethod()) {
                <span>Continuar</span>
              } @else {
                <span>Elige un método</span>
              }
            </button>
          </div>
        </div>
      }
    </div>
  `,
})
export class PaymentMethodStepComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(DinerService);
  private readonly tokenStore = inject(DinerTokenStore);
  readonly cart = inject(DiningCartService);
  private readonly progress = inject(CheckoutProgressStore);

  private readonly token = this.route.snapshot.paramMap.get('token') ?? '';

  readonly methods = this.progress.paymentMethods;
  readonly error = signal<string | null>(null);
  readonly submitting = signal(false);
  /** Método marcado con el radio, a falta de confirmar con el botón del pie
   *  -- elegir ya no envía/navega de una vez (rediseño); eso solo pasa en
   *  `confirm()`. */
  readonly selectedMethod = signal<DinerPaymentMethod | null>(null);

  async ngOnInit(): Promise<void> {
    this.cart.seenCheckoutTotalOnce();
    if (this.methods().length > 0) return;
    try {
      this.progress.paymentMethods.set(await this.api.getPaymentMethods());
    } catch (err) {
      this.error.set(this.api.extractError(err, 'No se pudieron cargar los métodos de pago.'));
    }
  }

  /** Marca el método elegido con el radio -- no envía ni navega todavía; eso
   *  es cosa del botón "Continuar" del pie (`confirm()`). */
  selectMethod(method: DinerPaymentMethod): void {
    if (this.cart.hasAffectedLines()) return;
    this.selectedMethod.set(method);
  }

  methodIcon(m: DinerPaymentMethod): string {
    if (m.is_cash) return 'cash';
    if (m.type === 'mixed') return 'wallet';
    return 'transfer';
  }

  methodDescription(m: DinerPaymentMethod): string {
    if (m.is_cash) return 'Pagas al cajero al recibir';
    if (m.type === 'mixed') return 'Parte en efectivo y parte por transferencia';
    return 'Transfieres y muestras el comprobante';
  }

  /** Confirma el método ya marcado con el radio (botón del pie). */
  async confirm(): Promise<void> {
    const method = this.selectedMethod();
    if (!method) return;
    await this.choose(method);
  }

  /**
   * Elige el método. Se guarda **antes** de decidir el siguiente paso (T006):
   * `receipt_file_url` siempre se resetea aquí, así que volver y elegir un
   * método distinto nunca arrastra el comprobante del anterior (T015).
   */
  private async choose(method: DinerPaymentMethod): Promise<void> {
    if (this.cart.hasAffectedLines()) return;
    this.error.set(null);
    this.progress.write({
      step: method.is_cash ? 'method' : 'transfer',
      payment_method_id: method.id,
      receipt_file_url: null,
      cash_amount: null,
      transfer_method_id: null,
    });

    // Spec 130: "Pago mixto" no envía ni va directo a transferencia — pasa
    // primero por el monto en efectivo (`cash-amount-step`).
    if (method.type === 'mixed') {
      this.router.navigate(['/menu/t', this.token, 'checkout', 'cash']);
      return;
    }

    if (!method.is_cash) {
      this.router.navigate(['/menu/t', this.token, 'checkout', 'transfer']);
      return;
    }

    // Efectivo: nada más que hacer del lado del comensal — se envía ya mismo.
    this.submitting.set(true);
    try {
      const order = await this.api.submitCart(method.id);
      this.progress.clear();
      this.progress.activeOrder.set(order);
      this.cart.clear();
      this.router.navigate(['/menu/t', this.token, 'checkout', 'confirmation']);
    } catch (err) {
      if (err instanceof DinerSessionExpiredError) {
        this.tokenStore.clear();
        this.cart.clear();
        this.cart.clearDiner();
        this.router.navigate(['/menu/t', this.token]);
        return;
      }
      // Spec 148 (US3, T080): 409 unificado por agotado primero -- se queda
      // en este paso (método ya elegido se conserva), marca la línea y deja
      // que `applyConflict` reconcilie. No es el mismo 409 que la spec 128.
      const conflict = parseSoldOutConflict(err);
      if (conflict) {
        this.cart.applyConflict(conflict);
        this.error.set(conflict.error);
        return;
      }
      this.error.set(this.api.extractError(err, 'No se pudo enviar el pedido.'));
      // spec 128 (FR-007): si el rechazo quitó productos del carrito en el
      // servidor (categoría ya no visible en QR), se recarga para que la
      // pantalla de revisión ya los muestre fuera antes de reintentar --
      // `extractError` ya traduce el mensaje exacto del 409 ("Algunos
      // productos ya no están disponibles y se quitaron de tu carrito");
      // esto solo sincroniza el estado local con lo que el servidor hizo.
      await this.cart.load().catch(() => undefined);
    } finally {
      this.submitting.set(false);
    }
  }

  back(): void {
    this.router.navigate(['/menu/t', this.token, 'checkout', 'review']);
  }

  /** Salir sin enviar (FR-004): no crea ningún pedido, el carrito no se toca.
   *  Limpia el progreso guardado para que la próxima entrada al checkout
   *  siempre arranque en el paso 1 (revisión), nunca reanude en este paso. */
  exit(): void {
    this.progress.clear();
    this.router.navigate(['/menu/t', this.token]);
  }
}
