import { TestBed } from '@angular/core/testing';
import { SwitchComponent } from './switch.component';

describe('SwitchComponent (HU-006b)', () => {
  function crear() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [SwitchComponent] });
    return TestBed.createComponent(SwitchComponent);
  }

  function campo(fixture: ReturnType<typeof crear>): HTMLInputElement {
    return (fixture.nativeElement as HTMLElement).querySelector('input')!;
  }

  it('nunca usa radio de borde al 100% (R1/D3): la pista usa var(--radius-sm), no forma de píldora', () => {
    const fixture = crear();
    fixture.detectChanges();
    const pista = (fixture.nativeElement as HTMLElement).querySelector('span')!;
    expect(pista.style.borderRadius).toBe('var(--radius-sm)');
  });

  it('usa role="switch" y aria-checked, no un checkbox semántico (R5)', () => {
    const fixture = crear();
    fixture.detectChanges();
    const el = campo(fixture);
    expect(el.getAttribute('role')).toBe('switch');
    expect(el.getAttribute('aria-checked')).toBe('false');
  });

  it('implementa ControlValueAccessor<boolean>: writeValue activa el switch, el change notifica', () => {
    const fixture = crear();
    fixture.detectChanges();
    const cmp = fixture.componentInstance;
    let ultimoValor: boolean | undefined;
    cmp.registerOnChange((v) => (ultimoValor = v));

    cmp.writeValue(true);
    fixture.detectChanges();
    expect(campo(fixture).checked).toBe(true);
    expect(campo(fixture).getAttribute('aria-checked')).toBe('true');

    const el = campo(fixture);
    el.checked = false;
    el.dispatchEvent(new Event('change'));
    expect(ultimoValor).toBe(false);
  });

  it('setDisabledState deshabilita el <input> nativo', () => {
    const fixture = crear();
    fixture.detectChanges();
    fixture.componentInstance.setDisabledState(true);
    fixture.detectChanges();
    expect(campo(fixture).disabled).toBe(true);
  });
});
