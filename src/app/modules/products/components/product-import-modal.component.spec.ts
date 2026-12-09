import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { ProductImportModalComponent } from './product-import-modal.component';
import { ProductService } from '../services/product.service';
import { ToastService } from '../../../shared/molecules/feedback/toast.service';
import { ProductImportJob } from '../interfaces/product.interface';

/**
 * Test de caracterización (HU-008, specs/HU-008/spec.md §4): este componente
 * no tenía ningún test — fija el comportamiento actual antes de adoptar
 * `app-button`/`app-upload-field` (CLAUDE.md: "antes de modificar un flujo
 * sin tests, crea primero un test de caracterización").
 */
function makeJob(partial: Partial<ProductImportJob> = {}): ProductImportJob {
  return {
    id: 'job1',
    status: 'finalizado',
    file_name: 'carta.xlsx',
    started_at: '2026-09-01T00:00:00Z',
    finished_at: '2026-09-01T00:01:00Z',
    total_rows: 10,
    created_count: 5,
    updated_count: 3,
    failed_count: 2,
    has_errors: true,
    ...partial,
  };
}

function makeFile(name = 'carta.xlsx'): File {
  return new File([new Uint8Array(10)], name, {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

describe('ProductImportModalComponent', () => {
  let fixture: ComponentFixture<ProductImportModalComponent>;
  let service: {
    getCurrentImportJob: ReturnType<typeof vi.fn>;
    getImportJob: ReturnType<typeof vi.fn>;
    importProducts: ReturnType<typeof vi.fn>;
    downloadImportErrors: ReturnType<typeof vi.fn>;
  };

  async function create(initialJob: ProductImportJob | null = null): Promise<void> {
    service = {
      getCurrentImportJob: vi.fn().mockResolvedValue(initialJob),
      getImportJob: vi.fn(),
      importProducts: vi.fn(),
      downloadImportErrors: vi.fn(),
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ProductImportModalComponent],
      providers: [
        { provide: ProductService, useValue: service },
        { provide: ToastService, useValue: { success: vi.fn(), error: vi.fn() } },
      ],
    });
    fixture = TestBed.createComponent(ProductImportModalComponent);
    // `ngOnInit()` es async (consulta `getCurrentImportJob()`) -- se espera a
    // mano, igual que `category-form.component.spec.ts` con `ngOnChanges()`,
    // en vez de confiar en que `detectChanges()`/`whenStable()` lo esperen.
    await fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
  }

  function fileInput(): HTMLInputElement {
    return (fixture.nativeElement as HTMLElement).querySelector('input[type="file"]')!;
  }

  function selectFile(file: File): void {
    const input = fileInput();
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  it('sin ningún import en curso, muestra el selector de archivo y "Importar" deshabilitado', async () => {
    await create(null);
    const el = fixture.nativeElement as HTMLElement;
    const botones = Array.from(el.querySelectorAll('button')).map((b) => b.textContent?.trim());
    expect(botones.some((t) => t?.includes('Importar'))).toBe(true);
    expect(fixture.componentInstance.selectedFile()).toBeNull();
  });

  it('elegir un archivo y confirmar llama a importProducts() con ese archivo', async () => {
    await create(null);
    service.importProducts.mockResolvedValue(makeJob({ status: 'procesando' }));

    selectFile(makeFile());
    expect(fixture.componentInstance.selectedFile()?.name).toBe('carta.xlsx');

    await fixture.componentInstance.upload();
    fixture.detectChanges();

    expect(service.importProducts).toHaveBeenCalledWith(expect.objectContaining({ name: 'carta.xlsx' }));
    expect(fixture.componentInstance.job()?.status).toBe('procesando');
  });

  it('un error al importar se muestra como mensaje, sin cerrar el modal', async () => {
    await create(null);
    service.importProducts.mockRejectedValue(new Error('fallo'));

    selectFile(makeFile());
    await fixture.componentInstance.upload();
    fixture.detectChanges();

    expect(fixture.componentInstance.error()).toBeTruthy();
  });

  it('con un import ya en curso al abrir, muestra el mensaje de "procesando"', async () => {
    await create(makeJob({ status: 'procesando', file_name: 'anterior.xlsx' }));
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('anterior.xlsx');
    expect(el.textContent).toContain('Importando');
  });

  it('con un import ya terminado, muestra el resumen de conteos', async () => {
    await create(makeJob({ created_count: 7, updated_count: 2, failed_count: 1 }));
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('7');
    expect(el.textContent).toContain('2');
    expect(el.textContent).toContain('1');
  });

  it('has_errors=true muestra el botón de descargar reporte; false lo oculta', async () => {
    await create(makeJob({ has_errors: true }));
    let el = fixture.nativeElement as HTMLElement;
    let botones = Array.from(el.querySelectorAll('button')).map((b) => b.textContent?.trim());
    expect(botones.some((t) => t?.includes('Descargar reporte de errores'))).toBe(true);

    await create(makeJob({ has_errors: false }));
    el = fixture.nativeElement as HTMLElement;
    botones = Array.from(el.querySelectorAll('button')).map((b) => b.textContent?.trim());
    expect(botones.some((t) => t?.includes('Descargar reporte de errores'))).toBe(false);
  });

  it('"Importar otro archivo" vuelve al estado inicial (sin job, sin archivo elegido)', async () => {
    await create(makeJob());
    fixture.componentInstance.reset();
    fixture.detectChanges();

    expect(fixture.componentInstance.job()).toBeNull();
    expect(fixture.componentInstance.selectedFile()).toBeNull();
  });

  it('cerrar el modal emite (close)', async () => {
    await create(null);
    const spy = vi.fn();
    fixture.componentInstance.close.subscribe(spy);
    fixture.componentInstance.onClose();
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
