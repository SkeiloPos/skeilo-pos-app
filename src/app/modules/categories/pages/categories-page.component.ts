import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Category } from '../interfaces/category.interface';
import { CategoryService } from '../services/category.service';
import { CategoryFormComponent } from '../components/category-form.component';
import { PaginationBarComponent } from '../../../shared/molecules/pagination/pagination-bar.component';
import { IconMiComponent } from '../../../shared/atoms/icon-mi/icon-mi.component';
import { ToastService } from '../../../shared/molecules/feedback/toast.service';
import { ButtonComponent } from '../../../shared/atoms/button/button.component';
import { SearchFieldComponent } from '../../../shared/atoms/search-field/search-field.component';
import { SelectComponent, SelectOption } from '../../../shared/atoms/select/select.component';
import { SwitchComponent } from '../../../shared/atoms/switch/switch.component';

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
    PaginationBarComponent,
    IconMiComponent,
    ButtonComponent,
    SearchFieldComponent,
    SelectComponent,
    SwitchComponent,
  ],
  template: `
    <div class="space-y-6">
      <!-- Header -->
      <div class="flex items-center justify-between">
        <div>
          <h1 class="text-2xl font-bold text-gray-900">Categorías</h1>
          <p class="text-gray-500 text-sm mt-1">Gestiona las categorías del menú</p>
        </div>
        <app-button variant="primary" icon="add" (clicked)="openCreate()">Nueva Categoría</app-button>
      </div>

      <!-- Filters -->
      <div class="flex gap-3 flex-wrap">
        <app-search-field
          class="flex-1 min-w-48"
          [ngModel]="searchSignal()"
          (ngModelChange)="onSearchInput($event)"
          placeholder="Buscar por nombre..."
        />
        <app-select
          class="min-w-44"
          [options]="statusFilterOptions"
          [ngModel]="statusFilterValue"
          (ngModelChange)="onStatusFilterChange($event)"
        />
      </div>

      <!-- Error banner -->
      @if (categoryService.error()) {
        <div class="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-700">
          {{ categoryService.error() }}
        </div>
      }

      <!-- Loading -->
      @if (categoryService.loading() && categoryService.categories().length === 0) {
        <div class="flex justify-center py-12">
          <div class="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
        </div>
      } @else {
        <!-- Table -->
        <div class="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          @if (categoryService.categories().length === 0) {
            <!-- Empty state -->
            <div class="flex flex-col items-center justify-center py-16 text-center px-4">
              <app-mi-icon name="category" [size]="48" class="mb-4" />
              @if (searchSignal() || statusFilterValue !== 'all') {
                <p class="text-gray-600 font-medium">No hay categorías que coincidan</p>
                <p class="text-gray-400 text-sm mt-1">Intenta cambiar los filtros</p>
              } @else {
                <p class="text-gray-600 font-medium">Aún no hay categorías</p>
                <p class="text-gray-400 text-sm mt-1">Crea la primera categoría para comenzar</p>
                <app-button variant="primary" class="mt-4" (clicked)="openCreate()">Crear categoría</app-button>
              }
            </div>
          } @else {
            <table class="w-full">
              <thead>
                <tr class="border-b border-gray-100 bg-gray-50">
                  <th class="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide px-5 py-3">Nombre</th>
                  <th class="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide px-5 py-3 hidden md:table-cell">Descripción</th>
                  <th class="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide px-5 py-3">Orden</th>
                  <th class="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide px-5 py-3">Estado</th>
                  <!-- spec 128 (Notas técnicas/UX): columna dedicada con toggle en línea, no un
                       ícono más dentro de Acciones. -->
                  <th class="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide px-5 py-3">Menú QR</th>
                  <th class="text-right text-xs font-semibold text-gray-500 uppercase tracking-wide px-5 py-3">Acciones</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-gray-50">
                @for (cat of categoryService.categories(); track cat.id) {
                  <tr [class.opacity-50]="!cat.active" class="hover:bg-gray-50 transition-colors">
                    <td class="px-5 py-4">
                      <div class="flex items-center gap-3">
                        <div class="w-9 h-9 rounded-lg bg-indigo-50 flex items-center justify-center shrink-0">
                          <app-mi-icon name="category" [size]="18" class="text-indigo-600" />
                        </div>
                        <span class="text-sm font-medium" [class.text-gray-400]="!cat.active" [class.text-gray-900]="cat.active">
                          {{ cat.name }}
                        </span>
                      </div>
                    </td>
                    <td class="px-5 py-4 hidden md:table-cell">
                      <span class="text-sm text-gray-500 line-clamp-1">{{ cat.description || '—' }}</span>
                    </td>
                    <td class="px-5 py-4">
                      <span class="text-sm text-gray-500">{{ cat.display_order }}</span>
                    </td>
                    <td class="px-5 py-4">
                      @if (cat.active) {
                        <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">
                          Activa
                        </span>
                      } @else {
                        <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-500">
                          Inactiva
                        </span>
                      }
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
                          [attr.title]="!cat.active
                            ? 'Activa la categoría para controlar su visibilidad en QR'
                            : (cat.visible_en_qr ? 'Ocultar del menú QR' : 'Mostrar en menú QR')"
                        />
                        <span class="text-xs font-medium" [class]="cat.visible_en_qr ? 'text-gray-700' : 'text-gray-500'">
                          {{ cat.visible_en_qr ? 'Visible' : 'Oculta en QR' }}
                        </span>
                      </div>
                      @if (!cat.active) {
                        <p class="text-[11px] text-gray-400 mt-1">
                          Activa la categoría para controlar su visibilidad en QR
                        </p>
                      }
                    </td>
                    <td class="px-5 py-4">
                      <div class="flex items-center justify-end gap-2">
                        <button
                          (click)="openEdit(cat)"
                          title="Editar"
                          class="p-2 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                        >
                          <app-mi-icon name="edit" ariaLabel="Editar" [size]="18" />
                        </button>
                        <button
                          (click)="onToggle(cat)"
                          [title]="cat.active ? 'Desactivar' : 'Activar'"
                          class="p-2 rounded-lg transition-colors"
                          [class]="cat.active
                            ? 'text-red-600 hover:text-red-700 hover:bg-red-50'
                            : 'text-green-600 hover:text-green-700 hover:bg-green-50'"
                        >
                          <app-mi-icon
                            name="circle"
                            [ariaLabel]="cat.active ? 'Desactivar' : 'Activar'"
                            [size]="14"
                          />
                        </button>
                      </div>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          }
          <app-pagination-bar
            [page]="categoryService.page()" [size]="categoryService.size()"
            [total]="categoryService.total()" [totalPages]="categoryService.totalPages()"
            [loading]="categoryService.loading()"
            (pageChange)="categoryService.loadCategories($event, categoryService.size())"
            (sizeChange)="categoryService.loadCategories(1, $event)" />
        </div>
      }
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
