import { ChangeDetectionStrategy, Component, Input, OnInit, inject, signal } from '@angular/core';
import { ControlValueAccessor, FormsModule, NgControl } from '@angular/forms';
import { ToggleSwitch } from 'primeng/toggleswitch';
import { nextFormFieldId } from '../form-field-id.util';

/**
 * Interruptor reutilizable (HU-006b, specs/HU-006b/spec.md). Usa
 * `<p-toggleswitch>` de PrimeNG internamente (mismo criterio que
 * `app-button`/`pButton` y `app-input`/`pInputText`), en vez de la pista y
 * perilla hechas a mano con `<span>` — misma API pública (`label`, `invalid`,
 * `errorMessage`, `id`, `disabled`, `ControlValueAccessor<boolean>`), así
 * ningún consumidor existente cambia. `<p-toggleswitch>` ya trae su propio
 * `<input role="switch">` con `aria-checked` (WCAG 2.2), así que no hace
 * falta reimplementarlo.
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
  imports: [FormsModule, ToggleSwitch],
  template: `
    <div>
      <label
        [for]="fieldId"
        class="inline-flex items-center gap-2 cursor-pointer select-none"
        [class.cursor-not-allowed]="isDisabled()"
      >
        <p-toggleswitch
          [inputId]="fieldId"
          [ngModel]="checked()"
          (ngModelChange)="onToggleChange($event)"
          [disabled]="isDisabled()"
          [invalid]="invalid"
          [attr.aria-describedby]="describedBy()"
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

  isDisabled(): boolean {
    return this.disabled || this.cvaDisabled();
  }

  onToggleChange(value: boolean): void {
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
