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

  it('usa <p-toggleswitch> de PrimeNG, no la pista/perilla hechas a mano', () => {
    const fixture = crear();
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('p-toggleswitch')).not.toBeNull();
  });

  it('usa role="switch" y aria-checked, no un checkbox semántico (R5)', () => {
    const fixture = crear();
    fixture.detectChanges();
    const el = campo(fixture);
    expect(el.getAttribute('role')).toBe('switch');
    expect(el.getAttribute('aria-checked')).toBe('false');
  });

  it('implementa ControlValueAccessor<boolean>: writeValue activa el switch, el clic notifica', async () => {
    const fixture = crear();
    fixture.detectChanges();
    const cmp = fixture.componentInstance;
    let ultimoValor: boolean | undefined;
    cmp.registerOnChange((v) => (ultimoValor = v));

    cmp.writeValue(true);
    fixture.detectChanges();
    // `<p-toggleswitch>` recibe su valor inicial vía `[ngModel]`: NgModel
    // aplica el primer `writeValue()` en un microtask (`resolvedPromise.then`),
    // no de forma síncrona dentro de `detectChanges()` -- mismo comportamiento
    // que ya documenta `categories-page.component.spec.ts` para quien consume
    // este átomo.
    await fixture.whenStable();
    fixture.detectChanges();
    expect(campo(fixture).checked).toBe(true);
    expect(campo(fixture).getAttribute('aria-checked')).toBe('true');

    campo(fixture).click();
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
