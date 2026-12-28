import { ChangeDetectionStrategy, Component, Input, inject, signal } from '@angular/core';
import { ControlValueAccessor, FormsModule, NgControl } from '@angular/forms';
import { Select } from 'primeng/select';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export type SelectFieldSize = 'sm' | 'md' | 'lg';

const PRIME_SIZE: Record<SelectFieldSize, 'small' | 'large' | undefined> = {
  sm: 'small',
  md: undefined,
  lg: 'large',
};

/**
 * Selector desplegable desnudo, sin `<label>` (HU-006b, specs/HU-006b/spec.md,
 * R6/D1) — para esa versión ver `app-select-field`. Envuelve `p-select` de
 * PrimeNG (overlay, teclado y estilos los resuelve PrimeNG), con la misma API
 * pública que antes para no tocar a sus consumidores.
 */
@Component({
  selector: 'app-select',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  imports: [Select, FormsModule],
  template: `
    <p-select
      styleClass="w-full"
      appendTo="self"
      [options]="options"
      optionLabel="label"
      optionValue="value"
      optionDisabled="disabled"
      [placeholder]="placeholder"
      [invalid]="invalid"
      [disabled]="disabled()"
      [size]="primeSize()"
      [ngModel]="value()"
      (ngModelChange)="onSelect($event)"
      (onBlur)="onTouched()"
    />
  `,
})
export class SelectComponent implements ControlValueAccessor {
  @Input() options: SelectOption[] = [];
  @Input() placeholder = 'Seleccionar…';
  @Input() invalid = false;
  @Input() size: SelectFieldSize = 'md';

  readonly value = signal('');
  readonly disabled = signal(false);

  private onChange: (value: string) => void = () => {};
  onTouched: () => void = () => {};

  constructor() {
    const ngControl = inject(NgControl, { self: true, optional: true });
    if (ngControl) ngControl.valueAccessor = this;
  }

  primeSize(): 'small' | 'large' | undefined {
    return PRIME_SIZE[this.size];
  }

  onSelect(value: string): void {
    this.value.set(value);
    this.onChange(value);
  }

  // ── ControlValueAccessor ───────────────────────────────────────────────────
  writeValue(value: string | null): void {
    this.value.set(value ?? '');
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled.set(isDisabled);
  }
}
