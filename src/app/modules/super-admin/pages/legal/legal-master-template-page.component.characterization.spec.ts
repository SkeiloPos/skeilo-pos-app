import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { LegalMasterTemplatePageComponent } from './legal-master-template-page.component';
import { LegalDocumentService } from '../../services/legal-document.service';
import { MasterLegalTemplate } from '../../interfaces/legal-document.interface';

function template(overrides: Partial<MasterLegalTemplate> = {}): MasterLegalTemplate {
  return {
    id: 't1',
    version: 1,
    estado: 'publicado',
    contenido_markdown: '# Hola',
    fecha_vigencia: '2026-01-01T00:00:00Z',
    published_at: '2026-01-01T00:00:00Z',
    ...overrides,
  } as MasterLegalTemplate;
}

/** Caracterización previa a HU-013 (migración de la tabla de historial a
 * app-data-table): fija el render actual de filas/columnas antes de tocar el
 * markup, ya que este componente no tenía spec propio. */
describe('LegalMasterTemplatePageComponent (characterization)', () => {
  let fixture: ComponentFixture<LegalMasterTemplatePageComponent>;
  let service: {
    loading: ReturnType<typeof signal<boolean>>;
    isSubmitting: ReturnType<typeof signal<boolean>>;
    error: ReturnType<typeof signal<string | null>>;
    templateHistory: ReturnType<typeof signal<MasterLegalTemplate[]>>;
    templateVariablesNoPermitidas: ReturnType<typeof signal<string[]>>;
    loadMasterTemplateHistory: () => Promise<void>;
  };

  beforeEach(async () => {
    service = {
      loading: signal(false),
      isSubmitting: signal(false),
      error: signal<string | null>(null),
      templateHistory: signal<MasterLegalTemplate[]>([]),
      templateVariablesNoPermitidas: signal<string[]>([]),
      loadMasterTemplateHistory: async () => {},
    };

    await TestBed.configureTestingModule({
      imports: [LegalMasterTemplatePageComponent],
      providers: [{ provide: LegalDocumentService, useValue: service }],
    }).compileComponents();

    fixture = TestBed.createComponent(LegalMasterTemplatePageComponent);
  });

  it('sin historial muestra el mensaje vacío', () => {
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Todavía no hay ninguna versión de la plantilla.');
  });

  it('pinta una fila por versión del historial con sus columnas', () => {
    service.templateHistory.set([
      template({ id: 't1', version: 2, estado: 'borrador', published_at: null }),
      template({ id: 't2', version: 1, estado: 'publicado' }),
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
    service.templateHistory.set([
      template({ id: 't1', version: 2, estado: 'borrador' }),
      template({ id: 't2', version: 1, estado: 'publicado' }),
    ]);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const rows = el.querySelectorAll('tbody tr');
    expect(rows[0].textContent).toContain('Eliminar borrador');
    expect(rows[1].textContent).not.toContain('Eliminar borrador');
  });
});
