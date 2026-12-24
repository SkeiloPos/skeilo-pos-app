import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { IconMiComponent } from '../icon-mi/icon-mi.component';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
export type ButtonSize = 'sm' | 'md' | 'lg';

const SIZE_CLASS: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-[13px] gap-1.5',
  md: 'h-10 px-4 text-sm gap-2',
  lg: 'h-12 px-5 text-[15px] gap-2.5',
};

const ICON_SIZE: Record<ButtonSize, number> = { sm: 16, md: 18, lg: 20 };

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary:
    'text-white bg-[var(--color-primary)] hover:bg-[var(--color-primary-active)] active:bg-[var(--color-primary-active)] border border-transparent',
  secondary:
    'bg-[var(--color-surface-card)] text-[var(--color-text-secondary)] border border-[var(--color-border-strong)] hover:bg-[var(--color-surface-soft)]',
  ghost:
    'bg-transparent text-[var(--color-text-secondary)] border border-transparent hover:bg-[var(--color-overlay-hover)]',
  danger:
    'text-white bg-[var(--color-error)] hover:bg-[var(--color-error-active)] active:bg-[var(--color-error-active)] border border-transparent',
  success:
    'text-white bg-green-600 hover:bg-green-700 active:bg-green-700 border border-transparent',
};

/**
 * Botón reutilizable (HU-006a, specs/HU-006a/spec.md): variantes, tamaños,
 * ícono opcional y estado de carga, con el radio moderado del sistema
 * (`--radius-md`, R1 de la spec) — nunca `rounded-full`/`9999px`.
 *
 * Sin adoptar todavía en ninguna pantalla existente (fuera de alcance de
 * HU-006a); es solo la biblioteca.
 */
@Component({
  selector: 'app-button',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconMiComponent],
  template: `
    <button
      [type]="type"
      [disabled]="disabled || loading"
      (click)="onClick($event)"
      [class]="hostClass()"
      [style.border-radius]="'var(--radius-md)'"
    >
      @if (loading) {
        <span class="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
              aria-hidden="true"></span>
      } @else if (icon) {
        <app-mi-icon [name]="icon" [size]="iconSize()" />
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
  @Input() iconTrailing?: string;
  @Input() loading = false;
  @Input() disabled = false;
  @Input() fullWidth = false;

  /** Además del `(click)` nativo del host, para que un consumidor no deba
   *  hacer `#btn` + `(click)="$event stopPropagation()"` para distinguir un
   *  clic real de uno disparado mientras `disabled`/`loading` (el navegador
   *  ya no emite el evento nativo en ese caso, esto solo documenta la
   *  intención del lado del componente). */
  @Output() readonly clicked = new EventEmitter<MouseEvent>();

  iconSize(): number {
    return ICON_SIZE[this.size];
  }

  hostClass(): string {
    const base = 'inline-flex items-center justify-center font-semibold transition-colors disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500';
    const width = this.fullWidth ? 'w-full' : '';
    return `${base} ${SIZE_CLASS[this.size]} ${VARIANT_CLASS[this.variant]} ${width}`;
  }

  onClick(event: MouseEvent): void {
    this.clicked.emit(event);
  }
}
