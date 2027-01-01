import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { QueryClient, provideTanStackQuery } from '@tanstack/angular-query-experimental';
import { environment } from '../../../../environments/environment';
import { PosTerminalStore } from './pos-terminal.store';
import { DiningOrder } from '../interfaces/dining.interface';
import { PromotionService } from '../../promotions/services/promotion.service';
import { ToastService } from '../../../shared/molecules/feedback/toast.service';
import { ConfirmService } from '../../../shared/molecules/feedback/confirm.service';

const API = environment.apiBaseUrl;

function twoOrderTable(): DiningOrder[] {
  return [
    {
      id: 'o1',
      channel: 'POS',
      status: 'entregada',
      created_at: '2026-07-29T12:00:00',
      dining_table_id: 't1',
      paid: false,
      table_order_number: 1,
      items: [
        { id: 'o1-i1', product_variant_id: 'v1', quantity: 2, unit_price: '4000', estado_cocina: 'entregado' },
        { id: 'o1-i2', product_variant_id: 'v2', quantity: 1, unit_price: '3000', estado_cocina: 'entregado' },
      ],
    } as DiningOrder,
    {
      id: 'o2',
      channel: 'POS',
      status: 'entregada',
      created_at: '2026-07-29T12:00:01',
      dining_table_id: 't1',
      paid: false,
      table_order_number: 2,
      items: [
        { id: 'o2-i1', product_variant_id: 'v3', quantity: 1, unit_price: '5000', estado_cocina: 'entregado' },
      ],
    } as DiningOrder,
  ];
}

function setUpStore() {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      PosTerminalStore,
      provideHttpClient(),
      provideHttpClientTesting(),
      provideTanStackQuery(new QueryClient()),
      {
        provide: PromotionService,
        useValue: { loadActive: () => {}, activePromotions: () => [], ready: () => false, now: () => new Date() },
      },
    ],
  });
  return {
    store: TestBed.inject(PosTerminalStore),
    http: TestBed.inject(HttpTestingController),
    toast: TestBed.inject(ToastService),
    confirm: TestBed.inject(ConfirmService),
  };
}

/**
 * Test de caracterización (CLAUDE.md: "antes de modificar un flujo sin tests,
 * crea primero un test de caracterización que fije su comportamiento actual").
 *
 * Flujo elegido: "Toma de pedido y cobro en mesa" (docs/auditoria-legado.md,
 * sección 6 — el flujo crítico más importante: módulo más grande y más
 * cambiado del repo, 70 de 82 tests fallando hoy en `modules/tables`).
 *
 * Este test NO afirma lo que el cálculo "debería" dar — fija exactamente lo
 * que `PosTerminalStore.totals()` devuelve HOY para un carrito real de dos
 * líneas: un producto con una opción "conteo" (se multiplica por la cantidad
 * de la línea, vía `unitPrice`) y una adición-topping (se suma una sola vez
 * por línea, vía `addonsTotal`, sin multiplicarse por la cantidad), más un
 * segundo producto simple sin opciones.
 */
describe('PosTerminalStore.totals() — caracterización del cálculo real del carrito (manual-order-page / terminal POS)', () => {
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
          useValue: { loadActive: () => {}, activePromotions: () => [], ready: () => false, now: () => new Date() },
        },
      ],
    });
    store = TestBed.inject(PosTerminalStore);
  });

  it('dos líneas reales (producto con opción "conteo" + adición-topping, y un producto simple) dan el total que el código calcula hoy', () => {
    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Mango Tropical', variants: [{ id: 'v1' }, { id: 'v1b' }] } as never,
      variant: { id: 'v1', price: 5000, option_groups: [] } as never,
      options: [
        {
          option: { id: 'o1', name: 'Extra grande', extra_price: 1000 } as never,
          quantity: 1,
          groupName: 'Tamaño',
          selectionMode: 'conteo',
        },
      ],
      toppings: [
        { topping: { id: 't1', name: 'Chocolate', unit_price: 300 } as never, quantity: 2 },
      ],
      quantity: 2,
      notes: null,
    });

    store.addDraftFromSelection({
      product: { id: 'p2', name: 'Agua Panela', variants: [{ id: 'v2' }] } as never,
      variant: { id: 'v2', price: 3000, option_groups: [] } as never,
      options: [],
      quantity: 1,
      notes: null,
    });

    expect(store.draftLines().length).toBe(2);

    const [line1, line2] = store.cartView();
    // Línea 1: unitPrice = 5000 (variante) + 1000 (opción "conteo") = 6000;
    // addonsTotal = 300 × 2 (topping, una sola vez por línea) = 600;
    // subtotal = unitPrice × quantity + addonsTotal = 6000 × 2 + 600 = 12600.
    expect(line1.unitPrice).toBe(6000);
    expect(line1.addonsTotal).toBe(600);
    expect(line1.subtotal).toBe(12600);
    // Línea 2: sin opciones ni adiciones -> subtotal = 3000 × 1 = 3000.
    expect(line2.subtotal).toBe(3000);

    expect(store.subtotal()).toBe(15600);
    expect(store.totals()).toEqual({
      subtotal: 15600,
      discount: 0,
      tax: 0,
      deliveryFee: 0,
      total: 15600,
    });
  });
});

/**
 * Test de caracterización (CLAUDE.md): HU-018 ("dividir cuenta y cobrar con
 * mínima fricción") va a orquestar `splitOrder()`/`moveItem()`/
 * `splitItemToNewOrder()` para materializar un borrador de cuentas, y a
 * extender la selección de cobro (`selectChargeOrderOnly`/`chargeAllOrders`/
 * el efecto de reset del constructor) con un subconjunto arbitrario. Fija su
 * comportamiento actual (spec 164/156, sin ningún botón de UI que los
 * invoque hoy) antes de construir nada encima.
 */
describe('PosTerminalStore.splitOrder — caracterización (spec 164, US1)', () => {
  it('el cajero declina la confirmación: no llama al backend ni recarga', async () => {
    const { store, http, confirm } = setUpStore();
    const reload = vi.spyOn(store, 'reload').mockResolvedValue(undefined);

    const promise = store.splitOrder('o1');
    confirm.respond(false);
    await promise;

    http.verify();
    expect(reload).not.toHaveBeenCalled();
  });

  it('confirmado: POST /orders/{id}/split, limpia la selección de cobro y recarga', async () => {
    const { store, http, confirm } = setUpStore();
    const reload = vi.spyOn(store, 'reload').mockResolvedValue(undefined);
    store.selectedChargeOrderIds.set(new Set(['o1']));

    const promise = store.splitOrder('o1');
    confirm.respond(true);
    await Promise.resolve();

    const req = http.expectOne(`${API}/orders/o1/split`);
    expect(req.request.method).toBe('POST');
    req.flush({ original_order_id: 'o1', created_orders: [] });
    await promise;

    expect(store.selectedChargeOrderIds().size).toBe(0);
    expect(reload).toHaveBeenCalledTimes(1);
    http.verify();
  });

  it('confirmado pero el backend rechaza (409, ya cobrada): muestra el toast del backend y NO recarga', async () => {
    const { store, http, confirm, toast } = setUpStore();
    const reload = vi.spyOn(store, 'reload').mockResolvedValue(undefined);

    const promise = store.splitOrder('o1');
    confirm.respond(true);
    await Promise.resolve();

    http
      .expectOne(`${API}/orders/o1/split`)
      .flush({ detail: 'La orden ya fue cobrada; no se puede dividir.' }, { status: 409, statusText: 'Conflict' });
    await promise;

    expect(
      toast.toasts().some((t) => t.kind === 'error' && t.text === 'La orden ya fue cobrada; no se puede dividir.'),
    ).toBe(true);
    expect(reload).not.toHaveBeenCalled();
  });
});

describe('PosTerminalStore.moveItem — caracterización (spec 164, US2)', () => {
  it('sin confirmación previa: POST directo con target_order_id y quantity, limpia selección y recarga', async () => {
    const { store, http } = setUpStore();
    const reload = vi.spyOn(store, 'reload').mockResolvedValue(undefined);
    store.selectedChargeOrderIds.set(new Set(['o1']));

    const promise = store.moveItem('o1', 'o1-i1', 'o2', 1);

    const req = http.expectOne(`${API}/orders/o1/items/o1-i1/move`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ target_order_id: 'o2', quantity: 1 });
    req.flush({
      source_order: { order_id: 'o1', deleted: false, total: '4000' },
      target_order: { order_id: 'o2', deleted: false, total: '9000' },
      merged: false,
    });
    await promise;

    expect(store.selectedChargeOrderIds().size).toBe(0);
    expect(reload).toHaveBeenCalledTimes(1);
    http.verify();
  });

  it('quantity omitida: no manda la propiedad (mueve la línea completa)', async () => {
    const { store, http } = setUpStore();
    vi.spyOn(store, 'reload').mockResolvedValue(undefined);

    const promise = store.moveItem('o1', 'o1-i1', 'o2');
    const req = http.expectOne(`${API}/orders/o1/items/o1-i1/move`);
    expect(req.request.body.quantity).toBeUndefined();
    req.flush({
      source_order: { order_id: 'o1', deleted: true, total: '0' },
      target_order: { order_id: 'o2', deleted: false, total: '9000' },
      merged: false,
    });
    await promise;
  });

  it('el backend falla: muestra el toast genérico y NO recarga', async () => {
    const { store, http, toast } = setUpStore();
    const reload = vi.spyOn(store, 'reload').mockResolvedValue(undefined);

    const promise = store.moveItem('o1', 'o1-i1', 'o2', 1);
    http.expectOne(`${API}/orders/o1/items/o1-i1/move`).flush(
      { detail: 'Item not found' },
      { status: 404, statusText: 'Not Found' },
    );
    await promise;

    expect(toast.toasts().some((t) => t.kind === 'error' && t.text === 'Item not found')).toBe(true);
    expect(reload).not.toHaveBeenCalled();
  });
});

describe('PosTerminalStore.splitItemToNewOrder — caracterización (spec 164, US3)', () => {
  it('sin confirmación previa: POST /orders/{id}/items/{itemId}/split-to-new, limpia selección y recarga', async () => {
    const { store, http } = setUpStore();
    const reload = vi.spyOn(store, 'reload').mockResolvedValue(undefined);
    store.selectedChargeOrderIds.set(new Set(['o1']));

    const promise = store.splitItemToNewOrder('o1', 'o1-i2', 1);
    const req = http.expectOne(`${API}/orders/o1/items/o1-i2/split-to-new`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ quantity: 1 });
    req.flush({
      source_order: { order_id: 'o1', deleted: false, total: '8000' },
      new_order: { order_id: 'o3', table_order_number: 3, total: '3000' },
    });
    await promise;

    expect(store.selectedChargeOrderIds().size).toBe(0);
    expect(reload).toHaveBeenCalledTimes(1);
    http.verify();
  });
});

describe('PosTerminalStore — selección de cobro de la mesa (spec 156), caracterización previa a HU-018', () => {
  it('selectChargeOrderOnly acota a un único pedido cobrable y es no-op sobre uno ya pagado', async () => {
    const { store } = setUpStore();
    vi.spyOn(store, 'loadSessionBill').mockResolvedValue(undefined);
    store.orders.set(twoOrderTable());
    store.selectedTableId.set('t1');
    // El efecto del constructor que resincroniza `selectedChargeOrderIds`
    // (spec 156) corre async, no en el mismo tick que el `set()` de arriba.
    await new Promise((r) => setTimeout(r));

    // Por defecto (sin pedido "visto" aún), el efecto del constructor deja
    // seleccionados todos los pedidos cobrables de la mesa.
    expect([...store.selectedChargeOrderIds()].sort()).toEqual(['o1', 'o2']);

    store.selectChargeOrderOnly('o2');
    expect([...store.selectedChargeOrderIds()]).toEqual(['o2']);

    // 'o9' no es un pedido cobrable de esta mesa: no toca la selección.
    store.selectChargeOrderOnly('o9');
    expect([...store.selectedChargeOrderIds()]).toEqual(['o2']);
  });

  it('chargeAllOrders selecciona TODOS los pedidos cobrables de la mesa', async () => {
    const { store } = setUpStore();
    vi.spyOn(store, 'loadSessionBill').mockResolvedValue(undefined);
    store.orders.set(twoOrderTable());
    store.selectedTableId.set('t1');
    await new Promise((r) => setTimeout(r));

    store.selectChargeOrderOnly('o1');
    store.chargeAllOrders();
    expect([...store.selectedChargeOrderIds()].sort()).toEqual(['o1', 'o2']);
  });

  it('chargeOrderIdsParam es undefined cuando la selección cubre todos los pedidos cobrables actuales', async () => {
    const { store } = setUpStore();
    vi.spyOn(store, 'loadSessionBill').mockResolvedValue(undefined);
    store.orders.set(twoOrderTable());
    store.selectedTableId.set('t1');
    await new Promise((r) => setTimeout(r));

    expect(store.chargeOrderIdsParam()).toBeUndefined();

    store.selectChargeOrderOnly('o1');
    expect(store.chargeOrderIdsParam()).toEqual(['o1']);
  });
});
