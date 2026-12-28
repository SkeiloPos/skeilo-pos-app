import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { UnitMeasuresPageComponent } from './unit-measures-page.component';
import { UnitMeasureService } from '../../../core/services/unit-measure.service';
import { UnitMeasureGroupService } from '../../../core/services/unit-measure-group.service';
import { TenantInfoService } from '../../../core/tenant/tenant-info.service';
import { AuthService } from '../../../core/services/auth.service';
import { ConfirmService } from '../../../shared/molecules/feedback/confirm.service';
import { ToastService } from '../../../shared/molecules/feedback/toast.service';
import { UnitMeasureGroup } from '../../../core/interfaces/unit-measure-group.interface';

function group(overrides: Partial<UnitMeasureGroup> = {}): UnitMeasureGroup {
  return {
    id: 'g1',
    name: 'Peso',
    units: [
      { id: 'u1', name: 'Gramo', abbreviation: 'g', is_base: true, active: true, factor_to_base: 1 },
      { id: 'u2', name: 'Kilogramo', abbreviation: 'kg', is_base: false, active: true, factor_to_base: 1000 },
    ],
    ...overrides,
  } as UnitMeasureGroup;
}

/** Caracterización previa a HU-013 (migración de la tabla de unidades por
 * grupo a app-data-table): fija el render actual antes de tocar el markup,
 * ya que este componente no tenía spec propio. */
describe('UnitMeasuresPageComponent (characterization)', () => {
  let fixture: ComponentFixture<UnitMeasuresPageComponent>;
  let groupService: {
    groups: ReturnType<typeof signal<UnitMeasureGroup[]>>;
    loading: ReturnType<typeof signal<boolean>>;
    error: ReturnType<typeof signal<string | null>>;
    blockingUnits: ReturnType<typeof signal<unknown[] | null>>;
    loadGroups: () => Promise<void>;
    reassignBase: () => Promise<boolean>;
    deleteGroup: () => Promise<boolean>;
  };

  beforeEach(async () => {
    groupService = {
      groups: signal<UnitMeasureGroup[]>([]),
      loading: signal(false),
      error: signal<string | null>(null),
      blockingUnits: signal<unknown[] | null>(null),
      loadGroups: async () => {},
      reassignBase: async () => true,
      deleteGroup: async () => true,
    };

    await TestBed.configureTestingModule({
      imports: [UnitMeasuresPageComponent],
      providers: [
        { provide: UnitMeasureGroupService, useValue: groupService },
        {
          provide: UnitMeasureService,
          useValue: {
            unitMeasures: signal([]),
            loadUnitMeasures: async () => {},
            toggleActive: async () => true,
          },
        },
        {
          provide: TenantInfoService,
          useValue: {
            info: signal(null),
            isSubmitting: signal(false),
            error: signal<string | null>(null),
            load: async () => {},
            update: async () => true,
          },
        },
        { provide: AuthService, useValue: { currentUser: signal(null) } },
        { provide: ConfirmService, useValue: { ask: async () => true } },
        { provide: ToastService, useValue: { success: () => {}, error: () => {} } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(UnitMeasuresPageComponent);
  });

  it('sin grupos muestra el mensaje vacío', () => {
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Aún no hay grupos de unidades');
  });

  it('pinta una tabla por grupo, con la unidad base primero y sin acciones de editar', () => {
    groupService.groups.set([group()]);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    const headers = Array.from(el.querySelectorAll('thead th')).map((th) => th.textContent?.trim());
    expect(headers).toEqual(['UNIDAD', 'EQUIVALENCIA', 'USO', 'ESTADO', 'ACCIÓN']);

    const rows = el.querySelectorAll('tbody tr');
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('Gramo');
    expect(rows[0].textContent).toContain('Unidad base · factor 1');
    expect(rows[0].textContent).toContain('No editable');
    expect(rows[1].textContent).toContain('Kilogramo');
    expect(rows[1].textContent).toContain('1 kg = 1000 g');
    expect(rows[1].textContent).toContain('Hacer base');
  });

  it('con un solo tipo de unidad activa, "Hacer base" no aparece (no hay a qué reasignar)', () => {
    groupService.groups.set([
      group({
        units: [{ id: 'u1', name: 'Gramo', abbreviation: 'g', is_base: true, active: true, factor_to_base: 1 } as any],
      }),
    ]);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).not.toContain('Hacer base');
  });
});
