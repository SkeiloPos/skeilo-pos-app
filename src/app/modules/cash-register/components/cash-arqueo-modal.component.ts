import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CashSessionStore } from '../services/cash-session.store';
import { ButtonComponent } from '../../../shared/atoms/button/button.component';
import { ActiveOrderSummary } from '../../dashboard/interfaces/shift-reports.interface';
import { orderTypeLabel } from '../../orders/order-status.util';
import { TenantDatePipe } from '../../../shared/pipes/tenant-date.pipe';

/**
 * Modal de arqueo: conteo de efectivo por denominación (filas del catálogo del
 * negocio), total y diferencia ESTIMADOS frente al efectivo esperado y cierre del
 * turno. Los valores oficiales los calcula el servidor al cerrar (spec 121, D-1).
 * Cierra solo con el botón de cerrar o Cancelar.
 */
@Component({
  selector: 'app-cash-arqueo-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TenantDatePipe, ButtonComponent],
  template: `
    <div class="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
      <div class="bg-white rounded-2xl shadow-xl w-full max-w-md sm:max-w-xl lg:max-w-2xl flex flex-col max-h-[90vh]">
        <div class="px-6 py-4 border-b border-gray-100 flex items-center justify-between flex-none">
          <h2 class="text-base font-bold text-gray-900">Arqueo de caja</h2>
          <app-button variant="ghost" size="sm" icon="close" ariaLabel="Cerrar" (clicked)="store.closeModal()" />
        </div>

        <div class="p-6 space-y-3 overflow-y-auto">
          @if (store.activeOrdersBlocking().length > 0) {
            <!-- spec 119 (FR-007/FR-008): el cierre queda bloqueado mientras
                 existan pedidos activos sin cobrar -- cobrar o anular cada
                 uno (pantallas ya existentes) es la única salida. -->
            <div class="bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-2">
              <p class="text-sm font-semibold text-amber-800">
                No se puede cerrar: hay {{ store.activeOrdersBlocking().length }} pedido(s) activo(s)
              </p>
              <ul class="space-y-1.5">
                @for (o of store.activeOrdersBlocking(); track o.id) {
                  <li class="flex items-center justify-between gap-2 bg-white rounded-lg px-3 py-2 text-sm">
                    <span class="text-gray-700 truncate">
                      {{ channelLabel(o) }} · {{ subjectLabel(o) }} ·
                      {{ o.created_at | tenantDate: 'HH:mm' }}
                    </span>
                    <a
                      [routerLink]="['/dashboard/orders', o.id]"
                      class="text-xs font-semibold text-indigo-600 hover:underline flex-none"
                    >
                      Ver pedido →
                    </a>
                  </li>
                }
              </ul>
              <p class="text-xs text-amber-700">
                Cóbralo o anúlalo desde Mesas, Para llevar o Domicilios y vuelve a intentar el cierre.
              </p>
            </div>
          }

          <p class="text-sm text-gray-500">
            Cuenta el efectivo físico por denominación; es una estimación.
            El servidor calcula el total y la diferencia oficiales al cerrar (esperado
            {{ store.fmt(store.efectivoEsperado()) }}).
          </p>

          @if (store.catalogoEstado() === 'cargando') {
            <!-- spec 121 (FR-013): las filas salen del catálogo del negocio -->
            <p class="text-sm text-gray-500 py-6 text-center" role="status">Cargando denominaciones…</p>
          } @else if (store.catalogoError()) {
            <div class="bg-red-50 border border-red-200 rounded-xl p-3 space-y-2" role="alert">
              <p class="text-sm text-red-700">
                No se pudieron cargar las denominaciones del negocio, así que por ahora no es posible
                contar el efectivo.
              </p>
              <app-button variant="danger" size="sm" (clicked)="store.reintentarCatalogo()">
                Reintentar
              </app-button>
            </div>
          } @else {
            <!-- Total contado (estimado) -->
            <div class="bg-[#111827] text-[#ffffff] px-3 py-2 flex items-center justify-between rounded-lg">
              <span class="text-[10px] uppercase tracking-wider text-[#ffffff] opacity-70">Total contado (estimado)</span>
              <span class="text-2xl font-extrabold leading-none text-[#ffffff]">{{ store.fmt(store.totalContado()) }}</span>
            </div>

            <!-- Grid de denominaciones (una fila por denominación del catálogo) -->
            <div class="grid grid-cols-2 sm:grid-cols-3 gap-px bg-gray-100 border-2 border-gray-100 rounded-lg overflow-hidden">
              @for (d of store.denominaciones(); track d.value) {
                <div class="bg-white p-3 flex flex-col gap-1.5">
                  <div class="flex justify-between items-baseline">
                    <span class="font-bold text-sm text-gray-900">{{ d.label }}</span>
                    <span class="text-xs text-gray-400">{{ d.subtotalFmt }}</span>
                  </div>
                  <span class="text-[10px] uppercase tracking-wide text-gray-400">{{ d.kindLabel }}</span>
                  <div class="flex items-center gap-1.5">
                    <app-button variant="secondary" size="sm" icon="remove" [ariaLabel]="'Disminuir cantidad de ' + d.label" (clicked)="store.stepDenom(d.value, -1)" />
                    <input
                      type="number" min="0" step="1"
                      [value]="d.cantidad || ''"
                      (input)="store.setDenom(d.value, $any($event.target).value)"
                      placeholder="0"
                      class="flex-1 w-full min-w-0 text-center h-9 px-1 border border-gray-200 rounded-lg text-base focus:outline-none focus:ring-2 focus:ring-indigo-400"
                    />
                    <app-button variant="secondary" size="sm" icon="add" [ariaLabel]="'Aumentar cantidad de ' + d.label" (clicked)="store.stepDenom(d.value, 1)" />
                  </div>
                </div>
              }
            </div>

            <!-- Diferencia en vivo (estimada) -->
            @if (store.contadoIngresado()) {
              <div class="bg-white rounded-xl border border-gray-100 p-3 flex justify-between items-center">
                <span class="text-[10px] uppercase tracking-wide text-indigo-600 font-semibold">Diferencia (estimado)</span>
                <span class="font-bold" [class]="store.diffClass(store.diferenciaLive())">
                  {{ store.fmt(store.diferenciaLive()) }} · {{ store.diffLabel(store.diferenciaLive()) }}
                </span>
              </div>
            }
          }

          <!-- spec 121 (FR-025, D-6): la observación está SIEMPRE visible; solo cambia el
               rótulo. Antes dependía de la estimación local y dejaba al cajero sin dónde
               escribirla si el esperado cambiaba con el modal abierto. -->
          <div>
            <label for="arqueo-observacion" class="block text-sm font-medium text-gray-700 mb-1">
              @if (store.requiereObservacion()) {
                <span>Observación (requerida por diferencia)</span>
              } @else {
                <span>Observación (opcional)</span>
              }
            </label>
            <textarea
              id="arqueo-observacion"
              [value]="store.arqueoObservacion()"
              (input)="store.arqueoObservacion.set($any($event.target).value)"
              [placeholder]="store.requiereObservacion() ? 'Explica el sobrante o faltante' : 'Agrega una nota si lo necesitas'"
              class="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm min-h-[72px] focus:outline-none focus:ring-2 focus:ring-indigo-400"
            ></textarea>
          </div>

          @if (store.error()) {
            <p class="text-sm text-red-600">{{ store.error() }}</p>
          }
        </div>

        <div class="px-6 py-4 border-t border-gray-100 flex gap-3 flex-none">
          <app-button variant="secondary" class="flex-1 block" [fullWidth]="true" [disabled]="store.isSubmitting()" (clicked)="store.closeModal()">
            Cancelar
          </app-button>
          <app-button variant="primary" class="flex-1 block" [fullWidth]="true" [disabled]="store.arqueoDisabled()" [loading]="store.isSubmitting()" (clicked)="store.confirmarArqueoYCerrar()">
            {{ store.isSubmitting() ? 'Cerrando…' : 'Confirmar arqueo y cerrar caja' }}
          </app-button>
        </div>
      </div>
    </div>
  `,
})
export class CashArqueoModalComponent {
  readonly store = inject(CashSessionStore);

  channelLabel(o: ActiveOrderSummary): string {
    return orderTypeLabel(o.order_type);
  }

  /** Mesa (si aplica) o nombre del cliente -- lo que distingue al pedido. */
  subjectLabel(o: ActiveOrderSummary): string {
    if (o.table_number != null) return `Mesa ${o.table_number}`;
    return o.customer_name || 'Sin cliente';
  }
}
