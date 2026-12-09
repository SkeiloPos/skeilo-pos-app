import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnInit,
  Output,
  computed,
  inject,
} from '@angular/core';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { FormsModule } from '@angular/forms';
import { Category, CategoryForm } from '../interfaces/category.interface';
import { CategoryService } from '../services/category.service';
import { IconMiComponent } from '../../../shared/atoms/icon-mi/icon-mi.component';
import { Presentation } from '../../presentations/interfaces/presentation.interface';
import { PresentationService } from '../../presentations/services/presentation.service';
import { ButtonComponent } from '../../../shared/atoms/button/button.component';
import { InputComponent } from '../../../shared/atoms/input/input.component';
import { TextareaComponent } from '../../../shared/atoms/textarea/textarea.component';
import { CheckboxComponent } from '../../../shared/atoms/checkbox/checkbox.component';

@Component({
  selector: 'app-category-form',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    FormsModule,
    IconMiComponent,
    ButtonComponent,
    InputComponent,
    TextareaComponent,
    CheckboxComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div class="bg-white rounded-2xl shadow-xl w-full max-w-md">
        <div class="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <h2 class="text-lg font-semibold text-gray-900">
            {{ category ? 'Editar categoría' : 'Nueva categoría' }}
          </h2>
          <button
            type="button"
            (click)="onCancel()"
            class="text-gray-400 hover:text-gray-600 transition-colors"
          >
            <app-mi-icon name="close" ariaLabel="Cerrar" [size]="20" />
          </button>
        </div>

        <form [formGroup]="form" (ngSubmit)="onSubmit()" novalidate class="px-6 py-5 space-y-4">
          <!-- Name -->
          <app-input
            type="text"
            formControlName="name"
            label="Nombre *"
            placeholder="Ej: Helados"
            [invalid]="nameControl.invalid && nameControl.touched"
            [errorMessage]="nameControl.touched ? nameErrorMessage() : undefined"
          />

          <!-- Description -->
          <app-textarea
            formControlName="description"
            label="Descripción (opcional)"
            placeholder="Breve descripción de la categoría"
            [rows]="3"
          />

          <!-- Order -->
          <app-input
            type="number"
            formControlName="display_order"
            label="Orden (opcional)"
            placeholder="Automático"
            helperText="Define la posición en el filtro del Menú QR: a mayor valor, aparece primero. Si se deja vacío, la categoría se ubicará primero en el filtro."
          />

          <!-- Presentaciones asociadas (spec 083, FR-004) -->
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">
              Presentaciones <span class="text-gray-400 font-normal">(opcional)</span>
            </label>
            <p class="text-gray-400 text-xs mb-2">
              Todo producto nuevo creado en esta categoría nacerá con una variante por cada
              presentación marcada aquí.
            </p>
            @if (presentationOptions().length === 0) {
              <p class="text-xs text-gray-400 border border-gray-200 rounded-lg px-3 py-2">
                Sin presentaciones en el catálogo. Créalas primero desde "Presentaciones".
              </p>
            } @else {
              <div
                class="border border-gray-200 rounded-lg max-h-[180px] overflow-y-auto divide-y divide-gray-50"
              >
                @for (p of presentationOptions(); track p.id) {
                  <div class="flex items-center gap-2 px-3 py-2 text-sm hover:bg-gray-50">
                    <app-checkbox
                      class="flex-1"
                      [label]="p.name"
                      [ngModel]="selectedPresentationIds.has(p.id)"
                      (ngModelChange)="togglePresentation(p.id)"
                      [ngModelOptions]="{ standalone: true }"
                    />
                    @if (!p.active) {
                      <span class="text-xs text-gray-400">inactiva</span>
                    }
                  </div>
                }
              </div>
            }
          </div>

          <!-- Service error -->
          @if (categoryService.error()) {
            <p class="text-red-500 text-sm bg-red-50 px-3 py-2 rounded-lg">
              {{ categoryService.error() }}
            </p>
          }

          <!-- Actions -->
          <div class="flex gap-3 pt-2">
            <app-button type="button" variant="secondary" [fullWidth]="true" (clicked)="onCancel()">Cancelar</app-button>
            <app-button type="submit" variant="primary" [fullWidth]="true" [loading]="categoryService.isSubmitting()">Guardar</app-button>
          </div>
        </form>
      </div>
    </div>
  `,
})
export class CategoryFormComponent implements OnChanges, OnInit {
  @Input() category: Category | null = null;
  @Output() saved = new EventEmitter<void>();
  @Output() cancelled = new EventEmitter<void>();

  readonly categoryService = inject(CategoryService);
  readonly presentationService = inject(PresentationService);

  readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    description: new FormControl('', { nonNullable: true }),
    display_order: new FormControl<number | null>(null),
  });

  get nameControl(): AbstractControl {
    return this.form.controls.name;
  }

  /** Mismo texto exacto que ya mostraba la plantilla anterior por cada error
   *  (`required`/`duplicateName`) — solo cambia de 2 bloques `@if` a un
   *  único `errorMessage` de `app-input` (HU-007, specs/HU-007/spec.md R5). */
  nameErrorMessage(): string | undefined {
    if (this.nameControl.errors?.['required']) return 'El nombre es requerido';
    if (this.nameControl.errors?.['duplicateName']) return 'Ya existe una categoría con ese nombre';
    return undefined;
  }

  /** spec 083 (FR-004): ids seleccionados fuera del FormGroup, mismo patrón que el
   *  checkbox-list de variantes de `promotions-page.component.ts` (arrays planos). */
  selectedPresentationIds = new Set<string>();

  /** Opciones del picker: presentaciones activas + cualquiera ya asociada (aunque esté
   *  inactiva), para no perderla al guardar sin querer (contracts/categoria-herencia-producto.md). */
  readonly presentationOptions = computed<Presentation[]>(() => {
    const all = this.presentationService.allPresentations();
    const options = all.filter((p) => p.active || this.selectedPresentationIds.has(p.id));
    return [...options].sort((a, b) => a.name.localeCompare(b.name));
  });

  ngOnInit(): void {
    if (this.presentationService.allPresentations().length === 0) {
      this.presentationService.loadAllPresentations();
    }
  }

  ngOnChanges(): void {
    this.categoryService.otherError.set(null);
    if (this.category) {
      this.form.setValue({
        name: this.category.name,
        description: this.category.description ?? '',
        display_order: this.category.display_order,
      });
      this.selectedPresentationIds = new Set(this.category.presentations.map((p) => p.id));
    } else {
      this.form.reset();
      this.selectedPresentationIds = new Set();
    }
    this.nameControl.setValidators([Validators.required, this.uniqueNameValidator()]);
    this.nameControl.updateValueAndValidity();
  }

  togglePresentation(id: string): void {
    if (this.selectedPresentationIds.has(id)) {
      this.selectedPresentationIds.delete(id);
    } else {
      this.selectedPresentationIds.add(id);
    }
  }

  private uniqueNameValidator() {
    return (control: AbstractControl): ValidationErrors | null => {
      const value = (control.value as string).trim().toLowerCase();
      const exists = this.categoryService
        .allCategories()
        .some((cat) => cat.name.toLowerCase() === value && cat.id !== this.category?.id);
      return exists ? { duplicateName: true } : null;
    };
  }

  /**
   * `app-input` implementa `ControlValueAccessor<string>` (HU-006a, R4 de
   * `specs/HU-006a/spec.md`: no hace coerción numérica real, incluso con
   * `type="number"`) — así que `display_order` llega aquí como `string`
   * cuando el usuario escribió en el campo (como `number` solo cuando algún
   * test lo asigna directo vía `form.setValue`). Se coerciona en este único
   * punto, el límite real con la API (HU-007, specs/HU-007/spec.md), sin
   * tocar el contrato de `app-input` ni el tipo declarado del `FormControl`.
   */
  private coerceDisplayOrder(value: number | string | null): number | null {
    if (value === null || value === '') return null;
    const n = Number(value);
    return Number.isNaN(n) ? null : n;
  }

  async onSubmit(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;

    const data: CategoryForm = {
      name: this.form.controls.name.value.trim(),
      description: this.form.controls.description.value.trim(),
      display_order: this.coerceDisplayOrder(this.form.controls.display_order.value),
      presentation_ids: [...this.selectedPresentationIds],
    };

    if (this.category) {
      await this.categoryService.updateCategory(this.category.id, data);
    } else {
      await this.categoryService.createCategory(data);
    }

    if (!this.categoryService.error()) {
      this.saved.emit();
    }
  }

  onCancel(): void {
    this.cancelled.emit();
  }
}
