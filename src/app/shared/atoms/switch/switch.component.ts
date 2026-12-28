import { ChangeDetectionStrategy, Component, Input, OnInit, inject, signal } from '@angular/core';
import { ControlValueAccessor, NgControl } from '@angular/forms';
import { nextFormFieldId } from '../form-field-id.util';

/**
 * Interruptor reutilizable (HU-006b, specs/HU-006b/spec.md, R5/D3). Pista y
 * perilla usan `--radius-sm`, no la forma de píldora convencional de un
 * toggle — decisión explícita del usuario para no romper la regla de HU-006
 * de no usar radio de borde al 100% en ninguno de los 10 componentes.
 * `role="switch"` + `aria-checked`: no es un checkbox semántico (WCAG 2.2).
 *
 * `@Input() disabled` (HU-007, specs/HU-007/spec.md R10): además de
 * `setDisabledState` (CVA), admite deshabilitarse por `@Input()` plano para
 * consumirse fuera de un `FormControl`/`ngModel` con forms de por medio (ej.
 * un interruptor en una fila de tabla, accionado por clic directo contra un
 * servicio) — mismo criterio ya usado en `app-radio` (R4 de
 * `specs/HU-006b/spec.md`): un `@Input()` propio que se combina con el
 * estado externo, no lo reemplaza.
 */
@Component({
  selector: 'app-switch',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div>
      <label
        [for]="fieldId"
        class="inline-flex items-center gap-2 cursor-pointer select-none"
        [class.cursor-not-allowed]="isDisabled()"
      >
        <span
          class="relative inline-flex items-center w-9 h-5 border shrink-0 transition"
          [style.border-radius]="'var(--radius-sm)'"
          [class]="trackClass()"
        >
          <span
            class="absolute top-0.5 left-0.5 w-3.5 h-3.5 bg-[var(--color-on-primary)] transition-transform"
            [style.border-radius]="'var(--radius-sm)'"
            [class.translate-x-4]="checked()"
          ></span>
        </span>
        <input
          [id]="fieldId"
          type="checkbox"
          role="switch"
          class="sr-only"
          [checked]="checked()"
          [attr.aria-checked]="checked()"
          [disabled]="isDisabled()"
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
export class SwitchComponent implements ControlValueAccessor, OnInit {
  @Input() label?: string;
  @Input() invalid = false;
  @Input() errorMessage?: string;
  @Input() id?: string;
  @Input() disabled = false;

  readonly checked = signal(false);
  private readonly cvaDisabled = signal(false);

  fieldId = '';
  messageId = '';

  private onChange: (value: boolean) => void = () => {};
  onTouched: () => void = () => {};

  constructor() {
    const ngControl = inject(NgControl, { self: true, optional: true });
    if (ngControl) ngControl.valueAccessor = this;
  }

  ngOnInit(): void {
    this.fieldId = this.id ?? nextFormFieldId('app-switch');
    this.messageId = `${this.fieldId}-message`;
  }

  describedBy(): string | null {
    return this.errorMessage ? this.messageId : null;
  }

  trackClass(): string {
    const border = this.invalid
      ? 'border-[var(--color-error)]'
      : 'border-[var(--color-border-strong)]';
    const fill = this.checked() ? 'bg-[var(--color-primary)]' : 'bg-[var(--color-surface-soft)]';
    const disabledClass = this.isDisabled() ? 'opacity-60' : '';
    return `${border} ${fill} ${disabledClass}`;
  }

  isDisabled(): boolean {
    return this.disabled || this.cvaDisabled();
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
    this.cvaDisabled.set(isDisabled);
  }
}
