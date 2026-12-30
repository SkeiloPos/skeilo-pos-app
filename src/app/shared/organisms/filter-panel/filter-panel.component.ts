import { ChangeDetectionStrategy, Component, Input, signal } from '@angular/core';
import { ButtonDirective } from 'primeng/button';
import { IconMiComponent } from '../../atoms/icon-mi/icon-mi.component';

/**
 * Panel de filtros reutilizable (antes solo en `products-page.component.ts`,
 * spec 152): en móvil queda colapsado detrás de un botón "Filtros", y a
 * partir de `sm` se muestra siempre, en fila, con aspecto de tarjeta
 * (`bg-white border rounded-2xl shadow-sm`). El contenido (buscador,
 * selects, acciones) lo sigue proyectando cada página vía `<ng-content>`,
 * igual que `app-data-table` no abstrae columnas/celdas.
 */
@Component({
  selector: 'app-filter-panel',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconMiComponent, ButtonDirective],
  template: `
    <div>
      <button
        pButton
        [outlined]="true"
        severity="secondary"
        size="small"
        (click)="toggle()"
        type="button"
        [attr.aria-expanded]="isOpen()"
        [attr.aria-controls]="panelId"
        class="w-full sm:hidden mb-3 flex items-center justify-center gap-2"
        [style.border-radius]="'var(--radius-md)'"
      >
        <app-mi-icon name="filter_list" [size]="16" />
        {{ toggleLabel }}
        <app-mi-icon [name]="isOpen() ? 'expand_less' : 'expand_more'" [size]="16" />
      </button>
      <div
        [id]="panelId"
        class="flex-col gap-3 mt-3 sm:mt-0 sm:flex sm:flex-row sm:flex-wrap sm:items-end bg-white border border-gray-100 rounded-2xl shadow-sm p-4"
        [class.flex]="isOpen()"
        [class.hidden]="!isOpen()"
      >
        <ng-content />
      </div>
    </div>
  `,
})
export class FilterPanelComponent {
  @Input() panelId = 'filters-panel';
  @Input() toggleLabel = 'Filtros';

  readonly isOpen = signal(false);

  toggle(): void {
    this.isOpen.update((open) => !open);
  }
}
