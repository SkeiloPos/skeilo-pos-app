import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { CashOverviewComponent } from './cash-overview.component';
import { CashSessionStore } from '../services/cash-session.store';

/**
 * Test de caracterización (CLAUDE.md). HU-013 reemplaza la tabla de
 * escritorio de "Cajas" por `app-data-table`; fija lo que el `<table>`
 * actual pinta HOY, antes de tocarlo.
 */
describe('CashOverviewComponent — caracterización de la tabla de cajas (escritorio)', () => {
  function fakeStore() {
    return {
      error: signal<string | null>(null),
      newRegisterName: signal(''),
      isSubmitting: signal(false),
      overview: signal([
        {
          register: { id: 'r1', name: 'Caja 1' },
          shift: { user_name: 'Ana', opened_at: '2026-01-01T08:00:00Z' },
          expected: 95000,
        },
        {
          register: { id: 'r2', name: 'Caja 2' },
          shift: null,
          expected: null,
        },
      ]),
      openHistory: () => {},
      createRegister: () => {},
      formatDate: (d: string) => d,
      fmt: (n: number) => `$ ${n}`,
      operateRegister: () => {},
      abrirCajaDesdeOverview: () => {},
    };
  }

  function setup(store = fakeStore()) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [CashOverviewComponent],
      providers: [{ provide: CashSessionStore, useValue: store }],
    });
    const fixture = TestBed.createComponent(CashOverviewComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('pinta una fila de tabla por caja, con sus 6 columnas en el orden actual', () => {
    const fixture = setup();
    const rows: Element[] = Array.from(fixture.nativeElement.querySelectorAll('table tbody tr'));
    expect(rows.length).toBe(2);
    const open = Array.from(rows[0].querySelectorAll('td')).map((td) =>
      (td as Element).textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(open).toEqual(['Caja 1', 'Turno abierto', 'Ana', '2026-01-01T08:00:00Z', '$ 95000', 'Operar']);
    const closed = Array.from(rows[1].querySelectorAll('td')).map((td) =>
      (td as Element).textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(closed).toEqual(['Caja 2', 'Sin turno', '—', '—', '—', 'Abrir turno']);
  });

  it('pinta el mismo encabezado de 6 columnas', () => {
    const fixture = setup();
    const headers = Array.from(fixture.nativeElement.querySelectorAll('table thead th')).map(
      (th) => (th as Element).textContent?.trim(),
    );
    expect(headers).toEqual(['Caja', 'Estado', 'Cajero', 'Apertura', 'Efectivo esperado', 'Acciones']);
  });

  it('sin cajas no pinta la tabla, solo el mensaje vacío', () => {
    const store = fakeStore();
    store.overview.set([]);
    const fixture = setup(store);
    expect(fixture.nativeElement.querySelector('table')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('No hay cajas registradas');
  });
});
