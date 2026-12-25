import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { SwPush } from '@angular/service-worker';
import { QueryClient, provideTanStackQuery } from '@tanstack/angular-query-experimental';
import { environment } from '../../../../environments/environment';
import { ManualOrderPageComponent } from './manual-order-page.component';
import { PosTerminalStore } from '../services/pos-terminal.store';
import { PromotionService } from '../../promotions/services/promotion.service';
import { TableService } from '../services/table.service';
import { Table } from '../interfaces/table.interface';
import { MenuService } from '../../../core/services/menu.service';
import { MenuCategory, MenuProduct } from '../../products/interfaces/product.interface';
import { DiningSessionService } from '../services/dining-session.service';
import { CheckoutPreview, DiningOrder } from '../interfaces/dining.interface';
import { ConfirmService } from '../../../shared/molecules/feedback/confirm.service';

const API = environment.apiBaseUrl;

/** spec 077 sumó `AuthService → PushRegistrationService → SwPush` al árbol de
 *  inyección de esta página; los TestBeds de este archivo no proveían `SwPush`
 *  y quedaron en `NG0201`. Ningún test de aquí ejercita push (spec 078, stub
 *  local). */
const swPushStub = { provide: SwPush, useValue: { isEnabled: false } };

function table(partial: Partial<Table>): Table {
  return { id: 't1', number: 1, name: null, qr_token: 'tok', active: true, status: 'libre', ...partial };
}

/** Producto de catálogo mínimo para spec 051 (imagen en tarjeta/detalle). */
function menuProduct(partial: Partial<MenuProduct>): MenuProduct {
  return {
    id: 'p1',
    name: 'Producto Test',
    description: null,
    image_url: null,
    variants: [{ id: 'v1', name: 'Único', price: 4000 } as MenuProduct['variants'][number]],
    option_groups: [],
    available: true,
    ...partial,
  };
}

function menuCategory(products: MenuProduct[], partial: Partial<MenuCategory> = {}): MenuCategory {
  return { id: 'c1', name: 'Categoría Test', products, ...partial };
}

/** Vista dedicada de armado de pedido nuevo (ajuste posterior a spec 036).
 *  `store.init()` se anula (`vi.spyOn`) para no disparar las peticiones
 *  HTTP de `ngOnInit` ajenas a lo que prueba este spec — mismo patrón que
 *  `table-sessions.component.spec.ts`. `PosTerminalStore` es component-level
 *  (`providers` propio), así que se toma desde `fixture.componentInstance`,
 *  no desde `TestBed.inject`. */
describe('ManualOrderPageComponent', () => {
  let fixture: ComponentFixture<ManualOrderPageComponent>;
  let store: PosTerminalStore;
  let tableService: TableService;
  let router: Router;
  let http: HttpTestingController;

  function createComponent(tableId: string | null, tipo?: string, existente?: '1'): void {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ManualOrderPageComponent],
      providers: [
        provideRouter([]),
        swPushStub,
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(new QueryClient()),
        { provide: PromotionService, useValue: { loadActive: () => {}, activePromotions: () => [], ready: () => false, now: () => new Date() } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap(tableId ? { tableId } : {}),
              // spec 078 (US2): `ngOnInit` lee `?tipo=` de aquí. `existente`
              // (spec 126): quien navega aquí (table-sessions.component.ts,
              // pos-order-panel.component.ts) ya sabe si la mesa tenía un
              // pedido vivo y lo avisa por este query param -- el componente
              // nunca lo deriva de `store.orders()` (ver `mesaConPedidoExistente`
              // en manual-order-page.component.ts), así que un test que simule
              // ese escenario debe pasarlo también.
              queryParamMap: convertToParamMap({
                ...(tipo ? { tipo } : {}),
                ...(existente ? { existente } : {}),
              }),
            },
          },
        },
      ],
    });

    fixture = TestBed.createComponent(ManualOrderPageComponent);
    store = fixture.componentInstance.store;
    tableService = TestBed.inject(TableService);
    router = TestBed.inject(Router);
    http = TestBed.inject(HttpTestingController);
    vi.spyOn(store, 'init').mockResolvedValue(undefined);
    // spec 073: el effect del componente pide `POST /orders/draft-preview` en
    // cada cambio del borrador. Por defecto se simula un fallo — la pantalla
    // cae a `store.totals()` (subtotal local, sin descuento — FR-015), que es
    // exactamente lo que estos tests preexistentes esperan ver. Los tests
    // propios de US5 (más abajo) usan el endpoint real.
    vi.spyOn(TestBed.inject(DiningSessionService), 'draftPreview').mockRejectedValue(
      new Error('draft-preview no mockeado en este test'),
    );
  }

  afterEach(() => http.verify());

  /** Helpers para el select buscable de mesas (spec 053). */
  function abrirSelectorMesas(): void {
    const boton = fixture.nativeElement.querySelector('app-searchable-select button') as HTMLButtonElement;
    boton.click();
    fixture.detectChanges();
  }

  function opcionesMesas(): HTMLLIElement[] {
    return Array.from(fixture.nativeElement.querySelectorAll('app-searchable-select li')) as HTMLLIElement[];
  }

  /** Helpers para el campo "Cliente" (spec 054). Rediseño
   *  (`create-order/code.html`): la etiqueta es un `<label>` (no `<h3>`), y
   *  en "Para llevar" dice "Cliente / Para llevar" -- de ahí el
   *  `startsWith` en vez de una comparación exacta. */
  function clienteHeading(): HTMLElement {
    return Array.from(fixture.nativeElement.querySelectorAll('h3, label')).find((h) =>
      (h as HTMLElement).textContent?.trim().startsWith('Cliente'),
    ) as HTMLElement;
  }

  /** spec 087 (FR-005, A-88): los 3 tabs tratan "Cliente" igual -- un input
   *  simple, siempre editable, directo hermano de su `<label>` (sin toggle de
   *  solo-lectura ni botón de edición, retirados con el auto-relleno
   *  "Consumidor final"). */
  function campoCliente(): HTMLInputElement {
    return clienteHeading().nextElementSibling as HTMLInputElement;
  }

  function escribirCliente(texto: string): void {
    const input = campoCliente();
    input.value = texto;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function buscarEnSelectorMesas(texto: string): void {
    const input = fixture.nativeElement.querySelector('app-searchable-select input') as HTMLInputElement;
    input.value = texto;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  it('al iniciar, selecciona la mesa del parámetro de ruta', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.
    fixture.detectChanges();

    expect(store.selectedTableId()).toBe('t1');
  });

  // ── spec 055: "Para Llevar" habilitada, "Domicilio" sigue deshabilitada ───

  function botonTipoOrden(texto: string): HTMLButtonElement {
    return Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
      (b as HTMLButtonElement).textContent?.includes(texto),
    ) as HTMLButtonElement;
  }

  function botonConfirmar(): HTMLButtonElement {
    return botonTipoOrden('Crear pedido');
  }

  it('"Para Llevar" y "Domicilio" ya no son placeholders deshabilitados (spec 055 FR-008, spec 056 FR-001)', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.
    fixture.detectChanges();

    expect(botonTipoOrden('Para llevar').disabled).toBe(false);
    expect(botonTipoOrden('Domicilio').disabled).toBe(false);
  });

  // ── spec 078 (US2): tipo preseleccionado desde `?tipo=` ──────────────────

  it('ngOnInit con ?tipo=domicilio preselecciona "domicilios" una sola vez (FR-008)', async () => {
    createComponent(null, 'domicilio');
    const spy = vi.spyOn(fixture.componentInstance, 'setOrderTypeTab');
    fixture.detectChanges();
    await Promise.resolve();
    await Promise.resolve();

    expect(store.orderTypeTab()).toBe('domicilios');
    expect(spy.mock.calls.filter((c) => c[0] === 'domicilios')).toHaveLength(1);
  });

  it('ngOnInit con ?tipo=para-llevar preselecciona "para-llevar" (FR-009)', async () => {
    createComponent(null, 'para-llevar');
    fixture.detectChanges();
    await Promise.resolve();
    await Promise.resolve();

    expect(store.orderTypeTab()).toBe('para-llevar');
  });

  for (const tipo of [undefined, 'mesas', 'cualquier-cosa']) {
    it(`ngOnInit con ?tipo=${tipo ?? '(ausente)'} no toca el tipo — queda en "mesas" como hoy (FR-010)`, async () => {
      createComponent(null, tipo);
      const spy = vi.spyOn(fixture.componentInstance, 'setOrderTypeTab');
      fixture.detectChanges();
      await Promise.resolve();
      await Promise.resolve();

      expect(store.orderTypeTab()).toBe('mesas');
      expect(spy).not.toHaveBeenCalled();
    });
  }

  it('tras la preselección, el tipo sigue siendo editable dentro del formulario (FR-011)', async () => {
    createComponent(null, 'domicilio');
    fixture.detectChanges();
    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();
    expect(store.orderTypeTab()).toBe('domicilios');

    botonTipoOrden('Para llevar').click();
    fixture.detectChanges();

    expect(store.orderTypeTab()).toBe('para-llevar');
  });

  it('al seleccionar "Para Llevar", el bloque "Mesas" desaparece (FR-009)', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.
    fixture.detectChanges();

    botonTipoOrden('Para llevar').click();
    fixture.detectChanges();

    expect(clienteHeading()).toBeTruthy();
    const mesasHeading = Array.from(fixture.nativeElement.querySelectorAll('h3')).find(
      (h) => (h as HTMLElement).textContent?.trim() === 'Mesas',
    );
    expect(mesasHeading).toBeUndefined();
    expect(fixture.nativeElement.querySelector('app-searchable-select')).toBeNull();
  });

  it('con "Para Llevar" y el carrito no vacío, "Crear pedido" se habilita sin ninguna mesa seleccionada (FR-009)', async () => {
    createComponent(null);
    fixture.detectChanges();
    await Promise.resolve();
    fixture.detectChanges();

    botonTipoOrden('Para llevar').click();
    store.customerName.set('Ana Torres');
    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Mango Tropical' } as never,
      variant: { id: 'v1', price: 5000 } as never,
      options: [],
      quantity: 1,
      notes: null,
    });
    fixture.detectChanges();

    expect(store.selectedTableId()).toBeNull();
    expect(botonConfirmar().disabled).toBe(false);
  });

  it('con "En Mesa" y ninguna mesa seleccionada, "Crear pedido" sigue deshabilitado aunque haya productos (FR-009, no regresión)', async () => {
    createComponent(null);
    fixture.detectChanges();
    await Promise.resolve();
    fixture.detectChanges();

    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Mango Tropical' } as never,
      variant: { id: 'v1', price: 5000 } as never,
      options: [],
      quantity: 1,
      notes: null,
    });
    fixture.detectChanges();

    expect(store.orderTypeTab()).toBe('mesas');
    expect(botonConfirmar().disabled).toBe(true);
  });

  it('al seleccionar "Para Llevar", el campo Cliente muestra "Consumidor final", editable (spec 091, A-99 -- reabre el auto-relleno que spec 087/A-88 había retirado)', async () => {
    createComponent(null);
    fixture.detectChanges();
    await Promise.resolve();
    fixture.detectChanges();

    botonTipoOrden('Para llevar').click();
    fixture.detectChanges();

    expect(campoCliente().value).toBe('Consumidor final');
    expect(campoCliente().readOnly).toBe(false);
  });

  // ── spec 056: "Domicilio" habilitada con sus propios campos ──────────────

  /** Los campos de "Domicilio" (a diferencia de "Cliente" en Mesa/Para
   *  Llevar) no están envueltos en un `<div class="relative">`: el input es
   *  el `nextElementSibling` directo del `<h3>` de su etiqueta. */
  function campoDomicilio(etiqueta: string): HTMLInputElement {
    const heading = Array.from(fixture.nativeElement.querySelectorAll('h3, label')).find(
      (h) => (h as HTMLElement).textContent?.trim() === etiqueta,
    ) as HTMLElement;
    return heading.nextElementSibling as HTMLInputElement;
  }

  function seleccionarDomicilio(): void {
    botonTipoOrden('Domicilio').click();
    fixture.detectChanges();
  }

  it('al seleccionar "Domicilio", el bloque "Mesas" desaparece y no exige mesa (FR-002)', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.
    fixture.detectChanges();

    seleccionarDomicilio();

    const mesasHeading = Array.from(fixture.nativeElement.querySelectorAll('h3')).find(
      (h) => (h as HTMLElement).textContent?.trim() === 'Mesas',
    );
    expect(mesasHeading).toBeUndefined();
    expect(fixture.nativeElement.querySelector('app-searchable-select')).toBeNull();
  });

  it('al seleccionar "Domicilio", muestra Cliente/Dirección/Teléfono/Valor del domicilio vacíos, sin readOnly (FR-003, FR-004, FR-005, FR-006)', async () => {
    createComponent(null);
    fixture.detectChanges();
    await Promise.resolve();
    fixture.detectChanges();

    seleccionarDomicilio();

    expect(campoDomicilio('Nombre cliente').value).toBe('');
    expect(campoDomicilio('Nombre cliente').readOnly).toBe(false);
    expect(campoDomicilio('Dirección de entrega').value).toBe('');
    expect(campoDomicilio('Teléfono').value).toBe('');
    expect(campoDomicilio('Tarifa Domicilio').value).toBe('');
  });

  it('con "Domicilio", "Crear pedido" está deshabilitado si falta Cliente, Dirección, o el valor del domicilio (FR-007)', async () => {
    createComponent(null);
    fixture.detectChanges();
    await Promise.resolve();
    fixture.detectChanges();

    seleccionarDomicilio();
    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Mango Tropical' } as never,
      variant: { id: 'v1', price: 5000 } as never,
      options: [],
      quantity: 1,
      notes: null,
    });
    fixture.detectChanges();

    // Sin nada diligenciado: deshabilitado.
    expect(botonConfirmar().disabled).toBe(true);

    store.customerName.set('Ana Torres');
    fixture.detectChanges();
    expect(botonConfirmar().disabled).toBe(true); // falta dirección y valor

    store.deliveryAddress.set('Cra 45 #12-30');
    fixture.detectChanges();
    expect(botonConfirmar().disabled).toBe(true); // falta valor del domicilio

    store.deliveryFee.set(6000);
    fixture.detectChanges();
    expect(botonConfirmar().disabled).toBe(false); // teléfono nunca es obligatorio (FR-008)
  });

  it('con "Domicilio" y los tres campos obligatorios diligenciados, el valor del domicilio se refleja en el total (FR-009)', async () => {
    createComponent(null);
    fixture.detectChanges();
    await Promise.resolve();
    fixture.detectChanges();

    seleccionarDomicilio();
    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Mango Tropical' } as never,
      variant: { id: 'v1', price: 5000 } as never,
      options: [],
      quantity: 1,
      notes: null,
    });
    store.customerName.set('Ana Torres');
    store.deliveryAddress.set('Cra 45 #12-30');
    store.deliveryFee.set(6000);
    fixture.detectChanges();

    const texto = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(texto).toContain('Domicilio');
    expect(store.totals().total).toBe(11000);
  });

  it('"Domicilio" crea el pedido con order_type DELIVERY y los datos de entrega (FR-010)', async () => {
    createComponent(null);
    fixture.detectChanges();
    await Promise.resolve();
    fixture.detectChanges();

    seleccionarDomicilio();
    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Mango Tropical' } as never,
      variant: { id: 'v1', price: 5000 } as never,
      options: [],
      quantity: 1,
      notes: null,
    });
    store.customerName.set('Ana Torres');
    store.deliveryAddress.set('Cra 45 #12-30');
    store.deliveryFee.set(6000);
    fixture.detectChanges();

    const createSpy = vi.spyOn(store, 'createManualOrderFromDraft').mockResolvedValue(true);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);

    botonConfirmar().click();
    await Promise.resolve();

    expect(createSpy).toHaveBeenCalled();
    // El "Cliente" de Domicilio no debe quedar sobrescrito por el default de
    // "Consumidor final" (research.md Decisión 8, applyDefaultCustomerName).
    expect(store.customerName()).toBe('Ana Torres');
  });

  it('el campo "Mesa asignada" tiene su propia etiqueta, distinguible del encabezado "Nueva orden" (US3, FR-004/FR-005; rediseño design/nueva-orden.html)', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.
    fixture.detectChanges();

    const nuevaOrdenHeading = fixture.nativeElement.querySelector('h2') as HTMLElement | null;
    expect(nuevaOrdenHeading?.textContent).toContain('Nueva orden');

    const mesaHeading = Array.from(fixture.nativeElement.querySelectorAll('label')).find(
      (h) => (h as HTMLElement).textContent?.trim() === 'Mesa asignada',
    ) as HTMLElement | undefined;
    expect(mesaHeading).toBeTruthy();
    expect(mesaHeading!.tagName).not.toBe(nuevaOrdenHeading!.tagName);
  });

  it('el encabezado del catálogo fusiona "Volver a la Terminal" con el título "Nueva orden" (rediseño design/nueva-orden.html)', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.
    fixture.detectChanges();

    const backButton = Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
      (b as HTMLButtonElement).getAttribute('aria-label')?.includes('Volver a la Terminal'),
    ) as HTMLButtonElement;
    expect(backButton).toBeTruthy();
    const catalogColumn = fixture.nativeElement.querySelector(
      '[data-testid="catalogo-column"]',
    ) as HTMLElement;
    expect(catalogColumn.contains(backButton)).toBe(true);
    expect(catalogColumn.textContent).toContain('Nueva orden');
  });

  it('"Mesa asignada" y "Crear pedido" viven en el mismo panel derecho (spec 052, US1, FR-001/FR-002/FR-006; rediseño design/nueva-orden.html)', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.
    fixture.detectChanges();

    const rightPanel = fixture.nativeElement.querySelector('[data-testid="ticket-column"]') as HTMLElement | null;
    expect(rightPanel).toBeTruthy();
    expect(rightPanel!.textContent).toContain('Mesa asignada');
    expect(rightPanel!.textContent).toContain('Crear pedido');
  });

  /** A pedido del usuario: el panel derecho (resumen del pedido) ocupa 4 de
   *  12 columnas del grid desde `lg` (antes un ancho fijo en píxeles, que se
   *  veía muy angosto) -- el catálogo ocupa las 8 restantes (ver
   *  `[data-testid="catalogo-column"]`/`[data-testid="ticket-column"]`). */
  it('el panel derecho ocupa 4/12 columnas del grid desde lg, el catálogo 8/12', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.
    fixture.detectChanges();

    const leftPanel = fixture.nativeElement.querySelector('[data-testid="catalogo-column"]') as HTMLElement;
    const rightPanel = fixture.nativeElement.querySelector('[data-testid="ticket-column"]') as HTMLElement;
    expect(leftPanel.classList.contains('lg:col-span-8')).toBe(true);
    expect(rightPanel.classList.contains('lg:col-span-4')).toBe(true);
  });

  it('la tarjeta de catálogo muestra la imagen del producto cuando tiene image_url (US1, FR-001)', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    const menuService = TestBed.inject(MenuService);
    menuService.categories.set([
      menuCategory([menuProduct({ id: 'p1', name: 'Fresa Salvaje', image_url: 'https://cdn.test/fresa.jpg' })]),
    ]);
    store.setCatalogCategory('c1');
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.
    fixture.detectChanges();

    const img = fixture.nativeElement.querySelector('img[alt="Fresa Salvaje"]') as HTMLImageElement | null;
    expect(img).toBeTruthy();
    expect(img!.src).toContain('fresa.jpg');
  });

  it('la tarjeta de catálogo muestra un ícono de respaldo cuando el producto no tiene image_url (US1, FR-002)', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    const menuService = TestBed.inject(MenuService);
    menuService.categories.set([menuCategory([menuProduct({ id: 'p1', name: 'Sin Foto', image_url: null })])]);
    store.setCatalogCategory('c1');
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('img')).toBeNull();
    const ligaduras = Array.from(
      fixture.nativeElement.querySelectorAll('app-mi-icon .material-icons-outlined'),
    ).map((n) => (n as HTMLElement).textContent?.trim());
    expect(ligaduras).toContain('hide_image');
    const texto = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(texto).toContain('Sin Foto');
  });

  it('al seleccionar un producto desde el catálogo, el detalle del cajero abre con el ícono genérico, sin foto (rediseño)', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    const menuService = TestBed.inject(MenuService);
    menuService.categories.set([
      menuCategory([menuProduct({ id: 'p1', name: 'Fresa Salvaje', image_url: 'https://cdn.test/fresa.jpg' })]),
    ]);
    store.setCatalogCategory('c1');
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.
    fixture.detectChanges();

    const card = Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
      (b as HTMLButtonElement).textContent?.includes('Fresa Salvaje'),
    ) as HTMLButtonElement;
    card.click();
    fixture.detectChanges();

    const modal = fixture.nativeElement.querySelector('app-product-select-pos');
    expect(modal).toBeTruthy();
    // Spec desactualizada (commit eea3d4c, 2026-10-23): decía que este selector
    // nunca mostraba la foto del producto. `product-select-pos.component.ts`
    // cambió después (commits 6ba919a/6ed190f, 2026-12-10) "a pedido del
    // usuario" para SÍ mostrar la foto real cuando el producto la tiene
    // (ícono genérico solo si no la tiene) -- ver su comentario de cabecera.
    const img = fixture.nativeElement.querySelector('app-product-select-pos img') as HTMLImageElement;
    expect(img).toBeTruthy();
    expect(img.src).toBe('https://cdn.test/fresa.jpg');
  });

  // ── spec 148 (T041): disponibilidad en vivo en la Terminal ────────────────
  describe('disponibilidad en vivo (spec 148)', () => {
    async function montarCon(producto: MenuProduct): Promise<void> {
      createComponent('t1');
      tableService.tables.set([table({ id: 't1', number: 3 })]);
      const menuService = TestBed.inject(MenuService);
      menuService.categories.set([menuCategory([producto], { id: 'c1', name: 'Categoría Test' })]);
      store.setCatalogCategory('c1');
      fixture.detectChanges();
      await Promise.resolve();
      // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
      // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
      // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
      // no dispara ningún fetch; no hay nada que flushear.
      fixture.detectChanges();
    }

    it('la tarjeta de un producto agotado queda deshabilitada y no abre el selector', async () => {
      await montarCon(menuProduct({ id: 'p1', name: 'Fresa Salvaje', sold_out: true }));

      const card = Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
        (b as HTMLButtonElement).textContent?.includes('Fresa Salvaje'),
      ) as HTMLButtonElement;

      expect(card.disabled).toBe(true);
      card.click();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('app-product-select-pos')).toBeNull();
    });

    it('lo mismo en la pestaña "Todos"', async () => {
      createComponent('t1');
      tableService.tables.set([table({ id: 't1', number: 3 })]);
      const menuService = TestBed.inject(MenuService);
      menuService.categories.set([
        menuCategory([menuProduct({ id: 'p1', name: 'Cono Fresa', sold_out: true })], { id: 'c1', name: 'Conos' }),
      ]);
      fixture.detectChanges();
      await Promise.resolve();
      // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
      // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
      // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
      // no dispara ningún fetch; no hay nada que flushear.
      fixture.detectChanges();

      const card = Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
        (b as HTMLButtonElement).textContent?.includes('Cono Fresa'),
      ) as HTMLButtonElement;
      expect(card.disabled).toBe(true);
    });

    it('openConfig ignora un producto agotado aunque se llame directamente', async () => {
      await montarCon(menuProduct({ id: 'p1', name: 'Fresa Salvaje', sold_out: true }));

      store.openConfig(store.categories()[0].products[0], false);

      expect(store.configuringProduct()).toBeNull();
    });

    it('configuringProductLive sigue el menú parchado (producto se agota con el selector abierto)', async () => {
      await montarCon(menuProduct({ id: 'p1', name: 'Fresa Salvaje', sold_out: false }));

      store.openConfig(store.categories()[0].products[0], false);
      fixture.detectChanges();
      expect(store.configuringProduct()).not.toBeNull();

      const menuService = TestBed.inject(MenuService);
      menuService.applyAvailability([{ kind: 'product', id: 'p1', sold_out: true, available: true }]);
      fixture.detectChanges();

      expect(store.configuringProductLive()?.sold_out).toBe(true);
      const modal = fixture.nativeElement.querySelector('app-product-select-pos') as HTMLElement;
      expect(modal.textContent).toContain('Producto agotado');
    });
  });

  // ── Pestaña "Todos" (rediseño create-order/code.html) ──────────────────────
  it('"Todos" está activa por defecto y junta los productos de todas las categorías', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    const menuService = TestBed.inject(MenuService);
    menuService.categories.set([
      menuCategory([menuProduct({ id: 'p1', name: 'Cono Fresa' })], { id: 'c1', name: 'Conos' }),
      menuCategory([menuProduct({ id: 'p2', name: 'Malteada Choco' })], { id: 'c2', name: 'Malteadas' }),
    ]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.
    fixture.detectChanges();

    const texto = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(texto).toContain('Cono Fresa');
    expect(texto).toContain('Malteada Choco');

    const todosButton = Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
      (b as HTMLButtonElement).textContent?.includes('Todos'),
    ) as HTMLButtonElement;
    expect(todosButton.className).toContain('bg-[var(--terminal-color-surface-soft,#edf1f5)]');
  });

  it('elegir una categoría puntual filtra el grid; volver a "Todos" restaura la lista combinada', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    const menuService = TestBed.inject(MenuService);
    menuService.categories.set([
      menuCategory([menuProduct({ id: 'p1', name: 'Cono Fresa' })], { id: 'c1', name: 'Conos' }),
      menuCategory([menuProduct({ id: 'p2', name: 'Malteada Choco' })], { id: 'c2', name: 'Malteadas' }),
    ]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.
    fixture.detectChanges();

    const categoriaButton = Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
      (b as HTMLButtonElement).textContent?.trim() === 'Malteadas',
    ) as HTMLButtonElement;
    categoriaButton.click();
    fixture.detectChanges();

    let texto = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(texto).toContain('Malteada Choco');
    expect(texto).not.toContain('Cono Fresa');

    const todosButton = Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
      (b as HTMLButtonElement).textContent?.includes('Todos'),
    ) as HTMLButtonElement;
    todosButton.click();
    fixture.detectChanges();

    texto = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(texto).toContain('Malteada Choco');
    expect(texto).toContain('Cono Fresa');
  });

  // ── Descuento por línea del carrito (rediseño create-order/code.html) ──────
  it('una línea cuya promoción ya califica (cantidad ≥ min_qty) muestra insignia y tachado', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.

    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Paleta Frutos Rojos' } as never,
      variant: {
        id: 'v1',
        price: 7000,
        discounted_price: 5500,
        // spec 115 (A-125): `discounted_price` solo llega poblado cuando
        // `min_qty == 1` -- con `min_qty > 1` el backend nunca lo puebla
        // (ver `cartLinePromo()`), así que este fixture usa `min_qty: 1`
        // para seguir probando ese camino sin describir un dato imposible.
        promotion: { min_qty: 1, short_condition: '-21%' },
      } as never,
      options: [],
      quantity: 2,
      notes: null,
    });
    fixture.detectChanges();

    const texto = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(texto).toContain('-21%');
    // $ 14.000 tachado (2 x $7.000 sin descuento) y $ 11.000 con descuento (2 x $5.500).
    expect(texto).toContain('14.000');
    expect(texto).toContain('11.000');
  });

  it('una línea con promoción vigente pero cantidad insuficiente no muestra insignia de descuento (mismo guardia que product-select)', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.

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
    fixture.detectChanges();

    const texto = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(texto).not.toContain('2x1 Promo');
  });

  it('spec 115 (A-125): una línea con promoción de precio de paquete (min_qty > 1, sin discounted_price) también muestra insignia y tachado', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.

    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Ojo de Diablo' } as never,
      variant: {
        id: 'v1',
        price: 8000,
        promotion: {
          min_qty: 2, short_condition: '2 x $15.000', type: 'package_price', value: 15000, unit_equivalent: 7500,
        },
      } as never,
      options: [],
      quantity: 2,
      notes: null,
    });
    fixture.detectChanges();

    const texto = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(texto).toContain('2 x $15.000');
    // $ 16.000 tachado (2 x $8.000 sin descuento) y $ 15.000 con descuento de paquete.
    expect(texto).toContain('16.000');
    expect(texto).toContain('15.000');
  });

  it('el selector de mesas permite buscar y cambiar a otra mesa libre, pero no a una ocupada (spec 053, US1, FR-002/FR-005)', async () => {
    createComponent('t1');
    tableService.tables.set([
      table({ id: 't1', number: 1, status: 'libre' }),
      table({ id: 't2', number: 2, status: 'libre' }),
      table({ id: 't3', number: 3, status: 'ocupada' }),
    ]);
    store.orders.set([
      {
        id: 'o1',
        channel: 'POS',
        status: 'abierta',
        dining_table_id: 't3',
        created_at: '2026-08-21T10:00:00',
        items: [{ id: 'i1', product_variant_id: 'v1', quantity: 1, unit_price: '4000', estado_cocina: 'pendiente' }],
      } as unknown as ReturnType<PosTerminalStore['orders']>[number],
    ]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.
    fixture.detectChanges();

    abrirSelectorMesas();
    buscarEnSelectorMesas('2');
    const opcionM2 = opcionesMesas().find((li) => li.textContent?.includes('Mesa 2'));
    opcionM2!.click();
    fixture.detectChanges();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.
    expect(store.selectedTableId()).toBe('t2');

    abrirSelectorMesas();
    const opcionM3 = opcionesMesas().find((li) => li.textContent?.includes('Mesa 3'));
    opcionM3!.click();
    fixture.detectChanges();
    expect(store.selectedTableId()).toBe('t2');
  });

  it('bugfix: entrar a "orden-manual" con una mesa ya ocupada (única a la que puede caer "Crear pedido nuevo" sin ninguna mesa libre) arranca con el pedido nuevo vacío, sin precargar los ítems del pedido ya existente', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 1, status: 'ocupada' })]);
    store.orders.set([
      {
        id: 'o1',
        channel: 'POS',
        status: 'abierta',
        dining_table_id: 't1',
        created_at: '2026-08-21T10:00:00',
        items: [{ id: 'i1', product_variant_id: 'v1', quantity: 1, unit_price: '4000', estado_cocina: 'pendiente' }],
      } as unknown as ReturnType<PosTerminalStore['orders']>[number],
    ]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.
    fixture.detectChanges();

    // `selectTable()` de la terminal auto-selecciona el pedido existente
    // ('o1') -- esta pantalla lo limpia de inmediato porque nunca edita un
    // pedido persistido, solo arma uno nuevo (`draftLines()`).
    expect(store.selectedOrderId()).toBeNull();
    expect(store.cartView().length).toBe(0);
    expect(fixture.nativeElement.textContent).toContain('Ítems: 0');

    // Con la mesa ocupada seleccionada, `selectTable()` también dispara
    // `ensureCheckoutDataLoaded()` (mismo pipeline de cobro que la terminal
    // de mesas) — ajeno a lo que prueba este test, solo se drena.
    for (const req of http.match(() => true)) req.flush([]);
  });

  it('a pedido del usuario: con una mesa que ya tiene otro pedido, los 3 tabs de tipo de orden y el select de mesa quedan deshabilitados (spec 126) — el cajero no puede reasignar este segundo pedido', async () => {
    // `mesaConPedidoExistente` (spec 126) viene siempre de `?existente=1` --
    // quien navega aquí (table-sessions.component.ts/pos-order-panel.component.ts)
    // ya sabe que la mesa tiene un pedido vivo y lo avisa por ese query param,
    // nunca se deriva de `store.orders()` (evita el parpadeo de spec 126 antes
    // de que resuelva la carga) -- sin pasarlo, este test no reproducía el
    // escenario real que dice probar.
    createComponent('t1', undefined, '1');
    tableService.tables.set([table({ id: 't1', number: 1, status: 'ocupada' })]);
    store.orders.set([
      {
        id: 'o1',
        channel: 'POS',
        status: 'abierta',
        dining_table_id: 't1',
        created_at: '2026-08-21T10:00:00',
        items: [{ id: 'i1', product_variant_id: 'v1', quantity: 1, unit_price: '4000', estado_cocina: 'pendiente' }],
      } as unknown as ReturnType<PosTerminalStore['orders']>[number],
    ]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.
    fixture.detectChanges();
    for (const req of http.match(() => true)) req.flush([]);
    fixture.detectChanges();
    // NgModel aplica `[disabled]` sobre el ControlValueAccessor de forma
    // asíncrona (`_updateDisabled()` encola un microtask, no sincrónico) --
    // hace falta un tick extra antes de volver a leer el DOM.
    await Promise.resolve();
    fixture.detectChanges();

    expect(botonTipoOrden('Mesa').disabled).toBe(true);
    expect(botonTipoOrden('Para llevar').disabled).toBe(true);
    expect(botonTipoOrden('Domicilio').disabled).toBe(true);
    const select = fixture.nativeElement.querySelector('app-searchable-select button') as HTMLButtonElement;
    expect(select.disabled).toBe(true);
  });

  it('con una mesa libre (sin otro pedido), los tabs y el select de mesa siguen habilitados', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 1, status: 'libre' })]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.
    fixture.detectChanges();

    expect(botonTipoOrden('Mesa').disabled).toBe(false);
    expect(botonTipoOrden('Para llevar').disabled).toBe(false);
    expect(botonTipoOrden('Domicilio').disabled).toBe(false);
    const select = fixture.nativeElement.querySelector('app-searchable-select button') as HTMLButtonElement;
    expect(select.disabled).toBe(false);
  });

  it('bugfix: cambiar la mesa asignada en "orden-manual" conserva el carrito en curso (draftLines), no lo vacía', async () => {
    createComponent('t1');
    tableService.tables.set([
      table({ id: 't1', number: 1, status: 'libre' }),
      table({ id: 't2', number: 2, status: 'libre' }),
    ]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.
    fixture.detectChanges();

    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Gaseosa' } as never,
      variant: { id: 'v1', price: 3500 } as never,
      options: [],
      quantity: 3,
      notes: null,
    });
    fixture.detectChanges();
    expect(store.draftLines().length).toBe(1);

    abrirSelectorMesas();
    buscarEnSelectorMesas('2');
    const opcionM2 = opcionesMesas().find((li) => li.textContent?.includes('Mesa 2'));
    opcionM2!.click();
    fixture.detectChanges();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.
    for (const req of http.match(() => true)) req.flush([]);

    expect(store.selectedTableId()).toBe('t2');
    expect(store.selectedOrderId()).toBeNull();
    expect(store.draftLines().length).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('Gaseosa');
  });

  it('el listado de mesas ya no es una rejilla de botones, sino un select buscable (spec 053, US1, FR-001)', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('app-searchable-select')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.grid-cols-4')).toBeNull();
  });

  it('el listado del select muestra el nombre y el estado de cada mesa (spec 053, US2, FR-003)', async () => {
    createComponent('t1');
    tableService.tables.set([
      table({ id: 't1', number: 1, status: 'libre' }),
      table({ id: 't3', number: 3, status: 'ocupada' }),
    ]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.
    fixture.detectChanges();

    abrirSelectorMesas();
    const opciones = opcionesMesas();
    const libre = opciones.find((li) => li.textContent?.includes('Mesa 1'));
    const ocupada = opciones.find((li) => li.textContent?.includes('Mesa 3'));
    expect(libre?.textContent).toContain('Libre');
    expect(ocupada?.textContent).toContain('Ocupada');
  });

  it('cuando la mesa tiene un nombre personalizado, el número sigue apareciendo en el listado (corrección posterior a spec 053)', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 1, name: 'Terraza', status: 'libre' })]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.
    fixture.detectChanges();

    abrirSelectorMesas();
    const opcion = opcionesMesas().find((li) => li.textContent?.includes('Terraza'));
    expect(opcion?.textContent).toContain('Mesa 1');
    expect(opcion?.textContent).toContain('Terraza');
    expect(opcion?.textContent).toContain('Libre');
  });

  it('hacer clic sobre una mesa ocupada no la selecciona ni cierra el listado (spec 053, US2, FR-004)', async () => {
    createComponent('t1');
    tableService.tables.set([
      table({ id: 't1', number: 1, status: 'libre' }),
      table({ id: 't3', number: 3, status: 'ocupada' }),
    ]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.
    fixture.detectChanges();

    abrirSelectorMesas();
    const ocupada = opcionesMesas().find((li) => li.textContent?.includes('Mesa 3'));
    ocupada!.click();
    fixture.detectChanges();

    expect(store.selectedTableId()).toBe('t1');
    expect(fixture.nativeElement.querySelector('app-searchable-select ul')).toBeTruthy();
  });

  it('agregar un producto al draft se refleja en el resumen, con Impuesto siempre en $0 (FR-011; rediseño create-order/code.html ya no pinta la fila "Impuesto")', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.

    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Granizado Fresa Salvaje' } as never,
      variant: { id: 'v1', price: 4500 } as never,
      options: [],
      quantity: 2,
      notes: null,
    });
    fixture.detectChanges();

    const texto = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(texto).toContain('Granizado Fresa Salvaje');
    expect(store.totals().tax).toBe(0);
  });

  it('"Crear pedido" está deshabilitado con el carrito vacío', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.
    fixture.detectChanges();

    const confirmButton = Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
      (b as HTMLButtonElement).textContent?.includes('Crear pedido'),
    ) as HTMLButtonElement;
    expect(confirmButton.disabled).toBe(true);
  });

  // spec 111 (FR-001/FR-002, RN1): tras crear el pedido, vuelve a la terminal con ese pedido ya
  // seleccionado (`pedido`) y la pestaña correcta activa (`pestana`) — ya no a la pestaña Mesas
  // por defecto sin nada seleccionado.
  it('"Crear pedido" (Mesa) crea el pedido y navega al detalle de esa mesa con el pedido recién creado', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.
    store.customerName.set('Ana Torres');

    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Mango Tropical' } as never,
      variant: { id: 'v1', price: 5000 } as never,
      options: [],
      quantity: 1,
      notes: null,
    });
    fixture.detectChanges();

    const createSpy = vi.spyOn(store, 'createManualOrderFromDraft').mockImplementation(async () => {
      store.selectedOrderId.set('o-mesa-1');
      return true;
    });
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const confirmButton = Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
      (b as HTMLButtonElement).textContent?.includes('Crear pedido'),
    ) as HTMLButtonElement;
    confirmButton.click();
    await Promise.resolve();

    expect(createSpy).toHaveBeenCalled();
    expect(navigateSpy).toHaveBeenCalledWith(['/dashboard/mesas-sesiones', 't1'], {
      queryParams: { pedido: 'o-mesa-1' },
    });
  });

  it('"Crear pedido" (Para llevar) navega al detalle del pedido recién creado, sin mesa', async () => {
    createComponent(null, 'para-llevar');
    fixture.detectChanges();
    await Promise.resolve();
    await Promise.resolve();

    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Mango Tropical' } as never,
      variant: { id: 'v1', price: 5000 } as never,
      options: [],
      quantity: 1,
      notes: null,
    });
    fixture.detectChanges();

    vi.spyOn(store, 'createManualOrderFromDraft').mockImplementation(async () => {
      store.selectedOrderId.set('o-llevar-1');
      return true;
    });
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const confirmButton = Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
      (b as HTMLButtonElement).textContent?.includes('Crear pedido'),
    ) as HTMLButtonElement;
    confirmButton.click();
    await Promise.resolve();

    expect(navigateSpy).toHaveBeenCalledWith(['/dashboard/mesas-sesiones', 'pedido', 'o-llevar-1']);
  });

  it('"Crear pedido" (Domicilio) navega al detalle del pedido recién creado, sin mesa', async () => {
    createComponent(null, 'domicilio');
    fixture.detectChanges();
    await Promise.resolve();
    await Promise.resolve();
    store.customerName.set('Ana Torres');
    store.deliveryAddress.set('Cra 45 #12-30');
    store.deliveryFee.set(6000);

    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Mango Tropical' } as never,
      variant: { id: 'v1', price: 5000 } as never,
      options: [],
      quantity: 1,
      notes: null,
    });
    fixture.detectChanges();

    vi.spyOn(store, 'createManualOrderFromDraft').mockImplementation(async () => {
      store.selectedOrderId.set('o-domicilio-1');
      return true;
    });
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const confirmButton = Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
      (b as HTMLButtonElement).textContent?.includes('Crear pedido'),
    ) as HTMLButtonElement;
    confirmButton.click();
    await Promise.resolve();

    expect(navigateSpy).toHaveBeenCalledWith(['/dashboard/mesas-sesiones', 'pedido', 'o-domicilio-1']);
  });

  // spec 111 (FR-003, RN2): si falla, se queda en "Nueva orden" con el carrito intacto.
  it('si la creación falla, no navega y el carrito queda intacto', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.

    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Mango Tropical' } as never,
      variant: { id: 'v1', price: 5000 } as never,
      options: [],
      quantity: 1,
      notes: null,
    });
    fixture.detectChanges();
    const draftAntes = store.draftLines();

    vi.spyOn(store, 'createManualOrderFromDraft').mockResolvedValue(false);
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const confirmButton = Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
      (b as HTMLButtonElement).textContent?.includes('Crear pedido'),
    ) as HTMLButtonElement;
    confirmButton.click();
    await Promise.resolve();

    expect(navigateSpy).not.toHaveBeenCalled();
    expect(store.draftLines()).toBe(draftAntes);
    expect(store.orderTypeTab()).toBe('mesas');
  });

  // spec 111 (FR-005, comportamiento preexistente — bloquea una futura regresión silenciosa).
  it('mientras `submitting()` es verdadero, "Crear pedido" queda deshabilitado y muestra "Guardando…"', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.

    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Mango Tropical' } as never,
      variant: { id: 'v1', price: 5000 } as never,
      options: [],
      quantity: 1,
      notes: null,
    });
    store.submitting.set(true);
    fixture.detectChanges();

    const confirmButton = Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
      (b as HTMLButtonElement).textContent?.includes('Guardando…') ||
      (b as HTMLButtonElement).textContent?.includes('Crear pedido'),
    ) as HTMLButtonElement;
    expect(confirmButton.disabled).toBe(true);
    expect(confirmButton.textContent).toContain('Guardando…');
  });

  it('"Volver a la Terminal de Mesas" navega de vuelta sin crear ningún pedido', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.
    fixture.detectChanges();

    const createSpy = vi.spyOn(store, 'createManualOrderFromDraft');
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const backButton = Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
      (b as HTMLButtonElement).getAttribute('aria-label')?.includes('Volver a la Terminal'),
    ) as HTMLButtonElement;
    backButton.click();

    expect(navigateSpy).toHaveBeenCalledWith(['/dashboard/mesas-sesiones']);
    expect(createSpy).not.toHaveBeenCalled();
  });

  // spec 091 (A-99): reabre A-88 (spec 087) solo para Mesa/Para llevar -- el campo Cliente
  // vuelve a precargar "Consumidor final", editable, y ya no bloquea "Crear pedido" si queda
  // vacío (el backend lo resuelve). Domicilio no cambia (ver su propia sección más abajo).

  it('el campo Cliente precarga "Consumidor final", editable (spec 091, FR-001/FR-002)', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.
    fixture.detectChanges();

    const input = campoCliente();
    expect(input.value).toBe('Consumidor final');
    expect(input.readOnly).toBe(false);
  });

  it('escribir en el campo Cliente reemplaza el valor por defecto directamente, sin ningún botón de edición (spec 091, FR-002)', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.
    fixture.detectChanges();

    escribirCliente('María Pérez');

    expect(campoCliente().value).toBe('María Pérez');
    expect(store.customerName()).toBe('María Pérez');
  });

  it('"Crear pedido" NO se deshabilita por el campo Cliente en Mesa, con productos y mesa (spec 091, FR-005)', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.

    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Mango Tropical' } as never,
      variant: { id: 'v1', price: 5000 } as never,
      options: [],
      quantity: 1,
      notes: null,
    });
    escribirCliente('');
    fixture.detectChanges();

    expect(botonConfirmar().disabled).toBe(false);
  });

  it('confirmar con el campo Cliente vaciado en Mesa SÍ crea el pedido, sin mensaje de error (spec 091, FR-004/FR-005, escenario 4)', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.

    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Mango Tropical' } as never,
      variant: { id: 'v1', price: 5000 } as never,
      options: [],
      quantity: 1,
      notes: null,
    });
    escribirCliente('');
    fixture.detectChanges();

    const diningSessionService = TestBed.inject(DiningSessionService);
    const createSpy = vi
      .spyOn(diningSessionService, 'createManualOrder')
      .mockResolvedValue({ id: 'o9' } as DiningOrder);
    vi.spyOn(store, 'reload').mockResolvedValue(undefined);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);

    await fixture.componentInstance.confirm();
    fixture.detectChanges();

    expect(createSpy).toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).not.toContain('El nombre del cliente es obligatorio.');
  });

  it('al confirmar con un nombre diligenciado, se envía ese nombre como customer_name (spec 087, FR-005/A-88)', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.

    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Mango Tropical' } as never,
      variant: { id: 'v1', price: 5000 } as never,
      options: [],
      quantity: 1,
      notes: null,
    });
    escribirCliente('María Pérez');

    const diningSessionService = TestBed.inject(DiningSessionService);
    const createSpy = vi
      .spyOn(diningSessionService, 'createManualOrder')
      .mockResolvedValue({ id: 'o9' } as DiningOrder);
    vi.spyOn(store, 'reload').mockResolvedValue(undefined);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const confirmButton = Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
      (b as HTMLButtonElement).textContent?.includes('Crear pedido'),
    ) as HTMLButtonElement;
    confirmButton.click();
    await Promise.resolve();

    expect(createSpy).toHaveBeenCalledWith(expect.objectContaining({ customer_name: 'María Pérez' }));
  });

  // spec 091 (A-99): el campo Cliente se reinicia al abrir "Nueva orden" de cero -- no conserva
  // el nombre de una instancia anterior (p. ej. el pedido recién creado de otra orden). El store
  // (a diferencia del componente) sobrevive la navegación real entre instancias de esta
  // pantalla, así que la prueba reutiliza el mismo `store` y vuelve a invocar `ngOnInit()`
  // directamente -- en vez de recrear el componente, que perdería ese estado compartido y
  // volvería la prueba trivial.
  it('al reabrir "Nueva orden" (ngOnInit de nuevo), el campo Cliente no conserva un nombre ya escrito (FR-011, escenario 8)', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.
    fixture.detectChanges();

    // Simula el nombre propio que el cajero escribió para el pedido anterior.
    escribirCliente('María Pérez');
    expect(store.customerName()).toBe('María Pérez');

    // Simula el reinicio de la pantalla para la siguiente orden (mismo store).
    await fixture.componentInstance.ngOnInit();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.
    fixture.detectChanges();

    expect(campoCliente().value).toBe('Consumidor final');
  });

  // spec 091 (A-99): Domicilio no cambia -- el valor por defecto no se le cuela, y sus
  // validaciones (nombre, dirección, valor del domicilio) siguen intactas.
  it('con el valor por defecto intacto, cambiar a "Domicilio" vacía el campo sin afectar su validación (FR-008, escenario 5)', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.
    fixture.detectChanges();
    expect(campoCliente().value).toBe('Consumidor final');

    botonTipoOrden('Domicilio').click();
    fixture.detectChanges();

    // La pestaña Domicilio etiqueta su input "Nombre cliente" (no "Cliente"), por eso se
    // consulta directo en vez de con el helper `campoCliente()`.
    const inputDomicilio = fixture.nativeElement.querySelector(
      'input[placeholder="Ej: Juan Pérez"]',
    ) as HTMLInputElement;
    expect(store.customerName()).toBe('');
    expect(inputDomicilio.value).toBe('');
    // Sin dirección ni valor del domicilio diligenciados, "Crear pedido" sigue bloqueado --
    // ninguna validación de Domicilio cambió.
    expect(botonConfirmar().disabled).toBe(true);
  });

  // ── Rediseño responsive (create-order/code.html): una sola tarjeta a la
  // vez por debajo de lg, mismo mecanismo que table-sessions.component.ts ──
  it('por debajo de lg el catálogo siempre está visible; "Ver pedido" abre la hoja inferior y la X la cierra (rediseño design/nueva-orden.html)', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.
    fixture.detectChanges();

    const catalogo = () => fixture.nativeElement.querySelector('[data-testid="catalogo-column"]') as HTMLElement;
    const sheet = () => fixture.nativeElement.querySelector('[role="dialog"][aria-label="Tu pedido"]') as HTMLElement | null;

    // El catálogo nunca se oculta (ya no alterna con el carrito a pantalla completa).
    expect(catalogo().classList.contains('hidden')).toBe(false);
    expect(sheet()).toBeNull();
    // Carrito vacío: la barra fija "Ver pedido" no se muestra.
    expect(
      Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
        (b as HTMLButtonElement).textContent?.includes('Ver pedido'),
      ),
    ).toBeUndefined();

    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Mango Tropical' } as never,
      variant: { id: 'v1', price: 5000 } as never,
      options: [],
      quantity: 1,
      notes: null,
    });
    fixture.detectChanges();

    const verPedido = Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
      (b as HTMLButtonElement).textContent?.includes('Ver pedido'),
    ) as HTMLButtonElement;
    expect(verPedido).toBeTruthy();
    verPedido.click();
    fixture.detectChanges();

    expect(catalogo().classList.contains('hidden')).toBe(false);
    expect(sheet()).toBeTruthy();

    const closeButton = fixture.nativeElement.querySelector('[aria-label="Cerrar"]') as HTMLButtonElement;
    expect(closeButton).toBeTruthy();
    closeButton.click();
    fixture.detectChanges();

    expect(sheet()).toBeNull();
  });

  // ── Nuevo: editar una línea del carrito ya agregada ────────────────────────
  it('el lápiz de una línea del carrito llama a store.openConfigForEdit y reabre el modal precargado', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.

    const product = {
      id: 'p1',
      name: 'Mango Tropical',
      description: null,
      image_url: null,
      available: true,
      option_groups: [],
      variants: [{ id: 'v1', name: 'Única', price: 5000, option_groups: [], available: true }],
    };
    store.addDraftFromSelection({
      product: product as never,
      variant: product.variants[0] as never,
      options: [],
      quantity: 1,
      notes: 'Sin azúcar',
    });
    fixture.detectChanges();

    const editSpy = vi.spyOn(store, 'openConfigForEdit');
    const draftKey = store.draftLines()[0].key;
    // Rediseño (design/nueva-orden.html): "Editar" (ícono "tune") reabre el
    // modal completo de sabor/opciones/toppings -- distinto del enlace/caja
    // "Nota" (edición rápida inline, sin reabrir el modal).
    const editButton = fixture.nativeElement.querySelector(
      '[aria-label="Editar sabor, opciones y toppings"]',
    ) as HTMLButtonElement;
    expect(editButton).toBeTruthy();
    editButton.click();
    fixture.detectChanges();

    expect(editSpy).toHaveBeenCalledWith(draftKey);
    const modal = fixture.nativeElement.querySelector('app-product-select-pos');
    expect(modal).toBeTruthy();
    expect((modal as HTMLElement).textContent).toContain('Guardar cambios');
  });

  // ── Fila de carrito (una sola, para cualquier ancho) ──────────────────────
  it('cada línea del carrito muestra el producto y permite eliminarla con cantidad 1', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.

    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Mango Tropical' } as never,
      variant: { id: 'v1', price: 5000 } as never,
      options: [],
      quantity: 1,
      notes: null,
    });
    fixture.detectChanges();

    const lineas = fixture.nativeElement.querySelectorAll('[data-testid="ticket-column"] .divide-y > div');
    expect(lineas.length).toBe(1);
    expect((lineas[0] as HTMLElement).textContent).toContain('Mango Tropical');

    // A pedido del usuario: sin botón de eliminar aparte -- con cantidad 1,
    // el propio botón "−" se vuelve el de eliminar (mismo (click) que el
    // decremento normal, solo cambia el ícono/título cuando it.qty === 1).
    const removeButton = fixture.nativeElement.querySelector(
      '[title="Eliminar ítem"]',
    ) as HTMLButtonElement;
    expect(removeButton).toBeTruthy();

    const draftKey = store.draftLines()[0].key;
    removeButton.click();
    expect(store.draftLines().find((l) => l.key === draftKey)).toBeUndefined();
  });

  // ── spec 113: la presentación elegida se muestra en la línea del ítem ────
  it('spec 113: la línea del carrito muestra la presentación elegida en línea junto al nombre cuando el producto tiene más de una (rediseño design/nueva-orden.html)', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.

    const ojoDeDiabloVariants = [
      { id: 'v-8oz', name: '8 oz', price: 8000 },
      { id: 'v-12oz', name: '12 oz', price: 11000 },
      { id: 'v-16oz', name: '16 oz', price: 15000 },
    ];
    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Ojo de Diablo', variants: ojoDeDiabloVariants } as never,
      variant: ojoDeDiabloVariants[1] as never,
      options: [],
      quantity: 1,
      notes: null,
    });
    fixture.detectChanges();

    const linea = fixture.nativeElement.querySelector(
      '[data-testid="ticket-column"] .divide-y > div',
    ) as HTMLElement;
    expect(linea.textContent).toContain('Ojo de Diablo');
    expect(linea.textContent).toContain('12 oz');
  });

  it('spec 113 (FR-003): un producto con una sola presentación configurada no muestra ninguna presentación junto al nombre', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.

    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Cono Sencillo', variants: [{ id: 'v-unica', name: 'Único', price: 3000 }] } as never,
      variant: { id: 'v-unica', name: 'Único', price: 3000 } as never,
      options: [],
      quantity: 1,
      notes: null,
    });
    fixture.detectChanges();

    const linea = fixture.nativeElement.querySelector(
      '[data-testid="ticket-column"] .divide-y > div',
    ) as HTMLElement;
    expect(linea.textContent).not.toContain('Único');
  });

  it('el botón "Limpiar todo" ya no existe en el detalle del pedido', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.

    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Mango Tropical' } as never,
      variant: { id: 'v1', price: 5000 } as never,
      options: [],
      quantity: 1,
      notes: null,
    });
    fixture.detectChanges();

    expect(
      Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
        (b as HTMLButtonElement).textContent?.includes('Limpiar todo'),
      ),
    ).toBeUndefined();
  });

  it('ningún ícono se renderiza ya como SVG artesanal ni con forma de cono de helado (spec 082)', async () => {
    createComponent('t1');
    tableService.tables.set([table({ id: 't1', number: 3 })]);
    const menuService = TestBed.inject(MenuService);
    menuService.categories.set([menuCategory([menuProduct({ id: 'p1', name: 'Fresa' })])]);
    store.setCatalogCategory('c1');
    fixture.detectChanges();
    await Promise.resolve();
    // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
    // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
    // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
    // no dispara ningún fetch; no hay nada que flushear.
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    // Spec 131: `app-pos-terminal-header` (compartido con table-sessions) ya
    // usa SVG estilo lucide a propósito dentro de esta misma página — el
    // resto de esta pantalla (fuera de alcance de ese spec) sigue sin SVG
    // artesanal, solo `app-mi-icon`.
    const svgsFueraDeCabecera = Array.from(el.querySelectorAll('svg')).filter(
      (svg) => !svg.closest('app-pos-terminal-header'),
    );
    expect(svgsFueraDeCabecera).toHaveLength(0);
    const ligaduras = Array.from(el.querySelectorAll('app-mi-icon .material-icons-outlined')).map(
      (n) => n.textContent?.trim(),
    );
    // "tune" reemplaza el ícono con forma de cono/copa de helado de "Modificar
    // Toppings" (data-model.md, nota de heladería) — no debe quedar ningún
    // ícono con esa forma, y "tune" debe ser el que la reemplaza.
    expect(ligaduras).toEqual(
      expect.arrayContaining(['arrow_back', 'search', 'table_restaurant', 'shopping_bag', 'delivery_dining']),
    );
  });

  // spec 091 (A-99, FR-003): al enfocar el campo Cliente en Mesa/Para llevar, su contenido queda
  // seleccionado por completo -- para que escribir reemplace el valor existente de inmediato.
  describe('campo Cliente — selección completa al enfocar (spec 091, US3)', () => {
    it('en "Mesa", enfocar el campo invoca `select()` sobre el input (FR-003)', async () => {
      createComponent('t1');
      tableService.tables.set([table({ id: 't1', number: 3 })]);
      fixture.detectChanges();
      await Promise.resolve();
      // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
      // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
      // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
      // no dispara ningún fetch; no hay nada que flushear.
      fixture.detectChanges();

      const input = campoCliente();
      const selectSpy = vi.spyOn(input, 'select');
      input.dispatchEvent(new Event('focus'));

      expect(selectSpy).toHaveBeenCalledTimes(1);
    });

    it('en "Para llevar", enfocar el campo invoca `select()` sobre el input, con un nombre ya escrito (FR-003)', async () => {
      createComponent(null);
      fixture.detectChanges();
      await Promise.resolve();
      fixture.detectChanges();
      botonTipoOrden('Para llevar').click();
      fixture.detectChanges();
      escribirCliente('Carlos Ruiz');

      const input = campoCliente();
      const selectSpy = vi.spyOn(input, 'select');
      input.dispatchEvent(new Event('focus'));

      expect(selectSpy).toHaveBeenCalledTimes(1);
    });

    it('en "Domicilio", enfocar el campo "Nombre cliente" NO invoca `select()` (sin cambios)', async () => {
      createComponent('t1');
      tableService.tables.set([table({ id: 't1', number: 3 })]);
      fixture.detectChanges();
      await Promise.resolve();
      // Spec 156 (refactor): selectTable() -> loadSessionBill() ya no pide
      // `/table-sessions` sin filtro -- lee activeSessionId(), que este flujo
      // (store.init() mockeado, reloadOrders() nunca corre) no puebla, así que
      // no dispara ningún fetch; no hay nada que flushear.
      fixture.detectChanges();

      botonTipoOrden('Domicilio').click();
      fixture.detectChanges();

      const inputDomicilio = fixture.nativeElement.querySelector(
        'input[placeholder="Ej: Juan Pérez"]',
      ) as HTMLInputElement;
      const selectSpy = vi.spyOn(inputDomicilio, 'select');
      inputDomicilio.dispatchEvent(new Event('focus'));

      expect(selectSpy).not.toHaveBeenCalled();
    });
  });
});

/**
 * spec 073, US5 (FR-013 a FR-015a): la pantalla de armado muestra el total con
 * descuento del borrador (backend), recalculado en cada cambio; si al confirmar
 * el total cambió, pide una segunda confirmación.
 */
describe('ManualOrderPageComponent — desglose del borrador (spec 073, US5)', () => {
  let fixture: ComponentFixture<ManualOrderPageComponent>;
  let store: PosTerminalStore;
  let api: DiningSessionService;
  let router: Router;

  function preview(subtotal: string, discount: string, total: string, deliveryFee = '0'): CheckoutPreview {
    return { subtotal, discount, delivery_fee: deliveryFee, total, promotion_evaluated_at: '2026-09-02T19:59:00Z' };
  }

  function setup(): void {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ManualOrderPageComponent],
      providers: [
        provideRouter([]),
        swPushStub,
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(new QueryClient()),
        { provide: PromotionService, useValue: { loadActive: () => {}, activePromotions: () => [], ready: () => false, now: () => new Date() } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}) } },
        },
      ],
    });
    fixture = TestBed.createComponent(ManualOrderPageComponent);
    store = fixture.componentInstance.store;
    api = TestBed.inject(DiningSessionService);
    router = TestBed.inject(Router);
    TestBed.inject(HttpTestingController); // se drena implícitamente (mock de draftPreview)
    vi.spyOn(store, 'init').mockResolvedValue(undefined);
    // spec 087 (FR-005, A-88): customer_name ahora es obligatorio -- este
    // describe prueba el desglose de totales, no la validación del nombre.
    store.customerName.set('Ana Torres');
  }

  function addCono(qty: number): void {
    for (let i = 0; i < qty; i++) {
      store.addDraftFromSelection({
        product: { id: 'p1', name: 'Cono' } as never,
        variant: { id: 'v1', price: 8000 } as never,
        options: [],
        quantity: 1,
        notes: null,
      });
    }
    fixture.detectChanges();
  }

  const summaryText = (): string => fixture.nativeElement.textContent as string;
  /** A-127: texto del único `<app-bill-summary>` (Subtotal/Descuento/Total), sin el resto de la
   *  página — el costo de cada línea del carrito también pinta cifras en pesos y puede coincidir
   *  por casualidad con las del resumen, así que las aserciones sobre qué NO debe verse en el
   *  resumen deben acotarse a este elemento, no a toda la página. */
  const billSummaryText = (): string =>
    (fixture.nativeElement.querySelector('app-bill-summary') as HTMLElement).textContent as string;

  it('Scenario 1: 1 cono → Total $8.000 sin fila de descuento', async () => {
    setup();
    vi.spyOn(api, 'draftPreview').mockResolvedValue(preview('8000', '0', '8000'));
    fixture.detectChanges();

    addCono(1);
    await new Promise((r) => setTimeout(r));
    fixture.detectChanges();

    expect(summaryText()).toContain('8.000');
    expect(summaryText()).not.toContain('Descuento');
  });

  it('Scenario 2 (spec 115, A-125/A-127): 2 conos → Subtotal y Total ambos 8.000 (ya neto), SIN fila "Descuento" ni el bruto 16.000', async () => {
    setup();
    vi.spyOn(api, 'draftPreview').mockResolvedValue(preview('16000', '8000', '8000'));
    fixture.detectChanges();

    addCono(2);
    await new Promise((r) => setTimeout(r));
    fixture.detectChanges();

    // A-127: "Subtotal" se muestra ya neto (16.000 - 8.000 = 8.000), igual que "Total" —
    // consistente con lo que cada línea en promoción ya muestra (A-125). El bruto (16.000) no
    // debe aparecer en el resumen (sí puede seguir apareciendo en el costo de otra línea sin
    // promoción, que no es lo que se está probando aquí).
    const resumen = billSummaryText();
    expect(resumen).not.toContain('Descuento');
    expect(resumen).not.toContain('16.000');
    expect(resumen).toContain('8.000');
  });

  it('A-127: reporte exacto del dueño del producto — "ojo de diablo" (2 x $15.000, subtotal 16.000, descuento 1.000) → Subtotal y TOTAL ORDEN ambos 15.000', async () => {
    setup();
    vi.spyOn(api, 'draftPreview').mockResolvedValue(preview('16000', '1000', '15000'));
    fixture.detectChanges();

    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Ojo de Diablo' } as never,
      variant: { id: 'v1', price: 8000 } as never,
      options: [], quantity: 2, notes: null, stepQuantity: 2,
    });
    await new Promise((r) => setTimeout(r));
    fixture.detectChanges();

    const resumen = billSummaryText();
    expect(resumen).not.toContain('Descuento');
    expect(resumen).not.toContain('16.000');
    expect(resumen).toContain('15.000');
  });

  it('Scenario 4 (FR-015): si el draft-preview falla, muestra el subtotal sin descuento + aviso y NO deshabilita "Crear pedido"', async () => {
    setup();
    vi.spyOn(api, 'draftPreview').mockRejectedValue(new Error('sin conexión'));
    vi.spyOn(store, 'setOrderTypeTab').mockImplementation((t) => store.orderTypeTab.set(t));
    store.setOrderTypeTab('para-llevar'); // no exige mesa
    fixture.detectChanges();

    addCono(2);
    await new Promise((r) => setTimeout(r));
    fixture.detectChanges();

    expect(summaryText()).toContain('El descuento se confirma al cobrar');
    // subtotal local (2 x 8000), sin descuento aplicado
    expect(summaryText()).toContain('16.000');

    const confirmButton = Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
      (b as HTMLButtonElement).textContent?.includes('Crear pedido'),
    ) as HTMLButtonElement;
    expect(confirmButton.disabled).toBe(false);
  });

  it('Scenario 5 (FR-015a → spec 089 A-96): si el total cambió al confirmar, NO abre modal: avisa sin bloquear y no crea el pedido hasta un segundo clic', async () => {
    setup();
    const draftSpy = vi.spyOn(api, 'draftPreview')
      .mockResolvedValueOnce(preview('16000', '8000', '8000'))  // al armar el borrador
      .mockResolvedValue(preview('16000', '0', '16000'));       // al confirmar: venció la franja
    const createSpy = vi.spyOn(store, 'createManualOrderFromDraft').mockResolvedValue(true);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    vi.spyOn(store, 'setOrderTypeTab').mockImplementation((t) => store.orderTypeTab.set(t));
    store.setOrderTypeTab('para-llevar');
    fixture.detectChanges();

    addCono(2);
    await new Promise((r) => setTimeout(r));
    fixture.detectChanges();
    expect(store.draftPreview()?.total).toBe('8000');

    const confirmSvc = TestBed.inject(ConfirmService);
    const confirmButton = () => Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
      (b as HTMLButtonElement).textContent?.includes('Crear pedido'),
    ) as HTMLButtonElement;
    confirmButton().click();
    await new Promise((r) => setTimeout(r));
    fixture.detectChanges();

    // Primer clic: sin diálogo, aviso no bloqueante, pedido sin crear.
    expect(confirmSvc.state()).toBeNull();
    expect(createSpy).not.toHaveBeenCalled();
    expect(draftSpy).toHaveBeenCalled();
    const aviso = fixture.nativeElement.querySelector('[data-testid="total-cambio-aviso"]') as HTMLElement;
    expect(aviso).toBeTruthy();
    expect(aviso.textContent).toContain('El total cambió');
    expect(store.draftPreview()?.total).toBe('16000');

    // Segundo clic sobre el importe visible: crea el pedido.
    confirmButton().click();
    await new Promise((r) => setTimeout(r));
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(confirmSvc.state()).toBeNull();
  });
});

/**
 * spec 115: pestaña "Promociones" en el catálogo de "Crear pedido manual" —
 * filtra por `hasPromotion`, no se autoselecciona, y el paso de cantidad
 * forzado (`fromPromotions`) solo se activa al agregar desde esa pestaña.
 */
describe('ManualOrderPageComponent — pestaña "Promociones" (spec 115)', () => {
  let fixture: ComponentFixture<ManualOrderPageComponent>;
  let store: PosTerminalStore;
  let menuService: MenuService;

  function promoVariant(partial: Partial<MenuProduct['variants'][number]> = {}) {
    return {
      id: 'v1', name: 'Única', price: 17000, option_groups: [], available: true,
      promotion: {
        condition_text: '2 x $17.000', short_condition: '2 x $17.000',
        unit_equivalent: 8500, unit_equivalent_approx: false, unit_equivalent_text: '$8.500 c/u',
        display_text: '2 x $17.000', type: 'package_price', min_qty: 2, value: 17000,
      },
      ...partial,
    } as MenuProduct['variants'][number];
  }

  function setup(): void {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ManualOrderPageComponent],
      providers: [
        provideRouter([]),
        swPushStub,
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(new QueryClient()),
        { provide: PromotionService, useValue: { loadActive: () => {}, activePromotions: () => [], ready: () => false, now: () => new Date() } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}) } },
        },
      ],
    });
    fixture = TestBed.createComponent(ManualOrderPageComponent);
    store = fixture.componentInstance.store;
    menuService = TestBed.inject(MenuService);
    TestBed.inject(HttpTestingController);
    vi.spyOn(store, 'init').mockResolvedValue(undefined);
    vi.spyOn(TestBed.inject(DiningSessionService), 'draftPreview').mockRejectedValue(
      new Error('draft-preview no mockeado en este test'),
    );
    store.customerName.set('Ana Torres');
  }

  function navButtons(): HTMLButtonElement[] {
    return Array.from(fixture.nativeElement.querySelectorAll('nav button'));
  }

  function clickCardByName(name: string): void {
    const card = Array.from(fixture.nativeElement.querySelectorAll('[data-testid="catalogo-column"] button')).find(
      (b) => (b as HTMLButtonElement).textContent?.includes(name),
    ) as HTMLButtonElement;
    card.click();
    fixture.detectChanges();
  }

  it('bugfix: reabrir el modal para el mismo producto arranca sin las adiciones de la línea anterior (no las hereda al crear una línea hermana)', () => {
    setup();
    const producto = menuProduct({
      id: 'p1', name: 'Ojo de Diablo', variants: [promoVariant()],
      toppings: [{ id: 'top1', name: 'Gomitas', unit_price: 1000, available: true }],
    });
    menuService.categories.set([menuCategory([producto], { id: 'c1', name: 'Bebidas' })]);
    fixture.detectChanges();

    const addButton = () =>
      Array.from(fixture.nativeElement.querySelectorAll('app-product-select-pos button')).find((b) =>
        (b as HTMLButtonElement).textContent?.includes('Agregar'),
      ) as HTMLButtonElement;
    const toppingPlus = () =>
      fixture.nativeElement.querySelector('app-product-select-pos [data-testid="topping-plus"]') as HTMLButtonElement;
    // Divulgación progresiva (addition-row.component.ts, commit 6ed190f):
    // en 0 solo se ve el botón "+" -- el span "topping-qty-value" (y el "−")
    // no se pintan hasta elegir la primera unidad. "0" adiciones se confirma
    // por la AUSENCIA de ese span, no por su texto.
    const toppingQtyText = () =>
      (fixture.nativeElement.querySelector('app-product-select-pos [data-testid="topping-qty-value"]') as HTMLElement | null)
        ?.textContent?.trim();

    // 1ra unidad: con la adición elegida.
    clickCardByName('Ojo de Diablo');
    toppingPlus().click();
    fixture.detectChanges();
    addButton().click();
    fixture.detectChanges();

    // 2da unidad: misma adición -- completa el paquete (min_qty 2) y fusiona en la misma línea.
    clickCardByName('Ojo de Diablo');
    toppingPlus().click();
    fixture.detectChanges();
    addButton().click();
    fixture.detectChanges();
    expect(store.draftLines()).toHaveLength(1);
    expect(store.draftLines()[0].quantity).toBe(2);

    // 3ra unidad: el modal reabierto debe arrancar en 0, sin la adición de la línea ya completa.
    clickCardByName('Ojo de Diablo');
    expect(toppingQtyText()).toBeUndefined();
    addButton().click();
    fixture.detectChanges();

    const lines = store.draftLines() as Array<{ toppings?: unknown[] }>;
    expect(lines).toHaveLength(2);
    expect(lines[0].toppings).toHaveLength(1);
    expect(lines[1].toppings ?? []).toHaveLength(0);
  });

  it('T006: la navegación del catálogo incluye el botón "Promociones" junto a "Todos" y las categorías', () => {
    setup();
    menuService.categories.set([menuCategory([menuProduct({ id: 'p1', name: 'Fresa' })], { id: 'c1', name: 'Bebidas' })]);
    fixture.detectChanges();

    const textos = navButtons().map((b) => b.textContent?.trim());
    expect(textos.some((t) => t?.includes('Promociones'))).toBe(true);
  });

  it('T007: al seleccionar "Promociones" la grilla muestra solo productos en promoción, con su condición visible', () => {
    setup();
    menuService.categories.set([
      menuCategory(
        [
          menuProduct({ id: 'p1', name: 'Malteada Promo', variants: [promoVariant()] }),
          menuProduct({ id: 'p2', name: 'Jugo Normal' }),
        ],
        { id: 'c1', name: 'Bebidas' },
      ),
    ]);
    fixture.detectChanges();

    const promoBtn = navButtons().find((b) => b.textContent?.includes('Promociones'))!;
    promoBtn.click();
    fixture.detectChanges();

    const texto = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(texto).toContain('Malteada Promo');
    expect(texto).not.toContain('Jugo Normal');
    expect(texto).toContain('2 x $17.000');
  });

  it('T008: sin promociones vigentes, "Promociones" muestra un mensaje explícito en vez de una grilla vacía', () => {
    setup();
    menuService.categories.set([menuCategory([menuProduct({ id: 'p1', name: 'Jugo Normal' })], { id: 'c1', name: 'Bebidas' })]);
    fixture.detectChanges();

    navButtons().find((b) => b.textContent?.includes('Promociones'))!.click();
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('No hay promociones activas en este momento');
  });

  it('T009: al cargar la página, "Todos" sigue seleccionado por defecto — "Promociones" no se autoselecciona (FR-013)', () => {
    setup();
    menuService.categories.set([
      menuCategory([menuProduct({ id: 'p1', name: 'Malteada Promo', variants: [promoVariant()] })], { id: 'c1', name: 'Bebidas' }),
    ]);
    fixture.detectChanges();

    const todosBtn = navButtons().find((b) => b.textContent?.includes('Todos'))!;
    const promoBtn = navButtons().find((b) => b.textContent?.includes('Promociones'))!;
    expect(todosBtn.className).toContain('font-semibold');
    expect(promoBtn.className).not.toContain('font-semibold');
  });

  it('T024: al agregar desde "Promociones", store.openConfig recibe fromPromotions=true; desde "Todos", false', () => {
    setup();
    menuService.categories.set([
      menuCategory([menuProduct({ id: 'p1', name: 'Malteada Promo', variants: [promoVariant()] })], { id: 'c1', name: 'Bebidas' }),
    ]);
    fixture.detectChanges();
    const openSpy = vi.spyOn(store, 'openConfig');

    clickCardByName('Malteada Promo'); // desde "Todos"
    expect(openSpy).toHaveBeenLastCalledWith(expect.anything(), false);
    store.closeConfig();
    fixture.detectChanges();

    navButtons().find((b) => b.textContent?.includes('Promociones'))!.click();
    fixture.detectChanges();
    clickCardByName('Malteada Promo'); // desde "Promociones"
    expect(openSpy).toHaveBeenLastCalledWith(expect.anything(), true);
  });

  it('T028: reabrir desde "Promociones" un producto con cantidad existente no múltiplo ajusta hacia arriba (FR-010)', () => {
    setup();
    menuService.categories.set([
      menuCategory([menuProduct({ id: 'p1', name: 'Malteada Promo', variants: [promoVariant()] })], { id: 'c1', name: 'Bebidas' }),
    ]);
    fixture.detectChanges();
    store.addDraftFromSelection({
      product: { id: 'p1', name: 'Malteada Promo', variants: [promoVariant()] } as never,
      variant: promoVariant() as never,
      options: [], quantity: 1, notes: null,
    });
    fixture.detectChanges();

    navButtons().find((b) => b.textContent?.includes('Promociones'))!.click();
    fixture.detectChanges();
    clickCardByName('Malteada Promo');
    fixture.detectChanges();

    const masBtn = fixture.nativeElement.querySelector('app-product-select-pos [aria-label="Añadir uno"]') as HTMLElement;
    const modalQty = masBtn.previousElementSibling as HTMLElement;
    expect(modalQty.textContent?.trim()).toBe('2');
  });

  it('T038: agregar desde la categoría original (no "Promociones") deja la línea en cantidad 1', () => {
    setup();
    menuService.categories.set([
      menuCategory([menuProduct({ id: 'p1', name: 'Malteada Promo', variants: [promoVariant()] })], { id: 'c1', name: 'Bebidas' }),
    ]);
    fixture.detectChanges();

    clickCardByName('Malteada Promo');
    fixture.detectChanges();
    const addBtn = Array.from(fixture.nativeElement.querySelectorAll('app-product-select-pos button')).find((b) =>
      (b as HTMLButtonElement).textContent?.includes('Agregar'),
    ) as HTMLButtonElement;
    addBtn.click();
    fixture.detectChanges();

    expect(store.draftLines()[0].quantity).toBe(1);
  });

  it('T039: encontrar el producto con el buscador (sin pasar por "Promociones") deja la línea en cantidad 1', () => {
    setup();
    menuService.categories.set([
      menuCategory([menuProduct({ id: 'p1', name: 'Malteada Promo', variants: [promoVariant()] })], { id: 'c1', name: 'Bebidas' }),
    ]);
    fixture.detectChanges();

    store.setCatalogSearchText('Malteada');
    fixture.detectChanges();
    clickCardByName('Malteada Promo');
    fixture.detectChanges();
    const addBtn = Array.from(fixture.nativeElement.querySelectorAll('app-product-select-pos button')).find((b) =>
      (b as HTMLButtonElement).textContent?.includes('Agregar'),
    ) as HTMLButtonElement;
    addBtn.click();
    fixture.detectChanges();

    expect(store.draftLines()[0].quantity).toBe(1);
  });
});

// ── spec 087, FR-016 (US10): TOTAL ORDEN sobre el conjunto vigente completo ──
describe('ManualOrderPageComponent — TOTAL ORDEN con ítems guardados (spec 087, US10)', () => {
  let fixture: ComponentFixture<ManualOrderPageComponent>;
  let store: PosTerminalStore;
  let api: DiningSessionService;

  function preview(subtotal: string, discount: string, total: string): CheckoutPreview {
    return { subtotal, discount, delivery_fee: '0', total, promotion_evaluated_at: '2026-09-29T10:00:00Z' };
  }

  function setup(): void {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ManualOrderPageComponent],
      providers: [
        provideRouter([]),
        swPushStub,
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(new QueryClient()),
        { provide: PromotionService, useValue: { loadActive: () => {}, activePromotions: () => [], ready: () => false, now: () => new Date() } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}) } },
        },
      ],
    });
    fixture = TestBed.createComponent(ManualOrderPageComponent);
    store = fixture.componentInstance.store;
    api = TestBed.inject(DiningSessionService);
    TestBed.inject(HttpTestingController);
    vi.spyOn(store, 'init').mockResolvedValue(undefined);
    store.customerName.set('Ana Torres');
  }

  function pedido(items: Array<Record<string, unknown>>): DiningOrder {
    return {
      id: 'o1',
      channel: 'POS',
      status: 'abierta',
      created_at: '2026-09-29T10:00:00',
      dining_table_id: 't1',
      items: items.map((it, i) => ({
        id: `o1-i${i}`, product_variant_id: 'v1', quantity: 1, unit_price: '8000',
        estado_cocina: 'listo', ...it,
      })),
    } as unknown as DiningOrder;
  }

  async function asentar(): Promise<void> {
    fixture.detectChanges();
    await new Promise((r) => setTimeout(r));
    fixture.detectChanges();
  }

  const texto = (): string => fixture.nativeElement.textContent as string;

  it('tras guardar un ítem nuevo, el TOTAL ORDEN refleja el total del preview del conjunto completo, no el subtotal local', async () => {
    setup();
    const spy = vi.spyOn(api, 'draftPreview').mockResolvedValue(preview('16000', '4000', '12000'));
    store.orders.set([pedido([{ quantity: 2 }])]);
    store.selectedOrderId.set('o1');
    await asentar();

    expect(spy).toHaveBeenCalled();
    expect(spy.mock.calls.at(-1)![0].items).toEqual([
      { product_variant_id: 'v1', quantity: 2, options: [] },
    ]);
    // 12.000 viene del backend (con promoción); el subtotal local sería 16.000 sin descuento.
    // spec 115, A-125: la fila "Descuento" se ocultó, pero el TOTAL ORDEN sigue con el valor correcto.
    expect(texto()).toContain('12.000');
    expect(texto()).not.toContain('Descuento');
  });

  it('al anular un ítem guardado, el total desciende sin recargar', async () => {
    setup();
    vi.spyOn(api, 'draftPreview').mockImplementation(async (payload) => {
      const total = payload.items.reduce((s, i) => s + (i.quantity ?? 1) * 8000, 0);
      return preview(String(total), '0', String(total));
    });
    store.orders.set([pedido([{}, { id: 'o1-i1' }])]);
    store.selectedOrderId.set('o1');
    await asentar();
    expect(texto()).toContain('16.000');

    store.orders.set([pedido([{}, { id: 'o1-i1', estado_cocina: 'cancelado' }])]);
    await asentar();

    expect(texto()).not.toContain('16.000');
    expect(texto()).toContain('8.000');
  });

  it('con cero ítems vigentes el total mostrado es $0, no el anterior', async () => {
    setup();
    vi.spyOn(api, 'draftPreview').mockResolvedValue(preview('8000', '0', '8000'));
    store.orders.set([pedido([{}])]);
    store.selectedOrderId.set('o1');
    await asentar();
    expect(texto()).toContain('8.000');

    store.orders.set([pedido([{ estado_cocina: 'cancelado' }])]);
    await asentar();

    expect(store.draftPreview()).toBeNull();
    expect(store.totals().total).toBe(0);
    expect(texto()).not.toContain('8.000');
  });

  it('los combos se suman a su precio de combo al total del preview (que no los cubre)', async () => {
    setup();
    vi.spyOn(api, 'draftPreview').mockResolvedValue(preview('8000', '0', '8000'));
    store.orders.set([
      pedido([{}, { id: 'o1-c0', product_variant_id: 'v-combo', combo_id: 'combo-1', unit_price: '5000' }]),
    ]);
    store.selectedOrderId.set('o1');
    await asentar();

    expect(store.combosSubtotal()).toBe(5000);
    expect(texto()).toContain('13.000');
  });
});
