import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { QueryClient, provideTanStackQuery } from '@tanstack/angular-query-experimental';
import { PosTerminalStore } from './pos-terminal.store';
import { PromotionService } from '../../promotions/services/promotion.service';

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
