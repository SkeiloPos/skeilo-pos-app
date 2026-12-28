import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Router } from '@angular/router';
import { SuppliersPageComponent } from './suppliers-page.component';
import { SuppliersService } from '../services/suppliers.service';
import { Supplier } from '../interfaces/supplier.interface';

function supplier(overrides: Partial<Supplier> = {}): Supplier {
  return {
    id: 's1',
    name: 'Lácteos del Valle',
    tax_id: '900123456',
    phone: '3001234567',
    email: 'contacto@lacteos.co',
    active: true,
    is_system: false,
    ...overrides,
  } as Supplier;
}

/** Caracterización previa a HU-013 (migración de la tabla de proveedores a
 * app-data-table): fija el render actual antes de tocar el markup, ya que
 * este componente no tenía spec propio. */
describe('SuppliersPageComponent (characterization)', () => {
  let fixture: ComponentFixture<SuppliersPageComponent>;
  let service: {
    suppliers: ReturnType<typeof signal<Supplier[]>>;
    isLoading: ReturnType<typeof signal<boolean>>;
    loadSuppliers: () => Promise<void>;
    toggleActive: (id: string, current: boolean) => Promise<boolean>;
  };

  beforeEach(async () => {
    service = {
      suppliers: signal<Supplier[]>([]),
      isLoading: signal(false),
      loadSuppliers: async () => {},
      toggleActive: async () => true,
    };

    await TestBed.configureTestingModule({
      imports: [SuppliersPageComponent],
      providers: [
        { provide: SuppliersService, useValue: service },
        { provide: Router, useValue: { navigate: () => Promise.resolve(true) } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(SuppliersPageComponent);
  });

  it('sin proveedores muestra el mensaje vacío', () => {
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('No se encontraron proveedores');
  });

  it('pinta una fila por proveedor con sus columnas', () => {
    service.suppliers.set([
      supplier({ id: 's1', name: 'Lácteos del Valle', active: true }),
      supplier({ id: 's2', name: 'Frutas del Norte', active: false, is_system: true }),
    ]);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    const headers = Array.from(el.querySelectorAll('thead th')).map((th) => th.textContent?.trim());
    expect(headers).toEqual(['Nombre', 'NIT', 'Teléfono', 'Email', 'Estado', 'Acciones']);

    const rows = el.querySelectorAll('tbody tr');
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('Lácteos del Valle');
    expect(rows[0].textContent).toContain('Activo');
    expect(rows[1].textContent).toContain('Frutas del Norte');
    expect(rows[1].textContent).toContain('Inactivo');
  });

  it('el proveedor de sistema (is_system) no muestra el botón "Insumos"', () => {
    service.suppliers.set([
      supplier({ id: 's1', is_system: false }),
      supplier({ id: 's2', is_system: true }),
    ]);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const rows = el.querySelectorAll('tbody tr');
    expect(rows[0].textContent).toContain('Insumos');
    expect(rows[1].textContent).not.toContain('Insumos');
  });
});
