import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { Card } from 'primeng/card';

/**
 * Cifra destacada de una sola métrica. La guía de visualización llama a esto un
 * *stat tile*: cuando el dato es un único número, un número grande se lee mejor
 * que cualquier gráfica. Construida sobre `p-card` de PrimeNG (mismo criterio
 * que `KpiCardComponent`/`ChartCardComponent`).
 */
@Component({
  selector: 'app-stat-tile',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Card],
  host: { class: 'block' },
  template: `
    <p-card styleClass="!border !border-gray-100 !shadow-sm">
      <p class="text-[11px] font-bold uppercase tracking-wider text-gray-500">{{ label }}</p>
      @if (loading) {
        <div class="h-8 mt-2 bg-gray-100 rounded-lg animate-pulse w-24"></div>
      } @else {
        <p class="text-2xl font-bold mt-1.5" [class]="toneClass">{{ value }}</p>
        @if (hint) {
          <p class="text-xs text-gray-400 mt-1">{{ hint }}</p>
        }
      }
    </p-card>
  `,
})
export class StatTileComponent {
  @Input({ required: true }) label = '';
  @Input({ required: true }) value = '';
  @Input() hint = '';
  @Input() loading = false;
  /** `positive` resalta el margen en verde, como ya hacía la vista anterior. */
  @Input() tone: 'neutral' | 'positive' = 'neutral';

  get toneClass(): string {
    return this.tone === 'positive' ? 'text-emerald-600' : 'text-gray-900';
  }
}
