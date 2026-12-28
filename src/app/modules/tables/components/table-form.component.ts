import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  inject,
} from '@angular/core';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Table, TableForm } from '../interfaces/table.interface';
import { TableService } from '../services/table.service';
import { ButtonComponent } from '../../../shared/atoms/button/button.component';
import { InputComponent } from '../../../shared/atoms/input/input.component';

@Component({
  selector: 'app-table-form',
  standalone: true,
  imports: [ReactiveFormsModule, ButtonComponent, InputComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div class="bg-white rounded-2xl shadow-xl w-full max-w-md">
        <div class="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <h2 class="text-lg font-semibold text-gray-900">
            {{ table ? 'Editar mesa' : 'Nueva mesa' }}
          </h2>
          <app-button variant="ghost" size="sm" icon="close" ariaLabel="Cerrar" (clicked)="onCancel()" />
        </div>

        <form [formGroup]="form" (ngSubmit)="onSubmit()" novalidate class="px-6 py-5 space-y-4">
          <app-input
            type="number"
            formControlName="number"
            label="Número *"
            placeholder="Ej: 1"
            class="mb-3 block"
            [readonly]="!!table"
            [invalid]="numberControl.invalid && numberControl.touched"
            [errorMessage]="numberControl.touched ? numberErrorMessage() : undefined"
            [helperText]="table ? 'El número de la mesa no se puede cambiar.' : undefined"
          />

          <app-input
            type="text"
            formControlName="name"
            label="Nombre"
            placeholder="Ej: Terraza, Barra…"
            class="mb-3 block"
            helperText="Opcional. Etiqueta para identificar la mesa."
          />

          <!-- Service error -->
          @if (tableService.error()) {
            <p class="text-red-500 text-sm bg-red-50 px-3 py-2 rounded-lg">
              {{ tableService.error() }}
            </p>
          }

          <!-- Actions -->
          <div class="flex gap-3 pt-2">
            <app-button variant="secondary" class="flex-1 block" [fullWidth]="true" (clicked)="onCancel()">
              Cancelar
            </app-button>
            <app-button type="submit" variant="primary" class="flex-1 block" [fullWidth]="true" [loading]="tableService.isSubmitting()">
              {{ tableService.isSubmitting() ? 'Guardando...' : 'Guardar' }}
            </app-button>
          </div>
        </form>
      </div>
    </div>
  `,
})
export class TableFormComponent implements OnChanges {
  @Input() table: Table | null = null;
  @Output() saved = new EventEmitter<void>();
  @Output() cancelled = new EventEmitter<void>();

  readonly tableService = inject(TableService);

  readonly form = new FormGroup({
    number: new FormControl<number | null>(null, {
      validators: [Validators.required, Validators.min(1)],
    }),
    name: new FormControl<string>('', { nonNullable: true }),
  });

  get numberControl(): AbstractControl { return this.form.controls.number; }

  /** Un único slot de `errorMessage` en `app-input` (mismo criterio que `nameErrorMessage()` en category-form.component.ts). */
  numberErrorMessage(): string | undefined {
    if (this.numberControl.errors?.['required']) return 'El número es requerido';
    if (this.numberControl.errors?.['min']) return 'El número debe ser mayor a 0';
    return undefined;
  }

  ngOnChanges(): void {
    this.tableService.error.set(null);
    if (this.table) {
      this.form.setValue({
        number: this.table.number,
        name: this.table.name ?? '',
      });
    } else {
      this.form.reset({ number: null, name: '' });
    }
  }

  async onSubmit(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;

    const data: TableForm = {
      // `app-input` no coerciona `type="number"` (HU-006a, R4): al tipear, el
      // control llega como string (mismo caso que `display_order` en
      // category-form.component.ts).
      number: Number(this.form.controls.number.value),
      name: this.form.controls.name.value.trim() || null,
    };

    if (this.table) {
      // Number is immutable; only the name is editable.
      await this.tableService.updateTable(this.table.id, data);
    } else {
      await this.tableService.createTable(data);
    }

    if (!this.tableService.error()) {
      this.saved.emit();
    }
  }

  onCancel(): void {
    this.cancelled.emit();
  }
}
