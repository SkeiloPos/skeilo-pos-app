import { Component, OnInit, inject, ChangeDetectionStrategy } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { DiningCartService } from '../../services/dining-cart.service';
import { IconComponent } from '../../../../shared/atoms/icon/icon.component';
import { MoneyPipe } from '../../../../shared/money.pipe';
import { CheckoutStepIndicatorComponent } from './checkout-step-indicator.component';
import { CheckoutProgressBarComponent } from './checkout-progress-bar.component';
import { SoldOutCartAlertComponent } from './sold-out-cart-alert.component';
import { formatProductCount } from './checkout-product-count';

/**
 * Paso 1 — resumen del pedido (spec 034, US2, FR-001). Sustituye al primer
 * medio del modal retirado (`reviewStep() === 'method'` en la versión vieja,
 * que mezclaba resumen y selección de método en la misma pantalla): aquí solo
 * se revisa el carrito; elegir método vive en su propio paso.
 */
@Component({
  selector: 'app-review-step',
  standalone: true,
  imports: [IconComponent, MoneyPipe, CheckoutStepIndicatorComponent, CheckoutProgressBarComponent, SoldOutCartAlertComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <div class="min-h-screen flex flex-col" style="background:#F4F6F9">
      <div class="bg-white sticky top-0 z-10">
        <div class="max-w-lg mx-auto h-14 px-2 flex items-center justify-between gap-3">
          <span class="w-11"></span>
          <app-checkout-step-indicator [step]="1" [total]="3" label="Revisa tu pedido" />
          <button (click)="exit()" aria-label="Salir sin enviar" class="w-11 h-11 rounded-full grid place-items-center text-gray-500 hover:bg-gray-100 transition-colors">
            <span class="w-5 h-5 block"><app-icon name="close" /></span>
          </button>
        </div>
        <app-checkout-progress-bar [step]="1" [total]="3" />
      </div>

      <div class="flex-1 max-w-lg w-full mx-auto px-4 py-6">
        <div class="flex items-baseline justify-between mb-4">
          <h1 class="font-sora text-[22px] font-semibold text-gray-900 tracking-tight">Tu pedido</h1>
          <span class="text-sm text-gray-400">{{ countLabel() }}</span>
        </div>

        <!-- spec 092 (FR-021) -- cada línea con su cantidad, variante y
             precio; sin total ni "Ahorro" adentro (rediseño): el total ahora
             vive en la barra fija del pie, junto al botón de continuar. -->
        <div class="bg-white rounded-md border border-gray-300 divide-y divide-gray-100">
          @for (line of cart.lines(); track line.id) {
            <div class="flex items-start gap-3 px-4 py-3.5">
              <span class="shrink-0 mt-0.5 w-7 h-7 rounded-lg bg-gray-100 text-gray-500 text-xs font-semibold grid place-items-center">
                {{ line.quantity }}x
              </span>
              <div class="min-w-0 flex-1">
                <div class="flex items-start justify-between gap-2">
                  <p data-testid="line-product-name" class="font-semibold text-gray-900 truncate">{{ line.productName }}</p>
                  <span class="font-semibold text-gray-900 shrink-0 tabular-nums">{{ line.lineTotal | money }}</span>
                </div>
                <!-- El precio unitario solo se repite aquí cuando hay adiciones que
                     justifiquen el desglose -- sin ellas ya es igual al total de la
                     línea de arriba (o a ese total entre la cantidad), mostrarlo sería
                     redundante. -->
                <p class="text-sm text-gray-500 truncate flex justify-between gap-2" data-testid="line-price-breakdown">
                  <span class="truncate">{{ line.variantName }}</span>
                  @if ((line.addonItems ?? []).length > 0) {
                    <span class="shrink-0 tabular-nums">{{ line.unitPrice | money }}</span>
                  }
                </p>
                <!-- spec 089/129, rediseño del resumen del checkout: una fila por
                     adición (no un texto unido con ", "), cada una en su propio
                     bloque -- siempre una debajo de otra. -->
                @for (item of line.addonItems ?? []; track item.label) {
                  <p class="text-xs text-gray-400 tabular-nums truncate flex justify-between gap-2">
                    <span class="truncate">{{ item.quantity }} x {{ item.label }}</span>
                    <span class="shrink-0">{{ item.total | money }}</span>
                  </p>
                }
                @if (line.notes) {
                  <p class="text-xs text-gray-400 italic truncate">"{{ line.notes }}"</p>
                }
                <!-- spec 148 (US2, T057): línea agotada marcada con el elemento afectado. -->
                @if (cart.affectedLines().get(line.id); as label) {
                  <p class="text-xs font-semibold text-red-600">Agotado: {{ label }}</p>
                }
              </div>
            </div>
          }
        </div>

        @if (cart.savings() > 0) {
          <div class="mt-3 flex justify-between items-baseline px-1">
            <span class="text-sm text-gray-500">Ahorro</span>
            <span class="font-sora text-sm font-semibold text-emerald-600 tabular-nums">{{ cart.savings() | money }}</span>
          </div>
        }

        <!-- spec 148 (US2, T062): el total cambió desde que este paso lo vio. -->
        @if (cart.totalChangedTo() !== null) {
          <p role="status" class="text-xs text-violet-700 mt-3 px-1">El total cambió a {{ cart.totalChangedTo() | money }}</p>
        }

        <!-- spec 148 (US2, T061): alerta compartida + bloqueo del confirmar. -->
        <div class="mt-4">
          <app-sold-out-cart-alert />
        </div>
      </div>

      <div class="sticky bottom-0 bg-white border-t border-gray-300">
        <div class="max-w-lg mx-auto px-4 py-4">
          <div class="flex items-baseline justify-between mb-3">
            <span class="text-xs font-semibold text-gray-400 uppercase tracking-wide">Total</span>
            <span class="font-sora text-2xl font-bold text-gray-900 tabular-nums">{{ cart.total() | money }}</span>
          </div>
          <button
            (click)="continue()"
            [disabled]="cart.isEmpty() || cart.hasAffectedLines()"
            class="w-full h-14 bg-violet-700 hover:bg-violet-800 text-white font-semibold rounded-md transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
          >
            <span>Elegir método de pago</span>
            <span class="w-4 h-4 block"><app-icon name="arrow-right" /></span>
          </button>
        </div>
      </div>
    </div>
  `,
})
export class ReviewStepComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly cart = inject(DiningCartService);

  private readonly token = this.route.snapshot.paramMap.get('token') ?? '';

  ngOnInit(): void {
    this.cart.seenCheckoutTotalOnce();
  }

  /** FR-006: mismo número y misma palabra que el bloque de total del paso de pago. */
  countLabel(): string {
    return formatProductCount(this.cart.count());
  }

  continue(): void {
    if (this.cart.isEmpty() || this.cart.hasAffectedLines()) return;
    this.router.navigate(['/menu/t', this.token, 'checkout', 'method']);
  }

  /** Salir sin enviar (FR-004): no crea ningún pedido, el carrito no se toca. */
  exit(): void {
    this.router.navigate(['/menu/t', this.token]);
  }
}
