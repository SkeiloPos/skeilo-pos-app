import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { QueryClient, provideTanStackQuery } from '@tanstack/angular-query-experimental';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { vi } from 'vitest';
import type { CdkDragDrop } from '@angular/cdk/drag-drop';
import type { VariantDraft } from '../interfaces/product.interface';
import { environment } from '../../../../environments/environment';
import { ProductFormComponent } from './product-form.component';
import { CategoryService } from '../../categories/services/category.service';
import { InventoryService } from '../../inventory/services/inventory.service';
import { OptionGroupService } from '../../option-groups/services/option-group.service';
import { UnitMeasureService } from '../../../core/services/unit-measure.service';
import { ConfirmService } from '../../../shared/molecules/feedback/confirm.service';
import { PlanSummaryService } from '../../plan/services/plan-summary.service';
import { PlanSummary } from '../../plan/interfaces/plan-summary.interface';
import { PresentationService } from '../../presentations/services/presentation.service';
import type { Presentation } from '../../presentations/interfaces/presentation.interface';
import { SearchableSelectComponent } from '../../../shared/molecules/searchable-select/searchable-select.component';

const API = environment.apiBaseUrl;
const PRODUCTS = `${API}/products`;
const VARIANTS = `${API}/variants`;

function makeSummary(partial: Partial<PlanSummary>): PlanSummary {
  return {
    plan_name: 'Pro',
    ciclo_facturacion: 'mensual',
    plan_vence_en: null,
    vencido: false,
    resources: {},
    modules: { inventario: true, promociones: true, cocina: false },
    ...partial,
  };
}

/**
 * Por defecto, plan CON el módulo Inventario -- así los tests de spec 027 (switch
 * habilitado, sin gating por plan en juego) siguen pasando sin tocarlos. Los tests de
 * gating por plan (spec 064, US5) lo redefinen explícitamente a `inventario: false`.
 */
const planSummary = signal<PlanSummary | null>(makeSummary({}));

/**
 * Doble de `PlanSummaryService` con el mismo `includes()` fail-closed de la real (spec 141): lee el signal,
 * así que dentro de un `effect` del componente es reactivo igual que en producción.
 */
const fakePlanSummaryService = {
  summary: planSummary,
  includes: (key: keyof PlanSummary['modules']): boolean => {
    const s = planSummary();
    return s !== null && !s.vencido && s.modules[key] === true;
  },
};

/** Drain pending microtasks so the next request in a chained flow gets dispatched. */
const tick = () => new Promise((r) => setTimeout(r, 0));

/**
 * Los cuatro servicios de datos de referencia (categorías, insumos, unidades, grupos
 * de opciones) no son lo que este spec verifica — son colaboradores. Se reemplazan por
 * fakes livianos para no depender de la sincronización real de sus queries de
 * TanStack, dejando `ProductService` como el único backend real de HTTP en juego.
 */
class FakeCategoryService {
  allCategories = signal<{ id: string; name: string }[]>([{ id: 'c1', name: 'Helados' }]);
  loadAllCategories(): void {}
  /** spec 102: búsqueda remota del picker de Categoría — por defecto, sin resultados. */
  searchActiveCategories(_query: string): Promise<{ id: string; name: string }[]> {
    return Promise.resolve([]);
  }
}
class FakeInventoryService {
  allItems = signal<{ id: string; name: string }[]>([]);
  /** spec 102: insumos resueltos por id porque no estaban en `allItems()`. */
  resolvedExtraItems = signal<{ id: string; name: string }[]>([]);
  loadAllItems(): void {}
  /** spec 098: búsqueda remota del picker de "Insumos fijos" — por defecto, sin resultados. */
  searchActiveItems(_query: string): Promise<{ id: string; name: string }[]> {
    return Promise.resolve([]);
  }
  /** spec 102: por defecto no-op; los tests de Historia 1 lo espían/sobrescriben. */
  resolveMissingItems(_ids: string[]): Promise<void> {
    return Promise.resolve();
  }
}
class FakeUnitMeasureService {
  unitMeasures = signal<unknown[]>([]);
  async loadUnitMeasures(): Promise<void> {}
}
class FakeOptionGroupService {
  groups = signal<unknown[]>([]);
  async loadGroups(): Promise<void> {}
}
/** spec 084 (US1): presentaciones activas de prueba para el `<select>` de cada fila. */
class FakePresentationService {
  allPresentations = signal<Presentation[]>([
    { id: 'p-grande', name: 'Grande', active: true, created_at: '2026-01-01T00:00:00' },
    { id: 'p-mediana', name: 'Mediana', active: true, created_at: '2026-01-01T00:00:00' },
    { id: 'p-pequena', name: 'Pequeña', active: true, created_at: '2026-01-01T00:00:00' },
  ]);
  loadAllPresentations(): void {}
  /** spec 102: búsqueda remota del picker de Presentación — por defecto, sin resultados. */
  searchActivePresentations(_query: string): Promise<Presentation[]> {
    return Promise.resolve([]);
  }
}

describe('ProductFormComponent', () => {
  let fixture: ComponentFixture<ProductFormComponent>;
  let component: ProductFormComponent;
  let http: HttpTestingController;
  let navigate: ReturnType<typeof vi.fn>;

  /** Arranca el componente en modo "producto nuevo" (sin `id` en la ruta). */
  async function createNew(): Promise<void> {
    navigate = vi.fn().mockResolvedValue(true);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ProductFormComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(
          new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } }),
        ),
        { provide: CategoryService, useClass: FakeCategoryService },
        { provide: InventoryService, useClass: FakeInventoryService },
        { provide: UnitMeasureService, useClass: FakeUnitMeasureService },
        { provide: OptionGroupService, useClass: FakeOptionGroupService },
        { provide: PresentationService, useClass: FakePresentationService },
        { provide: PlanSummaryService, useValue: fakePlanSummaryService },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({}) } },
        },
        { provide: Router, useValue: { navigate } },
      ],
    });
    fixture = TestBed.createComponent(ProductFormComponent);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges(); // dispara ngOnInit
    await tick();
    await tick();
    await tick();
    fixture.detectChanges();
  }

  afterEach(() => http.verify());
  beforeEach(() => planSummary.set(makeSummary({})));

  // HU-008b: ya no es un <button role="switch"> nativo, sino app-switch (biblioteca de
  // componentes); el título dinámico queda en el host del componente, no en su <input> interno.
  const switchButton = (): HTMLInputElement =>
    fixture.nativeElement.querySelector('app-switch[title*="descuenta insumos"] input[role="switch"]');

  const text = (): string => fixture.nativeElement.textContent as string;

  it('un producto nuevo abre con el switch de inventario apagado por defecto', async () => {
    await createNew();

    expect(component.draft().tracks_inventory).toBe(false);
    expect(switchButton().getAttribute('aria-checked')).toBe('false');
  });

  it('la sección de insumos fijos aparece deshabilitada mientras el switch está apagado, pero "Sabores a elegir" sigue disponible (spec 064, FR-006)', async () => {
    await createNew();

    expect(text()).not.toContain('Insumos fijos');
    // A diferencia del comportamiento anterior a spec 064: "Sabores a elegir" (selector
    // de grupo, min/max) ya NO depende del switch de inventario -- un producto sin
    // inventario puede seguir ofreciendo sabores/toppings con precio.
    expect(text()).toContain('Sabores a elegir');
    expect(text()).toContain('Activa "Maneja inventario"');
  });

  it('activar el switch habilita la sección de insumos fijos y la parte de inventario de "Sabores a elegir"', async () => {
    await createNew();

    switchButton().click();
    fixture.detectChanges();

    expect(component.draft().tracks_inventory).toBe(true);
    expect(text()).toContain('Insumos fijos');
    expect(text()).toContain('Sabores a elegir');
    expect(text()).not.toContain('Activa "Maneja inventario"');
  });

  it('sin inventario, se puede agregar un grupo de opciones y fijar min/max, pero no aparece el input de cantidad ni el detalle de insumo', async () => {
    await createNew();
    const localId = component.activeVariant()!.localId;

    component.addGroup(localId);
    component.setGroupField(localId, 0, 'option_group_id', 'g1');
    component.setGroupField(localId, 0, 'min_select', 1);
    component.setGroupField(localId, 0, 'max_select', 1);
    fixture.detectChanges();

    expect(component.activeVariant()!.optionGroups.length).toBe(1);
    expect(component.activeVariant()!.optionGroups[0].option_group_id).toBe('g1');
    expect(text()).toContain('elige');
    // "descuenta" (verbo) también aparece en la descripción siempre visible del switch
    // ("...este producto descuenta al venderse") -- se verifica la frase completa que
    // solo existe junto al input de cantidad_per_option, para no dar un falso negativo.
    expect(text()).not.toContain('por cada uno');
    expect(text()).not.toContain('Descuenta de:');
  });

  it('activar el switch sobre un grupo ya elegido revela la cantidad de consumo y el detalle de insumo', async () => {
    await createNew();
    const localId = component.activeVariant()!.localId;
    component.addGroup(localId);
    component.setGroupField(localId, 0, 'option_group_id', 'g1');
    fixture.detectChanges();

    switchButton().click();
    fixture.detectChanges();

    expect(text()).toContain('por cada uno');
    expect(text()).toContain('Descuenta de:');
  });

  it('advierte de inmediato si el switch está activado y ninguna presentación tiene insumos (FR-013)', async () => {
    await createNew();
    expect(text()).not.toContain('no podrá venderse');

    switchButton().click();
    fixture.detectChanges();

    expect(text()).toContain('Este producto no podrá venderse hasta que se le configure al menos un insumo');
  });

  it('la advertencia desaparece en cuanto se agrega un insumo fijo', async () => {
    await createNew();
    switchButton().click();
    fixture.detectChanges();
    expect(component.showsInventoryWarning()).toBe(true);

    component.addRecipeLine(component.activeVariant()!.localId);
    component.setRecipeField(component.activeVariant()!.localId, 0, 'inventory_item_id', 'i1');
    component.setRecipeField(component.activeVariant()!.localId, 0, 'quantity', 1);
    fixture.detectChanges();

    expect(component.showsInventoryWarning()).toBe(false);
    expect(text()).not.toContain('no podrá venderse');
  });

  /** Enciende el switch y agrega un insumo fijo a la presentación activa. */
  function activarConInsumo(): void {
    switchButton().click();
    fixture.detectChanges();
    const localId = component.activeVariant()!.localId;
    component.addRecipeLine(localId);
    component.setRecipeField(localId, 0, 'inventory_item_id', 'i1');
    component.setRecipeField(localId, 0, 'quantity', 1);
    fixture.detectChanges();
  }

  it('apagar el switch de un producto sin insumos configurados no pide confirmación', async () => {
    await createNew();
    switchButton().click(); // enciende, sin insumos
    fixture.detectChanges();

    const confirm = TestBed.inject(ConfirmService);
    switchButton().click(); // apaga
    fixture.detectChanges();

    expect(confirm.state()).toBeNull();
    expect(component.draft().tracks_inventory).toBe(false);
  });

  it('apagar el switch con insumos configurados pide confirmación explícita (FR-014)', async () => {
    await createNew();
    activarConInsumo();

    const confirm = TestBed.inject(ConfirmService);
    switchButton().click(); // intenta apagar
    fixture.detectChanges();

    expect(confirm.state()).not.toBeNull();
    expect(confirm.state()?.title).toContain('Desactivar');
    // El switch todavía no cambió: la confirmación está pendiente de respuesta.
    expect(component.draft().tracks_inventory).toBe(true);
  });

  it('cancelar la confirmación deja el switch activado y los insumos intactos', async () => {
    await createNew();
    activarConInsumo();
    const confirm = TestBed.inject(ConfirmService);

    switchButton().click();
    fixture.detectChanges();
    confirm.respond(false);
    await tick();
    fixture.detectChanges();

    expect(component.draft().tracks_inventory).toBe(true);
    expect(component.activeVariant()!.recipe.length).toBe(1);
    expect(text()).toContain('Insumos fijos');
  });

  it('aceptar la confirmación apaga el switch sin borrar los insumos, y reactivar no vuelve a preguntar', async () => {
    await createNew();
    activarConInsumo();
    const confirm = TestBed.inject(ConfirmService);

    switchButton().click();
    fixture.detectChanges();
    confirm.respond(true);
    await tick();
    fixture.detectChanges();

    expect(component.draft().tracks_inventory).toBe(false);
    expect(component.activeVariant()!.recipe.length).toBe(1); // insumo conservado en memoria
    expect(text()).not.toContain('Insumos fijos'); // sección deshabilitada

    // Reactivar el switch: no pide confirmación y muestra el insumo tal como quedó.
    switchButton().click();
    fixture.detectChanges();

    expect(confirm.state()).toBeNull();
    expect(component.draft().tracks_inventory).toBe(true);
    expect(component.activeVariant()!.recipe.length).toBe(1);
    expect(text()).toContain('Insumos fijos');
  });

  it('el selector de "Insumos fijos" busca en el servidor: encuentra un insumo aunque no esté en la lista ya cargada (spec 098)', async () => {
    await createNew();
    switchButton().click();
    fixture.detectChanges();
    const localId = component.activeVariant()!.localId;
    component.addRecipeLine(localId);
    fixture.detectChanges();

    // `allItems()` (la lista cargada por defecto) sigue vacía -- simula exactamente el
    // caso reportado: un insumo que existe y está activo, pero fuera de la página ya
    // cargada. La búsqueda remota es la única forma de encontrarlo.
    const inventoryService = TestBed.inject(InventoryService) as unknown as FakeInventoryService;
    const insumoLejano = { id: 'i-105', name: 'QUESO MOZARELA BLOQUE X 2500 GRAMOS' };
    inventoryService.searchActiveItems = vi.fn().mockResolvedValue([insumoLejano]);

    // Spec 102: ya no es el único `app-searchable-select` del formulario (categoría y
    // presentación también lo usan ahora) -- se identifica por su placeholder.
    const picker = fixture.debugElement
      .queryAll(By.directive(SearchableSelectComponent))
      .find((el) => el.componentInstance.placeholder === 'Insumo…');
    expect(picker).toBeTruthy();
    const searchFn = picker!.componentInstance.search as
      | ((q: string) => Promise<{ id: string; label: string }[]>)
      | undefined;
    expect(searchFn).toBeTruthy();

    const resultado = await searchFn!('mozar');

    expect(inventoryService.searchActiveItems).toHaveBeenCalledWith('mozar');
    expect(resultado).toEqual([{ id: 'i-105', label: 'QUESO MOZARELA BLOQUE X 2500 GRAMOS' }]);
  });

  // ── Historia 3 (spec 102): búsqueda remota en categorías y presentaciones ─

  it('el selector de Categoría busca en el servidor: encuentra una categoría aunque no esté en allCategories() (D3)', async () => {
    await createNew();

    const categoryService = TestBed.inject(CategoryService) as unknown as FakeCategoryService;
    const categoriaLejana = { id: 'cat-105', name: 'Postres fríos' };
    categoryService.searchActiveCategories = vi.fn().mockResolvedValue([categoriaLejana]);

    const picker = fixture.debugElement
      .queryAll(By.directive(SearchableSelectComponent))
      .find((el) => el.componentInstance.placeholder === 'Seleccionar categoría…')!;
    expect(picker).toBeTruthy();
    const searchFn = picker.componentInstance.search as (
      q: string,
    ) => Promise<{ id: string; label: string }[]>;

    const resultado = await searchFn('postre');

    expect(categoryService.searchActiveCategories).toHaveBeenCalledWith('postre');
    expect(resultado).toEqual([{ id: 'cat-105', label: 'Postres fríos' }]);
  });

  it('el selector de Presentación de una fila busca en el servidor: encuentra una presentación aunque no esté en allPresentations() (D3)', async () => {
    await createEdit('p9', true);

    const presentationService = TestBed.inject(
      PresentationService,
    ) as unknown as FakePresentationService;
    const presentacionLejana = { id: 'pres-105', name: 'Familiar 32 onz', active: true, created_at: '2026-01-01T00:00:00' };
    presentationService.searchActivePresentations = vi.fn().mockResolvedValue([presentacionLejana]);

    const v1 = component.draft().variants[0];
    const row = variantRow(v1.localId);
    const picker = fixture.debugElement
      .queryAll(By.directive(SearchableSelectComponent))
      .find(
        (el) =>
          row.contains(el.nativeElement as Node) &&
          el.componentInstance.placeholder === 'Elige una presentación',
      )!;
    expect(picker).toBeTruthy();
    const searchFn = picker.componentInstance.search as (
      q: string,
    ) => Promise<{ id: string; label: string }[]>;

    const resultado = await searchFn('familiar');

    expect(presentationService.searchActivePresentations).toHaveBeenCalledWith('familiar');
    expect(resultado).toEqual([{ id: 'pres-105', label: 'Familiar 32 onz' }]);
  });

  it('el selector de Categoría conserva visible la categoría ya elegida aunque quede fuera de allCategories() (D4)', async () => {
    navigate = vi.fn().mockResolvedValue(true);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ProductFormComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(
          new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } }),
        ),
        { provide: CategoryService, useClass: FakeCategoryService },
        { provide: InventoryService, useClass: FakeInventoryService },
        { provide: UnitMeasureService, useClass: FakeUnitMeasureService },
        { provide: OptionGroupService, useClass: FakeOptionGroupService },
        { provide: PresentationService, useClass: FakePresentationService },
        { provide: PlanSummaryService, useValue: fakePlanSummaryService },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'p9' }) } },
        },
        { provide: Router, useValue: { navigate } },
      ],
    });
    fixture = TestBed.createComponent(ProductFormComponent);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);

    fixture.detectChanges();
    await tick();

    // 'cat-105' no está en allCategories() (FakeCategoryService solo trae 'c1' = Helados):
    // simula estar fuera de los primeros 100.
    http.expectOne(`${PRODUCTS}/p9`).flush({
      id: 'p9',
      category_id: 'cat-105',
      category_name: 'Postres fríos',
      name: 'Cono doble',
      description: null,
      preparation_type: 'prepared',
      image_url: null,
      active: true,
      available: true,
      tracks_inventory: false,
      created_at: '2026-08-19T00:00:00',
      variants: [],
      deactivated: [],
    });
    await tick();
    fixture.detectChanges();
    await tick();
    fixture.detectChanges();

    expect(component.draft().category_id).toBe('cat-105');
    expect(component.categoryOptions()).toContainEqual({ id: 'cat-105', label: 'Postres fríos' });

    const picker = fixture.debugElement
      .queryAll(By.directive(SearchableSelectComponent))
      .find((el) => el.componentInstance.placeholder === 'Seleccionar categoría…')!;
    const boton = (picker.nativeElement as HTMLElement).querySelector('button')!;
    expect(boton.textContent).toContain('Postres fríos');
  });

  it('guardar un producto nuevo sin insumos no produce ningún error de validación', async () => {
    await createNew();
    component.setField('name', 'Domicilio');
    component.setField('category_id', 'c1');
    fixture.detectChanges();

    const savePromise = component.save();

    // Spec 043: una sola petición trae el producto y su única variante (con su receta/
    // grupos vacíos). Spec 084 (A-79): `presentation_id: null` = "Presentación única",
    // que el backend resuelve. Spec 099: `name` siempre viaja, `''` por defecto.
    const created = http.expectOne(PRODUCTS);
    expect(created.request.method).toBe('POST');
    expect(created.request.body.tracks_inventory).toBe(false);
    expect(created.request.body.variants).toEqual([
      { price: 0, presentation_id: null, name: '', recipe: [], option_groups: [] },
    ]);
    created.flush({
      id: 'p1',
      category_id: 'c1',
      name: 'Domicilio',
      description: null,
      preparation_type: 'prepared',
      image_url: null,
      active: true,
      available: true,
      tracks_inventory: false,
      created_at: '2026-08-19T00:00:00',
      variants: [],
    });

    await savePromise;
    expect(component.service.error()).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/dashboard/products']);
  });

  // ── Bug 4 — "Copiar insumos" solo con inventario activo (FR-021 a FR-024) ─

  /** Arranca en modo edición para `id`, con dos presentaciones ya guardadas
   *  (una con un insumo) y `tracks_inventory` según `tracksInventory`. */
  async function createEdit(id: string, tracksInventory: boolean): Promise<void> {
    navigate = vi.fn().mockResolvedValue(true);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ProductFormComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(
          new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } }),
        ),
        { provide: CategoryService, useClass: FakeCategoryService },
        { provide: InventoryService, useClass: FakeInventoryService },
        { provide: UnitMeasureService, useClass: FakeUnitMeasureService },
        { provide: OptionGroupService, useClass: FakeOptionGroupService },
        { provide: PresentationService, useClass: FakePresentationService },
        { provide: PlanSummaryService, useValue: fakePlanSummaryService },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id }) } },
        },
        { provide: Router, useValue: { navigate } },
      ],
    });
    fixture = TestBed.createComponent(ProductFormComponent);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges(); // dispara ngOnInit
    await tick();

    // Spec 103: receta y grupos de opciones ya vienen embebidos por variante en la misma
    // respuesta de detalle -- v1 ya tiene un insumo guardado; v2 no.
    http.expectOne(`${PRODUCTS}/${id}`).flush({
      id,
      category_id: 'c1',
      name: 'Cono doble',
      description: null,
      preparation_type: 'prepared',
      image_url: null,
      active: true,
      available: true,
      tracks_inventory: tracksInventory,
      created_at: '2026-08-19T00:00:00',
      variants: [
        {
          id: 'v1', product_id: id, sku: null, price: '8000', active: true,
          presentation_id: 'p-grande', presentation_name: 'Grande',
          recipe: [{ id: 'r1', inventory_item_id: 'i1', quantity: '1' }],
          option_groups: [],
        },
        {
          id: 'v2', product_id: id, sku: null, price: '5000', active: true,
          presentation_id: 'p-pequena', presentation_name: 'Pequeña',
          recipe: [], option_groups: [],
        },
      ],
      // Ajuste posterior a la spec 103: las desactivadas ya vienen en la misma
      // respuesta -- ya no hace falta un segundo `GET /products/{id}/variants`.
      deactivated: [] as unknown[],
    });
    await tick();
    fixture.detectChanges();
  }

  /** El botón "Copiar insumos..." de la presentación activa, o `null` si no está. */
  const copyButton = (): HTMLButtonElement | null =>
    (Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[]).find(
      (b) => b.textContent?.includes('Copiar insumos'),
    ) ?? null;

  // Spec 064 cambia deliberadamente el criterio de visibilidad de este botón: antes
  // (spec 027) exigía `tracks_inventory=true` porque copiaba "insumos y sabores" y
  // ambos vivían detrás del mismo switch. Ahora "Sabores a elegir" (selector de grupo,
  // min/max) ya no depende del switch (FR-006) -- el botón sigue teniendo sentido sin
  // inventario (copiar a qué grupos ofrece cada tamaño), así que su condición pasa a
  // ser solo `hasSizes && variants.length > 1`, sin importar `tracks_inventory`.

  it('el botón "Copiar insumos..." aparece con hasSizes && variants.length > 1, aunque tracks_inventory esté apagado', async () => {
    await createNew();
    component.toggleHasSizes(); // hasSizes=true, 3 variantes — switch de inventario sigue apagado
    fixture.detectChanges();

    expect(component.draft().tracks_inventory).toBe(false);
    expect(component.draft().hasSizes && component.draft().variants.length > 1).toBe(true);
    expect(copyButton()).not.toBeNull();
  });

  it('el botón "Copiar insumos..." también aparece con tracks_inventory=true, en las mismas condiciones', async () => {
    await createNew();
    component.toggleHasSizes();
    await component.toggleTracksInventory();
    fixture.detectChanges();

    expect(component.draft().tracks_inventory).toBe(true);
    expect(copyButton()).not.toBeNull();
    expect(copyButton()!.textContent).toContain('Copiar insumos');
  });

  it('el botón no depende de toggleTracksInventory(): permanece visible al encender y apagar', async () => {
    await createNew();
    component.toggleHasSizes();
    fixture.detectChanges();
    expect(copyButton()).not.toBeNull();

    await component.toggleTracksInventory(); // enciende
    fixture.detectChanges();
    expect(copyButton()).not.toBeNull();

    await component.toggleTracksInventory(); // apaga (sin insumos configurados: no pide confirmación)
    fixture.detectChanges();
    expect(copyButton()).not.toBeNull();
  });

  it('en edición, el botón aparece igual con tracks_inventory=false o =true', async () => {
    await createEdit('p9', false);
    expect(component.draft().hasSizes).toBe(true); // 2 variantes ya guardadas
    expect(copyButton()).not.toBeNull();
  });

  it('en edición, con tracks_inventory=true el botón aparece igual que en creación', async () => {
    await createEdit('p9', true);

    expect(component.draft().hasSizes).toBe(true);
    expect(copyButton()).not.toBeNull();
  });

  it('"Copiar insumos..." pide confirmación vía ConfirmService (no el confirm() nativo) y aplica la copia al aceptar', async () => {
    await createEdit('p9', true); // v1 (Grande) ya trae un insumo; v2 (Pequeña) no tiene ninguno
    const confirm = TestBed.inject(ConfirmService);
    const [source, other] = component.draft().variants;
    expect(source.recipe).toHaveLength(1);
    expect(other.recipe).toHaveLength(0);

    const promise = component.copyConfigToOthers(source.localId);

    expect(confirm.state()).not.toBeNull();
    expect(confirm.state()?.title).toContain('Copiar');
    expect(component.draft().variants.find((v) => v.localId === other.localId)!.recipe).toHaveLength(0);

    confirm.respond(true);
    await promise;

    expect(component.draft().variants.find((v) => v.localId === other.localId)!.recipe).toHaveLength(1);
  });

  it('cancelar la confirmación de "Copiar insumos..." no cambia nada', async () => {
    await createEdit('p9', true);
    const confirm = TestBed.inject(ConfirmService);
    const [source, other] = component.draft().variants;

    const promise = component.copyConfigToOthers(source.localId);
    confirm.respond(false);
    await promise;

    expect(component.draft().variants.find((v) => v.localId === other.localId)!.recipe).toHaveLength(0);
  });

  // ── Eliminar un tamaño (confirmación cuando hay datos configurados) ──────

  it('eliminar un tamaño sin insumos ni sabores no pide confirmación', async () => {
    await createNew();
    component.toggleHasSizes();
    fixture.detectChanges();
    const confirm = TestBed.inject(ConfirmService);
    const before = component.draft().variants.length;

    await component.removeVariant(component.draft().variants[1].localId);

    expect(confirm.state()).toBeNull();
    expect(component.draft().variants.length).toBe(before - 1);
  });

  it('eliminar un tamaño con insumos fijos configurados pide confirmación', async () => {
    await createNew();
    component.toggleHasSizes();
    fixture.detectChanges();
    const target = component.draft().variants[1];
    component.addRecipeLine(target.localId);
    fixture.detectChanges();
    const confirm = TestBed.inject(ConfirmService);
    const before = component.draft().variants.length;

    const promise = component.removeVariant(target.localId);

    expect(confirm.state()).not.toBeNull();
    expect(confirm.state()?.title).toContain('Eliminar');
    expect(component.draft().variants.length).toBe(before); // pendiente de respuesta

    confirm.respond(true);
    await promise;

    expect(component.draft().variants.length).toBe(before - 1);
  });

  it('cancelar la confirmación deja el tamaño con sus insumos intactos', async () => {
    await createNew();
    component.toggleHasSizes();
    fixture.detectChanges();
    const target = component.draft().variants[1];
    component.addRecipeLine(target.localId);
    fixture.detectChanges();
    const confirm = TestBed.inject(ConfirmService);
    const before = component.draft().variants.length;

    const promise = component.removeVariant(target.localId);
    confirm.respond(false);
    await promise;

    expect(component.draft().variants.length).toBe(before);
    expect(component.draft().variants.find((v) => v.localId === target.localId)!.recipe).toHaveLength(1);
  });

  // ── Orden de presentaciones por arrastre (spec 042) ──────────────────────

  const drop = (previousIndex: number, currentIndex: number) =>
    ({ previousIndex, currentIndex }) as CdkDragDrop<VariantDraft[]>;

  it('arrastrar reordena draft().variants de inmediato, sin ninguna llamada al backend', async () => {
    await createEdit('p9', true); // v1 Grande, v2 Pequeña (ese orden)

    expect(component.draft().variants.map((v) => v.presentationName)).toEqual(['Grande', 'Pequeña']);

    component.onVariantDrop(drop(0, 1));
    fixture.detectChanges();

    expect(component.draft().variants.map((v) => v.presentationName)).toEqual(['Pequeña', 'Grande']);
    // Puramente local: ninguna petición pendiente por el solo hecho de arrastrar.
    http.expectNone((r) => r.url.endsWith('/variants/reorder'));
  });

  it('soltar en la misma posición no cambia nada', async () => {
    await createEdit('p9', true);
    const before = component.draft().variants.map((v) => v.presentationName);

    component.onVariantDrop(drop(1, 1));
    fixture.detectChanges();

    expect(component.draft().variants.map((v) => v.presentationName)).toEqual(before);
  });

  it('guardar tras arrastrar persiste el nuevo orden en una sola llamada atómica', async () => {
    await createEdit('p9', true);
    component.onVariantDrop(drop(0, 1)); // Grande, Pequeña → Pequeña, Grande
    fixture.detectChanges();

    const savePromise = component.save();

    // Spec 043: una sola petición PATCH trae producto + presentaciones en el orden
    // ya arrastrado -- el orden de `variants[]` en el body reemplaza al endpoint de
    // reordenamiento por separado (spec 042).
    const req = http.expectOne(`${PRODUCTS}/p9`);
    expect(req.request.method).toBe('PATCH');
    const ids = (req.request.body.variants as Array<{ id?: string }>).map((v) => v.id);
    expect(ids).toEqual(['v2', 'v1']); // Pequeña (v2) primero tras arrastrar
    req.flush({
      id: 'p9', category_id: 'c1', name: 'Cono doble', description: null,
      preparation_type: 'prepared', image_url: null, active: true, available: true,
      tracks_inventory: true, created_at: '2026-08-19T00:00:00', variants: [],
    });

    await savePromise;
    expect(component.service.error()).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/dashboard/products']);
  });

  // ── Guardado unificado de producto (spec 043) ────────────────────────────

  it('restaurar una presentación desactivada solo la trae al draft, sin ninguna llamada de escritura', async () => {
    await createEdit('p9', true);
    component.draft.update((d) => ({
      ...d,
      deactivated: [{ id: 'v3', price: 4000, presentationId: 'p-mediana', presentationName: 'Mediana' }],
    }));

    const restorePromise = component.restoreVariant({
      id: 'v3', price: 4000, presentationId: 'p-mediana', presentationName: 'Mediana',
    });

    // Solo lectura (sin cambios, spec 043 no toca los GET) -- research.md Decisión 4:
    // ya no hay ningún PATCH /variants/v3 disparado por el solo hecho de restaurar.
    http.expectOne(`${VARIANTS}/v3/recipe`).flush([]);
    http.expectOne(`${VARIANTS}/v3/option-groups`).flush([]);
    http.expectNone(`${VARIANTS}/v3`);

    await restorePromise;

    expect(component.draft().variants.map((v) => v.presentationName)).toContain('Mediana');
    expect(component.draft().deactivated).toEqual([]);
  });

  // ── Gating por plan de la sección de inventario (spec 160) ───────────────

  /** El botón "Inventario" de salto rápido en la fila de tamaños. */
  const inventoryJumpButton = (): HTMLButtonElement | null =>
    (Array.from(fixture.nativeElement.querySelectorAll('button')).find(
      (b) => (b as HTMLButtonElement).textContent?.trim() === 'Inventario',
    ) ?? null) as HTMLButtonElement | null;

  it('sin el módulo Inventario en el plan, la sección "3. Inventario" no se renderiza', async () => {
    planSummary.set(makeSummary({ modules: { inventario: false, promociones: true, cocina: false } }));
    await createNew();
    component.toggleHasSizes(); // con tamaños, para que exista la fila con el botón "Inventario"
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('#product-form-inventario')).toBeNull();
    expect(text()).not.toContain('Inventario');
    expect(text()).not.toContain('Tu plan actual no incluye el módulo de inventario');
    expect(inventoryJumpButton()).toBeNull();
  });

  it('sin el módulo Inventario, un producto existente con tracks_inventory=true conserva sus datos sin mostrar la sección', async () => {
    planSummary.set(makeSummary({ modules: { inventario: false, promociones: true, cocina: false } }));
    await createEdit('p9', true);

    expect(fixture.nativeElement.querySelector('#product-form-inventario')).toBeNull();
    expect(component.draft().tracks_inventory).toBe(true);
    expect(component.draft().variants[0].recipe.length).toBe(1);
    expect(component.draft().variants[0].recipe[0].inventory_item_id).toBe('i1');
    expect(component.draft().variants[0].recipe[0].quantity).toBe(1);
  });

  it('con el módulo Inventario incluido, la sección y el switch funcionan con normalidad (sin regresión)', async () => {
    planSummary.set(makeSummary({ modules: { inventario: true, promociones: true, cocina: false } }));
    await createNew();

    expect(fixture.nativeElement.querySelector('#product-form-inventario')).not.toBeNull();
    expect(text()).toContain('Inventario');
    expect(switchButton().disabled).toBe(false);
    switchButton().click();
    fixture.detectChanges();
    expect(component.draft().tracks_inventory).toBe(true);
    expect(text()).toContain('Insumos fijos');
  });

  it('con el módulo Inventario incluido, un producto existente muestra la sección con la receta ya guardada (FR-006)', async () => {
    planSummary.set(makeSummary({ modules: { inventario: true, promociones: true, cocina: false } }));
    await createEdit('p9', true);

    expect(fixture.nativeElement.querySelector('#product-form-inventario')).not.toBeNull();
    expect(text()).toContain('Insumos fijos');
    expect(component.draft().variants[0].recipe.length).toBe(1);
    expect(component.draft().variants[0].recipe[0].inventory_item_id).toBe('i1');
  });

  it('al cambiar el plan en vivo, la sección aparece/desaparece sin alterar el draft (spec 160, US3)', async () => {
    planSummary.set(makeSummary({ modules: { inventario: false, promociones: true, cocina: false } }));
    await createEdit('p9', true);

    expect(fixture.nativeElement.querySelector('#product-form-inventario')).toBeNull();
    expect(component.draft().tracks_inventory).toBe(true);

    planSummary.set(makeSummary({ modules: { inventario: true, promociones: true, cocina: false } }));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('#product-form-inventario')).not.toBeNull();
    expect(component.draft().tracks_inventory).toBe(true);
    expect(component.draft().variants[0].recipe[0].inventory_item_id).toBe('i1');

    planSummary.set(makeSummary({ modules: { inventario: false, promociones: true, cocina: false } }));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('#product-form-inventario')).toBeNull();
    expect(component.draft().tracks_inventory).toBe(true);
  });

  // ── Variante sin nombre: la presentación la nombra (spec 084, US7, A-79) ──

  /** La fila `<div cdkDrag>` de una variante -- para no confundir su `<select>` con los de
   *  `category_id`/`preparation_type` (arriba del todo). */
  const variantRow = (localId: string): HTMLElement =>
    (Array.from(fixture.nativeElement.querySelectorAll('[cdkDrag]')) as HTMLElement[])[
      component.draft().variants.findIndex((v) => v.localId === localId)
    ];

  /** spec 102 (D3): el selector de presentación de una fila dejó de ser un `<select>`
   *  nativo -- ahora es `app-searchable-select`; esto devuelve su botón cerrado. */
  const variantRowPresentationButton = (localId: string): HTMLButtonElement =>
    variantRow(localId).querySelector('app-searchable-select button')!;

  /** spec 099: el input de texto del "Nombre (opcional)" de una fila. */
  const variantRowNameInput = (localId: string): HTMLInputElement =>
    variantRow(localId).querySelector('input[type="text"]')!;

  /** Texto de la tarjeta a partir de un ancla, para comparar el orden vertical. */
  const position = (needle: string): number => fixture.nativeElement.innerHTML.indexOf(needle);

  it('la tabla de tamaños tiene un campo "Nombre (opcional)" junto a la presentación (spec 099)', async () => {
    await createEdit('p9', true);
    const row = variantRow(component.draft().variants[0].localId);

    // El input del precio (app-money-input) y el nuevo input de nombre propio.
    expect(row.querySelectorAll('input').length).toBe(2);
    expect(row.querySelector('app-searchable-select')).not.toBeNull();
    expect(text()).toContain('Nombre (opcional)');
  });

  // ── Nombre comercial propio de la variante (spec 099) ───────────────────

  it('el placeholder dice "Se mostrará: <presentación>" cuando ya se eligió una', async () => {
    await createEdit('p9', true);
    const v1 = component.draft().variants[0];
    expect(v1.presentationName).toBe('Grande');

    expect(variantRowNameInput(v1.localId).placeholder).toBe('Se mostrará: Grande');
  });

  it('el placeholder dice "Se mostrará la presentación" si aún no se eligió ninguna', async () => {
    await createEdit('p9', true);
    component.addVariant();
    fixture.detectChanges();
    const nueva = component.draft().variants[2];

    expect(variantRowNameInput(nueva.localId).placeholder).toBe('Se mostrará la presentación');
  });

  it('escribir un nombre y guardar lo persiste; borrarlo hace que la fila vuelva a mostrar la presentación', async () => {
    await createEdit('p9', true);
    const v1 = component.draft().variants[0];

    const input = variantRowNameInput(v1.localId);
    input.value = 'Para compartir';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(component.draft().variants[0].name).toBe('Para compartir');

    input.value = '';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(component.draft().variants[0].name).toBe('');
  });

  it('61 caracteres en el nombre bloquea el guardado con el mensaje del límite (Escenario 8)', async () => {
    await createEdit('p9', true);
    const v1 = component.draft().variants[0];

    component.setVariantField(v1.localId, 'name', 'a'.repeat(61));
    fixture.detectChanges();

    expect(component.canSave()).toBe(false);
    expect(text()).toContain('El nombre admite hasta 60 caracteres');
  });

  it('dos variantes que resolverían al mismo nombre dentro del producto bloquean el guardado (Escenario 9)', async () => {
    await createEdit('p9', true);
    const [v1, v2] = component.draft().variants;
    // v1 = "Grande", v2 = "Pequeña" (FakePresentationService). Ponerle a v2 el nombre
    // "Grande" hace que ambas resuelvan a la misma etiqueta.
    component.setVariantField(v2.localId, 'name', 'Grande');
    fixture.detectChanges();

    expect(component.canSave()).toBe(false);
    expect(text()).toContain('Ya existe un tamaño con ese nombre en este producto');

    void v1;
  });

  it('el selector de presentación no ofrece "Sin presentación"', async () => {
    await createEdit('p9', true);
    const v1 = component.draft().variants[0];
    const labels = component.presentationSelectOptionsFor(v1).map((o) => o.label);

    expect(labels).not.toContain('Sin presentación');
  });

  it('el select excluye las presentaciones ya elegidas en otras filas, pero conserva la propia', async () => {
    await createEdit('p9', true); // v1 Grande, v2 Pequeña
    const [v1] = component.draft().variants;
    const names = component.presentationOptionsFor(v1).map((o) => o.name);

    expect(names).toContain('Grande'); // la propia
    expect(names).toContain('Mediana'); // libre
    expect(names).not.toContain('Pequeña'); // ya la usa la fila 2
  });

  it('elegir una presentación guarda su id y su nombre en la fila', async () => {
    await createEdit('p9', true);
    const v2 = component.draft().variants[1];

    // Spec 105 (Decisión D1): el id y el nombre llegan por dos salidas distintas del
    // mismo clic de selección -- `(ngModelChange)` fija el id, `(optionPicked)` fija el
    // nombre con el dato que trae la propia opción elegida (ya no se busca en
    // `allPresentations()`, vacío tras quitar la precarga).
    component.setVariantPresentation(v2.localId, 'p-mediana');
    component.onPresentationPicked(v2.localId, { id: 'p-mediana', label: 'Mediana' });
    fixture.detectChanges();

    expect(component.draft().variants[1].presentationId).toBe('p-mediana');
    expect(component.draft().variants[1].presentationName).toBe('Mediana');
  });

  it('elegir una presentación en el desplegable (DOM) actualiza el id y el nombre en la fila', async () => {
    await createEdit('p9', true);
    const v1 = component.draft().variants[0];
    const row = variantRow(v1.localId);

    variantRowPresentationButton(v1.localId).click();
    fixture.detectChanges();

    const option = (
      Array.from(row.querySelectorAll('app-searchable-select li')) as HTMLLIElement[]
    ).find((li) => li.textContent?.trim() === 'Mediana')!;
    option.click();
    fixture.detectChanges();

    expect(component.draft().variants[0].presentationId).toBe('p-mediana');
    expect(component.draft().variants[0].presentationName).toBe('Mediana');
  });

  it('una fila nueva sin presentación bloquea el guardado y se señala en la fila', async () => {
    await createEdit('p9', true);
    component.addVariant();
    fixture.detectChanges();
    const nueva = component.draft().variants[2];

    expect(nueva.presentationId).toBeNull();
    expect(component.canSave()).toBe(false);
    expect(component.isPresentationMissing(nueva)).toBe(true);
    expect(text()).toContain('Elige una presentación');

    component.setVariantPresentation(nueva.localId, 'p-mediana');
    expect(component.canSave()).toBe(true);
  });

  it('el guardado envía presentation_id y el nombre propio (spec 099, \'\' por defecto) de cada variante', async () => {
    await createEdit('p9', true);
    const [v1, v2] = component.draft().variants;
    component.setVariantPresentation(v1.localId, 'p-mediana');
    fixture.detectChanges();

    const savePromise = component.save();

    const req = http.expectOne(`${PRODUCTS}/p9`);
    const variants = req.request.body.variants as Array<Record<string, unknown>>;
    expect(variants.find((v) => v['id'] === v1.id)?.['presentation_id']).toBe('p-mediana');
    expect(variants.find((v) => v['id'] === v2.id)?.['presentation_id']).toBe('p-pequena');
    expect(variants.every((v) => v['name'] === '')).toBe(true);
    req.flush({
      id: 'p9', category_id: 'c1', name: 'Cono doble', description: null,
      preparation_type: 'prepared', image_url: null, active: true, available: true,
      tracks_inventory: true, created_at: '2026-08-19T00:00:00', variants: [],
    });
    await savePromise;
  });

  // ── Imagen base (spec 088, FR-002, A-92) ────────────────────────────────

  const savedProduct = (id: string) => ({
    id, category_id: 'c1', name: 'Cono doble', description: null,
    preparation_type: 'prepared', image_url: null, active: true, available: true,
    tracks_inventory: true, created_at: '2026-08-19T00:00:00', variants: [],
  });

  it('al guardar sin tocar la imagen no se envía image_url y sí la base (null si no había imagen)', async () => {
    await createEdit('p9', true); // el producto de prueba no tiene imagen
    expect(component.draft().image_url_base).toBeNull();

    const savePromise = component.save();
    const req = http.expectOne(`${PRODUCTS}/p9`);
    expect(req.request.body.image_url).toBeNull();
    expect('image_url_base' in req.request.body).toBe(true);
    expect(req.request.body.image_url_base).toBeNull();
    req.flush(savedProduct('p9'));
    await savePromise;
  });

  it('con una imagen ya cargada, guardar sin tocarla no la reenvía: solo viaja la base', async () => {
    await createEdit('p9', true);
    const asset = 'https://assets.skeilopos.com/acme/products/vigente.png';
    // Lo que produce `getProductDraft` para un producto que ya tenía imagen.
    component.draft.update((d) => ({ ...d, image_url: asset, image_url_base: asset }));

    const savePromise = component.save();
    const req = http.expectOne(`${PRODUCTS}/p9`);
    expect(req.request.body.image_url).toBeNull();
    expect(req.request.body.image_url_base).toBe(asset);
    req.flush(savedProduct('p9'));
    await savePromise;
  });

  it('con una imagen nueva viajan image_url (la nueva) y la base (la vigente al abrir)', async () => {
    await createEdit('p9', true);
    const asset = 'https://assets.skeilopos.com/acme/products/vigente.png';
    const nueva = 'https://pub-x.r2.dev/acme/products/nueva.png';
    component.draft.update((d) => ({ ...d, image_url: nueva, image_url_base: asset }));

    const savePromise = component.save();
    const req = http.expectOne(`${PRODUCTS}/p9`);
    expect(req.request.body.image_url).toBe(nueva);
    expect(req.request.body.image_url_base).toBe(asset);
    req.flush(savedProduct('p9'));
    await savePromise;
  });

  it('encender tamaños preselecciona Grande/Mediana/Pequeña si el catálogo las tiene', async () => {
    await createNew();
    // Spec 105: la preselección ya no lee `allPresentations()` (precarga eliminada,
    // FR-002) -- reutiliza el mismo catálogo perezoso que `hasFreePresentations`
    // (Decisión D2), así que hay que dejarlo resuelto antes de activar el switch.
    const presentationService = TestBed.inject(
      PresentationService,
    ) as unknown as FakePresentationService;
    presentationService.searchActivePresentations = vi.fn().mockResolvedValue([
      { id: 'p-grande', name: 'Grande', active: true, created_at: '2026-01-01T00:00:00' },
      { id: 'p-mediana', name: 'Mediana', active: true, created_at: '2026-01-01T00:00:00' },
      { id: 'p-pequena', name: 'Pequeña', active: true, created_at: '2026-01-01T00:00:00' },
    ]);
    component.hasFreePresentations(); // dispara la carga perezosa del catálogo
    await tick();
    fixture.detectChanges();

    component.toggleHasSizes();
    fixture.detectChanges();

    expect(component.draft().variants.map((v) => v.presentationName)).toEqual([
      'Grande', 'Mediana', 'Pequeña',
    ]);
    expect(component.canSave()).toBe(false); // sin nombre ni categoría: solo verifica que no explote
  });

  it('apagar tamaños deja la única variante en "Presentación única" (id nulo, lo resuelve el backend)', async () => {
    await createEdit('p9', true);
    component.toggleHasSizes(); // colapsa a una sola variante (la primera)
    fixture.detectChanges();

    expect(component.draft().variants.length).toBe(1);
    expect(component.draft().variants[0].presentationId).toBeNull();
    expect(component.draft().variants[0].presentationName).toBe('Presentación única');
  });

  it('restaurar una variante cuya presentación ya usa otra fila se rechaza', async () => {
    await createEdit('p9', true);
    component.draft.update((d) => ({
      ...d,
      deactivated: [{ id: 'v9', price: 1, presentationId: 'p-grande', presentationName: 'Grande' }],
    }));

    await component.restoreVariant({
      id: 'v9', price: 1, presentationId: 'p-grande', presentationName: 'Grande',
    });

    expect(component.service.otherError()).toContain('Grande');
    expect(component.draft().deactivated.length).toBe(1);
  });

  // ── Orden de la tarjeta "Tamaños del producto" (spec 084, US8) ───────────

  it('con tamaños, la tarjeta de tamaños va antes de la de inventario y esta antes del detalle', async () => {
    await createEdit('p9', false);

    const tabla = position('Agregar tamaño');
    const inventario = position('Inventario</h2>');
    const detalle = position('Insumos fijos') === -1
      ? position('Activa "Maneja inventario" arriba')
      : position('Insumos fijos');

    expect(tabla).toBeGreaterThan(-1);
    expect(inventario).toBeGreaterThan(tabla);
    expect(detalle).toBeGreaterThan(inventario);
  });

  it('sin el módulo Inventario, con tamaños, la tarjeta de inventario no existe en el DOM', async () => {
    planSummary.set(makeSummary({ modules: { inventario: false, promociones: true, cocina: false } }));
    await createEdit('p9', false);

    expect(position('Agregar tamaño')).toBeGreaterThan(-1);
    expect(position('Inventario</h2>')).toBe(-1);
  });

  it('con "Maneja inventario" apagado, la tabla de tamaños sigue visible y editable', async () => {
    await createEdit('p9', false);

    expect(component.draft().tracks_inventory).toBe(false);
    expect(variantRow(component.draft().variants[0].localId)).toBeTruthy();
    expect(variantRowPresentationButton(component.draft().variants[0].localId).disabled).toBe(false);
  });

  it('sin tamaños no hay tabla y la tarjeta de inventario queda después de la de tamaños', async () => {
    await createNew();

    expect(fixture.nativeElement.querySelectorAll('[cdkDrag]').length).toBe(0);
    expect(position('Inventario</h2>')).toBeGreaterThan(position('Tamaños y precios</h2>'));
  });

  it('sin el módulo Inventario y sin tamaños, no hay tarjeta de inventario', async () => {
    planSummary.set(makeSummary({ modules: { inventario: false, promociones: true, cocina: false } }));
    await createNew();

    expect(fixture.nativeElement.querySelectorAll('[cdkDrag]').length).toBe(0);
    expect(position('Inventario</h2>')).toBe(-1);
  });

  // ── Historia 1 (spec 102): nombre real de insumos ya guardados ───────────

  it('tras cargar un producto, el insumo de la receta que no está en allItems() muestra su nombre real sin pedirlo por id (spec 105)', async () => {
    navigate = vi.fn().mockResolvedValue(true);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ProductFormComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(
          new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } }),
        ),
        { provide: CategoryService, useClass: FakeCategoryService },
        { provide: InventoryService, useClass: FakeInventoryService },
        { provide: UnitMeasureService, useClass: FakeUnitMeasureService },
        { provide: OptionGroupService, useClass: FakeOptionGroupService },
        { provide: PresentationService, useClass: FakePresentationService },
        { provide: PlanSummaryService, useValue: fakePlanSummaryService },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'p9' }) } },
        },
        { provide: Router, useValue: { navigate } },
      ],
    });
    fixture = TestBed.createComponent(ProductFormComponent);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    const inventory = TestBed.inject(InventoryService) as unknown as FakeInventoryService;
    const resolveSpy = vi.spyOn(inventory, 'resolveMissingItems');

    fixture.detectChanges(); // dispara ngOnInit
    await tick();

    // Spec 105 (research.md): `inventory_item_name`/`unit_measure_id` viajan
    // denormalizados en la propia línea de receta, igual que `category_name`/
    // `presentation_name` -- 'i1' no está en allItems() (FakeInventoryService la deja
    // vacía, simulando estar fuera de los primeros 100), pero ya no hace falta pedirlo
    // por id: el detalle del producto ya trae su nombre y su unidad.
    http.expectOne(`${PRODUCTS}/p9`).flush({
      id: 'p9',
      category_id: 'c1',
      name: 'Cono doble',
      description: null,
      preparation_type: 'prepared',
      image_url: null,
      active: true,
      available: true,
      tracks_inventory: true,
      created_at: '2026-08-19T00:00:00',
      variants: [
        {
          id: 'v1', product_id: 'p9', sku: null, price: '8000', active: true,
          presentation_id: 'p-grande', presentation_name: 'Grande',
          recipe: [{
            id: 'r1', inventory_item_id: 'i1', quantity: '1',
            inventory_item_name: 'Insumo resuelto i1', unit_measure_id: 'u1',
          }],
          option_groups: [],
        },
      ],
      deactivated: [],
    });
    await tick();
    fixture.detectChanges();
    // Deja asentarse el `NgModel` del picker de insumo (su `ngOnChanges` agenda, vía
    // microtarea, un `setValue` con el valor inicial) antes de leer el botón cerrado --
    // mismo ajuste que las pruebas de "elegir por búsqueda" (spec 105, D1).
    await tick();
    fixture.detectChanges();

    // Spec 105: el insumo de una línea de receta ya guardada ya no se resuelve por id --
    // no hay ningún `GET /inventory/items/{id}` disparado al abrir el formulario.
    expect(resolveSpy).not.toHaveBeenCalled();
    expect(component.inventoryOptions()).toEqual([{ id: 'i1', label: 'Insumo resuelto i1' }]);

    // Se identifica por su placeholder: categoría y presentación también son
    // `app-searchable-select` ahora (spec 102, D3).
    const picker = fixture.debugElement
      .queryAll(By.directive(SearchableSelectComponent))
      .find((el) => el.componentInstance.placeholder === 'Insumo…')!;
    const boton = (picker.nativeElement as HTMLElement).querySelector('button')!;
    expect(boton.textContent).toContain('Insumo resuelto i1');
    expect(boton.textContent).not.toContain('Insumo…');
  });

  it('no resuelve por id los insumos de las opciones de un grupo de sabores (spec 105)', async () => {
    navigate = vi.fn().mockResolvedValue(true);
    TestBed.resetTestingModule();

    class FakeOptionGroupServiceConInsumo {
      groups = signal([
        {
          id: 'og1',
          name: 'Sabores',
          options: [
            {
              id: 'o1',
              option_group_id: 'og1',
              name: 'Fresa',
              extra_price: 0,
              inventory_item_id: 'i2',
              item_quantity: 1,
              active: true,
            },
          ],
        },
      ]);
      async loadGroups(): Promise<void> {}
    }

    TestBed.configureTestingModule({
      imports: [ProductFormComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(
          new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } }),
        ),
        { provide: CategoryService, useClass: FakeCategoryService },
        { provide: InventoryService, useClass: FakeInventoryService },
        { provide: UnitMeasureService, useClass: FakeUnitMeasureService },
        { provide: OptionGroupService, useClass: FakeOptionGroupServiceConInsumo },
        { provide: PresentationService, useClass: FakePresentationService },
        { provide: PlanSummaryService, useValue: fakePlanSummaryService },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'p9' }) } },
        },
        { provide: Router, useValue: { navigate } },
      ],
    });
    fixture = TestBed.createComponent(ProductFormComponent);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    const inventory = TestBed.inject(InventoryService) as unknown as FakeInventoryService;
    const resolveSpy = vi.spyOn(inventory, 'resolveMissingItems');

    fixture.detectChanges();
    await tick();

    http.expectOne(`${PRODUCTS}/p9`).flush({
      id: 'p9',
      category_id: 'c1',
      name: 'Cono doble',
      description: null,
      preparation_type: 'prepared',
      image_url: null,
      active: true,
      available: true,
      tracks_inventory: true,
      created_at: '2026-08-19T00:00:00',
      variants: [
        {
          id: 'v1', product_id: 'p9', sku: null, price: '8000', active: true,
          presentation_id: 'p-grande', presentation_name: 'Grande',
          recipe: [],
          option_groups: [
            { id: 'vog1', product_variant_id: 'v1', option_group_id: 'og1', min_select: 1, max_select: 1, quantity_per_option: '0' },
          ],
        },
      ],
      deactivated: [],
    });
    await tick();
    fixture.detectChanges();

    // Spec 105: a diferencia del comportamiento previo (spec 102), ya no se resuelve por id el
    // insumo de cada opción de cada grupo de sabores usado -- sin la precarga completa de
    // `allItems()` (FR-002), ese conjunto puede ser grande (todas las opciones de todos los
    // grupos de todas las variantes) y el backend no tiene un endpoint de resolución por lote,
    // así que cada uno dispararía su propia petición individual en paralelo. El resumen
    // "Descuenta de:" de ese grupo queda sin resolver ("Sin insumo asignado") hasta que ese
    // insumo se conozca por otra vía (p. ej. elegido en el selector de Insumos fijos).
    expect(resolveSpy).not.toHaveBeenCalled();
    expect(component.groupBreakdown(component.draft().variants[0].optionGroups[0]).rows).toEqual([
      expect.objectContaining({ optionName: 'Fresa', itemName: '' }),
    ]);
  });

  // ── Historia única (spec 103): sin control de "Reintentar" por tamaño ─────

  it('nunca existe un control de "Reintentar" por tamaño: la carga deja de ser parcial (FR-009)', async () => {
    await createEdit('p9', true);

    const retryButton = (Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[]).find(
      (b) => b.textContent?.includes('Reintentar'),
    );
    expect(retryButton).toBeUndefined();
    expect((component as unknown as { retryVariantLoad?: unknown }).retryVariantLoad).toBeUndefined();
  });

  it('si GET /products/{id} falla por completo, el formulario navega fuera sin mostrar ningún control por tamaño', async () => {
    navigate = vi.fn().mockResolvedValue(true);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ProductFormComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(
          new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } }),
        ),
        { provide: CategoryService, useClass: FakeCategoryService },
        { provide: InventoryService, useClass: FakeInventoryService },
        { provide: UnitMeasureService, useClass: FakeUnitMeasureService },
        { provide: OptionGroupService, useClass: FakeOptionGroupService },
        { provide: PresentationService, useClass: FakePresentationService },
        { provide: PlanSummaryService, useValue: fakePlanSummaryService },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'p9' }) } },
        },
        { provide: Router, useValue: { navigate } },
      ],
    });
    fixture = TestBed.createComponent(ProductFormComponent);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);

    fixture.detectChanges();
    await tick();

    // Falla total de GET /products/{id} -- no hay degradación parcial que mostrar por
    // tamaño (research.md D4/Edge Cases): ningún otro endpoint llega a pedirse.
    http.expectOne(`${PRODUCTS}/p9`).flush('boom', { status: 500, statusText: 'Server Error' });
    await tick();
    fixture.detectChanges();

    expect(navigate).toHaveBeenCalledWith(['/dashboard/products']);
    http.expectNone(`${PRODUCTS}/p9/variants`);
  });

  // ── Spec 141 (FR-014): /unit-measures es del módulo Inventario; el formulario carga sin él ──

  describe('carga de unidades de medida según el plan (spec 141)', () => {
    let loadUnitMeasures: ReturnType<typeof vi.spyOn>;

    async function montar(summary: PlanSummary | null): Promise<void> {
      navigate = vi.fn().mockResolvedValue(true);
      planSummary.set(summary);
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [ProductFormComponent],
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          provideTanStackQuery(
            new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } }),
          ),
          { provide: CategoryService, useClass: FakeCategoryService },
          { provide: InventoryService, useClass: FakeInventoryService },
          { provide: UnitMeasureService, useClass: FakeUnitMeasureService },
          { provide: OptionGroupService, useClass: FakeOptionGroupService },
          { provide: PresentationService, useClass: FakePresentationService },
          { provide: PlanSummaryService, useValue: fakePlanSummaryService },
          { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({}) } } },
          { provide: Router, useValue: { navigate } },
        ],
      });
      fixture = TestBed.createComponent(ProductFormComponent);
      component = fixture.componentInstance;
      http = TestBed.inject(HttpTestingController);
      loadUnitMeasures = vi.spyOn(
        TestBed.inject(UnitMeasureService) as unknown as FakeUnitMeasureService,
        'loadUnitMeasures',
      );
      fixture.detectChanges(); // dispara ngOnInit
      await tick();
      await tick();
      fixture.detectChanges();
    }

    it('sin el módulo: 0 llamadas a loadUnitMeasures y el formulario carga completo', async () => {
      await montar(makeSummary({ modules: { inventario: false, promociones: true, cocina: false } }));

      expect(loadUnitMeasures).not.toHaveBeenCalled();
      expect(component.loading()).toBe(false);
      expect(text()).toContain('Sabores a elegir'); // el formulario se pintó entero
    });

    it('con el módulo: se piden una sola vez', async () => {
      await montar(makeSummary({}));

      expect(loadUnitMeasures).toHaveBeenCalledTimes(1);
    });

    it('con el plan desconocido no se piden; si el resumen llega después de ngOnInit, se piden una vez al llegar', async () => {
      await montar(null);
      expect(loadUnitMeasures).not.toHaveBeenCalled();
      expect(component.loading()).toBe(false);

      planSummary.set(makeSummary({}));
      fixture.detectChanges();
      await tick();

      expect(loadUnitMeasures).toHaveBeenCalledTimes(1);

      // un cambio posterior del resumen no repite la petición
      planSummary.set(makeSummary({ plan_name: 'Otro' }));
      fixture.detectChanges();
      await tick();
      expect(loadUnitMeasures).toHaveBeenCalledTimes(1);
    });
  });

  // ── Historia 1 (spec 105): ngOnInit ya no precarga los tres catálogos completos ──

  it('ngOnInit (crear) no invoca loadAllCategories/loadAllItems/loadAllPresentations, pero sí loadUnitMeasures/loadGroups (FR-001/FR-002)', async () => {
    navigate = vi.fn().mockResolvedValue(true);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ProductFormComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(
          new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } }),
        ),
        { provide: CategoryService, useClass: FakeCategoryService },
        { provide: InventoryService, useClass: FakeInventoryService },
        { provide: UnitMeasureService, useClass: FakeUnitMeasureService },
        { provide: OptionGroupService, useClass: FakeOptionGroupService },
        { provide: PresentationService, useClass: FakePresentationService },
        { provide: PlanSummaryService, useValue: fakePlanSummaryService },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({}) } } },
        { provide: Router, useValue: { navigate } },
      ],
    });
    fixture = TestBed.createComponent(ProductFormComponent);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);

    const category = TestBed.inject(CategoryService) as unknown as FakeCategoryService;
    const inventory = TestBed.inject(InventoryService) as unknown as FakeInventoryService;
    const presentation = TestBed.inject(PresentationService) as unknown as FakePresentationService;
    const unitMeasure = TestBed.inject(UnitMeasureService) as unknown as FakeUnitMeasureService;
    const optionGroup = TestBed.inject(OptionGroupService) as unknown as FakeOptionGroupService;
    const loadCategories = vi.spyOn(category, 'loadAllCategories');
    const loadItems = vi.spyOn(inventory, 'loadAllItems');
    const loadPresentations = vi.spyOn(presentation, 'loadAllPresentations');
    const loadUnitMeasures = vi.spyOn(unitMeasure, 'loadUnitMeasures');
    const loadGroups = vi.spyOn(optionGroup, 'loadGroups');

    fixture.detectChanges(); // dispara ngOnInit
    await tick();
    await tick();
    fixture.detectChanges();

    expect(loadCategories).not.toHaveBeenCalled();
    expect(loadItems).not.toHaveBeenCalled();
    expect(loadPresentations).not.toHaveBeenCalled();
    expect(loadUnitMeasures).toHaveBeenCalled();
    expect(loadGroups).toHaveBeenCalled();
  });

  it('ngOnInit (editar) tampoco invoca loadAllCategories/loadAllItems/loadAllPresentations (FR-001/FR-002)', async () => {
    navigate = vi.fn().mockResolvedValue(true);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ProductFormComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(
          new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } }),
        ),
        { provide: CategoryService, useClass: FakeCategoryService },
        { provide: InventoryService, useClass: FakeInventoryService },
        { provide: UnitMeasureService, useClass: FakeUnitMeasureService },
        { provide: OptionGroupService, useClass: FakeOptionGroupService },
        { provide: PresentationService, useClass: FakePresentationService },
        { provide: PlanSummaryService, useValue: fakePlanSummaryService },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'p9' }) } },
        },
        { provide: Router, useValue: { navigate } },
      ],
    });
    fixture = TestBed.createComponent(ProductFormComponent);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);

    const category = TestBed.inject(CategoryService) as unknown as FakeCategoryService;
    const inventory = TestBed.inject(InventoryService) as unknown as FakeInventoryService;
    const presentation = TestBed.inject(PresentationService) as unknown as FakePresentationService;
    const loadCategories = vi.spyOn(category, 'loadAllCategories');
    const loadItems = vi.spyOn(inventory, 'loadAllItems');
    const loadPresentations = vi.spyOn(presentation, 'loadAllPresentations');

    fixture.detectChanges();
    await tick();

    http.expectOne(`${PRODUCTS}/p9`).flush({
      id: 'p9', category_id: 'c1', name: 'Cono doble', description: null,
      preparation_type: 'prepared', image_url: null, active: true, available: true,
      tracks_inventory: false, created_at: '2026-08-19T00:00:00',
      variants: [
        {
          id: 'v1', product_id: 'p9', sku: null, price: '8000', active: true,
          presentation_id: 'p-grande', presentation_name: 'Grande', recipe: [], option_groups: [],
        },
      ],
      deactivated: [],
    });
    await tick();
    fixture.detectChanges();

    expect(loadCategories).not.toHaveBeenCalled();
    expect(loadItems).not.toHaveBeenCalled();
    expect(loadPresentations).not.toHaveBeenCalled();
  });

  // ── hasFreePresentations ya no depende de allPresentations() (spec 105, Decisión D2) ──

  it('hasFreePresentations() usa searchActivePresentations(\'\'), no allPresentations(): false cuando ninguna queda libre', async () => {
    await createEdit('p9', true); // v1 usa 'p-grande', v2 usa 'p-pequena'
    const presentation = TestBed.inject(PresentationService) as unknown as FakePresentationService;
    presentation.allPresentations.set([]); // simula que ya no hay precarga (FR-002)
    presentation.searchActivePresentations = vi.fn().mockResolvedValue([
      { id: 'p-grande', name: 'Grande', active: true, created_at: '2026-01-01T00:00:00' },
      { id: 'p-pequena', name: 'Pequeña', active: true, created_at: '2026-01-01T00:00:00' },
    ]); // ambas ya usadas por v1/v2: no queda ninguna libre

    expect(component.hasFreePresentations()).toBe(true); // valor optimista antes de resolver
    await tick();
    fixture.detectChanges();

    expect(component.hasFreePresentations()).toBe(false);
  });

  it('hasFreePresentations() devuelve true cuando queda alguna presentación activa libre', async () => {
    await createEdit('p9', true);
    const presentation = TestBed.inject(PresentationService) as unknown as FakePresentationService;
    presentation.allPresentations.set([]);
    presentation.searchActivePresentations = vi.fn().mockResolvedValue([
      { id: 'p-grande', name: 'Grande', active: true, created_at: '2026-01-01T00:00:00' },
      { id: 'p-mediana', name: 'Mediana', active: true, created_at: '2026-01-01T00:00:00' }, // libre
      { id: 'p-pequena', name: 'Pequeña', active: true, created_at: '2026-01-01T00:00:00' },
    ]);

    component.hasFreePresentations(); // dispara la carga perezosa
    await tick();
    fixture.detectChanges();

    expect(component.hasFreePresentations()).toBe(true);
  });

  // ── Historia 2 (spec 105): valores ya guardados muestran su nombre real sin precarga ──

  it('US2: categoría, presentación e insumo ya guardados muestran su nombre real sin precarga, incluso ya desactivados (FR-003/FR-007)', async () => {
    navigate = vi.fn().mockResolvedValue(true);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ProductFormComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(
          new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } }),
        ),
        { provide: CategoryService, useClass: FakeCategoryService },
        { provide: InventoryService, useClass: FakeInventoryService },
        { provide: UnitMeasureService, useClass: FakeUnitMeasureService },
        { provide: OptionGroupService, useClass: FakeOptionGroupService },
        { provide: PresentationService, useClass: FakePresentationService },
        { provide: PlanSummaryService, useValue: fakePlanSummaryService },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'p9' }) } },
        },
        { provide: Router, useValue: { navigate } },
      ],
    });
    fixture = TestBed.createComponent(ProductFormComponent);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    const inventory = TestBed.inject(InventoryService) as unknown as FakeInventoryService;
    const resolveSpy = vi.spyOn(inventory, 'resolveMissingItems');

    fixture.detectChanges();
    await tick();

    // 'cat-105'/'i-105' no están en allCategories()/allItems() (ambas vacías tras FR-002):
    // simulan estar fuera de los primeros 100 de su catálogo -- la categoría
    // (category_name) y el insumo (inventory_item_name/unit_measure_id, spec 105) viajan
    // denormalizados en el propio detalle del producto, sin ninguna resolución por id. La
    // presentación desactivada ('activa: false' no viaja en este payload porque spec 103 no
    // modela eso en la variante -- se simula igual que la spec 102: el nombre viene siempre
    // del propio detalle del producto, sin importar si el registro se desactivó después).
    http.expectOne(`${PRODUCTS}/p9`).flush({
      id: 'p9',
      category_id: 'cat-105',
      category_name: 'Postres fríos',
      name: 'Cono doble',
      description: null,
      preparation_type: 'prepared',
      image_url: null,
      active: true,
      available: true,
      tracks_inventory: true,
      created_at: '2026-08-19T00:00:00',
      // Dos variantes para que `hasSizes` resulte `true` (product.service.ts deriva
      // `hasSizes: variantDrafts.length > 1`) y la tabla con el picker de presentación
      // por fila se renderice -- con una sola variante el formulario no muestra ese
      // selector (presentación única, sin tabla).
      variants: [
        {
          id: 'v1', product_id: 'p9', sku: null, price: '8000', active: true,
          presentation_id: 'pres-105', presentation_name: 'Familiar 32 onz',
          recipe: [{
            id: 'r1', inventory_item_id: 'i-105', quantity: '1',
            inventory_item_name: 'Insumo lejano i-105', unit_measure_id: 'u1',
          }],
          option_groups: [],
        },
        {
          id: 'v2', product_id: 'p9', sku: null, price: '5000', active: true,
          presentation_id: 'p-pequena', presentation_name: 'Pequeña',
          recipe: [], option_groups: [],
        },
      ],
      deactivated: [],
    });
    await tick();
    fixture.detectChanges();
    // Deja asentarse el `NgModel` de los tres pickers (su `ngOnChanges` agenda, vía
    // microtarea, un `setValue` con el valor inicial) antes de leer los botones cerrados.
    await tick();
    fixture.detectChanges();

    // Spec 105: nada de esto depende de resolver ningún insumo por id al abrir el
    // formulario -- todo viene ya resuelto en el propio detalle del producto.
    expect(resolveSpy).not.toHaveBeenCalled();
    expect(component.draft().category_name).toBe('Postres fríos');
    expect(component.draft().variants[0].presentationName).toBe('Familiar 32 onz');
    expect(component.inventoryOptions()).toContainEqual({ id: 'i-105', label: 'Insumo lejano i-105' });

    const categoryButton = fixture.debugElement
      .queryAll(By.directive(SearchableSelectComponent))
      .find((el) => el.componentInstance.placeholder === 'Seleccionar categoría…')!
      .nativeElement.querySelector('button')!;
    expect(categoryButton.textContent).toContain('Postres fríos');

    const presentationButton = variantRowPresentationButton(component.draft().variants[0].localId);
    expect(presentationButton.textContent).toContain('Familiar 32 onz');

    const insumoButton = fixture.debugElement
      .queryAll(By.directive(SearchableSelectComponent))
      .find((el) => el.componentInstance.placeholder === 'Insumo…')!
      .nativeElement.querySelector('button')!;
    expect(insumoButton.textContent).toContain('Insumo lejano i-105');
  });

  it('US2: crear un producto nuevo (sin id), los tres selectores aparecen sin ningún valor preseleccionado (FR-004)', async () => {
    await createNew();

    expect(component.draft().category_id).toBe('');
    expect(component.draft().variants[0].presentationId).toBeNull();
    expect(component.draft().variants[0].recipe).toEqual([]);

    const categoryButton = fixture.debugElement
      .queryAll(By.directive(SearchableSelectComponent))
      .find((el) => el.componentInstance.placeholder === 'Seleccionar categoría…')!
      .nativeElement.querySelector('button')!;
    // El botón incluye también el texto del ícono del chevron (expand_more) --
    // `toContain` evita acoplarse a ese detalle de implementación del ícono.
    expect(categoryButton.textContent).toContain('Seleccionar categoría…');
  });

  // ── Historia 3 (spec 105): elegir por búsqueda fija el nombre real, sin precarga (Decisión D1) ──

  it('elegir, en Categoría, un resultado de búsqueda fuera de allCategories() fija category_id y category_name de inmediato (D1)', async () => {
    await createNew();

    const picker = fixture.debugElement
      .queryAll(By.directive(SearchableSelectComponent))
      .find((el) => el.componentInstance.placeholder === 'Seleccionar categoría…')!;

    picker.componentInstance.selectOption({ id: 'cat-105', label: 'Postres fríos' });
    fixture.detectChanges();

    expect(component.draft().category_id).toBe('cat-105');
    expect(component.draft().category_name).toBe('Postres fríos');
    const boton = (picker.nativeElement as HTMLElement).querySelector('button')!;
    expect(boton.textContent).toContain('Postres fríos');
  });

  it('elegir, en Presentación de una fila, un resultado de búsqueda fuera de allPresentations() fija presentationId y presentationName de inmediato (D1)', async () => {
    await createEdit('p9', true); // v1 Grande, v2 Pequeña
    const v1 = component.draft().variants[0];
    const row = variantRow(v1.localId);
    const picker = fixture.debugElement
      .queryAll(By.directive(SearchableSelectComponent))
      .find(
        (el) =>
          row.contains(el.nativeElement as Node) &&
          el.componentInstance.placeholder === 'Elige una presentación',
      )!;

    picker.componentInstance.selectOption({ id: 'pres-105', label: 'Familiar 32 onz' });
    fixture.detectChanges();

    expect(component.draft().variants[0].presentationId).toBe('pres-105');
    expect(component.draft().variants[0].presentationName).toBe('Familiar 32 onz');
    expect(variantRowPresentationButton(v1.localId).textContent).toContain('Familiar 32 onz');
  });

  it('elegir, en Insumo de una fila de receta, un resultado de búsqueda fuera de allItems() lo registra en resolvedExtraItems y muestra su nombre de inmediato (D1)', async () => {
    await createNew();
    switchButton().click();
    fixture.detectChanges();
    const localId = component.activeVariant()!.localId;
    component.addRecipeLine(localId);
    fixture.detectChanges();
    // Deja asentarse el `NgModel` recién creado (su primer `ngOnChanges` agenda, vía
    // microtarea, un `setValue` con el valor inicial `null`) antes de elegir algo --
    // si no, esa microtarea pendiente llega tarde y pisa la elección hecha después.
    await tick();
    fixture.detectChanges();

    const inventory = TestBed.inject(InventoryService) as unknown as FakeInventoryService;
    const resolveSpy = vi.spyOn(inventory, 'resolveMissingItems').mockImplementation(async (ids) => {
      if (ids.length === 0) return;
      const known = new Set(inventory.resolvedExtraItems().map((i) => i.id));
      inventory.resolvedExtraItems.update((prev) => [
        ...prev,
        ...ids.filter((id) => !known.has(id)).map((id) => ({ id, name: 'QUESO MOZARELA BLOQUE X 2500 GRAMOS' })),
      ]);
    });

    const picker = fixture.debugElement
      .queryAll(By.directive(SearchableSelectComponent))
      .find((el) => el.componentInstance.placeholder === 'Insumo…')!;
    picker.componentInstance.selectOption({
      id: 'i-105',
      label: 'QUESO MOZARELA BLOQUE X 2500 GRAMOS',
    });
    fixture.detectChanges();
    await tick();
    fixture.detectChanges();

    expect(resolveSpy).toHaveBeenCalledWith(['i-105']);
    expect(component.inventoryOptions()).toContainEqual({
      id: 'i-105',
      label: 'QUESO MOZARELA BLOQUE X 2500 GRAMOS',
    });
    const boton = (picker.nativeElement as HTMLElement).querySelector('button')!;
    expect(boton.textContent).toContain('QUESO MOZARELA BLOQUE X 2500 GRAMOS');
  });

  // ── Spec 129: adiciones a nivel de producto ─────────────────────────────

  // HU-008b: mismo motivo que switchButton() — app-switch, no <button> nativo.
  const isToppingSwitch = (): HTMLInputElement | null =>
    fixture.nativeElement.querySelector('app-switch[title*="adición de otros productos"] input[role="switch"]');

  const visibleEnQrSwitch = (): HTMLInputElement | null =>
    fixture.nativeElement.querySelector('app-switch[title*="Apágalo para ocultar"] input[role="switch"]');

  it('un producto nuevo abre con "Es una adición" y "Visible en menú QR" en sus defaults (false/true)', async () => {
    await createNew();
    expect(component.draft().is_topping).toBe(false);
    expect(component.draft().visible_en_qr).toBe(true);
    expect(isToppingSwitch()?.getAttribute('aria-checked')).toBe('false');
    expect(visibleEnQrSwitch()?.getAttribute('aria-checked')).toBe('true');
  });

  it('activar "Es una adición" se refleja en el switch y viaja en el guardado', async () => {
    await createNew();
    component.setField('name', 'Gomitas');
    component.setField('category_id', 'c1');
    component.toggleIsTopping();
    fixture.detectChanges();
    // HU-008b: app-switch (ControlValueAccessor vía NgModel) resuelve su writeValue()
    // en un microtask (resolvedPromise.then()), no síncrono dentro de detectChanges()
    // — mismo ajuste ya documentado en specs/HU-007/spec.md para este patrón.
    await fixture.whenStable();
    // El ngOnChanges de NgModel aplica writeValue() en un microtask propio
    // (resolvedPromise.then()) y solo marca la vista para revisión -- hace falta un
    // detectChanges() más, después de resolverse, para que se pinte (mismo patrón que
    // specs/HU-007/spec.md documenta para este componente, un paso más estricto aquí).
    fixture.detectChanges();

    expect(isToppingSwitch()?.getAttribute('aria-checked')).toBe('true');

    const savePromise = component.save();
    const created = http.expectOne(PRODUCTS);
    expect(created.request.body.is_topping).toBe(true);
    created.flush({
      id: 'p-gomitas', category_id: 'c1', name: 'Gomitas', description: null,
      preparation_type: 'prepared', image_url: null, active: true, available: true,
      tracks_inventory: false, is_topping: true, visible_en_qr: false,
      created_at: '2026-10-19T00:00:00', variants: [],
    });
    await savePromise;
    expect(component.service.error()).toBeNull();
  });

  it('activar "Es una adición" limpia cualquier adición ya elegida (no puede tener adiciones propias)', async () => {
    await createNew();
    component.addTopping({ id: 't1', label: 'Crema' });
    fixture.detectChanges();
    expect(component.draft().topping_ids).toEqual(['t1']);

    component.toggleIsTopping();
    fixture.detectChanges();

    expect(component.draft().topping_ids).toEqual([]);
  });

  it('apagar "Visible en menú QR" se refleja en el switch', async () => {
    await createNew();
    expect(visibleEnQrSwitch()?.getAttribute('aria-checked')).toBe('true');
    component.toggleVisibleEnQr();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(visibleEnQrSwitch()?.getAttribute('aria-checked')).toBe('false');
  });

  it('elegir una adición por búsqueda la agrega a la lista, con su nombre, y limpia el picker', async () => {
    await createNew();
    const picker = fixture.debugElement
      .queryAll(By.directive(SearchableSelectComponent))
      .find((el) => el.componentInstance.placeholder === '+ Agregar adición…')!;

    picker.componentInstance.selectOption({ id: 't1', label: 'Gomitas' });
    fixture.detectChanges();

    expect(component.draft().topping_ids).toEqual(['t1']);
    expect(component.toppingLabel('t1')).toBe('Gomitas');
    expect(component.toppingPickerValue()).toBe('');
    expect(fixture.nativeElement.textContent).toContain('Gomitas');
  });

  it('quitar una adición ya elegida la retira de la lista', async () => {
    await createNew();
    component.addTopping({ id: 't1', label: 'Gomitas' });
    fixture.detectChanges();

    component.removeTopping('t1');
    fixture.detectChanges();

    expect(component.draft().topping_ids).toEqual([]);
  });

  it('en edición, el detalle carga `topping_ids`/`toppings` del backend en el draft', async () => {
    await createEditWithToppings('p-granizado', ['t1'], [{ id: 't1', name: 'Gomitas' }]);

    expect(component.draft().topping_ids).toEqual(['t1']);
    expect(component.toppingLabel('t1')).toBe('Gomitas');
    expect(fixture.nativeElement.textContent).toContain('Gomitas');
  });

  /** Como `createEdit`, pero con `topping_ids`/`toppings` en la respuesta del detalle. */
  async function createEditWithToppings(
    id: string,
    toppingIds: string[],
    toppings: { id: string; name: string }[],
  ): Promise<void> {
    navigate = vi.fn().mockResolvedValue(true);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ProductFormComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(
          new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } }),
        ),
        { provide: CategoryService, useClass: FakeCategoryService },
        { provide: InventoryService, useClass: FakeInventoryService },
        { provide: UnitMeasureService, useClass: FakeUnitMeasureService },
        { provide: OptionGroupService, useClass: FakeOptionGroupService },
        { provide: PresentationService, useClass: FakePresentationService },
        { provide: PlanSummaryService, useValue: fakePlanSummaryService },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id }) } },
        },
        { provide: Router, useValue: { navigate } },
      ],
    });
    fixture = TestBed.createComponent(ProductFormComponent);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    await tick();

    http.expectOne(`${PRODUCTS}/${id}`).flush({
      id, category_id: 'c1', name: 'Granizado', description: null,
      preparation_type: 'prepared', image_url: null, active: true, available: true,
      tracks_inventory: false, is_topping: false, visible_en_qr: true,
      created_at: '2026-10-19T00:00:00',
      variants: [], deactivated: [] as unknown[],
      topping_ids: toppingIds, toppings,
    });
    await tick();
    fixture.detectChanges();
    await tick();
    fixture.detectChanges();
  }

});
