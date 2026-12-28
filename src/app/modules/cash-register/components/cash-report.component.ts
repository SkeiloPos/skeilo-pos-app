import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { CashSessionStore } from '../services/cash-session.store';
import { IconMiComponent } from '../../../shared/atoms/icon-mi/icon-mi.component';
import { ButtonComponent } from '../../../shared/atoms/button/button.component';
import { DataTableComponent } from '../../../shared/organisms/data-table/data-table.component';

/** Reporte de cierre del turno: resumen financiero, arqueo, desglose del conteo y movimientos. */
@Component({
  selector: 'app-cash-report',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconMiComponent, ButtonComponent, DataTableComponent],
  template: `
    <div class="force-light-surface flex-1 w-full max-w-[900px] mx-auto p-6">
      <div class="flex items-center gap-2 mb-2 text-gray-500">
        <app-mi-icon name="lock" [size]="18" />
        <span class="text-xs uppercase tracking-wide text-indigo-600 font-semibold"
          >Turno cerrado</span
        >
      </div>
      <h2 class="text-2xl font-bold text-gray-900 mb-2">
        Reporte de cierre — {{ store.cajaLabel() }}
      </h2>
      <p class="text-sm text-gray-500 mb-4">
        Cajero: {{ store.cajero() }} · Apertura: {{ store.aperturaFmt() }} · Cierre:
        {{ store.cierreFmt() }}
      </p>

      <div class="border-t border-gray-100 mb-4"></div>

      <!-- Resumen financiero -->
      @let ind = store.indicadores();
      <h4 class="text-base font-bold text-gray-900 mb-2">Resumen financiero</h4>
      <table class="w-full text-sm border-collapse mb-4">
        <tbody>
          <tr>
            <td class="py-2 border-b border-gray-100">Fondo inicial</td>
            <td class="py-2 border-b border-gray-100 text-right font-semibold">
              {{ store.fmt(fondoInicial()) }}
            </td>
          </tr>
          @for (v of ind.ventas; track v.id) {
            <tr>
              <td class="py-2 border-b border-gray-100">Ventas {{ v.name }}</td>
              <td class="py-2 border-b border-gray-100 text-right font-semibold">
                {{ store.fmt(v.total) }}
              </td>
            </tr>
          }
          <tr>
            <td class="py-2 border-b border-gray-100">Ingresos en efectivo</td>
            <td class="py-2 border-b border-gray-100 text-right font-semibold">
              {{ store.fmt(ind.ingresos) }}
            </td>
          </tr>
          @if (ind.ingresosDigitales > 0) {
            <!-- spec 135 (FR-007/FR-008): informativo -- no entra en "Efectivo esperado". -->
            <tr>
              <td class="py-2 border-b border-gray-100">Ingresos digitales</td>
              <td class="py-2 border-b border-gray-100 text-right font-semibold">
                {{ store.fmt(ind.ingresosDigitales) }}
              </td>
            </tr>
          }
          <tr>
            <td class="py-2 border-b border-gray-100">Egresos</td>
            <td class="py-2 border-b border-gray-100 text-right font-semibold">
              {{ store.fmt(ind.egresos) }}
            </td>
          </tr>
          <tr>
            <td class="py-2 border-b border-gray-100">Retiros</td>
            <td class="py-2 border-b border-gray-100 text-right font-semibold">
              {{ store.fmt(ind.retiros) }}
            </td>
          </tr>
          <tr>
            <td class="py-2 border-b border-gray-100 font-bold">Efectivo esperado</td>
            <td class="py-2 border-b border-gray-100 text-right font-bold">
              {{ store.fmt(store.efectivoEsperado()) }}
            </td>
          </tr>
        </tbody>
      </table>
      @if (ind.cambioEntregado > 0) {
        <!-- Dato informativo, no un término de la fórmula de arriba (spec 108) -->
        <p class="text-sm text-gray-500 mb-4">
          Cambio entregado (informativo): {{ store.fmt(ind.cambioEntregado) }}
        </p>
      }

      <!-- Arqueo -->
      <h4 class="text-base font-bold text-gray-900 mb-2">Arqueo de caja</h4>
      <div
        class="bg-white rounded-xl border border-gray-100 p-4 flex justify-between items-center mb-4"
      >
        <div>
          <div class="text-[10px] uppercase tracking-wide text-indigo-600 font-semibold">
            Efectivo contado
          </div>
          <div class="text-lg font-bold text-gray-900 mt-1">{{ store.fmt(contado()) }}</div>
        </div>
        <div class="text-right">
          <div class="text-[10px] uppercase tracking-wide text-indigo-600 font-semibold">
            Diferencia
          </div>
          <div class="text-lg font-bold mt-1" [class]="store.diffClass(diferencia())">
            {{ store.fmt(diferencia()) }} · {{ store.diffLabel(diferencia()) }}
          </div>
        </div>
      </div>
      @if (observacion()) {
        <p class="text-sm text-gray-600 mb-2"><strong>Observación:</strong> {{ observacion() }}</p>
      }

      <div class="border-t border-gray-100 my-4"></div>

      <!-- Desglose del conteo (spec 121, FR-020 a FR-023) -->
      <h4 class="text-base font-bold text-gray-900 mb-2">Desglose del conteo</h4>
      @if (store.contadoPor(); as quien) {
        <p class="text-sm text-gray-500 mb-2">Contado por: {{ quien }}</p>
      }
      @if (store.sinDesglose()) {
        <p class="text-sm text-gray-400 py-2 mb-4">No se registró desglose para este turno</p>
      } @else {
        <app-data-table [card]="false" [value]="store.desgloseView()">
          <ng-template #header>
            <tr class="text-left text-sm uppercase tracking-wide text-gray-400">
              <th class="py-2 border-b-2 border-gray-100 font-medium">Denominación</th>
              <th class="py-2 border-b-2 border-gray-100 font-medium">Tipo</th>
              <th class="py-2 border-b-2 border-gray-100 font-medium text-right">Cantidad</th>
              <th class="py-2 border-b-2 border-gray-100 font-medium text-right">Subtotal</th>
            </tr>
          </ng-template>
          <ng-template #body let-l>
            <tr>
              <td class="py-2 border-b border-gray-100">{{ l.denominacionFmt }}</td>
              <td class="py-2 border-b border-gray-100 text-gray-500">{{ l.tipoLabel }}</td>
              <td class="py-2 border-b border-gray-100 text-right">{{ l.cantidad }}</td>
              <td class="py-2 border-b border-gray-100 text-right font-semibold">
                {{ l.subtotalFmt }}
              </td>
            </tr>
          </ng-template>
          <ng-template #footer>
            <tr>
              <td class="py-2 font-bold" colspan="3">Total</td>
              <td class="py-2 text-right font-bold">{{ store.fmt(store.desgloseTotal()) }}</td>
            </tr>
          </ng-template>
        </app-data-table>
      }

      <div class="border-t border-gray-100 my-4"></div>

      <!-- Movimientos -->
      <h4 class="text-base font-bold text-gray-900 mb-2">
        Movimientos del turno ({{ store.movimientosView().length }})
      </h4>
      @if (store.sinMovimientos()) {
        <p class="text-sm text-gray-400 py-2 mb-4">No se registraron movimientos en este turno.</p>
      } @else {
        <app-data-table [card]="false" [value]="store.movimientosView()">
          <ng-template #header>
            <tr class="text-left text-sm uppercase tracking-wide text-gray-400">
              <th class="py-2 border-b-2 border-gray-100 font-medium">Hora</th>
              <th class="py-2 border-b-2 border-gray-100 font-medium">Tipo</th>
              <th class="py-2 border-b-2 border-gray-100 font-medium">Valor</th>
              <th class="py-2 border-b-2 border-gray-100 font-medium">Método</th>
              <th class="py-2 border-b-2 border-gray-100 font-medium">Usuario</th>
              <th class="py-2 border-b-2 border-gray-100 font-medium">Observación</th>
            </tr>
          </ng-template>
          <ng-template #body let-m>
            <tr>
              <td class="py-2 border-b border-gray-100">{{ m.hora }}</td>
              <td class="py-2 border-b border-gray-100">
                <span
                  class="inline-flex items-center text-sm px-2.5 py-0.5 rounded-md"
                  [class]="store.tagClass(m.tagVariant)"
                  >{{ m.label }}</span
                >
              </td>
              <td class="py-2 border-b border-gray-100 font-semibold">{{ m.montoFmt }}</td>
              <td class="py-2 border-b border-gray-100 text-gray-500">{{ m.metodoPago }}</td>
              <td class="py-2 border-b border-gray-100">{{ m.usuario }}</td>
              <td class="py-2 border-b border-gray-100 text-gray-500">{{ m.nota }}</td>
            </tr>
          </ng-template>
        </app-data-table>
      }

      <div class="flex gap-2 print:hidden">
        <app-button variant="primary" (clicked)="store.imprimirReporte()">
          Imprimir / Exportar reporte
        </app-button>
        @if (store.reportContext() === 'history') {
          <app-button variant="secondary" icon="arrow_back" (clicked)="store.backToHistory()">
            Volver al historial
          </app-button>
        } @else {
          <app-button variant="secondary" (clicked)="store.nuevoTurno()">
            Iniciar nuevo turno
          </app-button>
        }
      </div>
    </div>
  `,
  styles: [
    `
      @media print {
        :host {
          display: block;
        }
        @page {
          margin: 10mm;
        }
        /* spec 121 (SC-005): una fila nunca se corta entre dos páginas y el encabezado
           de la tabla se repite en la siguiente. */
        tr {
          break-inside: avoid;
        }
        thead {
          display: table-header-group;
        }
      }
    `,
  ],
})
export class CashReportComponent {
  readonly store = inject(CashSessionStore);

  readonly fondoInicial = computed(() => this.store.num(this.store.shift()?.opening_amount));
  readonly contado = computed(() => this.store.num(this.store.shift()?.counted_amount));
  readonly diferencia = computed(() => this.store.num(this.store.reconciliation()?.difference));
  readonly observacion = computed(
    () => this.store.shift()?.close_note ?? this.store.report()?.close_note ?? '',
  );
}
