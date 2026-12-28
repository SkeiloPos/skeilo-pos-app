import { ChangeDetectionStrategy, Component, Input, OnInit, inject, signal } from '@angular/core';
import { ControlValueAccessor, NgControl } from '@angular/forms';
import { TextFieldModule } from '@angular/cdk/text-field';
import { nextFormFieldId } from '../form-field-id.util';

export type TextareaFieldSize = 'sm' | 'md' | 'lg';

const SIZE_CLASS: Record<TextareaFieldSize, string> = {
  sm: 'px-2.5 py-1.5 text-sm',
  md: 'px-3 py-2 text-sm',
  lg: 'px-3.5 py-2.5 text-[15px]',
};

/**
 * Área de texto reutilizable (HU-006a, specs/HU-006a/spec.md): mismo radio,
 * tipografía y estados que `app-input`. `autoResize` usa `CdkTextareaAutosize`
 * (ya dependencia del proyecto, `@angular/cdk`) en vez de reimplementar el
 * auto-ajuste de alto a mano.
 */
@Component({
  selector: 'app-textarea',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TextFieldModule],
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
        [id]="fieldId"
        [value]="value()"
        [placeholder]="placeholder"
        [rows]="rows"
        [readOnly]="readonly"
        [disabled]="disabled()"
        [attr.maxlength]="maxLength ?? null"
        [attr.aria-invalid]="invalid ? 'true' : null"
        [attr.aria-describedby]="describedBy()"
        [cdkTextareaAutosize]="autoResize"
        [cdkAutosizeMinRows]="autoResize ? rows : null"
        (input)="onInput($event)"
        (blur)="onTouched()"
        [class]="hostClass()"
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

  hostClass(): string {
    const base =
      'w-full border bg-[var(--color-surface-card)] text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:bg-[var(--color-surface-soft)] disabled:text-[var(--color-text-muted)] disabled:cursor-not-allowed';
    const border = this.invalid
      ? 'border-[var(--color-error)]'
      : 'border-[var(--color-border-strong)]';
    return `${base} ${SIZE_CLASS[this.size]} ${border}`;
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
