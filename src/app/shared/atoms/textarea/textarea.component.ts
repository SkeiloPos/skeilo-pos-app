import { ChangeDetectionStrategy, Component, Input, OnInit, inject, signal } from '@angular/core';
import { ControlValueAccessor, NgControl } from '@angular/forms';
import { Textarea } from 'primeng/textarea';
import { nextFormFieldId } from '../form-field-id.util';

export type TextareaFieldSize = 'sm' | 'md' | 'lg';

const PRIME_SIZE: Record<TextareaFieldSize, 'small' | 'large' | undefined> = {
  sm: 'small',
  md: undefined,
  lg: 'large',
};

/**
 * Área de texto reutilizable (HU-006a, specs/HU-006a/spec.md): por dentro usa
 * la directiva `pTextarea` de PrimeNG (mismo criterio que `app-input` con
 * `pInputText`), que ya trae su propio `autoResize`.
 */
@Component({
  selector: 'app-textarea',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Textarea],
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
      <textarea
        pTextarea
        [id]="fieldId"
        [value]="value()"
        [placeholder]="placeholder"
        [rows]="rows"
        [readOnly]="readonly"
        [disabled]="disabled()"
        [attr.maxlength]="maxLength ?? null"
        [attr.aria-invalid]="invalid ? 'true' : null"
        [attr.aria-describedby]="describedBy()"
        [autoResize]="autoResize"
        [pSize]="primeSize()!"
        [invalid]="invalid"
        (input)="onInput($event)"
        (blur)="onTouched()"
        class="w-full"
        [style.border-radius]="'var(--radius-md)'"
      ></textarea>
      <div class="mt-1 flex items-start justify-between gap-2">
        @if (errorMessage) {
          <p [id]="messageId" class="text-sm text-[var(--color-error)]">{{ errorMessage }}</p>
        } @else if (helperText) {
          <p [id]="messageId" class="text-sm text-[var(--color-text-muted)]">{{ helperText }}</p>
        } @else {
          <span></span>
        }
        @if (maxLength) {
          <span class="shrink-0 text-[12px] text-[var(--color-text-muted)]"
            >{{ value().length }}/{{ maxLength }}</span
          >
        }
      </div>
    </div>
  `,
})
export class TextareaComponent implements ControlValueAccessor, OnInit {
  @Input() label?: string;
  @Input() placeholder = '';
  @Input() id?: string;
  @Input() rows = 3;
  @Input() autoResize = false;
  @Input() maxLength?: number;
  @Input() helperText?: string;
  @Input() errorMessage?: string;
  @Input() invalid = false;
  @Input() readonly = false;
  @Input() size: TextareaFieldSize = 'md';

  readonly value = signal('');
  readonly disabled = signal(false);

  fieldId = '';
  messageId = '';

  private onChange: (value: string) => void = () => {};
  onTouched: () => void = () => {};

  constructor() {
    const ngControl = inject(NgControl, { self: true, optional: true });
    if (ngControl) ngControl.valueAccessor = this;
  }

  ngOnInit(): void {
    this.fieldId = this.id ?? nextFormFieldId('app-textarea');
    this.messageId = `${this.fieldId}-message`;
  }

  describedBy(): string | null {
    return this.errorMessage || this.helperText ? this.messageId : null;
  }

  primeSize(): 'small' | 'large' | undefined {
    return PRIME_SIZE[this.size];
  }

  onInput(event: Event): void {
    const value = (event.target as HTMLTextAreaElement).value;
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
