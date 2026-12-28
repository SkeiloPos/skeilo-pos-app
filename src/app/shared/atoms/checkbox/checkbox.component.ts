import { ChangeDetectionStrategy, Component, Input, OnInit, inject, signal } from '@angular/core';
import { ControlValueAccessor, NgControl } from '@angular/forms';
import { IconMiComponent } from '../icon-mi/icon-mi.component';
import { nextFormFieldId } from '../form-field-id.util';

/**
 * Casilla reutilizable (HU-006b, specs/HU-006b/spec.md). Mismo patrón de
 * `ControlValueAccessor` que `app-input` (HU-006a): sin `NG_VALUE_ACCESSOR`,
 * `inject(NgControl)`. `indeterminate` es independiente del valor real del
 * CVA (R3) — un consumidor puede forzar el estado visual intermedio ("algunos
 * seleccionados") sin que afecte `checked`.
 */
@Component({
  selector: 'app-checkbox',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconMiComponent],
  template: `
    <div>
      <label
        [for]="fieldId"
        class="inline-flex items-center gap-2 cursor-pointer select-none"
        [class.cursor-not-allowed]="disabled()"
      >
        <span
          class="relative inline-flex items-center justify-center w-5 h-5 border shrink-0 transition"
          [style.border-radius]="'var(--radius-sm)'"
          [class]="boxClass()"
        >
          @if (indeterminate) {
            <app-mi-icon name="remove" [size]="14" class="text-[var(--color-on-primary)]" />
          } @else if (checked()) {
            <app-mi-icon name="check" [size]="14" class="text-[var(--color-on-primary)]" />
          }
        </span>
        <input
          [id]="fieldId"
          type="checkbox"
          class="sr-only"
          [checked]="checked()"
          [disabled]="disabled()"
          [attr.aria-invalid]="invalid ? 'true' : null"
          [attr.aria-describedby]="describedBy()"
          (change)="onChangeEvent($event)"
          (blur)="onTouched()"
        />
        @if (label) {
          <span class="text-sm text-[var(--color-text-primary)]">{{ label }}</span>
        }
      </label>
      @if (errorMessage) {
        <p [id]="messageId" class="mt-1 text-sm text-[var(--color-error)]">{{ errorMessage }}</p>
      }
    </div>
  `,
})
export class CheckboxComponent implements ControlValueAccessor, OnInit {
  @Input() label?: string;
  @Input() indeterminate = false;
  @Input() invalid = false;
  @Input() errorMessage?: string;
  @Input() id?: string;

  readonly checked = signal(false);
  readonly disabled = signal(false);

  fieldId = '';
  messageId = '';

  private onChange: (value: boolean) => void = () => {};
  onTouched: () => void = () => {};

  constructor() {
    const ngControl = inject(NgControl, { self: true, optional: true });
    if (ngControl) ngControl.valueAccessor = this;
  }

  ngOnInit(): void {
    this.fieldId = this.id ?? nextFormFieldId('app-checkbox');
    this.messageId = `${this.fieldId}-message`;
  }

  describedBy(): string | null {
    return this.errorMessage ? this.messageId : null;
  }

  boxClass(): string {
    const border = this.invalid
      ? 'border-[var(--color-error)]'
      : 'border-[var(--color-border-strong)]';
    const fill =
      this.checked() || this.indeterminate
        ? 'bg-[var(--color-primary)] border-[var(--color-primary)]'
        : 'bg-[var(--color-surface-card)]';
    const disabledClass = this.disabled() ? 'opacity-60' : '';
    return `${border} ${fill} ${disabledClass}`;
  }

  onChangeEvent(event: Event): void {
    const value = (event.target as HTMLInputElement).checked;
    this.checked.set(value);
    this.onChange(value);
  }

  // ── ControlValueAccessor ───────────────────────────────────────────────────
  writeValue(value: boolean | null): void {
    this.checked.set(!!value);
  }

  registerOnChange(fn: (value: boolean) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled.set(isDisabled);
  }
}
