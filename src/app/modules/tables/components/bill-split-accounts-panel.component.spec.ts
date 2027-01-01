import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { QueryClient, provideTanStackQuery } from '@tanstack/angular-query-experimental';
import { environment } from '../../../../environments/environment';
import { BillSplitAccountsPanelComponent } from './bill-split-accounts-panel.component';
import { PosTerminalStore } from '../services/pos-terminal.store';
import { PromotionService } from '../../promotions/services/promotion.service';
import { DiningOrder, DiningOrderItem } from '../interfaces/dining.interface';
import { ConfirmService } from '../../../shared/molecules/feedback/confirm.service';

const API = environment.apiBaseUrl;

/**
 * HU-018 ("Dividir cuenta"): lista de cuentas borrador, relocada aquí
 * (columna derecha) desde `bill-split-drawer.component.ts` (columna
 * izquierda, solo pool + picker "Asignar") -- a pedido del usuario, para no
 * repetir la misma información de cuentas en ambas columnas a la vez. Un
 * solo botón separa TODAS las cuentas en sus propios pedidos de una vez
 * (sin checkbox de selección ni botón por tarjeta) -- separar no es cobrar,
 * de ahí el copy ("Separar cuenta(s)", nunca "cobrar"). Mismo pedido fijo
 * que `bill-split-drawer.component.spec.ts` y `pos-terminal.store.spec.ts`
 * ("HU-018 'Dividir cuenta' (borrador local)").
 */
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

describe('BillSplitAccountsPanelComponent', () => {
  let fixture: ComponentFixture<BillSplitAccountsPanelComponent>;
  let store: PosTerminalStore;
  let http: HttpTestingController;
  let confirm: ConfirmService;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [BillSplitAccountsPanelComponent],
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

    fixture = TestBed.createComponent(BillSplitAccountsPanelComponent);
    store = TestBed.inject(PosTerminalStore);
    http = TestBed.inject(HttpTestingController);
    confirm = TestBed.inject(ConfirmService);
    vi.spyOn(store, 'reload').mockResolvedValue(undefined);

    store.orders.set([billSplitOrder()]);
    store.selectedOrderId.set('o1');
    store.openBillSplit();
  });

  afterEach(() => http.verify());

  const buttons = (): HTMLButtonElement[] =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button'));
  const buttonWithText = (label: string): HTMLButtonElement | undefined =>
    buttons().find((b) => b.textContent?.includes(label));

  it('bajar la cantidad asignada con el stepper devuelve unidades al pool, que vuelven a ofrecerse para mover', () => {
    const accId = store.createDraftAccount();
    const burgerKey = store.billSplitPoolLines().find((r) => r.itemIds.includes('i-burger-1'))!.key;
    store.assignAllToDraftAccount(accId, burgerKey);
    fixture.detectChanges();

    const minusButtons = buttons().filter((b) => b.textContent?.trim() === '−');
    expect(minusButtons.length).toBeGreaterThan(0);
    minusButtons[0].click();
    fixture.detectChanges();

    expect(store.billSplitPoolLines().find((r) => r.key === burgerKey)!.availableQty).toBe(1);
    expect(store.draftAccountViews()[0].lines[0].qty).toBe(2);
  });

  it('"Unir con" fusiona dos cuentas borrador en una sola', () => {
    store.createDraftAccountFromLines([
      store.billSplitPoolLines().find((r) => r.itemIds.includes('i-burger-1'))!.key,
    ]);
    const accB = store.createDraftAccountFromLines([
      store.billSplitPoolLines().find((r) => r.itemIds.includes('i-soda'))!.key,
    ]);
    fixture.detectChanges();

    // El botón "Cuenta B" vive en la tarjeta de Cuenta A ("Unir con: Cuenta
    // B") -- fusiona A DENTRO de B, así que la sobreviviente es Cuenta B.
    buttonWithText('Cuenta B')?.click();
    fixture.detectChanges();

    expect(store.draftAccountViews()).toHaveLength(1);
    expect(store.draftAccountViews()[0].id).toBe(accB);
    expect(store.draftAccountViews()[0].lines).toHaveLength(2);
  });

  it('eliminar una cuenta borrador devuelve sus productos al pool', () => {
    const burgerKey = store.billSplitPoolLines().find((r) => r.itemIds.includes('i-burger-1'))!.key;
    store.createDraftAccountFromLines([burgerKey]);
    fixture.detectChanges();
    expect(store.billSplitPoolLines().find((r) => r.key === burgerKey)!.availableQty).toBe(0);

    const removeBtn = (fixture.nativeElement as HTMLElement).querySelector(
      '[aria-label="Eliminar cuenta"]',
    ) as HTMLButtonElement | null;
    expect(removeBtn).toBeTruthy();
    removeBtn!.click();
    fixture.detectChanges();

    expect(store.draftAccountViews()).toHaveLength(0);
    expect(store.billSplitPoolLines().find((r) => r.key === burgerKey)!.availableQty).toBe(3);
  });

  it('"Separar cuenta" confirma, materializa la cuenta por HTTP (2 ítems reales + la gaseosa) y la cierra al terminar -- sin cobrar nada todavía', async () => {
    const burgerKey = store.billSplitPoolLines().find((r) => r.itemIds.includes('i-burger-1'))!.key;
    const sodaKey = store.billSplitPoolLines().find((r) => r.itemIds.includes('i-soda'))!.key;
    // Las 3 hamburguesas a una sola cuenta reparten sobre 2 `OrderItem`
    // reales (i-burger-1 qty2 + i-burger-2 qty1) -- split-to-new abre la
    // cuenta con el primero, y los siguientes (i-burger-2, luego la gaseosa)
    // se mueven a ese mismo pedido recién creado.
    store.createDraftAccountFromLines([burgerKey, sodaKey]);
    fixture.detectChanges();

    // Una sola cuenta -> botón en singular, sin selección previa (a pedido
    // del usuario: el botón único siempre actúa sobre todas las cuentas).
    expect(buttonWithText('Separar cuenta')).toBeTruthy();
    buttonWithText('Separar cuenta')?.click();
    confirm.respond(true);
    await new Promise((r) => setTimeout(r));

    const splitReq = http.expectOne(`${API}/orders/o1/items/i-burger-1/split-to-new`);
    expect(splitReq.request.body).toEqual({ quantity: 2 });
    splitReq.flush({
      source_order: { order_id: 'o1', deleted: false, total: '6000' },
      new_order: { order_id: 'o9', table_order_number: 2, total: '8000' },
    });
    await new Promise((r) => setTimeout(r));

    const moveBurger2Req = http.expectOne(`${API}/orders/o1/items/i-burger-2/move`);
    expect(moveBurger2Req.request.body).toEqual({ target_order_id: 'o9', quantity: 1 });
    moveBurger2Req.flush({
      source_order: { order_id: 'o1', deleted: false, total: '2000' },
      target_order: { order_id: 'o9', deleted: false, total: '12000' },
      merged: false,
    });
    await new Promise((r) => setTimeout(r));

    const moveSodaReq = http.expectOne(`${API}/orders/o1/items/i-soda/move`);
    expect(moveSodaReq.request.body).toEqual({ target_order_id: 'o9', quantity: 1 });
    moveSodaReq.flush({
      source_order: { order_id: 'o1', deleted: true, total: '0' },
      target_order: { order_id: 'o9', deleted: false, total: '14000' },
      merged: false,
    });
    await new Promise((r) => setTimeout(r));
    fixture.detectChanges();

    expect(store.draftAccountViews()).toHaveLength(0);
    expect(store.billSplitOpen()).toBe(false);
    expect([...store.selectedChargeOrderIds()]).toEqual(['o9']);
  });

  it('con 2 cuentas ya creadas, el botón único dice "Separar en 2 pedidos" y las separa ambas de una vez, sin selección previa', async () => {
    const burgerKey = store.billSplitPoolLines().find((r) => r.itemIds.includes('i-burger-1'))!.key;
    const sodaKey = store.billSplitPoolLines().find((r) => r.itemIds.includes('i-soda'))!.key;
    store.createDraftAccountFromLines([burgerKey]);
    store.createDraftAccountFromLines([sodaKey]);
    fixture.detectChanges();

    // A pedido del usuario: ya no hace falta marcar nada -- el botón único
    // siempre actúa sobre TODAS las cuentas borrador existentes.
    const separateBtn = buttonWithText('Separar en 2 pedidos');
    expect(separateBtn).toBeTruthy();
    separateBtn!.click();
    confirm.respond(true);
    await new Promise((r) => setTimeout(r));

    // Cuenta A (3 hamburguesas -> 2 `OrderItem` reales): abre con
    // split-to-new y termina de completarse con un move al mismo pedido.
    const splitReq = http.expectOne(`${API}/orders/o1/items/i-burger-1/split-to-new`);
    splitReq.flush({
      source_order: { order_id: 'o1', deleted: false, total: '6000' },
      new_order: { order_id: 'o9', table_order_number: 2, total: '8000' },
    });
    await new Promise((r) => setTimeout(r));

    const moveReq = http.expectOne(`${API}/orders/o1/items/i-burger-2/move`);
    moveReq.flush({
      source_order: { order_id: 'o1', deleted: false, total: '2000' },
      target_order: { order_id: 'o9', deleted: false, total: '12000' },
      merged: false,
    });
    await new Promise((r) => setTimeout(r));

    // Cuenta B (la gaseosa): su propio pedido hermano nuevo.
    const splitReq2 = http.expectOne(`${API}/orders/o1/items/i-soda/split-to-new`);
    splitReq2.flush({
      source_order: { order_id: 'o1', deleted: true, total: '0' },
      new_order: { order_id: 'o10', table_order_number: 3, total: '2000' },
    });
    await new Promise((r) => setTimeout(r));
    fixture.detectChanges();

    expect(store.draftAccountViews()).toHaveLength(0);
    expect([...store.selectedChargeOrderIds()].sort()).toEqual(['o10', 'o9']);
  });
});
