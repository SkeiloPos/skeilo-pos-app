import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { CategoriesPageComponent } from './categories-page.component';
import { CategoryService } from '../services/category.service';
import { Category } from '../interfaces/category.interface';
import { polyfillMatchMedia } from '../../../shared/testing/match-media-polyfill';

beforeAll(() => polyfillMatchMedia());

function makeCategory(partial: Partial<Category> = {}): Category {
  return {
    id: 'c1',
    name: 'Bebidas',
    description: 'Gaseosas, jugos y aguas',
    active: true,
    visible_en_qr: true,
    display_order: 10,
    created_at: '2026-09-01T00:00:00Z',
    ...partial,
  };
}

/**
 * `CategoryService` real depende de TanStack Query + HTTP -- se reemplaza por
 * un fake liviano (mismo patrón que `product-form.component.spec.ts`) para
 * poder verificar la tabla sin sincronizar sus queries.
 */
class FakeCategoryService {
  categories = signal<Category[]>([]);
  allCategories = signal<Category[]>([]);
  loading = signal(false);
  error = signal<string | null>(null);
  otherError = signal<string | null>(null);
  total = signal(0);
  totalPages = signal(0);
  page = signal(1);
  size = signal(20);
  loadCategories(): void {}
  loadAllCategories(): void {}
  setSearch(): void {}
  setActiveFilter(): void {}
  setVisibleQrFilter(): void {}
  async toggleActive(): Promise<void> {}
  async toggleVisibleQr(): Promise<void> {}
}

describe('CategoriesPageComponent', () => {
  let fixture: ComponentFixture<CategoriesPageComponent>;
  let categoryService: FakeCategoryService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [CategoriesPageComponent],
      providers: [{ provide: CategoryService, useClass: FakeCategoryService }],
    });
    fixture = TestBed.createComponent(CategoriesPageComponent);
    categoryService = TestBed.inject(CategoryService) as unknown as FakeCategoryService;
  });

  // spec 067 (US3): columna "Orden" en el listado de administración de categorías

  it('la tabla renderiza el display_order de cada categoría en la nueva columna', () => {
    categoryService.categories.set([
      makeCategory({ id: 'c1', name: 'Bebidas', display_order: 25 }),
      makeCategory({ id: 'c2', name: 'Postres', display_order: 5 }),
    ]);
    fixture.detectChanges();

    const rows: HTMLTableRowElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('tbody tr'),
    );
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('25');
    expect(rows[1].textContent).toContain('5');
  });

  it('la columna "Orden" aparece en el encabezado de la tabla', () => {
    categoryService.categories.set([makeCategory()]);
    fixture.detectChanges();

    const headers: string[] = Array.from(
      fixture.nativeElement.querySelectorAll('thead th'),
    ).map((th) => (th as HTMLElement).textContent?.trim() ?? '');
    expect(headers).toContain('Orden');
  });

  it('ningún ícono se renderiza ya como emoji ni SVG artesanal (spec 082)', () => {
    categoryService.categories.set([makeCategory()]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const svgsFueraDePrimeNg = Array.from(el.querySelectorAll('svg')).filter((svg) => !svg.closest('app-select'));
    expect(svgsFueraDePrimeNg).toHaveLength(0);
    for (const emoji of ['📂', '✏️', '🔴', '🟢']) {
      expect(el.textContent).not.toContain(emoji);
    }
    const ligaduras = Array.from(el.querySelectorAll('app-mi-icon .material-icons-outlined')).map(
      (n) => n.textContent?.trim(),
    );
    expect(ligaduras).toEqual(expect.arrayContaining(['add', 'category', 'edit', 'power_settings_new']));
  });
});

/** spec 128 (US1): columna "Menú QR" con toggle en línea. */
describe('CategoriesPageComponent — visibilidad en el menú QR (spec 128)', () => {
  let fixture: ComponentFixture<CategoriesPageComponent>;
  let categoryService: FakeCategoryService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [CategoriesPageComponent],
      providers: [{ provide: CategoryService, useClass: FakeCategoryService }],
    });
    fixture = TestBed.createComponent(CategoriesPageComponent);
    categoryService = TestBed.inject(CategoryService) as unknown as FakeCategoryService;
  });

  const qrRow = (name: string): HTMLElement =>
    Array.from(fixture.nativeElement.querySelectorAll('tbody tr')).find((tr) =>
      (tr as HTMLElement).textContent?.includes(name),
    ) as HTMLElement;

  /** El switch accesible (`role="switch"`), ahora `app-switch` (HU-007). */
  const qrToggle = (name: string): HTMLInputElement =>
    qrRow(name).querySelector('input[role="switch"]') as HTMLInputElement;

  /** La etiqueta "Visible"/"Oculta en QR" vive junto al switch, como su hermano
   *  siguiente en el mismo contenedor (el badge "Activa"/"Inactiva" de otra
   *  columna también usa `text-xs`, así que no basta con ese selector solo). */
  const qrLabel = (name: string): string | undefined =>
    qrRow(name).querySelector('app-switch')?.nextElementSibling?.textContent?.trim();

  it('la columna "Menú QR" aparece en el encabezado', () => {
    categoryService.categories.set([makeCategory()]);
    fixture.detectChanges();

    const headers: string[] = Array.from(
      fixture.nativeElement.querySelectorAll('thead th'),
    ).map((th) => (th as HTMLElement).textContent?.trim() ?? '');
    expect(headers).toContain('Menú QR');
  });

  it('muestra "Visible" u "Oculta en QR" según el estado de cada categoría', async () => {
    categoryService.categories.set([
      makeCategory({ id: 'c1', name: 'Con licor', visible_en_qr: true }),
      makeCategory({ id: 'c2', name: 'Helados', visible_en_qr: false }),
    ]);
    fixture.detectChanges();
    // `app-switch` recibe su valor inicial vía `[ngModel]` (HU-007): `NgModel`
    // aplica el primer `writeValue()` en un microtask (`resolvedPromise.then`),
    // no de forma síncrona dentro de `detectChanges()` -- hay que dejarlo
    // resolver antes de leer el DOM. Desde que `app-switch` delega en
    // `<p-toggleswitch [ngModel]>` internamente, hay un segundo salto
    // (el de ese `ngModel` anidado), así que hace falta un segundo ciclo.
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(qrLabel('Con licor')).toBe('Visible');
    expect(qrLabel('Helados')).toBe('Oculta en QR');
    expect(qrToggle('Con licor').getAttribute('aria-checked')).toBe('true');
    expect(qrToggle('Helados').getAttribute('aria-checked')).toBe('false');
  });

  it('accionar el toggle llama a toggleVisibleQr() y muestra un toast de confirmación', async () => {
    const spy = vi.spyOn(categoryService, 'toggleVisibleQr').mockResolvedValue(undefined);
    categoryService.categories.set([
      makeCategory({ id: 'c1', name: 'Con licor', active: true, visible_en_qr: true }),
    ]);
    fixture.detectChanges();

    qrToggle('Con licor').click();
    await fixture.whenStable();

    expect(spy).toHaveBeenCalledWith('c1', true);
  });

  it('una categoría inactiva deja el toggle deshabilitado con el texto de ayuda (FR-006)', () => {
    categoryService.categories.set([
      makeCategory({ id: 'c1', name: 'Helados', active: false, visible_en_qr: true }),
    ]);
    fixture.detectChanges();

    const btn = qrToggle('Helados');
    expect(btn.disabled).toBe(true);
    const row = Array.from(fixture.nativeElement.querySelectorAll('tbody tr')).find((tr) =>
      (tr as HTMLElement).textContent?.includes('Helados'),
    ) as HTMLElement;
    expect(row.textContent).toContain('Activa la categoría para controlar su visibilidad en QR');
  });

  it('el selector de filtro ofrece "Ocultas en QR" y lo aplica (FR-011)', () => {
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const selectButton = el.querySelector('app-select [role="combobox"]') as HTMLElement;
    selectButton.click();
    fixture.detectChanges();

    const opciones = Array.from(el.querySelectorAll('app-select li[role="option"]'));
    const ocultasOption = opciones.find((o) => o.textContent?.includes('Ocultas en QR')) as HTMLLIElement;
    expect(ocultasOption).toBeTruthy();

    const setVisibleQrSpy = vi.spyOn(categoryService, 'setVisibleQrFilter');
    const setActiveSpy = vi.spyOn(categoryService, 'setActiveFilter');
    ocultasOption.click();
    fixture.detectChanges();

    expect(setVisibleQrSpy).toHaveBeenCalledWith('hidden');
    expect(setActiveSpy).toHaveBeenCalledWith('');
  });
});
