import { ChangeDetectionStrategy, Component, Input, computed, signal } from '@angular/core';

/**
 * Barra de progreso de N tramos del checkout del comensal, compartida por los
 * cuatro pasos (review/method/cash/transfer) junto con
 * `app-checkout-step-indicator` -- un tramo por paso, lleno hasta el paso
 * actual inclusive, gris el resto. Vive aparte del indicador de texto porque
 * ocupa el ancho completo del encabezado, mientras que el indicador es un
 * ítem más de la fila back/label/close.
 */
@Component({
  selector: 'app-checkout-progress-bar',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="max-w-lg mx-auto px-4 pb-3 flex gap-1.5">
      @for (filled of segments(); track $index) {
        <span class="h-1 flex-1 rounded-full" [class.bg-violet-600]="filled" [class.bg-gray-200]="!filled"></span>
      }
    </div>
  `,
})
export class CheckoutProgressBarComponent {
  private readonly stepSignal = signal(1);
  private readonly totalSignal = signal(1);

  @Input({ required: true }) set step(value: number) {
    this.stepSignal.set(value);
  }
  @Input({ required: true }) set total(value: number) {
    this.totalSignal.set(value);
  }

  readonly segments = computed(() => {
    const total = this.totalSignal();
    const step = this.stepSignal();
    return Array.from({ length: total }, (_, i) => i + 1 <= step);
  });
}
