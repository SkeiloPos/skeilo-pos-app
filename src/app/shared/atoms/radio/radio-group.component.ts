import { ChangeDetectionStrategy, Component, Input, inject, signal } from '@angular/core';
import { ControlValueAccessor, NgControl } from '@angular/forms';
import { nextFormFieldId } from '../form-field-id.util';

/**
 * Contenedor de un grupo de `app-radio` (HU-006b, specs/HU-006b/spec.md, R4/D2).
 * Implementa `ControlValueAccessor<string>` para el valor seleccionado; cada
 * `app-radio` hijo se inyecta este componente (`inject(RadioGroupComponent,
 * { optional: true })`) y comparte su `name` nativo — así ↑/↓ navegan entre
 * opciones gratis, sin reimplementar teclado a mano.
 */
@Component({
  selector: 'app-radio-group',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'radiogroup' },
  template: `<ng-content></ng-content>`,
})
export class RadioGroupComponent implements ControlValueAccessor {
  @Input() name?: string;

  readonly value = signal<string | null>(null);
  readonly disabled = signal(false);

  // Memoizado en el primer acceso, no en ngOnInit: un `app-radio` hijo
  // proyectado puede leerlo antes de que corra el ngOnInit del grupo. El
  // @Input() `name` ya está asignado para entonces (Angular lo fija antes de
  // crear las vistas hijas), así que un getter perezoso es seguro.
  private _resolvedName: string | null = null;
  get resolvedName(): string {
    if (this._resolvedName === null) {
      this._resolvedName = this.name ?? nextFormFieldId('app-radio-group');
    }
    return this._resolvedName;
  }

  private onChange: (value: string) => void = () => {};
  onTouched: () => void = () => {};

  constructor() {
    const ngControl = inject(NgControl, { self: true, optional: true });
    if (ngControl) ngControl.valueAccessor = this;
  }

  select(v: string): void {
    if (this.disabled()) return;
    this.value.set(v);
    this.onChange(v);
    this.onTouched();
  }

  // ── ControlValueAccessor ───────────────────────────────────────────────────
  writeValue(value: string | null): void {
    this.value.set(value ?? null);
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
