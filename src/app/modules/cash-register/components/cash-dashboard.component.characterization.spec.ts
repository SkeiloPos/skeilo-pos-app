import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { CashDashboardComponent } from './cash-dashboard.component';
import { CashSessionStore } from '../services/cash-session.store';

/**
 * Test de caracterización (CLAUDE.md: "antes de modificar un flujo sin tests,
 * crea primero un test de caracterización que fije su comportamiento
 * actual"). HU-013 reemplaza la tabla de escritorio de la línea de tiempo por
 * `app-data-table`; este test fija lo que el `<table class="hidden
 * md:table">` actual pinta HOY para un turno con movimientos reales, antes
 * de tocarlo.
 */
describe('CashDashboardComponent — caracterización de la línea de tiempo (vista tabla)', () => {
  function fakeStore() {
    return {
      error: signal<string | null>(null),
      modal: signal<string | null>(null),
      shift: signal({ opening_amount: 50000 }),
      vista: signal<'tabla' | 'timeline'>('tabla'),
      sinMovimientos: signal(false),
      indicadores: signal({
        ventas: [{ id: 'cash', name: 'Efectivo', total: 120000, count: 3 }],
        cambioEntregado: 0,
        ingresos: 10000,
        countIngresos: 1,
        ingresosDigitales: 0,
        countIngresosDigitales: 0,
        egresos: 5000,
        countEgresos: 1,
        retiros: 0,
        countRetiros: 0,
      }),
      movimientosView: signal([
        {
          id: 'm1',
          hora: '10:00',
          label: 'Venta',
          tagVariant: 'venta',
          montoFmt: '+ $ 50.000',
          metodoPago: 'Efectivo',
          usuario: 'Caja 1',
          nota: '',
        },
        {
          id: 'm2',
          hora: '11:00',
          label: 'Egreso',
          tagVariant: 'egreso',
          montoFmt: '- $ 5.000',
          metodoPago: 'Efectivo',
          usuario: 'Caja 1',
          nota: 'Compra de hielo',
        },
      ]),
      efectivoEsperado: () => 95000,
      fmt: (n: number) => `$ ${n}`,
      num: (n: number | null | undefined) => n ?? 0,
      tagClass: (v: string) => (v === 'egreso' ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'),
      setVista: () => {},
      openMovimiento: () => {},
      openArqueo: () => {},
    };
  }

  function setup(store = fakeStore()) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [CashDashboardComponent],
      providers: [{ provide: CashSessionStore, useValue: store }],
    });
    const fixture = TestBed.createComponent(CashDashboardComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('pinta una fila de tabla por movimiento, con sus 6 columnas en el orden actual', () => {
    const fixture = setup();
    const rows: Element[] = Array.from(fixture.nativeElement.querySelectorAll('table tbody tr'));
    expect(rows.length).toBe(2);
    const firstRowCells = Array.from(rows[0].querySelectorAll('td')).map((td) =>
      (td as Element).textContent?.trim(),
    );
    expect(firstRowCells).toEqual(['10:00', 'Venta', '+ $ 50.000', 'Efectivo', 'Caja 1', '']);
  });

  it('pinta el mismo encabezado de 6 columnas', () => {
    const fixture = setup();
    const headers = Array.from(fixture.nativeElement.querySelectorAll('table thead th')).map(
      (th) => (th as Element).textContent?.trim(),
    );
    expect(headers).toEqual(['Hora', 'Tipo', 'Valor', 'Método', 'Usuario', 'Observación']);
  });

  it('sin movimientos no pinta la tabla, solo el mensaje vacío', () => {
    const store = fakeStore();
    store.sinMovimientos.set(true);
    const fixture = setup(store);
    expect(fixture.nativeElement.querySelector('table')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Aún no hay movimientos en este turno.');
  });

  it('en vista "timeline" no pinta la tabla', () => {
    const store = fakeStore();
    store.vista.set('timeline');
    const fixture = setup(store);
    expect(fixture.nativeElement.querySelector('table')).toBeNull();
  });
});
