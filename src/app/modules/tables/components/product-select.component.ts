import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnInit,
  Output,
  SimpleChanges,
  computed,
  effect,
  signal,
} from '@angular/core';
import { MoneyPipe } from '../../../shared/money.pipe';
import { formatQuantifiedLabel } from '../services/menu-lookup';
import {
  MenuOption,
  MenuOptionGroup,
  MenuProduct,
  MenuTopping,
  MenuVariant,
  MenuVariantPromotion,
  OptionGroupSelectionMode,
} from '../../products/interfaces/product.interface';
import { normalizeText } from '../../../shared/normalize-text';
import { DiscountInfo, discountInfo, effectivePrice, packagePrice } from '../../promotions/services/promotion-pricing.util';
import { IconComponent } from '../../../shared/icon/icon.component';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { isProductSoldOut } from '../../../core/availability/availability.util';

/** Una opción elegida junto con cuántas unidades de ella (spec 065). Siempre
 *  `quantity: 1` para una opción de un grupo "conteo". */
export interface ChosenMenuOption {
  option: MenuOption;
  quantity: number;
  /** Nombre del grupo dueño de la opción (p. ej. "Toppings", "Sabores") --
   *  para que el detalle del pedido pueda mostrar la selección agrupada por
   *  su nombre real en vez de una lista plana sin distinguir el grupo. */
  groupName: string;
  /** spec 117 (A-126): modo del grupo dueño de la opción -- un grupo "cantidad"
   *  nunca se multiplica por la cantidad de producto de la línea, sin importar
   *  `addonsPerLine` (eje 089, independiente de este). */
  selectionMode: OptionGroupSelectionMode;
}

/** spec 129 (FR-009): una adición elegida junto con cuántas unidades (FR-018).
 *  A diferencia de `ChosenMenuOption`, no tiene grupo ni modo de selección --
 *  siempre se cobra una vez por línea, nunca multiplicada por `quantity`
 *  (FR-007/Assumptions, spec 117). */
export interface ChosenMenuTopping {
  topping: MenuTopping;
  quantity: number;
}

/** Emitted when the diner confirms their selection for a product. */
export interface ProductSelection {
  product: MenuProduct;
  variant: MenuVariant;
  options: ChosenMenuOption[];
  /** spec 129 (FR-009): adiciones elegidas para esta línea -- a nivel de
   *  producto, sin relación con `options` (sabores de la presentación).
   *  Opcional (mismo criterio que `MenuProduct.toppings`): no obliga a los
   *  fixtures de test ya existentes a declararlo -- ausente se trata como `[]`. */
  toppings?: ChosenMenuTopping[];
  quantity: number;
  notes: string | null;
  /**
   * spec 081: paso de cantidad a registrar en el carrito (`min_qty` de la regla
   * vigente), solo cuando el modal se abrió desde "Promociones" y esa regla exige
   * más de una unidad. `undefined` en cualquier otro caso (comportamiento actual).
   */
  stepQuantity?: number;
}

@Component({
  selector: 'app-product-select',
  standalone: true,
  imports: [MoneyPipe, IconComponent, CdkTrapFocus],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="diner-theme dm-modal-backdrop flex items-end sm:items-center justify-center sm:p-4"
      (keydown.escape)="cancelled.emit()"
    >
      <div
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="product.name"
        cdkTrapFocus
        cdkTrapFocusAutoCapture
        class="dm-modal-sheet w-full sm:max-w-md max-h-[94vh] flex flex-col overflow-hidden"
      >
        <!-- Agarradera de hoja inferior: puramente decorativa (affordance de "se puede
             deslizar"), sin lógica -- el cierre real sigue siendo el botón de abajo. -->
        <div class="w-9 h-1 rounded-full bg-gray-300 mx-auto mt-2 mb-1 shrink-0" aria-hidden="true"></div>

        <!-- Header: una sola fila (miniatura + texto), igual con o sin foto -- antes
             había dos layouts distintos según product.image_url, y la rama "con foto"
             (hero a pantalla completa) no tenía ninguna prueba que la cubriera. -->
        <header class="relative shrink-0 bg-white px-4 pt-3 pb-4 flex items-center gap-3.5">
          <div class="w-20 h-20 shrink-0 rounded-lg overflow-hidden bg-violet-50 flex items-center justify-center">
            @if (product.image_url) {
              <img [src]="product.image_url" [alt]="product.name" class="w-full h-full object-cover object-center" />
            } @else {
              <span class="w-8 h-8 text-violet-300"><app-icon name="image-off" /></span>
            }
          </div>
          <div class="min-w-0 flex-1 pr-9">
            <h1 class="font-sora text-xl font-bold text-gray-900 tracking-tight leading-tight">{{ product.name }}</h1>
            @if (product.description) {
              <p class="text-sm text-gray-500 mt-1 leading-snug line-clamp-2">{{ product.description }}</p>
            }
            <!-- spec 081 (FR-015, corregido tras probar en un entorno real): en cuanto la
                 cantidad configurada satisface el mínimo de la regla vigente, el precio deja
                 de ser el de lista de la presentación elegida -- es el total exacto que se va
                 a cobrar, el mismo que muestra el botón "Agregar" más abajo. No depende de si
                 el modal se abrió desde "Promociones" -- solo de si la cantidad ya califica.
                 Sin insignia "Desde": siempre hay una presentación elegida (preselección en
                 ngOnInit), así que el precio mostrado es siempre el exacto de esa presentación,
                 nunca un mínimo entre varias. -->
            <p class="flex items-baseline gap-1.5">
              <span data-testid="header-price" class="font-sora text-lg font-extrabold text-[var(--terminal-color-primary,#7c3aed)]">
                {{ (packageDealActive() ? lineTotal() : startingPrice()) | money }}
              </span>
              @if (headerOriginalPrice(); as original) {
                <span class="text-sm line-through text-gray-400">{{ original | money }}</span>
              }
            </p>
          </div>
          <button type="button" (click)="cancelled.emit()" aria-label="Cerrar ventana"
            class="absolute top-2 right-4 w-9 h-9 flex items-center justify-center rounded-full bg-gray-100 text-gray-900 hover:bg-gray-200 transition-colors">
            <span class="w-[18px] h-[18px] block"><app-icon name="close" /></span>
          </button>
        </header>

        <main class="flex-1 overflow-y-auto border-t border-gray-100 px-5 pt-3.5 pb-2 space-y-6">
          @if (unavailableChosen().length > 0) {
            <!-- spec 089 (Historia 3): adicional elegido que ya no está disponible (sin stock).
                 Va arriba, fuera de los grupos plegables: sin quitarlo no se puede guardar. -->
            <div data-testid="no-disponibles" class="space-y-2">
              @for (c of unavailableChosen(); track c.option.id) {
                <div class="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-red-50 border border-red-200">
                  <span class="text-sm text-red-700 min-w-0">
                    <span class="line-through">{{ c.option.name }}</span> · No disponible
                  </span>
                  <button type="button" (click)="removeChosen(c.option)"
                    class="shrink-0 min-h-11 px-3 text-xs font-semibold text-red-700 underline"
                  >Quitar</button>
                </div>
              }
            </div>
          }
          @if (staleOptionNames.length > 0) {
            <!-- spec 089 (Historia 3): adicionales de la línea que ya no se ofrecen. -->
            <p data-testid="adicionales-retirados" role="status"
              class="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-800">
              {{ staleOptionNames.join(', ') }}
              {{ staleOptionNames.length === 1 ? 'ya no está disponible y se quitará' : 'ya no están disponibles y se quitarán' }}
              al guardar.
            </p>
          }
          <!-- Presentación -->
          @if (product.variants.length > 0) {
            <section class="pt-2">
              <div class="flex items-center justify-between mb-3">
                <div class="flex items-center gap-2.5">
                  <span class="flex items-center justify-center w-6 h-6 rounded-full bg-[var(--terminal-color-primary-active,#6d28d9)] text-white text-xs font-bold shrink-0">1</span>
                  <h2 class="text-base font-semibold text-gray-900">Elige tu presentación</h2>
                </div>
                <span class="text-[10px] font-bold tracking-wide uppercase px-2 py-0.5 rounded-md bg-[#ede9fe] text-[#5b21b6] border border-[#c4b5fd]">Obligatorio</span>
              </div>

              <!-- Cuadrícula de 2 columnas (no una fila horizontal): con 4+ presentaciones
                   (tamaños de heladería típicos: Pequeño/Mediano/Grande/Extra grande/Balde/
                   Litro) una sola fila no entra; 2 columnas deja a cada tarjeta ancho de
                   sobra para texto a la izquierda en vez de centrado y comprimido.
                   El <input type="radio"> sigue gobernando la selección (sr-only). -->
              <div class="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="Presentación">
                @for (v of product.variants; track v.id) {
                  <label
                    class="relative flex flex-col items-start text-left px-2.5 py-2.5 rounded-lg border transition-colors"
                    [class]="v.available === false
                      ? 'border-gray-200 bg-gray-50 cursor-not-allowed'
                      : variantId() === v.id
                        ? 'border-[#7c3aed] bg-[#f5f3ff] cursor-pointer'
                        : 'border-gray-200 bg-white hover:border-gray-300 cursor-pointer'"
                  >
                    <input type="radio" name="variant" class="sr-only"
                      [checked]="variantId() === v.id" [disabled]="v.available === false"
                      (change)="selectVariant(v)" />
                    <!-- La insignia va con posición absoluta, FUERA del flujo del texto
                         (sin fila flex compartida ni padding-right reservado): si el ancho
                         del nombre dependiera de si hay insignia o no, seleccionar una
                         tarjeta cambiaría el ancho disponible y el texto saltaría de una
                         línea a dos justo al seleccionarla ("Extra grande 20 onz" se veía
                         bien sin seleccionar y se partía al seleccionar). Con la insignia
                         flotando, el layout del nombre es idéntico en los dos estados. -->
                    @if (variantId() === v.id) {
                      <!-- Check RELLENO en SVG propio (no app-icon, que es de TRAZO): un
                           trazo de 1px a este tamaño (16px de círculo) se ve borroso/raro --
                           una forma rellena es nítida a cualquier tamaño chico. -->
                      <span class="absolute top-2 right-2 w-4 h-4 rounded-full bg-[#7c3aed] text-white grid place-items-center">
                        <svg viewBox="0 0 20 20" fill="currentColor" class="w-2.5 h-2.5" aria-hidden="true">
                          <path fill-rule="evenodd" d="M16.704 4.153a.75.75 0 0 1 .143 1.052l-8 10.5a.75.75 0 0 1-1.127.075l-4.5-4.5a.75.75 0 0 1 1.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 0 1 1.05-.143Z" clip-rule="evenodd" />
                        </svg>
                      </span>
                    }
                    <!-- spec 087 (FR-014): el nombre de la presentación se ajusta en varias
                         líneas, nunca se trunca con "…" — la promoción es una etiqueta
                         secundaria en su propia línea. -->
                    <!--
                      El nombre siempre se ve igual de oscuro, sin importar la selección --
                      pero NO con la clase text-gray-900 en ambas ramas. Bugfix (modo oscuro
                      del panel, .panel-theme[data-theme='dark'] en styles.css): violet-*
                      queda fuera del remapeo a propósito, así que el fondo de la tarjeta
                      seleccionada (bg-[#f5f3ff]) nunca se oscurece -- pero text-gray-900 sí
                      se remapea a un gris casi blanco, quedando casi ilegible sobre ese
                      fondo claro que nunca cambia. La tarjeta sin seleccionar usa bg-white
                      (sí remapeado a superficie oscura), con lo que el mismo gris-casi-blanco
                      combina bien ahí -- por eso solo la seleccionada necesita un tono fijo
                      (#0f172a, no ligado a la variable de Tailwind) en vez de la clase
                      remapeable. Mismo patrón ya usado en selects de método de pago
                      (payment-attempt-review-panel.component.ts, payment-input.component.ts).
                    -->
                    <span data-testid="variant-name" class="block text-[13px] font-semibold leading-tight break-words"
                      [class]="variantId() === v.id ? 'text-[#0f172a]' : 'text-gray-900'">{{ v.name }}</span>
                    <!-- spec 066 (FR-008): condición corta, en pastilla sólida (como una
                         insignia, no un texto discreto) para que se note junto al nombre.
                         Texto ya compuesto por el backend -- a pedido del usuario, siempre
                         short_condition ("2 x $15.000"), nunca el equivalente por unidad
                         ("· $7.500 c/u"): no hace falta para decidir. Insignia y precio van en
                         una misma fila -- la insignia (flex-1) cede espacio al precio (shrink-0)
                         y envuelve su propio texto en varias líneas si hace falta (FR-014), en
                         vez de empujar el precio a su propia fila. -->
                    <span class="flex items-center gap-1.5 w-full">
                      @if (v.promotion) {
                        <span data-testid="variant-promo" class="inline-block shrink-0 whitespace-normal break-words text-[10px] leading-snug font-bold text-white bg-[#7c3aed] px-1.5 py-0.5 rounded">
                          {{ v.promotion.short_condition }}
                        </span>
                      }
                      @if (v.available === false) {
                        <span class="text-xs font-semibold text-gray-400">Agotado</span>
                      } @else if (discountFor(v); as disc) {
                        <span class="flex flex-nowrap items-baseline gap-1.5 shrink-0">
                          <!-- spec 066 (research.md D-13): la insignia de porcentaje se
                               acota al tipo 'percent'. Con un precio de paquete de
                               cantidad mínima 1 ($8.000 -> $6.000) el frontend fabricaría
                               un -25% que la regla nunca enuncia, y FR-007 lo prohíbe.
                               La guarda mira el campo crudo de la presentación, no
                               disc.kind: discountInfo colapsa a 'percent' todo lo que no
                               sea 'fixed', así que ahí el tipo real ya se perdió. -->
                          @if (disc.kind === 'fixed' || v.discount_kind === 'percent') {
                            <span class="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-700">
                              @if (disc.kind === 'fixed') {
                                <span>-{{ disc.amountOff | money }}</span>
                              } @else {
                                <span>-{{ disc.percent }}%</span>
                              }
                            </span>
                          }
                          <span class="text-xs line-through text-gray-400">{{ disc.original | money }}</span>
                          <span class="text-base font-bold tabular-nums" [class]="variantId() === v.id ? 'text-[#5b21b6]' : 'text-gray-900'">{{ disc.discounted | money }}</span>
                        </span>
                      } @else if (rowPackagePromo(v); as promo) {
                        <!-- spec 081 (FR-016, corregido): min_qty > 1 nunca puebla
                             discounted_price (discountFor arriba da null); en cuanto la cantidad
                             configurada para ESTA variante ya satisface min_qty, se tacha el
                             precio de lista y se muestra el total de un paquete completo. -->
                        <span class="flex flex-nowrap items-baseline gap-1.5 shrink-0">
                          <span class="text-base font-bold tabular-nums" [class]="variantId() === v.id ? 'text-[#5b21b6]' : 'text-gray-900'">{{ packageTotal(v, promo) | money }}</span>
                        </span>
                      } @else {
                        <!-- Con insignia de promoción junto al precio (fila compartida, sin
                             envolver), un precio a text-base puede forzar el total de la fila
                             más allá del ancho disponible de la tarjeta (grid de 2 columnas) y
                             quedar sin margen simétrico al derecho -- un punto más chico aquí
                             deja el margen derecho igual al izquierdo sin sacrificar legibilidad
                             (la insignia ya resalta la condición). Sin insignia, sigue en
                             text-base como siempre. -->
                        <span class="block shrink-0 font-bold leading-tight tabular-nums"
                          [class]="(variantId() === v.id ? 'text-[#5b21b6] ' : 'text-gray-900 ') + (v.promotion ? 'text-sm' : 'text-base')">{{ variantPrice(v) | money }}</span>
                      }
                    </span>
                  </label>
                }
              </div>
              <!-- spec 066 (FR-016): la condición completa de la presentación elegida.
                   Este componente lo comparten el menú QR y las dos superficies del
                   cajero, así que el comensal y el cajero leen la misma cadena sin
                   ninguna rama por superficie (SC-005 por construcción). -->
              @if (selectedVariant()?.promotion; as promo) {
                <p class="mt-2 text-xs text-gray-500">{{ promo.condition_text }}</p>
              }
            </section>
          }

          <!-- Grupos de opciones: los de la PRESENTACIÓN elegida, no los del producto.
               Cuántos sabores se eligen cambia con el tamaño. Rediseñados con una
               franja degradada para diferenciarlos a simple vista de las presentaciones. -->
          @for (group of activeGroups(); track group.id; let i = $index) {
            <section class="pt-2">
              <div class="rounded-xl border border-gray-100 overflow-hidden">
                <button type="button" (click)="toggleGroup(group.id)"
                  class="w-full flex items-center justify-between gap-2 px-4 py-3 text-left hover:bg-gray-50 transition-colors">
                  <span class="flex items-center gap-2 min-w-0">
                    <span class="flex items-center justify-center w-6 h-6 rounded-full bg-[var(--terminal-color-primary,#7c3aed)] text-white text-xs font-bold shrink-0">{{ i + 2 }}</span>
                    <span class="min-w-0">
                      <span class="block text-sm font-bold text-gray-900 truncate">{{ group.name }}</span>
                      @if (!isExpanded(group.id) && chosenCount(group) > 0) {
                        <span class="block text-xs text-[var(--terminal-color-primary,#7c3aed)] truncate">{{ chosenNames(group) }}</span>
                      }
                    </span>
                  </span>
                  <span class="flex items-center gap-2 shrink-0">
                    <!-- mismo par de insignias que "Elige tu presentación" (arriba) y
                         "Adiciones disponibles" (abajo): Obligatorio = violeta, Opcional =
                         neutro -- antes estaba invertido respecto al mockup detalle.html. -->
                    <span class="text-[10px] font-bold tracking-wide uppercase px-2 py-0.5 rounded-md"
                      [class]="requiredCount(group) > 0
                        ? 'bg-[#ede9fe] text-[#5b21b6] border border-[#c4b5fd]'
                        : 'bg-[#f8fafc] text-[#334155] border border-[#cbd5e1]'">
                      {{ requiredCount(group) > 0 ? 'Obligatorio' : 'Opcional' }}
                    </span>
                    <span class="text-xs font-medium"
                      [class]="isComplete(group) ? 'text-emerald-600' : 'text-gray-400'">
                      {{ groupHint(group) }}
                    </span>
                    <span class="text-gray-400 text-xs">{{ isExpanded(group.id) ? '▲' : '▼' }}</span>
                  </span>
                </button>

                @if (isExpanded(group.id)) {
                  <div class="px-4 pb-4 space-y-3 bg-gradient-to-br from-violet-50/40 via-white to-white">
                    @if (showSearch(group)) {
                      <input type="search" [value]="filterValue(group.id)"
                        (input)="setFilter(group.id, $any($event.target).value)"
                        [placeholder]="'Buscar en ' + group.name + '…'"
                        class="w-full px-3 py-2 border border-gray-200 rounded-md text-sm bg-white focus:outline-none focus:ring-2 focus:ring-violet-400" />
                    }

                    @if (group.selection_mode === 'cantidad') {
                      <!-- Modo "cantidad": stepper +/- por opción, nunca obligatorio. -->
                      <div class="space-y-2">
                        @for (opt of visibleOptions(group); track opt.id) {
                          <div data-testid="cantidad-row" class="flex items-center justify-between gap-2 px-3 py-2.5 bg-white rounded-lg border border-gray-200">
                            <span class="min-w-0">
                              <span class="block text-sm font-medium text-gray-800 truncate">{{ opt.name }}</span>
                              @if (opt.extra_price > 0) {
                                <span class="block text-xs text-gray-500">+ {{ opt.extra_price | money }}</span>
                              }
                            </span>
                            <div class="flex items-center gap-2 shrink-0 bg-gray-100 rounded-full p-1 border border-gray-200">
                              <button type="button" data-testid="qty-minus" (click)="decrementOption(group, opt)"
                                [disabled]="optionQuantity(group.id, opt.id) === 0"
                                aria-label="Quitar una unidad"
                                class="w-7 h-7 rounded-full bg-white text-gray-700 shadow-sm hover:bg-gray-50 active:scale-95 text-base font-bold leading-none flex items-center justify-center transition disabled:opacity-40"
                              >−</button>
                              <span data-testid="qty-value" class="w-5 text-center text-sm font-semibold text-gray-800">{{ optionQuantity(group.id, opt.id) }}</span>
                              <button type="button" data-testid="qty-plus" (click)="incrementOption(group, opt)"
                                [disabled]="!canIncrement(group, opt)"
                                aria-label="Añadir una unidad"
                                class="w-7 h-7 rounded-full bg-[var(--terminal-color-primary,#7c3aed)] text-white shadow-sm hover:bg-[var(--terminal-color-primary-active,#6d28d9)] active:scale-95 text-base font-bold leading-none flex items-center justify-center transition disabled:opacity-40"
                              >+</button>
                            </div>
                          </div>
                        }
                      </div>
                    } @else {
                      <!-- Cuadrícula tipo checklist: distingue a simple vista un topping
                           de una presentación (que usa radio-cards, arriba). -->
                      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        @for (opt of visibleOptions(group); track opt.id) {
                          <label data-testid="conteo-option"
                            class="flex items-center justify-between gap-2 p-3 bg-white rounded-lg border shadow-sm cursor-pointer transition-colors"
                            [class]="isSelected(opt.id) ? 'border-[var(--terminal-color-primary-active,#8b5cf6)]' : 'border-gray-100 hover:border-gray-300'"
                          >
                            <span class="flex items-center gap-2.5 min-w-0">
                              <input type="checkbox" class="w-4 h-4 rounded text-[var(--terminal-color-primary,#7c3aed)] border-gray-300 focus:ring-violet-500 shrink-0"
                                [checked]="isSelected(opt.id)"
                                [disabled]="!isSelected(opt.id) && group.max_select > 0 && chosenCount(group) >= group.max_select"
                                (change)="toggleOption(group, opt)" />
                              <span class="text-xs font-semibold text-gray-800 truncate">{{ opt.name }}</span>
                              @if (isSelected(opt.id) && group.max_select > 1) {
                                <span class="shrink-0 w-4 h-4 rounded-full bg-[var(--terminal-color-primary-soft,#ede9fe)] text-[var(--terminal-color-primary-active,#6d28d9)] text-[10px] font-bold flex items-center justify-center">
                                  {{ selectionOrder(group, opt.id) }}
                                </span>
                              }
                            </span>
                            @if (opt.extra_price > 0) {
                              <span class="text-xs font-semibold text-gray-500 shrink-0">+ {{ opt.extra_price | money }}</span>
                            }
                          </label>
                        }
                      </div>
                    }

                    @if (visibleOptions(group).length === 0) {
                      <p class="text-sm text-gray-400 text-center py-2">Ningún sabor coincide.</p>
                    }

                    <!-- Agotados aparte y al final: que existan se informa, pero no estorban. -->
                    @if (soldOutOptions(group).length > 0) {
                      <div>
                        <p class="text-xs font-medium text-gray-400 mb-1.5">Agotados</p>
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          @for (opt of soldOutOptions(group); track opt.id) {
                            <span class="px-3 py-2 rounded-lg bg-gray-50 text-sm text-gray-400 line-through">
                              {{ opt.name }}
                            </span>
                          }
                        </div>
                      </div>
                    }

                    @if (groupError(group)) {
                      <p class="text-red-500 text-xs">{{ groupError(group) }}</p>
                    }
                  </div>
                }
              </div>
            </section>
          }

          <!-- Adiciones disponibles (spec 129, FR-009): a nivel de PRODUCTO, no de
               presentación -- las mismas para cualquier variante elegida. -->
          @if ((product.toppings ?? []).length > 0) {
            <section class="pt-2">
              <div class="flex items-center justify-between mb-3">
                <div class="flex items-center gap-2.5">
                  <span class="flex items-center justify-center w-6 h-6 rounded-full bg-[var(--terminal-color-primary,#7c3aed)] text-white text-xs font-bold shrink-0">{{ activeGroups().length + 2 }}</span>
                  <h2 class="text-base font-semibold text-gray-900">Adiciones disponibles</h2>
                </div>
                <span class="text-[10px] font-bold tracking-wide uppercase px-2 py-0.5 rounded-md bg-[#f8fafc] text-[#334155] border border-[#cbd5e1]">Opcional</span>
              </div>
              <div class="flex flex-col gap-2.5">
                @for (topping of product.toppings; track topping.id) {
                  <div data-testid="topping-row" class="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg border transition-colors"
                    [class]="toppingQuantity(topping.id) > 0 ? 'border-[#7c3aed] bg-[#f5f3ff]' : 'border-gray-200 bg-white'"
                    [class.opacity-50]="!topping.available">
                    <span class="min-w-0">
                      <span class="block text-sm font-semibold text-gray-900 truncate">{{ topping.name }}</span>
                      <span class="block text-xs font-bold text-[#6d28d9] mt-0.5">
                        + {{ topping.unit_price | money }} c/u
                        @if (!topping.available) { <span class="font-medium text-gray-400"> · Agotado </span> }
                      </span>
                    </span>
                    <!-- Divulgación progresiva (mockup detalle.html): en reposo solo se ve
                         un botón "+"; el stepper completo (−, cantidad, +) aparece recién al
                         elegir la primera unidad, para no abrumar una lista larga con tres
                         controles por fila que casi siempre empiezan en cero. -->
                    @if (toppingQuantity(topping.id) > 0) {
                      <div class="flex items-center gap-1.5 shrink-0">
                        <button type="button" data-testid="topping-minus" (click)="decrementTopping(topping)"
                          aria-label="Quitar una unidad"
                          class="w-[34px] h-[34px] rounded-md bg-white text-gray-900 border border-gray-300 hover:bg-gray-50 active:scale-95 flex items-center justify-center transition"
                        ><span class="w-4 h-4 block"><app-icon name="minus" /></span></button>
                        <span data-testid="topping-qty-value" class="min-w-[24px] text-center font-sora text-sm font-bold text-gray-900">{{ toppingQuantity(topping.id) }}</span>
                        <button type="button" data-testid="topping-plus" (click)="incrementTopping(topping)"
                          [disabled]="!topping.available"
                          aria-label="Añadir una unidad"
                          class="w-[34px] h-[34px] rounded-md bg-[#ede9fe] text-[#5b21b6] hover:bg-[#e0d9fc] active:scale-95 flex items-center justify-center transition disabled:opacity-40"
                        ><span class="w-4 h-4 block"><app-icon name="plus" /></span></button>
                      </div>
                    } @else {
                      <button type="button" data-testid="topping-plus" (click)="incrementTopping(topping)"
                        [disabled]="!topping.available"
                        aria-label="Añadir una unidad"
                        class="shrink-0 w-[34px] h-[34px] rounded-md bg-[#ede9fe] text-[#5b21b6] hover:bg-[#e0d9fc] active:scale-95 flex items-center justify-center transition disabled:opacity-40"
                      ><span class="w-4 h-4 block"><app-icon name="plus" /></span></button>
                    }
                  </div>
                }
              </div>
            </section>
          }

          <!-- Notas -->
          <section class="pt-2 pb-2">
            <div class="flex items-center gap-2 mb-2">
              <span class="flex items-center justify-center w-6 h-6 rounded-full bg-[var(--terminal-color-primary,#7c3aed)] text-white text-xs font-bold">{{ notesStepNumber() }}</span>
              <h2 class="text-base font-bold text-gray-900">Instrucciones especiales</h2>
            </div>
            <textarea
              [value]="notes()"
              (input)="notes.set($any($event.target).value)"
              placeholder="Ej: sin azúcar, poco hielo…"
              maxlength="500"
              rows="2"
              class="w-full text-sm rounded-lg border border-gray-300 bg-[#f8fafc] focus:bg-white focus:border-[#7c3aed] focus:ring-2 focus:ring-violet-200 placeholder:text-gray-400 p-3 transition"
            ></textarea>
          </section>
        </main>

        <!-- Footer -->
        <footer class="p-4 bg-white border-t border-gray-100 shrink-0 space-y-2">
          @if (externalError) {
            <p data-testid="error-externo" role="alert" class="text-red-600 text-xs">{{ externalError }}</p>
          }
          <div class="flex items-center gap-3">
            @if (quantityLocked) {
              <!-- spec 089: al editar los adicionales de una línea, la cantidad no cambia. -->
              <span data-testid="cantidad-fija" class="text-lg font-semibold text-gray-800">{{ quantity() }}</span>
            } @else {
              <!-- Caja con borde en vez de la píldora circular: mismo tratamiento que el
                   mockup (detalle.html) para la cantidad del producto, junto al botón
                   "Agregar" en vez de en una fila propia con su etiqueta. -->
              <div class="flex items-center border border-gray-300 rounded-lg h-14 px-1 bg-white shrink-0">
                <button
                  type="button"
                  (click)="dec()"
                  [disabled]="quantity() === 1"
                  aria-label="Quitar uno"
                  class="w-11 h-12 rounded-md bg-transparent text-gray-900 flex items-center justify-center transition disabled:opacity-40"
                ><span class="w-[18px] h-[18px] block"><app-icon name="minus" /></span></button>
                <span class="min-w-7 text-center font-sora text-[17px] font-semibold text-gray-900">{{ quantity() }}</span>
                <button
                  type="button"
                  (click)="inc()"
                  aria-label="Añadir uno"
                  class="w-11 h-12 rounded-md bg-transparent text-gray-900 flex items-center justify-center transition"
                ><span class="w-[18px] h-[18px] block"><app-icon name="plus" /></span></button>
              </div>
            }
            <!-- Con el grupo plegado, un botón atenuado sin más no dice qué falta. -->
            <button
              type="button"
              data-testid="confirmar-producto"
              (click)="confirm()"
              [disabled]="!canConfirm()"
              class="flex-1 h-14 bg-[var(--terminal-color-primary,#7c3aed)] hover:bg-[var(--terminal-color-primary-active,#6d28d9)] active:scale-[0.98] text-white font-bold rounded-lg flex flex-col items-center justify-center leading-tight shadow-[0_1px_2px_rgba(15,23,42,0.18)] disabled:opacity-40 disabled:cursor-not-allowed transition-all"
            >
              <!-- Spec 134 (FR-021, nivel B): [textContent] reemplaza todos los hijos del <span> en
                   cada cambio, así la etiqueta y el total siguen al estado real aunque un traductor
                   haya envuelto su texto. -->
              @if (blockingLabel(); as falta) {
                <span class="text-sm sm:text-base" [textContent]="falta"></span>
              } @else {
                <span class="text-[15px]" [textContent]="initialSelection ? 'Guardar cambios' : 'Agregar'"></span>
                <span class="font-sora text-[15px] tabular-nums" [textContent]="lineTotal() | money"></span>
              }
            </button>
          </div>
        </footer>
      </div>
    </div>
  `,
})
export class ProductSelectComponent implements OnInit, OnChanges {
  @Input() product!: MenuProduct;
  /** Cuando viene con valor, precarga variante/opciones/cantidad/notas de una
   *  línea de carrito ya agregada en vez de arrancar desde cero -- modo
   *  edición del rediseño de `create-order/code.html` (`store.editingSelection()`
   *  en `pos-terminal.store.ts`). `null`/ausente = modo "agregar" de siempre. */
  @Input() initialSelection: ProductSelection | null = null;
  /** spec 081: `true` cuando el modal se abrió desde la pestaña "Promociones". */
  @Input() fromPromotions = false;
  /**
   * spec 089 (A-94): `true` en el Menú QR. Los adicionales (opciones con recargo) se cobran
   * UNA vez por línea, no por unidad de producto: el total del pie es
   * `precio × cantidad del producto + Σ adicionales`, y subir la cantidad no los multiplica.
   * `false` (terminal POS y pedido manual) conserva el cálculo por unidad de siempre.
   * Las opciones de un grupo "incluido" cuestan $0, así que solo las de recargo suman aquí.
   */
  @Input() addonsPerLine = false;
  /**
   * spec 089 (Historia 3): al editar los adicionales de una línea del carrito la cantidad de
   * producto NO cambia (el `PATCH` solo lleva `options` y `notes`): se muestra fija, sin +/−.
   */
  @Input() quantityLocked = false;
  /**
   * spec 089 (Historia 3): nombres de adicionales de la línea que ya no se ofrecen (desactivados:
   * el menú ya no los trae). No se pueden preseleccionar; se avisa que se quitarán al guardar.
   */
  @Input() staleOptionNames: string[] = [];
  /** spec 089: error del backend (p. ej. 422 de la selección) mostrado sin cerrar el selector. */
  @Input() externalError: string | null = null;
  /**
   * spec 081 (research.md D5): closure hacia `cart.lines()` provisto por
   * `public-menu.component.ts`, para poder recalcular la cantidad existente de
   * CUALQUIER variante que el comensal seleccione dentro del modal, no solo la
   * inicial (hallazgo C1 de `/speckit-analyze`).
   */
  @Input() existingQtyFor: (variantId: string, optionKey: string) => number = () => 0;
  @Output() added = new EventEmitter<ProductSelection>();
  @Output() cancelled = new EventEmitter<void>();

  readonly variantId = signal<string | null>(null);
  /**
   * group.id → option.id → cantidad elegida (spec 065). Para un grupo "conteo"
   * el valor sigue siendo efectivamente `0` o `1` por opción -- ninguna lógica de
   * "conteo" cambia de forma, solo de representación interna (research.md
   * Decisión 8). El orden de inserción de las claves es lo que alimenta el
   * badge numerado (1, 2, 3…) de un grupo "conteo" con `max_select > 1`.
   */
  readonly selected = signal<Record<string, Record<string, number>>>({});
  /** spec 129 (FR-009): topping.id → cantidad elegida. A nivel de producto, no
   *  de variante -- no se reinicia al cambiar de presentación (a diferencia de
   *  `selected`, que depende de `activeGroups()`). */
  readonly selectedToppings = signal<Record<string, number>>({});
  readonly quantity = signal(1);
  readonly notes = signal('');
  /** Grupos desplegados. Ver `syncExpanded`: se abre lo que falta, se cierra lo completo. */
  private readonly expanded = signal<ReadonlySet<string>>(new Set());
  /** group.id → texto del buscador. */
  private readonly filters = signal<Record<string, string>>({});
  /** A partir de cuántas opciones el buscador compensa su propio espacio. */
  private readonly SEARCH_THRESHOLD = 10;

  /** Spec 148 (T103): `product` es un `@Input` plano, no una signal input —
   *  reasignarlo (parche en vivo del menú) no invalida por sí solo los
   *  `computed()` que dependen de él. Este espejo reactivo es la única
   *  dependencia real de esos `computed()`; sin él quedan memoizados con el
   *  primer valor para siempre, aunque Angular vuelva a renderizar la
   *  plantilla con un `product` distinto. */
  private readonly productSig = signal<MenuProduct | null>(null);

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['product']) this.productSig.set(this.product);
  }

  ngOnInit(): void {
    if (this.productSig() === null) this.productSig.set(this.product);
    const initial = this.initialSelection;
    if (initial) {
      // Modo edición: precarga la variante/opciones/cantidad/notas de la
      // línea que se está editando en vez del arranque "primera variante
      // disponible + todo vacío". `MenuOption` no lleva su `group.id` propio
      // (interfaz `product.interface.ts`), así que el grupo de cada opción
      // elegida se resuelve buscándola dentro de `initial.variant.option_groups`.
      this.variantId.set(initial.variant.id);
      const selected: Record<string, Record<string, number>> = {};
      for (const chosen of initial.options) {
        const group = initial.variant.option_groups.find((g) =>
          g.options.some((o) => o.id === chosen.option.id),
        );
        if (!group) continue;
        selected[group.id] = { ...(selected[group.id] ?? {}), [chosen.option.id]: chosen.quantity };
      }
      this.selected.set(selected);
      // spec 129: a nivel de producto -- no depende de qué grupo/presentación
      // ofrecía cada adición.
      this.selectedToppings.set(
        Object.fromEntries((initial.toppings ?? []).map((c) => [c.topping.id, c.quantity])),
      );
      this.quantity.set(initial.quantity);
      this.notes.set(initial.notes ?? '');
    } else {
      // Preselecciona la primera presentación pedible (a menudo la única).
      const first =
        this.product.variants.find((v) => v.available !== false) ?? this.product.variants[0];
      if (first) this.variantId.set(first.id);
    }
    this.syncExpanded();
  }

  readonly selectedVariant = computed<MenuVariant | null>(
    () => this.productSig()?.variants.find((v) => v.id === this.variantId()) ?? null,
  );

  /** Grupos que ofrece la presentación elegida; son los que gobiernan la selección. */
  readonly activeGroups = computed<MenuOptionGroup[]>(
    () => this.selectedVariant()?.option_groups ?? [],
  );

  /** Número de paso de "Instrucciones especiales": 1 (presentación) + un paso por cada
   *  grupo de opciones activo + un paso más si hay adiciones de producto -- esa sección
   *  es la única que no siempre se pinta, así que la numeración no puede ser un offset fijo. */
  notesStepNumber(): number {
    const hasToppings = (this.product.toppings ?? []).length > 0;
    return this.activeGroups().length + 2 + (hasToppings ? 1 : 0);
  }

  /**
   * Cambiar de tamaño reconcilia lo ya elegido en vez de dejarlo obsoleto: se conserva
   * lo que el tamaño nuevo sigue ofreciendo y se recorta a su `max_select` (grupos
   * "conteo" -- un grupo "cantidad" no tiene ese tope de opciones distintas). Sin
   * esto, pasar de "Mediana" (2 sabores) a "Pequeña" (1) dejaría dos elegidos y el
   * backend respondería 422 al añadir al carrito.
   */
  selectVariant(v: MenuVariant): void {
    if (v.available === false || v.id === this.variantId()) return;
    this.variantId.set(v.id);
    this.selected.update((map) => {
      const next: Record<string, Record<string, number>> = {};
      for (const group of v.option_groups) {
        const previo = map[group.id] ?? {};
        const validIds = Object.keys(previo).filter((id) =>
          group.options.some((o) => o.id === id && o.available) && previo[id] > 0,
        );
        if (validIds.length === 0) continue;
        if (group.selection_mode === 'cantidad') {
          const entry: Record<string, number> = {};
          for (const id of validIds) entry[id] = previo[id];
          next[group.id] = entry;
        } else {
          const entry: Record<string, number> = {};
          for (const id of validIds.slice(0, group.max_select)) entry[id] = 1;
          next[group.id] = entry;
        }
      }
      return next;
    });
    // Los grupos del tamaño nuevo son otros: hay que recalcular qué queda abierto.
    this.syncExpanded();
  }

  private readonly selectedOptions = computed<ChosenMenuOption[]>(() => {
    const map = this.selected();
    const chosen: ChosenMenuOption[] = [];
    for (const group of this.activeGroups()) {
      const entry = map[group.id] ?? {};
      for (const opt of group.options) {
        const quantity = entry[opt.id] ?? 0;
        if (quantity > 0) {
          chosen.push({
            option: opt, quantity, groupName: group.name, selectionMode: group.selection_mode,
          });
        }
      }
    }
    return chosen;
  });

  /** Ids de opción elegidas, ordenados y unidos — misma forma de clave que `CartLine.optionKey`. */
  private readonly currentOptionKey = computed(() =>
    this.selectedOptions().map((c) => c.option.id).sort().join(','),
  );

  /** spec 129 (FR-009): adiciones elegidas, a partir de `product.toppings` (no de la
   *  variante). No es `private`: `confirm()` y el footer de total lo leen. */
  readonly selectedToppingsList = computed<ChosenMenuTopping[]>(() => {
    const map = this.selectedToppings();
    return (this.productSig()?.toppings ?? [])
      .map((topping) => ({ topping, quantity: map[topping.id] ?? 0 }))
      .filter((c) => c.quantity > 0);
  });

  toppingQuantity(toppingId: string): number {
    return this.selectedToppings()[toppingId] ?? 0;
  }

  incrementTopping(topping: MenuTopping): void {
    if (!topping.available) return;
    this.selectedToppings.update((map) => ({ ...map, [topping.id]: (map[topping.id] ?? 0) + 1 }));
  }

  decrementTopping(topping: MenuTopping): void {
    this.selectedToppings.update((map) => {
      const next = (map[topping.id] ?? 0) - 1;
      const { [topping.id]: _removed, ...rest } = map;
      return next > 0 ? { ...rest, [topping.id]: next } : rest;
    });
  }

  /**
   * spec 081 (contrato §2): `1` fuera de "Promociones", o cuando la variante
   * elegida no tiene ninguna regla vigente con cantidad mínima mayor a 1.
   * No es `private`: la plantilla lo usa para deshabilitar "−" en el mínimo.
   */
  readonly minQty = computed(() =>
    this.fromPromotions && !this.initialSelection
      ? (this.selectedVariant()?.promotion?.min_qty ?? 1)
      : 1,
  );

  /** Unidades ya en el carrito para la variante+opciones actualmente elegidas. */
  private readonly existingQty = computed(() =>
    this.existingQtyFor(this.selectedVariant()?.id ?? '', this.currentOptionKey()),
  );

  /**
   * spec 081 (research.md D4/D5, hallazgo C1 de `/speckit-analyze`): resincroniza
   * `quantity` cada vez que `minQty()`/`existingQty()` cambian — lo que incluye un
   * cambio de variante u opciones dentro del modal, no solo el instante en que se
   * abrió. Fuera de "Promociones" (`fromPromotions == false`) no toca `quantity`
   * en absoluto, para no pisar el modo edición (`initialSelection`) ni el arranque
   * libre en 1 de siempre.
   */
  private readonly resyncQuantityForPromotions = effect(() => {
    // spec 089: al editar una línea ya agregada la cantidad no cambia, así que ni la cantidad
    // existente ni el paso de la promoción (spec 081) aplican.
    if (!this.fromPromotions || this.initialSelection) return;
    const minQty = this.minQty();
    const existingQty = this.existingQty();
    this.quantity.set(
      minQty === 1 ? 1 : existingQty % minQty === 0 ? minQty : minQty - (existingQty % minQty),
    );
  });

  /**
   * Precio de línea a cobrar por la cantidad realmente configurada.
   *
   * `variant.discounted_price` solo llega poblado cuando la regla tiene
   * `min_qty == 1` (`menu_unit_discount` en el backend): al navegar el menú
   * sin carrito, una regla "2 x $12.000" no puede prometer un precio que
   * depende de una cantidad que el comensal todavía no eligió, así que ese
   * campo se queda en `null` aunque `promotion` sí venga poblado. Por eso al
   * calificar se usa `promotion.unit_equivalent`/`value` -- lo que el backend
   * ya calculó y ya muestra en el texto de la insignia -- y no
   * `discounted_price`.
   *
   * Con `min_qty > 1` la promoción no cubre TODA la cantidad sin más:
   * `evaluate_variant_sets` (motor real del cobro, `_greedy_units` en
   * `promotions/service.py`) agrupa las unidades en bloques completos de
   * `min_qty` y cobra el paquete solo por esos bloques -- el remanente que no
   * completa otro bloque va a precio normal. "2 x $7.000" con Cantidad en 3
   * cobra un paquete (2 unidades) más 1 unidad normal, no 3 unidades al
   * precio de paquete.
   */
  readonly lineTotal = computed(() => {
    const variant = this.selectedVariant();
    if (!variant) return 0;
    const promo = variant.promotion;
    const quantity = this.quantity();
    const base = promo
      ? packagePrice(variant.price, promo, quantity)
      : effectivePrice(variant.price, variant.discounted_price) * quantity;
    const extra = this.selectedOptions().reduce((sum, c) => {
      const addon = c.option.extra_price * c.quantity;
      // spec 117 (A-126): un grupo "cantidad" nunca se multiplica por la cantidad de
      // producto, sin importar `addonsPerLine` (eje 089, independiente de este).
      const multiplier = c.selectionMode === 'cantidad' ? 1 : (this.addonsPerLine ? 1 : quantity);
      return sum + addon * multiplier;
    }, 0);
    // spec 129 (FR-007/Assumptions): siempre una vez por línea, nunca multiplicada
    // por `quantity` -- sin importar `addonsPerLine` (eje 089, independiente de este).
    const toppingsExtra = this.selectedToppingsList().reduce(
      (sum, c) => sum + c.topping.unit_price * c.quantity, 0,
    );
    return base + extra + toppingsExtra;
  });

  /**
   * Precio del encabezado fuera de un paquete activo: el de la presentación
   * elegida (con su descuento vigente), no el mínimo entre todas -- debe
   * actualizarse al cambiar de presentación, igual que el resto del modal.
   */
  readonly startingPrice = computed<number>(() => {
    const variant = this.selectedVariant();
    if (variant) return effectivePrice(variant.price, variant.discounted_price);
    const variants = this.productSig()?.variants ?? [];
    const disponibles = variants.filter((v) => v.available !== false);
    const pool = disponibles.length > 0 ? disponibles : variants;
    const prices = pool.map((v) => effectivePrice(v.price, v.discounted_price));
    return prices.length > 0 ? Math.min(...prices) : 0;
  });

  /** Precio efectivo de una presentación (con descuento si el backend lo trajo). */
  variantPrice(v: MenuVariant): number {
    return effectivePrice(v.price, v.discounted_price);
  }

  /**
   * Precio de lista (sin descuento ni paquete) a tachar junto al precio del
   * encabezado -- `null` cuando no hay nada que tachar. Paralelo a lo que ya
   * muestra el encabezado: el total del paquete completo si la regla vigente
   * ya aplica (misma cantidad que `lineTotal()`), o el precio unitario de
   * lista si la presentación elegida trae un descuento fijo/porcentual.
   */
  readonly headerOriginalPrice = computed<number | null>(() => {
    const variant = this.selectedVariant();
    if (!variant || variant.available === false) return null;
    if (this.packageDealActive()) return Number(variant.price);
    return this.discountFor(variant)?.original ?? null;
  });

  /**
   * spec 081 (FR-016): total exacto de UN paquete completo (`promo.min_qty` unidades) para esta
   * presentación, sin importar la cantidad que esté configurada en el modal — reusa
   * `packagePrice()` (el mismo cálculo de `lineTotal()`) para no duplicar la regla de redondeo
   * de `package_price` vs. `percent` (research.md D-4, `packagePrice()` más abajo).
   */
  packageTotal(v: MenuVariant, promo: MenuVariantPromotion): number {
    return packagePrice(v.price, promo, promo.min_qty);
  }

  /**
   * spec 081 (FR-015/FR-016, corregido tras probar en un entorno real): ¿la variante
   * ACTUALMENTE elegida tiene una regla vigente que la cantidad ya configurada satisface?
   * Deliberadamente independiente de `fromPromotions` — un comensal que encuentra el
   * producto por el buscador y sube la cantidad a mano hasta el mínimo también debe ver el
   * precio con descuento, no solo quien llegó desde la pestaña "Promociones". `fromPromotions`
   * sigue gobernando únicamente el paso forzado de `inc()`/`dec()` (minQty arriba), nunca qué
   * precio se muestra.
   */
  readonly packageDealActive = computed<boolean>(() => {
    const promo = this.selectedVariant()?.promotion;
    return !!promo && this.quantity() >= promo.min_qty;
  });

  /**
   * Regla vigente de `v` si es la variante elegida Y la cantidad configurada ya la satisface —
   * `null` en cualquier otro caso (otra fila, o la elegida pero sin alcanzar min_qty todavía).
   */
  rowPackagePromo(v: MenuVariant): MenuVariantPromotion | null {
    if (v.id !== this.variantId()) return null;
    const promo = v.promotion;
    return promo && this.quantity() >= promo.min_qty ? promo : null;
  }

  discountFor(v: MenuVariant): DiscountInfo | null {
    return discountInfo(v.price, v.discounted_price, v.discount_kind);
  }

  optionQuantity(groupId: string, optId: string): number {
    return this.selected()[groupId]?.[optId] ?? 0;
  }

  isSelected(optId: string): boolean {
    return Object.values(this.selected()).some((entry) => (entry[optId] ?? 0) > 0);
  }

  /** Posición de la opción dentro del grupo (1, 2, 3…), o 0 si no está elegida. */
  selectionOrder(group: MenuOptionGroup, optId: string): number {
    const ids = Object.keys(this.selected()[group.id] ?? {});
    return ids.indexOf(optId) + 1;
  }

  /** Distintas opciones elegidas (grupo "conteo") -- ver `chosenTotal` para "cantidad". */
  chosenCount(group: MenuOptionGroup): number {
    return Object.keys(this.selected()[group.id] ?? {}).length;
  }

  /** Unidades totales elegidas en un grupo "cantidad" (research.md Decisión 8). */
  chosenTotal(group: MenuOptionGroup): number {
    const entry = this.selected()[group.id] ?? {};
    return Object.values(entry).reduce((s, q) => s + q, 0);
  }

  isComplete(group: MenuOptionGroup): boolean {
    // spec 065, FR-003: un grupo "cantidad" nunca bloquea -- no hay mínimo posible.
    if (group.selection_mode === 'cantidad') return true;
    const n = this.chosenCount(group);
    return n >= group.min_select && n >= group.max_select;
  }

  // --- Acordeón ---

  isExpanded(groupId: string): boolean {
    return this.expanded().has(groupId);
  }

  toggleGroup(groupId: string): void {
    this.expanded.update((open) => {
      const next = new Set(open);
      next.has(groupId) ? next.delete(groupId) : next.add(groupId);
      return next;
    });
  }

  /**
   * Deja abierto lo que falta por elegir y cerrado lo que ya está completo.
   *
   * Se llama al abrir el modal, al cambiar de presentación y tras cada elección: así el
   * grupo se pliega solo al completarse y el siguiente queda a la vista, sin que el
   * comensal tenga que buscar el botón de agregar al final de 24 sabores.
   */
  private syncExpanded(): void {
    this.expanded.set(
      new Set(this.activeGroups().filter((g) => !this.isComplete(g)).map((g) => g.id)),
    );
  }

  // --- Opciones ---

  /**
   * Elegibles: disponibles y que casen con el buscador, en el orden del catálogo.
   *
   * Lo ya elegido se muestra aunque no case con el filtro: si al buscar "ore"
   * desaparecieran los dos sabores que llevas marcados, parecería que se perdieron.
   */
  visibleOptions(group: MenuOptionGroup): MenuOption[] {
    const q = normalizeText(this.filters()[group.id] ?? '');
    return group.options.filter(
      (o) => o.available && (!q || normalizeText(o.name).includes(q) || this.isSelected(o.id)),
    );
  }

  /** Agotados, aparte y al final: que existan se informa, pero no estorban al elegir. */
  soldOutOptions(group: MenuOptionGroup): MenuOption[] {
    const q = normalizeText(this.filters()[group.id] ?? '');
    return group.options.filter(
      (o) => !o.available && !this.isSelected(o.id) && (!q || normalizeText(o.name).includes(q)),
    );
  }

  /** Quita del todo una opción elegida, buscando su grupo (el aviso "No disponible" no lo conoce). */
  removeChosen(opt: MenuOption): void {
    const group = this.activeGroups().find((g) => g.options.some((o) => o.id === opt.id));
    if (group) this.removeOption(group, opt);
  }

  /** Quita del todo una opción elegida (la del aviso "No disponible"). */
  removeOption(group: MenuOptionGroup, opt: MenuOption): void {
    this.selected.update((map) => {
      const next = { ...(map[group.id] ?? {}) };
      delete next[opt.id];
      return { ...map, [group.id]: next };
    });
  }

  /** Opciones elegidas que ya no están disponibles, de cualquier grupo (bloquean el botón). */
  readonly unavailableChosen = computed(() =>
    this.selectedOptions().filter((c) => !c.option.available),
  );

  showSearch(group: MenuOptionGroup): boolean {
    return group.options.length > this.SEARCH_THRESHOLD;
  }

  filterValue(groupId: string): string {
    return this.filters()[groupId] ?? '';
  }

  setFilter(groupId: string, value: string): void {
    this.filters.update((f) => ({ ...f, [groupId]: value }));
  }

  /** Nombres elegidos, para el resumen de la cabecera cuando el grupo está plegado. */
  chosenNames(group: MenuOptionGroup): string {
    const entry = this.selected()[group.id] ?? {};
    return Object.keys(entry)
      .filter((id) => entry[id] > 0)
      .map((id) => {
        const name = group.options.find((o) => o.id === id)?.name;
        if (!name) return null;
        return formatQuantifiedLabel(name, entry[id]);
      })
      .filter(Boolean)
      .join(', ');
  }

  /**
   * Cuántas opciones hay que elegir en este grupo para poder agregar.
   *
   * Un grupo que descuenta inventario reparte una cantidad física fija entre las
   * opciones elegidas: los sabores de un helado de tres bolas. Elegir uno solo
   * le sirve al cliente las tres bolas y descuenta una, así que ahí el mínimo
   * real es el máximo configurado. El backend aplica la misma regla.
   *
   * Un grupo que descuenta pero es opcional (`min_select = 0`) se queda como
   * está: no elegir es una respuesta válida y el consumo cuadra con lo servido.
   *
   * Un grupo "cantidad" nunca exige nada (spec 065, FR-003, research.md
   * Decisión 3): no hay equivalente de `min_select` para ese modo.
   */
  requiredCount(group: MenuOptionGroup): number {
    if (group.selection_mode === 'cantidad') return 0;
    return group.consume && group.min_select > 0 ? group.max_select : group.min_select;
  }

  groupHint(group: MenuOptionGroup): string {
    if (group.selection_mode === 'cantidad') {
      const total = this.chosenTotal(group);
      return total === 0 ? 'Opcional' : `${total} unidad(es)`;
    }
    const disponibles = group.options.filter((o) => o.available).length;
    if (disponibles === 0) return 'Sin existencias';
    const requeridas = this.requiredCount(group);
    if (disponibles < requeridas) return `Solo quedan ${disponibles}`;
    const n = this.chosenCount(group);
    // Con un tope fijo el progreso es lo único que importa; si el rango es abierto hay
    // que recordar además cuál es.
    if (requeridas === group.max_select) return `${n} de ${group.max_select}`;
    if (requeridas > 0) return `${n} · elige ${requeridas}–${group.max_select}`;
    if (group.max_select > 0) return `${n} · hasta ${group.max_select}`;
    return 'Opcional';
  }

  /**
   * Qué falta para poder agregar, en el propio botón. Antes solo se atenuaba, y con el
   * grupo plegado no había forma de saber por qué.
   */
  /** Spec 148 (T034): lee `this.product` directamente (no un `computed`
   *  memoizado por `variantId`) para reflejar el menú vivo aunque el padre
   *  rebinde `[product]` a una copia más fresca sin que cambie la presentación
   *  elegida. */
  productSoldOut(): boolean {
    return isProductSoldOut(this.product);
  }

  blockingLabel(): string | null {
    if (this.productSoldOut()) return 'Producto agotado';
    const variant = this.selectedVariant();
    if (!variant) return 'Elige una presentación';
    if (variant.available === false) return 'Presentación agotada';
    const noDisponible = this.unavailableChosen()[0];
    if (noDisponible) return `Quita «${noDisponible.option.name}» (no disponible)`;
    for (const g of this.activeGroups()) {
      if (g.selection_mode === 'cantidad') continue; // FR-003: nunca bloquea.
      const faltan = this.requiredCount(g) - this.chosenCount(g);
      if (faltan > 0) {
        return faltan === 1
          ? `Elige 1 más de ${g.name}`
          : `Elige ${faltan} más de ${g.name}`;
      }
    }
    return null;
  }

  groupError(group: MenuOptionGroup): string | null {
    if (group.selection_mode === 'cantidad') return null; // FR-003: nunca bloquea.
    const n = this.chosenCount(group);
    const requeridas = this.requiredCount(group);
    if (n < requeridas) {
      const disponibles = group.options.filter((o) => o.available).length;
      if (disponibles < requeridas) {
        return 'No hay suficientes opciones disponibles ahora mismo.';
      }
      // Con un número exacto "al menos" confunde: no es un mínimo, es la cuenta.
      return requeridas === group.max_select
        ? `Elige ${requeridas}`
        : `Selecciona al menos ${requeridas}`;
    }
    return null;
  }

  toggleOption(group: MenuOptionGroup, opt: MenuOption): void {
    if (!opt.available) return;
    this.selected.update((map) => {
      const current = map[group.id] ?? {};
      const has = (current[opt.id] ?? 0) > 0;
      let next: Record<string, number>;
      if (has) {
        next = { ...current };
        delete next[opt.id];
      } else if (group.max_select === 1) {
        next = { [opt.id]: 1 }; // single-select replaces
      } else if (group.max_select > 0 && Object.keys(current).length >= group.max_select) {
        return map; // at limit, ignore
      } else {
        next = { ...current, [opt.id]: 1 };
      }
      return { ...map, [group.id]: next };
    });

    // Se pliega al completar y se reabre si se deshace una elección. El buscador se
    // limpia al cerrar para que reabrirlo no muestre una lista filtrada a medias.
    if (this.isComplete(group)) {
      this.expanded.update((open) => {
        const nextOpen = new Set(open);
        nextOpen.delete(group.id);
        return nextOpen;
      });
      this.setFilter(group.id, '');
    } else {
      this.expanded.update((open) => new Set(open).add(group.id));
    }
  }

  // --- Cantidad libre por opción (spec 065, US2/US4) ---

  /** `true` si el botón `+` de esta opción debe estar habilitado (US4, FR-008/FR-009).
   *  Spec 117 (A-126, D2): los topes se escalan por la cantidad de producto de la
   *  línea, igual que en el backend (`validate_option_selection`). */
  canIncrement(group: MenuOptionGroup, opt: MenuOption): boolean {
    if (!opt.available) return false;
    const qty = this.quantity();
    const current = this.optionQuantity(group.id, opt.id);
    if (group.max_quantity_per_option !== null && current >= group.max_quantity_per_option * qty) {
      return false;
    }
    if (group.max_total_quantity !== null && this.chosenTotal(group) >= group.max_total_quantity * qty) {
      return false;
    }
    return true;
  }

  incrementOption(group: MenuOptionGroup, opt: MenuOption): void {
    if (!this.canIncrement(group, opt)) return;
    this.selected.update((map) => {
      const current = map[group.id] ?? {};
      return { ...map, [group.id]: { ...current, [opt.id]: (current[opt.id] ?? 0) + 1 } };
    });
  }

  decrementOption(group: MenuOptionGroup, opt: MenuOption): void {
    this.selected.update((map) => {
      const current = map[group.id] ?? {};
      const qty = current[opt.id] ?? 0;
      if (qty <= 0) return map;
      const next = { ...current };
      if (qty <= 1) delete next[opt.id];
      else next[opt.id] = qty - 1;
      return { ...map, [group.id]: next };
    });
  }

  canConfirm(): boolean {
    if (this.productSoldOut()) return false;
    const variant = this.selectedVariant();
    if (!variant || variant.available === false) return false;
    // spec 089: un adicional elegido que dejó de estar disponible bloquea el guardado hasta quitarlo.
    if (this.unavailableChosen().length > 0) return false;
    return this.activeGroups().every((g) => {
      if (g.selection_mode === 'cantidad') return true; // FR-003: nunca bloquea.
      const chosen = Object.keys(this.selected()[g.id] ?? {});
      if (chosen.length < this.requiredCount(g) || chosen.length > g.max_select) return false;
      // El menú pudo refrescarse con el modal abierto y dejar agotado algo ya elegido.
      return chosen.every((id) => g.options.find((o) => o.id === id)?.available !== false);
    });
  }

  inc(): void {
    this.quantity.update((q) => q + 1);
  }

  dec(): void {
    // El paso es siempre 1: el motor de promociones (`lineTotal`/`packagePrice`)
    // ya agrupa de a `minQty` y cobra el remanente a precio normal -- no hace
    // falta forzar que la cantidad sea múltiplo de `minQty`.
    this.quantity.update((q) => Math.max(1, q - 1));
    this.autoAdjustCantidadOptions();
  }

  /** Spec 117 (A-126, D4): mismo algoritmo que el backend
   *  (`cart/service.py::_auto_adjust_cantidad_options`, contracts/cart-item-auto-
   *  adjust.md) -- al reducir la cantidad de producto, las adiciones "cantidad" que
   *  excedan su nuevo tope escalado se reducen automáticamente, antes de que el
   *  cajero pueda pulsar "Agregar" (`confirm()`). 100% client-side (research.md D3):
   *  esta línea todavía no existe en el backend. */
  private autoAdjustCantidadOptions(): void {
    const qty = this.quantity();
    for (const group of this.activeGroups()) {
      if (group.selection_mode !== 'cantidad') continue;
      const entry = this.selected()[group.id];
      if (!entry) continue;
      const next = { ...entry };

      // Paso 2 (D4): tope individual escalado.
      if (group.max_quantity_per_option !== null) {
        const tope = group.max_quantity_per_option * qty;
        for (const optId of Object.keys(next)) {
          if (next[optId] > tope) next[optId] = tope;
        }
      }

      // Paso 3 (D4): tope total escalado, orden alfabético descendente sobre el
      // nombre normalizado, desempate por id, una unidad a la vez.
      if (group.max_total_quantity !== null) {
        const topeTotal = group.max_total_quantity * qty;
        let total = Object.values(next).reduce((s, q) => s + q, 0);
        if (total > topeTotal) {
          const ordered = group.options
            .filter((o) => (next[o.id] ?? 0) > 0)
            .sort((a, b) => {
              const an = a.name.toLocaleLowerCase('es-CO');
              const bn = b.name.toLocaleLowerCase('es-CO');
              if (an !== bn) return an < bn ? 1 : -1; // descendente
              return a.id < b.id ? 1 : -1;
            });
          let pos = 0;
          while (total > topeTotal && pos < ordered.length) {
            const optId = ordered[pos].id;
            if ((next[optId] ?? 0) <= 0) {
              pos++;
              continue;
            }
            next[optId] -= 1;
            total -= 1;
            if (next[optId] <= 0) pos++;
          }
        }
      }

      for (const optId of Object.keys(next)) {
        if (next[optId] <= 0) delete next[optId];
      }
      this.selected.update((map) => ({ ...map, [group.id]: next }));
    }
  }

  confirm(): void {
    const variant = this.selectedVariant();
    if (!variant || !this.canConfirm()) return;
    this.added.emit({
      product: this.product,
      variant,
      options: this.selectedOptions(),
      toppings: this.selectedToppingsList(),
      quantity: this.quantity(),
      notes: this.notes().trim() || null,
      // El paso del +/- en el carrito es siempre 1, sin importar `minQty` --
      // mismo ajuste que `inc()`/`dec()` de arriba (el motor de promociones ya
      // agrupa de a `minQty` y cobra el remanente a precio normal).
      stepQuantity: undefined,
    });
  }
}
