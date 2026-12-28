import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DiningSessionService } from '../../tables/services/dining-session.service';
import { TenantDatePipe } from '../../../shared/pipes/tenant-date.pipe';
import { CashService } from '../../cash-register/services/cash.service';
import { ShiftReportsService } from '../services/shift-reports.service';
import { PeriodSalesReport } from '../interfaces/shift-reports.interface';
import { ShiftSalesReportCardComponent } from '../components/shift-sales-report-card.component';
import { formatMoney } from '../../../shared/money';
import { ChartCardComponent } from '../../../shared/molecules/chart-card/chart-card.component';
import { RankedBarsChartComponent } from '../../../shared/organisms/charts/ranked-bars-chart.component';
import { ShareItem } from '../../../shared/organisms/charts/share-bar-chart.component';
import { LineChartComponent } from '../../../shared/organisms/charts/line-chart.component';
import { PieChartComponent } from '../../../shared/organisms/charts/pie-chart.component';
import { seriesColor } from '../../../shared/organisms/charts/chart-theme';
import { AuthService } from '../../../core/services/auth.service';
import { TenantInfoService } from '../../../core/tenant/tenant-info.service';
import { formatInZone, zonedParts } from '../../../shared/date-format.util';
import { DailySalesPoint, PaymentMethodsReport } from '../interfaces/shift-reports.interface';
import { PaymentMethodsReportParams } from '../services/shift-reports.service';
import {
  PaymentMethodsChartComponent,
  PaymentMethodSeries,
} from '../components/payment-methods-chart.component';
import { KpiCardComponent } from '../../../shared/molecules/kpi-card/kpi-card.component';
import { SelectComponent, SelectOption } from '../../../shared/atoms/select/select.component';
import { SelectButton } from 'primeng/selectbutton';
import { DatePicker } from 'primeng/datepicker';

interface DashboardKpi {
  label: string;
  value: string;
  sub: string;
}

/** Período del reporte operativo por turno (spec 119, FR-005/FR-006/FR-010/FR-012). */
type ReportPeriodOption = 'current_shift' | 'shift' | 'day' | 'week' | 'month' | 'range';

/** Criterio de "Más vendidos" (spec 122, FR-005). */
type TopMode = 'units' | 'revenue';

/** Indicador del panel "Estadísticas de ventas" (spec 122, FR-004). */
type TrendMode = 'sales' | 'orders' | 'avgTicket';

const TREND_WINDOW_DAYS = 10;

@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  imports: [
    FormsModule,
    ShiftSalesReportCardComponent,
    ChartCardComponent,
    RankedBarsChartComponent,
    LineChartComponent,
    PieChartComponent,
    PaymentMethodsChartComponent,
    KpiCardComponent,
    SelectComponent,
    SelectButton,
    DatePicker,
  ],
  providers: [TenantDatePipe],
  template: `
    <div class="space-y-8">
      <div>
        <h1 class="text-2xl font-bold text-gray-900">{{ greeting() }}, {{ userName() }}.</h1>
        <p class="text-gray-500 text-sm mt-1">Esto es lo que pasa hoy en tu negocio.</p>
      </div>

      <!-- Indicadores del turno: cards independientes, debajo del saludo (spec 122, FR-003) -->
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
        @for (kpi of kpis(); track kpi.label) {
          <app-kpi-card
            [label]="kpi.label"
            [value]="kpi.value"
            [hint]="kpi.sub"
            [loading]="loadingPeriod()"
          />
        }
      </div>

      <!-- Estadísticas de ventas: tendencia reciente, independiente del período de abajo (spec 122, FR-004) -->
      <app-chart-card
        title="Estadísticas de ventas"
        [loading]="loadingTrend()"
        [empty]="trendDays().length === 0"
        emptyText="Sin ventas en los días más recientes"
        [height]="280"
      >
        <p-selectbutton
          card-actions
          [options]="trendModeOptions"
          optionLabel="label"
          optionValue="value"
          [ngModel]="trendMode()"
          (ngModelChange)="trendMode.set($event)"
        />
        <p class="text-3xl font-bold text-gray-900 tabular-nums">{{ trendBigNumber() }}</p>
        <p class="text-xs text-gray-400 mb-4">{{ trendBigLabel() }}</p>
        <app-line-chart
          [labels]="trendLabels()"
          [values]="trendValues()"
          [kind]="trendMode() === 'orders' ? 'units' : 'money'"
          [height]="200"
        />
      </app-chart-card>

      <!-- Reporte operativo por turno (spec 119): sin card contenedora -- las gráficas
           de abajo ya son cards por sí mismas, y no se anida una card dentro de otra. -->
      <div>
        <div class="flex items-start justify-between gap-4 flex-wrap mb-4">
          <div>
            <h2 class="text-base font-bold text-gray-900">Reporte operativo</h2>
            <p class="text-xs text-gray-400 mt-0.5">Ventas por turno de caja</p>
          </div>
          <div class="flex items-center gap-2 flex-wrap">
            <app-select
              class="min-w-[180px]"
              [options]="periodOptions"
              [ngModel]="period()"
              (ngModelChange)="onPeriodSelect($event)"
            />
            @if (period() !== 'shift') {
              <app-select
                class="min-w-[160px]"
                [options]="registerOptions()"
                placeholder="Todas las cajas"
                [ngModel]="cashRegisterId()"
                (ngModelChange)="onRegisterSelect($event)"
              />
            }
          </div>
        </div>

        @if (period() === 'range') {
          <div class="mb-4">
            <p-datepicker
              selectionMode="range"
              dateFormat="yy-mm-dd"
              [readonlyInput]="true"
              placeholder="Elige un rango de fechas"
              [ngModel]="dateRangeValue()"
              (ngModelChange)="onDateRangeChange($event)"
            />
          </div>
        }

        @if (period() === 'shift') {
          <app-shift-sales-report-card (shiftIdChange)="onShiftIdChange($event)" />
        } @else {
          @if (periodError()) {
            <p class="text-sm text-red-600">{{ periodError() }}</p>
          } @else {
            @if (period() === 'current_shift' && periodReport()?.is_live) {
              <div class="mb-4">
                <span
                  class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold"
                >
                  <span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                  Turno en curso
                  @if (periodActiveOrdersCount() !== null) {
                    <span> · {{ periodActiveOrdersCount() }} pedido(s) activo(s) </span>
                  }
                </span>
              </div>
            }

            <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <app-chart-card
                title="Productos más vendidos"
                [loading]="loadingPeriod()"
                [empty]="topProducts().length === 0"
                emptyText="Sin ventas en este período"
                [height]="200"
              >
                <p-selectbutton
                  card-actions
                  [options]="topModeOptions"
                  optionLabel="label"
                  optionValue="value"
                  [ngModel]="topMode()"
                  (ngModelChange)="topMode.set($event)"
                />
                <app-ranked-bars-chart
                  [labels]="topProductLabels()"
                  [values]="topProductValues()"
                  [kind]="topMode() === 'revenue' ? 'money' : 'units'"
                />
              </app-chart-card>
              <app-chart-card
                title="Ventas por categoría"
                [loading]="loadingPeriod()"
                [empty]="categoryShares().length === 0"
                emptyText="Sin ventas por categoría en este período"
                [height]="240"
              >
                <app-pie-chart [items]="categoryShares()" kind="money" />
              </app-chart-card>
            </div>
          }
        }
      </div>

      <!-- Ingresos por método de pago: sigue el período de arriba, granularidad adaptativa (spec 122, FR-007) -->
      <app-chart-card
        title="Ingresos por método de pago"
        [subtitle]="pmSubtitle()"
        [loading]="loadingPaymentMethods()"
        [error]="paymentMethodsError()"
        [empty]="pmMethods().length === 0"
        emptyText="Sin ingresos en este período"
        [height]="280"
      >
        <p-selectbutton
          card-actions
          [options]="pmMethods()"
          optionLabel="name"
          optionValue="id"
          [multiple]="true"
          [ngModel]="pmEnabledIds()"
          (ngModelChange)="onPmEnabledChange($event)"
        >
          <ng-template #item let-item>
            <span class="inline-flex items-center gap-2">
              <span class="w-2.5 h-2.5 rounded-full" [style.background]="item.color"></span>
              {{ item.name }}
            </span>
          </ng-template>
        </p-selectbutton>

        @if (pmVisibleTotals().length > 0) {
          <div class="flex flex-wrap gap-x-6 gap-y-4 mt-4 mb-6 divide-x divide-gray-100">
            @for (t of pmVisibleTotals(); track t.name) {
              <div class="flex flex-col gap-1 pl-6 first:pl-0">
                <span class="text-xs font-semibold text-gray-600 flex items-center gap-2">
                  <span class="w-2.5 h-2.5 rounded-full" [style.background]="t.color"></span>
                  {{ t.name }}
                </span>
                <span class="text-xl font-bold text-gray-900 tabular-nums">{{
                  money(t.total)
                }}</span>
                <span class="text-xs text-gray-400">{{ t.share }}% del total</span>
              </div>
            }
          </div>
        }

        <app-payment-methods-chart
          [labels]="pmBucketLabels()"
          [series]="pmVisibleSeries()"
          [height]="220"
        />
      </app-chart-card>
    </div>
  `,
})
export class AdminDashboardComponent implements OnInit {
  readonly cashService = inject(CashService);
  private readonly authService = inject(AuthService);
  private readonly api = inject(DiningSessionService);
  private readonly shiftReportsService = inject(ShiftReportsService);
  private readonly tenantDate = inject(TenantDatePipe);
  private readonly tenantInfo = inject(TenantInfoService);

  /** El 4º KPI -- antes se derivaba de `listOrders()` completo (todas las
   *  órdenes del negocio con items/options/toppings) filtrado en el cliente;
   *  ahora viene ya contado del backend (`countentregadosSinCobrar()`). Spec
   *  147: ya no existen 'abierta'/'bloqueada' -- el equivalente de
   *  "comprometida, todavía sin cerrar" es entregado y sin cobrar (FR-006). */
  readonly activeOrdersCount = signal(0);

  // ── Saludo (spec 122, FR-001/FR-010) ────────────────────────────────────

  /** "Buenos días"/"Buenas tardes"/"Buenas noches" según la hora del NEGOCIO (spec 138, FR-008), no la del navegador. */
  readonly greeting = computed(() => {
    const hour = zonedParts(new Date(), this.tenantInfo.timezone())?.hour ?? 0;
    if (hour < 12) return 'Buenos días';
    if (hour < 19) return 'Buenas tardes';
    return 'Buenas noches';
  });

  /** Nombre real si el backend lo envió; si no, el que ya deriva `AuthService` del correo (FR-010). */
  readonly userName = computed(() => this.authService.currentUser()?.name ?? '');

  // ── Reporte operativo por turno (spec 119) ──────────────────────────────

  readonly periodOptions: SelectOption[] = [
    { value: 'current_shift', label: 'Turno actual' },
    { value: 'shift', label: 'Turno específico' },
    { value: 'day', label: 'Día' },
    { value: 'week', label: 'Semana' },
    { value: 'month', label: 'Mes' },
    { value: 'range', label: 'Rango personalizado' },
  ];

  readonly registerOptions = computed<SelectOption[]>(() =>
    this.cashService.registers().map((r) => ({ value: r.id, label: r.name })),
  );

  readonly period = signal<ReportPeriodOption>('day');
  readonly cashRegisterId = signal('');
  readonly dateFrom = signal('');
  readonly dateTo = signal('');
  /** Valor crudo del `p-datepicker` en modo rango -- `dateFrom`/`dateTo` (strings
   *  `yyyy-MM-dd`) siguen siendo la fuente para `ShiftReportsService`. */
  readonly dateRangeValue = signal<Date[] | null>(null);

  readonly periodReport = signal<PeriodSalesReport | null>(null);
  readonly loadingPeriod = signal(false);
  readonly periodError = signal<string | null>(null);
  /** Solo se puebla para `period() === 'current_shift'` con `is_live` (T031). */
  readonly periodActiveOrdersCount = signal<number | null>(null);

  readonly totalSales = computed(() => Number(this.periodReport()?.total_sales ?? 0));
  readonly orderCount = computed(() => this.periodReport()?.order_count ?? 0);
  readonly avgTicket = computed(() => Number(this.periodReport()?.avg_ticket ?? 0));
  readonly topProducts = computed(() => this.periodReport()?.top_products ?? []);
  readonly categoryShares = computed<ShareItem[]>(() =>
    (this.periodReport()?.categories ?? [])
      .filter((c) => Number(c.revenue) > 0)
      .map((c) => ({ label: c.category_name, value: Number(c.revenue) })),
  );

  /** Fila de 4 indicadores del reporte operativo (spec 122, FR-003, data-model.md §5). */
  readonly kpis = computed<DashboardKpi[]>(() => [
    { label: 'Ventas', value: this.money(this.totalSales()), sub: 'Total del período' },
    { label: 'Órdenes', value: this.orderCount().toString(), sub: 'Total del período' },
    { label: 'Ticket promedio', value: this.money(this.avgTicket()), sub: 'Por orden' },
    { label: 'Órdenes activas', value: this.activeOrdersCount().toString(), sub: 'En cocina' },
  ]);

  // ── "Más vendidos": alternar cantidad/ingresos (spec 122, FR-005) ──────

  readonly topMode = signal<TopMode>('units');
  readonly topModeOptions: { value: TopMode; label: string }[] = [
    { value: 'units', label: 'Cantidad' },
    { value: 'revenue', label: 'Ingresos' },
  ];

  private readonly rankedTopProducts = computed(() => {
    const mode = this.topMode();
    return [...this.topProducts()].sort((a, b) =>
      mode === 'revenue' ? Number(b.revenue) - Number(a.revenue) : b.units - a.units,
    );
  });

  readonly topProductLabels = computed(() => this.rankedTopProducts().map((p) => p.name));
  readonly topProductValues = computed(() =>
    this.rankedTopProducts().map((p) =>
      this.topMode() === 'revenue' ? Number(p.revenue) : p.units,
    ),
  );

  // ── "Estadísticas de ventas": tendencia reciente (spec 122, FR-004) ────
  // Independiente del período del reporte operativo (research.md §3): ventana
  // propia de los últimos `TREND_WINDOW_DAYS` días naturales.

  readonly trendDays = signal<DailySalesPoint[]>([]);
  readonly loadingTrend = signal(false);
  readonly trendMode = signal<TrendMode>('sales');
  readonly trendModeOptions: { value: TrendMode; label: string }[] = [
    { value: 'sales', label: 'Ventas' },
    { value: 'orders', label: 'Órdenes' },
    { value: 'avgTicket', label: 'Ticket promedio' },
  ];

  readonly trendLabels = computed(() =>
    this.trendDays().map((d) => {
      const [, m, dd] = d.day.split('-');
      return `${dd}/${m}`;
    }),
  );

  readonly trendValues = computed(() => {
    const mode = this.trendMode();
    return this.trendDays().map((d) => {
      const total = Number(d.total);
      if (mode === 'sales') return total;
      if (mode === 'orders') return d.count;
      return d.count ? total / d.count : 0;
    });
  });

  readonly trendBigNumber = computed(() => {
    const mode = this.trendMode();
    const days = this.trendDays();
    const totalSum = days.reduce((n, d) => n + Number(d.total), 0);
    const countSum = days.reduce((n, d) => n + d.count, 0);
    if (mode === 'sales') return this.money(totalSum);
    if (mode === 'orders') return countSum.toString();
    return this.money(countSum ? totalSum / countSum : 0);
  });

  readonly trendBigLabel = computed(() => {
    switch (this.trendMode()) {
      case 'sales':
        return `Ventas por día (últimos ${TREND_WINDOW_DAYS} días)`;
      case 'orders':
        return `Número de órdenes (últimos ${TREND_WINDOW_DAYS} días)`;
      default:
        return `Ticket promedio (últimos ${TREND_WINDOW_DAYS} días)`;
    }
  });

  // ── "Ingresos por método de pago": sigue el período de arriba (spec 122, FR-007) ──

  /** Turno elegido dentro de `<app-shift-sales-report-card>`, cuando el
   *  período es "Turno específico" (avisado por su `(shiftIdChange)`). */
  readonly selectedShiftId = signal('');

  readonly paymentMethodsReport = signal<PaymentMethodsReport | null>(null);
  readonly loadingPaymentMethods = signal(false);
  readonly paymentMethodsError = signal<string | null>(null);
  /** Métodos que el usuario desactivó en los chips -- vacío de entrada: todos visibles (FR-007). */
  readonly pmDisabledMethods = signal<Set<string>>(new Set());

  /** Métodos distintos del reporte vigente, en orden de aparición, con un color fijo por índice. */
  readonly pmMethods = computed(() => {
    const seen = new Map<string, string>();
    for (const row of this.paymentMethodsReport()?.rows ?? []) {
      if (!seen.has(row.payment_method_id))
        seen.set(row.payment_method_id, row.payment_method_name);
    }
    return [...seen.entries()].map(([id, name], i) => ({ id, name, color: seriesColor(i) }));
  });

  /** Complemento de `pmDisabledMethods()`, para el `p-selectbutton[multiple]` de los chips. */
  readonly pmEnabledIds = computed(() =>
    this.pmMethods()
      .filter((m) => !this.pmDisabledMethods().has(m.id))
      .map((m) => m.id),
  );

  private readonly pmBucketKeys = computed(() => {
    const keys = new Set((this.paymentMethodsReport()?.rows ?? []).map((r) => r.bucket_start));
    return [...keys].sort();
  });

  readonly pmBucketLabels = computed(() => {
    const unit = this.paymentMethodsReport()?.bucket_unit ?? 'day';
    return this.pmBucketKeys().map((iso) => this.formatBucketLabel(iso, unit));
  });

  readonly pmSubtitle = computed(() => {
    switch (this.paymentMethodsReport()?.bucket_unit) {
      case 'hour':
        return 'Comparación por hora';
      case 'week':
        return 'Comparación semanal';
      default:
        return 'Comparación diaria';
    }
  });

  private readonly pmAmountsByMethod = computed(() => {
    const byMethod = new Map<string, Map<string, number>>();
    for (const row of this.paymentMethodsReport()?.rows ?? []) {
      if (!byMethod.has(row.payment_method_id)) byMethod.set(row.payment_method_id, new Map());
      byMethod.get(row.payment_method_id)!.set(row.bucket_start, Number(row.amount));
    }
    return byMethod;
  });

  /** Participación (%) SIEMPRE contra el total de TODOS los métodos, sin
   *  importar cuáles estén visibles -- desactivar uno no debe mover el % de
   *  los demás (igual criterio que el prototipo). */
  private readonly pmGrandTotal = computed(() =>
    [...this.pmAmountsByMethod().values()].reduce(
      (sum, byBucket) => sum + [...byBucket.values()].reduce((a, b) => a + b, 0),
      0,
    ),
  );

  private readonly pmVisibleMethods = computed(() =>
    this.pmMethods().filter((m) => !this.pmDisabledMethods().has(m.id)),
  );

  readonly pmVisibleSeries = computed<PaymentMethodSeries[]>(() => {
    const buckets = this.pmBucketKeys();
    const amounts = this.pmAmountsByMethod();
    return this.pmVisibleMethods().map((m) => ({
      name: m.name,
      color: m.color,
      values: buckets.map((b) => amounts.get(m.id)?.get(b) ?? 0),
    }));
  });

  readonly pmVisibleTotals = computed(() => {
    const amounts = this.pmAmountsByMethod();
    const grandTotal = this.pmGrandTotal();
    return this.pmVisibleMethods().map((m) => {
      const total = [...(amounts.get(m.id)?.values() ?? [])].reduce((a, b) => a + b, 0);
      return {
        name: m.name,
        color: m.color,
        total,
        share: grandTotal ? Math.round((total / grandTotal) * 100) : 0,
      };
    });
  });

  /** El `p-selectbutton[multiple]` manda la lista de IDs ENCENDIDOS; se traduce
   *  al complemento (`pmDisabledMethods`) para no tocar el resto de los computed. */
  onPmEnabledChange(enabledIds: string[]): void {
    const disabled = new Set(
      this.pmMethods()
        .map((m) => m.id)
        .filter((id) => !enabledIds.includes(id)),
    );
    this.pmDisabledMethods.set(disabled);
  }

  /** Etiqueta del eje X en la zona del NEGOCIO, no en la del navegador (spec 138, FR-008). */
  private formatBucketLabel(iso: string, unit: 'hour' | 'day' | 'week'): string {
    const timezone = this.tenantInfo.timezone();
    if (unit === 'hour') {
      return formatInZone(iso, timezone, { hour: 'numeric', hour12: true }).replace(/\s/g, ' ');
    }
    if (unit === 'week') {
      const parts = zonedParts(iso, timezone);
      return parts ? `Sem ${parts.day}/${parts.month}` : '';
    }
    return formatInZone(iso, timezone, { weekday: 'short' }).replace('.', '');
  }

  ngOnInit(): void {
    this.loadOrders();
    this.cashService.loadRegisters();
    this.loadPeriodReport();
    this.loadTrend();
    this.loadPaymentMethods();
  }

  /** Única razón de esta llamada: `activeOrdersCount` (el 4º KPI). */
  private async loadOrders(): Promise<void> {
    try {
      this.activeOrdersCount.set(await this.api.countentregadosSinCobrar());
    } catch {
      // El KPI simplemente se queda en 0 -- no hay dónde mostrar un error
      // propio para este dato (research.md: no es una sección con su propio estado).
    }
  }

  /** Ventana fija de los últimos `TREND_WINDOW_DAYS` días naturales, en la
   *  zona horaria del tenant -- independiente del período del reporte
   *  operativo (FR-004, research.md §3). */
  private async loadTrend(): Promise<void> {
    this.loadingTrend.set(true);
    try {
      const today = this.tenantDate.transform(new Date(), 'yyyy-MM-dd') ?? '';
      const [y, m, d] = today.split('-').map(Number);
      const from = new Date(y, m - 1, d - (TREND_WINDOW_DAYS - 1));
      const dateFrom = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, '0')}-${String(from.getDate()).padStart(2, '0')}`;
      this.trendDays.set(await this.shiftReportsService.getDailySalesTrend(dateFrom, today));
    } catch {
      this.trendDays.set([]);
    } finally {
      this.loadingTrend.set(false);
    }
  }

  onPeriodSelect(period: ReportPeriodOption): void {
    this.period.set(period);
    // "Turno específico" delega el reporte en <app-shift-sales-report-card> y no
    // llama a loadPeriodReport(): sin este reseteo, las cards de KPI (siempre
    // visibles ahora, fuera de "Reporte operativo") mostrarían el último valor
    // cargado en vez de "$0"/"0".
    if (period === 'shift') this.periodReport.set(null);
    this.loadPeriodReport();
    this.loadPaymentMethods();
  }

  onRegisterSelect(cashRegisterId: string): void {
    this.cashRegisterId.set(cashRegisterId);
    this.loadPeriodReport();
    this.loadPaymentMethods();
  }

  onDateRangeChange(range: Date[] | null): void {
    this.dateRangeValue.set(range);
    const [from, to] = range ?? [];
    this.dateFrom.set(this.toDateString(from));
    this.dateTo.set(this.toDateString(to));
    if (this.dateFrom() && this.dateTo()) {
      this.loadPeriodReport();
      this.loadPaymentMethods();
    }
  }

  /** `yyyy-MM-dd` en hora LOCAL (no UTC) -- mismo formato que ya esperaba
   *  `ShiftReportsService` de los `<input type="date">` nativos. */
  private toDateString(d: Date | null | undefined): string {
    if (!d) return '';
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  /** `<app-shift-sales-report-card>` avisa el turno elegido (FR-007). */
  onShiftIdChange(shiftId: string): void {
    this.selectedShiftId.set(shiftId);
    this.loadPaymentMethods();
  }

  private async loadPeriodReport(): Promise<void> {
    const period = this.period();
    if (period === 'shift') return; // delegado a <app-shift-sales-report-card>
    if (period === 'range' && (!this.dateFrom() || !this.dateTo())) return;

    this.loadingPeriod.set(true);
    this.periodError.set(null);
    this.periodActiveOrdersCount.set(null);
    try {
      const cashRegisterId = this.cashRegisterId() || undefined;
      let report: PeriodSalesReport;
      if (period === 'current_shift') {
        report = await this.shiftReportsService.getCurrentShiftReport(cashRegisterId);
      } else if (period === 'range') {
        report = await this.shiftReportsService.getPeriodReport({
          period: 'range',
          dateFrom: this.dateFrom(),
          dateTo: this.dateTo(),
          cashRegisterId,
        });
      } else {
        report = await this.shiftReportsService.getPeriodReport({ period, cashRegisterId });
      }
      this.periodReport.set(report);
      if (period === 'current_shift' && report.is_live) {
        this.periodActiveOrdersCount.set(
          (await this.shiftReportsService.listActiveOrders()).length,
        );
      }
    } catch {
      this.periodError.set('No se pudo cargar el reporte operativo.');
    } finally {
      this.loadingPeriod.set(false);
    }
  }

  /** Sigue el mismo período del reporte operativo de arriba (FR-007) --
   *  incluido "Turno específico", vía `selectedShiftId()` (avisado por
   *  `(shiftIdChange)` de `<app-shift-sales-report-card>`). */
  private async loadPaymentMethods(): Promise<void> {
    const period = this.period();
    let params: PaymentMethodsReportParams;
    if (period === 'shift') {
      const shiftId = this.selectedShiftId();
      if (!shiftId) return; // aún no hay turno elegido dentro del sub-componente
      params = { period: 'shift', shiftId };
    } else if (period === 'current_shift') {
      params = { period: 'current_shift', cashRegisterId: this.cashRegisterId() || undefined };
    } else if (period === 'range') {
      if (!this.dateFrom() || !this.dateTo()) return;
      params = {
        period: 'range',
        dateFrom: this.dateFrom(),
        dateTo: this.dateTo(),
        cashRegisterId: this.cashRegisterId() || undefined,
      };
    } else {
      params = { period, cashRegisterId: this.cashRegisterId() || undefined };
    }

    this.loadingPaymentMethods.set(true);
    this.paymentMethodsError.set(null);
    try {
      this.paymentMethodsReport.set(await this.shiftReportsService.getPaymentMethodsReport(params));
    } catch {
      this.paymentMethodsError.set('No se pudieron cargar los ingresos por método de pago.');
    } finally {
      this.loadingPaymentMethods.set(false);
    }
  }

  money(n: number): string {
    return formatMoney(n);
  }
}
