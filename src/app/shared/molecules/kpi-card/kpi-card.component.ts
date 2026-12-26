import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { Card } from 'primeng/card';

/**
 * Card de una sola métrica (label + valor + texto de apoyo), construida sobre
 * `p-card` de PrimeNG. El padding/sombra por defecto de PrimeNG se reemplaza
 * por las mismas clases Tailwind que ya usan las demás tarjetas del
 * dashboard (`ChartCardComponent`, `StatTileComponent`).
 */
@Component({
  selector: 'app-kpi-card',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Card],
  host: { class: 'block' },
  template: `
    <p-card styleClass=" !border !border-gray-200 !shadow-none">
      <div class="flex flex-col gap-1.5">
        <span class="text-xs font-semibold text-gray-500">{{ label }}</span>
        @if (loading) {
          <div class="h-8 mt-0.5 bg-gray-100 rounded-lg animate-pulse w-20"></div>
        } @else {
          <span class="text-2xl font-bold text-gray-900">{{ value }}</span>
        }
        @if (hint) {
          <span class="text-xs text-gray-400">{{ hint }}</span>
        }
      </div>
    </p-card>
  `,
})
export class KpiCardComponent {
  @Input({ required: true }) label = '';
  @Input({ required: true }) value = '';
  @Input() hint = '';
  @Input() loading = false;
}
