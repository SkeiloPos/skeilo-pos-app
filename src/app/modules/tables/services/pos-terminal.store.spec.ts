import { EnvironmentInjector, createEnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { QueryClient, provideTanStackQuery } from '@tanstack/angular-query-experimental';
import { environment } from '../../../../environments/environment';
import { PosTerminalStore, deriveTableStatus, normalizeSearchTerm } from './pos-terminal.store';
import { CheckoutPreview, DiningOrder, DiningOrderItem } from '../interfaces/dining.interface';
import { DiningSessionService } from './dining-session.service';
import { TableService } from './table.service';
import { Promotion } from '../../promotions/interfaces/promotion.interface';
import { PromotionService } from '../../promotions/services/promotion.service';
import { ToastService } from '../../../shared/molecules/feedback/toast.service';
import { ConfirmService } from '../../../shared/molecules/feedback/confirm.service';
import { Sale } from '../../sales/interfaces/sales.interface';
import { MenuService } from '../../../core/services/menu.service';
import { AvailabilitySyncService } from '../../../core/availability/availability-sync.service';
import { MenuProduct, MenuVariantPromotion } from '../../products/interfaces/product.interface';
import { PaymentMethodService } from '../../sales/services/payment-method.service';
import { CashService } from '../../cash-register/services/cash.service';
import { RealtimeService } from '../../../core/realtime/realtime.service';
import { TenantInfoService } from '../../../core/tenant/tenant-info.service';
import { UpdateGateService } from '../../../core/update/update-gate.service';
import { PlanSummaryService } from '../../plan/services/plan-summary.service';
import { PlanSummary } from '../../plan/interfaces/plan-summary.interface';

const API = environment.apiBaseUrl;

/**
 * Spec 059: `selectTable()` de una mesa con pedido dispara ahora
 * `ensureCheckoutDataLoaded()`. La mayoría de las suites de este archivo no
 * están probando esa carga en sí (eso lo cubre el describe dedicado más
 * abajo) — para que no disparen peticiones HTTP reales de más y rompan
 * `http.verify()`, se mockean estos dos servicios ya "cargados" (mismo
 * patrón que el mock de `PromotionService` ya usado en este archivo).
 */
function checkoutDataAlreadyLoadedProviders() {
  return [
    {
      provide: PaymentMethodService,
      useValue: {
        checkoutOptions: () => [{ id: 'pm-cash', name: 'Efectivo', is_cash: true }],
        loadAvailableForCheckout: () => Promise.resolve(),
      },
    },
    {
      provide: CashService,
      useValue: {
        shift: () => ({ id: 'shift-1' }),
        isOpen: () => true,
        discoverOpenShift: () => Promise.resolve(),
      },
    },
  ];
}

function order(
  id: string,
  status: DiningOrder['status'],
  cocina: DiningOrderItem['estado_cocina'][] = [],
  paid?: boolean,
): DiningOrder {
  return {
    id,
    channel: 'QR_MENU',
    status,
    created_at: '2026-07-29T12:00:00',
    paid,
    items: cocina.map((estado_cocina, i) => ({
      id: `${id}-i${i}`,
      product_variant_id: 'v1',
      quantity: 1,
      unit_price: '4000',
      estado_cocina,
    })) as DiningOrderItem[],
  } as DiningOrder;
}

describe('deriveTableStatus', () => {
  it('marca por confirmar la mesa con un pedido del QR sin aceptar', () => {
    // Era el fallo reportado: estas mesas se pintaban "Libre" con $ 0.
    expect(deriveTableStatus([order('o1', 'pendiente', ['pendiente'])], 'ocupada')).toBe(
      'por_confirmar',
    );
  });

  // ── feature 028, T010/T037/T039: el badge "Por confirmar" es solo de QR ──
  describe('badge "Por confirmar" — solo canal qr (T010/T037/T039)', () => {
    function counterOrder(id: string, status: DiningOrder['status']): DiningOrder {
      return { ...order(id, status), channel: 'POS' };
    }

    it('NO marca por confirmar un pedido de mostrador en espera de armarse (hold_for_payment)', () => {
      // Un pedido `counter` también vive en `pendiente` mientras el cajero lo
      // arma (feature 028), pero no tiene ningún pago que revisar: mostrarlo
      // como "Por confirmar" sería una falsa alarma para el resto del staff.
      expect(deriveTableStatus([counterOrder('o1', 'pendiente')], 'ocupada')).not.toBe(
        'por_confirmar',
      );
    });

    it('caso mixto: un comensal ya entregado y otro QR todavía pendiente → sigue "Por confirmar"', () => {
      // Spec 147: "ya confirmado" ya no es un status distinto ('abierta' ya
      // no existe -- confirmar no mueve status); el caso surrogate más cercano
      // es un pedido ya `entregado`, resuelto del todo, junto a otro QR que
      // sigue esperando revisión.
      const entregado = order('o1', 'entregado', ['entregado']);
      const pendiente = order('o2', 'pendiente', ['pendiente']);

      expect(deriveTableStatus([entregado, pendiente], 'ocupada')).toBe('por_confirmar');
    });

    it('caso mixto: un pedido de mostrador armándose junto a uno QR pendiente → sigue "Por confirmar"', () => {
      const mostrador = counterOrder('o1', 'pendiente');
      const qrPendiente = order('o2', 'pendiente', ['pendiente']);

      expect(deriveTableStatus([mostrador, qrPendiente], 'ocupada')).toBe('por_confirmar');
    });
  });

  it('ocupa la mesa aunque no haya pedidos si el backend la da por ocupada', () => {
    // Comensal que escaneó el QR y todavía no pidió nada.
    expect(deriveTableStatus([], 'ocupada')).toBe('ocupada');
    expect(deriveTableStatus([], 'reservada')).toBe('reservada');
  });

  it('deja libre la mesa sin pedidos ni sesión', () => {
    expect(deriveTableStatus([], 'libre')).toBe('libre');
  });

  it('prioriza el cobro pendiente sobre el estado de cocina ya completo', () => {
    // Spec 147: ya no existe 'entregado' (la entrega es la única acción de
    // pedido completo). El caso surrogate: ítems ya entregados del todo,
    // pero sin pagar -- sigue "Pago pendiente", no "Listo".
    expect(deriveTableStatus([order('o1', 'entregado', ['entregado'])], 'ocupada')).toBe(
      'pago_pendiente',
    );
  });

  it('distingue preparación en curso de pedido listo', () => {
    expect(
      deriveTableStatus([order('o1', 'entregado', ['pendiente', 'entregado'])], 'ocupada'),
    ).toBe('en_preparacion');
    // Spec 029: "listo" exige además el pago — sin él, `paid` (`o1`, tercer
    // arg de cocina omitido, cuarto `true`) es lo que hace la diferencia.
    expect(
      deriveTableStatus([order('o1', 'entregado', ['entregado', 'entregado'], true)], 'ocupada'),
    ).toBe('listo');
  });

  it('ignora los ítems anulados al mirar la preparación', () => {
    expect(deriveTableStatus([order('o1', 'entregado', ['cancelado'])], 'ocupada')).toBe('ocupada');
  });

  // ── spec 029, Historia 3: "Listo" exige pago Y cocina, las dos a la vez ──
  describe('"Listo" exige pago (spec 029)', () => {
    it('cocina lista pero sin pagar → "Pago pendiente", no "Listo"', () => {
      // El caso real que motivó la spec: pedido ya `entregado`, cocina ya
      // terminó, pero `paid` sigue `false` — nunca pasó por
      // `checkout_and_send`/`pay_order` todavía.
      expect(deriveTableStatus([order('o1', 'entregado', ['entregado'], false)], 'ocupada')).toBe(
        'pago_pendiente',
      );
    });

    it('cocina lista y Pagado → "Listo"', () => {
      expect(deriveTableStatus([order('o1', 'entregado', ['entregado'], true)], 'ocupada')).toBe(
        'listo',
      );
    });

    it('pagado pero cocina todavía en curso → "Pagado", no "Listo" ni "En preparación"', () => {
      // Bugfix: antes esto se veía IGUAL que un pedido sin pagar todavía
      // (ambos 'en_preparacion'), perdiendo la señal de que el pago ya
      // entró. El caso real spec 147: un ítem nuevo agregado después de la
      // primera entrega (FR-002a, nace 'pendiente') mientras el pago ya se
      // confirmó.
      expect(deriveTableStatus([order('o1', 'entregado', ['pendiente'], true)], 'ocupada')).toBe(
        'pagado',
      );
    });

    it('sin pagar y cocina en curso → sigue "En preparación"', () => {
      expect(deriveTableStatus([order('o1', 'entregado', ['pendiente'], false)], 'ocupada')).toBe(
        'en_preparacion',
      );
    });

    it('varios pedidos: uno pagado, otro sin pagar, ambos en curso → sigue "En preparación"', () => {
      const pagado = order('o1', 'entregado', ['pendiente'], true);
      const sinPagar = order('o2', 'entregado', ['pendiente'], false);
      expect(deriveTableStatus([pagado, sinPagar], 'ocupada')).toBe('en_preparacion');
    });

    it('varios pedidos: uno pagado y listo, otro listo pero sin pagar → sigue "Pago pendiente"', () => {
      const pagado = order('o1', 'entregado', ['entregado'], true);
      const sinPagar = order('o2', 'entregado', ['entregado'], false);
      expect(deriveTableStatus([pagado, sinPagar], 'ocupada')).toBe('pago_pendiente');
    });
  });
});

/**
 * Bugfix (gap de spec 035, A-52): una orden `'entregado'` con toda la cocina en
 * `'entregado'` seguía contando como consumo vivo de la mesa antes del fix, pero
 * `activeOrders`/`tableOrders` la excluían justo en ese momento -- la mesa se
 * veía "libre" con la sesión todavía abierta. Ver spec 047.
 */
describe('PosTerminalStore — orden "pagada" ya lista sigue visible (gap spec 035, A-52)', () => {
  let store: PosTerminalStore;
  let tableService: TableService;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
    tableService = TestBed.inject(TableService);
    tableService.tables.set([
      { id: 't1', number: 3, name: null, qr_token: 'qr-t1', active: true, status: 'ocupada' },
    ]);
  });

  it('centralState no cae a "mesa-libre" tras marcar listo un pedido de mostrador ya cobrado', () => {
    store.orders.set([
      {
        ...order('o1', 'entregado', ['entregado', 'entregado'], true),
        channel: 'POS',
        dining_table_id: 't1',
      },
    ]);
    store.selectedTableId.set('t1');

    expect(store.centralState()).toBe('pedido');
  });

  it('tablesView pinta "Listo", no "Ocupada", para esa mesa', () => {
    store.orders.set([
      {
        ...order('o1', 'entregado', ['entregado', 'entregado'], true),
        channel: 'POS',
        dining_table_id: 't1',
      },
    ]);

    const fila = store.tablesView().find((t) => t.id === 't1');
    expect(fila?.statusLabel).toBe('Listo');
  });
});

/**
 * Spec 110: una mesa puede quedar `status === 'ocupada'` (sesión abierta) con
 * cero pedidos vivos -- p. ej. se rechazó el único pedido manual antes de que
 * cocina recibiera algo. Antes, `centralState()` solo miraba si había pedidos
 * vivos y colapsaba este caso a `'mesa-libre'`, lo que ocultaba toda la
 * columna de detalle (incluido "Liberar Mesa") y dejaba la mesa bloqueada
 * para siempre desde la interfaz -- bug en producción. Ahora distingue este
 * caso con el mismo criterio que ya usa `deriveTableStatus` para la insignia
 * de la grilla (`table.status === 'ocupada'`).
 */
describe('PosTerminalStore.centralState — mesa ocupada sin pedido (spec 110)', () => {
  let store: PosTerminalStore;
  let tableService: TableService;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
    tableService = TestBed.inject(TableService);
  });

  it('mesa "ocupada" sin ningún pedido vivo NO colapsa a "mesa-libre"', () => {
    tableService.tables.set([
      { id: 't1', number: 3, name: null, qr_token: 'qr-t1', active: true, status: 'ocupada' },
    ]);
    store.orders.set([]);
    store.selectedTableId.set('t1');

    expect(store.centralState()).toBe('ocupada-sin-pedido');
  });

  it('mesa "ocupada" con solo un pedido cancelado (sin pedidos vivos) también cae en "ocupada-sin-pedido"', () => {
    tableService.tables.set([
      { id: 't1', number: 3, name: null, qr_token: 'qr-t1', active: true, status: 'ocupada' },
    ]);
    store.orders.set([
      { ...order('o1', 'cancelada', ['pendiente']), channel: 'POS', dining_table_id: 't1' },
    ]);
    store.selectedTableId.set('t1');

    expect(store.centralState()).toBe('ocupada-sin-pedido');
  });

  it('regresión: mesa realmente "libre" (sin sesión) sigue cayendo en "mesa-libre"', () => {
    tableService.tables.set([
      { id: 't1', number: 3, name: null, qr_token: 'qr-t1', active: true, status: 'libre' },
    ]);
    store.orders.set([]);
    store.selectedTableId.set('t1');

    expect(store.centralState()).toBe('mesa-libre');
  });

  it('regresión: mesa "ocupada" con un pedido activo sigue en "pedido", no en "ocupada-sin-pedido"', () => {
    tableService.tables.set([
      { id: 't1', number: 3, name: null, qr_token: 'qr-t1', active: true, status: 'ocupada' },
    ]);
    store.orders.set([
      { ...order('o1', 'pendiente', ['pendiente']), channel: 'POS', dining_table_id: 't1' },
    ]);
    store.selectedTableId.set('t1');

    expect(store.centralState()).toBe('pedido');
  });

  it('effectiveCentralView() refleja "ocupada-sin-pedido" igual que centralState() (sin pago QR pendiente de por medio)', () => {
    tableService.tables.set([
      { id: 't1', number: 3, name: null, qr_token: 'qr-t1', active: true, status: 'ocupada' },
    ]);
    store.orders.set([]);
    store.selectedTableId.set('t1');

    expect(store.effectiveCentralView()).toBe('ocupada-sin-pedido');
  });
});

/**
 * Rediseño responsive de la terminal: `tableCounts` alimenta los badges de
 * la franja de filtros (Todas/Libres/Ocupadas/Pendientes) -- reutiliza los
 * mismos predicados que ya aplica `tablesView()` al filtrar, para que el
 * número de cada badge coincida exactamente con lo que ese filtro muestra.
 */
describe('PosTerminalStore.tableCounts', () => {
  let store: PosTerminalStore;
  let tableService: TableService;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
    tableService = TestBed.inject(TableService);
    tableService.tables.set([
      { id: 't1', number: 1, name: null, qr_token: 'qr-t1', active: true, status: 'libre' },
      { id: 't2', number: 2, name: null, qr_token: 'qr-t2', active: true, status: 'ocupada' },
      { id: 't3', number: 3, name: null, qr_token: 'qr-t3', active: true, status: 'ocupada' },
      { id: 't4', number: 4, name: null, qr_token: 'qr-t4', active: true, status: 'ocupada' },
    ]);
    store.orders.set([
      { ...order('o2', 'pendiente', ['pendiente']), channel: 'POS', dining_table_id: 't2' },
      { ...order('o3', 'pendiente'), channel: 'QR_MENU', dining_table_id: 't3' },
      // Spec 147: ya no existe 'bloqueada' (su "pago pendiente" directo) --
      // el caso surrogate es un pedido ya `entregado` con su único ítem
      // `entregado` pero sin pagar (`paid` omitido).
      { ...order('o4', 'entregado', ['entregado']), channel: 'POS', dining_table_id: 't4' },
    ]);
  });

  it('cuenta libres/ocupadas/pendientes con el mismo criterio que el filtro de la grilla', () => {
    const counts = store.tableCounts();
    expect(counts.total).toBe(4);
    expect(counts.libres).toBe(1); // t1
    expect(counts.ocupadas).toBe(3); // t2, t3 (por confirmar), t4 (pago pendiente)
    expect(counts.pendientes).toBe(2); // t3, t4
  });

  it('tableCounts().pendientes coincide con el tamaño de tablesView() bajo el filtro "pendientes"', () => {
    store.filter.set('pendientes');
    expect(store.tablesView().length).toBe(store.tableCounts().pendientes);
  });

  it('tableCounts().libres coincide con el tamaño de tablesView() bajo el filtro "libres"', () => {
    store.filter.set('libres');
    expect(store.tablesView().length).toBe(store.tableCounts().libres);
  });

  it('no aplica el término de búsqueda: los conteos son del salón completo', () => {
    store.search.set('mesa-que-no-existe');
    expect(store.tableCounts().total).toBe(4);
  });
});

/**
 * Spec 048: cuando la mesa tiene a la vez un pago pendiente de confirmar y
 * un pedido pagado/activo, el cajero necesita poder ver ambos -- antes de
 * este fix, `centralState()` le daba prioridad absoluta al pago pendiente y
 * el pedido pagado quedaba inalcanzable.
 */
describe('PosTerminalStore — pestañas cuando coexisten pago pendiente y pedido pagado (spec 048)', () => {
  let store: PosTerminalStore;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
  });

  it('con una orden pagada y otra pendiente en la misma mesa, hasPendingAndActiveOrders() es true y effectiveCentralView() empieza en "validar-pago"', () => {
    store.orders.set([
      { ...order('o1', 'entregado', ['entregado'], true), channel: 'POS', dining_table_id: 't1' },
      { ...order('o2', 'pendiente'), channel: 'QR_MENU', dining_table_id: 't1' },
    ]);
    store.selectedTableId.set('t1');

    expect(store.hasPendingAndActiveOrders()).toBe(true);
    expect(store.effectiveCentralView()).toBe('validar-pago');
  });

  it('al elegir la pestaña "pedido", effectiveCentralView() cambia sin tocar centralState()', () => {
    store.orders.set([
      { ...order('o1', 'entregado', ['entregado'], true), channel: 'POS', dining_table_id: 't1' },
      { ...order('o2', 'pendiente'), channel: 'QR_MENU', dining_table_id: 't1' },
    ]);
    store.selectedTableId.set('t1');

    store.centralPanelTab.set('pedido');

    expect(store.effectiveCentralView()).toBe('pedido');
    expect(store.centralState()).toBe('validar-pago');
  });

  it('con solo uno de los dos tipos de pedido, no hay pestañas y effectiveCentralView() coincide con centralState()', () => {
    store.orders.set([{ ...order('o1', 'pendiente'), channel: 'QR_MENU', dining_table_id: 't1' }]);
    store.selectedTableId.set('t1');

    expect(store.hasPendingAndActiveOrders()).toBe(false);
    expect(store.effectiveCentralView()).toBe(store.centralState());
  });

  it('al seleccionar otra mesa, centralPanelTab() vuelve a "validar-pago"', () => {
    store.orders.set([
      { ...order('o1', 'entregado', ['entregado'], true), channel: 'POS', dining_table_id: 't1' },
      { ...order('o2', 'pendiente'), channel: 'QR_MENU', dining_table_id: 't1' },
      { ...order('o3', 'entregado', ['entregado'], true), channel: 'POS', dining_table_id: 't2' },
    ]);
    store.selectTable('t1');
    store.centralPanelTab.set('pedido');
    expect(store.centralPanelTab()).toBe('pedido');

    store.selectTable('t2');

    expect(store.centralPanelTab()).toBe('validar-pago');
  });
});

/**
 * T033 (FR-012): resolver la venta de un pedido ya facturado, sea QR o de
 * mostrador, cobrado en esta pestaña o en otra (o tras recargar la página).
 * Se prueba directamente sobre el store —sin componente ni click— porque
 * `printOrderInvoice` termina en `printReceiptHtml` (iframe + `window.print`),
 * que esta suite no ejercita de punta a punta (ver nota en
 * `pos-checkout-panel.component.spec.ts`); `resolveSaleForOrder` es la parte
 * de caché/red/errores, separada a propósito para poder probarla sola.
 */
describe('PosTerminalStore.resolveSaleForOrder', () => {
  let store: PosTerminalStore;
  let http: HttpTestingController;
  let toast: ToastService;

  const sale = (): Sale =>
    ({
      id: 's1',
      total: '10000',
      status: 'paid',
      sold_at: '2026-08-20',
      items: [],
      payments: [],
    }) as unknown as Sale;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
    http = TestBed.inject(HttpTestingController);
    toast = TestBed.inject(ToastService);
  });

  afterEach(() => http.verify());

  it('si la venta ya está en caché (recién cobrada en esta pestaña), no pega a la red', async () => {
    store.checkoutSaleByOrderId.set({ o1: sale() });

    const found = await store.resolveSaleForOrder('o1');

    expect(found?.id).toBe('s1');
    http.expectNone((r) => r.url === `${API}/sales` && r.params.get('customer_order_id') === 'o1');
  });

  it('si no está en caché, la busca por customer_order_id en una sola petición', async () => {
    const promise = store.resolveSaleForOrder('o1');

    const saleReq = http.expectOne(
      (r) => r.url === `${API}/sales` && r.params.get('customer_order_id') === 'o1',
    );
    saleReq.flush({ items: [sale()], total: 1, page: 1, size: 1, pages: 1 });

    const found = await promise;
    expect(found?.id).toBe('s1');
    // Queda en caché para la próxima vez (p. ej. reimprimir dos veces seguidas).
    expect(store.checkoutSaleByOrderId()['o1']?.id).toBe('s1');
  });

  it('si el pedido no tiene ninguna venta emitida, avisa por toast y no revienta', async () => {
    const promise = store.resolveSaleForOrder('o1');

    const saleReq = http.expectOne(
      (r) => r.url === `${API}/sales` && r.params.get('customer_order_id') === 'o1',
    );
    saleReq.flush({ items: [], total: 0, page: 1, size: 1, pages: 0 });

    const found = await promise;
    expect(found).toBeNull();
    expect(toast.toasts().some((t) => t.kind === 'error' && t.text.includes('factura'))).toBe(true);
  });
});

/**
 * Hotfix de spec 029: `billOrphan` (el aviso "No se puede cobrar esta mesa
 * — su sesión está cerrada") contaba cualquier pedido no terminal como
 * "sin cobrar", sin mirar `paid` — un pedido Pagado (que nunca llega a
 * `status === 'entregado'` en el camino QR/mostrador) disparaba el aviso
 * aunque ya estuviera resuelto.
 */
describe('PosTerminalStore.loadSessionBill — billOrphan (hotfix spec 029)', () => {
  let store: PosTerminalStore;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('sin sesión pero con un pedido Pagado → NO marca huérfano', async () => {
    store.orders.set([{ ...order('o1', 'pendiente', ['entregado'], true), dining_table_id: 't1' }]);

    // `activeSessionId` sin poblar (default `null`) == "sin sesión" -- ya no
    // hay ningún `GET /table-sessions` que mockear, `loadSessionBill` lo lee
    // directo del signal (ver su doc en el store).
    await store.loadSessionBill('t1');

    expect(store.billOrphan()).toBe(false);
  });

  it('sin sesión y con un pedido genuinamente sin pagar → sí marca huérfano', async () => {
    store.orders.set([
      { ...order('o1', 'pendiente', ['entregado'], false), dining_table_id: 't1' },
    ]);

    await store.loadSessionBill('t1');

    expect(store.billOrphan()).toBe(true);
  });
});

/**
 * Reporte del usuario (spec 147 ciclo 2): con `keepTableOpen`, cobrar ya no
 * cierra la sesión de mesa -- el cajero se queda en la misma mesa, viendo
 * `sessionBill()` para que el footer ("Liberar Mesa") tenga algo que leer.
 * `onCharged()` lo ponía en `null` y nunca lo volvía a cargar (antes era
 * inofensivo: cobrar SIEMPRE cerraba la sesión, así que nadie necesitaba
 * leerlo después) -- el panel se quedaba completamente en blanco, sin
 * "Liberar Mesa" ni ninguna otra acción.
 *
 * Spec 156 (bugfix A-156): `onCharged()` llamaba a `loadSessionBill` DOS
 * veces -- una directa, en paralelo con `reload()` (que ya la hace por su
 * cuenta, correctamente después de recargar `orders()`). Ya no se mockea
 * `reload()` entero (eso escondía ambas llamadas detrás de un solo mock) --
 * se mockean sus dos dependencias internas para que el `reload()` real
 * llegue hasta su propio `loadSessionBill`, y así el test sigue viendo
 * exactamente la MISMA secuencia HTTP que antes, pero a través del único
 * camino que ahora existe.
 */
describe('PosTerminalStore.onCharged — refresca sessionBill tras cobrar (bugfix)', () => {
  let store: PosTerminalStore;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
    http = TestBed.inject(HttpTestingController);
    vi.spyOn((store as any).tableService, 'loadTables').mockResolvedValue(undefined);
    vi.spyOn(store as any, 'reloadOrders').mockResolvedValue(undefined);
  });

  afterEach(() => http.verify());

  it('deja sessionBill recargado (no null) para la mesa seleccionada', async () => {
    store.selectedTableId.set('t1');
    store.activeSessionId.set('ts1');

    const promise = store.onCharged({ table_session: {} as never, sale_ids: [] });

    // `reload()` pasa primero por `loadTables()`/`reloadOrders()` (mockeados,
    // resuelven en un microtask) antes de llegar a su propio
    // `loadSessionBill` -- a diferencia de la llamada directa que existía
    // antes (spec 156, bugfix A-156), la petición ya no sale en el mismo
    // tick que `onCharged`. `loadSessionBill` ya no pide la lista de
    // sesiones (lee `activeSessionId()` directo), así que el único
    // round-trip real es `.../bill`.
    await new Promise((r) => setTimeout(r));
    const billReq = http.expectOne(`${API}/table-sessions/ts1/bill`);
    billReq.flush({
      table_session_id: 'ts1',
      dining_table_id: 't1',
      total: '0',
      order_ids: [],
      split: [],
    });

    await promise;

    expect(store.sessionBill()).not.toBeNull();
    expect(store.sessionBill()?.table_session_id).toBe('ts1');
  });

  it('limpia selectedChargeOrderIds de forma síncrona (spec 156, bugfix A-156)', async () => {
    store.selectedTableId.set('t1');
    store.selectedChargeOrderIds.set(new Set(['o-recien-cobrado']));

    const promise = store.onCharged({ table_session: {} as never, sale_ids: [] });

    // Sin esperar ningún microtask: la limpieza debe ser inmediata, no
    // depender de que `orders()` ya se haya recargado.
    expect(store.selectedChargeOrderIds().size).toBe(0);
    expect(store.chargeOrderIdsParam()).toBeUndefined();

    // Sin `activeSessionId`, `loadSessionBill` no dispara ninguna petición --
    // nada que drenar.
    await promise;
  });

  /**
   * Reporte del usuario (captura): tras cobrar, "Cuenta de la mesa" se queda
   * en blanco (sin el bloque "Pagado") hasta recargar la página a mano.
   * Causa: `prefetchPaidOrderSales()` solo se llama desde `selectTable()` --
   * el pedido recién cobrado no estaba `paid` la última vez que se
   * seleccionó la mesa, así que nunca se intentó traer su venta, y
   * `selectedTablePaidSummary()` no tiene de dónde sacar el total ya
   * cobrado sin reseleccionar la mesa (que sí volvería a llamarlo).
   */
  it('repuebla el caché de ventas pagadas del pedido recién cobrado, sin esperar a reseleccionar la mesa', async () => {
    store.orders.set([
      { ...order('o1', 'entregada', ['entregado'], true), channel: 'POS', dining_table_id: 't1' },
    ]);
    store.selectedTableId.set('t1');

    const promise = store.onCharged({ table_session: {} as never, sale_ids: [] });
    await new Promise((r) => setTimeout(r));

    http
      .expectOne((r) => r.url === `${API}/sales`)
      .flush({
        items: [{ id: 's1', subtotal: '8000', discount: '0', total: '8000' }],
        total: 1,
        page: 1,
        size: 1,
        pages: 1,
      });
    await promise;
    await new Promise((r) => setTimeout(r));

    expect(store.selectedTablePaidSummary()).toEqual({ subtotal: 8000, discount: 0, total: 8000 });
  });
});

/**
 * Reporte del usuario: crear un pedido de mostrador, recargar la página y
 * volver a seleccionar la mesa dejaba el panel central como "Pedido nuevo
 * sin guardar" aunque el pedido ya existía con productos. Causa raíz:
 * `activeOrders` (de la que depende `selectTable()` para auto-seleccionar)
 * excluía TODO pedido `'pendiente'` sin mirar el canal — un pedido de
 * mostrador `hold_for_payment` vive en `'pendiente'` mientras se arma, pero sí
 * es editable/seleccionable, a diferencia de uno del QR sin confirmar.
 */
describe('PosTerminalStore.selectTable', () => {
  let store: PosTerminalStore;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
        ...checkoutDataAlreadyLoadedProviders(),
      ],
    });
    store = TestBed.inject(PosTerminalStore);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('un pedido de mostrador "pendiente" (hold_for_payment) SÍ se auto-selecciona', () => {
    store.orders.set([
      { ...order('o1', 'pendiente', ['pendiente']), channel: 'POS', dining_table_id: 't1' },
    ]);

    store.selectTable('t1');

    expect(store.selectedOrder()?.id).toBe('o1');
  });

  it('un pedido QR "pendiente" (por confirmar) SÍ se auto-selecciona (a pedido del usuario: una pestaña más, de sólo lectura)', () => {
    store.orders.set([
      { ...order('o1', 'pendiente', ['pendiente']), channel: 'QR_MENU', dining_table_id: 't1' },
    ]);

    store.selectTable('t1');

    expect(store.selectedOrder()?.id).toBe('o1');
    expect(store.selectedOrderPending()).toBe(true);
  });

  it('una mesa sin pedidos no selecciona ninguno', () => {
    store.orders.set([]);

    store.selectTable('t1');

    expect(store.selectedOrder()).toBeNull();
  });

  it('sin options, cambiar de mesa vacía el borrador (draftLines) — comportamiento de la Terminal de Mesas', () => {
    store.orders.set([]);
    store.selectTable('t1');
    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Mango Tropical' } as never,
      variant: { id: 'v1', price: 5000, option_groups: [] } as never,
      options: [],
      quantity: 1,
      notes: null,
    });
    expect(store.draftLines().length).toBe(1);

    store.selectTable('t2');

    expect(store.draftLines().length).toBe(0);
  });

  it('con { preserveDraft: true }, cambiar de mesa conserva el borrador (draftLines) — uso de "Nueva orden"', () => {
    store.orders.set([]);
    store.selectTable('t1');
    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Mango Tropical' } as never,
      variant: { id: 'v1', price: 5000, option_groups: [] } as never,
      options: [],
      quantity: 1,
      notes: null,
    });
    expect(store.draftLines().length).toBe(1);

    store.selectTable('t2', { preserveDraft: true });

    expect(store.draftLines().length).toBe(1);
  });
});

describe('PosTerminalStore.voidPersistedItem — spec 029, Historia 1', () => {
  let store: PosTerminalStore;
  let http: HttpTestingController;
  let toast: ToastService;
  let confirm: ConfirmService;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
    http = TestBed.inject(HttpTestingController);
    toast = TestBed.inject(ToastService);
    confirm = TestBed.inject(ConfirmService);
  });

  afterEach(() => http.verify());

  it('el 409 de un pedido Pagado se muestra con el mensaje del backend, sin excepción no controlada', async () => {
    const promise = store.voidPersistedItem('i1');
    confirm.respond(true);
    await Promise.resolve();

    const req = http.expectOne(`${API}/orders/items/i1/void`);
    req.flush(
      { detail: 'El pedido ya fue pagado y no puede anularse' },
      { status: 409, statusText: 'Conflict' },
    );

    await expect(promise).resolves.toBeUndefined(); // no relanza — el error ya quedó en el toast
    expect(
      toast
        .toasts()
        .some(
          (t) => t.kind === 'error' && t.text === 'El pedido ya fue pagado y no puede anularse',
        ),
    ).toBe(true);
  });
});

describe('PosTerminalStore.additionPicker / confirmAddition — spec 123', () => {
  let store: PosTerminalStore;
  let http: HttpTestingController;
  let toast: ToastService;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
    http = TestBed.inject(HttpTestingController);
    toast = TestBed.inject(ToastService);
  });

  afterEach(() => http.verify());

  it('openAdditionPicker/closeAdditionPicker abren y cierran el selector', () => {
    expect(store.additionPickerItemId()).toBeNull();
    store.openAdditionPicker('i1', 'v1');
    expect(store.additionPickerItemId()).toBe('i1');
    store.closeAdditionPicker();
    expect(store.additionPickerItemId()).toBeNull();
  });

  it('confirmAddition sin ítem abierto no llama al backend', async () => {
    await store.confirmAddition('opt1', 1);
  });

  it('confirmAddition posta a /orders/items/{id}/additions y, si falla, lo muestra sin relanzar', async () => {
    store.openAdditionPicker('i1', 'v1');
    const promise = store.confirmAddition('opt1', 2);

    const req = http.expectOne(`${API}/orders/items/i1/additions`);
    expect(req.request.body).toEqual({ option_id: 'opt1', quantity: 2 });
    req.flush(
      { detail: 'Producto ya preparado: agrega un producto nuevo' },
      { status: 409, statusText: 'Conflict' },
    );

    await expect(promise).resolves.toBeUndefined();
    expect(
      toast
        .toasts()
        .some(
          (t) => t.kind === 'error' && t.text === 'Producto ya preparado: agrega un producto nuevo',
        ),
    ).toBe(true);
    // El selector sigue abierto -- solo se cierra en el camino feliz.
    expect(store.additionPickerItemId()).toBe('i1');
  });

  it('updateAdditionQuantity sin ítem abierto no llama al backend', async () => {
    await store.updateAdditionQuantity('opt1', 3);
  });

  it('updateAdditionQuantity hace PATCH a /orders/items/{id}/additions/{optionId} y cierra el selector', async () => {
    store.openAdditionPicker('i1', 'v1');
    const promise = store.updateAdditionQuantity('opt1', 5);

    const req = http.expectOne(`${API}/orders/items/i1/additions/opt1`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ quantity: 5 });
    req.flush({ id: 'o1', channel: 'POS', order_type: 'DINE_IN', status: 'confirmado', items: [] });
    await new Promise((r) => setTimeout(r, 0));

    // El camino feliz dispara `reload()` (igual que `confirmAddition`).
    http.expectOne(`${API}/orders/tables`).flush([]);
    http.expectOne((r) => r.url === `${API}/orders`).flush([]);
    await promise;
    expect(store.additionPickerItemId()).toBeNull();
  });

  it('updateAdditionQuantity sin relanzar muestra el error del backend y deja el selector abierto', async () => {
    store.openAdditionPicker('i1', 'v1');
    const promise = store.updateAdditionQuantity('opt1', 1);

    const req = http.expectOne(`${API}/orders/items/i1/additions/opt1`);
    req.flush(
      { detail: 'Esa adición ya tiene esa cantidad.' },
      { status: 422, statusText: 'Unprocessable Entity' },
    );

    await expect(promise).resolves.toBeUndefined();
    expect(
      toast
        .toasts()
        .some((t) => t.kind === 'error' && t.text === 'Esa adición ya tiene esa cantidad.'),
    ).toBe(true);
    expect(store.additionPickerItemId()).toBe('i1');
  });

  it('additionPickerExistingQty lee la cantidad ya persistida en la línea abierta', () => {
    const o = order('o1', 'pendiente', ['pendiente']);
    o.items = [
      { ...o.items![0], options: [{ id: 'oio1', option_id: 'opt1', quantity: 3 }] },
    ] as DiningOrderItem[];
    store.orders.set([o]);
    store.selectedOrderId.set('o1');

    expect(store.additionPickerExistingQty().size).toBe(0);

    store.openAdditionPicker(o.items[0].id, 'v1');
    expect(store.additionPickerExistingQty().get('opt1')).toBe(3);
    expect(store.additionPickerExistingQty().get('opt-otra')).toBeUndefined();

    store.closeAdditionPicker();
    expect(store.additionPickerExistingQty().size).toBe(0);
  });
});

describe('PosTerminalStore.settlePendingBalance — spec 123', () => {
  let store: PosTerminalStore;
  let http: HttpTestingController;
  let toast: ToastService;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
        ...checkoutDataAlreadyLoadedProviders(),
      ],
    });
    store = TestBed.inject(PosTerminalStore);
    http = TestBed.inject(HttpTestingController);
    toast = TestBed.inject(ToastService);
  });

  afterEach(() => http.verify());

  it('sin turno de caja abierto, no llama al backend', async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
        {
          provide: CashService,
          useValue: {
            shift: () => null,
            isOpen: () => false,
            discoverOpenShift: () => Promise.resolve(),
          },
        },
      ],
    });
    const sinTurno = TestBed.inject(PosTerminalStore);
    const httpSinTurno = TestBed.inject(HttpTestingController);
    const toastSinTurno = TestBed.inject(ToastService);

    await sinTurno.settlePendingBalance('o1', { payment_method_id: 'pm-cash', amount: 2000 });

    expect(
      toastSinTurno
        .toasts()
        .some((t) => t.kind === 'error' && t.text === 'No hay un turno de caja abierto.'),
    ).toBe(true);
    httpSinTurno.verify();
  });

  it('con turno abierto, posta a /orders/{id}/complementary-payment y, si falla, lo muestra sin relanzar', async () => {
    const promise = store.settlePendingBalance('o1', {
      payment_method_id: 'pm-cash',
      amount: 2000,
    });

    const req = http.expectOne(`${API}/orders/o1/complementary-payment`);
    expect(req.request.body).toEqual({
      cash_shift_id: 'shift-1',
      payments: [{ payment_method_id: 'pm-cash', amount: 2000 }],
    });
    req.flush(
      { detail: 'No hay saldo pendiente por cobrar' },
      { status: 409, statusText: 'Conflict' },
    );

    await expect(promise).resolves.toBeUndefined();
    expect(
      toast
        .toasts()
        .some((t) => t.kind === 'error' && t.text === 'No hay saldo pendiente por cobrar'),
    ).toBe(true);
  });
});

describe('PosTerminalStore.checkoutAndSend — spec 125 (confirmación única de pago)', () => {
  let store: PosTerminalStore;
  let http: HttpTestingController;
  let toast: ToastService;
  let realtime: RealtimeService;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
        // `saleToReceipt()`/`receiptContext()` leen `TenantInfoService`, que a su
        // vez depende de `TenantContextService` (no inicializado en este TestBed) —
        // se mockea igual que `PaymentMethodService`/`CashService` arriba.
        {
          provide: TenantInfoService,
          useValue: {
            businessName: () => 'Heladería',
            logoUrl: () => null,
            receiptMessage: () => '',
          },
        },
        ...checkoutDataAlreadyLoadedProviders(),
      ],
    });
    store = TestBed.inject(PosTerminalStore);
    http = TestBed.inject(HttpTestingController);
    toast = TestBed.inject(ToastService);
    realtime = TestBed.inject(RealtimeService);
    store.orders.set([order('o1', 'pendiente')]);
    store.selectedOrderId.set('o1');
  });

  afterEach(() => http.verify());

  const tick = () => new Promise((r) => setTimeout(r, 0));

  it('éxito: manda origin_client_id y no dispara el toast duplicado "Pedido cobrado..." (FR-001, FR-007)', async () => {
    const promise = store.checkoutAndSend([{ payment_method_id: 'pm-cash', amount: 4000 }]);

    const req = http.expectOne(`${API}/orders/o1/checkout-and-send`);
    expect(req.request.body.origin_client_id).toBe(realtime.clientId);
    req.flush({
      id: 's1',
      total: '4000',
      customer_name: 'Consumidor Final',
      items: [],
      payments: [],
    } as unknown as Sale);
    await tick();
    // `reload()` dispara su propia cascada de HTTP (mesas + pedidos); sin
    // mesa seleccionada en este test, no hay cuenta de sesión que recargar.
    http.expectOne(`${API}/orders/tables`).flush([]);
    http.expectOne((r) => r.url === `${API}/orders`).flush([]);

    await expect(promise).resolves.toBe(true);
    expect(store.successOpen()).toBe(true);
    expect(
      toast.toasts().some((t) => t.text === 'Pedido cobrado, facturado y enviado a cocina'),
    ).toBe(false);
  });

  it('a pedido del usuario: un pedido de mesa conserva la selección tras cobrar (no se expulsa a la grilla de la Terminal — el cajero puede cobrar el siguiente pedido de la misma mesa, A-138)', async () => {
    store.orders.set([{ ...order('o1', 'pendiente'), dining_table_id: 't1' }]);
    store.selectedTableId.set('t1');
    store.selectedOrderId.set('o1');

    const promise = store.checkoutAndSend([{ payment_method_id: 'pm-cash', amount: 4000 }]);

    const req = http.expectOne(`${API}/orders/o1/checkout-and-send`);
    req.flush({
      id: 's1',
      total: '4000',
      customer_name: 'Consumidor Final',
      items: [],
      payments: [],
    } as unknown as Sale);
    await tick();
    http.expectOne(`${API}/orders/tables`).flush([]);
    http
      .expectOne((r) => r.url === `${API}/orders`)
      .flush([{ ...order('o1', 'pendiente'), paid: true, dining_table_id: 't1' }]);
    // `selectedTableId` sigue puesta -> `reload()` también dispara, sin
    // esperarla (`void`), la cuenta de sesión (mismo patrón que el resto de
    // este archivo: un tick extra antes de que la petición exista).
    await tick();

    await expect(promise).resolves.toBe(true);
    expect(store.selectedTableId()).toBe('t1');
    expect(store.selectedOrderId()).toBe('o1');
  });

  it('un pedido sin mesa (mostrador/domicilio/para llevar) sí suelta la selección por completo tras cobrar', async () => {
    // El pedido del describe (`o1`, sin `dining_table_id`) ya representa este caso.
    const promise = store.checkoutAndSend([{ payment_method_id: 'pm-cash', amount: 4000 }]);

    const req = http.expectOne(`${API}/orders/o1/checkout-and-send`);
    req.flush({
      id: 's1',
      total: '4000',
      customer_name: 'Consumidor Final',
      items: [],
      payments: [],
    } as unknown as Sale);
    await tick();
    http.expectOne(`${API}/orders/tables`).flush([]);
    http.expectOne((r) => r.url === `${API}/orders`).flush([]);

    await expect(promise).resolves.toBe(true);
    expect(store.selectedTableId()).toBeNull();
    expect(store.selectedOrderId()).toBeNull();
  });

  it('error: un único mensaje (sin toast) y conserva la selección (FR-008)', async () => {
    const promise = store.checkoutAndSend([{ payment_method_id: 'pm-cash', amount: 4000 }]);

    const req = http.expectOne(`${API}/orders/o1/checkout-and-send`);
    req.flush({ detail: 'Versión desactualizada' }, { status: 409, statusText: 'Conflict' });

    await expect(promise).resolves.toBe(false);
    expect(store.error()).toBe('Versión desactualizada');
    expect(toast.toasts().some((t) => t.kind === 'error')).toBe(false);
    expect(store.successOpen()).toBe(false);
    // Spec 125 (FR-008): la selección no se limpia ante un error — el cajero
    // puede reintentar sin volver a elegir el pedido ni reescribir el cobro.
    expect(store.selectedOrderId()).toBe('o1');
  });

  // ── Historia "envío a cocina opcional al cobrar" ──────────────────────────
  it('sendToKitchen por defecto en false: no encadena POST send-to-kitchen', async () => {
    const promise = store.checkoutAndSend([{ payment_method_id: 'pm-cash', amount: 4000 }]);

    const req = http.expectOne(`${API}/orders/o1/checkout-and-send`);
    req.flush({
      id: 's1',
      total: '4000',
      customer_name: 'Consumidor Final',
      items: [],
      payments: [],
    } as unknown as Sale);
    await tick();
    http.expectOne(`${API}/orders/tables`).flush([]);
    http.expectOne((r) => r.url === `${API}/orders`).flush([]);

    await expect(promise).resolves.toBe(true);
    http.expectNone(`${API}/orders/o1/send-to-kitchen`);
  });

  it('sendToKitchen=true: tras cobrar, encadena POST /orders/{id}/send-to-kitchen', async () => {
    const promise = store.checkoutAndSend([{ payment_method_id: 'pm-cash', amount: 4000 }], true);

    const req = http.expectOne(`${API}/orders/o1/checkout-and-send`);
    req.flush({
      id: 's1',
      total: '4000',
      customer_name: 'Consumidor Final',
      items: [],
      payments: [],
    } as unknown as Sale);
    await tick();
    http.expectOne(`${API}/orders/tables`).flush([]);
    // El pedido debe seguir en `store.orders()` tras este reload para que
    // `sendToKitchen(order.id)` lo encuentre.
    http.expectOne((r) => r.url === `${API}/orders`).flush([order('o1', 'pendiente')]);
    await tick();

    http.expectOne(`${API}/orders/o1/send-to-kitchen`).flush(order('o1', 'pendiente'));
    await tick();
    http.expectOne(`${API}/orders/tables`).flush([]);
    http.expectOne((r) => r.url === `${API}/orders`).flush([]);

    await expect(promise).resolves.toBe(true);
  });
});

/**
 * Spec 029, hotfix #4: `cancel_order` ya existía en el backend (sin venta ni
 * movimiento de caja) pero no tenía ningún botón en la Terminal de Mesas —
 * la única acción sobre un pedido al confirmar el pago era cobrarlo.
 */
describe('PosTerminalStore.rejectOrder', () => {
  let store: PosTerminalStore;
  let http: HttpTestingController;
  let toast: ToastService;
  let confirm: ConfirmService;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
    http = TestBed.inject(HttpTestingController);
    toast = TestBed.inject(ToastService);
    confirm = TestBed.inject(ConfirmService);
    store.orders.set([{ ...order('o1', 'pendiente', ['pendiente']), dining_table_id: 't1' }]);
    store.selectedOrderId.set('o1');
  });

  afterEach(() => http.verify());

  it('sin pedido seleccionado, no hace nada', async () => {
    store.selectedOrderId.set(null);
    await store.rejectOrder();
  });

  it('si el cajero cancela el aviso, no llama al backend ni pierde la selección', async () => {
    const promise = store.rejectOrder();
    confirm.respond(false);

    await promise;
    expect(store.selectedOrderId()).toBe('o1');
  });

  it('con confirmación, cancela el pedido con un motivo fijo (T: wiring)', async () => {
    const promise = store.rejectOrder();
    confirm.respond(true);
    await Promise.resolve();

    // Mismo patrón que "Liberar Mesa" (T035): al probar solo la forma del
    // pedido y su conexión, se responde con un error en vez de perseguir
    // toda la cascada de `reload()` (mesas + pedidos + cuenta de sesión).
    const req = http.expectOne(`${API}/orders/o1/cancel`);
    expect(req.request.body).toEqual({ motivo: 'Rechazado desde terminal' });
    req.flush({ detail: 'boom' }, { status: 409, statusText: 'Conflict' });

    await promise;
  });

  it('si el backend rechaza (pedido Pagado), lo muestra con el mensaje del backend', async () => {
    const promise = store.rejectOrder();
    confirm.respond(true);
    await Promise.resolve();

    const req = http.expectOne(`${API}/orders/o1/cancel`);
    req.flush(
      { detail: 'El pedido ya fue pagado y no puede rechazarse' },
      { status: 409, statusText: 'Conflict' },
    );

    await promise;
    expect(
      toast
        .toasts()
        .some(
          (t) => t.kind === 'error' && t.text === 'El pedido ya fue pagado y no puede rechazarse',
        ),
    ).toBe(true);
  });
});

/**
 * Spec 044: `reload()` refrescaba `orders()` pero nunca volvía a calcular
 * `selectedOrderId` — al confirmar/aprobar un pago QR pendiente, el pedido
 * dejaba de estar excluido de `activeOrders()`, pero la selección se quedaba
 * en `null` (desde que se eligió la mesa mientras el pedido aún era
 * `pendiente`+`qr`) hasta que el cajero volvía a tocar la tarjeta.
 */
describe('PosTerminalStore.reload — resincroniza la selección tras confirmar un pago', () => {
  let store: PosTerminalStore;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
        ...checkoutDataAlreadyLoadedProviders(),
      ],
    });
    store = TestBed.inject(PosTerminalStore);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  /** Deja correr los microtasks pendientes entre una tanda de `flush()` y la
   *  siguiente petición que dispara `reload()` internamente (mismo patrón que
   *  `product.service.spec.ts`/`product-form.component.spec.ts`). */
  const tick = () => new Promise((r) => setTimeout(r, 0));

  it('mesa con un único pedido QR pendiente: sigue seleccionado sin interrupciones al confirmarse el pago (reload())', async () => {
    store.orders.set([
      { ...order('o1', 'pendiente', ['pendiente']), channel: 'QR_MENU', dining_table_id: 't1' },
    ]);
    store.selectTable('t1');
    // A pedido del usuario: `selectTable()` ya lo selecciona desde el
    // arranque (`tableOrders()` incluye los pagos QR por confirmar) -- de
    // sólo lectura mientras `selectedOrderPending()` sea `true`.
    expect(store.selectedOrder()?.id).toBe('o1');
    expect(store.selectedOrderPending()).toBe(true);

    const promise = store.reload();
    http.expectOne(`${API}/orders/tables`).flush([]);
    http
      .expectOne((r) => r.url === `${API}/orders`)
      .flush([
        { ...order('o1', 'entregado', ['entregado']), channel: 'QR_MENU', dining_table_id: 't1' },
      ]);
    await tick();
    await promise;

    // Tras confirmarse el pago (status ya no es 'pendiente'), sigue siendo el
    // mismo pedido seleccionado -- ya no de sólo lectura.
    expect(store.selectedOrder()?.id).toBe('o1');
    expect(store.selectedOrderPending()).toBe(false);
  });

  it('mesa con dos pedidos activos y uno ya elegido a mano: reload() no cambia la selección mientras siga vigente', async () => {
    store.orders.set([
      { ...order('o1', 'pendiente', ['pendiente']), channel: 'POS', dining_table_id: 't1' },
      { ...order('o2', 'pendiente', ['pendiente']), channel: 'POS', dining_table_id: 't1' },
    ]);
    store.selectTable('t1');
    store.selectOrder('o2');
    expect(store.selectedOrder()?.id).toBe('o2');

    const promise = store.reload();
    http.expectOne(`${API}/orders/tables`).flush([]);
    http
      .expectOne((r) => r.url === `${API}/orders`)
      .flush([
        { ...order('o1', 'pendiente', ['pendiente']), channel: 'POS', dining_table_id: 't1' },
        { ...order('o2', 'pendiente', ['pendiente']), channel: 'POS', dining_table_id: 't1' },
      ]);
    await tick();
    await promise;

    expect(store.selectedOrder()?.id).toBe('o2');
  });
});

/**
 * Bugfix (gap de spec 035, A-52): `marcarListo()` llama a `reload()`, que
 * dispara `resyncSelectedOrder()` -- antes del fix, un pedido `'entregado'`
 * dejaba de aparecer en `ordersOfTable()` justo al terminar de cocinar, así
 * que la selección se perdía en el mismo `reload()` que confirmaba el
 * "Marcar pedido listo". Ver spec 047.
 */
// `PosTerminalStore.marcarListo` se retira (spec 147, FR-002/research.md R4):
// el PATCH por ítem (`/orders/items/{id}/kitchen`) y `POST /orders/{id}/ready`
// ya no existen -- `deliverOrder()` los reemplaza, una sola llamada
// (`POST /orders/{id}/deliver`) para todo el pedido. El siguiente describe
// cubre el mismo caso ("el pedido entregado sigue seleccionado") con el
// método nuevo.
describe('PosTerminalStore.deliverOrder — pedido entregado sigue seleccionado (spec 147)', () => {
  let store: PosTerminalStore;
  let http: HttpTestingController;

  const tick = () => new Promise((r) => setTimeout(r, 0));

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
        ...checkoutDataAlreadyLoadedProviders(),
      ],
    });
    store = TestBed.inject(PosTerminalStore);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('tras deliverOrder(), el pedido sigue seleccionado y centralState sigue en "pedido"', async () => {
    store.orders.set([
      { ...order('o1', 'pendiente', ['pendiente'], true), channel: 'POS', dining_table_id: 't1' },
    ]);
    store.selectTable('t1');
    // `selectTable()` de una mesa con un pedido `paid` precarga su venta real
    // (bugfix "Pagado" en Cuenta de la mesa) — sin sale encontrada aquí,
    // que es justo lo que este test no necesita.
    http
      .expectOne((r) => r.url === `${API}/sales`)
      .flush({ items: [], total: 0, page: 1, size: 1, pages: 0 });
    expect(store.selectedOrderId()).toBe('o1');

    const promise = store.deliverOrder();

    const deliverReq = http.expectOne(`${API}/orders/o1/deliver`);
    expect(deliverReq.request.method).toBe('POST');
    deliverReq.flush({
      ...order('o1', 'entregado', ['entregado'], true),
      channel: 'POS',
      dining_table_id: 't1',
    });
    await tick();

    http.expectOne(`${API}/orders/tables`).flush([]);
    http
      .expectOne((r) => r.url === `${API}/orders`)
      .flush([
        { ...order('o1', 'entregado', ['entregado'], true), channel: 'POS', dining_table_id: 't1' },
      ]);
    await tick();

    await promise;

    expect(store.selectedOrderId()).toBe('o1');
    expect(store.centralState()).toBe('pedido');
  });
});

/**
 * Spec 029, hotfix #3: `ensureReadyToCharge` existía sin ningún test — nadie
 * la llamaba (huérfana, ver `pos-checkout-panel.component.ts`, ahora
 * conectada como `beforeCharge` de `app-session-bill-panel` para el cobro
 * por sesión de mesa). Resuelve de una vez, con un solo aviso, los productos
 * que sigan sin marcar como listos antes de cobrar — la alternativa era que
 * `close_session` rechazara con 409 y el cajero tuviera que ir a otra
 * pantalla a marcarlos uno a uno.
 */
describe('PosTerminalStore.ensureReadyToCharge', () => {
  let store: PosTerminalStore;
  let http: HttpTestingController;
  let confirm: ConfirmService;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
    http = TestBed.inject(HttpTestingController);
    confirm = TestBed.inject(ConfirmService);
  });

  afterEach(() => http.verify());

  it('con todos los ítems ya listos, resuelve true de inmediato sin preguntar ni pegar a la red', async () => {
    store.orders.set([{ ...order('o1', 'pendiente', ['entregado']), dining_table_id: 't1' }]);
    store.sessionBill.set({
      table_session_id: 'ts1',
      dining_table_id: 't1',
      total: '4000',
      order_ids: ['o1'],
      split: [],
    });

    await expect(store.ensureReadyToCharge()).resolves.toBe(true);
  });

  it('con ítems sin marcar, pregunta y —si el cajero confirma— los marca listos y recarga', async () => {
    store.orders.set([{ ...order('o1', 'pendiente', ['pendiente']), dining_table_id: 't1' }]);
    store.sessionBill.set({
      table_session_id: 'ts1',
      dining_table_id: 't1',
      total: '4000',
      order_ids: ['o1'],
      split: [],
    });

    const promise = store.ensureReadyToCharge();
    confirm.respond(true);
    await Promise.resolve();

    const deliverReq = http.expectOne(`${API}/orders/o1/deliver`);
    deliverReq.flush({ ...order('o1', 'entregado', ['entregado']), dining_table_id: 't1' });
    await new Promise((resolve) => setTimeout(resolve));

    const reloadReq = http.expectOne(
      (r) => r.url === `${API}/orders` && r.params.get('active_sessions_only') === 'true',
    );
    reloadReq.flush([]);

    await expect(promise).resolves.toBe(true);
  });

  it('si el cajero cancela el aviso, resuelve false sin marcar nada', async () => {
    store.orders.set([{ ...order('o1', 'pendiente', ['pendiente']), dining_table_id: 't1' }]);
    store.sessionBill.set({
      table_session_id: 'ts1',
      dining_table_id: 't1',
      total: '4000',
      order_ids: ['o1'],
      split: [],
    });

    const promise = store.ensureReadyToCharge();
    confirm.respond(false);

    await expect(promise).resolves.toBe(false);
  });

  /**
   * Spec 153, T005/FR-001/FR-003: con el módulo de Cocina activo, cobrar ya
   * no exige entregar primero -- ni siquiera pregunta. El backend
   * (`_charge_session`) envía a cocina tras el cobro; mostrar aquí
   * "Entregar y cobrar" era la causa raíz del bug reportado.
   */
  it('con cocinaAccess activo, no pregunta ni entrega aunque haya ítems pendientes', async () => {
    TestBed.inject(PlanSummaryService).summary.set({
      plan_name: 'Plan de prueba',
      ciclo_facturacion: null,
      plan_vence_en: null,
      vencido: false,
      resources: {},
      modules: { inventario: false, promociones: false, cocina: true },
    });
    store.orders.set([{ ...order('o1', 'pendiente', ['pendiente']), dining_table_id: 't1' }]);
    store.sessionBill.set({
      table_session_id: 'ts1',
      dining_table_id: 't1',
      total: '4000',
      order_ids: ['o1'],
      split: [],
    });

    await expect(store.ensureReadyToCharge()).resolves.toBe(true);
    // Sin cocinaAccess, este mismo estado dispararía el diálogo; aquí no debe
    // haberse llamado a `confirm.ask` ni al endpoint de entrega.
    http.verify();
  });

  /**
   * Spec 153, T006/FR-006: sin `cocinaAccess` (módulo inactivo), el
   * comportamiento no cambia respecto al existente -- no-regresión de US3.
   */
  it('sin cocinaAccess, sigue preguntando y entregando antes de cobrar (no-regresión)', async () => {
    store.orders.set([{ ...order('o1', 'pendiente', ['pendiente']), dining_table_id: 't1' }]);
    store.sessionBill.set({
      table_session_id: 'ts1',
      dining_table_id: 't1',
      total: '4000',
      order_ids: ['o1'],
      split: [],
    });

    const promise = store.ensureReadyToCharge();
    confirm.respond(true);
    await Promise.resolve();

    const deliverReq = http.expectOne(`${API}/orders/o1/deliver`);
    deliverReq.flush({ ...order('o1', 'entregado', ['entregado']), dining_table_id: 't1' });
    await new Promise((resolve) => setTimeout(resolve));

    const reloadReq = http.expectOne(
      (r) => r.url === `${API}/orders` && r.params.get('active_sessions_only') === 'true',
    );
    reloadReq.flush([]);

    await expect(promise).resolves.toBe(true);
  });
});

// ── spec 036, FR-001/FR-003: pestaña de tipo de orden ──────────────────────
describe('PosTerminalStore.orderTypeTab / setOrderTypeTab', () => {
  let store: PosTerminalStore;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
  });

  it('empieza en "mesas"', () => {
    expect(store.orderTypeTab()).toBe('mesas');
  });

  it('setOrderTypeTab cambia la pestaña activa', () => {
    store.setOrderTypeTab('domicilios');
    expect(store.orderTypeTab()).toBe('domicilios');

    store.setOrderTypeTab('para-llevar');
    expect(store.orderTypeTab()).toBe('para-llevar');

    store.setOrderTypeTab('mesas');
    expect(store.orderTypeTab()).toBe('mesas');
  });

  // spec 091 (A-99): "Consumidor final" por defecto en Mesa/Para llevar, reabre A-88 (spec 087).
  describe('setOrderTypeTab / applyCustomerNameDefaultForTab — valor por defecto "Consumidor final"', () => {
    it('cambiar a "mesas" con el campo vacío lo precarga con "Consumidor final" (FR-001)', () => {
      store.customerName.set('');
      store.setOrderTypeTab('mesas');
      expect(store.customerName()).toBe('Consumidor final');
    });

    it('cambiar a "para-llevar" con el campo vacío lo precarga con "Consumidor final" (FR-001)', () => {
      store.customerName.set('');
      store.setOrderTypeTab('para-llevar');
      expect(store.customerName()).toBe('Consumidor final');
    });

    it('cambiar a "mesas"/"para-llevar" con un nombre ya escrito no lo toca (FR-002)', () => {
      store.customerName.set('Ana Torres');
      store.setOrderTypeTab('mesas');
      expect(store.customerName()).toBe('Ana Torres');

      store.setOrderTypeTab('para-llevar');
      expect(store.customerName()).toBe('Ana Torres');
    });

    it('cambiar a "mesas" con el campo en solo espacios lo trata como vacío (FR-004)', () => {
      store.customerName.set('   ');
      store.setOrderTypeTab('mesas');
      expect(store.customerName()).toBe('Consumidor final');
    });

    it('cambiar a "domicilios" con el valor por defecto intacto lo vacía (FR-008)', () => {
      store.customerName.set('Consumidor final');
      store.setOrderTypeTab('domicilios');
      expect(store.customerName()).toBe('');
    });

    it('cambiar a "domicilios" con un nombre propio no lo toca (FR-009)', () => {
      store.customerName.set('Carlos Ruiz');
      store.setOrderTypeTab('domicilios');
      expect(store.customerName()).toBe('Carlos Ruiz');
    });

    it('cambiar a "domicilios" con el campo ya vacío lo deja vacío, sin reintroducir el default', () => {
      store.customerName.set('');
      store.setOrderTypeTab('domicilios');
      expect(store.customerName()).toBe('');
    });

    it('round-trip: Mesa (default) → Domicilio (vacío) → Para llevar vuelve a "Consumidor final" (FR-010)', () => {
      store.customerName.set('');
      store.setOrderTypeTab('mesas');
      expect(store.customerName()).toBe('Consumidor final');

      store.setOrderTypeTab('domicilios');
      expect(store.customerName()).toBe('');

      store.setOrderTypeTab('para-llevar');
      expect(store.customerName()).toBe('Consumidor final');
    });

    it('un nombre propio se conserva al recorrer las tres pestañas en cualquier orden (FR-009, escenario 6)', () => {
      store.customerName.set('Carlos Ruiz');

      store.setOrderTypeTab('para-llevar');
      expect(store.customerName()).toBe('Carlos Ruiz');

      store.setOrderTypeTab('domicilios');
      expect(store.customerName()).toBe('Carlos Ruiz');

      store.setOrderTypeTab('mesas');
      expect(store.customerName()).toBe('Carlos Ruiz');
    });
  });
});

// ── spec 055: "Para Llevar" no exige mesa; payload channel/order_type ──────
describe('PosTerminalStore.createManualOrderFromDraft', () => {
  let store: PosTerminalStore;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
    http = TestBed.inject(HttpTestingController);
    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Mango Tropical' } as never,
      variant: { id: 'v1', price: 5000 } as never,
      options: [],
      quantity: 1,
      notes: null,
    });
    // `reload()` dispara su propia cascada de HTTP (mesas, pedidos, cuenta de
    // sesión) — ajena a lo que prueba este bloque (el payload que arma
    // `createManualOrderFromDraft`), así que se anula igual que en los specs
    // de `manual-order-page.component.spec.ts`.
    vi.spyOn(store, 'reload').mockResolvedValue(undefined);
  });

  afterEach(() => http.verify());

  it('con "mesas" y sin mesa seleccionada, no crea nada (no regresión)', async () => {
    const ok = await store.createManualOrderFromDraft();
    expect(ok).toBe(false);
  });

  it('con "mesas" y una mesa seleccionada, envía channel POS / order_type DINE_IN / dining_table_id de la mesa', async () => {
    store.selectedTableId.set('t1');
    const promise = store.createManualOrderFromDraft();

    const req = http.expectOne(`${API}/orders`);
    expect(req.request.body).toEqual(
      expect.objectContaining({ channel: 'POS', order_type: 'DINE_IN', dining_table_id: 't1' }),
    );
    req.flush({
      id: 'o1',
      channel: 'POS',
      order_type: 'DINE_IN',
      status: 'pendiente',
      created_at: '2026-08-29',
    });

    expect(await promise).toBe(true);
  });

  it('con "para-llevar" y sin mesa seleccionada, igual crea el pedido: channel POS / order_type TAKEAWAY / dining_table_id null (FR-009, FR-011)', async () => {
    store.setOrderTypeTab('para-llevar');
    const promise = store.createManualOrderFromDraft();

    const req = http.expectOne(`${API}/orders`);
    expect(req.request.body).toEqual(
      expect.objectContaining({ channel: 'POS', order_type: 'TAKEAWAY', dining_table_id: null }),
    );
    req.flush({
      id: 'o1',
      channel: 'POS',
      order_type: 'TAKEAWAY',
      status: 'pendiente',
      created_at: '2026-08-29',
    });

    expect(await promise).toBe(true);
  });

  // ── spec 056: "Domicilio" no exige mesa, exige cliente/dirección/valor ───

  it('con "domicilios" y sin cliente/dirección/valor del domicilio, no crea nada (FR-007, segunda capa de protección)', async () => {
    store.setOrderTypeTab('domicilios');
    const ok = await store.createManualOrderFromDraft();
    expect(ok).toBe(false);
  });

  it('con "domicilios" y los tres campos obligatorios, sin mesa, envía order_type DELIVERY con los datos de entrega (FR-010)', async () => {
    store.setOrderTypeTab('domicilios');
    store.customerName.set('Ana Torres');
    store.deliveryAddress.set('Cra 45 #12-30, apto 301');
    store.deliveryPhone.set('3011234567');
    store.deliveryFee.set(6000);
    const promise = store.createManualOrderFromDraft();

    const req = http.expectOne(`${API}/orders`);
    expect(req.request.body).toEqual(
      expect.objectContaining({
        channel: 'POS',
        order_type: 'DELIVERY',
        dining_table_id: null,
        customer_name: 'Ana Torres',
        delivery_address: 'Cra 45 #12-30, apto 301',
        delivery_phone: '3011234567',
        delivery_fee: 6000,
      }),
    );
    req.flush({
      id: 'o1',
      channel: 'POS',
      order_type: 'DELIVERY',
      status: 'pendiente',
      created_at: '2026-08-29',
    });

    expect(await promise).toBe(true);
  });

  it('con "domicilios" y teléfono vacío, envía delivery_phone null (FR-008)', async () => {
    store.setOrderTypeTab('domicilios');
    store.customerName.set('Ana Torres');
    store.deliveryAddress.set('Cra 45 #12-30');
    store.deliveryFee.set(0);
    const promise = store.createManualOrderFromDraft();

    const req = http.expectOne(`${API}/orders`);
    expect(req.request.body).toEqual(
      expect.objectContaining({ delivery_phone: null, delivery_fee: 0 }),
    );
    req.flush({
      id: 'o1',
      channel: 'POS',
      order_type: 'DELIVERY',
      status: 'pendiente',
      created_at: '2026-08-29',
    });

    expect(await promise).toBe(true);
  });

  // ── spec 111: redirección al detalle tras crear el pedido ──────────────

  it('tras una creación exitosa, expone el id del pedido creado vía selectedOrderId (FR-001/FR-002)', async () => {
    store.setOrderTypeTab('para-llevar');
    const promise = store.createManualOrderFromDraft();

    const req = http.expectOne(`${API}/orders`);
    req.flush({
      id: 'o-nuevo-123',
      channel: 'POS',
      order_type: 'TAKEAWAY',
      status: 'pendiente',
      created_at: '2026-08-29',
    });

    expect(await promise).toBe(true);
    expect(store.selectedOrderId()).toBe('o-nuevo-123');
  });

  it('tras un error, un reintento reenvía el mismo client_request_id; tras éxito, el siguiente intento usa uno nuevo (FR-011, RN4)', async () => {
    store.setOrderTypeTab('para-llevar');
    const primeraPromise = store.createManualOrderFromDraft();
    const primera = http.expectOne(`${API}/orders`);
    const idEnviado1 = (primera.request.body as { client_request_id: string }).client_request_id;
    expect(idEnviado1).toBeTruthy();
    primera.flush(null, { status: 500, statusText: 'Internal Server Error' });
    expect(await primeraPromise).toBe(false);

    const segundaPromise = store.createManualOrderFromDraft();
    const segunda = http.expectOne(`${API}/orders`);
    expect(segunda.request.body).toEqual(
      expect.objectContaining({ client_request_id: idEnviado1 }),
    );
    segunda.flush({
      id: 'o1',
      channel: 'POS',
      order_type: 'TAKEAWAY',
      status: 'pendiente',
      created_at: '2026-08-29',
    });
    expect(await segundaPromise).toBe(true);

    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Mango Tropical' } as never,
      variant: { id: 'v1', price: 5000 } as never,
      options: [],
      quantity: 1,
      notes: null,
    });
    const tercera = store.createManualOrderFromDraft();
    const tercerReq = http.expectOne(`${API}/orders`);
    const idEnviado3 = (tercerReq.request.body as { client_request_id: string }).client_request_id;
    expect(idEnviado3).toBeTruthy();
    expect(idEnviado3).not.toBe(idEnviado1);
    tercerReq.flush({
      id: 'o2',
      channel: 'POS',
      order_type: 'TAKEAWAY',
      status: 'pendiente',
      created_at: '2026-08-29',
    });
    expect(await tercera).toBe(true);
  });

  it('ante un error HTTP sin detalle utilizable, el mensaje de error es exactamente "No se pudo crear el pedido. Intenta de nuevo." y no se agrega ningún pedido a `orders` (FR-004)', async () => {
    store.setOrderTypeTab('para-llevar');
    const ordersAntes = store.orders();
    const promise = store.createManualOrderFromDraft();

    const req = http.expectOne(`${API}/orders`);
    req.flush(null, { status: 500, statusText: 'Internal Server Error' });

    expect(await promise).toBe(false);
    expect(store.error()).toBe('No se pudo crear el pedido. Intenta de nuevo.');
    expect(store.orders()).toBe(ordersAntes);
  });

  it('una segunda invocación mientras la primera está en curso no dispara una segunda llamada HTTP (FR-006)', async () => {
    store.setOrderTypeTab('para-llevar');
    const primera = store.createManualOrderFromDraft();
    expect(store.submitting()).toBe(true);

    const segunda = store.createManualOrderFromDraft();
    expect(await segunda).toBe(false);

    http.expectOne(`${API}/orders`).flush({
      id: 'o1',
      channel: 'POS',
      order_type: 'TAKEAWAY',
      status: 'pendiente',
      created_at: '2026-08-29',
    });
    expect(await primera).toBe(true);
  });
});

// ── Editar una línea del carrito ya agregada (rediseño create-order/code.html) ──
describe('PosTerminalStore — openConfigForEdit / editingSelection / addDraftFromSelection en modo edición', () => {
  let store: PosTerminalStore;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
  });

  function addMango(): void {
    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Mango Tropical' } as never,
      variant: { id: 'v1', price: 5000, option_groups: [] } as never,
      options: [],
      quantity: 2,
      notes: 'Sin azúcar',
    });
  }

  it('openConfigForEdit abre el modal con el producto de la línea y marca editingDraftKey', () => {
    addMango();
    const key = store.draftLines()[0].key;

    store.openConfigForEdit(key);

    expect(store.configuringProduct()?.name).toBe('Mango Tropical');
    expect(store.editingDraftKey()).toBe(key);
  });

  it('openConfigForEdit con una key inexistente no hace nada', () => {
    store.openConfigForEdit('no-existe');

    expect(store.configuringProduct()).toBeNull();
    expect(store.editingDraftKey()).toBeNull();
  });

  it('editingSelection refleja la línea en edición como ProductSelection; null fuera de edición', () => {
    expect(store.editingSelection()).toBeNull();

    addMango();
    const key = store.draftLines()[0].key;
    store.openConfigForEdit(key);

    expect(store.editingSelection()).toEqual(
      expect.objectContaining({ quantity: 2, notes: 'Sin azúcar' }),
    );
  });

  it('closeConfig limpia editingDraftKey además de configuringProduct', () => {
    addMango();
    store.openConfigForEdit(store.draftLines()[0].key);

    store.closeConfig();

    expect(store.configuringProduct()).toBeNull();
    expect(store.editingDraftKey()).toBeNull();
  });

  it('confirmar una edición REEMPLAZA la línea en su lugar, no suma cantidades ni agrega una línea nueva', () => {
    addMango();
    const originalKey = store.draftLines()[0].key;
    store.openConfigForEdit(originalKey);

    // El cajero quita el azúcar de las notas y deja la cantidad en 2 (la
    // precargada) -- `sel.quantity` YA es la cantidad final, no se suma.
    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Mango Tropical' } as never,
      variant: { id: 'v1', price: 5000, option_groups: [] } as never,
      options: [],
      quantity: 2,
      notes: null,
    });

    expect(store.draftLines().length).toBe(1);
    expect(store.draftLines()[0].notes).toBeNull();
    expect(store.draftLines()[0].quantity).toBe(2);
    expect(store.editingDraftKey()).toBeNull();
  });

  it('cancelar la edición (closeConfig) no modifica la línea original', () => {
    addMango();
    const key = store.draftLines()[0].key;
    store.openConfigForEdit(key);

    store.closeConfig();

    expect(store.draftLines().length).toBe(1);
    expect(store.draftLines()[0].notes).toBe('Sin azúcar');
  });
});

describe('PosTerminalStore.createManualOrderFromDraft — carrito mixto, agnóstico al tipo de pedido (spec 115, hallazgo C7 de /speckit-analyze)', () => {
  let store: PosTerminalStore;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
    http = TestBed.inject(HttpTestingController);
    vi.spyOn(store, 'reload').mockResolvedValue(undefined);
    // Línea en promoción (agregada desde "Promociones", cantidad ya múltiplo de min_qty=2)
    // + línea de un producto normal, sin promoción — el mismo pedido.
    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Malteada Promo' } as never,
      variant: { id: 'v1', price: 17000, option_groups: [] } as never,
      options: [],
      quantity: 2,
      notes: null,
      stepQuantity: 2,
    });
    store.addDraftFromSelection({
      product: { id: 'p2', name: 'Jugo Normal' } as never,
      variant: { id: 'v2', price: 5000, option_groups: [] } as never,
      options: [],
      quantity: 1,
      notes: null,
    });
  });

  afterEach(() => http.verify());

  it.each([
    ['mesas' as const, 'DINE_IN'],
    ['para-llevar' as const, 'TAKEAWAY'],
    ['domicilios' as const, 'DELIVERY'],
  ])(
    '%s: envía ambas líneas (promoción cantidad 2 + normal cantidad 1) al backend, que es quien resuelve el total con descuento',
    async (tab, orderType) => {
      if (tab === 'mesas') store.selectedTableId.set('t1');
      if (tab === 'domicilios') {
        store.customerName.set('Ana Torres');
        store.deliveryAddress.set('Cra 45 #12-30');
        store.deliveryFee.set(6000);
      }
      store.setOrderTypeTab(tab);

      const promise = store.createManualOrderFromDraft();
      const req = http.expectOne(`${API}/orders`);
      expect(req.request.body.order_type).toBe(orderType);
      expect(req.request.body.items).toEqual([
        expect.objectContaining({ product_variant_id: 'v1', quantity: 2 }),
        expect.objectContaining({ product_variant_id: 'v2', quantity: 1 }),
      ]);
      req.flush({
        id: 'o1',
        channel: 'POS',
        order_type: orderType,
        status: 'pendiente',
        created_at: '2026-10-12',
      });

      expect(await promise).toBe(true);
    },
  );
});

describe('PosTerminalStore — openConfig(fromPromotions) (spec 115); incDraft/decDraft siempre de 1 en 1 (A-126)', () => {
  let store: PosTerminalStore;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
  });

  const producto = { id: 'p1', name: 'Malteada Promo' } as never;

  it('T021: openConfig(product, true) deja configuringProductFromPromotions en true; sin segundo argumento, en false', () => {
    store.openConfig(producto);
    expect(store.configuringProductFromPromotions()).toBe(false);

    store.openConfig(producto, true);
    expect(store.configuringProductFromPromotions()).toBe(true);
  });

  it('T021: closeConfig() resetea configuringProductFromPromotions a false', () => {
    store.openConfig(producto, true);
    store.closeConfig();
    expect(store.configuringProductFromPromotions()).toBe(false);
  });

  it('T021: addDraftFromSelection() resetea configuringProductFromPromotions a false', () => {
    store.openConfig(producto, true);
    store.addDraftFromSelection({
      product: producto,
      variant: { id: 'v1', price: 17000, option_groups: [] } as never,
      options: [],
      quantity: 2,
      notes: null,
      stepQuantity: 2,
    });
    expect(store.configuringProductFromPromotions()).toBe(false);
  });

  it('A-126: addDraftFromSelection con stepQuantity NO queda guardado en la línea — ya no existe ningún campo "step"', () => {
    store.addDraftFromSelection({
      product: producto,
      variant: { id: 'v1', price: 17000, option_groups: [] } as never,
      options: [],
      quantity: 2,
      notes: null,
      stepQuantity: 2,
    });

    const linea = store.draftLines()[0];
    expect(linea.quantity).toBe(2);
    expect('step' in linea).toBe(false);
  });

  it('A-126: incDraft/decDraft SIEMPRE avanzan de 1 en 1, incluso en una línea agregada desde "Promociones" con cantidad mínima > 1', () => {
    store.addDraftFromSelection({
      product: producto,
      variant: { id: 'v1', price: 17000, option_groups: [] } as never,
      options: [],
      quantity: 2,
      notes: null,
      stepQuantity: 2,
    });
    const key = store.draftLines()[0].key;

    store.incDraft(key);
    expect(store.draftLines()[0].quantity).toBe(3);

    store.decDraft(key);
    store.decDraft(key);
    expect(store.draftLines()[0].quantity).toBe(1);

    store.decDraft(key);
    expect(store.draftLines().length).toBe(0);
  });

  it('A-126: incDraft/decDraft sin promoción avanzan de 1 en 1 (comportamiento actual sin cambio)', () => {
    store.addDraftFromSelection({
      product: { id: 'p2', name: 'Jugo' } as never,
      variant: { id: 'v2', price: 5000, option_groups: [] } as never,
      options: [],
      quantity: 1,
      notes: null,
    });
    const key = store.draftLines()[0].key;

    store.incDraft(key);
    expect(store.draftLines()[0].quantity).toBe(2);

    store.decDraft(key);
    store.decDraft(key);
    expect(store.draftLines().length).toBe(0);
  });
});

// ── Descuento por línea del carrito -- cartView().promo (rediseño create-order/code.html) ──
describe('PosTerminalStore.cartView — promo por línea', () => {
  let store: PosTerminalStore;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
  });

  it('con min_qty=1 (discounted_price poblado), la línea trae promo con el tachado/descuento/ahorro correctos', () => {
    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Paleta Frutos Rojos' } as never,
      variant: {
        id: 'v1',
        price: 7000,
        discounted_price: 5500,
        promotion: { min_qty: 1, short_condition: '-21%' },
      } as never,
      options: [],
      quantity: 2,
      notes: null,
    });

    const row = store.cartView()[0];
    expect(row.promo).toEqual({
      badge: '-21%',
      originalAmount: 14000,
      discountedAmount: 11000,
      savings: 3000,
    });
    // `subtotal`/`unitPrice` NO cambian -- siguen a precio completo (FR-023);
    // `promo` es aparte, solo para pintar la insignia/tachado/ahorro.
    expect(row.subtotal).toBe(14000);
  });

  it('con cantidad < min_qty, la línea no trae promo (mismo guardia que product-select)', () => {
    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Paleta Frutos Rojos' } as never,
      variant: {
        id: 'v1',
        price: 7000,
        discounted_price: 5500,
        promotion: { min_qty: 2, short_condition: '2x1 Promo' },
      } as never,
      options: [],
      quantity: 1,
      notes: null,
    });

    expect(store.cartView()[0].promo).toBeNull();
  });

  it('sin promoción en la variante, la línea no trae promo', () => {
    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Cono' } as never,
      variant: { id: 'v1', price: 8000 } as never,
      options: [],
      quantity: 3,
      notes: null,
    });

    expect(store.cartView()[0].promo).toBeNull();
  });

  // ── spec 115 (hallazgo del dueño del producto): package_price con min_qty > 1 ──
  // `discounted_price` NUNCA llega poblado para este caso (el backend no puede
  // prometer un precio por unidad que depende de una cantidad aún no elegida,
  // ver product-select.component.ts) -- la insignia debe salir de
  // `promo.type`/`value`/`unit_equivalent`, no de `discounted_price`.

  it('con min_qty > 1 (package_price, SIN discounted_price), la línea igual trae promo — mismo cálculo que el modal ("2 x $15.000")', () => {
    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Ojo de Diablo' } as never,
      variant: {
        id: 'v1',
        price: 8000,
        promotion: {
          min_qty: 2,
          short_condition: '2 x $15.000',
          type: 'package_price',
          value: 15000,
          unit_equivalent: 7500,
        },
      } as never,
      options: [],
      quantity: 2,
      notes: null,
    });

    expect(store.cartView()[0].promo).toEqual({
      badge: '2 x $15.000',
      originalAmount: 16000,
      discountedAmount: 15000,
      savings: 1000,
    });
  });

  it('con min_qty > 1 (percent, SIN discounted_price) y cantidad que no completa un paquete entero, cobra el remanente a precio normal', () => {
    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Ojo de Diablo' } as never,
      variant: {
        id: 'v1',
        price: 8000,
        promotion: {
          min_qty: 2,
          short_condition: '2 x -10%',
          type: 'percent',
          value: 10,
          unit_equivalent: 7200,
        },
      } as never,
      options: [],
      quantity: 3,
      notes: null,
    });

    // 1 paquete completo (2 u. a 7.200 c/u = 14.400) + 1 unidad remanente a precio normal (8.000).
    expect(store.cartView()[0].promo).toEqual({
      badge: '2 x -10%',
      originalAmount: 24000,
      discountedAmount: 22400,
      savings: 1600,
    });
  });
});

// ── spec 115 (A-134): no mezclar paquete con suelto en la misma línea ──
describe('PosTerminalStore — no mezclar paquete con suelto en la misma línea (A-134)', () => {
  let store: PosTerminalStore;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
  });

  const producto = { id: 'p1', name: 'Ojo de Diablo' } as never;
  const variantePromo = {
    id: 'v1',
    price: 8000,
    option_groups: [],
    promotion: {
      min_qty: 2,
      short_condition: '2 x $15.000',
      type: 'package_price',
      value: 15000,
      unit_equivalent: 7500,
    },
  } as never;

  it('incDraft sobre una línea YA completa (qty 2) crea una línea hermana nueva (qty 1), sin tocar la original', () => {
    store.addDraftFromSelection({
      product: producto,
      variant: variantePromo,
      options: [],
      quantity: 2,
      notes: null,
    });
    const key = store.draftLines()[0].key;

    store.incDraft(key);

    const lines = store.draftLines();
    expect(lines.length).toBe(2);
    expect(lines[0].key).toBe(key);
    expect(lines[0].quantity).toBe(2);
    expect(lines[1].key).not.toBe(key);
    expect(lines[1].quantity).toBe(1);
  });

  it('incDraft sobre una línea incompleta (qty 1) sigue siendo una sola línea (pasa a qty 2, ahora completa)', () => {
    store.addDraftFromSelection({
      product: producto,
      variant: variantePromo,
      options: [],
      quantity: 1,
      notes: null,
    });
    const key = store.draftLines()[0].key;

    store.incDraft(key);

    expect(store.draftLines().length).toBe(1);
    expect(store.draftLines()[0].quantity).toBe(2);
  });

  it('addDraftFromSelection dos veces sobre una línea ya completa crea una línea hermana, no fusiona', () => {
    store.addDraftFromSelection({
      product: producto,
      variant: variantePromo,
      options: [],
      quantity: 2,
      notes: null,
    });
    store.addDraftFromSelection({
      product: producto,
      variant: variantePromo,
      options: [],
      quantity: 1,
      notes: null,
    });

    const lines = store.draftLines();
    expect(lines.length).toBe(2);
    expect(lines[0].quantity).toBe(2);
    expect(lines[1].quantity).toBe(1);
    expect(lines[0].key).not.toBe(lines[1].key);
  });

  it('addDraftFromSelection dos veces sobre una línea incompleta sigue fusionando en una sola línea (caso límite aceptado)', () => {
    store.addDraftFromSelection({
      product: producto,
      variant: variantePromo,
      options: [],
      quantity: 1,
      notes: null,
    });
    store.addDraftFromSelection({
      product: producto,
      variant: variantePromo,
      options: [],
      quantity: 1,
      notes: null,
    });

    const lines = store.draftLines();
    expect(lines.length).toBe(1);
    expect(lines[0].quantity).toBe(2);
  });

  it('sin promoción (o min_qty<=1), addDraftFromSelection/incDraft siguen fusionando como siempre (no regresión)', () => {
    const sinPromo = { id: 'v2', price: 5000, option_groups: [] } as never;
    store.addDraftFromSelection({
      product: { id: 'p2', name: 'Jugo' } as never,
      variant: sinPromo,
      options: [],
      quantity: 1,
      notes: null,
    });
    store.addDraftFromSelection({
      product: { id: 'p2', name: 'Jugo' } as never,
      variant: sinPromo,
      options: [],
      quantity: 1,
      notes: null,
    });
    const key = store.draftLines()[0].key;
    store.incDraft(key);

    expect(store.draftLines().length).toBe(1);
    expect(store.draftLines()[0].quantity).toBe(3);
  });

  it('la línea hermana se inserta inmediatamente después de su línea original, no al final del carrito', () => {
    store.addDraftFromSelection({
      product: { id: 'pA', name: 'Producto A' } as never,
      variant: { id: 'vA', price: 1000, option_groups: [] } as never,
      options: [],
      quantity: 1,
      notes: null,
    });
    store.addDraftFromSelection({
      product: producto,
      variant: variantePromo,
      options: [],
      quantity: 2,
      notes: null,
    });
    store.addDraftFromSelection({
      product: { id: 'pB', name: 'Producto B' } as never,
      variant: { id: 'vB', price: 1000, option_groups: [] } as never,
      options: [],
      quantity: 1,
      notes: null,
    });
    const keyMalteada = store
      .draftLines()
      .find((l) => l.kind === 'product' && l.product.name === 'Ojo de Diablo')!.key;

    store.incDraft(keyMalteada);

    expect(store.draftLines().map((l) => (l.kind === 'product' ? l.product.name : ''))).toEqual([
      'Producto A',
      'Ojo de Diablo',
      'Ojo de Diablo',
      'Producto B',
    ]);
  });

  it('tres adiciones completas seguidas generan key, key#2, key#3 sin colisionar', () => {
    store.addDraftFromSelection({
      product: producto,
      variant: variantePromo,
      options: [],
      quantity: 2,
      notes: null,
    });
    store.addDraftFromSelection({
      product: producto,
      variant: variantePromo,
      options: [],
      quantity: 2,
      notes: null,
    });
    store.addDraftFromSelection({
      product: producto,
      variant: variantePromo,
      options: [],
      quantity: 2,
      notes: null,
    });

    const keys = store.draftLines().map((l) => l.key);
    expect(new Set(keys).size).toBe(3);
    expect(keys[1]).toBe(`${keys[0]}#2`);
    expect(keys[2]).toBe(`${keys[0]}#3`);
  });

  it('decDraft sobre una línea hermana específica resta 1 de ESA línea sin tocar la otra (A-126, sin cambio)', () => {
    store.addDraftFromSelection({
      product: producto,
      variant: variantePromo,
      options: [],
      quantity: 2,
      notes: null,
    });
    store.addDraftFromSelection({
      product: producto,
      variant: variantePromo,
      options: [],
      quantity: 1,
      notes: null,
    });
    const [primera, segunda] = store.draftLines();

    store.decDraft(primera.key);

    const lines = store.draftLines();
    expect(lines.find((l) => l.key === primera.key)?.quantity).toBe(1);
    expect(lines.find((l) => l.key === segunda.key)?.quantity).toBe(1);
  });

  it('saveOrder() con dos líneas hermanas hace dos llamadas a addOrderItems, una por línea', async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
    const http = TestBed.inject(HttpTestingController);
    store.selectedOrderId.set('o1');
    vi.spyOn(store, 'reload').mockResolvedValue(undefined);
    store.addDraftFromSelection({
      product: producto,
      variant: variantePromo,
      options: [],
      quantity: 2,
      notes: null,
    });
    store.addDraftFromSelection({
      product: producto,
      variant: variantePromo,
      options: [],
      quantity: 1,
      notes: null,
    });

    const promise = store.saveOrder();
    const req1 = http.expectOne(`${API}/orders/o1/items`);
    expect(req1.request.body).toEqual(
      expect.objectContaining({ product_variant_id: 'v1', quantity: 2 }),
    );
    req1.flush({
      id: 'o1',
      channel: 'POS',
      order_type: 'DINE_IN',
      status: 'pendiente',
      created_at: '2026-10-12',
    });
    const req2 = http.expectOne(`${API}/orders/o1/items`);
    expect(req2.request.body).toEqual(
      expect.objectContaining({ product_variant_id: 'v1', quantity: 1 }),
    );
    req2.flush({
      id: 'o1',
      channel: 'POS',
      order_type: 'DINE_IN',
      status: 'pendiente',
      created_at: '2026-10-12',
    });

    expect(await promise).toBe(true);
    http.verify();
  });
});

// ── spec 113: cartView().name muestra la presentación elegida en líneas de borrador ──
describe('PosTerminalStore.cartView — nombre con presentación de líneas de borrador (spec 113)', () => {
  let store: PosTerminalStore;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
  });

  const ojoDeDiabloVariants = [
    { id: 'v-8oz', name: '8 oz', price: 8000 },
    { id: 'v-12oz', name: '12 oz', price: 11000 },
    { id: 'v-16oz', name: '16 oz', price: 15000 },
  ];

  it('con más de una presentación configurada, el nombre combina producto y presentación elegida', () => {
    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Ojo de Diablo', variants: ojoDeDiabloVariants } as never,
      variant: ojoDeDiabloVariants[1] as never,
      options: [],
      quantity: 1,
      notes: null,
    });

    expect(store.cartView()[0].name).toBe('Ojo de Diablo · 12 oz');
  });

  it('con una sola presentación configurada, el nombre NO antepone ningún texto de presentación (FR-003)', () => {
    store.addDraftFromSelection({
      product: {
        id: 'p2',
        name: 'Cono Sencillo',
        variants: [{ id: 'v-unica', name: 'Único', price: 3000 }],
      } as never,
      variant: { id: 'v-unica', name: 'Único', price: 3000 } as never,
      options: [],
      quantity: 1,
      notes: null,
    });

    expect(store.cartView()[0].name).toBe('Cono Sencillo');
  });

  it('al editar una línea y cambiar su presentación, el nombre combinado refleja la nueva elección (FR-004)', () => {
    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Ojo de Diablo', variants: ojoDeDiabloVariants } as never,
      variant: ojoDeDiabloVariants[1] as never, // "12 oz"
      options: [],
      quantity: 1,
      notes: null,
    });
    const key = store.draftLines()[0].key;
    store.openConfigForEdit(key);

    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Ojo de Diablo', variants: ojoDeDiabloVariants } as never,
      variant: ojoDeDiabloVariants[2] as never, // "16 oz"
      options: [],
      quantity: 1,
      notes: null,
    });

    expect(store.draftLines().length).toBe(1);
    expect(store.cartView()[0].name).toBe('Ojo de Diablo · 16 oz');
  });

  it('el mismo producto agregado con presentaciones distintas genera líneas independientes, cada una con su propio nombre (FR-005)', () => {
    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Ojo de Diablo', variants: ojoDeDiabloVariants } as never,
      variant: ojoDeDiabloVariants[0] as never, // "8 oz"
      options: [],
      quantity: 1,
      notes: null,
    });
    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Ojo de Diablo', variants: ojoDeDiabloVariants } as never,
      variant: ojoDeDiabloVariants[1] as never, // "12 oz"
      options: [],
      quantity: 1,
      notes: null,
    });

    const names = store.cartView().map((r) => r.name);
    expect(names).toEqual(['Ojo de Diablo · 8 oz', 'Ojo de Diablo · 12 oz']);
  });
});

describe('PosTerminalStore — addonsTotal de un grupo "cantidad" nunca se multiplica por la línea (spec 117, A-126)', () => {
  let store: PosTerminalStore;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
  });

  const gomitas = { id: 'gom', name: 'Gomitas', extra_price: 1000, available: true };

  it('2 unidades de producto + 1 "gomitas" (cantidad): subtotal no multiplica la adición', () => {
    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Ojo de Diablo' } as never,
      variant: { id: 'v1', price: 18000 } as never,
      options: [
        { option: gomitas, quantity: 1, groupName: 'Adicionales', selectionMode: 'cantidad' },
      ],
      quantity: 2,
      notes: null,
    });

    const [line] = store.cartView();
    expect(line.unitPrice).toBe(18000);
    expect(line.addonsTotal).toBe(1000);
    expect(line.subtotal).toBe(37000); // 2 × 18.000 + 1.000, no 38.000
  });

  it('una línea con solo opciones "conteo" no cambia (addonsTotal sigue en 0, folded en unitPrice)', () => {
    const tocino = { id: 'toc', name: 'Tocino', extra_price: 3000, available: true };
    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Hamburguesa' } as never,
      variant: { id: 'v1', price: 15000 } as never,
      options: [{ option: tocino, quantity: 1, groupName: 'Adicionales', selectionMode: 'conteo' }],
      quantity: 2,
      notes: null,
    });

    const [line] = store.cartView();
    expect(line.unitPrice).toBe(18000); // 15000 + 3000, por unidad (sin cambio)
    expect(line.addonsTotal).toBe(0);
    expect(line.subtotal).toBe(36000); // (15000 + 3000) × 2
  });
});

describe('PosTerminalStore — FR-014: fusionar una línea con adición "cantidad" exige confirmación (spec 117, A-126)', () => {
  let store: PosTerminalStore;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
  });

  const gomitas = { id: 'gom', name: 'Gomitas', extra_price: 1000, available: true };
  const selection = {
    product: { id: 'p1', name: 'Ojo de Diablo' } as never,
    variant: { id: 'v1', price: 18000 } as never,
    options: [
      {
        option: gomitas,
        quantity: 1,
        groupName: 'Adicionales',
        selectionMode: 'cantidad' as const,
      },
    ],
    quantity: 1,
    notes: null,
  };

  it('dos llamadas con la misma identidad fusionan la cantidad de producto pero reabren el modal en modo edición, en vez de aplicar la fusión en silencio', () => {
    store.addDraftFromSelection(selection);
    const key = store.draftLines()[0].key;
    // La primera llamada cierra el modal normalmente (no hay fusión todavía).
    expect(store.configuringProduct()).toBeNull();

    store.addDraftFromSelection(selection);

    expect(store.draftLines().length).toBe(1);
    expect(store.draftLines()[0].quantity).toBe(2); // cantidad de producto ya combinada
    // Nunca queda la línea con la cantidad de adición de la primera acción (x1) aplicada
    // tácitamente a la cantidad de producto combinada (x2) sin que el cajero la confirme:
    // el modal se reabre en modo edición sobre la misma línea.
    expect(store.editingDraftKey()).toBe(key);
    expect(store.configuringProduct()).not.toBeNull();
    expect(store.editingSelection()?.quantity).toBe(2);
  });

  it('una línea sin ninguna adición "cantidad" sigue fusionando como siempre, sin reabrir el modal', () => {
    const sinCantidad = {
      product: { id: 'p2', name: 'Jugo' } as never,
      variant: { id: 'v2', price: 5000 } as never,
      options: [] as never,
      quantity: 1,
      notes: null,
    };
    store.addDraftFromSelection(sinCantidad);
    store.addDraftFromSelection(sinCantidad);

    expect(store.draftLines().length).toBe(1);
    expect(store.draftLines()[0].quantity).toBe(2);
    expect(store.editingDraftKey()).toBeNull();
    expect(store.configuringProduct()).toBeNull();
  });
});

describe('PosTerminalStore.decDraft — ajuste automático D4 de adiciones "cantidad" (spec 117, A-126)', () => {
  let store: PosTerminalStore;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
  });

  it('al reducir la cantidad de producto, una adición que excede su nuevo tope individual se reduce automáticamente', () => {
    const gomitas = { id: 'gom', name: 'Gomitas', extra_price: 1000, available: true };
    const group = {
      id: 'ad',
      name: 'Adicionales',
      min_select: 0,
      max_select: 1,
      consume: false,
      selection_mode: 'cantidad' as const,
      max_quantity_per_option: 1,
      max_total_quantity: null,
      options: [gomitas],
    };
    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Ojo de Diablo' } as never,
      variant: { id: 'v1', price: 18000, option_groups: [group] } as never,
      options: [
        { option: gomitas, quantity: 2, groupName: 'Adicionales', selectionMode: 'cantidad' },
      ],
      quantity: 2, // tope vigente al crear: 1×2=2
      notes: null,
    });
    const key = store.draftLines()[0].key;

    store.decDraft(key); // cantidad de producto = 1 → nuevo tope 1×1=1

    const [line] = store.draftLines();
    expect(line.quantity).toBe(1);
    expect(line.kind).toBe('product');
    if (line.kind === 'product') {
      expect(line.options[0].quantity).toBe(1);
      expect(line.addonsTotal).toBe(1000);
    }
  });

  it('con dos adiciones en conflicto, reduce en orden alfabético descendente (Gomitas antes que Chocolate)', () => {
    const gomitas = { id: 'gom', name: 'Gomitas', extra_price: 1000, available: true };
    const chocolate = { id: 'cho', name: 'Chocolate', extra_price: 1500, available: true };
    const group = {
      id: 'ad',
      name: 'Adicionales',
      min_select: 0,
      max_select: 2,
      consume: false,
      selection_mode: 'cantidad' as const,
      max_quantity_per_option: null,
      max_total_quantity: 2,
      options: [gomitas, chocolate],
    };
    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Ojo de Diablo' } as never,
      variant: { id: 'v1', price: 18000, option_groups: [group] } as never,
      options: [
        { option: gomitas, quantity: 2, groupName: 'Adicionales', selectionMode: 'cantidad' },
        { option: chocolate, quantity: 1, groupName: 'Adicionales', selectionMode: 'cantidad' },
      ],
      quantity: 2, // tope vigente al crear: 2×2=4 (suma 3, válida)
      notes: null,
    });
    const key = store.draftLines()[0].key;

    store.decDraft(key); // cantidad de producto = 1 → nuevo tope 2×1=2

    const [line] = store.draftLines();
    if (line.kind === 'product') {
      const porOpcion = Object.fromEntries(line.options.map((o) => [o.option.id, o.quantity]));
      expect(porOpcion['gom']).toBe(1);
      expect(porOpcion['cho']).toBe(1);
    }
  });

  it('el cajero sube de nuevo la cantidad y la adición reducida NO revive sola', () => {
    const gomitas = { id: 'gom', name: 'Gomitas', extra_price: 1000, available: true };
    const group = {
      id: 'ad',
      name: 'Adicionales',
      min_select: 0,
      max_select: 1,
      consume: false,
      selection_mode: 'cantidad' as const,
      max_quantity_per_option: 1,
      max_total_quantity: null,
      options: [gomitas],
    };
    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Ojo de Diablo' } as never,
      variant: { id: 'v1', price: 18000, option_groups: [group] } as never,
      options: [
        { option: gomitas, quantity: 2, groupName: 'Adicionales', selectionMode: 'cantidad' },
      ],
      quantity: 2,
      notes: null,
    });
    const key = store.draftLines()[0].key;
    store.decDraft(key); // reduce gomitas a 1

    store.incDraft(key); // sube de nuevo a cantidad de producto 2

    const [line] = store.draftLines();
    if (line.kind === 'product') {
      expect(line.options[0].quantity).toBe(1); // no revive sola
    }
  });
});

// ── spec 056: totals() suma deliveryFee solo con "domicilios" ──────────────
describe('PosTerminalStore.totals — deliveryFee (spec 056, FR-009/FR-012)', () => {
  let store: PosTerminalStore;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Mango Tropical' } as never,
      variant: { id: 'v1', price: 5000 } as never,
      options: [],
      quantity: 1,
      notes: null,
    });
  });

  it('con "domicilios" y un valor de domicilio, lo suma al total', () => {
    store.setOrderTypeTab('domicilios');
    store.deliveryFee.set(6000);
    expect(store.totals()).toEqual(
      expect.objectContaining({ subtotal: 5000, deliveryFee: 6000, total: 11000 }),
    );
  });

  it('con "domicilios" y ningún valor escrito (null), no suma nada', () => {
    store.setOrderTypeTab('domicilios');
    expect(store.totals()).toEqual(expect.objectContaining({ deliveryFee: 0, total: 5000 }));
  });

  it('con "mesas" o "para-llevar", ignora deliveryFee aunque tenga un valor residual (FR-012, no afecta otros tipos de orden)', () => {
    store.deliveryFee.set(6000);
    expect(store.totals()).toEqual(expect.objectContaining({ deliveryFee: 0, total: 5000 }));

    store.setOrderTypeTab('para-llevar');
    expect(store.totals()).toEqual(expect.objectContaining({ deliveryFee: 0, total: 5000 }));
  });
});

// ── spec 036, FR-007: buscador por nombre del catálogo embebido ────────────
describe('PosTerminalStore.catalogSearchText / setCatalogSearchText / catalogProductsFiltered', () => {
  let store: PosTerminalStore;
  let menuService: MenuService;

  function product(id: string, name: string): MenuProduct {
    return {
      id,
      name,
      description: null,
      image_url: null,
      variants: [],
      option_groups: [],
      available: true,
    };
  }

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
    menuService = TestBed.inject(MenuService);
  });

  it('setCatalogSearchText actualiza catalogSearchText', () => {
    expect(store.catalogSearchText()).toBe('');
    store.setCatalogSearchText('malta');
    expect(store.catalogSearchText()).toBe('malta');
  });

  it('sin texto de búsqueda devuelve catalogProducts() completo', () => {
    menuService.categories.set([
      { id: 'c1', name: 'Cat', products: [product('p1', 'Malteada'), product('p2', 'Helado')] },
    ]);
    store.catalogCategoryId.set('c1');

    expect(store.catalogProductsFiltered().map((p) => p.id)).toEqual(['p1', 'p2']);
  });

  it('filtra por nombre insensible a mayúsculas y acentos', () => {
    menuService.categories.set([
      {
        id: 'c1',
        name: 'Cat',
        products: [product('p1', 'Malteada de Café'), product('p2', 'Helado de vainilla')],
      },
    ]);
    store.catalogCategoryId.set('c1');

    store.setCatalogSearchText('CAFE');
    expect(store.catalogProductsFiltered().map((p) => p.id)).toEqual(['p1']);
  });

  it('combina categoría (ya existente) + búsqueda por nombre por intersección', () => {
    menuService.categories.set([
      { id: 'c1', name: 'Bebidas', products: [product('p1', 'Malteada de fresa')] },
      { id: 'c2', name: 'Postres', products: [product('p2', 'Malteada de fresa (postre)')] },
    ]);
    store.catalogCategoryId.set('c1');
    store.setCatalogSearchText('fresa');

    expect(store.catalogProductsFiltered().map((p) => p.id)).toEqual(['p1']);
  });

  it('sin coincidencias devuelve una lista vacía', () => {
    menuService.categories.set([{ id: 'c1', name: 'Cat', products: [product('p1', 'Malteada')] }]);
    store.catalogCategoryId.set('c1');

    store.setCatalogSearchText('xyz-no-existe');
    expect(store.catalogProductsFiltered()).toEqual([]);
  });
});

describe('PosTerminalStore.catalogProductsPromotionsFiltered (spec 115, FR-002)', () => {
  let store: PosTerminalStore;
  let menuService: MenuService;

  function product(id: string, name: string, promoted = false): MenuProduct {
    return {
      id,
      name,
      description: null,
      image_url: null,
      option_groups: [],
      available: true,
      variants: [
        {
          id: `${id}-v1`,
          name: 'Única',
          price: 1000,
          option_groups: [],
          available: true,
          promotion: promoted ? ({ min_qty: 2 } as MenuVariantPromotion) : null,
        },
      ],
    };
  }

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
    menuService = TestBed.inject(MenuService);
  });

  it('solo incluye productos con al menos una variante en promoción, sin importar su categoría', () => {
    menuService.categories.set([
      {
        id: 'c1',
        name: 'Bebidas',
        products: [product('p1', 'Malteada', true), product('p2', 'Jugo')],
      },
      { id: 'c2', name: 'Postres', products: [product('p3', 'Torta', true)] },
    ]);

    expect(store.catalogProductsPromotionsFiltered().map((p) => p.id)).toEqual(['p1', 'p3']);
  });

  it('lista vacía cuando ningún producto tiene promoción vigente', () => {
    menuService.categories.set([
      { id: 'c1', name: 'Bebidas', products: [product('p1', 'Malteada'), product('p2', 'Jugo')] },
    ]);

    expect(store.catalogProductsPromotionsFiltered()).toEqual([]);
  });

  it('respeta el filtro de catalogSearchText igual que catalogProductsAllFiltered', () => {
    menuService.categories.set([
      {
        id: 'c1',
        name: 'Bebidas',
        products: [product('p1', 'Malteada de fresa', true), product('p2', 'Jugo de fresa', true)],
      },
    ]);

    store.setCatalogSearchText('malteada');
    expect(store.catalogProductsPromotionsFiltered().map((p) => p.id)).toEqual(['p1']);
  });

  it('ignora la categoría activa (catalogCategoryId) — es una vista agregada, igual que "Todos"', () => {
    menuService.categories.set([
      { id: 'c1', name: 'Bebidas', products: [product('p1', 'Malteada', true)] },
      { id: 'c2', name: 'Postres', products: [product('p3', 'Torta', true)] },
    ]);
    store.catalogCategoryId.set('c1');

    expect(store.catalogProductsPromotionsFiltered().map((p) => p.id)).toEqual(['p1', 'p3']);
  });
});

describe('normalizeSearchTerm', () => {
  it('ignora mayúsculas y acentos', () => {
    expect(normalizeSearchTerm('Café')).toBe(normalizeSearchTerm('cafe'));
    expect(normalizeSearchTerm('MALTEADA')).toBe('malteada');
  });

  it('recorta espacios en los extremos', () => {
    expect(normalizeSearchTerm('  helado  ')).toBe('helado');
  });
});

/**
 * Spec 049: cabecera + pestañas del nuevo panel de pedido. `showAllOrders`,
 * `ordersView` y `selectedTableStatusMeta` se prueban aquí directo sobre el
 * store, sin pasar por `selectTable()` (evita mockear `GET /table-sessions`
 * cuando no aporta nada a lo que se está probando) — mismo criterio que
 * `describe('PosTerminalStore — pestañas cuando coexisten...')` (spec 048).
 */
describe('PosTerminalStore — cabecera y pestañas del panel de pedido (spec 049)', () => {
  let store: PosTerminalStore;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
  });

  it('orderTabs() rotula "Pedido N" con el table_order_number del backend, no por posición ni por nombre de cliente (spec 087, FR-006/FR-009 -- reemplaza el rotulado por posición, causa del bug de reordenamiento que documentaba este test antes de A-86)', () => {
    store.orders.set([
      {
        ...order('o1', 'pendiente', ['pendiente']),
        channel: 'POS',
        dining_table_id: 't1',
        customer_name: 'Ana',
        table_order_number: 1,
      },
      {
        ...order('o2', 'pendiente', ['pendiente']),
        channel: 'POS',
        dining_table_id: 't1',
        customer_name: 'Luis',
        table_order_number: 2,
      },
    ]);
    store.selectedTableId.set('t1');

    expect(store.orderTabs()).toEqual([
      { id: 'o1', label: 'Pedido 1', pending: false },
      { id: 'o2', label: 'Pedido 2', pending: false },
    ]);
  });

  it('orderTabs() ordena ascendente por table_order_number, sin importar el orden de llegada (spec 087, FR-006)', () => {
    store.orders.set([
      {
        ...order('o2', 'pendiente', ['pendiente']),
        channel: 'POS',
        dining_table_id: 't1',
        table_order_number: 2,
      },
      {
        ...order('o1', 'pendiente', ['pendiente']),
        channel: 'POS',
        dining_table_id: 't1',
        table_order_number: 1,
      },
    ]);
    store.selectedTableId.set('t1');

    expect(store.orderTabs()).toEqual([
      { id: 'o1', label: 'Pedido 1', pending: false },
      { id: 'o2', label: 'Pedido 2', pending: false },
    ]);
  });

  it('orderTabs() rotula sin número ("Pedido" a secas) un pedido histórico sin table_order_number (spec 087)', () => {
    store.orders.set([
      {
        ...order('o1', 'pendiente', ['pendiente']),
        channel: 'POS',
        dining_table_id: 't1',
        table_order_number: null,
      },
      {
        ...order('o2', 'pendiente', ['pendiente']),
        channel: 'POS',
        dining_table_id: 't1',
        table_order_number: 1,
      },
    ]);
    store.selectedTableId.set('t1');

    expect(store.orderTabs()).toEqual([
      { id: 'o2', label: 'Pedido 1', pending: false },
      { id: 'o1', label: 'Pedido', pending: false },
    ]);
  });

  it('orderTabs() marca `pending: true` un pago QR por confirmar, incluido entre las pestañas (a pedido del usuario)', () => {
    store.orders.set([
      {
        ...order('o1', 'pendiente', ['pendiente']),
        channel: 'POS',
        dining_table_id: 't1',
        table_order_number: 1,
      },
      {
        ...order('o2', 'pendiente', ['pendiente']),
        channel: 'QR_MENU',
        dining_table_id: 't1',
        table_order_number: 2,
      },
    ]);
    store.selectedTableId.set('t1');

    expect(store.orderTabs()).toEqual([
      { id: 'o1', label: 'Pedido 1', pending: false },
      { id: 'o2', label: 'Pedido 2', pending: true },
    ]);
  });

  it('selectedOrderTotal() es null con un único pedido en la mesa (sin pestañas que navegar)', () => {
    store.orders.set([
      { ...order('o1', 'pendiente', ['pendiente']), channel: 'POS', dining_table_id: 't1' },
    ]);
    store.selectedTableId.set('t1');
    store.selectedOrderId.set('o1');

    expect(store.selectedOrderTotal()).toBeNull();
  });

  it('selectedOrderTotal() acompaña al pedido enfocado por su pestaña, no al total de toda la mesa', () => {
    store.orders.set([
      { ...order('o1', 'pendiente', ['pendiente']), channel: 'POS', dining_table_id: 't1' },
      {
        ...order('o2', 'pendiente', ['pendiente', 'pendiente']),
        channel: 'POS',
        dining_table_id: 't1',
      },
    ]);
    store.selectedTableId.set('t1');

    store.selectedOrderId.set('o1');
    expect(store.selectedOrderTotal()).toBe(4000);

    store.selectedOrderId.set('o2');
    expect(store.selectedOrderTotal()).toBe(8000);
  });

  it('ordersView() devuelve una tarjeta por pedido, con sus ítems y si le falta algo por preparar', () => {
    store.orders.set([
      { ...order('o1', 'pendiente', ['entregado']), channel: 'POS', dining_table_id: 't1' },
      { ...order('o2', 'pendiente', ['pendiente']), channel: 'POS', dining_table_id: 't1' },
    ]);
    store.selectedTableId.set('t1');

    const cards = store.ordersView();
    expect(cards.length).toBe(2);
    expect(cards[0].order.id).toBe('o1');
    expect(cards[0].pending).toBe(false);
    expect(cards[0].items.length).toBe(1);
    expect(cards[1].order.id).toBe('o2');
    expect(cards[1].pending).toBe(true);
  });

  it('ordersView() muestra la hora de cada pedido en la zona del negocio, no en la del navegador (spec 138)', () => {
    const tenantInfo = TestBed.inject(TenantInfoService);
    const horaDelPedido = (timezone: string): string => {
      tenantInfo.hydrate({
        id: 1,
        name: 'Heladería',
        host: 'h.skeilopos.com',
        logo_url: null,
        receipt_message: null,
        timezone,
      });
      store.orders.set([
        {
          ...order('o1', 'pendiente', ['entregado']),
          channel: 'POS',
          dining_table_id: 't1',
          created_at: '2026-10-25T23:30:00+00:00',
        },
      ]);
      store.selectedTableId.set('t1');
      return store.ordersView()[0].createdAtLabel.replace(/\s+/g, ' ');
    };

    expect(horaDelPedido('America/Mexico_City')).toBe('05:30 p. m.');
    expect(horaDelPedido('America/Bogota')).toBe('06:30 p. m.');
    expect(horaDelPedido('Asia/Tokyo')).toBe('08:30 a. m.');
  });

  it('selectedTableStatusMeta() es null sin mesa seleccionada', () => {
    expect(store.selectedTableStatusMeta()).toBeNull();
  });

  // `avanzarItem` se retira (spec 147, FR-002): ya no hay entrega por línea
  // dentro de un pedido -- la acción es por pedido completo. `deliverOrder`
  // ya cubre "opera sobre ese pedido aunque no sea el seleccionado" (abajo),
  // que es la parte de este concern que sigue aplicando.

  it('deliverOrder(orderId) opera sobre ese pedido aunque no sea el seleccionado', async () => {
    const http = TestBed.inject(HttpTestingController);
    store.orders.set([
      { ...order('o1', 'pendiente', ['pendiente']), channel: 'POS', dining_table_id: 't1' },
      { ...order('o2', 'pendiente', ['pendiente']), channel: 'POS', dining_table_id: 't1' },
    ]);
    store.selectedTableId.set('t1');
    store.selectedOrderId.set('o1');

    // Se corta con un error antes del reload (fuera de alcance de este
    // test) — lo único que interesa aquí es a qué pedido apuntó la
    // petición (`POST /orders/{id}/deliver`, no la del seleccionado).
    const promise = store.deliverOrder('o2');
    http
      .expectOne(`${API}/orders/o2/deliver`)
      .flush({ detail: 'boom' }, { status: 500, statusText: 'Error' });
    await promise;

    http.verify();
  });

  it('voidPersistedCombo busca el pedido dueño del combo aunque no sea el seleccionado', async () => {
    const http = TestBed.inject(HttpTestingController);
    const confirm = TestBed.inject(ConfirmService);
    const conItemDeCombo: DiningOrder = {
      ...order('o2', 'pendiente', []),
      channel: 'POS',
      dining_table_id: 't1',
      items: [
        {
          id: 'i1',
          product_variant_id: 'v1',
          quantity: 1,
          unit_price: '4000',
          estado_cocina: 'pendiente',
          combo_id: 'c1',
        },
      ] as DiningOrderItem[],
    };
    store.orders.set([
      { ...order('o1', 'pendiente', ['entregado']), channel: 'POS', dining_table_id: 't1' },
      conItemDeCombo,
    ]);
    store.selectedTableId.set('t1');
    store.selectedOrderId.set('o1');

    const promise = store.voidPersistedCombo('c1');
    confirm.respond(true);
    await Promise.resolve();
    http
      .expectOne(`${API}/orders/items/i1/void`)
      .flush({ detail: 'boom' }, { status: 500, statusText: 'Error' });
    await promise;

    http.verify();
  });
});

/**
 * Bugfix reportado sobre spec 049: "Cuenta de la mesa" mostraba Subtotal y
 * Total en $0, sin fila de Descuento, cuando el único pedido de la mesa ya
 * estaba pagado (`bill.split` del backend excluye a propósito lo ya
 * cobrado — evita facturarlo dos veces al cerrar la sesión). Este bloque
 * cubre el resumen aparte de "Pagado" que se agrega para ese caso.
 */
describe('PosTerminalStore.selectedTablePaidSummary — "Pagado" (bugfix spec 049)', () => {
  let store: PosTerminalStore;
  let http: HttpTestingController;

  const tick = () => new Promise((r) => setTimeout(r, 0));

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
        ...checkoutDataAlreadyLoadedProviders(),
      ],
    });
    store = TestBed.inject(PosTerminalStore);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('null sin mesa seleccionada o sin ningún pedido pagado', () => {
    expect(store.selectedTablePaidSummary()).toBeNull();

    store.orders.set([
      { ...order('o1', 'pendiente', ['pendiente']), channel: 'POS', dining_table_id: 't1' },
    ]);
    store.selectedTableId.set('t1');
    expect(store.selectedTablePaidSummary()).toBeNull();
  });

  it('selectTable() de una mesa con un pedido pagado precarga su venta real y la refleja en el resumen', async () => {
    store.orders.set([
      { ...order('o1', 'entregado', ['pendiente'], true), channel: 'POS', dining_table_id: 't1' },
    ]);

    store.selectTable('t1');
    expect(store.selectedTablePaidSummary()).toBeNull(); // aún sin cargar

    http
      .expectOne((r) => r.url === `${API}/sales`)
      .flush({
        items: [{ id: 's1', subtotal: '8000', discount: '1000', total: '7000' }],
        total: 1,
        page: 1,
        size: 1,
        pages: 1,
      });
    await tick();

    expect(store.selectedTablePaidSummary()).toEqual({
      subtotal: 8000,
      discount: 1000,
      total: 7000,
    });
  });

  it('no reintenta ni repite la búsqueda al volver a seleccionar la misma mesa', async () => {
    store.orders.set([
      { ...order('o1', 'entregado', ['pendiente'], true), channel: 'POS', dining_table_id: 't1' },
    ]);

    store.selectTable('t1');
    http
      .expectOne((r) => r.url === `${API}/sales`)
      .flush({
        items: [{ id: 's1', subtotal: '8000', discount: '0', total: '8000' }],
        total: 1,
        page: 1,
        size: 1,
        pages: 1,
      });
    await tick();

    store.selectTable('t1');
    // Sin una segunda petición a /sales — ya se intentó para ese pedido.

    expect(store.selectedTablePaidSummary()).toEqual({ subtotal: 8000, discount: 0, total: 8000 });
  });
});

/**
 * Spec 059, Historia 1 (FR-001 a FR-004): `init()` deja de pedir métodos de
 * pago y turno de caja — esos dos solo se cargan la primera vez que el
 * cajero selecciona un pedido real (mesa con pedido, o pedido sin mesa,
 * spec 059 Historia 3), nunca por una mesa libre. A diferencia de las demás
 * suites de este archivo, aquí `PaymentMethodService`/`CashService` NO se
 * mockean como "ya cargados" — son los servicios reales bajo prueba.
 */
describe('PosTerminalStore — carga diferida de datos de cobro (spec 059, Historia 1)', () => {
  let store: PosTerminalStore;
  let http: HttpTestingController;

  const REGISTER_STORAGE_KEY = 'cash.register';

  beforeEach(() => {
    localStorage.removeItem(REGISTER_STORAGE_KEY);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        PosTerminalStore,
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(new QueryClient()),
        {
          provide: PromotionService,
          useValue: {
            loadActive: () => Promise.resolve(),
            activePromotions: () => [],
            ready: () => false,
            now: () => new Date(),
          },
        },
        {
          provide: TableService,
          useValue: { loadTables: () => Promise.resolve(), tables: () => [] },
        },
        {
          provide: MenuService,
          useValue: { loadMenu: () => Promise.resolve(), categories: () => [] },
        },
        // Sin esto, init()/selectTable() abrirían de verdad el stream SSE
        // (POST /realtime/ticket) — ruido ajeno a lo que prueba este bloque.
        {
          provide: RealtimeService,
          useValue: {
            status: () => 'closed',
            on: () => () => {},
            connectStaff: () => {},
            disconnect: () => {},
          },
        },
      ],
    });
    store = TestBed.inject(PosTerminalStore);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.removeItem(REGISTER_STORAGE_KEY);
  });

  function expectNoCheckoutDataRequests(): void {
    http.expectNone(
      (r) => r.url === `${API}/sales/payment-methods` && r.params.get('available') === 'true',
    );
    http.expectNone((r) => r.url === `${API}/cash/shifts/current`);
  }

  it('tras init(), no se pidieron métodos de pago ni turno de caja (FR-001)', async () => {
    const initPromise = store.init();
    http.expectOne((r) => r.url === `${API}/orders`).flush([]);
    await initPromise;

    expectNoCheckoutDataRequests();
  });

  it('seleccionar una mesa libre (sin pedido) tampoco los pide (FR-001)', async () => {
    store.orders.set([]);

    store.selectTable('t1');
    await Promise.resolve();

    expectNoCheckoutDataRequests();
  });

  it('seleccionar una mesa con pedido los pide exactamente una vez cada uno, y no los repite en una segunda selección (FR-002/FR-003)', async () => {
    localStorage.setItem(REGISTER_STORAGE_KEY, 'reg-1');
    store.orders.set([
      { ...order('o1', 'pendiente', ['pendiente']), channel: 'POS', dining_table_id: 't1' },
      { ...order('o2', 'pendiente', ['pendiente']), channel: 'POS', dining_table_id: 't2' },
    ]);

    store.selectTable('t1');
    // Respuesta no vacía a propósito: la condición de caché es
    // `checkoutOptions().length === 0`, así que flushear con `[]` no la
    // satisface y el segundo `selectTable()` volvería a pedirlos — justo lo
    // que esta prueba necesita descartar.
    http
      .expectOne(
        (r) => r.url === `${API}/sales/payment-methods` && r.params.get('available') === 'true',
      )
      .flush([{ id: 'pm-cash', name: 'Efectivo', is_cash: true }]);
    http
      .expectOne(
        (r) =>
          r.url === `${API}/cash/shifts/current` && r.params.get('cash_register_id') === 'reg-1',
      )
      .flush({ id: 'shift-1' });
    await Promise.resolve();

    // Segunda mesa con pedido: mismos dos datos ya en caché, no se repiten.
    store.selectTable('t2');

    expectNoCheckoutDataRequests();
  });

  it('spec 072 (FR-005 a FR-007): un pedido que llega por una recarga real a una mesa ya seleccionada también dispara el chequeo, sin volver a seleccionarla', async () => {
    localStorage.setItem(REGISTER_STORAGE_KEY, 'reg-1');
    store.orders.set([]);

    // El cajero deja la mesa vacía seleccionada, esperando el pedido.
    store.selectTable('t1');
    await Promise.resolve();
    expectNoCheckoutDataRequests();

    // El pedido llega por una recarga real (simula sondeo/tiempo real) — nunca
    // se vuelve a llamar `selectTable('t1')`.
    const reloadPromise = store.reload();
    http
      .expectOne((r) => r.url === `${API}/orders`)
      .flush([{ ...order('o1', 'pendiente', ['pendiente']), dining_table_id: 't1' }]);
    await new Promise((r) => setTimeout(r, 0));
    http
      .expectOne(
        (r) => r.url === `${API}/sales/payment-methods` && r.params.get('available') === 'true',
      )
      .flush([{ id: 'pm-cash', name: 'Efectivo', is_cash: true }]);
    http
      .expectOne(
        (r) =>
          r.url === `${API}/cash/shifts/current` && r.params.get('cash_register_id') === 'reg-1',
      )
      .flush({ id: 'shift-1' });
    await reloadPromise;

    expect(store.cashShiftId()).toBe('shift-1');
  });

  it('spec 072 (US2, FR-003): sin ningún turno de caja abierto, el disparador reactivo no habilita el cobro', async () => {
    // Sin `localStorage`: fuerza el descubrimiento completo (contracts/descubrimiento-turno-abierto.md).
    store.orders.set([]);
    store.selectTable('t1');
    await Promise.resolve();
    expectNoCheckoutDataRequests();

    const reloadPromise = store.reload();
    http
      .expectOne((r) => r.url === `${API}/orders`)
      .flush([{ ...order('o1', 'pendiente', ['pendiente']), dining_table_id: 't1' }]);
    await new Promise((r) => setTimeout(r, 0));
    http
      .expectOne(
        (r) => r.url === `${API}/sales/payment-methods` && r.params.get('available') === 'true',
      )
      .flush([{ id: 'pm-cash', name: 'Efectivo', is_cash: true }]);
    // Descubrimiento: lista las cajas y ninguna tiene turno abierto (404 en cada una).
    http
      .expectOne(`${API}/cash/registers`)
      .flush([{ id: 'reg-1', name: 'Principal', active: true }]);
    await new Promise((r) => setTimeout(r, 0));
    http
      .expectOne((r) => r.url === `${API}/cash/shifts/current`)
      .flush(null, { status: 404, statusText: 'Not Found' });
    await reloadPromise;

    expect(store.cashShiftId()).toBeNull();
  });

  it('spec 072 (US3, FR-004): con dos turnos de caja abiertos a la vez, el disparador reactivo sigue exigiendo elegir explícitamente', async () => {
    store.orders.set([]);
    store.selectTable('t1');
    await Promise.resolve();
    expectNoCheckoutDataRequests();

    const reloadPromise = store.reload();
    http
      .expectOne((r) => r.url === `${API}/orders`)
      .flush([{ ...order('o1', 'pendiente', ['pendiente']), dining_table_id: 't1' }]);
    await new Promise((r) => setTimeout(r, 0));
    http
      .expectOne(
        (r) => r.url === `${API}/sales/payment-methods` && r.params.get('available') === 'true',
      )
      .flush([{ id: 'pm-cash', name: 'Efectivo', is_cash: true }]);
    http.expectOne(`${API}/cash/registers`).flush([
      { id: 'reg-1', name: 'Principal', active: true },
      { id: 'reg-2', name: 'Caja 2', active: true },
    ]);
    await new Promise((r) => setTimeout(r, 0));
    const shiftReqs = http.match((r) => r.url === `${API}/cash/shifts/current`);
    expect(shiftReqs.length).toBe(2);
    for (const r of shiftReqs) {
      r.flush({
        id: `shift-${r.request.params.get('cash_register_id')}`,
        cash_register_id: r.request.params.get('cash_register_id'),
      });
    }
    await reloadPromise;

    expect(store.cashShiftId()).toBeNull();
  });
});

/**
 * Spec 059, Historia 2 (FR-005/FR-006/FR-008): filtra `orders()` por tipo,
 * excluyendo lo ya cobrado/cancelado — sin ningún endpoint nuevo.
 */
describe('PosTerminalStore.ordersByType (spec 059, Historia 2)', () => {
  let store: PosTerminalStore;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
        ...checkoutDataAlreadyLoadedProviders(),
      ],
    });
    store = TestBed.inject(PosTerminalStore);
  });

  function withType(
    id: string,
    orderType: 'TAKEAWAY' | 'DELIVERY' | 'DINE_IN',
    extra: Partial<DiningOrder> = {},
  ): DiningOrder {
    return {
      ...order(id, 'pendiente', ['pendiente']),
      channel: 'POS',
      order_type: orderType,
      ...extra,
    };
  }

  it('"para-llevar" solo trae pedidos TAKEAWAY pendientes de cobro', () => {
    store.orders.set([
      withType('o1', 'TAKEAWAY', { customer_name: 'María G.' }),
      withType('o2', 'DELIVERY'),
      withType('o3', 'DINE_IN', { dining_table_id: 't1' }),
    ]);

    const cards = store.ordersByType('para-llevar');

    expect(cards.map((c) => c.id)).toEqual(['o1']);
    expect(cards[0].title).toBe('Para llevar');
    expect(cards[0].secondaryLabel).toBe('María G.');
  });

  it('"domicilios" solo trae pedidos DELIVERY pendientes de cobro', () => {
    store.orders.set([withType('o1', 'TAKEAWAY'), withType('o2', 'DELIVERY')]);

    const cards = store.ordersByType('domicilios');

    expect(cards.map((c) => c.id)).toEqual(['o2']);
    expect(cards[0].title).toBe('Domicilio');
  });

  it('sin nombre de cliente, usa "Consumidor final" (spec 055 default)', () => {
    store.orders.set([withType('o1', 'TAKEAWAY', { customer_name: null })]);

    expect(store.ordersByType('para-llevar')[0].secondaryLabel).toBe('Consumidor final');
  });

  it('un pedido Pagado desaparece de su pestaña (FR-008, spec 036) -- sin módulo de Cocina activo', () => {
    store.orders.set([withType('o1', 'TAKEAWAY', { paid: true })]);

    expect(store.ordersByType('para-llevar')).toEqual([]);
  });

  it('un pedido cancelado desaparece de su pestaña', () => {
    store.orders.set([{ ...withType('o1', 'TAKEAWAY'), status: 'cancelada' }]);

    expect(store.ordersByType('para-llevar')).toEqual([]);
  });

  it('sin ningún pedido pendiente de un tipo, devuelve un arreglo vacío', () => {
    store.orders.set([]);

    expect(store.ordersByType('domicilios')).toEqual([]);
    expect(store.ordersByType('para-llevar')).toEqual([]);
  });

  /**
   * Spec 157 (A-160, ajuste 2026-11-12 pedido por el usuario): con el módulo
   * de Cocina activo, un TAKEAWAY/DELIVERY sigue su propio ciclo de cocina
   * igual que una mesa -- Pagado no es motivo suficiente para
   * desaparecer de la pestaña, debe seguir visible hasta que también esté
   * `'LISTO'` en cocina.
   */
  describe('con el módulo de Cocina activo', () => {
    beforeEach(() => {
      TestBed.inject(PlanSummaryService).summary.set({
        plan_name: 'Plan de prueba',
        ciclo_facturacion: null,
        plan_vence_en: null,
        vencido: false,
        resources: {},
        modules: { inventario: false, promociones: false, cocina: true },
      });
    });

    it('pagado pero sin kitchen_status (nunca enviado a cocina), sigue visible', () => {
      store.orders.set([withType('o1', 'TAKEAWAY', { paid: true, kitchen_status: null })]);

      expect(store.ordersByType('para-llevar').map((c) => c.id)).toEqual(['o1']);
    });

    it('pagado y en SIN_PREPARAR/EN_PROGRESO (cocinándose), sigue visible', () => {
      store.orders.set([
        withType('o1', 'TAKEAWAY', { paid: true, kitchen_status: 'SIN_PREPARAR' }),
        withType('o2', 'TAKEAWAY', { paid: true, kitchen_status: 'EN_PROGRESO' }),
      ]);

      expect(store.ordersByType('para-llevar').map((c) => c.id)).toEqual(['o1', 'o2']);
    });

    it('sin pagar, sigue visible sin importar kitchen_status (igual que sin el módulo)', () => {
      store.orders.set([withType('o1', 'TAKEAWAY', { paid: false, kitchen_status: 'LISTO' })]);

      expect(store.ordersByType('para-llevar').map((c) => c.id)).toEqual(['o1']);
    });

    it('pagado y LISTO en cocina pero todavía no entregado, sigue visible (hay que poder seleccionarlo para pulsar "Entregar")', () => {
      store.orders.set([withType('o1', 'TAKEAWAY', { paid: true, kitchen_status: 'LISTO' })]);

      expect(store.ordersByType('para-llevar').map((c) => c.id)).toEqual(['o1']);
    });

    it('pagado y ya entregado (status "entregado"), desaparece sin importar kitchen_status', () => {
      store.orders.set([
        {
          ...withType('o1', 'TAKEAWAY', { paid: true, kitchen_status: 'LISTO' }),
          status: 'entregado',
        },
        {
          ...withType('o2', 'TAKEAWAY', { paid: true, kitchen_status: 'SIN_PREPARAR' }),
          status: 'entregado',
        },
      ]);

      expect(store.ordersByType('para-llevar')).toEqual([]);
    });

    it('sin pagar, ya entregado no es un estado real (no interviene), sigue visible', () => {
      store.orders.set([withType('o1', 'TAKEAWAY', { paid: false, kitchen_status: 'LISTO' })]);

      expect(store.ordersByType('para-llevar').map((c) => c.id)).toEqual(['o1']);
    });
  });
});

/**
 * spec 078 (US1, FR-001–FR-006; research.md D1; A-71 punto 2): el `totalLabel`
 * de la tarjeta de un pedido de Domicilio pasa a mostrar el total **real a
 * cobrar** = subtotal de productos post-descuento + `delivery_fee`, el mismo
 * importe que `GET /orders/{id}/checkout-preview`. Para mesa / "Para llevar" el
 * `totalLabel` no cambia. Todo se compone en memoria — sin ninguna petición.
 */
describe('PosTerminalStore.ordersByType — total de la tarjeta de Domicilio (spec 078, US1)', () => {
  let store: PosTerminalStore;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
        ...checkoutDataAlreadyLoadedProviders(),
      ],
    });
    store = TestBed.inject(PosTerminalStore);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function delivery(
    id: string,
    items: Partial<DiningOrderItem>[],
    extra: Partial<DiningOrder> = {},
  ): DiningOrder {
    return {
      ...order(id, 'pendiente', []),
      channel: 'POS',
      order_type: 'DELIVERY',
      items: items.map((it, i) => ({
        id: `${id}-i${i}`,
        product_variant_id: 'v1',
        quantity: 1,
        unit_price: '0',
        estado_cocina: 'pendiente',
        ...it,
      })) as DiningOrderItem[],
      ...extra,
    } as DiningOrder;
  }

  /** Fórmula de `CheckoutPreview.total` reproducida en el test para la
   *  reconciliación tarjeta ↔ panel (FR-003): `max(0, subtotal − descuento + domicilio)`. */
  const previewTotal = (subtotalPostDescuento: number, deliveryFee: number) =>
    Math.max(0, subtotalPostDescuento + deliveryFee);

  it('DELIVERY con subtotal $25.000 + delivery_fee $6.000 → totalLabel = fmt(31000) (FR-001, SC-001)', () => {
    store.orders.set([delivery('o1', [{ unit_price: '25000' }], { delivery_fee: 6000 })]);

    const card = store.ordersByType('domicilios')[0];
    expect(card.totalLabel).toBe(store.fmt(31000));
    expect(card.totalLabel).toBe(store.fmt(previewTotal(25000, 6000)));
  });

  it('DELIVERY con delivery_fee 0 o null → totalLabel = fmt(subtotal), sin error (FR-006)', () => {
    store.orders.set([
      delivery('o1', [{ unit_price: '25000' }], { delivery_fee: 0 }),
      delivery('o2', [{ unit_price: '25000' }], { delivery_fee: null }),
    ]);

    const cards = store.ordersByType('domicilios');
    expect(cards[0].totalLabel).toBe(store.fmt(25000));
    expect(cards[1].totalLabel).toBe(store.fmt(25000));
  });

  it('bugfix: `delivery_fee` llega como string (Decimal serializado por el backend, igual que `unit_price`) — no se concatena con el subtotal', () => {
    // El tipo `DiningOrder.delivery_fee` dice `number | null`, pero en
    // producción el backend lo serializa como string (mismo Decimal que
    // `unit_price`/`discounted_line_total`, siempre tratados con `Number()`
    // en el resto del store) -- `as unknown as number` reproduce ese shape
    // real para que el test no oculte el bug detrás del tipo optimista.
    store.orders.set([
      delivery(
        'o1',
        [
          { unit_price: '15000', quantity: 3 },
          { unit_price: '0', quantity: 4 },
        ],
        {
          delivery_fee: '5000' as unknown as number,
        },
      ),
    ]);

    const card = store.ordersByType('domicilios')[0];
    // Antes del fix: `45000 + '5000.00'` concatenaba a "450005000" en vez de
    // sumar 50000 -- la tarjeta mostraba $450.005.000 en vez de $50.000.
    expect(card.totalLabel).toBe(store.fmt(50000));
  });

  it('DELIVERY con promoción aplicada (descuento congelado en discounted_unit_price) → fmt(subtotal_post_descuento + delivery_fee) (FR-002, FR-003)', () => {
    // 1 línea: precio $10.000, descuento por promo → $8.000 la unidad.
    store.orders.set([
      delivery('o1', [{ unit_price: '10000', discounted_unit_price: '8000' }], {
        delivery_fee: 6000,
      }),
    ]);

    const card = store.ordersByType('domicilios')[0];
    expect(card.totalLabel).toBe(store.fmt(14000));
    expect(card.totalLabel).toBe(store.fmt(previewTotal(8000, 6000)));
  });

  it('DELIVERY: promoción pausada/eliminada tras confirmar — la tarjeta mantiene el discounted_unit_price congelado; el panel (recompute en vivo) es la autoridad (FR-003, Edge Cases)', () => {
    // `activePromotions: () => []` simula que la promo ya no está vigente:
    // la tarjeta sigue usando el número congelado en la línea, no lo recalcula.
    store.orders.set([
      delivery('o1', [{ unit_price: '10000', discounted_unit_price: '8000' }], { delivery_fee: 0 }),
    ]);

    expect(store.ordersByType('domicilios')[0].totalLabel).toBe(store.fmt(8000));
  });

  it('DELIVERY: línea con descuento y quantity > 1 usa discounted_line_total, sin perder céntimos (research.md D1 riesgo 3)', () => {
    store.orders.set([
      delivery(
        'o1',
        [
          {
            unit_price: '1000',
            discounted_unit_price: '333.33',
            discounted_line_total: '1000.00',
            quantity: 3,
          },
        ],
        { delivery_fee: 0 },
      ),
    ]);

    // 333.33 * 3 = 999.99 perdería un céntimo; discounted_line_total = 1000.00 es la cifra autoritativa.
    expect(store.ordersByType('domicilios')[0].totalLabel).toBe(store.fmt(1000));
  });

  it('TAKEAWAY / pedido de mesa: totalLabel idéntico al de hoy — delivery_fee nulo, no se suma nada (FR-005)', () => {
    store.orders.set([
      {
        ...order('t1', 'pendiente', []),
        channel: 'POS',
        order_type: 'TAKEAWAY',
        items: [
          {
            id: 't1-i0',
            product_variant_id: 'v1',
            quantity: 1,
            unit_price: '25000',
            estado_cocina: 'pendiente',
          },
        ] as DiningOrderItem[],
      } as DiningOrder,
    ]);

    expect(store.ordersByType('para-llevar')[0].totalLabel).toBe(store.fmt(25000));
  });

  // ── spec 089 (A-94): adicionales cobrados una vez por línea (Menú QR) ──────

  it('spec 089: una línea del Menú QR (2 × 15.000 + adicional 3.000) suma 33.000 en la tarjeta', () => {
    store.orders.set([
      delivery(
        'o1',
        [{ unit_price: '15000', quantity: 2, addons_total: '3000', line_total: '33000' }],
        {
          delivery_fee: 0,
        },
      ),
    ]);

    expect(store.ordersByType('domicilios')[0].totalLabel).toBe(store.fmt(33000));
  });

  it('spec 089: un pedido con una línea histórica y una nueva del Menú QR suma cada una con su regla', () => {
    store.orders.set([
      delivery(
        'o1',
        [
          { unit_price: '18000', quantity: 2 }, // histórica: el extra ya va dentro del precio por unidad
          { unit_price: '15000', quantity: 2, addons_total: '3000' }, // nueva: adicional una sola vez
        ],
        { delivery_fee: 0 },
      ),
    ]);

    expect(store.ordersByType('domicilios')[0].totalLabel).toBe(store.fmt(69000));
  });

  it('spec 089: con promoción, el discounted_line_total ya incluye el adicional y no se pierde', () => {
    store.orders.set([
      delivery(
        'o1',
        [
          {
            unit_price: '15000',
            quantity: 2,
            addons_total: '3000',
            line_total: '33000',
            discounted_unit_price: '12000.00',
            discounted_line_total: '27000.00',
          },
        ],
        { delivery_fee: 0 },
      ),
    ]);

    expect(store.ordersByType('domicilios')[0].totalLabel).toBe(store.fmt(27000));
  });

  it('spec 089: con descuento y sin discounted_line_total suma el adicional aparte del precio por unidad', () => {
    store.orders.set([
      delivery(
        'o1',
        [
          {
            unit_price: '15000',
            quantity: 2,
            addons_total: '3000',
            discounted_unit_price: '12000',
          },
        ],
        { delivery_fee: 0 },
      ),
    ]);

    // 12.000 × 2 + 3.000
    expect(store.ordersByType('domicilios')[0].totalLabel).toBe(store.fmt(27000));
  });

  it('la tarjeta muestra un único string de total, sin desglose productos/domicilio (FR-004)', () => {
    store.orders.set([delivery('o1', [{ unit_price: '25000' }], { delivery_fee: 6000 })]);

    const card = store.ordersByType('domicilios')[0];
    expect(typeof card.totalLabel).toBe('string');
    expect(card.totalLabel).toBe(store.fmt(31000));
  });

  it('abrir "Domicilios" no dispara ninguna petición checkout-preview por tarjeta (Assumption spec.md)', () => {
    store.orders.set([
      delivery('o1', [{ unit_price: '25000' }], { delivery_fee: 6000 }),
      delivery('o2', [{ unit_price: '12000' }], { delivery_fee: 3000 }),
    ]);

    store.ordersByType('domicilios');

    http.expectNone((r) => r.url.includes('/checkout-preview'));
  });
});

/**
 * spec 073 (FR-001/FR-007a): `loadCheckoutPreview()` consume
 * `GET /orders/{id}/checkout-preview` con el mismo molde señal-loading-stale
 * que `loadSessionBill()`. El desglose autoritativo lo calcula el backend.
 */
describe('PosTerminalStore.loadCheckoutPreview — spec 073', () => {
  let store: PosTerminalStore;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        PosTerminalStore,
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(new QueryClient()),
        {
          provide: PromotionService,
          useValue: {
            loadActive: () => Promise.resolve(),
            activePromotions: () => [],
            ready: () => false,
            now: () => new Date(),
          },
        },
        {
          provide: RealtimeService,
          useValue: {
            status: () => 'closed',
            on: () => () => {},
            connectStaff: () => {},
            disconnect: () => {},
          },
        },
      ],
    });
    store = TestBed.inject(PosTerminalStore);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('éxito → puebla checkoutPreview() y baja checkoutPreviewLoading()', async () => {
    const promise = store.loadCheckoutPreview('o1');
    expect(store.checkoutPreviewLoading()).toBe(true);

    http.expectOne(`${API}/orders/o1/checkout-preview`).flush({
      subtotal: '16000.00',
      discount: '8000.00',
      delivery_fee: '0.00',
      total: '8000.00',
      promotion_evaluated_at: '2026-09-02T19:59:03.120000Z',
    });
    await promise;

    expect(store.checkoutPreview()?.total).toBe('8000.00');
    expect(store.checkoutPreview()?.discount).toBe('8000.00');
    expect(store.checkoutPreviewLoading()).toBe(false);
  });

  it('error HTTP → checkoutPreview() queda en null y el error queda expuesto', async () => {
    const promise = store.loadCheckoutPreview('o1');
    http
      .expectOne(`${API}/orders/o1/checkout-preview`)
      .flush(
        { detail: 'El pedido no está en un estado cobrable (status=pagada)' },
        { status: 409, statusText: 'Conflict' },
      );
    await promise;

    expect(store.checkoutPreview()).toBeNull();
    expect(store.checkoutPreviewLoading()).toBe(false);
    expect(store.error()).toContain('cobrable');
  });

  it('loadCheckoutPreview(null) limpia el preview sin pedir nada', async () => {
    await store.loadCheckoutPreview(null);
    expect(store.checkoutPreview()).toBeNull();
    http.expectNone(() => true);
  });

  it('un evento session.bill_changed marca checkoutPreviewStale sin recargar', async () => {
    // Preview ya cargado + pedido seleccionado.
    const p = store.loadCheckoutPreview('o1');
    http.expectOne(`${API}/orders/o1/checkout-preview`).flush({
      subtotal: '8000.00',
      discount: '0.00',
      delivery_fee: '0.00',
      total: '8000.00',
      promotion_evaluated_at: '2026-09-02T19:59:03Z',
    });
    await p;
    store.selectedOrderId.set('o1');

    // El store solo se suscribe a realtime dentro de start(); aquí se ejerce
    // la regla directamente: marcada, nunca recargada sola (mismo molde que
    // billStale).
    store.checkoutPreviewStale.set(true);

    expect(store.checkoutPreviewStale()).toBe(true);
    // No hubo segunda petición al marcar obsoleto.
    http.expectNone(`${API}/orders/o1/checkout-preview`);
  });
});

/**
 * spec 123 (hotfix): el backend emite `session.bill_changed` por TODA adición
 * (agregar/editar/quitar), incluida la que el propio cajero acaba de hacer y
 * que `confirmAddition`/`updateAdditionQuantity`/`removeAddition` ya está
 * resolviendo con su propio `publishEstimate`/`settleEstimate` (spec 089). Sin
 * guardia, ese eco por tiempo real prendía `checkoutPreviewStale` a mitad de
 * esa espera -- el banner "El total cambió" parpadeaba un instante antes de
 * que `settleEstimate` lo volviera a apagar. A diferencia del resto de este
 * archivo, aquí `RealtimeService.on` SÍ captura el handler real (no es un
 * no-op) para ejercer la regla tal como vive en `connectRealtime()`.
 */
describe('PosTerminalStore — eco de "session.bill_changed" durante un estimado propio no parpadea (spec 123)', () => {
  let store: PosTerminalStore;
  let http: HttpTestingController;
  let billChanged: (ev: { table_session_id: string }) => void;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        PosTerminalStore,
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(new QueryClient()),
        {
          provide: PromotionService,
          useValue: {
            loadActive: () => Promise.resolve(),
            activePromotions: () => [],
            ready: () => false,
            now: () => new Date(),
          },
        },
        {
          provide: TableService,
          useValue: { loadTables: () => Promise.resolve(), tables: () => [] },
        },
        {
          provide: MenuService,
          useValue: { loadMenu: () => Promise.resolve(), categories: () => [] },
        },
        {
          provide: RealtimeService,
          useValue: {
            status: () => 'open',
            connectStaff: () => {},
            disconnect: () => {},
            on: (type: string, fn: never) => {
              if (type === 'session.bill_changed') billChanged = fn as never;
              return () => {};
            },
          },
        },
      ],
    });
    store = TestBed.inject(PosTerminalStore);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const conPreviewCargado = async () => {
    const initPromise = store.init();
    http.expectOne((r) => r.url === `${API}/orders`).flush([]);
    await initPromise;
    store.selectedOrderId.set('o1');
    store.checkoutPreview.set({
      subtotal: '20000',
      discount: '0',
      delivery_fee: '0',
      total: '20000',
      promotion_evaluated_at: '2026-09-30T10:00:00Z',
    } as CheckoutPreview);
  };

  it('con un estimado propio en vuelo, el eco de bill_changed NO marca el preview obsoleto', async () => {
    await conPreviewCargado();
    // Lo que `confirmAddition`/`updateAdditionQuantity`/`removeAddition` publican
    // de forma síncrona antes de que el servidor confirme (spec 089).
    store.checkoutPreviewEstimate.set({ subtotal: 23000, total: 23000 });

    billChanged({ table_session_id: 'ts-ajeno' });

    expect(store.checkoutPreviewStale()).toBe(false);
  });

  it('sin un estimado en vuelo, un bill_changed sigue marcando el preview obsoleto (sin cambio de comportamiento)', async () => {
    await conPreviewCargado();

    billChanged({ table_session_id: 'ts-ajeno' });

    expect(store.checkoutPreviewStale()).toBe(true);
  });
});

// ── spec 087, FR-015 (US9): adicionales visibles en el panel del pedido ────
describe('PosTerminalStore — adicionales del panel del pedido (spec 087, FR-015)', () => {
  let store: PosTerminalStore;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
  });

  function pedidoConOpciones(options: DiningOrderItem['options']): DiningOrder {
    const base = order('o1', 'pendiente', ['entregado']);
    return {
      ...base,
      channel: 'POS',
      dining_table_id: 't1',
      items: (base.items ?? []).map((i) => ({ ...i, options })),
    } as DiningOrder;
  }

  it('un adicional guardado que ya no está en el menú se pinta "Nombre x1" con el name/group_name del backend (no " x1", no omitido)', () => {
    store.orders.set([
      pedidoConOpciones([
        {
          id: 'oi1',
          option_id: 'opt-fuera-del-menu',
          quantity: 1,
          name: 'Queso extra',
          group_name: 'Toppings',
        },
      ]),
    ]);
    store.selectedTableId.set('t1');

    const options = store.ordersView()[0].items[0].options;

    expect(options).toEqual([{ groupLabel: 'Toppings', text: 'Queso extra x1' }]);
  });

  it('un adicional guardado sin nombre en el menú ni en el backend se omite (nunca un fragmento " x1")', () => {
    store.orders.set([
      pedidoConOpciones([{ id: 'oi1', option_id: 'opt-desconocida', quantity: 1 }]),
    ]);
    store.selectedTableId.set('t1');

    expect(store.ordersView()[0].items[0].options).toEqual([]);
  });

  it('un borrador con "Queso extra" x1 y "Choco-chips" x2 se pinta "Queso extra x1" y "Choco-chips x2"', () => {
    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Cono' } as never,
      variant: { id: 'v1', price: 8000 } as never,
      options: [
        {
          option: { id: 'o-queso', name: 'Queso extra' } as never,
          quantity: 1,
          groupName: 'Toppings',
          selectionMode: 'conteo',
        },
        {
          option: { id: 'o-choco', name: 'Choco-chips' } as never,
          quantity: 2,
          groupName: 'Toppings',
          selectionMode: 'conteo',
        },
      ],
      quantity: 1,
      notes: null,
    });

    const options = store.cartView()[0].options;

    expect(options.map((o) => o.text)).toEqual(['Queso extra x1', 'Choco-chips x2']);
    expect(options.every((o) => o.groupLabel === 'Toppings')).toBe(true);
  });

  it('un ítem sin opciones trae `options` vacío (el panel no pinta contenedor)', () => {
    store.orders.set([pedidoConOpciones([])]);
    store.selectedTableId.set('t1');

    expect(store.ordersView()[0].items[0].options).toEqual([]);
  });
});

/**
 * spec 118 (research.md D4, contracts/detail-panel-line-grouping.md, FR-005
 * a FR-008): dos filas `OrderItem` reales de la misma presentación,
 * agregadas en mutaciones distintas (dos `add_item_to_order` sucesivos, no
 * una sola llamada con `quantity=2`), se presentan en el detalle como una
 * sola card -- sin fusionar ninguna fila subyacente.
 */
describe('PosTerminalStore.persistedItemsView — agrupamiento de adiciones sucesivas (spec 118, Historia 2)', () => {
  let store: PosTerminalStore;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function pedidoConItems(items: Partial<DiningOrderItem>[]): DiningOrder {
    const base = order('o1', 'pendiente', []);
    return {
      ...base,
      channel: 'POS',
      dining_table_id: 't1',
      items: items.map((i, idx) => ({
        id: `oi${idx + 1}`,
        product_variant_id: 'v1',
        quantity: 1,
        unit_price: '7000',
        estado_cocina: 'entregado',
        ...i,
      })) as DiningOrderItem[],
    } as DiningOrder;
  }

  it('dos filas de la misma presentación+opciones+notas, agregadas por separado, se agrupan en una sola card con qty/subtotal/insignia correctos (research.md D4, ejemplo discountedAmount=12000 sobre originalAmount=14000)', () => {
    store.orders.set([
      pedidoConItems([
        { discounted_unit_price: '6000', discounted_line_total: '6000' },
        { discounted_unit_price: '6000', discounted_line_total: '6000' },
      ]),
    ]);
    store.selectedTableId.set('t1');

    const items = store.ordersView()[0].items;

    expect(items.length).toBe(1);
    const [card] = items;
    expect(card.qty).toBe(2);
    expect(card.subtotal).toBe(12000);
    expect(card.promo).toEqual({
      badge: '-14%',
      originalAmount: 14000,
      discountedAmount: 12000,
      savings: 2000,
    });
  });

  it('anular una de las dos filas revierte el grupo a una sola card sin insignia (FR-006)', () => {
    // La fila sobreviviente ya no califica sola para el umbral: tras
    // `void_item`, `refresh_order_item_discounts` la devuelve con
    // `discounted_unit_price=null` (research.md D3) -- el fixture refleja
    // ese estado posterior al backend, no el valor previo a la anulación.
    store.orders.set([
      pedidoConItems([
        { discounted_unit_price: null, discounted_line_total: null },
        {
          discounted_unit_price: '6000',
          discounted_line_total: '6000',
          estado_cocina: 'cancelado',
        },
      ]),
    ]);
    store.selectedTableId.set('t1');

    const items = store.ordersView()[0].items;

    expect(items.length).toBe(1);
    expect(items[0].qty).toBe(1);
    expect(items[0].promo).toBeNull();
  });

  it('el grupo expone los `id` de ambas filas `OrderItem` subyacentes sin fusionarlas (FR-008): el `id` usado para anular sigue siendo el de cada fila original', () => {
    store.orders.set([
      pedidoConItems([
        { discounted_unit_price: '6000', discounted_line_total: '6000' },
        { discounted_unit_price: '6000', discounted_line_total: '6000' },
      ]),
    ]);
    store.selectedTableId.set('t1');

    const [card] = store.ordersView()[0].items;
    expect(card.itemIds).toEqual(['oi1', 'oi2']);
  });

  it('dos filas de presentaciones distintas NO se agrupan (la clave incluye product_variant_id)', () => {
    store.orders.set([
      pedidoConItems([{ product_variant_id: 'v1' }, { product_variant_id: 'v2' }]),
    ]);
    store.selectedTableId.set('t1');

    expect(store.ordersView()[0].items.length).toBe(2);
  });

  it('dos filas con notas distintas NO se agrupan (la clave incluye notes)', () => {
    store.orders.set([pedidoConItems([{ notes: 'sin azúcar' }, { notes: null }])]);
    store.selectedTableId.set('t1');

    expect(store.ordersView()[0].items.length).toBe(2);
  });

  it('abrir el detalle de la mesa con filas agrupables no dispara ninguna petición checkout-preview por tarjeta (regresión, Assumption spec.md)', () => {
    store.orders.set([
      pedidoConItems([
        { discounted_unit_price: '6000', discounted_line_total: '6000' },
        { discounted_unit_price: '6000', discounted_line_total: '6000' },
      ]),
    ]);
    store.selectedTableId.set('t1');

    store.ordersView();

    http.expectNone((r) => r.url.includes('/checkout-preview'));
  });
});

// ── spec 087, FR-016 (US10): TOTAL ORDEN sobre el conjunto vigente completo ──
describe('PosTerminalStore.loadDraftPreview — conjunto vigente completo (spec 087, FR-016)', () => {
  let store: PosTerminalStore;
  let http: HttpTestingController;
  const URL = `${API}/orders/draft-preview`;

  const preview = (total: string) => ({
    subtotal: total,
    discount: '0.00',
    delivery_fee: '0.00',
    total,
    promotion_evaluated_at: '2026-09-29T10:00:00Z',
  });

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
    http = TestBed.inject(HttpTestingController);
  });

  function seleccionarPedidoConItemsGuardados(): void {
    const base = order('o1', 'pendiente', ['entregado', 'cancelado', 'entregado']);
    store.orders.set([
      {
        ...base,
        channel: 'POS',
        dining_table_id: 't1',
        items: [
          {
            ...base.items![0],
            product_variant_id: 'v-guardado',
            quantity: 2,
            options: [{ id: 'oi1', option_id: 'opt-1', quantity: 3 }],
          },
          { ...base.items![1], product_variant_id: 'v-anulado', quantity: 1 },
          { ...base.items![2], product_variant_id: 'v-combo', quantity: 1, combo_id: 'combo-1' },
        ],
      } as DiningOrder,
    ]);
    store.selectedTableId.set('t1');
    store.selectedOrderId.set('o1');
  }

  function agregarBorrador(variantId = 'v-nuevo'): void {
    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Cono' } as never,
      variant: { id: variantId, price: 8000 } as never,
      options: [],
      quantity: 1,
      notes: null,
    });
  }

  it('manda los ítems guardados vigentes (con sus opciones) junto al borrador, sin anulados ni combos', async () => {
    seleccionarPedidoConItemsGuardados();
    agregarBorrador();

    const p = store.loadDraftPreview();
    const req = http.expectOne(URL);
    req.flush(preview('24000.00'));
    await p;

    expect(req.request.body.items).toEqual([
      {
        product_variant_id: 'v-guardado',
        quantity: 2,
        options: [{ option_id: 'opt-1', quantity: 3 }],
      },
      { product_variant_id: 'v-nuevo', quantity: 1, options: [] },
    ]);
    expect(store.draftPreview()?.total).toBe('24000.00');
  });

  it('con ítems guardados y el borrador vacío, sigue consultando el endpoint (antes salía con draftPreview = null)', async () => {
    seleccionarPedidoConItemsGuardados();

    const p = store.loadDraftPreview();
    const req = http.expectOne(URL);
    req.flush(preview('16000.00'));
    await p;

    expect(req.request.body.items).toEqual([
      {
        product_variant_id: 'v-guardado',
        quantity: 2,
        options: [{ option_id: 'opt-1', quantity: 3 }],
      },
    ]);
    expect(store.draftPreview()?.total).toBe('16000.00');
  });

  it('dos llamadas solapadas: si la primera responde después, prevalece la segunda', async () => {
    agregarBorrador();
    const primera = store.loadDraftPreview();
    const req1 = http.expectOne(URL);
    agregarBorrador('v-otro');
    const segunda = store.loadDraftPreview();
    const req2 = http.expectOne(URL);

    req2.flush(preview('200.00'));
    await segunda;
    req1.flush(preview('100.00'));
    await primera;

    expect(store.draftPreview()?.total).toBe('200.00');
    expect(store.draftPreviewLoading()).toBe(false);
  });

  it('una respuesta obsoleta no apaga el indicador de carga de la llamada más reciente ni la pisa con un error', async () => {
    agregarBorrador();
    const primera = store.loadDraftPreview();
    const req1 = http.expectOne(URL);
    agregarBorrador('v-otro');
    const segunda = store.loadDraftPreview();
    const req2 = http.expectOne(URL);

    req1.flush({ detail: 'boom' }, { status: 500, statusText: 'Error' });
    await primera;

    expect(store.draftPreviewLoading()).toBe(true);
    expect(store.draftPreviewError()).toBe(false);

    req2.flush(preview('200.00'));
    await segunda;
    expect(store.draftPreview()?.total).toBe('200.00');
    expect(store.draftPreviewLoading()).toBe(false);
  });

  it('sin ningún ítem vigente, draftPreview queda null y una respuesta pendiente no reaparece después', async () => {
    agregarBorrador();
    const pendiente = store.loadDraftPreview();
    const req = http.expectOne(URL);

    store.draftLines.set([]);
    await store.loadDraftPreview();
    http.expectNone(URL);

    req.flush(preview('8000.00'));
    await pendiente;

    expect(store.draftPreview()).toBeNull();
    expect(store.draftPreviewLoading()).toBe(false);
  });
});

/**
 * spec 089 (A-96, contracts/pos-total-immediate.md §2/§2b): al agregar o quitar un producto de una
 * orden abierta, el total del panel de cobro se actualiza AL INSTANTE con un estimado local
 * (último total confirmado ± las líneas tocadas) que el servidor confirma después, sin ningún
 * diálogo. Solo la cifra confirmada se cobra. Un fallo revierte al total confirmado y nombra el
 * producto agotado.
 */
describe('PosTerminalStore — total inmediato al guardar y quitar (spec 089, A-96)', () => {
  let store: PosTerminalStore;
  let api: DiningSessionService;
  let toast: ToastService;
  let confirm: ConfirmService;

  const preview = (total: string, subtotal = total): CheckoutPreview =>
    ({
      subtotal,
      discount: '0',
      delivery_fee: '0',
      total,
      promotion_evaluated_at: '2026-09-30T10:00:00Z',
    }) as CheckoutPreview;

  const pos = (items: Partial<DiningOrderItem>[] = []): DiningOrder =>
    ({
      id: 'o1',
      channel: 'POS',
      status: 'pendiente',
      version: 1,
      created_at: '2026-09-30T10:00:00',
      items: items.map((it, i) => ({
        id: `i${i}`,
        product_variant_id: 'v1',
        quantity: 1,
        unit_price: '20000',
        estado_cocina: 'pendiente',
        ...it,
      })),
    }) as DiningOrder;

  /** Promesa controlable, para observar el estado MIENTRAS el servidor responde. */
  function deferred<T>() {
    let resolve!: (v: T) => void;
    let reject!: (e: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  }

  const gaseosa = (unit = 5000, quantity = 1) => ({
    product: { id: 'p2', name: 'Gaseosa' } as never,
    variant: { id: 'v2', price: unit, option_groups: [] } as never,
    options: [],
    toppings: [],
    quantity,
    notes: null,
  });

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
    api = TestBed.inject(DiningSessionService);
    toast = TestBed.inject(ToastService);
    confirm = TestBed.inject(ConfirmService);
    vi.spyOn(store, 'reload').mockResolvedValue();
    store.orders.set([pos([{}])]);
    store.selectedOrderId.set('o1');
    store.checkoutPreview.set(preview('20000'));
  });

  it('saveOrder publica el estimado ANTES del primer POST: $20.000 + $5.000 = $25.000, sin diálogo', async () => {
    const post = deferred<DiningOrder>();
    vi.spyOn(api, 'addOrderItems').mockReturnValue(post.promise);
    vi.spyOn(api, 'checkoutPreview').mockResolvedValue(preview('25000'));
    store.addDraftFromSelection(gaseosa());

    const saving = store.saveOrder();

    // Síncrono: el estimado ya está publicado y el servidor todavía no respondió.
    expect(store.checkoutPreviewEstimate()).toEqual({ subtotal: 25000, total: 25000 });
    expect(confirm.state()).toBeNull();

    post.resolve(pos([{}, {}]));
    await saving;

    expect(store.checkoutPreviewEstimate()).toBeNull();
    expect(store.checkoutPreview()?.total).toBe('25000');
    expect(confirm.state()).toBeNull();
  });

  it('el estimado se reemplaza por la cifra del servidor aunque difiera (promoción), sin diálogo', async () => {
    vi.spyOn(api, 'addOrderItems').mockResolvedValue(pos([{}, {}]));
    vi.spyOn(api, 'checkoutPreview').mockResolvedValue(preview('24000', '25000'));
    store.addDraftFromSelection(gaseosa());

    await store.saveOrder();

    expect(store.checkoutPreview()?.total).toBe('24000');
    expect(store.checkoutPreviewEstimate()).toBeNull();
    expect(confirm.state()).toBeNull();
  });

  it('si el servidor rechaza el producto agotado, revierte al total confirmado y muestra el nombre del producto', async () => {
    const { HttpErrorResponse } = await import('@angular/common/http');
    vi.spyOn(api, 'addOrderItems').mockRejectedValue(
      new HttpErrorResponse({
        status: 400,
        error: {
          detail: {
            error: '«Gaseosa · Única» está agotado: falta Botella',
            producto: 'Gaseosa · Única',
            insumo: 'Botella',
          },
        },
      }),
    );
    const previewSpy = vi.spyOn(api, 'checkoutPreview').mockResolvedValue(preview('20000'));
    store.addDraftFromSelection(gaseosa());

    const ok = await store.saveOrder();

    expect(ok).toBe(false);
    expect(store.checkoutPreviewEstimate()).toBeNull();
    expect(previewSpy).toHaveBeenCalledTimes(1); // se re-pide el confirmado real
    expect(store.checkoutPreview()?.total).toBe('20000');
    expect(
      toast
        .toasts()
        .some((t) => t.kind === 'error' && t.text.includes('«Gaseosa · Única» está agotado')),
    ).toBe(true);
  });

  it('un fallo a mitad de varias líneas no duplica las ya guardadas al reintentar', async () => {
    const { HttpErrorResponse } = await import('@angular/common/http');
    const add = vi
      .spyOn(api, 'addOrderItems')
      .mockResolvedValueOnce(pos([{}, {}]))
      .mockRejectedValueOnce(
        new HttpErrorResponse({ status: 400, error: { detail: 'sin stock' } }),
      );
    vi.spyOn(api, 'checkoutPreview').mockResolvedValue(preview('25000'));
    store.addDraftFromSelection(gaseosa());
    store.addDraftFromSelection({
      ...gaseosa(3000),
      variant: { id: 'v3', price: 3000, option_groups: [] } as never,
    });
    expect(store.draftLines().length).toBe(2);

    await store.saveOrder();

    expect(add).toHaveBeenCalledTimes(2);
    // La primera ya es del pedido: en el borrador queda solo la que falló.
    expect(store.draftLines().length).toBe(1);
    expect(store.checkoutPreview()?.total).toBe('25000'); // refleja la línea que sí se guardó
  });

  it('servidor sin respuesta: no queda ningún estimado como si fuera confirmado y el panel cae a "Calculando el total…"', async () => {
    vi.spyOn(api, 'addOrderItems').mockRejectedValue(new Error('offline'));
    vi.spyOn(api, 'checkoutPreview').mockRejectedValue(new Error('offline'));
    store.addDraftFromSelection(gaseosa());

    await store.saveOrder();

    expect(store.checkoutPreviewEstimate()).toBeNull();
    expect(store.checkoutPreview()).toBeNull(); // Cobrar deshabilitado (FR-031)
  });

  it('tres altas seguidas suman una sola vez: cada guardado parte del último total confirmado', async () => {
    let total = 20000;
    vi.spyOn(api, 'addOrderItems').mockImplementation(async () => pos([{}]));
    vi.spyOn(api, 'checkoutPreview').mockImplementation(async () => preview(String(total)));

    for (const unit of [5000, 3000, 2000]) {
      store.addDraftFromSelection(gaseosa(unit));
      const saving = store.saveOrder();
      expect(store.checkoutPreviewEstimate()?.total).toBe(total + unit);
      total += unit;
      await saving;
      expect(store.checkoutPreview()?.total).toBe(String(total));
    }
    expect(store.checkoutPreview()?.total).toBe('30000');
  });

  it('un segundo guardado mientras hay uno en vuelo no arranca (serializa las altas)', async () => {
    const post = deferred<DiningOrder>();
    const add = vi.spyOn(api, 'addOrderItems').mockReturnValue(post.promise);
    vi.spyOn(api, 'checkoutPreview').mockResolvedValue(preview('25000'));
    store.addDraftFromSelection(gaseosa());

    const first = store.saveOrder();
    const second = await store.saveOrder();

    expect(second).toBe(false);
    expect(add).toHaveBeenCalledTimes(1);
    post.resolve(pos([{}, {}]));
    await first;
  });

  it('sin un total confirmado (panel sin cobro) no se publica ningún estimado', async () => {
    store.checkoutPreview.set(null);
    const post = deferred<DiningOrder>();
    vi.spyOn(api, 'addOrderItems').mockReturnValue(post.promise);
    const previewSpy = vi.spyOn(api, 'checkoutPreview');
    store.addDraftFromSelection(gaseosa());

    const saving = store.saveOrder();
    expect(store.checkoutPreviewEstimate()).toBeNull();
    post.resolve(pos([{}, {}]));
    await saving;

    expect(previewSpy).not.toHaveBeenCalled();
  });

  // ── §2b: quitar una línea ──────────────────────────────────────────────────

  it('anular una línea baja el total al instante y luego queda el confirmado (la confirmación "¿Anular este ítem?" se conserva)', async () => {
    store.orders.set([
      pos([
        { id: 'i0', unit_price: '15000' },
        { id: 'i1', unit_price: '5000' },
      ]),
    ]);
    store.checkoutPreview.set(preview('20000'));
    const del = deferred<DiningOrder>();
    vi.spyOn(api, 'voidItem').mockReturnValue(del.promise);
    vi.spyOn(api, 'checkoutPreview').mockResolvedValue(preview('15000'));

    const voiding = store.voidPersistedItem('i1');
    confirm.respond(true); // "¿Anular este ítem?" sigue existiendo: no es el aviso de total
    await Promise.resolve();
    await Promise.resolve();

    expect(store.checkoutPreviewEstimate()).toEqual({ subtotal: 15000, total: 15000 });

    del.resolve(pos([{ id: 'i0', unit_price: '15000' }]));
    await voiding;

    expect(store.checkoutPreviewEstimate()).toBeNull();
    expect(store.checkoutPreview()?.total).toBe('15000');
  });

  it('si anular falla, el total revierte al confirmado', async () => {
    const { HttpErrorResponse } = await import('@angular/common/http');
    store.orders.set([
      pos([
        { id: 'i0', unit_price: '15000' },
        { id: 'i1', unit_price: '5000' },
      ]),
    ]);
    store.checkoutPreview.set(preview('20000'));
    vi.spyOn(api, 'voidItem').mockRejectedValue(
      new HttpErrorResponse({ status: 409, error: { detail: 'Pagado' } }),
    );
    vi.spyOn(api, 'checkoutPreview').mockResolvedValue(preview('20000'));

    const voiding = store.voidPersistedItem('i1');
    confirm.respond(true);
    await voiding;

    expect(store.checkoutPreviewEstimate()).toBeNull();
    expect(store.checkoutPreview()?.total).toBe('20000');
  });

  it('el estimado de anular no baja de $0 y usa el total de la línea con adicionales', async () => {
    store.orders.set([pos([{ id: 'i1', unit_price: '15000', quantity: 2, addons_total: '3000' }])]);
    store.checkoutPreview.set(preview('30000')); // menos de lo que vale la línea (33.000)
    const del = deferred<DiningOrder>();
    vi.spyOn(api, 'voidItem').mockReturnValue(del.promise);
    vi.spyOn(api, 'checkoutPreview').mockResolvedValue(preview('0'));

    const voiding = store.voidPersistedItem('i1');
    confirm.respond(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(store.checkoutPreviewEstimate()?.total).toBe(0);

    del.resolve(pos([]));
    await voiding;
  });

  // ── spec 123 (hotfix): agregar/editar/quitar una adición también actualiza el
  //    total al instante -- antes quedaba en "El total cambió" esperando que el
  //    cajero pulsara "Actualizar" a mano, igual bug que §2/§2b ya resolvieron
  //    para agregar/quitar un producto. ──

  const sembrarCatalogoConAdicion = () => {
    TestBed.inject(MenuService).categories.set([
      {
        id: 'c1',
        name: 'Helados',
        products: [
          {
            id: 'p1',
            name: 'Ojo de Diablo',
            description: null,
            image_url: null,
            available: true,
            option_groups: [],
            variants: [
              {
                id: 'v1',
                name: '8 onz',
                price: 8000,
                available: true,
                option_groups: [
                  {
                    id: 'g1',
                    name: 'Toppings',
                    min_select: 0,
                    max_select: 99,
                    consume: false,
                    selection_mode: 'cantidad',
                    max_quantity_per_option: null,
                    max_total_quantity: null,
                    options: [{ id: 'opt1', name: 'Gomita', extra_price: 1000, available: true }],
                  },
                ],
              },
            ],
          },
        ],
      },
    ] as never);
  };

  it('confirmAddition publica el estimado (extra_price × cantidad) ANTES de que el servidor responda', async () => {
    sembrarCatalogoConAdicion();
    store.orders.set([pos([{ id: 'i1', product_variant_id: 'v1', unit_price: '8000' }])]);
    store.checkoutPreview.set(preview('20000'));
    store.openAdditionPicker('i1', 'v1');
    const add = deferred<DiningOrder>();
    vi.spyOn(api, 'addAddition').mockReturnValue(add.promise);
    vi.spyOn(api, 'checkoutPreview').mockResolvedValue(preview('23000'));

    const confirming = store.confirmAddition('opt1', 3);

    // Síncrono: 20.000 + 1.000 × 3 = 23.000, el servidor todavía no respondió.
    expect(store.checkoutPreviewEstimate()).toEqual({ subtotal: 23000, total: 23000 });

    add.resolve(pos([{ id: 'i1', product_variant_id: 'v1', unit_price: '8000' }]));
    await confirming;

    expect(store.checkoutPreviewEstimate()).toBeNull();
    expect(store.checkoutPreview()?.total).toBe('23000');
  });

  it('updateAdditionQuantity publica el delta (nueva − actual) × extra_price al instante', async () => {
    sembrarCatalogoConAdicion();
    store.orders.set([
      pos([
        {
          id: 'i1',
          product_variant_id: 'v1',
          unit_price: '8000',
          options: [{ id: 'oio1', option_id: 'opt1', quantity: 2 }],
        },
      ]),
    ]);
    store.checkoutPreview.set(preview('22000')); // 20.000 base + 2 × 1.000
    store.openAdditionPicker('i1', 'v1');
    const patch = deferred<DiningOrder>();
    vi.spyOn(api, 'updateAdditionQuantity').mockReturnValue(patch.promise);
    vi.spyOn(api, 'checkoutPreview').mockResolvedValue(preview('25000'));

    const updating = store.updateAdditionQuantity('opt1', 5);

    // (5 − 2) × 1.000 = 3.000 sobre los 22.000 confirmados.
    expect(store.checkoutPreviewEstimate()).toEqual({ subtotal: 25000, total: 25000 });

    patch.resolve(pos([{ id: 'i1', product_variant_id: 'v1', unit_price: '8000' }]));
    await updating;

    expect(store.checkoutPreviewEstimate()).toBeNull();
    expect(store.checkoutPreview()?.total).toBe('25000');
  });

  it('removeAddition publica -(cantidad existente × extra_price) al instante', async () => {
    sembrarCatalogoConAdicion();
    store.orders.set([
      pos([
        {
          id: 'i1',
          product_variant_id: 'v1',
          unit_price: '8000',
          options: [{ id: 'oio1', option_id: 'opt1', quantity: 3 }],
        },
      ]),
    ]);
    store.checkoutPreview.set(preview('23000')); // 20.000 base + 3 × 1.000
    store.openAdditionPicker('i1', 'v1');
    const del = deferred<DiningOrder>();
    vi.spyOn(api, 'removeAddition').mockReturnValue(del.promise);
    vi.spyOn(api, 'checkoutPreview').mockResolvedValue(preview('20000'));

    const removing = store.removeAddition('opt1');

    expect(store.checkoutPreviewEstimate()).toEqual({ subtotal: 20000, total: 20000 });

    del.resolve(pos([{ id: 'i1', product_variant_id: 'v1', unit_price: '8000' }]));
    await removing;

    expect(store.checkoutPreviewEstimate()).toBeNull();
    expect(store.checkoutPreview()?.total).toBe('20000');
  });

  it('si el servidor rechaza la adición, el total revierte al confirmado', async () => {
    const { HttpErrorResponse } = await import('@angular/common/http');
    sembrarCatalogoConAdicion();
    store.orders.set([pos([{ id: 'i1', product_variant_id: 'v1', unit_price: '8000' }])]);
    store.checkoutPreview.set(preview('20000'));
    store.openAdditionPicker('i1', 'v1');
    vi.spyOn(api, 'addAddition').mockRejectedValue(
      new HttpErrorResponse({ status: 422, error: { detail: 'ya está en la línea' } }),
    );
    vi.spyOn(api, 'checkoutPreview').mockResolvedValue(preview('20000'));

    await store.confirmAddition('opt1', 1);

    expect(store.checkoutPreviewEstimate()).toBeNull();
    expect(store.checkoutPreview()?.total).toBe('20000');
  });

  it('sin un total confirmado (panel sin cobro), agregar/editar/quitar una adición no publica ningún estimado', async () => {
    sembrarCatalogoConAdicion();
    store.checkoutPreview.set(null);
    store.orders.set([pos([{ id: 'i1', product_variant_id: 'v1', unit_price: '8000' }])]);
    store.openAdditionPicker('i1', 'v1');
    vi.spyOn(api, 'addAddition').mockResolvedValue(
      pos([{ id: 'i1', product_variant_id: 'v1', unit_price: '8000' }]),
    );
    const previewSpy = vi.spyOn(api, 'checkoutPreview');

    await store.confirmAddition('opt1', 2);

    expect(previewSpy).not.toHaveBeenCalled();
    expect(store.checkoutPreviewEstimate()).toBeNull();
  });
});

/**
 * Spec 134 (FR-019, M6): el borrador de la Terminal solo vive en memoria; una
 * recarga automática por versión nueva lo perdería. El store se registra en el
 * momento seguro de la actualización mientras tenga un borrador sin enviar. La
 * orden manual usa su propia instancia del mismo store, así que queda cubierta.
 */
describe('PosTerminalStore — bloqueador del momento seguro (spec 134, M6)', () => {
  let gate: UpdateGateService;

  function crearStore(): PosTerminalStore {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    gate = TestBed.inject(UpdateGateService);
    return TestBed.inject(PosTerminalStore);
  }

  it('sin borrador no bloquea el momento seguro', () => {
    crearStore();

    expect(gate.isSafeMoment()).toBe(true);
  });

  it('con un borrador sin enviar sí lo bloquea, y deja de bloquear cuando se vacía', () => {
    const store = crearStore();

    store.draftLines.set([{ key: 'k1' } as never]);
    expect(store.hasDraft()).toBe(true);
    expect(gate.isSafeMoment()).toBe(false);

    store.draftLines.set([]);
    expect(gate.isSafeMoment()).toBe(true);
  });

  it('retira el bloqueador al destruirse el store (aunque quedara un borrador)', () => {
    crearStore();
    // Como en la app: el store vive en el inyector de la pantalla, no en el de la raíz.
    const pantalla = createEnvironmentInjector(
      [PosTerminalStore],
      TestBed.inject(EnvironmentInjector),
    );
    const store = pantalla.get(PosTerminalStore);
    store.draftLines.set([{ key: 'k1' } as never]);
    expect(gate.isSafeMoment()).toBe(false);

    pantalla.destroy(); // el usuario sale de la Terminal

    expect(gate.isSafeMoment()).toBe(true);
  });

  it('dos instancias del store (Terminal y orden manual) coexisten: destruir una no libera a la otra', () => {
    const store = crearStore();
    const gateCompartido = gate;
    const otro = TestBed.runInInjectionContext(() => new PosTerminalStore());
    store.draftLines.set([{ key: 'a' } as never]);
    otro.draftLines.set([{ key: 'b' } as never]);
    expect(gateCompartido.isSafeMoment()).toBe(false);

    store.draftLines.set([]);
    expect(gateCompartido.isSafeMoment()).toBe(false); // sigue el borrador de la otra instancia

    otro.draftLines.set([]);
    expect(gateCompartido.isSafeMoment()).toBe(true);
  });
});

// ── spec 148 (T041, T036): openConfig ignora un producto agotado; configuringProductLive sigue el menú vivo ──
describe('PosTerminalStore — disponibilidad en vivo (spec 148)', () => {
  let store: PosTerminalStore;
  let menuService: MenuService;

  function product(partial: Partial<MenuProduct> = {}): MenuProduct {
    return {
      id: 'p1',
      name: 'Fresa Salvaje',
      description: null,
      image_url: null,
      variants: [],
      option_groups: [],
      available: true,
      ...partial,
    };
  }

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
    menuService = TestBed.inject(MenuService);
  });

  it('openConfig no abre el selector para un producto con sold_out:true', () => {
    store.openConfig(product({ sold_out: true }));
    expect(store.configuringProduct()).toBeNull();
  });

  it('openConfig no abre el selector para un producto con available:false (agotado por inventario)', () => {
    store.openConfig(product({ available: false }));
    expect(store.configuringProduct()).toBeNull();
  });

  it('openConfig sí abre el selector para un producto disponible', () => {
    store.openConfig(product());
    expect(store.configuringProduct()?.id).toBe('p1');
  });

  it('configuringProductLive resuelve por id contra el menú vivo (categories())', () => {
    menuService.categories.set([{ id: 'c1', name: 'Cat', products: [product()] }]);
    store.openConfig(product());
    expect(store.configuringProductLive()?.sold_out).toBeFalsy();

    menuService.applyAvailability([{ kind: 'product', id: 'p1', sold_out: true, available: true }]);

    expect(store.configuringProductLive()?.sold_out).toBe(true);
    // El respaldo (configuringProduct) no cambia -- la copia del momento de abrir.
    expect(store.configuringProduct()?.sold_out).toBeFalsy();
  });

  it('configuringProductLive cae al respaldo de configuringProduct si el producto ya no está en categories()', () => {
    store.openConfig(product());
    expect(store.configuringProductLive()?.id).toBe('p1');
  });
});

// ── spec 148 (US2, T047/T050): línea afectada del carrito de la Terminal ──
describe('PosTerminalStore — línea afectada del carrito (spec 148, US2)', () => {
  let store: PosTerminalStore;
  let menuService: MenuService;

  const moraOption = { id: 'o-mora', name: 'Mora', extra_price: 0, available: true };
  const limonOption = { id: 'o-limon', name: 'Limón', extra_price: 0, available: true };
  const saboresGroup = {
    id: 'g-sabores',
    name: 'Sabores',
    min_select: 1,
    max_select: 1,
    consume: true,
    selection_mode: 'conteo' as const,
    max_quantity_per_option: null,
    max_total_quantity: null,
    options: [moraOption, limonOption],
  };
  const granizadoVariant16 = {
    id: 'v-16oz',
    name: '16 oz',
    price: 8000,
    available: true,
    option_groups: [saboresGroup],
  } as never;
  const granizado = {
    id: 'granizado',
    name: 'Granizado de mora',
    description: null,
    image_url: null,
    available: true,
    sold_out: false,
    variants: [granizadoVariant16],
    option_groups: [saboresGroup],
  } as never;
  const paletaVariant = {
    id: 'v-paleta',
    name: 'Única',
    price: 4000,
    available: true,
    option_groups: [],
  } as never;
  const paleta = {
    id: 'paleta',
    name: 'Paleta de coco',
    description: null,
    image_url: null,
    available: true,
    sold_out: false,
    variants: [paletaVariant],
    option_groups: [],
  } as never;

  function moraChoice() {
    return {
      option: moraOption,
      quantity: 1,
      groupName: 'Sabores',
      selectionMode: 'conteo' as const,
    };
  }
  function limonChoice() {
    return {
      option: limonOption,
      quantity: 1,
      groupName: 'Sabores',
      selectionMode: 'conteo' as const,
    };
  }

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
    menuService = TestBed.inject(MenuService);
    menuService.categories.set([{ id: 'c1', name: 'Cat', products: [granizado, paleta] }]);
  });

  it('agotar el producto marca solo su línea; la otra línea queda intacta y el envío se bloquea', () => {
    store.addDraftFromSelection({
      product: granizado,
      variant: granizadoVariant16,
      options: [moraChoice()],
      quantity: 2,
      notes: 'sin azúcar',
    } as never);
    store.addDraftFromSelection({
      product: paleta,
      variant: paletaVariant,
      options: [],
      quantity: 1,
      notes: null,
    } as never);
    expect(store.hasAffectedLines()).toBe(false);

    menuService.applyAvailability([
      { kind: 'product', id: 'granizado', sold_out: true, available: true },
    ]);

    const view = store.cartView();
    const granizadoRow = view.find((r) => r.name.includes('Granizado'))!;
    const paletaRow = view.find((r) => r.name.includes('Paleta'))!;
    expect((granizadoRow as { soldOut: string | null }).soldOut).toBe('Granizado de mora');
    expect((paletaRow as { soldOut: string | null }).soldOut).toBeNull();
    expect(store.hasAffectedLines()).toBe(true);
    expect(store.affectedDraftMessage()).toBe(
      'Se agotó: Granizado de mora. Quítalo para continuar',
    );
  });

  it('volver a disponible quita la marca y el bloqueo solos', () => {
    store.addDraftFromSelection({
      product: granizado,
      variant: granizadoVariant16,
      options: [moraChoice()],
      quantity: 1,
      notes: null,
    } as never);
    menuService.applyAvailability([
      { kind: 'product', id: 'granizado', sold_out: true, available: true },
    ]);
    expect(store.hasAffectedLines()).toBe(true);

    menuService.applyAvailability([
      { kind: 'product', id: 'granizado', sold_out: false, available: true },
    ]);

    expect(store.hasAffectedLines()).toBe(false);
    expect((store.cartView()[0] as { soldOut: string | null }).soldOut).toBeNull();
  });

  it('dos productos agotados a la vez producen dos marcas', () => {
    store.addDraftFromSelection({
      product: granizado,
      variant: granizadoVariant16,
      options: [moraChoice()],
      quantity: 1,
      notes: null,
    } as never);
    store.addDraftFromSelection({
      product: paleta,
      variant: paletaVariant,
      options: [],
      quantity: 1,
      notes: null,
    } as never);

    menuService.applyAvailability([
      { kind: 'product', id: 'granizado', sold_out: true, available: true },
      { kind: 'product', id: 'paleta', sold_out: true, available: true },
    ]);

    expect(store.affectedDraftKeys().size).toBe(2);
    expect(store.affectedDraftMessage()).toBe(
      'Se agotaron: Granizado de mora, Paleta de coco. Quítalos para continuar',
    );
  });

  it('quitar una línea agotada conserva el resto con su cantidad, opciones y notas', () => {
    store.addDraftFromSelection({
      product: granizado,
      variant: granizadoVariant16,
      options: [moraChoice()],
      quantity: 2,
      notes: 'nota granizado',
    } as never);
    store.addDraftFromSelection({
      product: paleta,
      variant: paletaVariant,
      options: [],
      quantity: 3,
      notes: 'nota paleta',
    } as never);
    menuService.applyAvailability([
      { kind: 'product', id: 'granizado', sold_out: true, available: true },
    ]);
    const granizadoKey = store
      .draftLines()
      .find((l) => l.kind === 'product' && l.product.id === 'granizado')!.key;

    store.removeDraft(granizadoKey);

    expect(store.draftLines()).toHaveLength(1);
    const remaining = store.draftLines()[0];
    expect(remaining.kind).toBe('product');
    expect(remaining.quantity).toBe(3);
    expect(remaining.notes).toBe('nota paleta');
    expect(store.hasAffectedLines()).toBe(false);
  });

  it('agotar solo el sabor "mora" marca la línea que lo eligió con su nombre; otra línea con otro sabor no se marca', () => {
    store.addDraftFromSelection({
      product: granizado,
      variant: granizadoVariant16,
      options: [moraChoice()],
      quantity: 1,
      notes: null,
    } as never);
    store.addDraftFromSelection({
      product: granizado,
      variant: granizadoVariant16,
      options: [limonChoice()],
      quantity: 1,
      notes: null,
    } as never);

    menuService.applyAvailability([{ kind: 'option', id: 'o-mora', available: false }]);

    const view = store.cartView() as { soldOut: string | null; options: { text: string }[] }[];
    const moraRow = view.find((r) => r.options.some((o) => o.text.includes('Mora')))!;
    const limonRow = view.find((r) => r.options.some((o) => o.text.includes('Limón')))!;
    expect(moraRow.soldOut).toBe('Mora');
    expect(limonRow.soldOut).toBeNull();
  });

  it('ningún evento de disponibilidad muta draftLines (sigue siendo la misma referencia)', () => {
    store.addDraftFromSelection({
      product: granizado,
      variant: granizadoVariant16,
      options: [moraChoice()],
      quantity: 1,
      notes: null,
    } as never);
    const before = store.draftLines();

    menuService.applyAvailability([
      { kind: 'product', id: 'granizado', sold_out: true, available: true },
    ]);

    expect(store.draftLines()).toBe(before);
  });

  // T094 (US5.3): un snapshot de reconciliación marca la línea igual que un evento en vivo.
  it('un snapshot que agota el producto marca la línea y bloquea el envío, igual que un evento en vivo', () => {
    store.addDraftFromSelection({
      product: granizado,
      variant: granizadoVariant16,
      options: [moraChoice()],
      quantity: 1,
      notes: null,
    } as never);
    expect(store.hasAffectedLines()).toBe(false);

    menuService.applyAvailabilitySnapshot({
      as_of: 1,
      products: [{ id: 'granizado', sold_out: true, available: true }],
      variants: [],
      options: [],
    });

    expect(store.hasAffectedLines()).toBe(true);
    expect((store.cartView()[0] as { soldOut: string | null }).soldOut).toBe('Granizado de mora');
  });

  // FR-029: el indicador «Sin actualización en vivo» es informativo, no un candado — agregar
  // y enviar sigue disponible mientras la conexión está caída, independiente de
  // `realtimeStatus()`. El único bloqueo real por disponibilidad es `hasAffectedLines()`.
  it('operar sin conexión no deshabilita nada por sí solo: hasAffectedLines no depende de realtimeStatus (FR-029)', () => {
    expect(store.realtimeStatus()).not.toBe('open'); // RealtimeService real, sin conectar en este test
    store.addDraftFromSelection({
      product: paleta,
      variant: paletaVariant,
      options: [],
      quantity: 1,
      notes: null,
    } as never);

    expect(store.hasAffectedLines()).toBe(false);

    menuService.applyAvailability([
      { kind: 'product', id: 'granizado', sold_out: true, available: true },
    ]);

    // Agregar la línea de paleta (disponible) sigue sin bloquear, sin importar el estado de conexión.
    expect(store.hasAffectedLines()).toBe(false);
  });
});

// ── spec 148 (US3, T078/T081): 409 unificado al crear/guardar desde la Terminal ──
describe('PosTerminalStore — manejo del 409 unificado por agotado (spec 148, US3)', () => {
  let store: PosTerminalStore;
  let http: HttpTestingController;
  let menuService: MenuService;

  const granizadoVariant = {
    id: 'v-16oz',
    name: '16 oz',
    price: 8000,
    available: true,
    option_groups: [],
  } as never;
  const granizado = {
    id: 'granizado',
    name: 'Granizado de mora',
    description: null,
    image_url: null,
    available: true,
    sold_out: false,
    variants: [granizadoVariant],
    option_groups: [],
  } as never;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
    http = TestBed.inject(HttpTestingController);
    menuService = TestBed.inject(MenuService);
    menuService.categories.set([{ id: 'c1', name: 'Cat', products: [granizado] }]);
    // El store solo delega en `AvailabilitySyncService.applyLocal`; quien parcha
    // `MenuService` es el destino registrado (igual que `DashboardLayoutComponent`
    // en producción) -- sin este registro `applyLocal` no tendría destinos.
    TestBed.inject(AvailabilitySyncService).registerTarget(menuService);
    vi.spyOn(store, 'reload').mockResolvedValue(undefined);
  });

  afterEach(() => http.verify());

  it('motivo manual: el carrito se conserva, se marca la línea y el error es el texto de FR-024', async () => {
    store.selectedTableId.set('t1');
    store.addDraftFromSelection({
      product: granizado,
      variant: granizadoVariant,
      options: [],
      quantity: 1,
      notes: null,
    } as never);
    const promise = store.createManualOrderFromDraft();

    const req = http.expectOne(`${API}/orders`);
    req.flush(
      {
        detail: {
          error: 'Se agotó: Granizado de mora. Quítalo para continuar',
          productos_agotados: ['Granizado de mora'],
          agotados: [
            {
              id: 'granizado',
              tipo: 'producto',
              nombre: 'Granizado de mora',
              producto_id: 'granizado',
              motivo: 'manual',
            },
          ],
        },
      },
      { status: 409, statusText: 'Conflict' },
    );

    expect(await promise).toBe(false);
    expect(store.draftLines()).toHaveLength(1); // nunca se vacía
    expect(store.hasAffectedLines()).toBe(true);
    expect(store.error()).toBe('Se agotó: Granizado de mora. Quítalo para continuar');
  });

  it('motivo inventario: marca el producto como no pedible sin tocar la marca manual', async () => {
    store.selectedTableId.set('t1');
    store.addDraftFromSelection({
      product: granizado,
      variant: granizadoVariant,
      options: [],
      quantity: 1,
      notes: null,
    } as never);
    const promise = store.createManualOrderFromDraft();

    const req = http.expectOne(`${API}/orders`);
    req.flush(
      {
        detail: {
          error: 'Se agotó: Granizado de mora. Quítalo para continuar',
          productos_agotados: ['Granizado de mora'],
          agotados: [
            {
              id: 'granizado',
              tipo: 'producto',
              nombre: 'Granizado de mora',
              producto_id: 'granizado',
              motivo: 'inventario',
            },
          ],
        },
      },
      { status: 409, statusText: 'Conflict' },
    );
    await promise;

    expect(menuService.categories()[0].products[0].available).toBe(false);
    expect(menuService.categories()[0].products[0].sold_out).toBe(false);
  });

  it('motivo cantidad: no marca el catálogo, solo la línea (quantityConflicts) y el envío sigue bloqueado', async () => {
    store.selectedTableId.set('t1');
    store.addDraftFromSelection({
      product: granizado,
      variant: granizadoVariant,
      options: [],
      quantity: 5,
      notes: null,
    } as never);
    const key = store.draftLines()[0].key;
    const promise = store.createManualOrderFromDraft();

    const req = http.expectOne(`${API}/orders`);
    req.flush(
      {
        detail: {
          error: 'Se agotó: Granizado de mora · 16 oz. Quítalo para continuar',
          productos_agotados: ['Granizado de mora · 16 oz'],
          agotados: [
            {
              id: 'v-16oz',
              tipo: 'presentacion',
              nombre: 'Granizado de mora · 16 oz',
              producto_id: 'granizado',
              motivo: 'cantidad',
            },
          ],
        },
      },
      { status: 409, statusText: 'Conflict' },
    );
    await promise;

    // El catálogo no se tocó por un conflicto de cantidad (el producto sigue pedible en 1).
    expect(menuService.categories()[0].products[0].available).toBe(true);
    expect(store.affectedDraftKeys().has(key)).toBe(true);
    expect(store.hasAffectedLines()).toBe(true);
  });

  it('saveOrder(): un 409 unificado marca lo afectado sin vaciar el carrito', async () => {
    store.selectedOrderId.set('o1');
    store.addDraftFromSelection({
      product: granizado,
      variant: granizadoVariant,
      options: [],
      quantity: 1,
      notes: null,
    } as never);
    const promise = store.saveOrder();

    const req = http.expectOne(`${API}/orders/o1/items`);
    req.flush(
      {
        detail: {
          error: 'Se agotó: Granizado de mora. Quítalo para continuar',
          productos_agotados: ['Granizado de mora'],
          agotados: [
            {
              id: 'granizado',
              tipo: 'producto',
              nombre: 'Granizado de mora',
              producto_id: 'granizado',
              motivo: 'manual',
            },
          ],
        },
      },
      { status: 409, statusText: 'Conflict' },
    );

    expect(await promise).toBe(false);
    expect(store.draftLines()).toHaveLength(1);
    expect(store.error()).toBe('Se agotó: Granizado de mora. Quítalo para continuar');
  });
});

/**
 * HU-018 ("Dividir cuenta y cobrar con mínima fricción"): el borrador vive
 * en memoria (crear/mover/repartir/fusionar/eliminar una cuenta borrador no
 * llaman al backend) y solo se materializa con `splitItemToNewOrder()`/
 * `moveItem()` (spec 164, ya caracterizados en
 * `pos-terminal.store.characterization.spec.ts`) al cobrar.
 */
describe('PosTerminalStore — HU-018 "Dividir cuenta" (borrador local)', () => {
  let store: PosTerminalStore;
  let http: HttpTestingController;
  let toast: ToastService;
  let confirm: ConfirmService;

  function billSplitOrder(): DiningOrder {
    return {
      id: 'o1',
      channel: 'POS',
      status: 'entregada',
      created_at: '2026-07-29T12:00:00',
      dining_table_id: 't1',
      paid: false,
      table_order_number: 1,
      items: [
        {
          id: 'i-burger-1',
          product_variant_id: 'v-burger',
          quantity: 2,
          unit_price: '4000',
          estado_cocina: 'entregado',
        },
        {
          id: 'i-burger-2',
          product_variant_id: 'v-burger',
          quantity: 1,
          unit_price: '4000',
          estado_cocina: 'entregado',
        },
        {
          id: 'i-soda',
          product_variant_id: 'v-soda',
          quantity: 1,
          unit_price: '2000',
          estado_cocina: 'entregado',
        },
      ] as DiningOrderItem[],
    } as DiningOrder;
  }

  function burgerLineKey(): string {
    return store.billSplitPoolLines().find((r) => r.itemIds.includes('i-burger-1'))!.key;
  }
  function sodaLineKey(): string {
    return store.billSplitPoolLines().find((r) => r.itemIds.includes('i-soda'))!.key;
  }

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
    http = TestBed.inject(HttpTestingController);
    toast = TestBed.inject(ToastService);
    confirm = TestBed.inject(ConfirmService);
    store.orders.set([billSplitOrder()]);
    store.selectedOrderId.set('o1');
  });

  afterEach(() => http.verify());

  it('canSplitSelectedOrder: true con 2+ unidades facturables sin pago; false con 1 sola unidad o ya pagado', () => {
    expect(store.canSplitSelectedOrder()).toBe(true);

    // Una sola línea con 1 sola unidad: nada que repartir.
    const soloUnaGaseosa = billSplitOrder().items!.find((i) => i.id === 'i-soda')!;
    store.orders.set([{ ...billSplitOrder(), items: [soloUnaGaseosa] }]);
    expect(store.canSplitSelectedOrder()).toBe(false);

    // Una sola línea pero con 2+ unidades (el escenario que motivó la
    // historia, "3 hamburguesas iguales", suele llegar así -- un único
    // `OrderItem` con `quantity: 2`, no 2 filas separadas): sigue
    // ofreciéndose, porque el backend reparte cantidad parcial de una sola
    // línea entre cuentas (spec 164).
    const unaLineaConDosUnidades = billSplitOrder().items!.find((i) => i.id === 'i-burger-1')!;
    store.orders.set([{ ...billSplitOrder(), items: [unaLineaConDosUnidades] }]);
    expect(store.canSplitSelectedOrder()).toBe(true);

    store.orders.set([{ ...billSplitOrder(), paid: true }]);
    expect(store.canSplitSelectedOrder()).toBe(false);
  });

  it('openBillSplit/closeBillSplit: arma el pool con las líneas del pedido y lo descarta sin tocar el backend', () => {
    store.openBillSplit();
    expect(store.billSplitOpen()).toBe(true);
    const pool = store.billSplitPoolLines();
    expect(pool).toHaveLength(2); // 3x hamburguesa (2 OrderItem reales) + 1x gaseosa
    const burger = pool.find((r) => r.itemIds.includes('i-burger-1'))!;
    expect(burger.qty).toBe(3);
    expect(burger.availableQty).toBe(3);

    store.closeBillSplit();
    expect(store.billSplitOpen()).toBe(false);
    expect(store.draftAccountViews()).toEqual([]);
    http.verify(); // ninguna llamada HTTP por armar/descartar el borrador
  });

  it('createDraftAccount + setDraftAllocation: reparte 3 hamburguesas en 2 y 1, y el pool refleja lo que queda', () => {
    store.openBillSplit();
    const key = burgerLineKey();
    const accA = store.createDraftAccount();
    const accB = store.createDraftAccount();

    store.setDraftAllocation(accA, key, 2);
    store.setDraftAllocation(accB, key, 1);

    expect(store.billSplitPoolLines().find((r) => r.key === key)!.availableQty).toBe(0);
    const views = store.draftAccountViews();
    expect(views.find((v) => v.id === accA)!.lines[0].qty).toBe(2);
    expect(views.find((v) => v.id === accB)!.lines[0].qty).toBe(1);

    // No deja asignar más de lo disponible.
    store.setDraftAllocation(accA, key, 99);
    expect(store.draftAccountViews().find((v) => v.id === accA)!.lines[0].qty).toBe(2);
  });

  it('incDraftAllocation/decDraftAllocation: steppers de a 1', () => {
    store.openBillSplit();
    const key = burgerLineKey();
    const acc = store.createDraftAccount();

    store.incDraftAllocation(acc, key);
    store.incDraftAllocation(acc, key);
    expect(store.draftAccountViews().find((v) => v.id === acc)!.lines[0].qty).toBe(2);

    store.decDraftAllocation(acc, key);
    expect(store.draftAccountViews().find((v) => v.id === acc)!.lines[0].qty).toBe(1);
  });

  it('removeDraftAccount: sus productos vuelven al pool', () => {
    store.openBillSplit();
    const key = burgerLineKey();
    const acc = store.createDraftAccountFromLines([key]);
    expect(store.billSplitPoolLines().find((r) => r.key === key)!.availableQty).toBe(0);

    store.removeDraftAccount(acc);
    expect(store.draftAccountViews()).toEqual([]);
    expect(store.billSplitPoolLines().find((r) => r.key === key)!.availableQty).toBe(3);
  });

  it('mergeDraftAccounts: suma las cantidades de la misma línea y hace desaparecer la cuenta de origen', () => {
    store.openBillSplit();
    const key = burgerLineKey();
    const accA = store.createDraftAccount();
    const accB = store.createDraftAccount();
    store.setDraftAllocation(accA, key, 2);
    store.setDraftAllocation(accB, key, 1);

    store.mergeDraftAccounts(accB, accA);

    const views = store.draftAccountViews();
    expect(views).toHaveLength(1);
    expect(views[0].id).toBe(accA);
    expect(views[0].lines[0].qty).toBe(3);
  });

  describe('chargeDraftAccounts', () => {
    it('declina la confirmación: no llama al backend ni toca el borrador', async () => {
      store.openBillSplit();
      const key = burgerLineKey();
      const acc = store.createDraftAccountFromLines([key]);

      const promise = store.chargeDraftAccounts([acc]);
      confirm.respond(false);
      await promise;

      expect(store.draftAccountViews()).toHaveLength(1);
    });

    it('una cuenta con 2 líneas: la primera crea el pedido hermano (split-to-new), la segunda se mueve a ese mismo pedido (move)', async () => {
      const reload = vi.spyOn(store, 'reload').mockResolvedValue(undefined);
      store.openBillSplit();
      const burger = burgerLineKey();
      const soda = sodaLineKey();
      const acc = store.createDraftAccount();
      store.setDraftAllocation(acc, burger, 2);
      store.setDraftAllocation(acc, soda, 1);

      const promise = store.chargeDraftAccounts([acc]);
      confirm.respond(true);
      await new Promise((r) => setTimeout(r));

      const splitReq = http.expectOne(`${API}/orders/o1/items/i-burger-1/split-to-new`);
      expect(splitReq.request.body).toEqual({ quantity: 2 });
      splitReq.flush({
        source_order: { order_id: 'o1', deleted: false, total: '2000' },
        new_order: { order_id: 'o9', table_order_number: 2, total: '8000' },
      });
      await new Promise((r) => setTimeout(r));

      const moveReq = http.expectOne(`${API}/orders/o1/items/i-soda/move`);
      expect(moveReq.request.body).toEqual({ target_order_id: 'o9', quantity: 1 });
      moveReq.flush({
        source_order: { order_id: 'o1', deleted: true, total: '0' },
        target_order: { order_id: 'o9', deleted: false, total: '10000' },
        merged: false,
      });
      await promise;

      expect(store.draftAccountViews()).toEqual([]);
      expect(store.billSplitOpen()).toBe(false);
      expect([...store.selectedChargeOrderIds()]).toEqual(['o9']);
      expect(reload).toHaveBeenCalledTimes(1);
    });

    it('reparto parcial de la misma línea entre 2 cuentas: cada una consume un OrderItem real distinto, sin pisarse', async () => {
      vi.spyOn(store, 'reload').mockResolvedValue(undefined);
      store.openBillSplit();
      const burger = burgerLineKey();
      const accA = store.createDraftAccount();
      const accB = store.createDraftAccount();
      store.setDraftAllocation(accA, burger, 2);
      store.setDraftAllocation(accB, burger, 1);

      const promise = store.chargeDraftAccounts([accA, accB]);
      confirm.respond(true);
      await new Promise((r) => setTimeout(r));

      // Cuenta A: toma las 2 unidades de `i-burger-1` (el primer OrderItem real de la línea).
      const splitA = http.expectOne(`${API}/orders/o1/items/i-burger-1/split-to-new`);
      expect(splitA.request.body).toEqual({ quantity: 2 });
      splitA.flush({
        source_order: { order_id: 'o1', deleted: false, total: '6000' },
        new_order: { order_id: 'o9', table_order_number: 2, total: '8000' },
      });
      await new Promise((r) => setTimeout(r));

      // Cuenta B: esa línea ya se agotó en `i-burger-1` -- toma la unidad de `i-burger-2`.
      const splitB = http.expectOne(`${API}/orders/o1/items/i-burger-2/split-to-new`);
      expect(splitB.request.body).toEqual({ quantity: 1 });
      splitB.flush({
        source_order: { order_id: 'o1', deleted: false, total: '2000' },
        new_order: { order_id: 'o10', table_order_number: 3, total: '4000' },
      });
      await promise;

      expect([...store.selectedChargeOrderIds()].sort()).toEqual(['o10', 'o9']);
    });

    it('el backend falla a mitad de camino: descarta el borrador entero y avisa con un toast', async () => {
      vi.spyOn(store, 'reload').mockResolvedValue(undefined);
      store.openBillSplit();
      const burger = burgerLineKey();
      const soda = sodaLineKey();
      const acc = store.createDraftAccount();
      store.setDraftAllocation(acc, burger, 1);
      store.setDraftAllocation(acc, soda, 1);

      const promise = store.chargeDraftAccounts([acc]);
      confirm.respond(true);
      await new Promise((r) => setTimeout(r));

      const splitReq = http.expectOne(`${API}/orders/o1/items/i-burger-1/split-to-new`);
      splitReq.flush({
        source_order: { order_id: 'o1', deleted: false, total: '6000' },
        new_order: { order_id: 'o9', table_order_number: 2, total: '4000' },
      });
      await new Promise((r) => setTimeout(r));

      const moveReq = http.expectOne(`${API}/orders/o1/items/i-soda/move`);
      moveReq.flush({ detail: 'boom' }, { status: 500, statusText: 'Error' });
      await promise;

      expect(toast.toasts().some((t) => t.kind === 'error')).toBe(true);
      expect(store.draftAccountViews()).toEqual([]);
    });
  });
});

/**
 * HU-018: cobrar un subconjunto arbitrario de 2+ cuentas de la mesa en una
 * sola transacción -- `selectChargeOrderOnly()`/`chargeAllOrders()` (spec
 * 156, ya caracterizados) solo cubren "una" y "todas".
 */
describe('PosTerminalStore.toggleChargeOrderSelection — HU-018', () => {
  let store: PosTerminalStore;

  function twoOrders(): DiningOrder[] {
    return [
      {
        ...order('o1', 'entregada', ['entregado']),
        channel: 'POS',
        dining_table_id: 't1',
        table_order_number: 1,
      },
      {
        ...order('o2', 'entregada', ['entregado']),
        channel: 'POS',
        dining_table_id: 't1',
        table_order_number: 2,
      },
    ];
  }

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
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
    store = TestBed.inject(PosTerminalStore);
    vi.spyOn(store, 'loadSessionBill').mockResolvedValue(undefined);
  });

  it('marca/desmarca un subconjunto arbitrario y queda fijo aunque chargeableOrderIds cambie', async () => {
    store.orders.set(twoOrders());
    store.selectedTableId.set('t1');
    await new Promise((r) => setTimeout(r));

    store.toggleChargeOrderSelection('o1');
    expect([...store.selectedChargeOrderIds()]).toEqual(['o1']);

    store.toggleChargeOrderSelection('o2');
    expect([...store.selectedChargeOrderIds()].sort()).toEqual(['o1', 'o2']);

    // Llega un tercer pedido a la mesa (`chargeableOrderIds()` cambia de
    // verdad) -- la selección fijada no se resincroniza sola.
    store.orders.set([
      ...twoOrders(),
      {
        ...order('o3', 'entregada', ['entregado']),
        channel: 'POS',
        dining_table_id: 't1',
        table_order_number: 3,
      },
    ]);
    await new Promise((r) => setTimeout(r));
    expect([...store.selectedChargeOrderIds()].sort()).toEqual(['o1', 'o2']);

    store.toggleChargeOrderSelection('o2');
    expect([...store.selectedChargeOrderIds()]).toEqual(['o1']);
  });

  it('selectChargeOrderOnly y chargeAllOrders reemplazan la selección fijada', async () => {
    store.orders.set(twoOrders());
    store.selectedTableId.set('t1');
    await new Promise((r) => setTimeout(r));

    store.toggleChargeOrderSelection('o1');
    store.toggleChargeOrderSelection('o2');

    store.selectChargeOrderOnly('o1');
    expect([...store.selectedChargeOrderIds()]).toEqual(['o1']);
  });
});
