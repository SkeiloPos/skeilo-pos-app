import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { QueryClient, provideTanStackQuery } from '@tanstack/angular-query-experimental';
import { CartItemRowComponent } from './cart-item-row.component';
import { PosTerminalStore } from '../services/pos-terminal.store';
import { PromotionService } from '../../promotions/services/promotion.service';
import { DiningOrder } from '../interfaces/dining.interface';

/** Línea de carrito mínima -- solo los campos que lee la plantilla de
 *  `app-cart-item-row` (mismo criterio que `cartView()` en
 *  `pos-terminal.store.ts`). */
function draftItem(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    kind: 'draft' as const,
    key: 'k1',
    comboId: undefined as string | undefined,
    qty: 2,
    name: 'Helado · Mediano',
    options: [],
    notes: null as string | null,
    unitPrice: 5000,
    addonsTotal: 0,
    subtotal: 10000,
    ready: true,
    kitchenStatus: null as string | null,
    pendingItemIds: [] as string[],
    promo: null,
    soldOut: null as string | null,
    ...overrides,
  };
}

function persistedItem(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    kind: 'persisted' as const,
    key: 'k2',
    comboId: undefined as string | undefined,
    itemIds: ['i1'],
    variantId: 'v1',
    modificada: false,
    qty: 1,
    name: 'Malteada',
    options: [],
    notes: null as string | null,
    unitPrice: 7000,
    addonsTotal: 0,
    subtotal: 7000,
    ready: false,
    kitchenStatus: 'pendiente' as string | null,
    promo: null,
    ...overrides,
  };
}

describe('CartItemRowComponent', () => {
  let fixture: ComponentFixture<CartItemRowComponent>;
  let store: PosTerminalStore;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [CartItemRowComponent],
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

    fixture = TestBed.createComponent(CartItemRowComponent);
    store = TestBed.inject(PosTerminalStore);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const findButton = (text: string): HTMLButtonElement | undefined =>
    Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
      (b as HTMLButtonElement).textContent?.trim().includes(text),
    ) as HTMLButtonElement | undefined;

  it('muestra nombre, variante y precio total de una línea sin personalizar', () => {
    fixture.componentRef.setInput('item', draftItem({ name: 'Helado · Mediano' }));
    fixture.detectChanges();

    const texto = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(texto).toContain('Helado');
    expect(texto).toContain('Mediano');
    expect(texto).toContain(store.fmt(10000));
  });

  it('el stepper + "Eliminar" de un borrador llaman a incDraft/decDraft/removeDraft del store', () => {
    const spyInc = vi.spyOn(store, 'incDraft').mockImplementation(() => {});
    const spyDec = vi.spyOn(store, 'decDraft').mockImplementation(() => {});
    const spyRemove = vi.spyOn(store, 'removeDraft').mockImplementation(() => {});
    fixture.componentRef.setInput('item', draftItem({ key: 'k1' }));
    fixture.detectChanges();

    findButton('Eliminar')!.click();
    expect(spyRemove).toHaveBeenCalledWith('k1');

    const stepperButtons = Array.from(
      fixture.nativeElement.querySelectorAll('button'),
    ) as HTMLButtonElement[];
    stepperButtons.find((b) => b.getAttribute('aria-label') === 'Añadir uno')?.click();
    expect(spyInc).toHaveBeenCalledWith('k1');
    stepperButtons.find((b) => b.getAttribute('aria-label') === 'Quitar uno')?.click();
    expect(spyDec).toHaveBeenCalledWith('k1');
  });

  it('"Eliminar" es un botón ghost (texto, sin relleno de color) -- no debe competir con las acciones principales', () => {
    fixture.componentRef.setInput('item', draftItem());
    fixture.detectChanges();

    const boton = findButton('Eliminar')!;
    // El botón base (`app-button`) de la directiva pButton pinta `p-button-text`
    // cuando `variant="ghost"` (ver button.component.ts: `[text]="variant === 'ghost'"`).
    expect(boton.className).toContain('p-button-text');
  });

  it('una línea persistida sin pagar y sin lista ofrece "Mover a cuenta…" y "Anular"', () => {
    store.orders.set([{ id: 'o1', paid: false } as DiningOrder]);
    store.selectedOrderId.set('o1');
    fixture.componentRef.setInput('item', persistedItem());
    fixture.componentRef.setInput('otherOrderTabs', [{ id: 'o2', label: 'Pedido 2' }]);
    fixture.detectChanges();

    expect(findButton('Mover a cuenta')).toBeTruthy();
    expect(findButton('Anular')).toBeTruthy();
  });

  it('una línea persistida de un pedido Pagado no ofrece "Mover a cuenta…" ni "Anular"', () => {
    store.orders.set([{ id: 'o1', paid: true } as DiningOrder]);
    store.selectedOrderId.set('o1');
    fixture.componentRef.setInput('item', persistedItem());
    fixture.componentRef.setInput('otherOrderTabs', [{ id: 'o2', label: 'Pedido 2' }]);
    fixture.detectChanges();

    expect(findButton('Mover a cuenta')).toBeUndefined();
    expect(findButton('Anular')).toBeUndefined();
  });

  it('"Anular" llama a store.voidPersistedItem con el primer itemId de la línea', () => {
    const spy = vi.spyOn(store, 'voidPersistedItem').mockImplementation(async () => {});
    store.orders.set([{ id: 'o1', paid: false } as DiningOrder]);
    store.selectedOrderId.set('o1');
    fixture.componentRef.setInput('item', persistedItem({ itemIds: ['i9'] }));
    fixture.detectChanges();

    findButton('Anular')!.click();
    expect(spy).toHaveBeenCalledWith('i9');
  });

  it('"Mover a cuenta…" emite toggleMove (el picker lo decide el padre, estado exclusivo entre filas)', () => {
    store.orders.set([{ id: 'o1', paid: false } as DiningOrder]);
    store.selectedOrderId.set('o1');
    fixture.componentRef.setInput('item', persistedItem());
    fixture.componentRef.setInput('otherOrderTabs', [{ id: 'o2', label: 'Pedido 2' }]);
    let emitted = false;
    fixture.componentInstance.toggleMove.subscribe(() => (emitted = true));
    fixture.detectChanges();

    findButton('Mover a cuenta')!.click();
    expect(emitted).toBe(true);
  });

  it('el estado de preparación usa severidad fija "secondary" (a pedido del usuario: no debe competir visualmente con los estados reales de la orden)', () => {
    store.orders.set([{ id: 'o1', paid: false } as DiningOrder]);
    store.selectedOrderId.set('o1');
    fixture.componentRef.setInput('item', persistedItem({ kitchenStatus: 'entregado' }));
    fixture.detectChanges();

    const tag = (fixture.nativeElement as HTMLElement).querySelector('.p-tag');
    expect(tag?.classList.contains('p-tag-secondary')).toBe(true);
  });
});
