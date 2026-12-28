import { TestBed } from '@angular/core/testing';
import { KpiCardComponent } from './kpi-card.component';

describe('KpiCardComponent', () => {
  function crear(inputs: Partial<KpiCardComponent> = {}) {
    const fixture = TestBed.createComponent(KpiCardComponent);
    Object.assign(fixture.componentInstance, { label: 'Ventas', value: '$ 100', ...inputs });
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('pinta label, valor y texto de apoyo', () => {
    const { el } = crear({ hint: 'Total del período' });
    expect(el.textContent).toContain('Ventas');
    expect(el.textContent).toContain('$ 100');
    expect(el.textContent).toContain('Total del período');
  });

  it('sin hint no renderiza ese texto de apoyo', () => {
    const { el } = crear();
    expect(el.querySelectorAll('span').length).toBe(2);
  });

  it('en loading muestra el esqueleto en vez del valor', () => {
    const { el } = crear({ loading: true });
    expect(el.textContent).not.toContain('$ 100');
    expect(el.querySelector('.animate-pulse')).not.toBeNull();
  });
});
