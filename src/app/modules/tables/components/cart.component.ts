import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  Output,
  inject,
} from '@angular/core';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { MoneyPipe } from '../../../shared/money.pipe';
import { IconMiComponent } from '../../../shared/atoms/icon-mi/icon-mi.component';
import { IconComponent } from '../../../shared/atoms/icon/icon.component';
import { DiningCartService } from '../services/dining-cart.service';
import { soldOutMessage } from '../../../core/availability/availability.util';

@Component({
  selector: 'app-cart',
  standalone: true,
  imports: [MoneyPipe, IconMiComponent, IconComponent, CdkTrapFocus],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!--
      spec rediseño (desing/Carrito Drawer.dc.html), bugfix (segunda ronda): un "flex-1
      min-h-0"/"sticky" aplicado a través del límite de este componente -- antes el padre
      (public-menu.component.ts) era dueño del diálogo (fixed/max-height) y este componente
      solo ponía el contenido -- nunca se comportó de forma confiable: ni el "flex-1 min-h-0"
      anidado lograba que el pie quedara fijo (el padre, en "height:auto"+"max-height", nunca
      le daba al hijo "espacio disponible" real para repartir vía flex-grow), ni "position:
      sticky" dentro de ese único scroll evitaba que la siguiente línea asomara bajo el pie
      mientras aún quedaba lista por desplazar (comportamiento normal de sticky, pero ahí se
      leía como un glitch). La única hoja de este flujo que nunca tuvo este problema es
      product-select.component.ts, que pone diálogo + cabecera + scroll + pie EN UN SOLO
      componente -- por eso ahora este componente hace lo mismo: cuando showClose es true (la
      hoja móvil) ES el diálogo entero (fondo, posición fija, máximo alto, trampa de foco);
      cuando es false (sidebar de escritorio) es solo el contenido de siempre, sin diálogo.
    -->
    @if (showClose) {
      <div class="dm-modal-backdrop z-40" (click)="closed.emit()" aria-hidden="true"></div>
    }
    <div
      [attr.role]="showClose ? 'dialog' : null"
      [attr.aria-modal]="showClose ? 'true' : null"
      [attr.aria-label]="showClose ? 'Tu carrito' : null"
      [cdkTrapFocus]="showClose"
      [cdkTrapFocusAutoCapture]="showClose"
      (keydown.escape)="showClose && closed.emit()"
      class="flex flex-col"
      [class]="
        showClose
          ? 'dm-modal-sheet fixed bottom-0 left-0 right-0 z-50 max-h-[86vh] overflow-hidden p-4'
          : ''
      "
    >
      @if (showClose) {
        <!-- Agarradera de hoja inferior: mismo tratamiento que product-select.component.ts. -->
        <div
          class="w-9 h-1 rounded-full bg-gray-300 mx-auto mb-2 shrink-0"
          aria-hidden="true"
        ></div>
      }
      <div class="flex items-center gap-2.5 pb-3 shrink-0">
        <h2 class="font-sora text-lg font-bold text-gray-900 tracking-tight">Mi pedido</h2>
        @if (!cart.isEmpty()) {
          <span
            class="text-xs font-bold px-2 py-0.5 rounded-lg bg-[#ede9fe] text-[#5b21b6] border border-[#c4b5fd]"
          >
            {{ cart.count() }} {{ cart.count() === 1 ? 'ítem' : 'ítems' }}
          </span>
        }
        <span class="flex-1"></span>
        @if (showClose) {
          <button
            type="button"
            (click)="closed.emit()"
            aria-label="Cerrar carrito"
            class="dm-icon-btn w-9 h-9 text-lg shrink-0"
          >
            ✕
          </button>
        }
      </div>

      <!-- Único tramo con scroll propio (solo en la hoja móvil, acotada en alto): cabecera y
           pie quedan siempre a la vista, de verdad fijos -- no "pegados" vía sticky sobre un
           único scroll que los deja tapar parcialmente al resto de la lista. -->
      <div [class]="showClose ? 'flex-1 min-h-0 overflow-y-auto' : ''">
        <!-- Empty -->
        @if (cart.isEmpty()) {
          <div
            class="flex flex-col items-center justify-center text-center gap-2 py-8 text-gray-400 border-t border-gray-300"
          >
            <span class="w-8 h-8 block"><app-icon name="shopping-cart" /></span>
            <p class="font-semibold text-gray-900">Tu pedido está vacío.</p>
            <p class="text-sm">Toca un producto para agregarlo.</p>
          </div>
        } @else {
          <div class="border-t border-gray-300 pt-3">
            <div class="flex flex-col gap-2">
              @for (line of cart.lines(); track line.id) {
                <div
                  class="flex gap-2.5 p-2.5 rounded-md border transition-colors"
                  [class]="
                    affectedLineLabel(line.id)
                      ? 'bg-red-50 border-red-200'
                      : 'bg-white border-gray-300'
                  "
                >
                  <!-- Miniatura: mismo tratamiento que la cabecera de product-select.component.ts
                       (placeholder violeta con ícono, nunca un hueco en blanco). -->
                  <!-- w-20 fijo, pero SIN h-20: el contenido (nombre + variante + precio +
                       stepper) suele ser más alto que 80px, y una altura fija dejaba el
                       stepper sobresaliendo por debajo de la miniatura. self-stretch (el
                       default de flex, pero h-20 lo pisaba) la estira para que su borde
                       inferior quede siempre alineado con el del resto de la fila. -->
                  <div
                    class="w-20 self-stretch shrink-0 rounded-xl overflow-hidden bg-violet-50 flex items-center justify-center"
                  >
                    @if (line.productImageUrl) {
                      <img
                        [src]="line.productImageUrl"
                        [alt]="line.productName"
                        class="w-full h-full object-cover object-center"
                      />
                    } @else {
                      <span class="w-7 h-7 text-violet-300"><app-icon name="image-off" /></span>
                    }
                  </div>

                  <div class="min-w-0 flex-1 flex flex-col justify-between">
                    <div class="min-w-0">
                      <div class="flex items-start justify-between gap-2">
                        <p class="font-semibold text-gray-900 text-sm truncate">
                          {{ line.productName }}
                        </p>
                        <div class="flex flex-col items-end shrink-0">
                          <span class="font-sora font-bold text-gray-900 tabular-nums">{{
                            line.lineTotal | money
                          }}</span>
                          @if (line.grossLineTotal && line.grossLineTotal !== line.lineTotal) {
                            <span class="text-xs text-gray-400 line-through tabular-nums">{{
                              line.grossLineTotal | money
                            }}</span>
                          }
                        </div>
                      </div>
                      <p class="text-xs text-gray-500 truncate mt-0.5 flex items-center gap-1">
                        <span class="truncate"
                          >{{ line.variantName }}
                          @if (lineDetail(line); as detail) {
                            · {{ detail }}
                          }</span
                        >
                        @if (line.notes) {
                          <span
                            class="shrink-0 w-3.5 h-3.5 text-violet-500"
                            [attr.title]="line.notes"
                            [attr.aria-label]="'Nota: ' + line.notes"
                          >
                            <app-icon name="message-square" />
                          </span>
                        }
                      </p>
                      @if (affectedLineLabel(line.id); as label) {
                        <p class="text-xs font-semibold text-red-600 mt-1">
                          Agotado: {{ label }}
                          <button
                            type="button"
                            (click)="quantityChanged.emit({ itemId: line.id, quantity: 0 })"
                            class="underline ml-1"
                          >
                            Quitar
                          </button>
                        </p>
                      }
                    </div>

                    <!-- Stepper segmentado (desing/Carrito Drawer.dc.html) a la izquierda y
                         editar/eliminar agrupados a la derecha, en la misma fila
                         ("justify-between" reparte el espacio entre ambos grupos en vez de
                         dejarlos pegados) -- el paso lo decide stepFor(line) y "−" retira la
                         línea al llegar a 0 (spec 081/FR-006). 44 px: objetivo táctil mínimo
                         cómodo con el pulgar. -->
                    <div class="mt-1.5 flex items-center justify-between gap-2">
                      <div
                        class="inline-flex items-center border border-gray-300 rounded-lg h-11 w-fit shrink-0"
                      >
                        <button
                          (click)="
                            quantityChanged.emit({
                              itemId: line.id,
                              quantity: line.quantity - cart.stepFor(line),
                            })
                          "
                          [disabled]="cart.busy()"
                          [attr.aria-label]="
                            line.quantity === cart.stepFor(line)
                              ? 'Quitar del pedido'
                              : 'Quitar uno'
                          "
                          class="w-11 h-full min-h-11 rounded-l-lg text-gray-700 hover:bg-gray-50 text-lg font-bold leading-none flex items-center justify-center transition-colors disabled:opacity-40"
                        >
                          −
                        </button>
                        <span
                          class="w-8 text-center text-base font-bold text-gray-900 tabular-nums font-sora"
                          >{{ line.quantity }}</span
                        >
                        <button
                          (click)="
                            quantityChanged.emit({
                              itemId: line.id,
                              quantity: line.quantity + cart.stepFor(line),
                            })
                          "
                          [disabled]="cart.busy()"
                          aria-label="Añadir uno"
                          class="w-11 h-full min-h-11 rounded-r-lg text-violet-700 hover:bg-violet-50 text-lg font-bold leading-none flex items-center justify-center transition-colors disabled:opacity-40"
                        >
                          +
                        </button>
                      </div>

                      <div class="flex items-center gap-0.5 shrink-0">
                        @if (canEditAddons(line)) {
                          <!-- spec 089 (Historia 3): editar/quitar los adicionales y la nota sin eliminar
                               la línea. Mismo alto que el stepper (h-11) para que quede alineado. -->
                          <button
                            type="button"
                            data-testid="editar-adicionales"
                            aria-label="Editar adicionales"
                            (click)="editAddons.emit(line.id)"
                            [disabled]="cart.busy()"
                            class="h-11 w-11 inline-flex items-center justify-center text-violet-700 hover:bg-violet-50 rounded-lg disabled:opacity-40"
                          >
                            <app-mi-icon name="edit" [size]="20" />
                          </button>
                        }
                        <button
                          type="button"
                          aria-label="Eliminar línea"
                          (click)="quantityChanged.emit({ itemId: line.id, quantity: 0 })"
                          [disabled]="cart.busy()"
                          class="h-11 w-11 inline-flex items-center justify-center text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg disabled:opacity-40"
                        >
                          <app-mi-icon name="delete" [size]="20" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              }
            </div>
          </div>
        }
      </div>

      <!-- Pie: total, alertas y acción. Al ser un hijo "shrink-0" más del flex-col del propio
           diálogo (ya no algo "sticky" encima de un único scroll compartido con la lista),
           queda de verdad fijo abajo, sin que la línea siguiente pueda asomar detrás ni
           encima -- el borde superior ya alcanza para separarlo de la lista, sin necesitar
           además una sombra (se leía como un borde "con sucio"/sombra de más). -->
      <div class="pt-3 bg-white space-y-2.5 shrink-0">
        @if (!cart.isEmpty()) {
          <div class="flex justify-between items-baseline">
            <span class="text-xs font-semibold tracking-wide text-gray-400">TOTAL</span>
            <span class="font-sora text-xl font-bold text-gray-900 tabular-nums">{{
              cart.total() | money
            }}</span>
          </div>
        }

        @if (error) {
          <div class="bg-red-50 border border-red-200 rounded-xl px-3 py-2" role="alert">
            <p class="text-red-600 text-sm">{{ error }}</p>
          </div>
        }

        <!-- spec 148 (US2, FR-016/FR-018): líneas agotadas bloquean el envío sin vaciar el carrito -->
        @if (cart.hasAffectedLines()) {
          <div class="bg-red-50 border border-red-200 rounded-xl px-3 py-2" role="alert">
            <p class="text-red-600 text-sm font-semibold">{{ affectedLinesMessage() }}</p>
          </div>
        }

        <button
          (click)="submitOrder.emit()"
          [disabled]="cart.isEmpty() || submitting || cart.hasAffectedLines()"
          class="w-full dm-btn-primary disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
        >
          <!-- La navegación a "Revisar pedido" dispara 3 peticiones HTTP (guard de
               checkout) antes de resolver -- sin este loader el botón se queda sin
               ninguna señal mientras tanto (no se nota en localhost, sí en producción). -->
          @if (submitting) {
            <span
              class="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin"
              aria-hidden="true"
            ></span>
          }
          {{ submitting ? 'Enviando...' : 'Revisar pedido' }}
        </button>
      </div>
    </div>
  `,
})
export class CartComponent {
  @Input() submitting = false;
  @Input() error: string | null = null;
  @Output() submitOrder = new EventEmitter<void>();
  /** El carrito vive en el backend: la mutación la hace el padre y puede fallar. */
  @Output() quantityChanged = new EventEmitter<{ itemId: string; quantity: number }>();
  /**
   * spec 089 (Historia 3): el comensal pidió editar los adicionales de una línea (emite su id). El
   * padre abre el selector con la selección precargada. No se ofrece para una línea cuyo producto o
   * presentación ya no está en el menú (`editable` la resuelve el padre): solo se puede quitar.
   */
  @Output() editAddons = new EventEmitter<string>();
  /** Ids de línea que NO se pueden editar (producto/presentación desactivados). */
  @Input() nonEditableLineIds: ReadonlySet<string> = new Set();
  /**
   * `true` solo en la hoja móvil (desing/carrito.html): agrega la agarradera y el botón
   * de cierre dentro de la propia cabecera. `false` en el sidebar de escritorio, que no
   * es un diálogo y no tiene nada que cerrar.
   */
  @Input() showClose = false;
  /** El padre es dueño del diálogo (backdrop/foco); este componente solo pide cerrarlo. */
  @Output() closed = new EventEmitter<void>();

  canEditAddons(line: { id: string }): boolean {
    return !this.nonEditableLineIds.has(line.id);
  }

  /**
   * spec rediseño (desing/Carrito Drawer.dc.html): opciones + adiciones en una sola
   * cadena ("+ Tocino x1, Gomitas x1"). La nota ya NO se concatena aquí -- se
   * muestra aparte, como ícono (`noteIcon`/`title`), para que un comentario largo no
   * empuje ni trunque el resto de la línea.
   */
  lineDetail(line: { optionNames: string[]; toppingNames?: string[] }): string {
    const extras = [...line.optionNames, ...(line.toppingNames ?? [])];
    return extras.length > 0 ? '+ ' + extras.join(', ') : '';
  }

  readonly cart = inject(DiningCartService);

  /** spec 148 (US2): etiqueta del elemento agotado de esta línea, o `null` si sigue pedible. */
  affectedLineLabel(lineId: string): string | null {
    return this.cart.affectedLines().get(lineId) ?? null;
  }

  affectedLinesMessage(): string {
    return soldOutMessage([...this.cart.affectedLines().values()]);
  }
}
