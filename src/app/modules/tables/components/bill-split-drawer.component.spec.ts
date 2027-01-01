import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { QueryClient, provideTanStackQuery } from '@tanstack/angular-query-experimental';
import { environment } from '../../../../environments/environment';
import { BillSplitDrawerComponent } from './bill-split-drawer.component';
import { PosTerminalStore } from '../services/pos-terminal.store';
import { PromotionService } from '../../promotions/services/promotion.service';
import { DiningOrder, DiningOrderItem } from '../interfaces/dining.interface';
import { ConfirmService } from '../../../shared/molecules/feedback/confirm.service';

const API = environment.apiBaseUrl;

/**
 * HU-018 ("Dividir cuenta"): UI del borrador local -- mismo pedido fijo que
 * ya caracteriza `pos-terminal.store.spec.ts` ("HU-018 'Dividir cuenta'
 * (borrador local)"): 3 hamburguesas iguales repartidas en 2 `OrderItem`
 * reales (2 + 1) y 1 gaseosa, para poder probar el reparto de cantidades de
 * una línea repetida también desde la plantilla (picker "Asignar" + stepper
 * de cada cuenta), no solo desde el store directamente.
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
      { id: 'i-burger-1', product_variant_id: 'v-burger', quantity: 2, unit_price: '4000', estado_cocina: 'entregado' },
      { id: 'i-burger-2', product_variant_id: 'v-burger', quantity: 1, unit_price: '4000', estado_cocina: 'entregado' },
      { id: 'i-soda', product_variant_id: 'v-soda', quantity: 1, unit_price: '2000', estado_cocina: 'entregado' },
    ] as DiningOrderItem[],
  } as DiningOrder;
}

describe('BillSplitDrawerComponent', () => {
  let fixture: ComponentFixture<BillSplitDrawerComponent>;
  let store: PosTerminalStore;
  let http: HttpTestingController;
  let confirm: ConfirmService;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [BillSplitDrawerComponent],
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

    fixture = TestBed.createComponent(BillSplitDrawerComponent);
    store = TestBed.inject(PosTerminalStore);
    http = TestBed.inject(HttpTestingController);
    confirm = TestBed.inject(ConfirmService);
    vi.spyOn(store, 'reload').mockResolvedValue(undefined);

    store.orders.set([billSplitOrder()]);
    store.selectedOrderId.set('o1');
    store.openBillSplit();
  });

  afterEach(() => http.verify());

  const text = (): string => (fixture.nativeElement as HTMLElement).textContent ?? '';
  const buttons = (): HTMLButtonElement[] =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button'));
  const buttonWithText = (label: string): HTMLButtonElement | undefined =>
    buttons().find((b) => b.textContent?.includes(label));
  const checkboxes = (): HTMLInputElement[] =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('input[type="checkbox"]'));
  const assignButtons = (): HTMLButtonElement[] =>
    buttons().filter((b) => b.textContent?.includes('Asignar'));
  const selectEl = (): HTMLSelectElement | null =>
    (fixture.nativeElement as HTMLElement).querySelector('select');
  // PrimeNG InputNumber: el <input> interno no lleva type="number" (usa
  // pInputText con formato propio), pero sí role="spinbutton".
  const numberInput = (): HTMLInputElement | null =>
    (fixture.nativeElement as HTMLElement).querySelector('input[role="spinbutton"]');

  it('arma el pool con la línea repetida agrupada (3 hamburguesas) y la gaseosa, sin cuentas todavía', () => {
    fixture.detectChanges();

    // Sin catálogo de menú cargado en este test, el nombre resuelve al
    // fallback genérico "Producto" (persistedItemsView()) -- lo que importa
    // acá es que las 2 hamburguesas reales (i-burger-1 + i-burger-2) se
    // agrupan en una sola fila de pool con cantidad 3.
    expect(text()).toContain('3x disponibles');
    expect(text()).toContain('Productos disponibles');
    // La sección "Cuentas" siempre se muestra (único lugar para "+ Nueva
    // cuenta"), aunque todavía no haya ninguna.
    expect(text()).toContain('Cuentas (0)');
    expect(text()).toContain('Todavía no hay ninguna cuenta');
    expect(buttonWithText('Nueva cuenta')).toBeTruthy();
    // Sin ninguna cuenta creada todavía no hay destino al que asignar --
    // "Asignar" permanece oculto hasta que exista al menos una (a pedido
    // del usuario).
    expect(assignButtons()).toHaveLength(0);
  });

  it('seleccionar 2 productos del pool y crear una cuenta los agrupa en una sola cuenta nueva', () => {
    fixture.detectChanges();
    checkboxes()[0].click();
    fixture.detectChanges();
    checkboxes()[1].click();
    fixture.detectChanges();

    buttonWithText('en cuenta nueva')?.click();
    fixture.detectChanges();

    expect(store.draftAccountViews()).toHaveLength(1);
    expect(store.draftAccountViews()[0].lines).toHaveLength(2);
    expect(text()).toContain('Cuenta A');
  });

  it('mover la línea completa a una cuenta existente la saca del pool y la deja en la cuenta', () => {
    const accId = store.createDraftAccount();
    fixture.detectChanges();

    const burgerKey = store.billSplitPoolLines().find((r) => r.itemIds.includes('i-burger-1'))!.key;
    store.assignAllToDraftAccount(accId, burgerKey);
    fixture.detectChanges();

    expect(store.billSplitPoolLines().find((r) => r.key === burgerKey)!.availableQty).toBe(0);
    expect(store.draftAccountViews()[0].lines[0].qty).toBe(3);
    expect(text()).toContain('Cuenta A');
    // Una vez en 0 disponibles, la hamburguesa ya no aparece en el pool --
    // solo queda la gaseosa con su propio botón "Asignar".
    expect(assignButtons()).toHaveLength(1);
  });

  it('el picker "Asignar" ofrece las cuentas existentes como destino por defecto, no solo "+ Nueva cuenta"', () => {
    const existing = store.createDraftAccount();
    fixture.detectChanges();

    assignButtons()[0].click(); // hamburguesa (3 disponibles)
    fixture.detectChanges();

    expect(selectEl()!.value).toBe(existing);
    buttonWithText('Confirmar')?.click();
    fixture.detectChanges();

    expect(store.draftAccountViews()).toHaveLength(1);
    expect(store.draftAccountViews()[0].id).toBe(existing);
    expect(store.draftAccountViews()[0].lines[0].qty).toBe(3);
  });

  it('el picker "Asignar" reparte una cantidad parcial a una cuenta nueva, dejando el resto en el pool', () => {
    // "Asignar" exige al menos una cuenta para aparecer (a pedido del
    // usuario) -- se crea una primero y se cambia el destino del picker a
    // "+ Nueva cuenta" para repartir a una SEGUNDA cuenta.
    store.createDraftAccount();
    fixture.detectChanges();

    assignButtons()[0].click(); // hamburguesa (3 disponibles)
    fixture.detectChanges();

    selectEl()!.value = '__new__';
    selectEl()!.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(selectEl()!.value).toBe('__new__');

    // PrimeNG InputNumber solo sincroniza su modelo con el valor tecleado
    // al perder foco (onInputBlur), no en cada "input" -- simula teclear y
    // salir del campo.
    const qtyInput = numberInput()!;
    qtyInput.value = '2';
    qtyInput.dispatchEvent(new Event('blur'));
    fixture.detectChanges();

    buttonWithText('Confirmar')?.click();
    fixture.detectChanges();

    expect(store.draftAccountViews()).toHaveLength(2);
    const nuevaCuenta = store.draftAccountViews().find((a) => a.lines.length > 0)!;
    expect(nuevaCuenta.lines[0].qty).toBe(2);
    const burgerKey = store.billSplitPoolLines().find((r) => r.itemIds.includes('i-burger-1'))!.key;
    expect(store.billSplitPoolLines().find((r) => r.key === burgerKey)!.availableQty).toBe(1);
  });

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

  it('"Separar y cobrar" confirma, materializa la cuenta por HTTP (2 ítems reales + la gaseosa) y la cierra al terminar', async () => {
    const burgerKey = store.billSplitPoolLines().find((r) => r.itemIds.includes('i-burger-1'))!.key;
    const sodaKey = store.billSplitPoolLines().find((r) => r.itemIds.includes('i-soda'))!.key;
    // Las 3 hamburguesas a una sola cuenta reparten sobre 2 `OrderItem`
    // reales (i-burger-1 qty2 + i-burger-2 qty1) -- split-to-new abre la
    // cuenta con el primero, y los siguientes (i-burger-2, luego la gaseosa)
    // se mueven a ese mismo pedido recién creado.
    store.createDraftAccountFromLines([burgerKey, sodaKey]);
    fixture.detectChanges();

    buttonWithText('Separar y cobrar')?.click();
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

  it('marcar 2 cuentas ya creadas muestra "Cobrar N cuentas juntas" y cobra ambas de una vez', async () => {
    const burgerKey = store.billSplitPoolLines().find((r) => r.itemIds.includes('i-burger-1'))!.key;
    const sodaKey = store.billSplitPoolLines().find((r) => r.itemIds.includes('i-soda'))!.key;
    store.createDraftAccountFromLines([burgerKey]);
    store.createDraftAccountFromLines([sodaKey]);
    fixture.detectChanges();

    expect(buttonWithText('cuentas juntas')).toBeFalsy();

    // Las casillas de cuenta son las últimas (tras las del pool, que aquí ya
    // están vacías -- las dos líneas se movieron por completo).
    const accountCheckboxes = checkboxes();
    expect(accountCheckboxes.length).toBe(2);
    accountCheckboxes[0].click();
    fixture.detectChanges();
    accountCheckboxes[1].click();
    fixture.detectChanges();

    const chargeTogetherBtn = buttonWithText('cuentas juntas');
    expect(chargeTogetherBtn).toBeTruthy();
    chargeTogetherBtn!.click();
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
