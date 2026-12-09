import { ChangeDetectionStrategy, Component, Input, OnInit, inject, signal } from '@angular/core';
import { nextFormFieldId } from '../form-field-id.util';
import { RadioGroupComponent } from './radio-group.component';

/**
 * Una opción dentro de un `app-radio-group` (HU-006b, specs/HU-006b/spec.md,
 * R4/D2). Sin `ControlValueAccessor` propio: su estado (marcado/deshabilitado)
 * lo decide el grupo inyectado — mismo nivel de responsabilidad que
 * `app-checkbox`, pero un nivel más arriba (el grupo, no el radio individual).
 */
@Component({
  selector: 'app-radio',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label [for]="fieldId" class="inline-flex items-center gap-2 cursor-pointer select-none" [class.cursor-not-allowed]="isDisabled()">
      <input
        [id]="fieldId"
        type="radio"
        [name]="groupName()"
        [value]="value"
        [checked]="isChecked()"
        [disabled]="isDisabled()"
        class="w-4 h-4 accent-[var(--color-primary)] focus-visible:ring-2 focus-visible:ring-indigo-500"
        (change)="onChangeEvent()"
        (blur)="group?.onTouched()"
      />
      @if (label) {
        <span class="text-sm text-[var(--color-text-primary)]">{{ label }}</span>
      }
    </label>
  `,
})
export class RadioComponent implements OnInit {
  @Input({ required: true }) value!: string;
  @Input() label?: string;
  @Input() disabled = false;
  @Input() id?: string;

  readonly group = inject(RadioGroupComponent, { optional: true });

  fieldId = '';

  ngOnInit(): void {
    this.fieldId = this.id ?? nextFormFieldId('app-radio');
  }

  groupName(): string {
    return this.group?.resolvedName ?? '';
  }

  isChecked(): boolean {
    return this.group?.value() === this.value;
  }

  isDisabled(): boolean {
    return this.disabled || (this.group?.disabled() ?? false);
  }

  onChangeEvent(): void {
    if (this.isDisabled()) return;
    this.group?.select(this.value);
  }
}
