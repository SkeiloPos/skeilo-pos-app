import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { MoneyPipe } from '../../../shared/money.pipe';
import { MenuTopping } from '../../products/interfaces/product.interface';
import { IconComponent } from '../../../shared/atoms/icon/icon.component';

/**
 * Fila reutilizable de "adición" (topping): nombre, precio unitario ("+ $X
 * c/u") y stepper de cantidad. Extraída de `product-select.component.ts`
 * (menú QR del comensal, spec 129 FR-009) a pedido del usuario, para
 * reusarla también en `product-select-pos.component.ts` (Nueva orden del
 * cajero) -- antes cada pantalla tenía su propia fila con distinto diseño
 * ("c/u" con acento violeta y divulgación progresiva vs. "/ unidad" con
 * stepper siempre visible); ahora ambas se ven igual.
 *
 * Divulgación progresiva (mockup detalle.html): en reposo solo se ve un
 * botón "+"; el stepper completo (−, cantidad, +) aparece recién al elegir
 * la primera unidad, para no abrumar una lista larga con tres controles por
 * fila que casi siempre empiezan en cero.
 */
@Component({
  selector: 'app-addition-row',
  standalone: true,
  imports: [MoneyPipe, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      data-testid="topping-row"
      class="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg border transition-colors"
      [class]="quantity > 0 ? 'border-[#7c3aed] bg-[#f5f3ff]' : 'border-gray-300 bg-white'"
      [class.opacity-50]="!topping.available"
    >
      <span class="min-w-0">
        <span class="block text-sm font-semibold text-gray-900 truncate">{{ topping.name }}</span>
        <span class="block text-xs font-bold text-[#6d28d9] mt-0.5">
          + {{ topping.unit_price | money }} c/u
          @if (!topping.available) { <span class="font-medium text-gray-400"> · Agotado </span> }
        </span>
      </span>
      @if (quantity > 0) {
        <div class="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="topping-minus"
            (click)="decrement.emit()"
            aria-label="Quitar una unidad"
            class="w-[34px] h-[34px] rounded-md bg-white text-gray-900 border border-gray-300 hover:bg-gray-50 active:scale-95 flex items-center justify-center transition"
          ><span class="w-4 h-4 block"><app-icon name="minus" /></span></button>
          <span data-testid="topping-qty-value" class="min-w-[24px] text-center font-sora text-sm font-bold text-gray-900">{{ quantity }}</span>
          <button
            type="button"
            data-testid="topping-plus"
            (click)="increment.emit()"
            [disabled]="!topping.available"
            aria-label="Añadir una unidad"
            class="w-[34px] h-[34px] rounded-md bg-[#ede9fe] text-[#5b21b6] hover:bg-[#e0d9fc] active:scale-95 flex items-center justify-center transition disabled:opacity-40"
          ><span class="w-4 h-4 block"><app-icon name="plus" /></span></button>
        </div>
      } @else {
        <button
          type="button"
          data-testid="topping-plus"
          (click)="increment.emit()"
          [disabled]="!topping.available"
          aria-label="Añadir una unidad"
          class="shrink-0 w-[34px] h-[34px] rounded-md bg-[#ede9fe] text-[#5b21b6] hover:bg-[#e0d9fc] active:scale-95 flex items-center justify-center transition disabled:opacity-40"
        ><span class="w-4 h-4 block"><app-icon name="plus" /></span></button>
      }
    </div>
  `,
})
export class AdditionRowComponent {
  @Input() topping!: MenuTopping;
  @Input() quantity = 0;
  @Output() increment = new EventEmitter<void>();
  @Output() decrement = new EventEmitter<void>();
}
