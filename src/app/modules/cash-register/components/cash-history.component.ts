import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { CashSessionStore } from '../services/cash-session.store';
import { ButtonComponent } from '../../../shared/atoms/button/button.component';
import { DataTableComponent } from '../../../shared/organisms/data-table/data-table.component';

/**
 * Histórico de cierres (solo admin): tabla paginada de turnos cerrados con su
 * arqueo (base, contado, diferencia, nota) y acceso al reporte de cada turno.
 */
@Component({
  selector: 'app-cash-history',
  standalone: true,
  imports: [ButtonComponent, DataTableComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex-1 w-full max-w-[1100px] mx-auto p-6">
      <div class="flex flex-col md:flex-row md:items-end md:justify-between gap-3 mb-4">
        <div>
          <p class="text-xs uppercase tracking-wide text-indigo-600 font-semibold">Gestión</p>
          <h2 class="text-2xl font-bold text-gray-900">Historial de cierres</h2>
          <p class="text-sm text-gray-500 mt-1">Turnos cerrados con su arqueo y diferencia.</p>
        </div>
        <div>
          <label class="block text-sm text-gray-500 mb-1">Filtrar por caja</label>
          <select
            [value]="store.historyRegisterFilter()"
            (change)="store.setHistoryFilter($any($event.target).value)"
            class="w-full md:w-auto px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-white"
          >
            <option value="">Todas las cajas</option>
            @for (r of store.registers(); track r.id) {
              <option [value]="r.id">{{ r.name }}</option>
            }
          </select>
        </div>
      </div>

      @if (store.error()) {
        <div class="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-700 mb-4">
          {{ store.error() }}
        </div>
      }

      @if (rows().length === 0) {
        <div class="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <div class="py-12 text-center text-sm text-gray-400">
            No hay cierres registrados todavía.
          </div>
        </div>
      } @else {
        <!-- Tabla (tablet/desktop) -->
        <div class="hidden md:block">
          <app-data-table [value]="rows()">
            <ng-template #header>
              <tr
                class="border-b border-gray-100 bg-gray-50 text-left text-sm uppercase tracking-wide text-gray-500"
              >
                <th class="px-4 py-3 font-semibold">Caja</th>
                <th class="px-4 py-3 font-semibold">Cajero</th>
                <th class="px-4 py-3 font-semibold">Cierre</th>
                <th class="px-4 py-3 font-semibold text-right">Base</th>
                <th class="px-4 py-3 font-semibold text-right">Contado</th>
                <th class="px-4 py-3 font-semibold text-right">Diferencia</th>
                <th class="px-4 py-3 font-semibold text-right">Acciones</th>
              </tr>
            </ng-template>
            <ng-template #body let-s>
              <tr class="hover:bg-gray-50/60">
                <td class="px-4 py-3 font-medium text-gray-900">{{ s.register_name }}</td>
                <td class="px-4 py-3 text-gray-600">{{ s.user_name || '—' }}</td>
                <td class="px-4 py-3 text-gray-600">{{ store.formatDate(s.closed_at) }}</td>
                <td class="px-4 py-3 text-right text-gray-700">
                  {{ store.fmt(store.num(s.opening_amount)) }}
                </td>
                <td class="px-4 py-3 text-right text-gray-700">
                  {{ s.counted_amount != null ? store.fmt(store.num(s.counted_amount)) : '—' }}
                </td>
                <td
                  class="px-4 py-3 text-right font-semibold"
                  [class]="store.diffClass(store.num(s.difference))"
                >
                  {{ store.fmt(store.num(s.difference)) }}
                  <span class="block text-[10px] font-normal opacity-80">{{
                    store.diffLabel(store.num(s.difference))
                  }}</span>
                </td>
                <td class="px-4 py-3">
                  <div class="flex items-center justify-end">
                    <app-button
                      variant="secondary"
                      size="sm"
                      (clicked)="store.viewShiftReport(s.id)"
                    >
                      Ver reporte
                    </app-button>
                  </div>
                </td>
              </tr>
            </ng-template>
          </app-data-table>
        </div>

        <!-- Tarjetas (móvil) -->
        <div class="md:hidden space-y-3">
          @for (s of rows(); track s.id) {
            <div class="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
              <div class="flex items-center justify-between gap-2 mb-1">
                <span class="font-semibold text-gray-900">{{ s.register_name }}</span>
                <span class="text-xs text-gray-400">{{ store.formatDate(s.closed_at) }}</span>
              </div>
              <div class="text-xs text-gray-500 mb-3">{{ s.user_name || '—' }}</div>
              <dl class="grid grid-cols-2 gap-y-2 text-xs mb-4">
                <dt class="text-gray-400">Base</dt>
                <dd class="text-right text-gray-700">
                  {{ store.fmt(store.num(s.opening_amount)) }}
                </dd>
                <dt class="text-gray-400">Contado</dt>
                <dd class="text-right text-gray-700">
                  {{ s.counted_amount != null ? store.fmt(store.num(s.counted_amount)) : '—' }}
                </dd>
                <dt class="text-gray-400">Diferencia</dt>
                <dd
                  class="text-right font-semibold"
                  [class]="store.diffClass(store.num(s.difference))"
                >
                  {{ store.fmt(store.num(s.difference)) }}
                  <span class="block text-[10px] font-normal opacity-80">{{
                    store.diffLabel(store.num(s.difference))
                  }}</span>
                </dd>
              </dl>
              <app-button
                variant="secondary"
                class="block"
                [fullWidth]="true"
                (clicked)="store.viewShiftReport(s.id)"
              >
                Ver reporte
              </app-button>
            </div>
          }
        </div>
      }

      @if (page(); as p) {
        @if (p.pages > 1) {
          <div
            class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between mt-3 text-sm"
          >
            <span class="text-gray-400"
              >{{ p.total }} cierre(s) · página {{ p.page }} de {{ p.pages }}</span
            >
            <div class="flex gap-2">
              <app-button
                variant="secondary"
                size="sm"
                [disabled]="p.page <= 1"
                (clicked)="store.loadHistory(p.page - 1)"
                >Anterior</app-button
              >
              <app-button
                variant="secondary"
                size="sm"
                [disabled]="p.page >= p.pages"
                (clicked)="store.loadHistory(p.page + 1)"
                >Siguiente</app-button
              >
            </div>
          </div>
        }
      }
    </div>
  `,
})
export class CashHistoryComponent {
  readonly store = inject(CashSessionStore);
  readonly page = computed(() => this.store.history());
  readonly rows = computed(() => this.store.history()?.items ?? []);
}
