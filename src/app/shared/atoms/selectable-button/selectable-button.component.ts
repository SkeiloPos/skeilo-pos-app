import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { IconMiComponent } from '../icon-mi/icon-mi.component';

/**
 * Segmento de un grupo "tipo tabs" (misma pista `bg-surface-soft` + `p-1`
 * que ya usaba el selector "Mesa/Para llevar/Domicilio" de
 * `manual-order-page.component.ts`): reposo transparente, acento activo
 * tarjeta blanca + sombra + texto/ícono violeta -- rediseño a pedido del
 * usuario (antes era un chip con borde propio por botón, ver captura).
 *
 * Usa los tokens base `--color-*` (no `--terminal-color-*`): a diferencia
 * de los chips anteriores, este componente también se usa en
 * `cash-movement-modal.component.ts` (Caja), que no vive dentro de
 * `.terminal-theme` -- los tokens base sí cascada correctamente ahí porque
 * `.panel-theme[data-theme='dark']` (el shell que sí envuelve a Caja) los
 * redeclara directamente (`src/styles/tokens.css`), mientras que
 * `--terminal-color-*` solo existe dentro de `.terminal-theme`.
 *
 * El fondo activo es `--color-surface-card`, no `--color-surface` (reporte
 * del usuario: en oscuro el segmento activo no se distinguía de la pista):
 * en oscuro `--color-surface` y `--color-surface-soft` (el fondo de la
 * pista) son el MISMO valor (#111827, `tokens.css`), así que el activo se
 * fundía con su propio contenedor. `--color-surface-card` (#1e293b) sí
 * contrasta contra la pista en oscuro, y en claro vale lo mismo que
 * `--color-surface` (#fff) -- no cambia nada ahí.
 */
@Component({
  selector: 'app-selectable-button',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconMiComponent],
  template: `
    <button
      type="button"
      (click)="selected.emit()"
      [disabled]="disabled"
      [attr.aria-pressed]="active"
      [attr.data-testid]="testId"
      [attr.data-value]="value"
      class="shrink-0 min-h-10 px-3.5 py-2 rounded-[7px] text-[14px] flex items-center justify-center gap-1.5 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
      [class]="active ? 'font-semibold' : 'font-medium'"
      [style]="
        active
          ? 'background:var(--color-surface-card,#fff);color:var(--color-primary-text,#6d28d9);box-shadow:0 1px 2px rgba(15,23,42,.08)'
          : 'background:transparent;color:var(--color-text-secondary,#334155)'
      "
    >
      @if (icon) {
        <app-mi-icon [name]="icon" [size]="16" />
      }
      <ng-content />
    </button>
  `,
})
export class SelectableButtonComponent {
  @Input() active = false;
  @Input() disabled = false;
  /** Se expone como `data-value`, útil para ubicar el botón en tests. */
  @Input() value: string | null = null;
  /** `data-testid`: el mismo para todos los botones de un mismo grupo, se
   *  distingue por `value`/contenido. */
  @Input() testId: string | null = null;
  /** Nombre de `app-mi-icon` (`ICON_CATALOG`), opcional -- sin ícono si no
   *  se pasa (compatibilidad con cualquier otro uso futuro del chip). */
  @Input() icon: string | null = null;
  @Output() selected = new EventEmitter<void>();
}
