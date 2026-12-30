import { ChangeDetectionStrategy, Component, Input, OnInit, inject, signal } from '@angular/core';
import { ControlValueAccessor, NgControl } from '@angular/forms';
import { InputText } from 'primeng/inputtext';
import { nextFormFieldId } from '../form-field-id.util';

export type InputFieldSize = 'sm' | 'md' | 'lg';
export type InputFieldType = 'text' | 'number' | 'email';

/** Tamaño de PrimeNG (`pInputText`); `md` es el default de la librería, sin prop. */
const PRIME_SIZE: Record<InputFieldSize, 'small' | 'large' | undefined> = {
  sm: 'small',
  md: undefined,
  lg: 'large',
};

/** `lg` usa un texto algo mayor que `small`/default, que PrimeNG no distingue por tamaño de fuente. */
const SIZE_TEXT_CLASS: Record<InputFieldSize, string> = {
  sm: 'text-sm',
  md: 'text-sm',
  lg: 'text-[15px]',
};

/**
 * Campo de texto reutilizable (HU-006a, specs/HU-006a/spec.md). Usa la
 * directiva `pInputText` de PrimeNG (preset Lara + color de marca,
 * `core/primeng/app-theme-preset.ts`) para fondo/borde/estado inválido, en vez
 * de clases Tailwind a mano — misma API pública (`label`, `placeholder`,
 * `size`, `invalid`, `errorMessage`, `helperText`, `ControlValueAccessor`),
 * así ningún consumidor existente cambia (mismo criterio que `app-button`
 * sobre `pButton`).
 *
 * No reimplementa `type="password"` (sigue siendo `app-password-input`,
 * HU-005d) ni el formateo de montos (`app-money-input`).
 *
 * Radio moderado del sistema (`--radius-md`, R1) y el anillo de foco
 * `indigo-500` (R7, misma convención que `app-button`/`password-input`/
 * `money-input`) se mantienen explícitos: no se delega al foco por defecto de
 * PrimeNG.
 */
@Component({
  selector: 'app-input',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [InputText],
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
        pInputText
        [pSize]="primeSize()"
        [invalid]="invalid"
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

  primeSize(): 'small' | 'large' | undefined {
    return PRIME_SIZE[this.size];
  }

  hostClass(): string {
    return `w-full focus-visible:ring-2 focus-visible:ring-indigo-500 ${SIZE_TEXT_CLASS[this.size]}`;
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
