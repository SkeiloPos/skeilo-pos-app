import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { Tag } from 'primeng/tag';

export type TagSeverity = 'success' | 'secondary' | 'info' | 'warn' | 'danger' | 'contrast';

/**
 * Etiqueta de estado reutilizable (p. ej. "Activo"/"Inactivo"/"Agotado" en la
 * Carta del menú), construida sobre `p-tag` de PrimeNG -- mismo criterio que
 * `app-button` sobre `pButton`: una API propia y estable (`label`, `severity`,
 * `rounded`) en vez de que cada pantalla arme su propio `<span>` con clases
 * Tailwind a mano.
 */
@Component({
  selector: 'app-tag',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Tag],
  host: { class: 'inline-flex' },
  template: `<p-tag [value]="displayLabel" [severity]="severity" />`,
})
export class TagComponent {
  @Input({ required: true }) label = '';
  @Input() severity: TagSeverity = 'secondary';

  /** Normaliza el texto a mayúscula inicial (p. ej. "NO PAGADO" / "entregado" -> "No pagado" / "entregado") para que todas las etiquetas se vean consistentes sin importar cómo llega el texto desde el origen. */
  get displayLabel(): string {
    const normalized = this.label.toLowerCase();
    return normalized.charAt(0).toUpperCase() + normalized.slice(1);
  }
}
