import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { PaymentMethodCatalogPageComponent } from './payment-method-catalog-page.component';
import { PaymentMethodCatalogService } from '../services/payment-method-catalog.service';
import { PaymentMethodCatalogEntry } from '../interfaces/payment-method-catalog.interface';

function entry(overrides: Partial<PaymentMethodCatalogEntry> = {}): PaymentMethodCatalogEntry {
  return {
    id: 'e1',
    name: 'Efectivo',
    type: 'cash',
    fields: [],
    active: true,
    ...overrides,
  } as PaymentMethodCatalogEntry;
}

/** Caracterización previa a HU-013 (migración de la tabla del catálogo a
 * app-data-table): fija el render actual antes de tocar el markup, ya que
 * este componente no tenía spec propio. */
describe('PaymentMethodCatalogPageComponent (characterization)', () => {
  let fixture: ComponentFixture<PaymentMethodCatalogPageComponent>;
  let service: {
    entries: ReturnType<typeof signal<PaymentMethodCatalogEntry[]>>;
    loading: ReturnType<typeof signal<boolean>>;
    error: ReturnType<typeof signal<string | null>>;
    load: () => Promise<void>;
    update: (id: string, patch: { active: boolean }) => Promise<boolean>;
  };

  beforeEach(async () => {
    service = {
      entries: signal<PaymentMethodCatalogEntry[]>([]),
      loading: signal(false),
      error: signal<string | null>(null),
      load: async () => {},
      update: async () => true,
    };

    await TestBed.configureTestingModule({
      imports: [PaymentMethodCatalogPageComponent],
      providers: [{ provide: PaymentMethodCatalogService, useValue: service }],
    }).compileComponents();

    fixture = TestBed.createComponent(PaymentMethodCatalogPageComponent);
  });

  it('sin catálogo muestra el mensaje vacío con botón de crear', () => {
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Aún no hay métodos de pago en el catálogo');
    expect(el.textContent).toContain('Crear el primero');
  });

  it('pinta una fila por método con sus columnas', () => {
    service.entries.set([
      entry({ id: 'e1', name: 'Efectivo', type: 'cash', active: true }),
      entry({ id: 'e2', name: 'Nequi', type: 'transfer', fields: [{ key: 'phone' } as any], active: false }),
    ]);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    const headers = Array.from(el.querySelectorAll('thead th')).map((th) => th.textContent?.trim());
    expect(headers).toEqual(['Nombre', 'Tipo', 'Campos', 'Estado', '']);

    const rows = el.querySelectorAll('tbody tr');
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('Efectivo');
    expect(rows[0].textContent).toContain('Efectivo');
    expect(rows[0].textContent).toContain('Ninguno');
    expect(rows[0].textContent).toContain('Activo');
    expect(rows[1].textContent).toContain('Nequi');
    expect(rows[1].textContent).toContain('Transferencia');
    expect(rows[1].textContent).toContain('1 campo(s)');
    expect(rows[1].textContent).toContain('Inactivo');
  });

  it('el botón de la fila alterna entre Desactivar y Activar según el estado', () => {
    service.entries.set([entry({ id: 'e1', active: true }), entry({ id: 'e2', active: false })]);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const rows = el.querySelectorAll('tbody tr');
    expect(rows[0].textContent).toContain('Desactivar');
    expect(rows[1].textContent).toContain('Activar');
  });
});
