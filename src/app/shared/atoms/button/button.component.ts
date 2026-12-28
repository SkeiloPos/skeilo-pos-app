import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { ButtonDirective, ButtonSeverity } from 'primeng/button';
import { IconMiComponent } from '../icon-mi/icon-mi.component';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success' | 'neutral';
export type ButtonSize = 'sm' | 'md' | 'lg';

const SIZE_CLASS: Record<ButtonSize, string> = {
  sm: 'text-sm gap-1.5',
  md: 'text-sm gap-2',
  lg: 'text-[15px] gap-2.5',
};

const ICON_SIZE: Record<ButtonSize, number> = { sm: 16, md: 18, lg: 20 };

/** Tamaño de PrimeNG (`pButton`); `md` es el default de la librería, sin prop. */
const PRIME_SIZE: Record<ButtonSize, 'small' | 'large' | undefined> = {
  sm: 'small',
  md: undefined,
  lg: 'large',
};

const VARIANT_SEVERITY: Record<ButtonVariant, ButtonSeverity> = {
  primary: 'primary',
  secondary: 'secondary',
  ghost: 'secondary',
  danger: 'danger',
  success: 'success',
  neutral: 'contrast',
};

/**
 * Botón reutilizable (HU-006a, specs/HU-006a/spec.md). Desde HU-011 usa la
 * directiva `pButton` de PrimeNG (preset Lara + color de marca,
 * `core/primeng/app-theme-preset.ts`) para variantes/tamaños/estados, en vez
 * de clases Tailwind a mano — misma API pública (`variant`, `size`, `icon`,
 * `iconTrailing`, `loading`, `disabled`, `fullWidth`), así ningún consumidor
 * existente cambia. Se usa la directiva (no `<p-button>`) porque se
 * conservan el `<button>` nativo, el spinner propio y los 2 íconos
 * (líder/trasero) vía `app-mi-icon` + `<ng-content>`, que `<p-button>` no
 * soporta a la vez (un solo `icon`/`iconPos`).
 *
 * Radio moderado del sistema (`--radius-md`, R1 de la spec) y el anillo de
 * foco `indigo-500` (R7, misma convención que `money-input`/`password-input`)
 * se mantienen explícitos: no se delega al foco por defecto de PrimeNG, para
 * no romper la consistencia ya establecida entre átomos.
 */
@Component({
  selector: 'app-button',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconMiComponent, ButtonDirective],
  template: `
    <button
      pButton
      [type]="type"
      [severity]="severity()"
      [outlined]="variant === 'secondary'"
      [text]="variant === 'ghost'"
      [size]="primeSize()"
      [disabled]="disabled || loading"
      [attr.aria-label]="ariaLabel"
      [attr.title]="ariaLabel"
      (click)="onClick($event)"
      [class]="hostClass()"
      [style.border-radius]="'var(--radius-md)'"
    >
      @if (loading) {
        <span
          class="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
          aria-hidden="true"
        ></span>
      } @else if (icon) {
        <app-mi-icon [name]="icon" [size]="iconSize()" [class]="iconClass" />
      }
      <ng-content />
      @if (!loading && iconTrailing) {
        <app-mi-icon [name]="iconTrailing" [size]="iconSize()" />
      }
    </button>
  `,
})
export class ButtonComponent {
  @Input() variant: ButtonVariant = 'primary';
  @Input() size: ButtonSize = 'md';
  @Input() type: 'button' | 'submit' = 'button';
  @Input() icon?: string;
  /** Clase Tailwind para teñir el ícono líder sin cambiar el color del botón
   *  (p. ej. un acento ámbar sobre un botón "secondary" neutro, para marcar
   *  un estado sin volver al semáforo rojo/verde). */
  @Input() iconClass = '';
  @Input() iconTrailing?: string;
  @Input() loading = false;
  @Input() disabled = false;
  @Input() fullWidth = false;
  /** HU-011 (R3): nombre accesible para botones sin texto visible (ícono-solo). */
  @Input() ariaLabel?: string;

  /** Además del `(click)` nativo del host, para que un consumidor no deba
   *  hacer `#btn` + `(click)="$event stopPropagation()"` para distinguir un
   *  clic real de uno disparado mientras `disabled`/`loading` (el navegador
   *  ya no emite el evento nativo en ese caso, esto solo documenta la
   *  intención del lado del componente). */
  @Output() readonly clicked = new EventEmitter<MouseEvent>();

  iconSize(): number {
    return ICON_SIZE[this.size];
  }

  severity(): ButtonSeverity {
    return VARIANT_SEVERITY[this.variant];
  }

  primeSize(): 'small' | 'large' | undefined {
    return PRIME_SIZE[this.size];
  }

  hostClass(): string {
    const base =
      'inline-flex items-center justify-center font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500';
    const width = this.fullWidth ? 'w-full' : '';
    return `${base} ${SIZE_CLASS[this.size]} ${width}`;
  }

  onClick(event: MouseEvent): void {
    this.clicked.emit(event);
  }
}
