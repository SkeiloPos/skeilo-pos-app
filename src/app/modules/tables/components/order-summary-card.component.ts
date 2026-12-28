import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { Card } from 'primeng/card';
import { IconLucideComponent } from '../../../shared/atoms/icon-lucide/icon-lucide.component';
import { TagComponent, TagSeverity } from '../../../shared/atoms/tag/tag.component';

/**
 * Tarjeta reutilizable (spec 059, FR-005): mismo formato visual para una
 * mesa (`pos-tables-panel.component.ts`, extraído aquí sin cambios de
 * comportamiento) y para un pedido de Domicilio/Para llevar sin mesa. Es
 * puramente presentacional — no conoce `PosTerminalStore` ni de dónde viene
 * el dato, solo recibe props ya resueltos y emite `select` al hacer clic.
 *
 * Anatomía fija (rediseño visual, PrimeNG `p-card` + `app-tag`): header
 * (título + badge de ocupación, altura fija) → contenido (badges de
 * estado/pago/cocina agrupados, o mensaje vacío si la mesa no tiene
 * pedidos) → línea secundaria (productos · antigüedad) → footer anclado al
 * fondo (Total). El `<div>` de contenido es `flex-1` para que el footer
 * quede siempre en la misma posición sin importar cuánta información haya
 * arriba.
 *
 * Contenedor raíz: `p-card` en vez del `<button>` original -- se neutraliza
 * su padding propio (`--p-card-body-padding`/`-gap`, ver `@primeuix/styles/
 * card`) porque el padding real lo pone el `<div>` interno (mismo valor que
 * antes), y se le agregan los roles/eventos de un botón (`role="button"`,
 * `tabindex`, `(keydown.enter)`/`(keydown.space)`) para no perder clic ni
 * teclado al dejar de ser un elemento nativo interactivo.
 */
@Component({
  selector: 'app-order-summary-card',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Card, TagComponent, IconLucideComponent],
  // `contents`: el host no debe tener caja propia — el `p-card` de adentro
  // necesita ser hijo directo del contenedor CSS grid del padre para
  // convertirse él mismo en la celda de la grilla (mismo rol que tenía el
  // <button> inline antes de extraerlo a este componente, spec 059
  // Foundational). Sin esto, el host por defecto es `inline` y el grid del
  // padre no puede dimensionar la tarjeta como una celda propia.
  host: { class: 'contents' },
  template: `
    <p-card
      tabindex="0"
      role="button"
      [attr.aria-pressed]="selected"
      (click)="select.emit()"
      (keydown.enter)="select.emit()"
      (keydown.space)="$event.preventDefault(); select.emit()"
      class="block w-full h-full cursor-pointer rounded-[10px] sm:rounded-[12px] overflow-hidden transition-colors outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-[var(--terminal-color-primary)]"
      [style.background]="'var(--terminal-color-surface)'"
      [style.box-shadow]="'none'"
      [style.border-width]="'1px'"
      [style.border-style]="'solid'"
      [style.--p-card-body-padding]="'0'"
      [style.--p-card-body-gap]="'0'"
      [style.border-color]="selected ? 'var(--terminal-color-primary)' : 'var(--terminal-color-border)'"
    >
      <div class="h-full min-h-11 flex flex-col gap-1.5 sm:gap-2.5 p-2.5 sm:p-4">
        <!-- Header: altura fija (min-h), para que nunca cambie entre estados
             -- el badge de ocupación solo se ve sin una orden única en
             contexto (agregado de varias, o ninguna); con una orden única, su
             estado real ya se ve en el bloque de abajo y no hace falta
             repetirlo aquí (ver bloque de contenido). -->
        <div class="shrink-0 flex items-center justify-between gap-2 min-h-[22px] sm:min-h-[26px]">
          <b
            class="truncate text-[14px] sm:text-[18px]"
            style="font-family:Sora,ui-sans-serif,system-ui,sans-serif;color:var(--terminal-color-text-primary)"
            >{{ title }}</b
          >
          @if (!paymentStatusLabel) {
            <app-tag class="shrink-0" [label]="statusLabel" [severity]="statusSeverity" />
          }
        </div>

        <!-- Contenido: flex-1 para que el footer quede anclado al fondo sin
             importar cuánta información haya aquí arriba. -->
        <div class="flex-1 min-h-0 flex flex-col gap-1.5 sm:gap-2">
          @if (paymentStatusLabel) {
            <!-- spec 146 (FR-002/FR-008, A-150): con exactamente una orden, se
                 muestran sus dos ejes reales por separado y explícitos, en vez
                 de un único badge sintético -- consistente con la cabecera de
                 pos-order-panel.component.ts. Agrupados en una sección propia
                 (fondo sutil) para separarlos visualmente de los metadatos. -->
            <div
              class="flex flex-col gap-1 sm:gap-1.5 rounded-[8px] px-2 py-1.5 sm:px-2.5 sm:py-2"
              style="background:var(--terminal-color-surface-elevated)"
            >
              <div class="flex items-center gap-1 sm:gap-1.5 flex-wrap">
                <app-tag [label]="statusLabel" [severity]="statusSeverity" />
                <app-tag [label]="paymentStatusLabel" [severity]="paymentStatusSeverity!" />
                @if (kitchenStatusLabel) {
                  <!-- Spec 151 (ajuste post-implementación): estado del tablero
                       de cocina, visible solo con el módulo "cocina" activo. -->
                  <app-tag [label]="kitchenStatusLabel" [severity]="kitchenStatusSeverity!" />
                }
              </div>
              @if (attendedByLabel && attendedByValue) {
                <!-- A pedido del usuario: ícono de usuario en vez del texto
                     "Atendido por"/"Cliente" -- el atributo title conserva esa
                     distinción como texto accesible, sin mostrarla visualmente. -->
                <div
                  class="flex items-center gap-1.5 truncate text-[11px] sm:text-[12px]"
                  style="color:var(--terminal-color-text-secondary)"
                  [attr.title]="attendedByLabel"
                >
                  <app-lucide-icon name="user" [size]="12" style="color:var(--terminal-color-text-muted)" />
                  <span class="truncate">{{ attendedByValue }}</span>
                </div>
              }
              @if (channelLabel) {
                <!-- Jerarquía a pedido del usuario: ícono de caja/QR + etiqueta
                     corta ("Caja"/"Menú QR") en vez de la frase completa. -->
                <div
                  class="flex items-center gap-1.5 truncate text-[11px] sm:text-[12px]"
                  style="color:var(--terminal-color-text-muted)"
                >
                  <app-lucide-icon [name]="channelIcon ?? 'info'" [size]="12" />
                  <span class="truncate">{{ channelLabel }}</span>
                </div>
              }
            </div>
          } @else {
            <p class="text-[11px] sm:text-[13px]" style="color:var(--terminal-color-text-muted)">
              Sin pedidos activos
            </p>
          }

          <!-- Línea secundaria: siempre pegada al fondo del bloque de
               contenido (justo encima del footer), misma posición en todos
               los estados. Antigüedad con menor peso visual que el conteo de
               productos, sin perder legibilidad. -->
          <div
            class="mt-auto flex items-center justify-between gap-2 text-[11px] sm:text-[13px]"
            style="color:var(--terminal-color-text-secondary)"
          >
            <span class="truncate"
              >{{ secondaryLabel }} <span style="color:var(--terminal-color-text-muted)">· {{ elapsedLabel }}</span></span
            >
            @if (ordersCount && ordersCount > 1) {
              <span
                class="shrink-0 px-1.5 py-0.5 rounded-[6px] text-[10px] sm:text-[11px]"
                style="background:var(--terminal-color-surface-elevated);color:var(--terminal-color-text-secondary)"
              >{{ ordersCount }} pedidos</span>
            }
          </div>
        </div>

        <!-- Footer: anclado al fondo (ver flex-1 del contenido de arriba),
             misma posición y alineación en todos los estados. -->
        <div
          class="shrink-0 flex items-baseline justify-between pt-1.5 sm:pt-2.5 border-t"
          style="border-color:var(--terminal-color-border)"
        >
          <span
            class="text-[10px] sm:text-[13px] uppercase tracking-[.08em] font-semibold"
            style="color:var(--terminal-color-text-muted)"
          >Total</span>
          <b
            class="tabular-nums text-[15px] sm:text-[21px]"
            style="font-family:Sora,ui-sans-serif,system-ui,sans-serif"
            [style.color]="totalLabel === '—' ? 'var(--terminal-color-text-muted)' : 'var(--terminal-color-text-primary)'"
          >
            {{ totalLabel }}
          </b>
        </div>
      </div>
    </p-card>
  `,
})
export class OrderSummaryCardComponent {
  @Input({ required: true }) title!: string;
  @Input({ required: true }) statusLabel!: string;
  @Input({ required: true }) statusClass!: string;
  /** Severidad semántica equivalente a `statusClass`, para el badge
   *  `app-tag` del rediseño visual (mismo significado, otro vocabulario). */
  @Input({ required: true }) statusSeverity!: TagSeverity;
  @Input({ required: true }) secondaryLabel!: string;
  @Input({ required: true }) elapsedLabel!: string;
  @Input({ required: true }) totalLabel!: string;
  @Input() ordersCount?: number;
  @Input() selected = false;
  /** spec 146 (FR-002, A-150): presentes solo cuando la tarjeta representa
   *  una orden única (no un agregado de varias) — ver nota en el template. */
  @Input() paymentStatusLabel?: string;
  @Input() paymentStatusClass?: string;
  @Input() paymentStatusSeverity?: TagSeverity;
  /** Quién generó el pedido (mesero/cajero, o comensal si lo envió por QR) y
   *  canal de origen — ausentes si no aplica (p. ej. mesa con varias órdenes,
   *  o pedido histórico sin el dato). `attendedByLabel` es la etiqueta
   *  ("Atendido por" o "Cliente") y `attendedByValue` el nombre. */
  @Input() attendedByLabel?: string;
  @Input() attendedByValue?: string;
  @Input() channelLabel?: string;
  /** Ícono de `app-lucide-icon` para `channelLabel` (jerarquía ícono + texto
   *  corto: caja/menú QR/WhatsApp/API) -- `'info'` si no llega ninguno. */
  @Input() channelIcon?: string;
  /** Spec 151: estado del tablero de cocina (`SIN_PREPARAR`/`EN_PROGRESO`/
   *  `LISTO`), ya traducido -- ausente si el módulo "cocina" no está activo
   *  o la orden no tiene `kitchen_status`. */
  @Input() kitchenStatusLabel?: string;
  @Input() kitchenStatusClass?: string;
  @Input() kitchenStatusSeverity?: TagSeverity;

  @Output() select = new EventEmitter<void>();
}
