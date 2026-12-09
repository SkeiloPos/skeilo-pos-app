import { ChangeDetectionStrategy, Component, Input, inject, signal } from '@angular/core';
import { ControlValueAccessor, NgControl } from '@angular/forms';
import { IconMiComponent } from '../icon-mi/icon-mi.component';

/**
 * Campo de búsqueda de una sola línea (HU-006b, specs/HU-006b/spec.md, R8) —
 * no es un desplegable (para eso, `app-select`/`searchable-select`): filtra
 * listas ya visibles en pantalla. Sin `label`/`helperText`/`errorMessage`: un
 * campo de búsqueda no se valida (ver spec, Fuera de alcance). El botón "✕"
 * solo aparece con texto (mismo criterio que el contador de `app-textarea`
 * en HU-006a: condicionado a un estado, sin un toggle aparte).
 */
@Component({
  selector: 'app-search-field',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block relative' },
  imports: [IconMiComponent],
  template: `
    <app-mi-icon name="search" [size]="16" class="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)] pointer-events-none" />
    <input
      type="search"
      [value]="value()"
      [placeholder]="placeholder"
      [disabled]="disabled()"
      [attr.aria-label]="ariaLabel"
      (input)="onInput($event)"
      (blur)="onTouched()"
      class="w-full h-10 pl-9 pr-9 text-sm border bg-[var(--color-surface-card)] text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] border-[var(--color-border-strong)] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:bg-[var(--color-surface-soft)] disabled:text-[var(--color-text-muted)] disabled:cursor-not-allowed"
      [style.border-radius]="'var(--radius-md)'"
    />
    @if (value()) {
      <button
        type="button"
        (click)="clear()"
        aria-label="Limpiar búsqueda"
        class="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]"
      >
        <app-mi-icon name="close" [size]="16" />
      </button>
    }
  `,
})
export class SearchFieldComponent implements ControlValueAccessor {
  @Input() placeholder = 'Buscar…';
  @Input() ariaLabel = 'Buscar';

  readonly value = signal('');
  readonly disabled = signal(false);

  private onChange: (value: string) => void = () => {};
  onTouched: () => void = () => {};

  constructor() {
    const ngControl = inject(NgControl, { self: true, optional: true });
    if (ngControl) ngControl.valueAccessor = this;
  }

  onInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.value.set(value);
    this.onChange(value);
  }

  clear(): void {
    this.value.set('');
    this.onChange('');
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
