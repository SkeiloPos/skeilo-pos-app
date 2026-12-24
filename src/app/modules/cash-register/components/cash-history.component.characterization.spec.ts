import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { CashHistoryComponent } from './cash-history.component';
import { CashSessionStore } from '../services/cash-session.store';

/**
 * Test de caracterización (CLAUDE.md). HU-013 reemplaza la tabla de
 * escritorio del historial de cierres por `app-data-table`; fija lo que el
 * `<table>` actual pinta HOY, antes de tocarlo.
 */
describe('CashHistoryComponent — caracterización de la tabla de historial (escritorio)', () => {
  function fakeStore() {
    return {
      error: signal<string | null>(null),
      registers: signal([{ id: 'r1', name: 'Caja 1' }]),
      historyRegisterFilter: signal(''),
      history: signal({
        items: [
          {
            id: 's1',
            register_name: 'Caja 1',
            user_name: 'Ana',
            closed_at: '2026-01-01T10:00:00Z',
            opening_amount: 50000,
            counted_amount: 94000,
            difference: -1000,
          },
        ],
        page: 1,
        pages: 1,
        total: 1,
      }),
      setHistoryFilter: () => {},
      formatDate: (d: string) => d,
      fmt: (n: number) => `$ ${n}`,
      num: (n: number | null | undefined) => n ?? 0,
      diffClass: () => 'text-red-600',
      diffLabel: () => 'faltante',
      viewShiftReport: () => {},
      loadHistory: () => {},
    };
  }

  function setup(store = fakeStore()) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [CashHistoryComponent],
      providers: [{ provide: CashSessionStore, useValue: store }],
    });
    const fixture = TestBed.createComponent(CashHistoryComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('pinta una fila de tabla por cierre, con sus 7 columnas en el orden actual', () => {
    const fixture = setup();
    const rows: Element[] = Array.from(fixture.nativeElement.querySelectorAll('table tbody tr'));
    expect(rows.length).toBe(1);
    const cells = Array.from(rows[0].querySelectorAll('td')).map((td) =>
      (td as Element).textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(cells).toEqual([
      'Caja 1',
      'Ana',
      '2026-01-01T10:00:00Z',
      '$ 50000',
      '$ 94000',
      '$ -1000 faltante',
      'Ver reporte',
    ]);
  });

  it('pinta el mismo encabezado de 7 columnas', () => {
    const fixture = setup();
    const headers = Array.from(fixture.nativeElement.querySelectorAll('table thead th')).map(
      (th) => (th as Element).textContent?.trim(),
    );
    expect(headers).toEqual(['Caja', 'Cajero', 'Cierre', 'Base', 'Contado', 'Diferencia', 'Acciones']);
  });

  it('sin cierres no pinta la tabla, solo el mensaje vacío', () => {
    const store = fakeStore();
    store.history.set({ items: [], page: 1, pages: 1, total: 0 });
    const fixture = setup(store);
    expect(fixture.nativeElement.querySelector('table')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('No hay cierres registrados todavía.');
  });
});
