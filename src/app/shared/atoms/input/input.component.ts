import { ChangeDetectionStrategy, Component, Input, OnInit, inject, signal } from '@angular/core';
import { ControlValueAccessor, NgControl } from '@angular/forms';
import { nextFormFieldId } from '../form-field-id.util';

export type InputFieldSize = 'sm' | 'md' | 'lg';
export type InputFieldType = 'text' | 'number' | 'email';

const SIZE_CLASS: Record<InputFieldSize, string> = {
  sm: 'h-8 px-2.5 text-sm',
  md: 'h-10 px-3 text-sm',
  lg: 'h-12 px-3.5 text-[15px]',
};

/**
 * Campo de texto reutilizable (HU-006a, specs/HU-006a/spec.md): no reimplementa
 * `type="password"` (sigue siendo `app-password-input`, HU-005d) ni el formateo
 * de montos (`app-money-input`). Mismo radio moderado que `app-button`
 * (`--radius-md`, R1) y mismo patrón de `ControlValueAccessor` ya usado por
 * `password-input`/`money-input` (sin `NG_VALUE_ACCESSOR`, `inject(NgControl)`).
 */
@Component({
  selector: 'app-input',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div>
      @if (label) {
        <label
          [for]="fieldId"
          class="block mb-1 text-sm font-medium text-[var(--color-text-secondary)]"
        >
          {{ label }}
        </label>
      }
      <input
        [id]="fieldId"
        [type]="type"
        [value]="value()"
        [placeholder]="placeholder"
        [readOnly]="readonly"
        [disabled]="disabled()"
        [attr.aria-invalid]="invalid ? 'true' : null"
        [attr.aria-describedby]="describedBy()"
        [autofocus]="autofocus"
        (input)="onInput($event)"
        (blur)="onTouched()"
        [class]="hostClass()"
        [style.border-radius]="'var(--radius-md)'"
      />
      @if (errorMessage) {
        <p [id]="messageId" class="mt-1 text-sm text-[var(--color-error)]">{{ errorMessage }}</p>
      } @else if (helperText) {
        <p [id]="messageId" class="mt-1 text-sm text-[var(--color-text-muted)]">{{ helperText }}</p>
      }
    </div>
  `,
})
export class InputComponent implements ControlValueAccessor, OnInit {
  @Input() type: InputFieldType = 'text';
  @Input() label?: string;
  @Input() placeholder = '';
  @Input() id?: string;
  @Input() helperText?: string;
  @Input() errorMessage?: string;
  @Input() invalid = false;
  @Input() readonly = false;
  @Input() autofocus = false;
  @Input() size: InputFieldSize = 'md';

  readonly value = signal('');
  readonly disabled = signal(false);

  // Se resuelven en ngOnInit, no como inicializador de campo: @Input() `id`
  // todavía no está asignado durante la construcción del componente.
  fieldId = '';
  messageId = '';

  private onChange: (value: string) => void = () => {};
  onTouched: () => void = () => {};

  constructor() {
    const ngControl = inject(NgControl, { self: true, optional: true });
    if (ngControl) ngControl.valueAccessor = this;
  }

  ngOnInit(): void {
    this.fieldId = this.id ?? nextFormFieldId('app-input');
    this.messageId = `${this.fieldId}-message`;
  }

  describedBy(): string | null {
    return this.errorMessage || this.helperText ? this.messageId : null;
  }

  hostClass(): string {
    const base =
      'w-full border bg-[var(--color-surface-card)] text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:bg-[var(--color-surface-soft)] disabled:text-[var(--color-text-muted)] disabled:cursor-not-allowed';
    const border = this.invalid
      ? 'border-[var(--color-error)]'
      : 'border-[var(--color-border-strong)]';
    return `${base} ${SIZE_CLASS[this.size]} ${border}`;
  }

  onInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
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
