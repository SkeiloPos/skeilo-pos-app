import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';

/**
 * Stepper de cantidad reutilizable (píldora gris, "−" blanco, "+" violeta,
 * esquinas `rounded-md` -- a pedido del usuario, no 100% circulares):
 * unificado en todos los puntos de la app donde se elige o ajusta una
 * cantidad -- el stepper de "Cantidad" de los modales de producto, el de
 * cada sabor en modo "cantidad", y el de cada línea del carrito (tanto en
 * "Nueva orden" como en el panel de órdenes de la Terminal de mesas), que
 * antes tenían cada uno su propio diseño.
 *
 * El color del botón "+" usa `var(--terminal-color-primary, #7c3aed)`: en
 * las pantallas con tema de terminal (`.terminal-theme`) toma ese token: en
 * los modales de producto (que no están dentro de ese tema) cae al mismo
 * violeta por el fallback, así que se ve igual en ambos contextos sin
 * necesidad de una variante de color aparte.
 *
 * `size="lg"` (44px, "Cantidad" de los modales) y `size="md"` (28px, cada
 * sabor en modo "cantidad" y cada línea del carrito) son las dos únicas
 * variantes que existían en el código -- no se inventan tamaños nuevos.
 *
 * `minusDisabled` lo decide cada llamador: en los modales hay un piso real
 * (`minQty`), pero en las líneas del carrito no -- ahí nunca se deshabilita,
 * porque bajar a 0 es como se elimina la línea (el store ya filtra las
 * líneas en 0), no un límite que impedir.
 */
@Component({
  selector: 'app-quantity-stepper',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="flex items-center bg-gray-100 p-1 rounded-md border border-gray-200"
      [class]="size === 'lg' ? 'gap-3' : 'gap-2'"
    >
      <button
        type="button"
        [attr.data-testid]="testId ? testId + '-minus' : null"
        (click)="decrement.emit()"
        [disabled]="minusDisabled"
        [attr.aria-label]="minusLabel"
        [attr.title]="minusLabel"
        class="rounded-md bg-white text-gray-700 shadow-sm hover:bg-gray-50 active:scale-95 font-bold leading-none flex items-center justify-center transition disabled:opacity-40"
        [class]="size === 'lg' ? 'w-11 h-11 text-xl' : 'w-7 h-7 text-base'"
      >−</button>
      <span
        [attr.data-testid]="testId ? testId + '-value' : null"
        class="text-center font-semibold text-gray-800"
        [class]="size === 'lg' ? 'w-8 text-lg' : 'w-5 text-sm'"
      >{{ value }}</span>
      <button
        type="button"
        [attr.data-testid]="testId ? testId + '-plus' : null"
        (click)="increment.emit()"
        [disabled]="plusDisabled"
        [attr.aria-label]="plusLabel"
        class="rounded-md bg-[var(--terminal-color-primary,#7c3aed)] text-white shadow-sm hover:bg-[var(--terminal-color-primary-active,#6d28d9)] active:scale-95 font-bold leading-none flex items-center justify-center transition disabled:opacity-40"
        [class]="size === 'lg' ? 'w-11 h-11 text-xl' : 'w-7 h-7 text-base'"
      >+</button>
    </div>
  `,
})
export class QuantityStepperComponent {
  @Input() size: 'lg' | 'md' = 'md';
  @Input() value = 0;
  @Input() minusDisabled = false;
  @Input() plusDisabled = false;
  @Input() minusLabel = 'Quitar una unidad';
  @Input() plusLabel = 'Añadir una unidad';
  /** Prefijo de `data-testid` para los botones/valor (p. ej. "qty" produce
   *  "qty-minus"/"qty-value"/"qty-plus"). Sin valor, no se agrega ningún
   *  `data-testid` -- el stepper "Cantidad" del footer no tenía ninguno. */
  @Input() testId: string | null = null;
  @Output() increment = new EventEmitter<void>();
  @Output() decrement = new EventEmitter<void>();
}
