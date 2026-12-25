import {
  Component,
  ElementRef,
  Injector,
  OnDestroy,
  OnInit,
  ViewChild,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  ChangeDetectionStrategy
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import {
  MenuCategory,
  MenuOption,
  MenuProduct,
  MenuVariant,
  OptionGroupSelectionMode,
} from '../../products/interfaces/product.interface';
import {
  DinerService,
  DinerSessionExpiredError,
  MenuPromotionAnnouncement,
  PendingPaymentExitError,
  ResolvedLegalDocument,
} from '../services/diner.service';
import { DinerTokenStore } from '../services/diner-token.store';
import {
  AvailabilitySyncService,
  AvailabilityTarget,
} from '../../../core/availability/availability-sync.service';
import {
  AvailabilityChange,
  AvailabilitySnapshot,
} from '../../../core/availability/availability.model';
import {
  applyChanges,
  applySnapshot,
  isProductSoldOut,
  parseSoldOutConflict,
} from '../../../core/availability/availability.util';
import { CartLine, DiningCartService } from '../services/dining-cart.service';
import { buildMenuLookup, splitVariantLabel } from '../services/menu-lookup';
import type { CartOptionLine } from '../services/pos-terminal.store';
import {
  DiscountInfo,
  discountInfo,
  effectivePrice,
  hasPromotion,
  MinPromoPrice,
  minPromoPriceForProduct,
} from '../../promotions/services/promotion-pricing.util';
import {
  DiningOrder,
  DiningOrderItem,
  lineTotal,
  lineTotalGross,
} from '../interfaces/dining.interface';
import { DinerPaymentAttempt, DinerPaymentMethod } from '../interfaces/diner.interface';
import { VisibleInterval, startVisibleInterval } from '../../../core/realtime/visible-interval';
import { RealtimeService } from '../../../core/realtime/realtime.service';
import {
  hasPendingKitchenWork,
  orderStatusClass,
  orderStatusLabel,
  puedeCancelarComensal,
  qrPaymentInstructionMessage,
} from '../../orders/order-status.util';
import { CartComponent } from '../components/cart.component';
import { formatMoney } from '../../../shared/money';
import { MoneyPipe } from '../../../shared/money.pipe';
import { IconComponent } from '../../../shared/atoms/icon/icon.component';
import { normalizeText } from '../../../shared/normalize-text';
import { FALLBACK_TIMEZONE, formatInZone } from '../../../shared/date-format.util';
import {
  ChosenMenuOption,
  ChosenMenuTopping,
  ProductSelectComponent,
  ProductSelection,
} from '../components/product-select.component';
import { PaymentMethodsInfoComponent } from '../components/payment-methods-info.component';
import { CheckoutProgressStore } from './checkout/checkout-progress.store';

type MenuView = 'loading' | 'error' | 'name' | 'menu' | 'exited' | 'closed';
/** Secciones navegables dentro de la vista `menu`, reflejadas en el query param `v`.
 *  HU-010: `'pago'` agrega la consulta de datos de transferencia fuera del checkout. */
type MenuSection = 'carta' | 'pedidos' | 'pago';
/**
 * Nombre del query param de sección. **No puede ser `s`**: ese lo usa
 * `DinerTokenStore` para el token de sesión del comensal.
 */
const SECTION_PARAM = 'v';
/**
 * spec 148 (US2, T055): query param que pide abrir el carrito al llegar --
 * lo usa el botón "Volver al carrito" del checkout cuando una línea se agotó.
 * Se retira de la URL con `replaceUrl` apenas se consume, para que no quede
 * en el historial ni se reabra con "atrás".
 */
const CART_PARAM = 'carrito';

/**
 * spec 081: sentinel de `activeCategoryId` para la pestaña "Promociones" — nunca
 * colisiona con un UUID real de categoría. Se trata como una categoría virtual en
 * vez de introducir un segundo sistema de navegación en paralelo (research.md D2).
 */
export const PROMOTIONS_TAB_ID = '__promociones__';

/** Sondeo de respaldo cuando el stream de tiempo real está caído. */
const ORDERS_POLL_MS = 10_000;
/** Con el stream sano basta un latido lento: es red de seguridad, no la fuente. */
const ORDERS_POLL_SSE_MS = 60_000;
/** Agrupa la ráfaga de eventos de una misma acción en una sola recarga. */
const REFRESH_DEBOUNCE_MS = 250;

@Component({
  selector: 'app-public-menu',
  standalone: true,
  // spec 066: `MoneyPipe` sale de aquí porque su único uso en esta plantilla era la
  // insignia por tipo (`🏷️ -{{ disc.amountOff | money }}`) que A-67 reemplaza por la
  // genérica. Los precios de la tarjeta usan `priceWithPrefix`/`priceLabel`.
  imports: [
    CartComponent,
    ProductSelectComponent,
    IconComponent,
    MoneyPipe,
    CdkTrapFocus,
    PaymentMethodsInfoComponent,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <div class="diner-theme min-h-screen bg-gray-50">
      <!-- Spec 077 (RF-005): confirmación de pago en tiempo real, sin recargar. -->
      @if (paymentConfirmed()) {
        <div
          class="fixed top-0 inset-x-0 z-50 bg-green-600 text-white text-sm font-medium px-4 py-3 text-center"
          role="status"
        >
          ✓ Pago confirmado — ¡gracias!
        </div>
      }

      <!-- Loading: skeleton con la jerarquía real (cabecera + tabs + grid de
           productos) en vez de un solo spinner — salto fijo, sin brillo/pulso
           (la animación va al SALIR de este estado, igual criterio que el
           skeleton de navegación del panel). -->
      @if (view() === 'loading') {
        <div class="min-h-screen bg-gray-50" role="status" aria-label="Cargando el menú…">
          <div class="max-w-2xl mx-auto px-5 py-3 flex items-center gap-2.5">
            <div class="dm-skel-block w-9 h-9 rounded-lg"></div>
            <div class="dm-skel-block h-5 w-32"></div>
          </div>
          <div class="max-w-2xl mx-auto px-3 py-3 flex gap-2">
            <div class="dm-skel-block h-8 w-20 rounded-full"></div>
            <div class="dm-skel-block h-8 w-24 rounded-full"></div>
            <div class="dm-skel-block h-8 w-20 rounded-full"></div>
          </div>
          <div class="max-w-2xl mx-auto px-4 py-5 grid grid-cols-2 md:grid-cols-3 gap-4">
            @for (i of [0, 1, 2, 3, 4, 5]; track i) {
              <div class="dm-skel-block aspect-square"></div>
            }
          </div>
        </div>
      }

      <!-- Error -->
      @if (view() === 'error') {
        <div
          class="flex flex-col items-center justify-center min-h-screen px-4 text-center"
          role="alert"
        >
          <div class="text-6xl mb-4" aria-hidden="true">🚫</div>
          <h1 class="text-xl font-bold text-gray-800">{{ errorMessage() }}</h1>
          <p class="text-gray-500 text-sm mt-2">Verifica que el código QR sea correcto.</p>
        </div>
      }

      <!-- Acceso denegado (Bug 1 + spec 089, A-95, FR-015b): tras "Salir" o el cierre de la mesa,
           ni recargar, "Atrás"/"Adelante" ni reabrir la URL (o un token anterior rechazado) en esta
           pestaña deben ofrecer de nuevo el flujo de acceso — la única vía es volver a escanear el
           QR físico de la mesa. Pantalla estática: sin campo de nombre, menú, botón ni enlace hacia
           confirmName()/openSession() a propósito. -->
      @if (view() === 'exited') {
        <div
          data-testid="vista-acceso-denegado"
          class="flex flex-col items-center justify-center min-h-screen px-4 py-12 text-center"
          style="background:#F4F6F9"
        >
          <div
            class="w-full max-w-md bg-white border border-gray-300 rounded-md p-8 flex flex-col items-center gap-5"
          >
            @if (businessLogo()) {
              <img
                [src]="businessLogo()"
                [alt]="businessName() ?? ''"
                class="w-24 h-20 rounded-xl object-contain"
              />
            }
            <h1 class="font-sora text-xl font-semibold text-gray-900 tracking-tight">
              Por favor, escanea nuevamente el código QR de la mesa para ingresar al menú
            </h1>
          </div>
        </div>
      }

      <!-- spec 089 (A-95): la mesa se cerró (cobro, "Liberar mesa", barrido o cierre de una sesión
           vacía). SIEMPRE esta pantalla, sin historial, recibo ni botón alguno: la sesión quedó
           invalidada y solo un nuevo escaneo del QR crea una nueva. -->
      @if (view() === 'closed') {
        <div
          data-testid="vista-cerrada"
          class="flex flex-col items-center justify-center min-h-screen px-4 py-12 text-center"
          style="background:#F4F6F9"
        >
          <div
            class="w-full max-w-md bg-white border border-gray-300 rounded-md p-8 flex flex-col items-center gap-5"
          >
            @if (businessLogo()) {
              <img
                [src]="businessLogo()"
                [alt]="businessName() ?? ''"
                class="w-24 h-20 rounded-xl object-contain"
              />
            }
            <span
              class="w-16 h-16 rounded-full bg-emerald-50 text-emerald-600 grid place-items-center"
            >
              <span class="w-8 h-8 block"><app-icon name="check-circle" /></span>
            </span>
            <div class="flex flex-col items-center gap-1.5">
              @if (businessName()) {
                <p class="text-sm font-semibold text-gray-500">{{ businessName() }}</p>
              }
              <h1 class="font-sora text-2xl font-semibold text-gray-900 tracking-tight">
                ¡Gracias por tu visita! Esperamos verte pronto.
              </h1>
            </div>
          </div>
        </div>
      }

      <!-- Name screen -->
      @if (view() === 'name') {
        <div
          class="relative min-h-screen flex items-center justify-center px-4 pt-12 pb-16"
          style="background:#F4F6F9"
        >
          <div
            class="w-full max-w-md bg-white rounded-md border border-gray-300 p-8 flex flex-col items-center gap-6 text-center"
          >
            @if (businessLogo()) {
              <img
                [src]="businessLogo()"
                [alt]="businessName() ?? ''"
                class="w-24 h-20 rounded-xl object-contain"
              />
            } @else {
              <div class="text-5xl">🍦</div>
            }
            <div class="flex flex-col items-center gap-2.5">
              <h1 class="font-sora text-2xl font-semibold text-gray-900 tracking-tight">
                {{
                  businessName()
                    ? 'Te damos la bienvenida a ' + businessName() + '.'
                    : 'Te damos la bienvenida.'
                }}
              </h1>
              @if (tableLabel()) {
                <span
                  class="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full bg-violet-50 text-violet-700 border border-violet-200"
                >
                  <span class="w-3.5 h-3.5 block"><app-icon name="qr-code" /></span>
                  {{ tableLabel() }}
                </span>
              }
              <p class="text-gray-400">Escribe tu nombre para ver el menú.</p>
            </div>

            <div class="w-full flex flex-col gap-4 text-left">
              <div class="flex flex-col gap-2">
                <label class="text-sm font-semibold text-gray-600">¿Cuál es tu nombre?</label>
                <input
                  type="text"
                  [value]="nameInput()"
                  (input)="nameInput.set($any($event.target).value)"
                  (keyup.enter)="confirmName()"
                  placeholder="Tu nombre"
                  class="h-12 w-full px-3.5 bg-gray-50 border rounded-lg text-base text-gray-900 focus:outline-none focus:ring-2 focus:ring-violet-200 focus:border-violet-500 transition-colors"
                  [class.border-red-400]="nameError()"
                  [class.border-gray-300]="!nameError()"
                />
                @if (nameError()) {
                  <p
                    class="flex items-center gap-1.5 text-sm font-semibold text-red-600"
                    role="alert"
                  >
                    <span class="w-4 h-4 block"><app-icon name="triangle-alert" /></span>
                    Escribe tu nombre para continuar.
                  </p>
                }
              </div>
              @if (errorMessage()) {
                <p class="text-red-600 text-sm bg-red-50 px-3 py-2 rounded-lg" role="alert">
                  {{ errorMessage() }}
                </p>
              }
              <button
                data-testid="confirmar-nombre"
                (click)="confirmName()"
                [disabled]="joining() || !legalDocument()"
                class="w-full dm-btn-primary"
              >
                {{ joining() ? 'Abriendo sesión...' : 'Continuar' }}
              </button>
              <!-- spec 162 (FR-016/FR-017): sin documento legal vigente, el negocio
                   todavía no puede recibir comensales por QR (control real: 409 del
                   backend; esto solo evita ofrecer un formulario que de todos modos
                   sería rechazado). -->
              @if (legalDocument()) {
                <p
                  data-testid="aviso-legal"
                  class="text-center text-xs leading-relaxed text-gray-400"
                >
                  Al continuar, aceptas nuestro
                  <a
                    data-testid="aviso-legal-link"
                    [href]="'/legal/documento/' + legalDocument()!.id"
                    target="_blank"
                    class="font-semibold text-violet-700 hover:text-violet-800"
                    >aviso legal</a
                  >
                  y el tratamiento de tus datos para la gestión de tu pedido.
                </p>
              } @else {
                <p
                  data-testid="sin-documento-legal"
                  class="text-center text-xs leading-relaxed text-amber-600"
                >
                  Este negocio todavía no tiene su aviso legal publicado; vuelve a intentarlo más
                  tarde.
                </p>
              }
            </div>
          </div>
          <p class="absolute left-0 right-0 bottom-4 text-center text-xs text-gray-400">
            Todos los derechos reservados · SkeiloPOS
          </p>
        </div>
      }

      <!-- Menu -->
      @if (view() === 'menu') {
        <!-- Top bar -->
        <div class="bg-white border-b border-gray-300 sticky top-0 z-30">
          <div class="max-w-2xl mx-auto px-5 py-3 flex items-center justify-between gap-3">
            <div class="flex items-center gap-2.5 min-w-0">
              @if (businessLogo()) {
                <img
                  [src]="businessLogo()"
                  [alt]="businessName() ?? ''"
                  class="w-9 h-9 rounded-xl object-cover border border-gray-300 shrink-0"
                />
              }
              <div class="min-w-0">
                <p class="font-sora font-semibold text-lg text-gray-900 tracking-tight truncate">
                  {{ tableLabel() }}
                </p>
                <p class="text-sm text-gray-400 truncate">Hola, {{ customerName() }}</p>
              </div>
            </div>
          </div>

          <!-- spec 040 (FR-021), reubicado a pedido del usuario: promociones
               vigentes de toda la carta, no de una presentación puntual
               (hasPromotion()/itemPromo() siguen aparte, esas sí son por
               producto). Antes vivía dentro de la grilla de productos, debajo
               de las pestañas de categoría — daba la impresión de que aplicaba
               solo a la categoría activa, cuando en realidad es el mismo listado
               sin importar cuál esté seleccionada. Aquí, bajo el logo/nombre de
               mesa y fuera de las pestañas, queda claro que es general. Oculto en
               "Mis pedidos" (no es la carta) -- se sigue viendo en cualquier
               categoría y en resultados de búsqueda. -->
          @if (section() !== 'pedidos' && promotionAnnouncements().length > 0) {
            <div class="max-w-2xl mx-auto px-5 pb-3 space-y-2">
              @for (promo of promotionAnnouncements(); track promo.promotion_id) {
                <div
                  class="rounded-xl bg-violet-50 border border-violet-200 px-4 py-3 flex flex-col gap-1"
                >
                  <p class="flex items-center gap-2 font-sora font-semibold text-violet-700">
                    <span class="w-4.5 h-4.5 block"><app-icon name="promotions" /></span>
                    {{ promo.promotion_name }}
                  </p>
                  <ul class="text-sm text-gray-600 space-y-0.5">
                    @for (rule of promo.rules; track $index) {
                      <li>{{ rule.text }}</li>
                    }
                  </ul>
                </div>
              }
            </div>
          }

          <!-- Segunda fila: lupa + pestañas de categoría. Va dentro de la cabecera
               para compartir su sticky top-0 en vez de calcular un desplazamiento.
               Las pestañas son de la carta; en "Mis pedidos"/"Pago" (HU-010) va el
               título de sección. -->
          @if (section() === 'pedidos' || section() === 'pago') {
            <div class="max-w-2xl mx-auto px-5 py-3 border-t border-gray-300">
              <h1 class="font-sora text-xl font-bold text-gray-900 tracking-tight">
                {{ section() === 'pedidos' ? 'Mis pedidos' : 'Datos de pago' }}
              </h1>
            </div>
          } @else if (categories().length > 0) {
            <div
              class="max-w-2xl mx-auto px-3 flex items-center gap-1 border-t border-b border-gray-300 overflow-x-auto"
            >
              @if (searchOpen()) {
                <div class="flex items-center gap-2 w-full py-2">
                  <span class="w-5 h-5 block text-gray-400 shrink-0"
                    ><app-icon name="search"
                  /></span>
                  <!-- type=text y no search: el navegador añade su propia ✕ y quedaban
                       dos aspas seguidas. inputmode conserva el teclado de búsqueda. El
                       foco se mueve desde el TS (afterNextRender) al abrir: el atributo
                       autofocus no es idiomático en Angular y no siempre dispara de forma
                       fiable. -->
                  <input
                    #searchInput
                    type="text"
                    inputmode="search"
                    [value]="search()"
                    (input)="search.set($any($event.target).value)"
                    placeholder="Buscar producto…"
                    aria-label="Buscar producto"
                    class="flex-1 min-w-0 py-1.5 text-sm bg-transparent rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
                  />
                  <button
                    (click)="closeSearch()"
                    aria-label="Cerrar búsqueda"
                    class="dm-icon-btn shrink-0 w-8 h-8"
                  >
                    <span class="w-4 h-4 block"><app-icon name="close" /></span>
                  </button>
                </div>
              } @else {
                <button
                  (click)="openSearch()"
                  aria-label="Buscar producto"
                  class="dm-icon-btn shrink-0 w-11 h-12"
                >
                  <span class="w-5 h-5 block"><app-icon name="search" /></span>
                </button>
                <!-- Pestañas de categoría como tablist real (patrón APG "Tabs"): flechas
                     ←/→ mueven el foco entre pestañas con tabindex itinerante (0 solo en
                     la activa), Home/End al primero/último. selectCategory() no cambia. -->
                <div
                  role="tablist"
                  aria-label="Categorías del menú"
                  class="flex-1 min-w-0 overflow-x-auto"
                  (keydown)="onTabKeydown($event)"
                >
                  <div class="flex gap-1 min-w-max">
                    <!-- spec 144 (FR-005/FR-006): la pestaña solo existe mientras haya al
                         menos un anuncio de promoción vigente + visible en QR + alcanzable
                         (revierte la decisión de spec 081, que la dejaba siempre visible). -->
                    @if (promotionAnnouncements().length > 0) {
                      <button
                        type="button"
                        role="tab"
                        id="tab-promos"
                        [attr.aria-selected]="activeCategoryId() === promotionsTabId"
                        aria-controls="panel-menu"
                        [attr.tabindex]="activeCategoryId() === promotionsTabId ? 0 : -1"
                        (click)="selectCategory(promotionsTabId)"
                        class="dm-tab"
                      >
                        Promociones
                      </button>
                    }
                    @for (category of categories(); track category.id) {
                      <button
                        type="button"
                        role="tab"
                        [id]="'tab-' + category.id"
                        [attr.aria-selected]="activeCategory()?.id === category.id"
                        aria-controls="panel-menu"
                        [attr.tabindex]="activeCategory()?.id === category.id ? 0 : -1"
                        (click)="selectCategory(category.id)"
                        class="dm-tab"
                      >
                        {{ category.name }}
                      </button>
                    }
                  </div>
                </div>
              }
            </div>
          }
        </div>

        <!-- pb-24: deja sitio a la barra inferior fija, o taparía la última fila. -->
        <div class="max-w-2xl mx-auto px-4 py-5 pb-24 md:flex md:gap-6 md:items-start">
          <!-- Menu column -->
          <div
            class="flex-1 min-w-0"
            [attr.role]="section() === 'carta' ? 'tabpanel' : null"
            [attr.id]="section() === 'carta' ? 'panel-menu' : null"
            [attr.aria-labelledby]="section() === 'carta' ? activeTabId() : null"
          >
            @if (section() === 'pedidos') {
              <div class="space-y-4">
                @for (order of myOrders(); track order.id) {
                  @let cancelled = order.status === 'cancelada';
                  <div
                    class="bg-white border border-gray-300 rounded-md p-4.5 flex flex-col gap-3.5"
                  >
                    <div class="flex items-center justify-between gap-2.5">
                      <div class="flex items-center gap-2 min-w-0">
                        <span
                          class="text-xs font-bold px-2.5 py-1 rounded-md whitespace-nowrap"
                          [class]="qrStatusClass(order)"
                        >
                          {{ statusLabel(order) }}
                        </span>
                        <span class="text-sm text-gray-500 truncate">{{
                          qrStatusHint(order)
                        }}</span>
                      </div>
                      <span class="text-sm text-gray-400 tabular-nums shrink-0">{{
                        orderTime(order)
                      }}</span>
                    </div>

                    <ul class="flex flex-col divide-y divide-gray-100">
                      @for (item of order.items ?? []; track item.id) {
                        @let parts = splitVariantLabel(variantLabel(item.product_variant_id));
                        @let promo = itemPromo(item);
                        @let optionsText = optionsSummary(item);
                        <li class="flex items-start gap-3 py-3.5 first:pt-0">
                          <div
                            class="shrink-0 w-9 h-9 rounded-full bg-gray-100 flex items-center justify-center text-sm font-bold"
                            [class]="cancelled ? 'text-gray-400' : 'text-gray-500'"
                          >
                            {{ item.quantity }}x
                          </div>
                          <div class="flex-1 min-w-0 space-y-1.5">
                            <div class="flex items-start justify-between gap-3">
                              <div class="min-w-0">
                                <p
                                  class="font-semibold text-base truncate"
                                  [class]="cancelled ? 'text-gray-400' : 'text-gray-900'"
                                >
                                  {{ parts.product }}
                                </p>
                                <p
                                  class="text-sm truncate"
                                  [class]="cancelled ? 'text-gray-400' : 'text-gray-500'"
                                >
                                  {{ parts.variant }}{{ optionsText ? ' · ' + optionsText : '' }}
                                </p>
                              </div>
                              <div class="text-right shrink-0">
                                @if (cancelled) {
                                  <div
                                    class="font-sora font-bold text-base tabular-nums text-gray-400 line-through"
                                  >
                                    {{ itemLineTotal(item) | money }}
                                  </div>
                                } @else if (promo) {
                                  <div
                                    class="font-sora font-bold text-red-600 text-base tabular-nums"
                                  >
                                    {{ itemLineTotal(item) | money }}
                                  </div>
                                } @else {
                                  <div
                                    class="font-sora font-bold text-base tabular-nums text-gray-900"
                                  >
                                    {{ itemLineTotal(item) | money }}
                                  </div>
                                }
                              </div>
                            </div>
                            @if (promo && !cancelled) {
                              <div class="flex items-center gap-1.5 flex-wrap">
                                <span class="line-through text-xs text-gray-400 tabular-nums">{{
                                  itemOriginalLineTotal(item) | money
                                }}</span>
                                <span
                                  class="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold px-2 py-0.5 rounded-md"
                                >
                                  <span class="w-3.5 h-3.5 block"><app-icon name="check" /></span>
                                  Ahorras {{ promo.savings | money }}
                                </span>
                              </div>
                            }
                            @if (item.notes && !cancelled) {
                              <span
                                class="inline-flex items-center gap-1.5 bg-amber-50 text-amber-700 border border-amber-200 text-xs font-semibold px-2.5 py-1 rounded-md w-fit"
                              >
                                <span class="w-3.5 h-3.5 block"><app-icon name="tags" /></span>
                                {{ item.notes }}
                              </span>
                            }
                          </div>
                        </li>
                      }
                    </ul>

                    <div class="flex items-center justify-between pt-3 border-t border-gray-300">
                      <span class="text-xs font-bold tracking-wide text-gray-400 uppercase"
                        >Total</span
                      >
                      <span
                        class="font-sora font-bold text-xl tabular-nums"
                        [class]="cancelled ? 'text-gray-400 line-through' : 'text-gray-900'"
                      >
                        {{ orderTotal(order) | money }}
                      </span>
                    </div>

                    <!-- Pago (spec 024/025): solo aplica mientras la orden sigue
                         'pendiente'. Todo pedido nace ya con su intento de pago
                         adjunto (spec 025) — el único caso sin
                         current_payment_attempt es un pedido creado antes de
                         este cambio (research.md spec 025, Decisión 7), que no
                         tiene ningún camino de UI para resolverlo aquí. -->
                    @if (order.status === 'pendiente' && order.current_payment_attempt) {
                      <div class="pt-3 border-t border-gray-300">
                        @if (order.current_payment_attempt.cash_amount != null) {
                          <!-- spec 130 (FR-008): desglose de pago mixto — cada
                               porción confirma por su lado; "Pago confirmado"
                               solo aplica cuando AMBAS ya están resueltas. -->
                          @if (
                            order.current_payment_attempt.status === 'confirmado' &&
                            order.current_payment_attempt.cash_confirmed_at
                          ) {
                            <p
                              class="flex items-center justify-center gap-1.5 text-sm text-emerald-700 font-medium text-center"
                            >
                              <span class="w-4 h-4 block"><app-icon name="check-circle" /></span>
                              Pago confirmado — Pago mixto
                            </p>
                          } @else if (order.current_payment_attempt.status === 'rechazado') {
                            <div class="text-center">
                              <p class="text-sm text-red-600 mb-2">
                                Tu comprobante fue rechazado. Puedes intentar de nuevo.
                              </p>
                              <button
                                (click)="openPayment(order)"
                                class="w-full h-10 text-sm font-semibold text-white bg-emerald-600 rounded-xl hover:bg-emerald-700 transition-colors"
                              >
                                Reintentar pago
                              </button>
                            </div>
                          } @else {
                            <div class="flex flex-col gap-1.5">
                              @if (order.current_payment_attempt.cash_confirmed_at) {
                                <p
                                  class="flex items-center justify-center gap-1.5 text-sm text-emerald-700 text-center"
                                >
                                  <span class="w-4 h-4 block"
                                    ><app-icon name="check-circle"
                                  /></span>
                                  {{ order.current_payment_attempt.cash_amount | money }} en
                                  efectivo — confirmado
                                </p>
                              } @else {
                                <p
                                  class="flex items-center justify-center gap-1.5 text-sm text-amber-700 text-center"
                                >
                                  <span class="w-4 h-4 block"><app-icon name="wallet" /></span>
                                  {{ order.current_payment_attempt.cash_amount | money }} en
                                  efectivo — pendiente al recibir
                                </p>
                              }
                              @if (order.current_payment_attempt.status === 'confirmado') {
                                <p
                                  class="flex items-center justify-center gap-1.5 text-sm text-emerald-700 text-center"
                                >
                                  <span class="w-4 h-4 block"
                                    ><app-icon name="check-circle"
                                  /></span>
                                  {{ order.current_payment_attempt.transfer_amount | money }} por
                                  transferencia — verificado
                                </p>
                              } @else {
                                <p
                                  class="flex items-center justify-center gap-1.5 text-sm text-amber-700 text-center"
                                >
                                  <span class="w-4 h-4 block"><app-icon name="clock" /></span>
                                  {{ order.current_payment_attempt.transfer_amount | money }} por
                                  transferencia — en verificación
                                </p>
                              }
                            </div>
                          }
                        } @else if (order.current_payment_attempt.status === 'confirmado') {
                          <p
                            class="flex items-center justify-center gap-1.5 text-sm text-emerald-700 font-medium text-center"
                          >
                            <span class="w-4 h-4 block"><app-icon name="check-circle" /></span>
                            Pago confirmado —
                            {{ order.current_payment_attempt.payment_method_name }}
                          </p>
                        } @else if (order.current_payment_attempt.status === 'rechazado') {
                          <div class="text-center">
                            <p class="text-sm text-red-600 mb-2">
                              Tu comprobante fue rechazado. Puedes intentar de nuevo.
                            </p>
                            <button
                              (click)="openPayment(order)"
                              class="w-full h-10 text-sm font-semibold text-white bg-emerald-600 rounded-xl hover:bg-emerald-700 transition-colors"
                            >
                              Reintentar pago
                            </button>
                          </div>
                        } @else if (order.current_payment_attempt.is_cash) {
                          <p
                            class="flex items-center justify-center gap-1.5 text-sm text-amber-700 text-center"
                          >
                            <span class="w-4 h-4 block"><app-icon name="wallet" /></span>
                            Vas a pagar en efectivo — el personal confirmará al recibirlo.
                          </p>
                        } @else if (order.current_payment_attempt.receipt_file_url) {
                          <p
                            class="flex items-center justify-center gap-1.5 text-sm text-amber-700 text-center"
                          >
                            <span class="w-4 h-4 block"><app-icon name="upload" /></span>
                            Comprobante enviado — esperando revisión del personal.
                          </p>
                        } @else {
                          <!-- spec 132 (A-144, FR-023): la verificación es en
                               persona del cajero al entregar el pedido — el
                               comensal no sube nada, solo ve la misma
                               instrucción que ya vio en la confirmación. -->
                          <p
                            class="flex items-center justify-center gap-1.5 text-sm text-amber-700 text-center"
                          >
                            <span class="w-4 h-4 block"><app-icon name="clock" /></span>
                            {{ paymentInstruction(order) }}
                          </p>
                        }
                      </div>
                    }

                    @if (canCancel(order)) {
                      <button
                        (click)="cancelOrder(order)"
                        [disabled]="cancelling() === order.id"
                        class="w-full h-11 text-sm font-semibold text-red-600 border border-red-200 rounded-md hover:bg-red-50 disabled:opacity-40 transition-colors"
                      >
                        {{ cancelling() === order.id ? 'Cancelando...' : 'Cancelar pedido' }}
                      </button>
                    }
                  </div>
                } @empty {
                  <!-- Un panel se cerraba con la ✕; una página necesita su propia salida. -->
                  <div
                    class="text-center py-16 border border-dashed border-gray-300 rounded-xl text-gray-400"
                  >
                    <p class="font-medium">Aún no has enviado pedidos</p>
                    <button
                      (click)="goToSection('carta')"
                      class="mt-4 px-5 py-2.5 bg-violet-600 text-white text-sm font-semibold rounded-xl hover:bg-violet-700 transition-colors"
                    >
                      Ver la carta
                    </button>
                  </div>
                }

                @if (orderError()) {
                  <p class="text-xs text-red-600 text-center" role="alert">{{ orderError() }}</p>
                }
              </div>
            } @else if (section() === 'pago') {
              <!-- HU-010: datos de pago consultables en cualquier momento, no solo en el
                   paso 3 del checkout -- ver spec, Contexto (el comensal que envía el pedido
                   sin alcanzar a transferir no tenía forma de volver a ver la cuenta/QR). -->
              <div class="space-y-4">
                @if (transferMethodsError()) {
                  <p class="text-xs text-red-600 text-center" role="alert">
                    {{ transferMethodsError() }}
                  </p>
                } @else if (loadingPaymentMethods()) {
                  <p class="text-sm text-gray-400 text-center py-8">Cargando datos de pago…</p>
                } @else {
                  <!-- HU-010 (ampliación): cuánto falta pagar, no solo dónde -- a pedido del
                       usuario, para el comensal que ya envió el pedido y necesita el monto
                       exacto a transferir, no solo la cuenta. -->
                  @if (pendingTransferDues().length > 0) {
                    <div class="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-2.5">
                      <p class="text-sm font-semibold text-amber-800">Tienes un pago pendiente</p>
                      @for (due of pendingTransferDues(); track due.orderId) {
                        <div class="flex items-center justify-between gap-3">
                          <p class="text-sm text-amber-800">Debes transferir por {{ due.label }}</p>
                          <p class="text-base font-bold text-amber-900 tabular-nums shrink-0">
                            {{ due.amount | money }}
                          </p>
                        </div>
                      }
                    </div>
                  }
                  @if (transferMethods().length > 0) {
                    <p class="text-sm text-gray-500">
                      Estas son las cuentas habilitadas por el negocio para recibir
                      transferencias. Transfiere el valor exacto de tu pedido y muestra el
                      comprobante desde la app de tu banco al personal cuando te lo entreguen.
                    </p>
                  }
                  <app-payment-methods-info [methods]="transferMethods()" />
                }
              </div>
            } @else if (categories().length === 0) {
              <div class="text-center py-16">
                <span class="w-12 h-12 text-gray-300 mx-auto mb-4 block" aria-hidden="true"
                  ><app-icon name="package"
                /></span>
                <p class="text-gray-600 font-medium">El menú no tiene productos disponibles</p>
              </div>
            } @else if (visibleProducts().length === 0) {
              <div class="text-center py-16">
                <span class="w-12 h-12 text-gray-300 mx-auto mb-4 block" aria-hidden="true"
                  ><app-icon name="search"
                /></span>
                <p class="text-gray-600 font-medium">
                  <span [textContent]="emptyCatalogMessage()"></span>
                </p>
              </div>
            } @else {
              @if (searchOpen() && search()) {
                <p class="text-sm text-gray-400 mb-3">
                  {{ visibleProducts().length }} resultado(s) en toda la carta
                </p>
              }
              <div class="grid grid-cols-2 md:grid-cols-3 gap-4">
                @for (product of visibleProducts(); track product.id) {
                  <button
                    (click)="openProduct(product)"
                    [disabled]="isProductSoldOut(product)"
                    [attr.aria-disabled]="isProductSoldOut(product) ? 'true' : null"
                    class="text-left bg-white rounded-lg border border-gray-300 overflow-hidden hover:border-violet-300 active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-gray-300 disabled:active:scale-100"
                  >
                    <div
                      class="relative w-full aspect-square bg-violet-50 flex items-center justify-center text-4xl overflow-hidden"
                    >
                      <!-- spec 093 (escenario 6): sigue visible, atenuado, sin poder
                           agregarse al carrito. spec 148: mismo trato para marca
                           manual y agotado por inventario (FR-012). -->
                      @if (isProductSoldOut(product)) {
                        <span class="dm-badge dm-badge-sold-out absolute top-2 right-2">
                          Agotado
                        </span>
                      } @else if (hasPromotion(product)) {
                        <!-- spec 066 (A-67, FR-013): insignia **genérica**, la misma para
                             porcentaje y para paquete. La anterior se derivaba de que
                             hubiera precio unitario con descuento, así que una promoción
                             de paquete no producía ninguna señal en la carta.
                             spec 130 (rediseño): pastilla blanca con borde y texto violeta,
                             sin emoji — mismo patrón que design/Bienvenida QR.dc.html. -->
                        <span
                          data-testid="promo-badge"
                          class="dm-badge dm-badge-promo absolute top-2 right-2"
                        >
                          Promo
                        </span>
                      }
                      @if (product.image_url) {
                        <img
                          [src]="product.image_url"
                          [alt]="product.name"
                          class="w-full h-full object-cover"
                        />
                      } @else {
                        <span class="w-10 h-10 text-gray-300"><app-icon name="image-off" /></span>
                      }
                    </div>
                    <div class="p-3">
                      <p class="font-semibold text-gray-900 text-sm leading-tight">
                        {{ product.name }}
                      </p>
                      @if (product.description) {
                        <p class="text-xs text-gray-400 mt-0.5 line-clamp-2">
                          {{ product.description }}
                        </p>
                      }
                      @if (productDiscount(product); as disc) {
                        <p class="mt-1.5 flex items-center gap-1.5 flex-wrap">
                          <span class="text-gray-400 text-xs line-through">{{
                            priceWithPrefix(product, disc.original)
                          }}</span>
                          <span class="text-violet-600 font-bold text-sm">{{
                            priceWithPrefix(product, disc.discounted)
                          }}</span>
                        </p>
                      } @else if (minPromoPrice(product); as promo) {
                        <p class="text-violet-600 font-bold text-sm mt-1.5">
                          {{ promo.isMinimum ? 'Desde ' : '' }}{{ promo.displayText }}
                        </p>
                      } @else {
                        <p class="text-violet-600 font-bold text-sm mt-1.5">
                          {{ priceLabel(product) }}
                        </p>
                      }
                    </div>
                  </button>
                }
              </div>
            }
          </div>

          <!-- Cart (desktop). top-32: la cabecera creció con la fila de categorías. -->
          <div class="hidden md:block w-80 shrink-0 sticky top-32">
            <div class="bg-white rounded-md border border-gray-300 p-5 min-h-64">
              <app-cart
                [error]="orderError()"
                [submitting]="goingToCheckout()"
                (submitOrder)="sendOrder()"
                (quantityChanged)="changeQuantity($event.itemId, $event.quantity)"
                (editAddons)="openEditAddons($event)"
                [nonEditableLineIds]="nonEditableLineIds()"
              />
            </div>
          </div>
        </div>

        <!-- Cart drawer (mobile). El botón flotante se fue a la barra inferior.
             spec rediseño (bugfix 2da ronda): app-cart ahora ES el diálogo entero cuando
             showClose es true (fondo, posición fija, máximo alto, trampa de foco, cierre) --
             ver el comentario largo en cart.component.ts. Antes este wrapper era dueño del
             diálogo y app-cart solo ponía el contenido; cruzar ese límite de componente es
             lo que rompía el scroll/pie fijo (ver commits anteriores de este mismo rediseño). -->
        <div class="md:hidden">
          @if (cartDrawerOpen()) {
            <app-cart
              [showClose]="true"
              (closed)="closeCartDrawer()"
              [error]="orderError()"
              [submitting]="goingToCheckout()"
              (submitOrder)="sendOrder()"
              (quantityChanged)="changeQuantity($event.itemId, $event.quantity)"
              (editAddons)="openEditAddons($event)"
              [nonEditableLineIds]="nonEditableLineIds()"
            />
          }
        </div>

        <!-- Barra inferior. z-30: por debajo de overlays (z-40) y paneles (z-50), para
             no quedar flotando sobre un panel abierto. -->
        <nav class="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-300 z-30">
          <div class="max-w-2xl mx-auto grid grid-cols-5 md:grid-cols-4">
            <button
              (click)="goHome()"
              class="flex flex-col items-center gap-1 h-16 justify-center transition-colors"
              [class]="
                section() === 'carta' ? 'text-violet-700' : 'text-gray-500 hover:text-violet-700'
              "
            >
              <span class="w-[22px] h-[22px] block"><app-icon name="home" /></span>
              <span class="text-[11px] font-semibold">Inicio</span>
            </button>

            <!-- Siempre presente, con globito solo si hay pedidos: un destino de
                 navegación que aparece y desaparece desconcierta. -->
            <button
              (click)="goToSection('pedidos')"
              class="relative flex flex-col items-center gap-1 h-16 justify-center transition-colors"
              [class]="
                section() === 'pedidos' ? 'text-violet-700' : 'text-gray-500 hover:text-violet-700'
              "
            >
              <span class="relative">
                <span class="w-[22px] h-[22px] block"><app-icon name="receipt" /></span>
                @if (myOrders().length > 0) {
                  <span
                    class="absolute -top-1.5 -right-2 min-w-4 h-4 px-1 bg-violet-700 text-white text-[10px] font-bold rounded-full flex items-center justify-center"
                  >
                    {{ myOrders().length }}
                  </span>
                }
              </span>
              <span class="text-[11px] font-semibold">Mis pedidos</span>
            </button>

            <!-- HU-010: datos de pago consultables en cualquier momento, no solo en el
                 paso 3 del checkout. -->
            <button
              (click)="goToSection('pago')"
              class="flex flex-col items-center gap-1 h-16 justify-center transition-colors"
              [class]="
                section() === 'pago' ? 'text-violet-700' : 'text-gray-500 hover:text-violet-700'
              "
            >
              <span class="w-[22px] h-[22px] block"><app-icon name="wallet" /></span>
              <span class="text-[11px] font-semibold">Pago</span>
            </button>

            <!-- En md+ el carrito ya está fijo en la columna lateral. -->
            <button
              (click)="openCartDrawer()"
              class="md:hidden relative flex flex-col items-center gap-1 h-16 justify-center text-gray-500 hover:text-violet-700 transition-colors"
            >
              <span class="relative">
                <span class="w-[22px] h-[22px] block"><app-icon name="cart" /></span>
                @if (cart.count() > 0) {
                  <span
                    class="absolute -top-1.5 -right-2 min-w-4 h-4 px-1 bg-violet-700 text-white text-[10px] font-bold rounded-full flex items-center justify-center"
                  >
                    {{ cart.count() }}
                  </span>
                }
              </span>
              <span class="text-[11px] font-semibold">Carrito</span>
            </button>

            <button
              (click)="confirmExit()"
              class="flex flex-col items-center gap-1 h-16 justify-center text-gray-500 hover:text-violet-700 transition-colors"
            >
              <span class="w-[22px] h-[22px] block"><app-icon name="exit" /></span>
              <span class="text-[11px] font-semibold">Salir</span>
            </button>
          </div>
        </nav>
      }

      <!-- Product selection modal -->
      @if (selectedProduct()) {
        <app-product-select
          [product]="selectedProductLive()!"
          [fromPromotions]="selectedProductFromPromotions()"
          [existingQtyFor]="selectedProductExistingQtyFor()"
          [addonsPerLine]="true"
          (added)="onProductAdded($event)"
          (cancelled)="closeProductSelect()"
        />
      }

      <!-- spec 089 (Historia 3): editar los adicionales y la nota de una línea del carrito.
           Reutiliza el selector de producto con la selección precargada; Guardar cambios va a
           PATCH /cart/items/{id}, Cancelar no llama al backend. -->
      @if (editing(); as ed) {
        <app-product-select
          [product]="ed.product"
          [initialSelection]="ed.selection"
          [addonsPerLine]="true"
          [quantityLocked]="true"
          [staleOptionNames]="ed.stale"
          [externalError]="editError()"
          (added)="onEditSaved($event)"
          (cancelled)="closeEdit()"
        />
      }

      <!-- Diálogo de bloqueo de salida (spec 130, A-139): único botón
           "Entendido", sin reintento ni bypass — igual al estado "exitBlock"
           del diseño de referencia. -->
      @if (exitBlocked()) {
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Tienes un pago pendiente."
          cdkTrapFocus
          cdkTrapFocusAutoCapture
          (keydown.escape)="closeExitBlocked()"
          class="dm-modal-backdrop flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            class="dm-modal-sheet w-full max-w-sm p-6 flex flex-col items-center gap-4 text-center"
          >
            <span class="w-14 h-14 rounded-full bg-amber-50 text-amber-600 grid place-items-center"
              ><span class="w-7 h-7 block"><app-icon name="wallet" /></span
            ></span>
            <h2 class="font-sora text-lg font-semibold text-gray-900">Tienes un pago pendiente.</h2>
            <p class="text-sm text-gray-500">
              Para salir, dirígete a la caja. Si no deseas llevar tu pedido, indícalo allí.
            </p>
            <button (click)="closeExitBlocked()" class="w-full dm-btn-primary">Entendido</button>
          </div>
        </div>
      }

      <!-- Modal de reintento de pago tras rechazo (spec 024, Historia 5 — sin
           cambios). Solo se abre desde "Reintentar pago" sobre un pedido ya
           existente; el pago inicial ahora pasa por la revisión de abajo. -->
      @if (payingOrder(); as order) {
        <div
          role="dialog"
          aria-modal="true"
          aria-label="¿Cómo vas a pagar?"
          cdkTrapFocus
          cdkTrapFocusAutoCapture
          (keydown.escape)="closePayment()"
          class="dm-modal-backdrop flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div class="dm-modal-sheet w-full max-w-sm">
            <div class="flex items-center justify-between px-5 py-4 border-b border-gray-300">
              <h2 class="text-base font-semibold text-gray-900">¿Cómo vas a pagar?</h2>
              <button (click)="closePayment()" aria-label="Cerrar" class="dm-icon-btn w-9 h-9">
                ✕
              </button>
            </div>
            <div class="px-5 py-4 space-y-4 max-h-[70vh] overflow-y-auto">
              @if (paymentError()) {
                <p class="text-xs text-red-600 bg-red-50 px-3 py-2 rounded-lg" role="alert">
                  {{ paymentError() }}
                </p>
              }

              @if (!activeAttempt()) {
                <!-- Paso 1: elegir método -->
                @if (paymentMethods().length === 0) {
                  <p class="text-sm text-gray-400 text-center py-4">Cargando métodos de pago…</p>
                } @else {
                  <div class="space-y-2">
                    @for (m of paymentMethods(); track m.id) {
                      <button
                        (click)="choosePaymentMethod(order, m)"
                        [disabled]="paymentSubmitting()"
                        class="w-full flex items-center gap-2 px-3 py-2.5 border border-gray-300 rounded-md text-sm font-medium text-gray-700 hover:border-emerald-400 hover:bg-emerald-50 disabled:opacity-40 transition-colors text-left"
                      >
                        {{ m.is_cash ? '💵' : '📲' }} {{ m.name }}
                      </button>
                    }
                  </div>
                }
              } @else if (!selectedMethod()?.is_cash) {
                <!-- Paso 2 (transferencia): datos de pago — spec 132 (FR-023)
                     retira la subida de comprobante; la verificación queda a
                     cargo del cajero en persona al recibir el pedido. -->
                @if (selectedMethod()?.payment_info; as info) {
                  <div class="bg-violet-50 rounded-xl p-3 space-y-1">
                    @for (key of objectKeys(info); track key) {
                      <p class="text-sm text-violet-900">
                        <span class="font-medium capitalize">{{ key }}:</span> {{ info[key] }}
                      </p>
                    }
                  </div>
                }
                <p class="text-xs text-gray-500">
                  Muestra el comprobante desde la app de tu banco al cajero cuando te entreguen el
                  pedido.
                </p>
                <button
                  type="button"
                  (click)="closePayment()"
                  class="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-xl transition-colors"
                >
                  Listo
                </button>
              } @else {
                <p class="text-sm text-gray-600 text-center py-2">
                  Elegiste efectivo — el personal confirmará el pago cuando recibas tu pedido.
                </p>
              }
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export class PublicMenuComponent implements OnInit, OnDestroy, AvailabilityTarget {
  private readonly injector = inject(Injector);
  private readonly route = inject(ActivatedRoute);

  /** Elemento que tenía el foco antes de abrir el diálogo/modal activo — para
   * devolverlo ahí al cerrar (WCAG 2.4.3). `captureFocus()` se llama en el
   * método que abre cada diálogo; `restoreFocus()` en el que lo cierra. */
  private lastFocusedElement: HTMLElement | null = null;
  private captureFocus(): void {
    this.lastFocusedElement = document.activeElement as HTMLElement | null;
  }
  private restoreFocus(): void {
    this.lastFocusedElement?.focus();
    this.lastFocusedElement = null;
  }
  private readonly router = inject(Router);
  private readonly api = inject(DinerService);
  private readonly tokenStore = inject(DinerTokenStore);
  private readonly realtime = inject(RealtimeService);
  private readonly availabilitySync = inject(AvailabilitySyncService);
  /** HU-010: misma caché de métodos de pago que ya usa el checkout, para no
   *  repetir la llamada a red si el comensal ya pasó por él en esta sesión. */
  private readonly checkoutProgress = inject(CheckoutProgressStore);
  private unregisterAvailabilityTarget: (() => void) | null = null;

  /** HU-010: métodos de transferencia activos del negocio, para la sección "Pago".
   *  `type === 'transfer'` y no solo `!is_cash`: "Pago mixto" (`type === 'mixed'`,
   *  ver `payment-method-step.component.ts`) también es `is_cash: false` pero no
   *  tiene cuenta propia (`payment_info` vacío) — mostrarlo aquí era una tarjeta
   *  sin ningún dato útil. */
  readonly transferMethods = computed(() =>
    this.checkoutProgress.paymentMethods().filter((m) => m.type === 'transfer'),
  );
  readonly loadingPaymentMethods = signal(false);
  readonly transferMethodsError = signal<string | null>(null);
  private paymentMethodsLoaded = false;

  constructor() {
    // El sondeo se relaja cuando el stream está sano y vuelve al ritmo de antes
    // en cuanto se cae. Al recuperarse, además, una recarga inmediata: lo que
    // pasara mientras estuvo caído no llegó por eventos.
    effect(() => {
      const abierto = this.realtime.status() === 'open';
      this.pollHandle?.setPeriod(abierto ? ORDERS_POLL_SSE_MS : ORDERS_POLL_MS);
    });

    // HU-010: carga los métodos de pago la primera vez que se entra a "Pago"
    // (deep link, recarga o botón de la barra), reutilizando la caché del
    // checkout si ya se cargaron en esta sesión de navegador.
    effect(() => {
      if (this.section() === 'pago' && !this.paymentMethodsLoaded) {
        this.loadPaymentMethods();
      }
    });
  }

  private async loadPaymentMethods(): Promise<void> {
    if (this.checkoutProgress.paymentMethods().length > 0) {
      this.paymentMethodsLoaded = true;
      return;
    }
    this.loadingPaymentMethods.set(true);
    this.transferMethodsError.set(null);
    try {
      const methods = await this.api.getPaymentMethods();
      this.checkoutProgress.paymentMethods.set(methods);
      this.paymentMethodsLoaded = true;
    } catch (err) {
      this.transferMethodsError.set(
        this.api.extractError(err, 'No se pudieron cargar los datos de pago.'),
      );
    } finally {
      this.loadingPaymentMethods.set(false);
    }
  }
  readonly cart = inject(DiningCartService);

  readonly view = signal<MenuView>('loading');
  readonly categories = signal<MenuCategory[]>([]);
  /** spec 040: promociones de precio por presentación vigentes ahora (FR-021). */
  readonly promotionAnnouncements = signal<MenuPromotionAnnouncement[]>([]);
  readonly errorMessage = signal<string | null>(null);
  /** Spec 077 (RF-005): banner de confirmación de pago, autodesaparece — no
   * reemplaza la vista actual (a diferencia de `session.closed`, este evento
   * no siempre cierra la sesión: en cobro dividido puede haber otros
   * comensales todavía pagando). */
  readonly paymentConfirmed = signal(false);
  private paymentConfirmedTimeout: ReturnType<typeof setTimeout> | null = null;

  readonly tableNumber = signal<number | null>(null);
  readonly tableName = signal<string | null>(null);
  /** Branding del negocio, que viaja dentro de la respuesta del menú del QR. */
  readonly businessName = signal<string | null>(null);
  readonly businessLogo = signal<string | null>(null);
  /** Zona del negocio para la hora de cada pedido (spec 138): el dispositivo del comensal puede estar en otra. */
  readonly businessTimezone = signal(FALLBACK_TIMEZONE);
  /**
   * Nombre a saludar. Se lee del carrito, no de un estado propio: el backend lo
   * devuelve en `GET /cart`, así que sobrevive a la recarga de la página.
   */
  readonly customerName = computed(() => this.cart.dinerName());

  readonly nameInput = signal('');
  readonly nameError = signal(false);
  readonly joining = signal(false);
  /** spec 162 (FR-016/FR-017): aviso legal vigente del tenant, o `null` si
   *  todavía no publicó ninguno — en ese caso no se ofrece el formulario de
   *  nombre (el backend lo rechazaría igual con 409, esto es solo UX). */
  readonly legalDocument = signal<ResolvedLegalDocument | null>(null);

  readonly selectedProduct = signal<MenuProduct | null>(null);
  /** Spec 148 (D10/H11): resuelve el producto abierto por id contra el menú
   *  **vivo** (`categories()`), con la copia de `selectedProduct()` como
   *  respaldo si ya no aparece en el catálogo. Así el selector abierto nota
   *  que el producto se agotó sin perder lo que el comensal ya eligió. */
  readonly selectedProductLive = computed<MenuProduct | null>(() => {
    const base = this.selectedProduct();
    if (!base) return null;
    for (const cat of this.categories()) {
      const found = cat.products.find((p) => p.id === base.id);
      if (found) return found;
    }
    return base;
  });
  /** spec 081: si `selectedProduct` se abrió desde la pestaña "Promociones" (foto fija al abrir). */
  readonly selectedProductFromPromotions = signal(false);
  /** spec 081 (research.md D5): cuántas unidades ya hay en el carrito para una variante+opciones, al momento de abrir el modal. */
  readonly selectedProductExistingQtyFor = signal<(variantId: string, optionKey: string) => number>(
    () => 0,
  );
  readonly cartDrawerOpen = signal(false);
  readonly orderError = signal<string | null>(null);
  /** "Revisar pedido" dispara una navegación cuyo guard (`checkoutHydrationGuard`)
   *  hace 3 peticiones HTTP antes de resolver -- sin esto, el botón no da ninguna
   *  señal mientras tanto (en localhost no se nota, en producción sí). */
  readonly goingToCheckout = signal(false);

  openCartDrawer(): void {
    this.captureFocus();
    this.cartDrawerOpen.set(true);
  }

  closeCartDrawer(): void {
    this.cartDrawerOpen.set(false);
    this.restoreFocus();
  }

  // ── spec 089 (Historia 3): editar los adicionales de una línea del carrito ──

  /** Línea del carrito cuyos adicionales se están editando (`null` = ningún selector abierto). */
  readonly editingLine = signal<CartLine | null>(null);
  /** Error del backend (p. ej. 422 de la selección) mostrado dentro del selector, sin cerrarlo. */
  readonly editError = signal<string | null>(null);

  /** Producto y presentación de una variante, buscados en el menú vigente. */
  private findVariant(variantId: string): { product: MenuProduct; variant: MenuVariant } | null {
    for (const category of this.categories()) {
      for (const product of category.products) {
        const variant = product.variants.find((v) => v.id === variantId);
        if (variant) return { product, variant };
      }
    }
    return null;
  }

  /** Líneas cuyo producto/presentación ya no está en el menú: solo se pueden quitar, no editar. */
  readonly nonEditableLineIds = computed(
    () =>
      new Set(
        this.cart
          .lines()
          .filter((l) => !this.findVariant(l.productVariantId))
          .map((l) => l.id),
      ),
  );

  /**
   * Selección precargada del selector: variante, cantidad, notas y los adicionales de la línea
   * resueltos contra el menú. Un adicional que el menú ya no ofrece (desactivado) no se puede
   * preseleccionar: se avisa y se quita al guardar.
   */
  readonly editing = computed(() => {
    const line = this.editingLine();
    if (!line) return null;
    const found = this.findVariant(line.productVariantId);
    if (!found) return null;
    const { product, variant } = found;
    const options: ChosenMenuOption[] = [];
    let missing = 0;
    for (const sel of line.optionSelections) {
      let match: {
        option: MenuOption;
        groupName: string;
        selectionMode: OptionGroupSelectionMode;
      } | null = null;
      for (const group of variant.option_groups) {
        const option = group.options.find((o) => o.id === sel.optionId);
        if (option) {
          match = { option, groupName: group.name, selectionMode: group.selection_mode };
          break;
        }
      }
      if (match) options.push({ ...match, quantity: sel.quantity });
      else missing += 1;
    }
    // spec 129: adiciones-producto ya elegidas, resueltas contra `product.toppings`
    // (a nivel de producto, no de variante) -- una desasociada después no se puede
    // preseleccionar, mismo criterio "stale" que los sabores arriba.
    const toppings: ChosenMenuTopping[] = [];
    let missingToppings = 0;
    for (const sel of line.toppingSelections ?? []) {
      const topping = (product.toppings ?? []).find((t) => t.id === sel.toppingProductId);
      if (topping) toppings.push({ topping, quantity: sel.quantity });
      else missingToppings += 1;
    }
    const stale = [
      ...(missing === 0 ? [] : [missing === 1 ? 'Un adicional' : `${missing} adicionales`]),
      ...(missingToppings === 0
        ? []
        : [missingToppings === 1 ? 'Una adición' : `${missingToppings} adiciones`]),
    ];
    return {
      product,
      stale,
      selection: {
        product,
        variant,
        options,
        toppings,
        quantity: line.quantity,
        notes: line.notes,
      },
    };
  });

  openEditAddons(lineId: string): void {
    const line = this.cart.lines().find((l) => l.id === lineId);
    if (!line || !this.findVariant(line.productVariantId)) return;
    this.editError.set(null);
    this.orderError.set(null);
    this.captureFocus();
    this.editingLine.set(line);
  }

  /** Cancelar o cerrar: la línea queda intacta y no se llama al backend. */
  closeEdit(): void {
    this.editingLine.set(null);
    this.editError.set(null);
    this.restoreFocus();
  }

  async onEditSaved(selection: ProductSelection): Promise<void> {
    const line = this.editingLine();
    if (!line) return;
    this.editError.set(null);
    try {
      await this.cart.updateItem(line.id, selection.options, selection.notes, selection.toppings);
      this.closeEdit();
    } catch (err) {
      if (err instanceof DinerSessionExpiredError) {
        this.closeEdit();
        this.handleSessionError(err);
        return;
      }
      // 422/409 del backend: se muestra su mensaje SIN cerrar el selector.
      // Spec 148 (US3, T080): 409 unificado primero, mismo criterio que `showCartError`.
      const conflict = parseSoldOutConflict(err);
      if (conflict) {
        this.cart.applyConflict(conflict);
        this.editError.set(conflict.error);
        return;
      }
      const stock = this.api.stockConflict(err);
      this.editError.set(
        stock
          ? `No queda suficiente ${stock.insumo} para esa cantidad.`
          : this.api.extractError(err, 'No se pudieron guardar los cambios.'),
      );
    }
  }

  /**
   * Pedidos de este comensal. Se refrescan desde `GET /cart/orders`, nunca se
   * reconstruyen con estado local: el avance de cocina solo lo sabe el backend.
   */
  readonly myOrders = signal<DiningOrder[]>([]);
  /** Spec 130 (A-139, contracts/bloqueo-salida.md): diálogo de "Tienes un
   *  pago pendiente." — único botón "Entendido", sin reintento ni bypass. */
  readonly exitBlocked = signal(false);

  /**
   * HU-010: pedidos propios con un monto por transferencia aún sin confirmar
   * -- lo que ve la sección "Pago" como recordatorio de cuánto falta pagar.
   * Mismo criterio de "pago pendiente" que `hasOwnPendingPayment()` (FR-009/
   * FR-011), pero sin filtrar por `cash_amount`/`cash_confirmed_at`: esa parte
   * se paga en persona, no transfiriendo, así que no es de interés aquí.
   *
   * `payment_status === 'PAID'` también cierra la deuda: el cajero puede
   * cobrar el pedido completo desde caja (crea una `Sale`) sin pasar por la
   * confirmación puntual del `current_payment_attempt` -- son dos señales de
   * "ya está pagado" independientes entre sí, y cualquiera de las dos basta
   * para no seguir pidiéndole al comensal que transfiera algo ya cobrado.
   */
  readonly pendingTransferDues = computed(() =>
    this.myOrders()
      .filter((order) => order.status !== 'cancelada' && order.payment_status !== 'PAID')
      .flatMap((order) => {
        const attempt = order.current_payment_attempt;
        if (!attempt || attempt.is_cash || attempt.status === 'confirmado') return [];
        const isMixed = attempt.cash_amount != null;
        return [
          {
            orderId: order.id,
            // "Pago mixto" no identifica la cuenta real (ver spec HU-010, Fuera de
            // alcance) -- la etiqueta aquí solo aclara que es la PORCIÓN a
            // transferir, no el total del pedido.
            label: isMixed ? 'Transferencia de tu pago mixto' : attempt.payment_method_name,
            amount: isMixed ? (attempt.transfer_amount ?? 0) : this.orderTotal(order),
          },
        ];
      }),
  );
  /**
   * Sección visible. Sale del query param `v` para que quede en el historial: desde
   * "Mis pedidos", el botón atrás del teléfono devuelve a la carta en vez de sacar al
   * comensal del menú.
   */
  readonly section = signal<MenuSection>('carta');
  /** Id del pedido que se está cancelando (para deshabilitar su botón). */
  readonly cancelling = signal<string | null>(null);

  // ── Pagos: reintento tras rechazo (spec 024, Historia 5 — sin cambios) ─────
  /** Orden para la que está abierto el modal de reintento, o `null` si está
   *  cerrado. Solo aplica a un pedido ya existente cuyo intento más reciente
   *  fue rechazado — la orden ya trae su primer intento desde que nace
   *  (spec 025), así que este modal ya no cubre el pago inicial. */
  readonly payingOrder = signal<DiningOrder | null>(null);
  readonly paymentMethods = signal<DinerPaymentMethod[]>([]);
  readonly selectedMethod = signal<DinerPaymentMethod | null>(null);
  /** El intento ya creado en este modal — controla si se muestra la
   *  selección de método (paso 1) o la carga de comprobante (paso 2). */
  readonly activeAttempt = signal<DinerPaymentAttempt | null>(null);
  readonly paymentSubmitting = signal(false);
  readonly paymentError = signal<string | null>(null);

  /** Categoría abierta en las pestañas. Se fija a la primera al cargar el menú. */
  readonly activeCategoryId = signal<string | null>(null);
  /** Expuesto para la plantilla — un `const` de módulo no es enlazable directamente. */
  readonly promotionsTabId = PROMOTIONS_TAB_ID;
  /** La lupa sustituye las pestañas por el input: en un móvil no caben las dos. */
  readonly searchOpen = signal(false);
  readonly search = signal('');
  /**
   * Mensaje del catálogo vacío (spec 134, FR-021, nivel B): alterna entre textos y uno
   * lleva lo que se escribe en el buscador; con `[textContent]` sigue al valor real
   * aunque un traductor haya envuelto el texto.
   */
  readonly emptyCatalogMessage = computed(() => {
    if (this.activeCategoryId() === this.promotionsTabId) {
      return 'No hay promociones activas en este momento.';
    }
    if (this.searchOpen() && this.search())
      return `Ningún producto coincide con «${this.search()}»`;
    return 'Esta categoría no tiene productos disponibles';
  });

  /**
   * Cae en la primera categoría si no hay ninguna elegida. Así no hay que sincronizar
   * el signal al cargar el menú ni al reanudar sesión: la carta nunca se ve vacía.
   *
   * spec 081: con la pestaña "Promociones" activa, `activeCategoryId()` no coincide con
   * ninguna categoría real — sin este `null` explícito, el `find()` fallaría y el
   * `?? this.categories()[0]` resolvería a la primera categoría, pintándola también
   * como activa en las pestañas (dos pestañas resaltadas a la vez).
   *
   * spec 144: si la pestaña queda sin promociones (p. ej. un refresco la vació)
   * mientras estaba seleccionada, ya no existe como botón — cae a la primera
   * categoría real en vez de quedarse en un estado sin pestaña resaltada.
   */
  readonly activeCategory = computed<MenuCategory | null>(() => {
    if (this.activeCategoryId() === PROMOTIONS_TAB_ID && this.promotionAnnouncements().length > 0) {
      return null;
    }
    return (
      this.categories().find((c) => c.id === this.activeCategoryId()) ??
      // TS tipa el índice como no-nulo, pero con la carta vacía es `undefined`:
      // el tipo explícito conserva ese caso y justifica el `?.` de la plantilla.
      this.categories()[0] ??
      null
    );
  });

  /** Id del `role="tab"` activo, para `aria-labelledby` del panel de productos. */
  readonly activeTabId = computed<string | null>(() => {
    if (this.activeCategoryId() === PROMOTIONS_TAB_ID && this.promotionAnnouncements().length > 0) {
      return 'tab-promos';
    }
    const cat = this.activeCategory();
    return cat ? `tab-${cat.id}` : null;
  });

  /**
   * Patrón APG "Tabs": ←/→ mueven el foco entre pestañas (con wraparound),
   * Home/End al primero/último. Solo mueve el foco y dispara `selectCategory`
   * sobre la pestaña destino — no cambia cómo se selecciona una categoría.
   */
  onTabKeydown(event: KeyboardEvent): void {
    const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    const tablist = event.currentTarget as HTMLElement;
    const tabs = Array.from(tablist.querySelectorAll<HTMLElement>('[role="tab"]'));
    if (tabs.length === 0) return;
    const currentIndex = tabs.findIndex((tab) => tab === document.activeElement);
    let nextIndex = currentIndex;
    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = tabs.length - 1;
    if (nextIndex === currentIndex) return;
    event.preventDefault();
    const nextTab = tabs[nextIndex];
    nextTab.focus();
    nextTab.click();
  }

  /**
   * Lo que se pinta en la rejilla.
   *
   * Buscando se ignora la pestaña y se recorre **toda** la carta: quien escribe un
   * nombre quiere ese producto, no ese producto dentro de la categoría que dejó
   * abierta. La pestaña "Promociones" (spec 081) sigue el mismo patrón: recorre toda
   * la carta, pero filtra por `hasPromotion()` en vez de por coincidencia de texto —
   * mismo criterio que ya pinta la insignia "🎉 Promo" (spec 066), sin duplicarlo.
   */
  readonly visibleProducts = computed<MenuProduct[]>(() => {
    const q = normalizeText(this.search());
    if (this.searchOpen() && q) {
      return this.categories()
        .flatMap((c) => c.products)
        .filter((p) => normalizeText(p.name).includes(q));
    }
    if (this.activeCategoryId() === PROMOTIONS_TAB_ID && this.promotionAnnouncements().length > 0) {
      return this.categories()
        .flatMap((c) => c.products)
        .filter((p) => this.hasPromotion(p));
    }
    return this.activeCategory()?.products ?? [];
  });

  private readonly lookup = computed(() => buildMenuLookup(this.categories()));

  readonly tableLabel = computed(() => {
    const n = this.tableNumber();
    const name = this.tableName();
    if (n != null && name) return `Mesa ${n} · ${name}`;
    if (n != null) return `Mesa ${n}`;
    return name ?? '';
  });

  /** Token **firmado** del QR (JWT): lleva tenant + mesa. */
  private token = '';
  private pollHandle: VisibleInterval | null = null;
  /** Bajas de los handlers de tiempo real. */
  private rtOff: (() => void)[] = [];
  private refreshHandle: ReturnType<typeof setTimeout> | null = null;

  /** Spec 148 (D10): mientras vive, además del índice de `DiningCartService`
   *  (raíz, sobrevive a este componente), parcha su propia copia de `categories`
   *  para que las tarjetas del menú se actualicen sin recargar. */
  applyAvailability(changes: readonly AvailabilityChange[]): void {
    this.categories.update((cats) => applyChanges(cats, changes));
  }

  applyAvailabilitySnapshot(snapshot: AvailabilitySnapshot): void {
    this.categories.update((cats) => applySnapshot(cats, snapshot));
  }

  async ngOnInit(): Promise<void> {
    this.unregisterAvailabilityTarget = this.availabilitySync.registerTarget(this);
    this.token = this.route.snapshot.paramMap.get('token') ?? '';

    // La sección la manda la URL, no el estado: así el botón atrás la deshace y una
    // recarga estando en "Mis pedidos" vuelve ahí.
    this.route.queryParamMap.subscribe((params) => {
      const rawSection = params.get(SECTION_PARAM);
      this.section.set(
        rawSection === 'pedidos' || rawSection === 'pago' ? rawSection : 'carta',
      );
      if (params.get(CART_PARAM) === 'abierto') {
        this.cartDrawerOpen.set(true);
        this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { [CART_PARAM]: null },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
      }
    });

    // 1. Resolver mesa + menú desde el token firmado.
    try {
      const { table, business, categories, promotions, legalDocument } =
        await this.api.resolveByToken(this.token);
      this.tableNumber.set(table.number);
      this.tableName.set(table.name);
      this.businessName.set(business?.name ?? null);
      this.businessLogo.set(business?.logo_url ?? null);
      this.businessTimezone.set(business?.timezone ?? FALLBACK_TIMEZONE);
      this.legalDocument.set(legalDocument);
      this.categories.set(categories);
      this.promotionAnnouncements.set(promotions ?? []);
      this.cart.indexMenu(categories);
      // spec 081 (FR-014): si hay algo en promoción al entrar, es lo primero que ve el
      // comensal. Solo al cargar el menú por primera vez — no se repite en refrescos
      // posteriores porque `categories.set(...)` solo ocurre aquí, una vez por instancia.
      if (categories.some((c) => c.products.some((p) => this.hasPromotion(p)))) {
        this.activeCategoryId.set(PROMOTIONS_TAB_ID);
      }
    } catch (err) {
      this.handleResolveError(err);
      return;
    }

    // 2. ¿Este acceso ya fue cerrado explícitamente en esta pestaña? Si es así,
    //    no se ofrece el flujo de nombre — el único camino de vuelta es volver a
    //    escanear el QR físico (FR-002 a FR-006; `research.md` Decisión 1).
    if (this.tokenStore.isExited(this.token)) {
      this.view.set('exited');
      return;
    }

    // 3. ¿Hay sesión que restaurar? Se comprueba contra el backend, no contra
    //    el estado local: un 401 aquí significa "vuelve a escanear el QR".
    if (!this.tokenStore.token()) {
      this.view.set('name');
      return;
    }
    try {
      await Promise.all([this.cart.load(), this.refreshOrders()]);
      this.view.set('menu');
      this.startPolling();
      this.connectRealtime();
    } catch (err) {
      // Token inválido, sesión cerrada o mesa ya cobrada. spec 089 (A-95, FR-017a): si el 401 es de
      // cierre (`X-Session-State: closed`) es un token anterior → acceso denegado (no "gracias",
      // que solo se ve en el momento del cierre); si no, se vuelve a pedir el nombre.
      if (err instanceof DinerSessionExpiredError && err.closed) {
        this.denyAccess();
      } else {
        this.expireSession('expired', 'Tu sesión terminó. Ingresa tu nombre de nuevo.');
      }
    }
  }

  ngOnDestroy(): void {
    this.stopPolling();
    this.disconnectRealtime();
    this.unregisterAvailabilityTarget?.();
    this.unregisterAvailabilityTarget = null;
  }

  /** Expuesto para la plantilla (spec 148, FR-012). */
  readonly isProductSoldOut = isProductSoldOut;

  priceLabel(product: MenuProduct): string {
    const prices = product.variants.map((v) => effectivePrice(v.price, v.discounted_price));
    if (prices.length === 0) return '';
    return this.priceWithPrefix(product, Math.min(...prices));
  }

  /**
   * Un precio de la tarjeta, con el "Desde" delante si el producto tiene varias
   * presentaciones y el de la tarjeta es solo la más barata.
   */
  priceWithPrefix(product: MenuProduct, price: number): string {
    const prefijo = product.variants.length > 1 ? 'Desde ' : '';
    return prefijo + formatMoney(price);
  }

  /**
   * Descuento de la MISMA presentación que `priceLabel` ya muestra (la de
   * menor precio efectivo), para que la insignia % y el precio tachado
   * nunca contradigan el número pintado en el tile. Si solo una
   * presentación que no es la más barata tiene descuento, el tile no
   * muestra insignia — misma simplificación que `priceLabel` ya hace al
   * colapsar todas las presentaciones a un solo precio representativo.
   */
  productDiscount(product: MenuProduct): DiscountInfo | null {
    if (product.variants.length === 0) return null;
    const cheapest = product.variants.reduce(
      (min, v) =>
        effectivePrice(v.price, v.discounted_price) <
        effectivePrice(min.price, min.discounted_price)
          ? v
          : min,
      product.variants[0],
    );
    return discountInfo(cheapest.price, cheapest.discounted_price, cheapest.discount_kind);
  }

  /**
   * spec 084 (bug 1, FR-012/013): precio (o precio mínimo, "Desde $X") de la
   * regla vigente que cubre alguna variante del producto, para el caso que
   * `productDiscount()` no cubre -- precio de paquete (o porcentaje) con
   * `min_qty >= 2`, la norma desde spec 083 FR-025, donde antes la tarjeta no
   * mostraba ningún precio de promoción, solo la insignia genérica.
   */
  minPromoPrice(product: MenuProduct): MinPromoPrice | null {
    return minPromoPriceForProduct(product.variants);
  }

  /**
   * spec 066 (A-67, FR-013): un producto tiene promoción si alguna de sus
   * presentaciones trae información de promoción del backend.
   *
   * Es una **lectura**, no una evaluación de reglas ni de vigencia: eso ya lo hizo
   * el backend al poblar `promotion`. Por eso no se añadió un `has_promotion` al
   * DTO del producto — sería superficie de contrato derivable de un campo que ya
   * viaja, y podría desincronizarse (research.md D-11).
   *
   * `productDiscount` se conserva y sigue gobernando el **tachado** (FR-015); lo
   * que pierde es el gobierno de la insignia.
   *
   * spec 115: extraído a `promotion-pricing.util.ts` para que el catálogo de la
   * orden manual use el mismo criterio sin duplicarlo; se reexpone como
   * propiedad de instancia (en vez de una llamada libre) porque la plantilla ya
   * lo invoca como `hasPromotion(product)` sin `this.` (mismo patrón que
   * `splitVariantLabel` en otros componentes de este módulo).
   */
  readonly hasPromotion = hasPromotion;

  async confirmName(): Promise<void> {
    const name = this.nameInput().trim();
    if (!name) {
      this.nameError.set(true);
      return;
    }
    this.nameError.set(false);
    this.errorMessage.set(null);

    if (!this.token) {
      this.errorMessage.set('No se pudo identificar la mesa. Escanea el QR nuevamente.');
      return;
    }
    // spec 162 (FR-016): sin aviso legal vigente no se ofrece el formulario de
    // nombre — control real de UX; el backend igual rechazaría con 409.
    if (!this.legalDocument()) {
      this.errorMessage.set(
        'Este negocio todavía no tiene su aviso legal publicado; no se puede continuar.',
      );
      return;
    }

    this.joining.set(true);
    try {
      // Si la mesa ya tiene sesión activa, esto **une** al comensal a ella.
      await this.api.openSession(this.token, name);
      // El nombre a mostrar sale de aquí: el carrito trae el `display_label` ya
      // desambiguado ("Ana (2)"), el mismo que ven cocina y staff.
      await this.cart.load();
      await this.refreshOrders();
      this.view.set('menu');
      this.startPolling();
      this.connectRealtime();
    } catch (err) {
      this.errorMessage.set(this.api.extractError(err, 'No se pudo unirte a la mesa.'));
    } finally {
      this.joining.set(false);
    }
  }

  openProduct(product: MenuProduct): void {
    this.captureFocus();
    this.selectedProduct.set(product);
    this.selectedProductFromPromotions.set(this.activeCategoryId() === PROMOTIONS_TAB_ID);
    // Cierre sobre el carrito tal como está al abrir (spec 081, research.md D5) — no
    // necesita ser reactivo mientras el modal permanece abierto.
    const lines = this.cart.lines();
    this.selectedProductExistingQtyFor.set(
      (variantId: string, optionKey: string) =>
        lines.find((l) => l.productVariantId === variantId && l.optionKey === optionKey)
          ?.quantity ?? 0,
    );
  }

  // --- Categorías y búsqueda ---

  selectCategory(categoryId: string): void {
    this.activeCategoryId.set(categoryId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  @ViewChild('searchInput') private searchInputRef?: ElementRef<HTMLInputElement>;

  openSearch(): void {
    this.searchOpen.set(true);
    // `autofocus` no es idiomático en Angular ni fiable entre navegadores; se
    // mueve el foco a mano una vez el `@if (searchOpen())` ya pintó el input.
    afterNextRender(() => this.searchInputRef?.nativeElement.focus(), { injector: this.injector });
  }

  /** Cierra el buscador y limpia: reabrirlo con el texto anterior desconcierta. */
  closeSearch(): void {
    this.searchOpen.set(false);
    this.search.set('');
  }

  // --- Barra inferior ---

  /**
   * Cambia de sección por la URL, no por estado suelto: es lo que mete la sección en
   * el historial del navegador.
   *
   * `queryParamsHandling: 'merge'` **no es opcional**: el token de sesión del comensal
   * viaja en el param `s` (ver `DinerTokenStore`) y reemplazar los params lo borraría,
   * echando al comensal de su propia mesa.
   */
  goToSection(section: MenuSection): void {
    this.cartDrawerOpen.set(false);
    this.closeSearch();
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { [SECTION_PARAM]: section === 'carta' ? null : section },
      queryParamsHandling: 'merge',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /** "Inicio": vuelve a la carta, sin tocar la categoría que venía mirando. */
  goHome(): void {
    this.goToSection('carta');
  }

  /**
   * Salir pide confirmación: en la cabecera era un botón apartado, pero en la barra
   * queda a un dedo del carrito y un toque de más cerraría la sesión y el pedido.
   * Se usa `confirm` nativo porque `app-confirm-dialog` solo vive en el dashboard.
   *
   * Spec 130 (A-139, contracts/bloqueo-salida.md): primero revisa los pedidos
   * ya cargados de "Mis pedidos" — si alguno propio, no cancelado, tiene el
   * pago sin confirmar, se muestra el diálogo de bloqueo sin llamar al
   * backend (el comensal ya sabe que no puede salir, no hace falta la
   * confirmación nativa de `confirm()` antes).
   *
   * El aviso "tus pedidos ya enviados siguen en cocina" solo tiene sentido
   * si de verdad queda algo sin entregar (`hasPendingKitchenWork`) — antes
   * salía con cualquier pedido propio, aunque ya estuviera todo entregado y
   * pagado, lo cual era simplemente falso. Con todo resuelto (nada en
   * cocina, sin pago pendiente) se sale directo, sin fricción de más.
   */
  confirmExit(): void {
    if (this.hasOwnPendingPayment()) {
      this.captureFocus();
      this.exitBlocked.set(true);
      return;
    }
    const orders = this.myOrders();
    if (orders.some((order) => hasPendingKitchenWork(order))) {
      if (confirm('Vas a salir de la mesa. Tus pedidos ya enviados siguen en cocina. ¿Continuar?')) {
        this.exit();
      }
      return;
    }
    if (orders.length === 0 && !confirm('¿Seguro que quieres salir de la mesa?')) return;
    this.exit();
  }

  closeExitBlocked(): void {
    this.exitBlocked.set(false);
    this.restoreFocus();
  }

  /**
   * FR-009/FR-011 (Clarificación Q2): mismo criterio que el backend
   * (`_has_pending_payment`, `app/api/v1/cart/service.py`) — evaluado sobre
   * los datos ya cargados de "Mis pedidos", solo pedidos propios (todos los
   * de `myOrders()` lo son, el endpoint ya filtra por participante).
   *
   * `payment_status === 'PAID'` también cierra la deuda (igual criterio que
   * `pendingTransferDues`, HU-010): el cajero puede cobrar el pedido completo
   * desde caja sin pasar por la confirmación puntual del
   * `current_payment_attempt`, que entonces queda huérfano en `'pendiente'`
   * para siempre.
   */
  private hasOwnPendingPayment(): boolean {
    return this.myOrders().some((order) => {
      if (order.status === 'cancelada' || order.payment_status === 'PAID') return false;
      const attempt = order.current_payment_attempt;
      if (!attempt) return false;
      if (attempt.cash_amount != null) {
        return attempt.status !== 'confirmado' || !attempt.cash_confirmed_at;
      }
      return attempt.status !== 'confirmado';
    });
  }

  /** Cierra el modal de selección de producto y devuelve el foco a quien lo abrió. */
  closeProductSelect(): void {
    this.selectedProduct.set(null);
    this.restoreFocus();
  }

  async onProductAdded(selection: ProductSelection): Promise<void> {
    this.closeProductSelect();
    this.orderError.set(null);
    try {
      await this.cart.add(
        selection.product,
        selection.variant,
        selection.options,
        selection.quantity,
        selection.notes,
        selection.stepQuantity,
        selection.toppings,
      );
    } catch (err) {
      this.showCartError(err);
    }
  }

  /** Cambia la cantidad de una línea (el carrito vive en el backend).
   *
   *  Spec 117 (A-126, D5): si reducir la cantidad de producto obligó al backend a
   *  reducir automáticamente alguna adición "Por cantidad" (porque ya no entraba en
   *  su nuevo tope), se avisa reutilizando `orderError` como señal simple -- el
   *  diseño visual concreto del aviso queda fuera de alcance de esta spec. */
  async changeQuantity(itemId: string, quantity: number): Promise<void> {
    this.orderError.set(null);
    try {
      const adjusted = await this.cart.setQuantity(itemId, quantity);
      if (adjusted.length > 0) {
        const detalle = adjusted
          .map((a) => `${a.option_name} de ${a.previous_quantity} a ${a.new_quantity}`)
          .join(', ');
        this.orderError.set(
          `Se ajustó la cantidad de: ${detalle} (nuevo límite por la cantidad de producto).`,
        );
      }
    } catch (err) {
      this.showCartError(err);
    }
  }

  async removeLine(itemId: string): Promise<void> {
    this.orderError.set(null);
    try {
      await this.cart.remove(itemId);
    } catch (err) {
      this.showCartError(err);
    }
  }

  /**
   * "Enviar pedido" ya no abre un modal: navega a la vista de pasos de
   * revisión y pago (spec 034) — el pedido solo nace cuando el comensal
   * completa el paso de pago que le corresponde, ahí.
   */
  sendOrder(): void {
    if (this.cart.isEmpty() || this.goingToCheckout()) return;
    this.goingToCheckout.set(true);
    this.router
      .navigate(['/menu/t', this.token, 'checkout'])
      .finally(() => this.goingToCheckout.set(false));
  }

  /** ¿Puede el comensal cancelar este pedido? Cocina aún no lo ha empezado. */
  canCancel(order: DiningOrder): boolean {
    return puedeCancelarComensal(order);
  }

  // Spec 147: ya no existe el paso intermedio "aceptado para cocina sin
  // cobrar" del modelo viejo. A pedido del usuario se reintrodujo
  // `'confirmado'` como paso de recepción explícito, sin tocar cocina ni
  // pago -- `status` ('pendiente'/'confirmado'/'entregada') sigue siendo la
  // única señal mostrada aquí.

  statusLabel(order: DiningOrder): string {
    return orderStatusLabel(order.status);
  }

  statusClass(order: DiningOrder): string {
    return orderStatusClass(order.status);
  }

  /**
   * Colores de la insignia de estado solo para "Mis pedidos" (rediseño a
   * pedido del usuario, calcado de una referencia visual): ámbar/cian/verde/
   * rojo según avanza el pedido, en vez de la paleta violeta/gris que usa
   * `orderStatusClass()` en el resto de pantallas (panel del mesero, caja…).
   * Deliberadamente no toca `order-status.util.ts` -- esas otras pantallas no
   * forman parte de este rediseño y comparten ese archivo.
   */
  private static readonly QR_STATUS_CLASSES: Record<DiningOrder['status'], string> = {
    pendiente: 'bg-amber-100 text-amber-700 uppercase',
    confirmado: 'bg-sky-100 text-sky-700 uppercase',
    entregada: 'bg-green-100 text-green-700 uppercase',
    cancelada: 'bg-red-100 text-red-600 uppercase',
  };

  qrStatusClass(order: DiningOrder): string {
    return (
      PublicMenuComponent.QR_STATUS_CLASSES[order.status] ?? 'bg-gray-100 text-gray-500 uppercase'
    );
  }

  /** Frase corta junto a la insignia de estado, propia de esta pantalla. */
  qrStatusHint(order: DiningOrder): string {
    switch (order.status) {
      case 'pendiente':
        return 'Esperando al personal';
      case 'confirmado':
        return 'El personal ya recibió tu pedido';
      case 'entregada':
        return 'Tu pedido fue entregado';
      case 'cancelada':
        return 'Este pedido fue cancelado';
      default:
        return '';
    }
  }

  /** Resumen en texto plano de las opciones elegidas (p. ej. "Gomitas"), para la línea de variante. */
  optionsSummary(item: DiningOrderItem): string {
    return this.itemOptionLines(item)
      .map((o) => o.text)
      .filter(Boolean)
      .join(', ');
  }

  async cancelOrder(order: DiningOrder): Promise<void> {
    this.orderError.set(null);
    this.cancelling.set(order.id);
    try {
      await this.api.cancelMyOrder(order.id, 'Cancelado por el comensal');
      await this.refreshOrders();
    } catch (err) {
      if (this.handleSessionError(err)) return;
      // 409 = cocina ya empezó: se refresca para que el botón desaparezca.
      this.orderError.set(this.api.extractError(err, 'No se pudo cancelar el pedido.'));
      await this.refreshOrders().catch(() => undefined);
    } finally {
      this.cancelling.set(null);
    }
  }

  // ── Pagos (spec 024) ──────────────────────────────────────────────────────

  objectKeys(obj: Record<string, string>): string[] {
    return Object.keys(obj);
  }

  /**
   * Abre el modal de pago para una orden. Si ya hay un intento `pendiente`
   * de transferencia sin comprobante (reingreso a la pantalla), salta
   * directo al paso de subir el archivo en vez de pedir el método de nuevo.
   */
  async openPayment(order: DiningOrder): Promise<void> {
    this.captureFocus();
    this.paymentError.set(null);
    this.selectedMethod.set(null);
    this.activeAttempt.set(null);
    this.payingOrder.set(order);

    const current = order.current_payment_attempt;
    if (current && current.status === 'pendiente' && !current.is_cash) {
      this.activeAttempt.set({
        id: current.id,
        order_id: order.id,
        payment_method_id: '',
        status: current.status,
        receipt_file_url: current.receipt_file_url,
        created_at: '',
        // Reintento de pago tras rechazo (spec 024) nunca es un intento mixto
        // (spec 130) — campos sin valor por construcción, no una decisión nueva.
        cash_amount: null,
        transfer_amount: null,
        cash_confirmed_at: null,
      });
    }

    if (this.paymentMethods().length === 0) {
      try {
        this.paymentMethods.set(await this.api.getPaymentMethods());
      } catch (err) {
        this.paymentError.set(
          this.api.extractError(err, 'No se pudieron cargar los métodos de pago.'),
        );
      }
    }
  }

  closePayment(): void {
    this.payingOrder.set(null);
    this.selectedMethod.set(null);
    this.activeAttempt.set(null);
    this.paymentError.set(null);
    this.restoreFocus();
  }

  async choosePaymentMethod(order: DiningOrder, method: DinerPaymentMethod): Promise<void> {
    this.paymentSubmitting.set(true);
    this.paymentError.set(null);
    try {
      const attempt = await this.api.createPaymentAttempt(order.id, method.id);
      this.selectedMethod.set(method);
      if (method.is_cash) {
        // Efectivo: nada más que hacer del lado del comensal — el cajero
        // registra el monto al recibir el pedido.
        await this.refreshOrders();
        this.closePayment();
        return;
      }
      this.activeAttempt.set(attempt);
    } catch (err) {
      if (this.handleSessionError(err)) return;
      this.paymentError.set(this.api.extractError(err, 'No se pudo iniciar el pago.'));
    } finally {
      this.paymentSubmitting.set(false);
    }
  }

  /**
   * Salida del comensal.
   *
   * Avisa al backend para que deje de contarlo como presente: si era el último y
   * no pidió nada, la mesa queda libre en el acto. Si la llamada falla se sigue
   * adelante igual — el barrido lo resuelve solo, y bloquear la salida por un
   * error de red sería peor que la fuga.
   *
   * Usa el mismo fin de acceso que el cierre de la mesa (`expireSession('closed')` →
   * `tokenStore.endAccess`): borra token y datos del comensal y deja la marca de este `:token`
   * (Bug 1, FR-001/FR-002), de modo que un reload/"Atrás"/"Adelante" en la misma pestaña
   * muestre el acceso denegado en vez de ofrecer el flujo de nombre. Limpiar el token también
   * cierra el stream SSE que abre `DinerShellComponent` (spec 077).
   *
   * Spec 130 (A-139): `POST /cart/leave` ya no es infalible — un `409`
   * (`PendingPaymentExitError`) ya no se traga en silencio, muestra el mismo
   * diálogo de bloqueo que la revisión client-side de `confirmExit()`, y la
   * sesión sigue activa (no se detiene el polling/tiempo real, no se cierra
   * nada). Cualquier otro error de red sigue el mismo best-effort de siempre.
   */
  async exit(): Promise<void> {
    try {
      await this.api.leave();
    } catch (err) {
      if (err instanceof PendingPaymentExitError) {
        this.exitBlocked.set(true);
        return;
      }
      /* best-effort: el barrido cierra la sesión de todos modos */
    }
    this.stopPolling();
    this.disconnectRealtime();
    // spec 089 (A-95, FR-015a): mismo borrado que el cierre de la mesa y, como él, termina en la
    // pantalla de gracias; solo una recarga posterior muestra el acceso denegado.
    this.section.set('carta');
    this.expireSession('closed');
  }

  variantLabel(variantId: string): string {
    return this.lookup().variantLabel(variantId);
  }

  /** Separa el nombre del producto de su variante -- ver `splitVariantLabel()` en `menu-lookup.ts`. */
  splitVariantLabel = splitVariantLabel;

  itemOptionLines(item: DiningOrderItem): CartOptionLine[] {
    const lk = this.lookup();
    return (item.options ?? [])
      .map(
        (o): CartOptionLine => ({
          groupLabel: lk.optionGroupLabel(o.option_id),
          text: lk.optionLabelWithQuantity(o.option_id, o.quantity ?? 1),
        }),
      )
      .filter((o) => o.text);
  }

  /** Hora del pedido en la zona del NEGOCIO, no en la del dispositivo del comensal (spec 138, FR-008). El idioma
   *  sigue siendo el del dispositivo (`[]`), como antes. */
  orderTime(order: DiningOrder): string {
    return formatInZone(
      order.created_at,
      this.businessTimezone(),
      { hour: '2-digit', minute: '2-digit' },
      [],
    );
  }

  /** ¿Esta línea tiene un descuento vigente distinto de su precio de lista? */
  itemHasDiscount(item: DiningOrderItem): boolean {
    return (
      item.discounted_unit_price != null &&
      Number(item.discounted_unit_price) !== Number(item.unit_price)
    );
  }

  /**
   * Insignia de promo de la línea (mismo patrón que
   * `PosTerminalStore.persistedLinePromo()`): el backend ya resolvió y guardó
   * `discounted_unit_price` al confirmar el pedido, así que el % sale de ese
   * número -- los importes (`itemLineTotal`/`itemOriginalLineTotal`) siguen
   * viniendo de `discounted_line_total` cuando existe, no recalculados aquí,
   * para no divergir de lo que el backend ya facturó.
   */
  itemPromo(item: DiningOrderItem): { badge: string; savings: number } | null {
    if (!this.itemHasDiscount(item)) return null;
    const info = discountInfo(Number(item.unit_price), Number(item.discounted_unit_price));
    if (!info) return null;
    return {
      badge: `-${info.percent}%`,
      savings: this.itemOriginalLineTotal(item) - this.itemLineTotal(item),
    };
  }

  /**
   * Subtotal de la línea ya con el mejor descuento vigente al confirmar
   * (`discounted_line_total`), o el bruto si ninguna promoción aplicó.
   */
  itemLineTotal(item: DiningOrderItem): number {
    // spec 089 (A-94): incluye los adicionales cobrados una vez por línea.
    return lineTotal(item);
  }

  /** Subtotal de lista de la línea (sin descuento), para el tachado. */
  itemOriginalLineTotal(item: DiningOrderItem): number {
    return lineTotalGross(item);
  }

  /** Suma de las líneas del pedido, con descuentos ya aplicados. */
  orderTotal(order: DiningOrder): number {
    return (order.items ?? []).reduce((sum, item) => sum + this.itemLineTotal(item), 0);
  }

  /** Mismo texto que ya vio el comensal en la confirmación (spec 154), para
   *  la tarjeta de "Mis pedidos" mientras el pago por transferencia sigue
   *  pendiente. Sin cambio de modalidad/método en este `fallback` (spec
   *  154, A-150): "Pago pendiente — el personal te confirmará." */
  paymentInstruction(order: DiningOrder): string {
    return (
      qrPaymentInstructionMessage(
        order.qr_payment_instruction_mode,
        order.current_payment_attempt,
      ) ?? 'Pago pendiente — el personal te confirmará.'
    );
  }

  // ── Historial (fuente única: el backend, por polling) ─────────────────────

  private async refreshOrders(): Promise<void> {
    this.myOrders.set(await this.api.myOrders());
  }

  private startPolling(): void {
    this.stopPolling();
    // El sondeo **no desaparece** con SSE, se relaja: el evento `error` de
    // EventSource no lleva código de estado, así que el 401 de `GET /cart/orders`
    // sigue siendo la única señal fiable de "tu mesa se cerró". Sin él, un
    // comensal cuya sesión murió se quedaría mirando una pantalla congelada.
    //
    // Con la pestaña oculta se detiene igual, así que en segundo plano el coste
    // es cero.
    this.pollHandle = startVisibleInterval(() => {
      this.refreshOrders().catch((err) => {
        if (err instanceof DinerSessionExpiredError) {
          this.handleSessionError(err, 'Tu sesión terminó. Ingresa tu nombre de nuevo.');
        }
      });
    }, this.pollPeriod());
  }

  private stopPolling(): void {
    this.pollHandle?.stop();
    this.pollHandle = null;
  }

  /** Con el stream sano basta un sondeo de respaldo; sin él, el ritmo de antes. */
  private pollPeriod(): number {
    return this.realtime.status() === 'open' ? ORDERS_POLL_SSE_MS : ORDERS_POLL_MS;
  }

  // ── Tiempo real ───────────────────────────────────────────────────────────

  /**
   * Se suscribe a los eventos del stream y refresca ante cualquier evento de
   * sus pedidos.
   *
   * Spec 077 (corrección post-implementación): la conexión SSE en sí
   * (`connectDiner()`/`disconnect()`) ya no la abre ni la cierra este
   * componente — vive en `DinerShellComponent` (el padre sin path que
   * envuelve tanto esta página como el asistente de checkout), para que
   * sobreviva a la navegación entre el menú y el checkout. Antes, salir a
   * pagar destruía este componente (`ngOnDestroy` → `disconnectRealtime()`)
   * y con él la única conexión del comensal, perdiendo cualquier evento
   * (incluida la confirmación de pago) mientras estaba en el asistente.
   *
   * **No se parchea `myOrders` localmente.** Es una lista completa que ya viene
   * resuelta del backend; un merge por ítem sería lógica nueva con sus propios
   * bugs a cambio de poco: refrescar por evento son ~15-20 peticiones en toda la
   * comida, frente a las 360 del sondeo a 10 s.
   */
  private connectRealtime(): void {
    const token = this.tokenStore.token();
    if (!token) return;

    const refrescar = () => this.scheduleRefresh();
    this.rtOff.push(
      this.realtime.on('order.created', refrescar),
      this.realtime.on('order.confirmed', refrescar),
      // Spec 147 (FR-020): el comensal ve "Entregado" sin recargar.
      this.realtime.on('order.delivered', refrescar),
      this.realtime.on('order.item_kitchen_changed', refrescar),
      this.realtime.on('order.item_voided', refrescar),
      this.realtime.on('order.cancelled', refrescar),
      this.realtime.on('resync', refrescar),
      this.realtime.on('reconnected', refrescar),
      // La mesa se cobró, se liberó, la barrió el scheduler o quedó vacía: se acabó la sesión.
      // spec 089 (A-95): cualquier `reason` produce la misma pantalla de gracias.
      this.realtime.on('session.closed', () => this.expireSession('closed')),
      // Spec 077 (RF-005): mismo evento que ya recibe el staff — antes solo
      // se enrutaba al canal `staff`, nunca al de esta sesión. No siempre
      // cierra la sesión (cobro dividido puede tener otros comensales
      // pagando todavía), así que solo muestra el banner, no navega.
      this.realtime.on('payment.completed', () => this.showPaymentConfirmed()),
      // spec 128 (US3, FR-009): un admin ocultó/mostró una categoría en QR —
      // vuelve a pedir el menú para que este comensal lo vea sin recargar.
      this.realtime.on('menu.updated', () => this.refreshMenu()),
    );
  }

  /** spec 128 (US3): vuelve a resolver el menú y reindexa el carrito contra él. */
  private async refreshMenu(): Promise<void> {
    try {
      const { categories } = await this.api.resolveByToken(this.token);
      this.categories.set(categories);
      this.cart.indexMenu(categories);
    } catch (err) {
      if (err instanceof DinerSessionExpiredError) this.handleSessionError(err);
    }
  }

  private showPaymentConfirmed(): void {
    this.paymentConfirmed.set(true);
    if (this.paymentConfirmedTimeout !== null) clearTimeout(this.paymentConfirmedTimeout);
    this.paymentConfirmedTimeout = setTimeout(() => this.paymentConfirmed.set(false), 5000);
  }

  private disconnectRealtime(): void {
    for (const off of this.rtOff) off();
    this.rtOff = [];
    if (this.refreshHandle !== null) {
      clearTimeout(this.refreshHandle);
      this.refreshHandle = null;
    }
    if (this.paymentConfirmedTimeout !== null) {
      clearTimeout(this.paymentConfirmedTimeout);
      this.paymentConfirmedTimeout = null;
    }
  }

  /**
   * Agrupa la ráfaga de eventos de una misma acción en una sola recarga.
   *
   * Confirmar un pedido dispara `order.confirmed` + `session.bill_changed` casi a
   * la vez, y el replay tras reconectar puede traer una decena de golpe: sin
   * esto serían N peticiones idénticas.
   */
  private scheduleRefresh(): void {
    if (this.refreshHandle !== null) return;
    this.refreshHandle = setTimeout(() => {
      this.refreshHandle = null;
      // spec 089: un 401 aquí ("resync"/"reconnected" tras una desconexión) es la señal de que la
      // mesa se cerró mientras el teléfono estaba sin conexión: pantalla de gracias (SC-006).
      this.refreshOrders().catch((err) => {
        if (err instanceof DinerSessionExpiredError) this.handleSessionError(err);
      });
    }, REFRESH_DEBOUNCE_MS);
  }

  // ── Errores ──────────────────────────────────────────────────────────────

  /** Muestra el conflicto de stock señalando el insumo concreto que falta.
   *
   *  Spec 148 (US3, T080): un 409 unificado por agotado (`agotados[]`) se
   *  prueba PRIMERO -- marca la línea afectada sin vaciar el carrito y deja
   *  que `DiningCartService.applyConflict` reconcilie; el 409
   *  `productos_no_disponibles` de la spec 128 (que limpia el carrito) no
   *  trae `agotados[]`, así que sigue cayendo en la rama de siempre. */
  private showCartError(err: unknown): void {
    if (this.handleSessionError(err)) return;
    const conflict = parseSoldOutConflict(err);
    if (conflict) {
      this.cart.applyConflict(conflict);
      this.orderError.set(conflict.error);
      return;
    }
    const stock = this.api.stockConflict(err);
    this.orderError.set(
      stock
        ? `No queda suficiente ${stock.insumo} para esa cantidad.`
        : this.api.extractError(err, 'No se pudo actualizar el carrito.'),
    );
  }

  private handleResolveError(err: unknown): void {
    if (err instanceof HttpErrorResponse && err.status === 401) {
      this.errorMessage.set('Este QR no es válido. Pide ayuda al personal.');
    } else if (err instanceof HttpErrorResponse && err.status === 404) {
      this.errorMessage.set('Mesa no encontrada');
    } else {
      this.errorMessage.set(this.api.extractError(err, 'No se pudo cargar el menú.'));
    }
    this.view.set('error');
  }

  /**
   * Si `err` es un 401 de sesión, actúa (pantalla de gracias si la mesa se cerró, nombre si solo
   * venció) y devuelve `true`; si no, devuelve `false` para que el llamador siga con su error.
   * spec 089 (A-95): el 401 con `X-Session-State: closed` lleva a "gracias".
   */
  private handleSessionError(err: unknown, fallbackMessage?: string): boolean {
    if (!(err instanceof DinerSessionExpiredError)) return false;
    if (err.closed) this.expireSession('closed');
    else this.expireSession('expired', fallbackMessage ?? err.message);
    return true;
  }

  /**
   * La sesión dejó de valer: se descarta el token y se limpia todo.
   *
   * spec 089 (A-95): `motivo`
   *  - `'closed'`: la mesa se cerró (evento `session.closed` o un 401 con `X-Session-State: closed`).
   *    Pantalla de gracias, siempre, sin historial ni botones; la sesión queda invalidada y solo un
   *    nuevo escaneo del QR crea una nueva.
   *  - `'expired'`: vencimiento por inactividad/duración/firma. Se vuelve a pedir el nombre, como antes.
   *
   * Segundo camino hacia el formulario de nombre además de `ngOnInit`
   * (`research.md` Decisión 2): si este `:token` ya está marcado como un acceso
   * que el propio comensal cerró explícitamente, respeta ese estado en vez de
   * reabrir el flujo — un `401` tardío no debe pisar la marca de `exit()`.
   */
  private expireSession(motivo: 'closed' | 'expired', message?: string): void {
    if (motivo === 'closed') {
      // Mismo borrado y misma marca por pestaña que "Salir" (A-95, FR-015a/c, D9b): recargar
      // después muestra el acceso denegado, nunca un ingreso nuevo. Si ya se muestra la pantalla
      // de gracias (p. ej. tras "Salir") un evento o 401 tardío no la cambia.
      this.resetSessionState();
      this.tokenStore.endAccess(this.token);
      this.view.set('closed');
      return;
    }
    this.resetSessionState();
    this.tokenStore.clear();
    // Un 401 de vencimiento tardío no debe pisar la marca de un acceso ya cerrado.
    if (this.tokenStore.isExited(this.token)) {
      this.view.set('exited');
      return;
    }
    this.errorMessage.set(message ?? 'Tu sesión terminó. Ingresa tu nombre de nuevo.');
    this.view.set('name');
  }

  /**
   * Token de una sesión anterior rechazado al cargar la página (`?s=` o `localStorage`; mesa libre,
   * cerrada o reocupada): acceso denegado, no "gracias" (A-95, FR-017a / FR-015b). Deja la marca
   * por pestaña y no crea sesión; solo un nuevo escaneo del QR entra.
   */
  private denyAccess(): void {
    this.resetSessionState();
    this.tokenStore.endAccess(this.token);
    this.view.set('exited');
  }

  /** Detiene el sondeo y el SSE y vacía lo que dependía de la sesión anterior. */
  private resetSessionState(): void {
    this.stopPolling();
    this.disconnectRealtime();
    this.cart.clear();
    this.cart.clearDiner();
    this.myOrders.set([]);
    this.orderError.set(null);
    // Ningún overlay de la sesión anterior (selector de producto, edición de adicionales, pago en
    // curso, cajón del carrito) puede quedar montado sobre la pantalla de gracias / de nombre.
    this.selectedProduct.set(null);
    this.editingLine.set(null);
    this.editError.set(null);
    this.payingOrder.set(null);
    this.cartDrawerOpen.set(false);
  }
}
