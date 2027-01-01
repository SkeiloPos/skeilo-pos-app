import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { QueryClient, provideTanStackQuery } from '@tanstack/angular-query-experimental';
import { BillSplitDrawerComponent } from './bill-split-drawer.component';
import { PosTerminalStore } from '../services/pos-terminal.store';
import { PromotionService } from '../../promotions/services/promotion.service';
import { DiningOrder, DiningOrderItem } from '../interfaces/dining.interface';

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

describe('BillSplitDrawerComponent', () => {
  let fixture: ComponentFixture<BillSplitDrawerComponent>;
  let store: PosTerminalStore;
  let http: HttpTestingController;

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
    // A pedido del usuario: mismo formato que la línea del pedido
    // (cart-item-row.component.ts) -- insignia "3x" + precio unitario "c/u",
    // ya no el texto "3x disponibles".
    expect(text()).toContain('3x');
    expect(text()).toContain('c/u');
    expect(text()).toContain('Productos disponibles');
    // Sin ninguna cuenta creada todavía no hay destino al que asignar --
    // "Asignar" permanece oculto hasta que exista al menos una (a pedido
    // del usuario).
    expect(assignButtons()).toHaveLength(0);
  });

  it('no ofrece checkboxes ni un botón "...en cuenta nueva" en el pool -- a pedido del usuario, ya existe el picker "Asignar" para lo mismo, sin duplicar la acción', () => {
    fixture.detectChanges();

    expect(
      (fixture.nativeElement as HTMLElement).querySelectorAll('input[type="checkbox"]'),
    ).toHaveLength(0);
    expect(buttonWithText('en cuenta nueva')).toBeUndefined();
  });

  it('mover la línea completa a una cuenta existente la saca del pool y la deja en la cuenta', () => {
    const accId = store.createDraftAccount();
    fixture.detectChanges();

    const burgerKey = store.billSplitPoolLines().find((r) => r.itemIds.includes('i-burger-1'))!.key;
    store.assignAllToDraftAccount(accId, burgerKey);
    fixture.detectChanges();

    expect(store.billSplitPoolLines().find((r) => r.key === burgerKey)!.availableQty).toBe(0);
    expect(store.draftAccountViews()[0].lines[0].qty).toBe(3);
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
});
