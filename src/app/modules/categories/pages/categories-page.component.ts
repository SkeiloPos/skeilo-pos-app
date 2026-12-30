import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Category } from '../interfaces/category.interface';
import { CategoryService } from '../services/category.service';
import { CategoryFormComponent } from '../components/category-form.component';
import {
  DataTableComponent,
  DataTablePageEvent,
} from '../../../shared/organisms/data-table/data-table.component';
import { IconMiComponent } from '../../../shared/atoms/icon-mi/icon-mi.component';
import { ToastService } from '../../../shared/molecules/feedback/toast.service';
import { ButtonComponent } from '../../../shared/atoms/button/button.component';
import { SearchFieldComponent } from '../../../shared/atoms/search-field/search-field.component';
import { SelectComponent, SelectOption } from '../../../shared/atoms/select/select.component';
import { SwitchComponent } from '../../../shared/atoms/switch/switch.component';
import { TagComponent } from '../../../shared/atoms/tag/tag.component';
import { FilterPanelComponent } from '../../../shared/organisms/filter-panel/filter-panel.component';

const STATUS_FILTER_OPTIONS: SelectOption[] = [
  { value: 'all', label: 'Todas' },
  { value: 'active', label: 'Activas' },
  { value: 'inactive', label: 'Inactivas' },
  // spec 128 (FR-011): encontrar rápido las ocultas en el menú QR.
  { value: 'hidden_qr', label: 'Ocultas en QR' },
];

@Component({
  selector: 'app-categories-page',
  standalone: true,
  imports: [
    FormsModule,
    CategoryFormComponent,
    DataTableComponent,
    IconMiComponent,
    ButtonComponent,
    SearchFieldComponent,
    SelectComponent,
    SwitchComponent,
    TagComponent,
    FilterPanelComponent,
  ],
  template: `
    <div class="space-y-4">
      <!-- Header -->
      <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 class="text-2xl font-bold text-gray-900">Categorías</h1>
          <p class="text-gray-500 text-sm mt-1">Gestiona las categorías del menú</p>
        </div>
        <!-- En escritorio (>= 1024px) "Nueva Categoría" se alinea a la derecha de los
             filtros, dentro de la barra de la tabla (ver más abajo); aquí solo queda
             para móvil/tablet. -->
        <app-button
          variant="primary"
          icon="add"
          class="block w-full sm:w-auto lg:hidden"
          [fullWidth]="true"
          (clicked)="openCreate()"
          >Nueva Categoría</app-button
        >
      </div>

      <!-- Error banner -->
      @if (categoryService.error()) {
        <div class="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-700">
          {{ categoryService.error() }}
        </div>
      }

      <!-- Filtros (móvil/tablet, < 1024px: colapsables detrás de "Filtros"; en
           escritorio viven en la barra de la tabla, ver más abajo). Mismo
           app-filter-panel reutilizable de products-page.component.ts. -->
      <app-filter-panel class="lg:hidden">
        <div class="w-full sm:w-auto sm:flex-1 sm:min-w-48 flex flex-col gap-1">
          <label for="f-search" class="text-sm font-medium text-gray-500">Buscar</label>
          <app-search-field
            id="f-search"
            class="w-full"
            [ngModel]="searchSignal()"
            (ngModelChange)="onSearchInput($event)"
            placeholder="Buscar por nombre..."
          />
        </div>
        <div class="w-full sm:w-auto flex flex-col gap-1">
          <label for="f-status" class="text-sm font-medium text-gray-500">Estado</label>
          <app-select
            id="f-status"
            class="w-full"
            [options]="statusFilterOptions"
            [ngModel]="statusFilterValue"
            (ngModelChange)="onStatusFilterChange($event)"
          />
        </div>
      </app-filter-panel>

      <!-- Filtros + tabla (escritorio): misma tarjeta (mismo criterio que
           inventory-page.component.ts, products-page.component.ts), [card]="false"
           en app-data-table para no anidar dos tarjetas. -->
      <div class="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div
          class="hidden lg:flex items-center gap-3 flex-wrap px-5 py-3 border-b border-gray-100"
        >
          <app-search-field
            class="block flex-1 min-w-48 max-w-sm"
            [ngModel]="searchSignal()"
            (ngModelChange)="onSearchInput($event)"
            placeholder="Buscar por nombre..."
          />
          <app-select
            class="block w-44 shrink-0"
            [options]="statusFilterOptions"
            [ngModel]="statusFilterValue"
            (ngModelChange)="onStatusFilterChange($event)"
          />
          <app-button variant="primary" icon="add" class="ml-auto" (clicked)="openCreate()"
            >Nueva Categoría</app-button
          >
        </div>

        <app-data-table
          [card]="false"
          [value]="categoryService.categories()"
          [loading]="categoryService.loading()"
          [lazy]="true"
          [totalRecords]="categoryService.total()"
          [rows]="categoryService.size()"
          [first]="(categoryService.page() - 1) * categoryService.size()"
          (load)="onPageEvent($event)"
          emptyIcon="category"
          [emptyTitle]="
            searchSignal() || statusFilterValue !== 'all'
              ? 'No hay categorías que coincidan'
              : 'Aún no hay categorías'
          "
          [emptySubtitle]="
            searchSignal() || statusFilterValue !== 'all'
              ? 'Intenta cambiar los filtros'
              : 'Crea la primera categoría para comenzar'
          "
        >
        @if (!(searchSignal() || statusFilterValue !== 'all')) {
          <app-button emptyAction variant="primary" class="mt-4" (clicked)="openCreate()"
            >Crear categoría</app-button
          >
        }
        <ng-template #header>
          <tr class="border-b border-gray-100 bg-gray-50">
            <th
              class="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide px-5 py-3"
            >
              Nombre
            </th>
            <th
              class="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide px-5 py-3 hidden md:table-cell"
            >
              Descripción
            </th>
            <th
              class="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide px-5 py-3 hidden sm:table-cell"
            >
              Orden
            </th>
            <th
              class="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide px-5 py-3"
            >
              Estado
            </th>
            <!-- spec 128 (Notas técnicas/UX): columna dedicada con toggle en línea, no un
                 ícono más dentro de Acciones. -->
            <th
              class="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide px-5 py-3"
            >
              Menú QR
            </th>
            <th
              class="text-right text-xs font-semibold text-gray-500 uppercase tracking-wide px-5 py-3"
            >
              Acciones
            </th>
          </tr>
        </ng-template>
        <ng-template #body let-cat>
          <tr [class.opacity-50]="!cat.active" class="hover:bg-gray-50 transition-colors">
            <td class="px-5 py-4">
              <div class="flex items-center gap-3">
                <div
                  class="w-9 h-9 rounded-lg bg-indigo-50 flex items-center justify-center shrink-0"
                >
                  <app-mi-icon name="category" [size]="18" class="text-indigo-600" />
                </div>
                <span
                  class="text-sm font-medium"
                  [class.text-gray-400]="!cat.active"
                  [class.text-gray-900]="cat.active"
                >
                  {{ cat.name }}
                </span>
              </div>
            </td>
            <td class="px-5 py-4 hidden md:table-cell">
              <span class="text-sm text-gray-500 line-clamp-1">{{ cat.description || '—' }}</span>
            </td>
            <td class="px-5 py-4 hidden sm:table-cell">
              <span class="text-sm text-gray-500">{{ cat.display_order }}</span>
            </td>
            <td class="px-5 py-4">
              <app-tag
                [label]="cat.active ? 'Activa' : 'Inactiva'"
                [severity]="cat.active ? 'success' : 'secondary'"
              />
            </td>
            <td class="px-5 py-4">
              <!-- spec 128 (FR-010): toggle en línea Visible/Oculta, reversible de un
                   solo paso, sin modal. FR-006: deshabilitado mientras la categoría está
                   inactiva, con texto de ayuda. Mismo patrón de switch accesible
                   (role="switch") que product-form.component.ts. -->
              <div class="flex items-center gap-2">
                <app-switch
                  [ngModel]="cat.visible_en_qr"
                  (ngModelChange)="onToggleQr(cat)"
                  [disabled]="!cat.active"
                  [attr.title]="
                    !cat.active
                      ? 'Activa la categoría para controlar su visibilidad en QR'
                      : cat.visible_en_qr
                        ? 'Ocultar del menú QR'
                        : 'Mostrar en menú QR'
                  "
                />
                <span
                  class="text-xs font-medium"
                  [class]="cat.visible_en_qr ? 'text-gray-700' : 'text-gray-500'"
                >
                  {{ cat.visible_en_qr ? 'Visible' : 'Oculta en QR' }}
                </span>
              </div>
              @if (!cat.active) {
                <p class="text-sm text-gray-400 mt-1">
                  Activa la categoría para controlar su visibilidad en QR
                </p>
              }
            </td>
            <td class="px-5 py-4">
              <div class="flex items-center justify-end gap-2">
                <app-button
                  variant="secondary"
                  size="sm"
                  icon="edit"
                  ariaLabel="Editar"
                  (clicked)="openEdit(cat)"
                ></app-button>
                <app-button
                  [variant]="cat.active ? 'danger' : 'secondary'"
                  size="sm"
                  icon="power_settings_new"
                  [ariaLabel]="cat.active ? 'Desactivar' : 'Activar'"
                  (clicked)="onToggle(cat)"
                ></app-button>
              </div>
            </td>
          </tr>
        </ng-template>
      </app-data-table>
      </div>
    </div>

    <!-- Modal -->
    @if (showForm()) {
      <app-category-form
        [category]="editingCategory()"
        (saved)="onSaved()"
        (cancelled)="onCancelled()"
      />
    }
  `,
})
export class CategoriesPageComponent implements OnInit, OnDestroy {
  readonly categoryService = inject(CategoryService);
  private readonly toast = inject(ToastService);

  readonly showForm = signal(false);
  readonly editingCategory = signal<Category | null>(null);

  /** Local echo of the search box; the actual query to the service is debounced. */
  readonly searchSignal = signal('');
  private searchDebounce: ReturnType<typeof setTimeout> | null = null;

  statusFilterValue: 'all' | 'active' | 'inactive' | 'hidden_qr' = 'all';
  readonly statusFilterOptions = STATUS_FILTER_OPTIONS;

  ngOnInit(): void {
    this.categoryService.loadCategories();
    if (this.categoryService.allCategories().length === 0) {
      this.categoryService.loadAllCategories();
    }
  }

  ngOnDestroy(): void {
    if (this.searchDebounce) clearTimeout(this.searchDebounce);
  }

  onSearchInput(value: string): void {
    this.searchSignal.set(value);
    if (this.searchDebounce) clearTimeout(this.searchDebounce);
    this.searchDebounce = setTimeout(() => this.categoryService.setSearch(value), 300);
  }

  onStatusFilterChange(rawValue: string): void {
    const value = rawValue as 'all' | 'active' | 'inactive' | 'hidden_qr';
    this.statusFilterValue = value;
    // spec 128 (FR-011): "Ocultas en QR" es mutuamente excluyente con
    // Activas/Inactivas en este selector de una sola opción.
    if (value === 'hidden_qr') {
      this.categoryService.setActiveFilter('');
      this.categoryService.setVisibleQrFilter('hidden');
      return;
    }
    this.categoryService.setVisibleQrFilter('');
    this.categoryService.setActiveFilter(value === 'all' ? '' : value);
  }

  onPageEvent(event: DataTablePageEvent): void {
    this.categoryService.loadCategories(event.page, event.size);
  }

  openCreate(): void {
    this.editingCategory.set(null);
    this.showForm.set(true);
  }

  openEdit(category: Category): void {
    this.editingCategory.set(category);
    this.showForm.set(true);
  }

  async onToggle(category: Category): Promise<void> {
    await this.categoryService.toggleActive(category.id, category.active);
  }

  /** spec 128 (FR-010): toggle de un solo paso, sin modal -- ya es reversible
   *  por sí mismo (un segundo clic vuelve al estado anterior), así que el
   *  toast confirma el cambio sin necesitar una acción "Deshacer" aparte
   *  (`ToastService` no tiene hoy botones de acción; agregar esa capacidad
   *  sería infraestructura compartida fuera del alcance de esta spec). */
  async onToggleQr(category: Category): Promise<void> {
    if (!category.active) return;
    const willBeVisible = !category.visible_en_qr;
    await this.categoryService.toggleVisibleQr(category.id, category.visible_en_qr);
    if (this.categoryService.otherError()) return;
    this.toast.success(
      willBeVisible
        ? `${category.name} visible en el menú QR`
        : `${category.name} oculta del menú QR`,
    );
  }

  onSaved(): void {
    this.showForm.set(false);
    this.editingCategory.set(null);
  }

  onCancelled(): void {
    this.showForm.set(false);
    this.editingCategory.set(null);
  }
}
