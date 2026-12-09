import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { HttpErrorResponse, HttpHeaders, HttpResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { QueryClient, provideTanStackQuery } from '@tanstack/angular-query-experimental';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { InventoryPageComponent } from './inventory-page.component';
import { InventoryService } from '../services/inventory.service';
import { ToastService } from '../../../shared/molecules/feedback/toast.service';
import { ConfirmService } from '../../../shared/molecules/feedback/confirm.service';
import { TenantInfoService } from '../../../core/tenant/tenant-info.service';
import { SearchableSelectComponent } from '../../../shared/molecules/searchable-select/searchable-select.component';
import { Purchase } from '../interfaces/inventory.interface';
import { PlanSummaryService } from '../../plan/services/plan-summary.service';
import { PlanSummary } from '../../plan/interfaces/plan-summary.interface';
import { environment } from '../../../../environments/environment';

describe('InventoryPageComponent — íconos estandarizados (spec 082)', () => {
  function crear() {
    TestBed.configureTestingModule({
      imports: [InventoryPageComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(
          new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } }),
        ),
      ],
    });
    const fixture = TestBed.createComponent(InventoryPageComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('el botón "Nuevo insumo" ya no usa un SVG artesanal', () => {
    const fixture = crear();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('svg')).toBeNull();
    const icon = el.querySelector('app-mi-icon .material-icons-outlined');
    expect(icon?.textContent?.trim()).toBe('add');
  });

  it('el botón de cerrar del panel de recepción de compra usa el nuevo componente', () => {
    const fixture = crear();
    fixture.componentInstance.receivePurchase.set({
      id: 'p1',
      status: 'pendiente',
      items: [],
    } as never);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).not.toContain('✕');
    const ligaduras = Array.from(el.querySelectorAll('app-mi-icon .material-icons-outlined')).map(
      (n) => n.textContent?.trim(),
    );
    expect(ligaduras).toContain('close');
  });
});

describe('InventoryPageComponent — exportar inventario (spec 086)', () => {
  function crear() {
    TestBed.configureTestingModule({
      imports: [InventoryPageComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(
          new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } }),
        ),
      ],
    });
    const fixture = TestBed.createComponent(InventoryPageComponent);
    fixture.detectChanges();
    return fixture;
  }

  afterEach(() => vi.restoreAllMocks());

  /** Mismo patrón que `transfer-details-step.component.spec.ts`: intercepta
   *  `document.createElement('a')` para espiar el `click()` de la ancla
   *  temporal de descarga, sin tocar el resto del DOM. */
  function installAnchorSpy(): { clicks: () => { download: string }[] } {
    const clicks: { download: string }[] = [];
    const realCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      const el = realCreateElement(tag);
      if (tag === 'a') {
        vi.spyOn(el as HTMLAnchorElement, 'click').mockImplementation(() => {
          clicks.push({ download: (el as HTMLAnchorElement).download });
        });
      }
      return el;
    });
    return { clicks: () => clicks };
  }

  function exportButton(fixture: ReturnType<typeof crear>): HTMLButtonElement {
    const buttons = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('button'),
    ) as HTMLButtonElement[];
    const btn = buttons.find((b) => b.textContent?.includes('Exportar Inventario'));
    if (!btn) throw new Error('Botón "Exportar Inventario" no encontrado');
    return btn;
  }

  /** Abre el panel de filtros de exportación (spec 142) y confirma con "Exportar",
   *  reemplazando el click único de antes de esta spec. El panel se renderiza vía
   *  `CdkConnectedOverlay` (para no quedar recortado por el `overflow-hidden` de la
   *  tarjeta de la tabla, ver spec 142) -- queda fuera de `fixture.nativeElement`,
   *  en el `.cdk-overlay-container` que CDK agrega a `document.body`. */
  function clickExport(fixture: ReturnType<typeof crear>): void {
    exportButton(fixture).click();
    fixture.detectChanges();
    const buttons = Array.from(document.body.querySelectorAll('button')) as HTMLButtonElement[];
    const confirmBtn = buttons.find((b) => b.textContent?.trim() === 'Exportar');
    if (!confirmBtn) throw new Error('Botón "Exportar" del panel de filtros no encontrado');
    confirmBtn.click();
  }

  it('en éxito, llama a service.exportItems() y dispara la descarga vía blob URL + <a download>', () => {
    const fixture = crear();
    const service = TestBed.inject(InventoryService);
    const blob = new Blob(['contenido'], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const response = new HttpResponse({
      body: blob,
      headers: new HttpHeaders({
        'Content-Disposition': 'attachment; filename="inventario_2026-09-22.xlsx"',
      }),
      status: 200,
    });
    const exportSpy = vi.spyOn(service, 'exportItems').mockReturnValue(of(response));
    const createObjectURL = vi.fn().mockReturnValue('blob:fake');
    const revokeObjectURL = vi.fn();
    (URL as unknown as { createObjectURL: typeof createObjectURL }).createObjectURL =
      createObjectURL;
    (URL as unknown as { revokeObjectURL: typeof revokeObjectURL }).revokeObjectURL =
      revokeObjectURL;
    const { clicks } = installAnchorSpy();

    clickExport(fixture);

    expect(exportSpy).toHaveBeenCalled();
    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(clicks()).toEqual([{ download: 'inventario_2026-09-22.xlsx' }]);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:fake');
  });

  it('si el export falla por un error cualquiera, muestra su aviso fijo «No se pudo exportar el inventario»', () => {
    const fixture = crear();
    const service = TestBed.inject(InventoryService);
    const toast = TestBed.inject(ToastService);
    vi.spyOn(service, 'exportItems').mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 500, error: { detail: 'boom' } })),
    );
    const errorSpy = vi.spyOn(toast, 'error');

    clickExport(fixture);

    expect(errorSpy).toHaveBeenCalledWith('No se pudo exportar el inventario');
  });

  it('spec 141: si el export falla porque el módulo se perdió, NO repite su aviso fijo (el interceptor ya avisó)', () => {
    const fixture = crear();
    const service = TestBed.inject(InventoryService);
    const toast = TestBed.inject(ToastService);
    vi.spyOn(service, 'exportItems').mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 403,
            // Forma que entrega `moduleAccessInterceptor`: `error` ya como objeto, nunca un Blob.
            error: { code: 'MODULE_NOT_IN_PLAN', module: 'inventario', detail: 'Esta funcionalidad no está incluida en tu plan' },
          }),
      ),
    );
    const errorSpy = vi.spyOn(toast, 'error');

    clickExport(fixture);

    expect(errorSpy).not.toHaveBeenCalled();
  });

  describe('sin encabezado Content-Disposition: nombre de respaldo con el día LOCAL del negocio (spec 138, A-147)', () => {
    afterEach(() => vi.useRealTimers());

    function descargarSinEncabezado(timezone: string | null, ahora: string): string {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(ahora));
      const fixture = crear();
      if (timezone !== null) {
        TestBed.inject(TenantInfoService).hydrate({
          id: 1,
          name: 'Heladería de prueba',
          host: 'prueba.skeilopos.com',
          logo_url: null,
          receipt_message: null,
          timezone,
        });
      }
      const service = TestBed.inject(InventoryService);
      const response = new HttpResponse({
        body: new Blob(['contenido']),
        headers: new HttpHeaders(),
        status: 200,
      });
      vi.spyOn(service, 'exportItems').mockReturnValue(of(response));
      (URL as unknown as { createObjectURL: () => string }).createObjectURL = vi
        .fn()
        .mockReturnValue('blob:fake');
      (URL as unknown as { revokeObjectURL: () => void }).revokeObjectURL = vi.fn();
      const { clicks } = installAnchorSpy();

      clickExport(fixture);

      return clicks()[0].download;
    }

    // 2026-10-26T01:00Z = 20:00 del 25/10 en Bogotá: el día UTC ya es el 26.
    it('Bogotá a las 20:00 locales: usa el día 25, no el día UTC (26)', () => {
      expect(descargarSinEncabezado('America/Bogota', '2026-10-26T01:00:00Z')).toBe(
        'inventario_2026-10-25.xlsx',
      );
    });

    it('Ciudad de México a las 19:00 locales: día 25', () => {
      expect(descargarSinEncabezado('America/Mexico_City', '2026-10-26T01:00:00Z')).toBe(
        'inventario_2026-10-25.xlsx',
      );
    });

    it('Madrid a las 02:00 locales: día 26', () => {
      expect(descargarSinEncabezado('Europe/Madrid', '2026-10-26T01:00:00Z')).toBe(
        'inventario_2026-10-26.xlsx',
      );
    });

    it('sin la información del negocio cargada usa la zona de respaldo (Bogotá)', () => {
      expect(descargarSinEncabezado(null, '2026-10-26T01:00:00Z')).toBe(
        'inventario_2026-10-25.xlsx',
      );
    });
  });

  it('en error, llama a toast.error(...) y no crea ningún enlace de descarga', () => {
    const fixture = crear();
    const service = TestBed.inject(InventoryService);
    const toast = TestBed.inject(ToastService);
    vi.spyOn(service, 'exportItems').mockReturnValue(throwError(() => new Error('fallo simulado')));
    const errorSpy = vi.spyOn(toast, 'error');
    const createObjectURL = vi.fn();
    (URL as unknown as { createObjectURL: typeof createObjectURL }).createObjectURL =
      createObjectURL;
    const { clicks } = installAnchorSpy();

    clickExport(fixture);

    expect(errorSpy).toHaveBeenCalled();
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(clicks()).toEqual([]);
  });
});

describe('InventoryPageComponent — selector de insumo del tab Movimientos (spec 098)', () => {
  const BASE = `${environment.apiBaseUrl}/inventory`;

  function crear() {
    TestBed.configureTestingModule({
      imports: [InventoryPageComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(
          new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } }),
        ),
      ],
    });
    const fixture = TestBed.createComponent(InventoryPageComponent);
    fixture.detectChanges();
    fixture.componentInstance.setTab('movements');
    fixture.detectChanges();
    return fixture;
  }

  it('busca en el servidor: encuentra un insumo aunque no esté en la lista ya cargada', async () => {
    const fixture = crear();
    const http = TestBed.inject(HttpTestingController);

    const picker = fixture.debugElement.query(By.directive(SearchableSelectComponent));
    expect(picker).toBeTruthy();
    const searchFn = picker!.componentInstance.search as
      | ((q: string) => Promise<{ id: string; label: string }[]>)
      | undefined;
    expect(searchFn).toBeTruthy();

    const promise = searchFn!('mozar');

    const req = http.expectOne(
      (r) => r.url === `${BASE}/items` && r.params.get('search') === 'mozar',
    );
    req.flush({
      items: [
        {
          id: 'i-105',
          name: 'QUESO MOZARELA BLOQUE X 2500 GRAMOS',
          unit_measure_id: 'um-1',
          type: 'insumo',
          current_stock: '1',
          min_stock: '0',
          unit_cost: '0',
          active: true,
        },
      ],
      total: 1,
      page: 1,
      size: 20,
      pages: 1,
    });

    const resultado = await promise;
    expect(resultado).toEqual([{ id: 'i-105', label: 'QUESO MOZARELA BLOQUE X 2500 GRAMOS' }]);
  });
});

describe('InventoryPageComponent — eliminar orden/borrador pendiente (spec 140)', () => {
  function crear() {
    TestBed.configureTestingModule({
      imports: [InventoryPageComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(
          new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } }),
        ),
      ],
    });
    const fixture = TestBed.createComponent(InventoryPageComponent);
    fixture.detectChanges();
    return fixture;
  }

  const DRAFT_PURCHASE: Purchase = {
    id: 'p-draft',
    supplier_id: null,
    invoice_number: 'FC-1',
    status: 'draft',
    isIncomplete: true,
    total: 8000,
    purchased_at: '2026-01-01T00:00:00Z',
    voided_at: null,
    voided_by: null,
    items: [],
  };

  it('al confirmar, llama a service.deletePurchase(id) y muestra un toast de éxito', async () => {
    const fixture = crear();
    const component = fixture.componentInstance;
    const service = TestBed.inject(InventoryService);
    const confirm = TestBed.inject(ConfirmService);
    const toast = TestBed.inject(ToastService);

    vi.spyOn(confirm, 'ask').mockResolvedValue(true);
    const deleteSpy = vi.spyOn(service, 'deletePurchase').mockResolvedValue(true);
    const successSpy = vi.spyOn(toast, 'success');

    await component.deleteDraft(DRAFT_PURCHASE);

    expect(deleteSpy).toHaveBeenCalledWith('p-draft');
    expect(successSpy).toHaveBeenCalled();
  });

  it('al cancelar la confirmación, no llama al backend', async () => {
    const fixture = crear();
    const component = fixture.componentInstance;
    const service = TestBed.inject(InventoryService);
    const confirm = TestBed.inject(ConfirmService);

    vi.spyOn(confirm, 'ask').mockResolvedValue(false);
    const deleteSpy = vi.spyOn(service, 'deletePurchase');

    await component.deleteDraft(DRAFT_PURCHASE);

    expect(deleteSpy).not.toHaveBeenCalled();
  });

  it('si el backend rechaza (p. ej. ya no es draft), muestra un toast de error', async () => {
    const fixture = crear();
    const component = fixture.componentInstance;
    const service = TestBed.inject(InventoryService);
    const confirm = TestBed.inject(ConfirmService);
    const toast = TestBed.inject(ToastService);

    vi.spyOn(confirm, 'ask').mockResolvedValue(true);
    vi.spyOn(service, 'deletePurchase').mockResolvedValue(false);
    vi.spyOn(service, 'error').mockReturnValue(
      'Solo se puede eliminar mientras no se haya recibido nada',
    );
    const errorSpy = vi.spyOn(toast, 'error');

    await component.deleteDraft(DRAFT_PURCHASE);

    expect(errorSpy).toHaveBeenCalledWith(
      'Solo se puede eliminar mientras no se haya recibido nada',
    );
  });
});

describe('InventoryPageComponent — pestaña «Compras» sin indicador propio (spec 141, US3.5, FR-013)', () => {
  function crear(summary: PlanSummary | null) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [InventoryPageComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(
          new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } }),
        ),
      ],
    });
    TestBed.inject(PlanSummaryService).summary.set(summary);
    const fixture = TestBed.createComponent(InventoryPageComponent);
    fixture.detectChanges();
    return fixture;
  }

  const SOLO_INVENTARIO: PlanSummary = {
    plan_name: 'Solo inventario',
    ciclo_facturacion: null,
    plan_vence_en: null,
    vencido: false,
    resources: {},
    // Ningún indicador de Compras: ya no existe en el contrato (spec 141).
    modules: { inventario: true, promociones: false, cocina: false },
  };

  function pestanas(fixture: ReturnType<typeof crear>): string[] {
    return Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('div.border-b > button'),
    ).map((b) => b.textContent?.trim() ?? '');
  }

  it('con un plan que solo incluye Inventario, la pestaña «Compras» aparece', () => {
    const fixture = crear(SOLO_INVENTARIO);

    expect(pestanas(fixture)).toContain('Compras');
  });

  it('con el plan aún desconocido también aparece: a esta pantalla solo se entra con el módulo (guardia de la ruta)', () => {
    const fixture = crear(null);

    expect(pestanas(fixture)).toContain('Compras');
  });

  it('al abrirla se pinta su contenido', () => {
    const fixture = crear(SOLO_INVENTARIO);
    const el = fixture.nativeElement as HTMLElement;
    const compras = Array.from(el.querySelectorAll('div.border-b > button')).find(
      (b) => b.textContent?.trim() === 'Compras',
    ) as HTMLButtonElement;

    compras.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.tab()).toBe('purchases');
    expect(el.textContent).toMatch(/Cargando compras|Aún no hay compras registradas/);
  });
});

describe('InventoryPageComponent — redirección desde compra sugerida (spec 163, FR-010)', () => {
  function crear(queryParams: Record<string, string>) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [InventoryPageComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(
          new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } }),
        ),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap(queryParams) } },
        },
      ],
    });
    const fixture = TestBed.createComponent(InventoryPageComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('`?tab=purchases` abre directo la pestaña «Compras»', () => {
    const fixture = crear({ tab: 'purchases' });
    expect(fixture.componentInstance.tab()).toBe('purchases');
  });

  it('sin ese query param, sigue abriendo en «Insumos» (sin cambios)', () => {
    const fixture = crear({});
    expect(fixture.componentInstance.tab()).toBe('items');
  });
});

describe('InventoryPageComponent — botón «Compra sugerida» solo con insumos bajo mínimo', () => {
  function crear() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [InventoryPageComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(
          new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } }),
        ),
      ],
    });
    const fixture = TestBed.createComponent(InventoryPageComponent);
    fixture.detectChanges();
    return fixture;
  }

  function boton(fixture: ReturnType<typeof crear>): HTMLButtonElement | undefined {
    return Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button'))
      .find((b) => b.textContent?.includes('Compra sugerida'));
  }

  it('sin insumos bajo mínimo (0), el botón no aparece', () => {
    const fixture = crear();
    TestBed.inject(InventoryService).lowStockItems.set([]);
    fixture.detectChanges();

    expect(boton(fixture)).toBeUndefined();
  });

  it('con al menos un insumo bajo mínimo, el botón sí aparece', () => {
    const fixture = crear();
    TestBed.inject(InventoryService).lowStockItems.set([
      { id: 'item-1', name: 'Almendras', current_stock: 10, min_stock: 500 },
    ]);
    fixture.detectChanges();

    expect(boton(fixture)).toBeDefined();
  });
});
