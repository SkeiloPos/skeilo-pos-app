import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { QueryClient, provideTanStackQuery } from '@tanstack/angular-query-experimental';
import { environment } from '../../../../environments/environment';
import { PosCheckoutPanelComponent } from './pos-checkout-panel.component';
import { PosTerminalStore } from '../services/pos-terminal.store';
import { TableService } from '../services/table.service';
import { PromotionService } from '../../promotions/services/promotion.service';
import { CashService } from '../../cash-register/services/cash.service';
import { PaymentMethodService } from '../../sales/services/payment-method.service';
import { ToastService } from '../../../shared/molecules/feedback/toast.service';
import { ConfirmService } from '../../../shared/molecules/feedback/confirm.service';
import { DiningOrder } from '../interfaces/dining.interface';
import { CashShift } from '../../cash-register/interfaces/cash.interface';
import {
  PaymentMethod,
  PaymentMethodCheckoutOption,
  Sale,
} from '../../sales/interfaces/sales.interface';
import { TenantInfoService } from '../../../core/tenant/tenant-info.service';
import { PlanSummaryService } from '../../plan/services/plan-summary.service';

const API = environment.apiBaseUrl;

/** Pedido de mostrador ya creado con `hold_for_payment` (T023), esperando
 *  cobro (T024/T025). */
function manualOrder(): DiningOrder {
  return {
    id: 'o1',
    channel: 'POS',
    status: 'pendiente',
    version: 1,
    dining_table_id: 't1',
    customer_name: null,
    created_at: '2026-08-20T10:00:00',
    items: [
      {
        id: 'i1',
        product_variant_id: 'v1',
        quantity: 1,
        unit_price: '10000',
        estado_cocina: 'pendiente',
      },
    ],
  } as DiningOrder;
}

const methods: PaymentMethod[] = [
  {
    id: 'pm-cash',
    catalog_id: null,
    name: 'Efectivo',
    type: 'cash',
    is_cash: true,
    active: true,
    is_complete: true,
  },
  {
    id: 'pm-transfer',
    catalog_id: null,
    name: 'Datáfono',
    type: 'card',
    is_cash: false,
    active: true,
    is_complete: true,
  },
];

/** Spec 032: lo que ve el checkout es el listado ya filtrado y sin
 * `payment_info` — mismo `id`/`name`/`is_cash` que `methods`, forma reducida. */
const checkoutOptions: PaymentMethodCheckoutOption[] = methods.map(({ id, name, is_cash }) => ({
  id,
  name,
  is_cash,
}));

/** Feature 028, T024/T026/T032/T033/T035: panel de cobro editable de un
 *  pedido de mostrador (modo `terminal-pos`, canal `counter`/`waiter`). */
describe('PosCheckoutPanelComponent — modo terminal-pos', () => {
  let fixture: ComponentFixture<PosCheckoutPanelComponent>;
  let store: PosTerminalStore;
  let http: HttpTestingController;
  let toast: ToastService;

  /**
   * spec 073, FR-001: el panel pide `GET /orders/{id}/checkout-preview` al
   * seleccionar el pedido de mostrador. Responde a cualquier petición de
   * preview pendiente con el desglose indicado (por defecto sin descuento,
   * total $10.000 — el subtotal de `manualOrder()`).
   */
  async function flushPreview(over: Partial<Record<string, string>> = {}): Promise<void> {
    for (const req of http.match((r) => r.url.endsWith('/checkout-preview'))) {
      req.flush({
        subtotal: '10000.00',
        discount: '0.00',
        delivery_fee: '0.00',
        total: '10000.00',
        promotion_evaluated_at: '2026-08-20T10:00:00Z',
        ...over,
      });
    }
    // El effect dispara `loadCheckoutPreview()` en fire-and-forget: `whenStable()`
    // no basta para su continuación async, hace falta un tick de macrotarea.
    await new Promise((r) => setTimeout(r));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [PosCheckoutPanelComponent],
      providers: [
        PosTerminalStore,
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(new QueryClient()),
        {
          provide: PromotionService,
          useValue: {
            loadActive: () => {},
            activePromotions: () => [],
            ready: () => false,
            now: () => new Date(),
          },
        },
      ],
    });

    fixture = TestBed.createComponent(PosCheckoutPanelComponent);
    store = TestBed.inject(PosTerminalStore);
    http = TestBed.inject(HttpTestingController);
    toast = TestBed.inject(ToastService);

    TestBed.inject(CashService).shift.set({
      id: 'shift-1',
      cash_register_id: 'r1',
      user_id: 'u1',
      opening_amount: '0',
      opened_at: '2026-08-20T08:00:00',
      status: 'open',
    } as CashShift);
    TestBed.inject(PaymentMethodService).methods.set(methods);
    TestBed.inject(PaymentMethodService).checkoutOptions.set(checkoutOptions);

    store.orders.set([manualOrder()]);
    store.selectedTableId.set('t1');
    store.selectedOrderId.set('o1');
    fixture.detectChanges();
    await fixture.whenStable(); // deja correr el effect que pide el preview
    await flushPreview();
  });

  afterEach(() => http.verify());

  /** El "Método de pago" de `app-payment-input` ya no es un `<select>` --
   *  son botones seleccionables (`app-selectable-button`), a pedido del
   *  usuario. */
  const paymentMethodGroups = (): HTMLElement[] =>
    Array.from(fixture.nativeElement.querySelectorAll('[data-testid="payment-method-group"]'));
  async function choosePaymentMethod(methodId: string, lineIndex = 0): Promise<void> {
    const boton = Array.from(
      paymentMethodGroups()[lineIndex].querySelectorAll('[data-testid="payment-method-option"]'),
    ).find((b) => (b as HTMLElement).getAttribute('data-value') === methodId) as HTMLButtonElement;
    boton.click();
    await fixture.whenStable();
    fixture.detectChanges();
  }
  function activeMethodId(lineIndex = 0): string | null {
    const activo = Array.from(
      paymentMethodGroups()[lineIndex].querySelectorAll('[data-testid="payment-method-option"]'),
    ).find((b) => (b as HTMLElement).getAttribute('aria-pressed') === 'true');
    return activo ? (activo as HTMLElement).getAttribute('data-value') : null;
  }
  // `app-money-input` (spec 035) renderiza su <input> como
  // `type="text" inputmode="decimal"` — no `type="number"` (selector obsoleto
  // de antes de que ese componente reemplazara el campo de importe, spec 057
  // research.md Decisión 5). `inputmode="decimal"` es exclusivo de ese
  // campo, así que sigue distinguiéndolo de "Facturar a nombre de" (también
  // `type="text"`, sin `inputmode`).
  const numberInputs = (): HTMLInputElement[] =>
    Array.from(fixture.nativeElement.querySelectorAll('input[inputmode="decimal"]'));
  const textInputs = (): HTMLInputElement[] =>
    Array.from(fixture.nativeElement.querySelectorAll('input[type="text"]'));

  async function fill(el: HTMLSelectElement | HTMLInputElement, value: string): Promise<void> {
    el.value = value;
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input'));
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('el nombre de facturación va por defecto "Consumidor Final", en modo solo lectura (spec 058, FR-001)', () => {
    const billingInput = textInputs().find((i) => i.placeholder === 'Consumidor Final');
    expect(billingInput).toBeDefined();
    expect(billingInput!.value).toBe('Consumidor Final');
    expect(billingInput!.readOnly).toBe(true);
  });

  it('spec 058, FR-001/FR-002: el botón "editar" habilita el nombre de facturación, y vuelve a solo lectura al perder foco', async () => {
    const editButton = Array.from(fixture.nativeElement.querySelectorAll('button')).find(
      (b) => (b as HTMLButtonElement).getAttribute('aria-label') === 'Editar nombre de facturación',
    ) as HTMLButtonElement;
    expect(editButton).toBeDefined();

    const billingInput = () => textInputs().find((i) => i.placeholder === 'Consumidor Final')!;
    expect(billingInput().readOnly).toBe(true);

    editButton.click();
    fixture.detectChanges();
    expect(billingInput().readOnly).toBe(false);

    await fill(billingInput(), 'María Pérez');
    billingInput().dispatchEvent(new Event('blur'));
    fixture.detectChanges();

    expect(billingInput().readOnly).toBe(true);
    expect(billingInput().value).toBe('María Pérez');
  });

  it('spec 058, research.md Decisión 2: el modo edición del nombre de facturación se reinicia al cambiar de pedido seleccionado', async () => {
    const editButton = Array.from(fixture.nativeElement.querySelectorAll('button')).find(
      (b) => (b as HTMLButtonElement).getAttribute('aria-label') === 'Editar nombre de facturación',
    ) as HTMLButtonElement;
    editButton.click();
    fixture.detectChanges();
    expect(textInputs().find((i) => i.placeholder === 'Consumidor Final')!.readOnly).toBe(false);

    store.orders.set([manualOrder(), { ...manualOrder(), id: 'o2' }]);
    store.selectedOrderId.set('o2');
    fixture.detectChanges();
    await fixture.whenStable();
    await flushPreview(); // spec 073: la nueva selección repide el preview

    expect(textInputs().find((i) => i.placeholder === 'Consumidor Final')!.readOnly).toBe(true);
  });

  it('en efectivo muestra el cambio calculado antes de cobrar (T026)', async () => {
    await choosePaymentMethod('pm-cash');
    await fill(numberInputs()[0], '15000');

    // Spec 112: "Cambio", no "Vuelto" -- el texto literal de la Historia 3.
    expect(fixture.nativeElement.textContent).toContain('Cambio');
    expect(fixture.nativeElement.textContent).toContain('5.000');
  });

  it('con datáfono/transferencia no hay ningún paso de comprobante ni revisión (T026)', async () => {
    await choosePaymentMethod('pm-transfer');

    expect(fixture.nativeElement.querySelector('input[type="file"]')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('comprobante');
    expect(fixture.nativeElement.textContent).not.toContain('Pendiente de revisión');
  });

  it('con datáfono/transferencia, el importe se precarga en el total exacto (spec 112: editable, para permitir un pago mixto)', async () => {
    await choosePaymentMethod('pm-transfer');

    expect(numberInputs()[0].disabled).toBe(false);
    expect(numberInputs()[0].value).toBe('10.000');
  });

  it('cobra, factura y envía a cocina con "checkout-and-send" (T025, texto de botón "Cobrar" spec 058 FR-004)', async () => {
    await choosePaymentMethod('pm-cash');
    await fill(numberInputs()[0], '10000');

    const button = Array.from(fixture.nativeElement.querySelectorAll('button')).find(
      (b) => (b as HTMLButtonElement).textContent?.trim() === 'Cobrar',
    ) as HTMLButtonElement;
    expect(button.disabled).toBe(false);

    button.click();
    // spec 073, FR-007: `checkout()` repide el preview justo antes de someter.
    await new Promise((r) => setTimeout(r));
    await flushPreview(); // mismo total → sin reconfirmación
    await fixture.whenStable();

    const req = http.expectOne(`${API}/orders/o1/checkout-and-send`);
    expect(req.request.body.version).toBe(1);
    expect(req.request.body.cash_shift_id).toBe('shift-1');
    expect(req.request.body.billing_customer_name).toBe('Consumidor Final');
    req.flush({
      id: 's1',
      total: '10000',
      customer_name: 'Consumidor Final',
      status: 'paid',
      sold_at: '2026-08-20T10:05:00',
      items: [],
      payments: [],
    } as unknown as Sale);
    await fixture.whenStable();
  });

  // El click real dispara `printReceiptHtml` (iframe + `window.print`), que
  // en jsdom deja un listener asíncrono colgado y hace que el runner de esta
  // suite (Angular + Vitest, sin soporte de `vi.mock` para imports relativos)
  // rompa el siguiente test al recomputar señales sobre un injector ya
  // destruido — por eso, igual que "Imprimir Pre-cuenta" (T032) aquí abajo,
  // este test solo comprueba la presencia del botón; la lógica real de
  // caché/red/toast (T033) se prueba sin pasar por el DOM ni por
  // `printReceiptHtml`, directamente sobre `PosTerminalStore.resolveSaleForOrder`
  // en `pos-terminal.store.spec.ts`.
  it('spec 058, FR-007: no ofrece "Imprimir Factura" mientras el cobro sigue pendiente, aunque ya haya cuenta de sesión', () => {
    const reprintButton = (): HTMLButtonElement | undefined =>
      Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
        (b as HTMLButtonElement).textContent?.includes('Imprimir Factura'),
      ) as HTMLButtonElement | undefined;

    expect(reprintButton()).toBeUndefined(); // sin `sessionBill`, todavía no hay dónde anclarlo

    store.sessionBill.set({
      table_session_id: 'ts1',
      dining_table_id: 't1',
      total: '10000',
      order_ids: ['o1'],
      split: [],
    });
    fixture.detectChanges();

    // El pedido sigue 'pendiente' (cobro aún no efectuado): "Imprimir Factura" es una
    // acción post-cobro y no debe verse todavía, aunque ya exista `sessionBill`
    // (spec 058, FR-007 — endurece lo que probaba T033/spec 029 antes de este ajuste).
    expect(reprintButton()).toBeUndefined();
  });

  it('spec 046, FR-005/FR-006/SC-004: "Dividir la cuenta entre varias personas" ya no existe en el panel de mostrador', () => {
    // Sin sessionBill: rama "+ Crear pedido nuevo" / cobro editable sin cuenta todavía.
    expect(fixture.nativeElement.textContent).not.toContain(
      'Dividir la cuenta entre varias personas',
    );

    // Con sessionBill: hoy ahí vivía el botón, junto a "Liberar Mesa"/"Imprimir Factura".
    store.sessionBill.set({
      table_session_id: 'ts1',
      dining_table_id: 't1',
      total: '10000',
      order_ids: ['o1'],
      split: [
        { participant_id: 'p1', display_label: 'Ana', subtotal: '5000', items: [], discount: '0' },
        { participant_id: 'p2', display_label: 'Luis', subtotal: '5000', items: [], discount: '0' },
      ],
    });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).not.toContain(
      'Dividir la cuenta entre varias personas',
    );
  });

  it('spec 046, FR-001/SC-001: "Liberar Mesa" no se muestra mientras la mesa tiene un pago pendiente de confirmar', () => {
    store.sessionBill.set({
      table_session_id: 'ts1',
      dining_table_id: 't1',
      total: '10000',
      order_ids: ['o1'],
      split: [],
    });
    // Pedido QR 'pendiente' en la misma mesa: pone a centralState() en 'validar-pago'.
    // 'o1' (el pedido propio de este panel, ya seleccionado en el beforeEach)
    // sigue siendo el seleccionado -- 'o2' no lo está, así que su tarjeta de
    // revisión no se renderiza aquí (solo se ve al entrar puntualmente a su
    // pestaña), pero "Liberar Mesa" igual se oculta por el mismo
    // `centralState() === 'validar-pago'`.
    store.orders.set([
      manualOrder(),
      { ...manualOrder(), id: 'o2', channel: 'QR_MENU', status: 'pendiente' },
    ]);
    fixture.detectChanges();

    const button = Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
      (b as HTMLButtonElement).textContent?.includes('Liberar Mesa'),
    );
    expect(button).toBeUndefined();
  });

  it('spec 058, FR-007: "Liberar Mesa" sigue oculto tras confirmarse el pago pendiente, mientras el pedido propio siga sin cobrar', () => {
    store.sessionBill.set({
      table_session_id: 'ts1',
      dining_table_id: 't1',
      total: '10000',
      order_ids: ['o1'],
      split: [],
    });
    store.orders.set([
      manualOrder(),
      { ...manualOrder(), id: 'o2', channel: 'QR_MENU', status: 'pendiente' },
    ]);
    fixture.detectChanges();
    expect(
      Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
        (b as HTMLButtonElement).textContent?.includes('Liberar Mesa'),
      ),
    ).toBeUndefined();

    // Confirmar el pago pendiente: la orden QR ya no queda 'pendiente' para esa mesa.
    store.orders.set([manualOrder()]);
    fixture.detectChanges();

    // 'o1' (el pedido propio de este panel) sigue 'pendiente' -- el cobro sigue
    // pendiente, así que "Liberar Mesa" no reaparece todavía: la regla nueva de
    // spec 058 (FR-007) es más estricta que la de spec 046, que solo miraba si
    // había OTRO pago QR pendiente de confirmar en la mesa.
    const button = Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
      (b as HTMLButtonElement).textContent?.includes('Liberar Mesa'),
    );
    expect(button).toBeUndefined();
  });

  it('T032: ofrece "Imprimir Pre-cuenta" cuando hay cuenta de sesión', () => {
    store.sessionBill.set({
      table_session_id: 'ts1',
      dining_table_id: 't1',
      total: '10000',
      order_ids: ['o1'],
      split: [],
    });
    fixture.detectChanges();

    const button = Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
      (b as HTMLButtonElement).textContent?.includes('Imprimir Pre-cuenta'),
    );
    expect(button).toBeDefined();
  });

  /** Spec 147 ciclo 2 (a pedido del usuario): ya no hay un botón "Entregar
   *  pedido" propio junto a una revisión de pago QR -- esa pantalla se
   *  retiró entera (`app-payment-attempt-review-panel` ya no se monta
   *  aquí). "Entregar" sigue viviendo solo en la cabecera del pedido. */
  it('no ofrece "Entregar pedido" sobre un pago QR pendiente (retirado, spec 147 ciclo 2: ya se entrega desde la cabecera del pedido)', async () => {
    const qrPending = {
      ...manualOrder(),
      id: 'o2',
      channel: 'QR_MENU',
      status: 'pendiente',
    } as DiningOrder;
    store.orders.set([qrPending]);
    store.selectedOrderId.set('o2');
    await flushPreview();
    await fixture.whenStable();
    fixture.detectChanges();
    // Un segundo round de `checkout-preview` puede quedar en vuelo (mismo
    // comportamiento preexistente, ajeno a este test).
    await flushPreview();

    // Segunda vuelta (a pedido del usuario): este pedido QR 'pendiente' ya
    // cae en showSessionCharge() (editable), que dispara la búsqueda de su
    // intento de pago para precargar el panel -- ajeno a lo que este test
    // verifica, solo se drena para no dejar la petición sin responder.
    const pending = http.match((x) => x.url === `${API}/orders/o2/payment-attempts`);
    for (const r of pending) r.flush([]);

    const button = Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
      (b as HTMLButtonElement).textContent?.includes('Entregar pedido'),
    );
    expect(button).toBeUndefined();
  });

  // ── spec 078 (US3/US4, FR-025; research.md D5) ──────────────────────────────

  it('el panel apilado va min-w-0, sin scroll ni techo propios por debajo de lg (a pedido del usuario: un solo scroll para toda la columna); desde lg es su propia columna al 40% con scroll propio', () => {
    // Las clases viven en el HOST (`fixture.nativeElement` ES
    // <app-pos-checkout-panel>), no en un <div> del template -- ver el
    // comentario del `host: {}` en el componente sobre por qué un <div>
    // interno nunca participa en el flex del padre.
    const wrapper = fixture.nativeElement as HTMLElement;
    expect(wrapper.className).toContain('min-w-0');
    // Por debajo de lg no tiene scroll ni techo SIN prefijo -- antes tenía su
    // propia zona con overflow-y-auto y un techo (max-h-[…]), otra caja
    // interna recortando su contenido aparte del carrito. Ahora crece a su
    // alto natural; el scroll único vive en la columna de detalle
    // (table-sessions.component.ts).
    const classes = wrapper.className.split(/\s+/);
    expect(classes).not.toContain('overflow-y-auto');
    expect(classes.some((c) => /^max-h-\[/.test(c))).toBe(false);
    // Desde lg: columna aparte al 40% del ancho con su propio scroll (a
    // pedido del usuario, layout de dos columnas en desktop).
    expect(classes).toContain('lg:w-[40%]');
    expect(classes).toContain('lg:overflow-y-auto');
  });

  it('los botones de acción post-cobro quedan shrink-0', () => {
    store.sessionBill.set({
      table_session_id: 'ts1',
      dining_table_id: 't1',
      total: '10000',
      order_ids: ['o1'],
      split: [],
    });
    fixture.detectChanges();
    const printBtn = Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
      (b as HTMLButtonElement).textContent?.includes('Imprimir Pre-cuenta'),
    ) as HTMLButtonElement | undefined;
    if (printBtn) {
      expect((printBtn.parentElement as HTMLElement).className).toContain('shrink-0');
    }
  });

  it('spec 029 hotfix #4: "Rechazar pedido" pide confirmación y cancela sin venta ni movimiento de caja', async () => {
    const confirm = TestBed.inject(ConfirmService);

    const button = Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
      (b as HTMLButtonElement).textContent?.includes('Rechazar pedido'),
    ) as HTMLButtonElement;
    expect(button).toBeDefined();

    button.click();
    confirm.respond(true);
    await Promise.resolve();

    const req = http.expectOne(`${API}/orders/o1/cancel`);
    expect(req.request.body).toEqual({ motivo: 'Rechazado desde terminal' });
    req.flush({ detail: 'boom' }, { status: 409, statusText: 'Conflict' });
    await fixture.whenStable();
  });

  // ─── spec 073 (US1): el importe lo manda el backend (checkoutPreview) ─────────

  /** Fija el preview directamente en la señal (sin pasar por HTTP) — para
   *  aserciones de render puro. */
  function setPreview(
    subtotal: string,
    discount: string,
    total: string,
    deliveryFee = '0.00',
  ): void {
    store.checkoutPreview.set({
      subtotal,
      discount,
      delivery_fee: deliveryFee,
      total,
      promotion_evaluated_at: '2026-09-02T19:59:00Z',
    });
    fixture.detectChanges();
  }

  const cobrarButton = (): HTMLButtonElement =>
    Array.from(fixture.nativeElement.querySelectorAll('button')).find(
      (b) => (b as HTMLButtonElement).textContent?.trim() === 'Cobrar',
    ) as HTMLButtonElement;

  it('FR-004 (spec 115, A-131): muestra Subtotal y Total ambos en $8.000 (ya neto), sin fila "Descuento" ni el bruto 16.000', () => {
    setPreview('16000.00', '8000.00', '8000.00');
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Subtotal');
    expect(text).not.toContain('16.000');
    expect(text).not.toContain('Descuento');
    expect(text).toContain('8.000');
    expect(text).toContain('Total');
  });

  it('FR-005: $8.000 en efectivo → sin faltante, vuelto $0, "Cobrar" habilitado (Scenario 2)', async () => {
    setPreview('16000.00', '8000.00', '8000.00');
    await choosePaymentMethod('pm-cash');
    await fill(numberInputs()[0], '8000');

    expect(fixture.nativeElement.textContent).not.toContain('Faltan');
    expect(cobrarButton().disabled).toBe(false);
  });

  it('FR-005: $10.000 en efectivo sobre un total de $8.000 → cambio $2.000 (Scenario 3)', async () => {
    setPreview('16000.00', '8000.00', '8000.00');
    await choosePaymentMethod('pm-cash');
    await fill(numberInputs()[0], '10000');

    // Spec 112: "Cambio", no "Vuelto" -- el texto literal de la Historia 3.
    expect(fixture.nativeElement.textContent).toContain('Cambio');
    expect(fixture.nativeElement.textContent).toContain('2.000');
  });

  it('FR-005: $5.000 sobre un total de $8.000 → "Faltan $3.000", "Cobrar" deshabilitado (Scenario 4)', async () => {
    setPreview('16000.00', '8000.00', '8000.00');
    await choosePaymentMethod('pm-cash');
    await fill(numberInputs()[0], '5000');

    expect(fixture.nativeElement.textContent).toContain('Faltan');
    expect(fixture.nativeElement.textContent).toContain('3.000');
    expect(cobrarButton().disabled).toBe(true);
  });

  it('FR-007a: mientras se calcula el total, muestra "Calculando" y "Cobrar" deshabilitado', async () => {
    store.checkoutPreview.set(null);
    store.checkoutPreviewLoading.set(true);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Calculando el total');
    expect(cobrarButton().disabled).toBe(true);
    // No hay campo de pago mientras no llegó el total (nunca un total provisional).
    expect(fixture.nativeElement.querySelector('app-payment-input')).toBeNull();

    store.checkoutPreviewLoading.set(false);
  });

  it('spec 089 (A-96, FR-027/FR-028): si el total cambió justo antes de cobrar, NO abre modal: avisa dentro del panel y no somete el pago; el segundo Cobrar cobra el importe visible', async () => {
    // Antes (spec 073, FR-007) esto abría el modal "El total cambió" y exigía confirmarlo.
    const confirm = TestBed.inject(ConfirmService);
    setPreview('16000.00', '8000.00', '8000.00');
    await fixture.whenStable();
    fixture.detectChanges();

    await choosePaymentMethod('pm-cash');
    await fill(numberInputs()[0], '8000');

    cobrarButton().click();
    await new Promise((r) => setTimeout(r));
    // El re-chequeo del preview devuelve otro total (causa externa).
    await flushPreview({ subtotal: '16000.00', discount: '0.00', total: '16000.00' });
    await fixture.whenStable();
    fixture.detectChanges();

    // Sin diálogo, sin cobro, con aviso no bloqueante dentro del panel.
    expect(confirm.state()).toBeNull();
    http.expectNone(`${API}/orders/o1/checkout-and-send`);
    const aviso = fixture.nativeElement.querySelector(
      '[data-testid="total-cambio-aviso"]',
    ) as HTMLElement;
    expect(aviso).toBeTruthy();
    expect(aviso.textContent).toContain('El total cambió');
    expect(aviso.textContent).toContain('vuelve a pulsar Cobrar');
    expect(cobrarButton().textContent).toContain('Cobrar');
  });

  it('spec 089 (A-96, FR-026): mientras la cifra sea un estimado, Cobrar está deshabilitado y el panel dice "actualizando…"', async () => {
    setPreview('20000.00', '0.00', '20000.00');
    await fixture.whenStable();
    fixture.detectChanges();
    await choosePaymentMethod('pm-cash');
    await fill(numberInputs()[0], '25000');
    expect(cobrarButton().disabled).toBe(false);

    // Se agregó una gaseosa de $5.000 y el servidor aún no confirma.
    store.checkoutPreviewEstimate.set({ subtotal: 25000, total: 25000 });
    fixture.detectChanges();

    expect(cobrarButton().disabled).toBe(true);
    const texto = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(texto).toContain('25.000');
    expect(fixture.nativeElement.querySelector('[data-testid="total-actualizando"]')).toBeTruthy();

    // Llega la cifra confirmada: se limpia el estimado y Cobrar vuelve.
    store.checkoutPreviewEstimate.set(null);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="total-actualizando"]')).toBeNull();
  });

  it('spec 089 (A-96): Cobrar con un estimado en curso no llama al backend', async () => {
    setPreview('20000.00', '0.00', '20000.00');
    store.checkoutPreviewEstimate.set({ subtotal: 25000, total: 25000 });
    fixture.detectChanges();

    await fixture.componentInstance.checkout();

    http.expectNone(`${API}/orders/o1/checkout-preview`);
    http.expectNone(`${API}/orders/o1/checkout-and-send`);
  });

  // ─── spec 073 (US2): método no efectivo precargado al total real ─────────────

  it('FR-006 (US2 Scenario 1): con un método no efectivo, el importe se precarga al total con descuento ($8.000), no al pleno', async () => {
    setPreview('16000.00', '8000.00', '8000.00');

    await choosePaymentMethod('pm-transfer');

    // `payment-input` precarga `this.total` = previewTotal() = 8000. Formateado
    // como "8.000". Editable desde spec 112, para permitir pago mixto.
    expect(numberInputs()[0].value).toBe('8.000');
  });

  it('FR-001 (US2 Scenario 2): "Cobrar" con transferencia llama a checkout-and-send por $8.000', async () => {
    setPreview('16000.00', '8000.00', '8000.00');
    await choosePaymentMethod('pm-transfer');

    cobrarButton().click();
    await new Promise((r) => setTimeout(r));
    await flushPreview({ subtotal: '16000.00', discount: '8000.00', total: '8000.00' });

    // (el resto del flujo de checkoutAndSend — recibo/reload — no se ejercita
    // aquí: TenantInfoService no está mockeado en este describe, igual que el
    // test "checkout-and-send (T025)" existente.)
    const req = http.expectOne(`${API}/orders/o1/checkout-and-send`);
    expect(req.request.body.payments[0].amount).toBe(8000);
    req.flush({
      id: 's1',
      total: '8000',
      customer_name: 'Consumidor Final',
      status: 'paid',
      sold_at: '2026-08-20T10:05:00',
      items: [],
      payments: [],
    } as unknown as Sale);
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();
  });

  // ─── spec 073 (US3): para llevar / domicilio, con la fila Domicilio ──────────

  it('US3 Scenario 1: orden para llevar con promoción → total con descuento, sin fila Domicilio', () => {
    setPreview('16000.00', '8000.00', '8000.00'); // delivery_fee 0
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('8.000');
    expect(text).not.toContain('Domicilio');
  });

  it('US3 Scenario 2: domicilio con envío $5.000 sin promoción → fila "Domicilio" visible, total la incluye', () => {
    setPreview('10000.00', '0.00', '15000.00', '5000.00');
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Domicilio');
    expect(text).toContain('5.000');
    expect(text).toContain('15.000'); // total incluye el domicilio
    expect(text).not.toContain('Descuento'); // sin promoción, sin fila
  });

  it('US3 Scenario 3 (spec 115, A-131): domicilio + promoción → Subtotal ya neto 8.000 / Domicilio 5.000 / Total 13.000, sin fila Descuento ni el bruto 16.000', () => {
    setPreview('16000.00', '8000.00', '13000.00', '5000.00');
    const text = fixture.nativeElement.textContent as string;
    expect(text).not.toContain('Descuento');
    expect(text).not.toContain('16.000');
    expect(text).toContain('Domicilio');
    expect(text).toContain('8.000');
    expect(text).toContain('5.000');
    expect(text).toContain('13.000');
  });
});

/**
 * Spec 110: mesa `status === 'ocupada'` (sesión abierta) sin ningún pedido
 * vivo -- p. ej. se rechazó el único pedido manual antes de que cocina
 * recibiera algo. El computed `centralState()` del store ya distingue este
 * caso de una mesa realmente libre (`pos-terminal.store.spec.ts`); aquí se
 * prueba que, una vez que la columna de detalle se muestra, este panel
 * ofrece "Liberar Mesa" como única acción y NO el CTA "+ Crear pedido
 * nuevo"/"Pedido de mostrador" (que duplicaría el mismo CTA que ya vive en
 * la sub-barra de la página para esta misma mesa).
 */
describe('PosCheckoutPanelComponent — mesa ocupada sin pedido (spec 110)', () => {
  let fixture: ComponentFixture<PosCheckoutPanelComponent>;
  let store: PosTerminalStore;
  let http: HttpTestingController;

  function liberarMesaButton(): HTMLButtonElement | undefined {
    return Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
      (b as HTMLButtonElement).textContent?.includes('Liberar Mesa'),
    ) as HTMLButtonElement | undefined;
  }

  beforeEach(async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [PosCheckoutPanelComponent],
      providers: [
        PosTerminalStore,
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(new QueryClient()),
        {
          provide: PromotionService,
          useValue: {
            loadActive: () => {},
            activePromotions: () => [],
            ready: () => false,
            now: () => new Date(),
          },
        },
      ],
    });

    fixture = TestBed.createComponent(PosCheckoutPanelComponent);
    store = TestBed.inject(PosTerminalStore);
    http = TestBed.inject(HttpTestingController);

    TestBed.inject(CashService).shift.set({
      id: 'shift-1',
      cash_register_id: 'r1',
      user_id: 'u1',
      opening_amount: '0',
      opened_at: '2026-08-20T08:00:00',
      status: 'open',
    } as CashShift);
    TestBed.inject(PaymentMethodService).methods.set(methods);
    TestBed.inject(PaymentMethodService).checkoutOptions.set(checkoutOptions);

    // Mesa ocupada, sin ningún pedido vivo seleccionado -- igual que deja
    // `release_paid_session`/`compute_bill` en el backend: la sesión existe
    // y la cuenta se calcula con total 0, sin pedidos. `table.status`
    // 'ocupada' es lo que hace que centralState() caiga en
    // 'ocupada-sin-pedido' en vez de 'mesa-libre' (ver pos-terminal.store.ts).
    TestBed.inject(TableService).tables.set([
      { id: 't1', number: 3, name: null, qr_token: 'qr-t1', active: true, status: 'ocupada' },
    ]);
    store.orders.set([]);
    store.selectedTableId.set('t1');
    store.sessionBill.set({
      table_session_id: 'ts1',
      dining_table_id: 't1',
      total: '0',
      order_ids: [],
      split: [],
    });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('ofrece "Liberar Mesa"', () => {
    expect(liberarMesaButton()).toBeDefined();
  });

  it('NO muestra "Pedido de mostrador" ni "+ Crear pedido nuevo" (ya los ofrece la sub-barra de la página)', () => {
    const texto = fixture.nativeElement.textContent as string;
    expect(texto).not.toContain('Pedido de mostrador');
    expect(texto).not.toContain('Crear pedido nuevo');
  });

  it('"Liberar Mesa" pide confirmación y luego la liberación de la sesión de la mesa (mismo endpoint que con pedidos)', async () => {
    const confirm = TestBed.inject(ConfirmService);

    liberarMesaButton()?.click();
    fixture.detectChanges();
    confirm.respond(true);
    await Promise.resolve();

    // Mismo patrón que el T035 de "pedido ya en cocina" más abajo: se
    // responde con un 409 para no tener que simular además todas las
    // peticiones de `reload()` que dispara el camino de éxito -- lo que
    // importa aquí es que el botón sí exista y pida la liberación de la
    // sesión correcta, no repetir esa otra cobertura.
    const req = http.expectOne(`${API}/table-sessions/ts1/release`);
    req.flush(
      { detail: { error: 'Quedan ítems sin terminar en cocina' } },
      { status: 409, statusText: 'Conflict' },
    );
    await fixture.whenStable();
  });

  it('"Liberar Mesa" no libera si se cancela la confirmación', async () => {
    const confirm = TestBed.inject(ConfirmService);

    liberarMesaButton()?.click();
    fixture.detectChanges();
    confirm.respond(false);
    await Promise.resolve();

    http.expectNone(`${API}/table-sessions/ts1/release`);
  });
});

/**
 * Spec 029, hotfix #3: un pedido de mesero que ya se envió a cocina
 * (`status !== 'pendiente'`) no se puede cobrar con checkout-and-send — el
 * backend lo rechaza con 409 ("Solo se cobra y envía pedidos en
 * 'pendiente'"), dejándolo `abierta` para siempre sin factura. Debe cobrarse
 * cerrando la sesión de mesa (`app-session-bill-panel`, `readOnly=false`),
 * el mismo mecanismo que el modo `resumen` ya usa en solo lectura.
 */
describe('PosCheckoutPanelComponent — pedido ya en cocina, cobro por sesión de mesa', () => {
  let fixture: ComponentFixture<PosCheckoutPanelComponent>;
  let store: PosTerminalStore;
  let http: HttpTestingController;
  let toast: ToastService;

  function abiertaOrder(estado: 'entregado' | 'pendiente' = 'entregado'): DiningOrder {
    return {
      id: 'o1',
      channel: 'POS',
      status: 'entregado',
      version: 1,
      dining_table_id: 't1',
      customer_name: null,
      created_at: '2026-08-21T10:00:00',
      items: [
        {
          id: 'i1',
          product_variant_id: 'v1',
          quantity: 1,
          unit_price: '10000',
          estado_cocina: estado,
        },
      ],
    } as DiningOrder;
  }

  const bill = {
    table_session_id: 'ts1',
    dining_table_id: 't1',
    total: '10000',
    order_ids: ['o1'],
    split: [
      { participant_id: null, display_label: null, subtotal: '10000', discount: '0', items: [] },
    ],
  };

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [PosCheckoutPanelComponent],
      providers: [
        PosTerminalStore,
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(new QueryClient()),
        {
          provide: PromotionService,
          useValue: {
            loadActive: () => {},
            activePromotions: () => [],
            ready: () => false,
            now: () => new Date(),
          },
        },
      ],
    });

    fixture = TestBed.createComponent(PosCheckoutPanelComponent);
    store = TestBed.inject(PosTerminalStore);
    http = TestBed.inject(HttpTestingController);
    toast = TestBed.inject(ToastService);

    TestBed.inject(CashService).shift.set({
      id: 'shift-1',
      cash_register_id: 'r1',
      user_id: 'u1',
      opening_amount: '0',
      opened_at: '2026-08-20T08:00:00',
      status: 'open',
    } as CashShift);
    TestBed.inject(PaymentMethodService).methods.set(methods);
    TestBed.inject(PaymentMethodService).checkoutOptions.set(checkoutOptions);

    store.orders.set([abiertaOrder()]);
    store.selectedTableId.set('t1');
    store.selectedOrderId.set('o1');
    store.sessionBill.set(bill as unknown as ReturnType<PosTerminalStore['sessionBill']>);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  const paymentMethodGroups = (): HTMLElement[] =>
    Array.from(fixture.nativeElement.querySelectorAll('[data-testid="payment-method-group"]'));
  async function choosePaymentMethod(methodId: string, lineIndex = 0): Promise<void> {
    const boton = Array.from(
      paymentMethodGroups()[lineIndex].querySelectorAll('[data-testid="payment-method-option"]'),
    ).find((b) => (b as HTMLElement).getAttribute('data-value') === methodId) as HTMLButtonElement;
    boton.click();
    await fixture.whenStable();
    fixture.detectChanges();
  }
  function activeMethodId(lineIndex = 0): string | null {
    const activo = Array.from(
      paymentMethodGroups()[lineIndex].querySelectorAll('[data-testid="payment-method-option"]'),
    ).find((b) => (b as HTMLElement).getAttribute('aria-pressed') === 'true');
    return activo ? (activo as HTMLElement).getAttribute('data-value') : null;
  }

  it('muestra el panel de cobro por sesión ("Cobrar", sin cerrar la mesa), no el de checkout-and-send', () => {
    // spec 147 ciclo 2, a pedido del usuario: un pedido entregado se cobra sin
    // liberar la mesa de inmediato -- "Cobrar y cerrar mesa" ya no aplica aquí.
    const texto = fixture.nativeElement.textContent as string;
    expect(texto).toContain('Cobrar');
    expect(texto).not.toContain('Cobrar y cerrar mesa');
    expect(texto).not.toContain('Cobrar, Facturar y Enviar a Cocina');
  });

  it('regresión: "checkout-inline-column" conserva lg:flex/lg:flex-col fijos sin dividir cuenta -- el cobro normal no debe depender de billSplitOpen() para verse en escritorio', () => {
    // Bug real reportado en vivo: al hacer depender "hidden" de
    // billSplitOpen() se quitaron también las clases fijas "lg:flex
    // lg:flex-col" que mantenían la columna visible en escritorio durante
    // el cobro normal -- la columna derecha quedaba vacía y no se podía
    // cobrar. lg:flex/lg:flex-col deben seguir presentes SIEMPRE (Tailwind
    // las aplica a partir de lg sin importar "hidden"), solo "hidden" en
    // móvil depende de billSplitOpen().
    const column = fixture.nativeElement.querySelector(
      '[data-testid="checkout-inline-column"]',
    ) as HTMLElement;
    expect(column.classList.contains('hidden')).toBe(true);
    expect(column.classList.contains('lg:flex')).toBe(true);
    expect(column.classList.contains('lg:flex-col')).toBe(true);
  });

  it('HU-018 (a pedido del usuario): mientras se divide la cuenta, este panel reemplaza el cobro por un resumen de "Cuentas" -- sin método de pago ni "Cobrar"', () => {
    // canSplitSelectedOrder() exige 2+ unidades facturables -- abiertaOrder()
    // trae una sola unidad, así que se reemplaza el pedido por uno con 2.
    store.orders.set([
      { ...abiertaOrder(), items: [{ ...abiertaOrder().items![0], quantity: 2 }] },
    ]);
    fixture.detectChanges();
    store.openBillSplit();
    fixture.detectChanges();

    const texto = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(texto).toContain('Cuentas (0)');
    expect(texto).not.toContain('Método de pago');
    expect(paymentMethodGroups()).toHaveLength(0);
    const botones = Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[];
    expect(botones.find((b) => b.textContent?.includes('Cobrar'))).toBeUndefined();
    expect(botones.find((b) => b.textContent?.includes('Liberar Mesa'))).toBeUndefined();

    // Las cuentas que se van creando en el picker de la izquierda
    // (pos-terminal.store.ts) aparecen reflejadas acá.
    store.createDraftAccountFromLines([store.billSplitPoolLines()[0].key]);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Cuenta A');
  });

  it('HU-018 (a pedido del usuario): en móvil, mientras se divide la cuenta, este panel se ve apilado en la misma vista, sin barra fija ni hoja modal', () => {
    // canSplitSelectedOrder() exige 2+ unidades facturables.
    store.orders.set([
      { ...abiertaOrder(), items: [{ ...abiertaOrder().items![0], quantity: 2 }] },
    ]);
    fixture.detectChanges();

    const inlineColumn = (): HTMLElement =>
      fixture.nativeElement.querySelector('[data-testid="checkout-inline-column"]');

    // Sin dividir cuenta (estado normal de este describe, con sessionBill ya
    // cargado -- showMobileBar() ya es true): la columna queda oculta por
    // debajo de lg, a favor de la barra/hoja móvil -- sin cambios de
    // comportamiento para el resto de los modos.
    expect(inlineColumn().classList.contains('hidden')).toBe(true);

    store.openBillSplit();
    fixture.detectChanges();

    // Con la cuenta dividiéndose, la misma columna se ve también por debajo
    // de lg (sin "hidden") -- ni la hoja modal ni la barra fija se
    // renderizan, aunque showMobileBar() siga siendo true.
    expect(inlineColumn().classList.contains('hidden')).toBe(false);
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();
    const botones = Array.from(
      fixture.nativeElement.querySelectorAll('button'),
    ) as HTMLButtonElement[];
    expect(
      botones.find((b) => b.getAttribute('aria-label')?.startsWith('Cuenta de la mesa')),
    ).toBeUndefined();
  });

  it('spec 058, FR-008: "Imprimir Factura" y "Liberar Mesa" aparecen una vez cobrado el pedido entregado (spec 147 ciclo 2)', () => {
    // Nada pendiente por cobrar (bill.total en 0) -- antes de cobrar, el
    // footer post-cobro no debe mostrarse (ver nota del template).
    store.sessionBill.set({ ...bill, total: '0' });
    fixture.detectChanges();

    const texto = fixture.nativeElement.textContent as string;
    expect(texto).toContain('Imprimir Factura');
    expect(texto).toContain('Liberar Mesa');
  });

  it('no muestra "Imprimir Factura" ni "Liberar Mesa" mientras el pedido entregado sigue sin cobrar (spec 147 ciclo 2)', () => {
    const texto = fixture.nativeElement.textContent as string;
    expect(texto).not.toContain('Imprimir Factura');
    expect(texto).not.toContain('Liberar Mesa');
  });

  // Reescrito para el rediseño visual (spec 131): los íconos pasan de
  // `app-mi-icon` (Material) a `app-lucide-icon` (SVG estilo lucide,
  // research.md punto 3) — el SVG en sí ya no está prohibido, el emoji sigue
  // sin aparecer.
  it('"Imprimir Factura" y "Liberar Mesa" ya no usan emoji ni íconos Material (spec 131)', () => {
    store.sessionBill.set({ ...bill, total: '0' });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).not.toContain('🧾');
    expect(el.textContent).not.toContain('🔓');
    expect(el.querySelectorAll('app-lucide-icon svg').length).toBeGreaterThanOrEqual(2);
  });

  it('T035: "Liberar Mesa" pide confirmación y muestra el motivo del 409 si falla', async () => {
    store.sessionBill.set({ ...bill, total: '0' });
    fixture.detectChanges();

    const confirm = TestBed.inject(ConfirmService);
    const button = Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
      (b as HTMLButtonElement).textContent?.includes('Liberar Mesa'),
    ) as HTMLButtonElement;
    expect(button).toBeDefined();

    button.click();
    confirm.respond(true);
    await Promise.resolve();
    const req = http.expectOne(`${API}/table-sessions/ts1/release`);
    req.flush(
      { detail: { error: 'Quedan ítems sin terminar en cocina' } },
      { status: 409, statusText: 'Conflict' },
    );
    await fixture.whenStable();

    expect(
      toast
        .toasts()
        .some((t) => t.kind === 'error' && t.text.includes('Quedan ítems sin terminar')),
    ).toBe(true);
  });

  it('spec 046, FR-005/FR-006/SC-004: no ofrece "Dividir la cuenta entre varias personas" en el cobro por sesión de mesa', () => {
    expect(fixture.nativeElement.textContent).not.toContain(
      'Dividir la cuenta entre varias personas',
    );
  });

  it('al cobrar, llama primero a ensureReadyToCharge (beforeCharge conectado) y luego cierra la sesión', async () => {
    const spy = vi.spyOn(store, 'ensureReadyToCharge').mockResolvedValue(true);

    await choosePaymentMethod('pm-cash');

    const input = fixture.nativeElement.querySelector(
      'input[inputmode="decimal"]',
    ) as HTMLInputElement;
    input.value = '10000';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    fixture.detectChanges();

    const button = Array.from(fixture.nativeElement.querySelectorAll('button')).find(
      (b) => (b as HTMLButtonElement).textContent?.trim() === 'Cobrar',
    ) as HTMLButtonElement;
    expect(button.disabled).toBe(false);

    button.click();
    await Promise.resolve();
    expect(spy).toHaveBeenCalled();

    // Se prueba con un 409 (igual que "Liberar Mesa", T035 arriba) para
    // aislar la conexión beforeCharge → charge() sin encadenar todo el
    // reload posterior a un cobro exitoso (`onCharged`), que no es lo que
    // este test verifica. spec 147 ciclo 2: este panel usa keepTableOpen, así
    // que cobra con /charge, no con /close (que sí libera la mesa).
    const req = http.expectOne(`${API}/table-sessions/ts1/charge`);
    expect(req.request.body.cash_shift_id).toBe('shift-1');
    req.flush(
      { detail: { error: 'Quedan ítems sin terminar en cocina' } },
      { status: 409, statusText: 'Conflict' },
    );
    await fixture.whenStable();
  });

  it('si ensureReadyToCharge devuelve false (cajero canceló), no cierra la sesión', async () => {
    vi.spyOn(store, 'ensureReadyToCharge').mockResolvedValue(false);

    await choosePaymentMethod('pm-cash');
    const input = fixture.nativeElement.querySelector(
      'input[inputmode="decimal"]',
    ) as HTMLInputElement;
    input.value = '10000';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    fixture.detectChanges();

    const button = Array.from(fixture.nativeElement.querySelectorAll('button')).find(
      (b) => (b as HTMLButtonElement).textContent?.trim() === 'Cobrar',
    ) as HTMLButtonElement;
    button.click();
    await fixture.whenStable();

    http.expectNone(`${API}/table-sessions/ts1/charge`);
  });

  it('spec 029 hotfix #4: también ofrece "Rechazar pedido" junto al cobro por sesión de mesa', async () => {
    const confirm = TestBed.inject(ConfirmService);

    const button = Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
      (b as HTMLButtonElement).textContent?.includes('Rechazar pedido'),
    ) as HTMLButtonElement;
    expect(button).toBeDefined();

    button.click();
    confirm.respond(true);
    await Promise.resolve();

    const req = http.expectOne(`${API}/orders/o1/cancel`);
    expect(req.request.body).toEqual({ motivo: 'Rechazado desde terminal' });
    req.flush({ detail: 'boom' }, { status: 409, statusText: 'Conflict' });
    await fixture.whenStable();
  });

  it('spec 029 hotfix #7: un pedido Pagado (paid) pasa a solo lectura, sin dividir cuenta, método de pago ni "Rechazar pedido"', () => {
    store.orders.set([{ ...abiertaOrder(), paid: true }]);
    fixture.detectChanges();

    const texto = fixture.nativeElement.textContent as string;
    expect(texto).not.toContain('nada que cobrar aquí');
    expect(texto).not.toContain('Dividir la cuenta entre varias personas');
    expect(texto).not.toContain('Cuenta única');
    expect(texto).not.toContain('Método de pago');

    const button = Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
      (b as HTMLButtonElement).textContent?.includes('Rechazar pedido'),
    );
    expect(button).toBeUndefined();
  });

  // ── prefillPayment (spec 147 ciclo 2, a pedido del usuario) ──────────────
  it('un pedido QR todavía "pendiente" precarga "Cuenta de la mesa" con el método que el comensal eligió', async () => {
    // Segunda vuelta (a pedido del usuario): showSessionCharge() ya no espera
    // a 'entregado' para un pedido QR -- se dispara desde que llega
    // 'pendiente', así que la búsqueda del intento también arranca ahí, sin
    // esperar a que se entregue. Se selecciona un pedido con otro id (no
    // 'o1', ya elegido en el beforeEach) para que `selectedOrderId()` SÍ
    // cambie de valor y el `effect` que dispara `loadQrAttempt` se vuelva a
    // evaluar.
    store.orders.set([
      abiertaOrder(),
      { ...abiertaOrder('pendiente'), id: 'o2', channel: 'QR_MENU', status: 'pendiente' },
    ]);
    store.selectedOrderId.set('o2');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const req = http.expectOne(`${API}/orders/o2/payment-attempts`);
    req.flush([
      {
        id: 'a1',
        order_id: 'o2',
        payment_method_id: 'pm-cash',
        payment_method_name: 'Efectivo',
        is_cash: true,
        status: 'pendiente',
        amount_received: null,
        change_amount: null,
        receipt_file_url: null,
        rejection_reason: null,
        resolved_by_user_id: null,
        resolved_at: null,
        created_at: '2026-08-21T10:00:00',
        cash_amount: null,
        transfer_amount: null,
        transfer_method_id: null,
        cash_confirmed_at: null,
      },
    ]);
    // Mismo motivo que `flushPreview()` arriba: el `effect` resuelve en
    // fire-and-forget, `whenStable()` solo no basta para su continuación async.
    await new Promise((r) => setTimeout(r));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(activeMethodId()).toBe('pm-cash');
    const amount = fixture.nativeElement.querySelector(
      'input[inputmode="decimal"]',
    ) as HTMLInputElement;
    expect(amount.value).toBe('10.000');

    // Mismo "segundo round" de checkout-preview en vuelo que otros tests de
    // este describe drenan al final (preexistente, ajeno a este test).
    for (const r of http.match((x) => x.url.endsWith('/checkout-preview'))) {
      r.flush({ subtotal: '10000.00', discount: '0.00', delivery_fee: '0.00', total: '10000.00' });
    }
  });
});

/**
 * Spec 059, Historia 3 — test de regresión: confirma el hallazgo hecho
 * durante `/speckit-tasks` de que este componente **no necesita ningún
 * cambio de código** para cobrar un pedido de Domicilio/Para llevar sin
 * mesa. `sidebarMode()`, `showSessionCharge()` y `checkout()` ya operan
 * exclusivamente sobre `store.selectedOrder()`/`store.cashShiftId()`, sin
 * ninguna dependencia de `selectedTableId()` — si un cambio futuro
 * introdujera una dependencia oculta de mesa aquí, este test lo detectaría.
 */
describe('PosCheckoutPanelComponent — pedido sin mesa (spec 059, Historia 3)', () => {
  let fixture: ComponentFixture<PosCheckoutPanelComponent>;
  let store: PosTerminalStore;
  let http: HttpTestingController;

  function standaloneOrder(): DiningOrder {
    return {
      id: 'o1',
      channel: 'POS',
      order_type: 'TAKEAWAY',
      status: 'pendiente',
      version: 1,
      dining_table_id: null,
      customer_name: 'María G.',
      created_at: '2026-08-20T10:00:00',
      items: [
        {
          id: 'i1',
          product_variant_id: 'v1',
          quantity: 1,
          unit_price: '10000',
          estado_cocina: 'pendiente',
        },
      ],
    } as DiningOrder;
  }

  beforeEach(async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [PosCheckoutPanelComponent],
      providers: [
        PosTerminalStore,
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(new QueryClient()),
        {
          provide: PromotionService,
          useValue: {
            loadActive: () => {},
            activePromotions: () => [],
            ready: () => false,
            now: () => new Date(),
          },
        },
        // Necesario para llegar hasta el final de checkoutAndSend():
        // receiptContext() lee TenantInfoService, que en la app real se
        // inicializa en el arranque (provideTenantInitializer()) — sin
        // mockearlo aquí, TenantContextService lanza "read before
        // initialization" (gap de infraestructura de test preexistente, no
        // introducido por spec 059: ningún otro test de este archivo llega a
        // ejercitar receiptContext() con una aserción sobre store.error()).
        {
          provide: TenantInfoService,
          useValue: {
            businessName: () => 'Heladería',
            logoUrl: () => null,
            receiptMessage: () => 'Gracias',
          },
        },
      ],
    });

    fixture = TestBed.createComponent(PosCheckoutPanelComponent);
    store = TestBed.inject(PosTerminalStore);
    http = TestBed.inject(HttpTestingController);

    TestBed.inject(CashService).shift.set({
      id: 'shift-1',
      cash_register_id: 'r1',
      user_id: 'u1',
      opening_amount: '0',
      opened_at: '2026-08-20T08:00:00',
      status: 'open',
    } as CashShift);
    TestBed.inject(PaymentMethodService).methods.set(methods);
    TestBed.inject(PaymentMethodService).checkoutOptions.set(checkoutOptions);

    // Selección "sin mesa" — mismo estado que deja selectStandaloneOrder().
    store.orders.set([standaloneOrder()]);
    store.selectedTableId.set(null);
    store.selectedOrderId.set('o1');
    fixture.detectChanges();
    await fixture.whenStable();
    await flushPreviewH3();
  });

  /** spec 073: responde el `checkout-preview` del pedido sin mesa. */
  async function flushPreviewH3(over: Partial<Record<string, string>> = {}): Promise<void> {
    for (const req of http.match((r) => r.url.endsWith('/checkout-preview'))) {
      req.flush({
        subtotal: '10000.00',
        discount: '0.00',
        delivery_fee: '0.00',
        total: '10000.00',
        promotion_evaluated_at: '2026-08-20T10:00:00Z',
        ...over,
      });
    }
    await new Promise((r) => setTimeout(r));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  afterEach(() => http.verify());

  const paymentMethodGroups = (): HTMLElement[] =>
    Array.from(fixture.nativeElement.querySelectorAll('[data-testid="payment-method-group"]'));
  async function choosePaymentMethod(methodId: string, lineIndex = 0): Promise<void> {
    const boton = Array.from(
      paymentMethodGroups()[lineIndex].querySelectorAll('[data-testid="payment-method-option"]'),
    ).find((b) => (b as HTMLElement).getAttribute('data-value') === methodId) as HTMLButtonElement;
    boton.click();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('muestra el panel de cobro editable ("Cuenta de la mesa"), no el de resumen de solo lectura ni el de sesión', () => {
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Cuenta de la mesa');
    expect(text).not.toContain('Cobrar y cerrar mesa');
  });

  it('cobra un pedido sin mesa con el mismo checkout-and-send ya implementado, sin cambios', async () => {
    await choosePaymentMethod('pm-cash');

    const amountInput = fixture.nativeElement.querySelector(
      'input[inputmode="decimal"]',
    ) as HTMLInputElement;
    amountInput.value = '10000';
    amountInput.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    fixture.detectChanges();

    const button = Array.from(fixture.nativeElement.querySelectorAll('button')).find(
      (b) => (b as HTMLButtonElement).textContent?.trim() === 'Cobrar',
    ) as HTMLButtonElement;
    expect(button.disabled).toBe(false);

    button.click();
    // spec 073, FR-007: re-chequeo del preview antes de someter (mismo total).
    await new Promise((r) => setTimeout(r));
    await flushPreviewH3();

    const req = http.expectOne(`${API}/orders/o1/checkout-and-send`);
    expect(req.request.body.cash_shift_id).toBe('shift-1');
    req.flush({
      id: 's1',
      total: '10000',
      customer_name: 'María G.',
      status: 'paid',
      sold_at: '2026-08-20T10:05:00',
      items: [],
      payments: [],
    } as unknown as Sale);
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();

    // checkoutAndSend() termina en reload() (loadTables()+reloadOrders()) —
    // mismos dos GET ya existentes que cualquier cobro dispara hoy.
    http.expectOne(`${API}/orders/tables`).flush([]);
    http.expectOne((r) => r.url === `${API}/orders`).flush([]);
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();

    expect(store.error()).toBeNull();
  });

  // ── Historia "envío a cocina opcional al cobrar" ──────────────────────────
  describe('checkbox "Enviar a cocina al cobrar" (pedido de mostrador)', () => {
    function setCocinaActiva(active: boolean): void {
      TestBed.inject(PlanSummaryService).hydrate({
        plan_name: 'x',
        ciclo_facturacion: null,
        plan_vence_en: null,
        vencido: false,
        resources: {},
        modules: { inventario: true, promociones: true, cocina: active },
      });
      fixture.detectChanges();
    }

    const kitchenCheckbox = (): HTMLInputElement | null =>
      fixture.nativeElement.querySelector('input[type="checkbox"]');

    it('sin el módulo de Cocina activo, no se muestra', () => {
      setCocinaActiva(false);
      expect(kitchenCheckbox()).toBeNull();
    });

    it('con el módulo de Cocina activo, se muestra desmarcado por defecto', () => {
      setCocinaActiva(true);
      expect(kitchenCheckbox()).not.toBeNull();
      expect(kitchenCheckbox()!.checked).toBe(false);
    });

    it('marcado, cobrar encadena POST /orders/{id}/send-to-kitchen tras el checkout-and-send', async () => {
      setCocinaActiva(true);
      const el = kitchenCheckbox()!;
      el.checked = true;
      el.dispatchEvent(new Event('change'));
      fixture.detectChanges();

      await choosePaymentMethod('pm-cash');
      const amountInput = fixture.nativeElement.querySelector(
        'input[inputmode="decimal"]',
      ) as HTMLInputElement;
      amountInput.value = '10000';
      amountInput.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      fixture.detectChanges();

      const button = Array.from(fixture.nativeElement.querySelectorAll('button')).find(
        (b) => (b as HTMLButtonElement).textContent?.trim() === 'Cobrar',
      ) as HTMLButtonElement;
      button.click();
      await new Promise((r) => setTimeout(r));
      await flushPreviewH3();

      http.expectOne(`${API}/orders/o1/checkout-and-send`).flush({
        id: 's1',
        total: '10000',
        customer_name: 'María G.',
        status: 'paid',
        sold_at: '2026-08-20T10:05:00',
        items: [],
        payments: [],
      } as unknown as Sale);
      await new Promise((r) => setTimeout(r));
      await fixture.whenStable();

      http.expectOne(`${API}/orders/tables`).flush([]);
      // Para que `sendToKitchen()` (abajo) encuentre el pedido en
      // `store.orders()`, este reload debe seguir incluyéndolo -- un `[]`
      // vacío (como en el test "sin cambios" de arriba, que no encadena
      // nada más) lo dejaría sin pedido que enviar.
      http.expectOne((r) => r.url === `${API}/orders`).flush([standaloneOrder()]);
      await new Promise((r) => setTimeout(r));
      await fixture.whenStable();

      // `sendToKitchen()` (ya existente) se encadena después del cobro exitoso.
      http
        .expectOne(`${API}/orders/o1/send-to-kitchen`)
        .flush({ ...standaloneOrder(), kitchen_status: 'SIN_PREPARAR' });
      await new Promise((r) => setTimeout(r));
      await fixture.whenStable();

      http.expectOne(`${API}/orders/tables`).flush([]);
      http.expectOne((r) => r.url === `${API}/orders`).flush([]);
      await new Promise((r) => setTimeout(r));
      await fixture.whenStable();

      expect(store.error()).toBeNull();
    });
  });
});
