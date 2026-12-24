import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { LegalPlatformDocumentsPageComponent } from './legal-platform-documents-page.component';
import { LegalDocumentService } from '../../services/legal-document.service';
import { PlatformLegalDocument } from '../../interfaces/legal-document.interface';

function doc(overrides: Partial<PlatformLegalDocument> = {}): PlatformLegalDocument {
  return {
    id: 'd1',
    tipo: 'terminos',
    version: 1,
    estado: 'publicado',
    contenido_markdown: '# Hola',
    fecha_vigencia: '2026-01-01T00:00:00Z',
    published_at: '2026-01-01T00:00:00Z',
    ...overrides,
  } as PlatformLegalDocument;
}

/** Caracterización previa a HU-013 (migración de la tabla de historial a
 * app-data-table): fija el render actual antes de tocar el markup, ya que
 * este componente no tenía spec propio. */
describe('LegalPlatformDocumentsPageComponent (characterization)', () => {
  let fixture: ComponentFixture<LegalPlatformDocumentsPageComponent>;
  let service: {
    loading: ReturnType<typeof signal<boolean>>;
    isSubmitting: ReturnType<typeof signal<boolean>>;
    error: ReturnType<typeof signal<string | null>>;
    history: ReturnType<typeof signal<PlatformLegalDocument[]>>;
    loadHistory: () => Promise<void>;
  };

  beforeEach(async () => {
    service = {
      loading: signal(false),
      isSubmitting: signal(false),
      error: signal<string | null>(null),
      history: signal<PlatformLegalDocument[]>([]),
      loadHistory: async () => {},
    };

    await TestBed.configureTestingModule({
      imports: [LegalPlatformDocumentsPageComponent],
      providers: [{ provide: LegalDocumentService, useValue: service }],
    }).compileComponents();

    fixture = TestBed.createComponent(LegalPlatformDocumentsPageComponent);
  });

  it('sin historial muestra el mensaje vacío', () => {
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Todavía no hay ninguna versión de este documento.');
  });

  it('pinta una fila por versión del historial con sus columnas', () => {
    service.history.set([
      doc({ id: 'd1', version: 2, estado: 'borrador', published_at: null }),
      doc({ id: 'd2', version: 1, estado: 'publicado' }),
    ]);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    const headers = Array.from(el.querySelectorAll('thead th')).map((th) => th.textContent?.trim());
    expect(headers).toEqual(['Versión', 'Estado', 'Vigencia', 'Publicado', '']);

    const rows = el.querySelectorAll('tbody tr');
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('2');
    expect(rows[0].textContent).toContain('borrador');
    expect(rows[1].textContent).toContain('1');
    expect(rows[1].textContent).toContain('publicado');
  });

  it('una versión en borrador muestra el botón "Eliminar borrador"; una publicada no', () => {
    service.history.set([
      doc({ id: 'd1', version: 2, estado: 'borrador' }),
      doc({ id: 'd2', version: 1, estado: 'publicado' }),
    ]);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const rows = el.querySelectorAll('tbody tr');
    expect(rows[0].textContent).toContain('Eliminar borrador');
    expect(rows[1].textContent).not.toContain('Eliminar borrador');
  });
});
