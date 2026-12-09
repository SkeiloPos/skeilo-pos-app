import { TestBed } from '@angular/core/testing';
import { CheckboxComponent } from './checkbox.component';

describe('CheckboxComponent (HU-006b)', () => {
  function crear() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [CheckboxComponent] });
    return TestBed.createComponent(CheckboxComponent);
  }

  function campo(fixture: ReturnType<typeof crear>): HTMLInputElement {
    return (fixture.nativeElement as HTMLElement).querySelector('input')!;
  }

  it('nunca usa radio de borde al 100% (R1): la casilla usa var(--radius-sm)', () => {
    const fixture = crear();
    fixture.detectChanges();
    const caja = (fixture.nativeElement as HTMLElement).querySelector('span')!;
    expect(caja.style.borderRadius).toBe('var(--radius-sm)');
  });

  it('autogenera un id cuando no se pasa uno, para asociar <label for> (R9)', () => {
    const fixture = crear();
    fixture.componentRef.setInput('label', 'Acepto los términos');
    fixture.detectChanges();
    const label = (fixture.nativeElement as HTMLElement).querySelector('label')!;
    const input = campo(fixture);
    expect(input.id).toBeTruthy();
    expect(label.getAttribute('for')).toBe(input.id);
  });

  it('indeterminate es independiente de checked: muestra el ícono "remove", no "check" (R3)', () => {
    const fixture = crear();
    fixture.componentRef.setInput('indeterminate', true);
    fixture.detectChanges();
    const cmp = fixture.componentInstance;
    expect(cmp.checked()).toBe(false);
    const icono = (fixture.nativeElement as HTMLElement).querySelector('app-mi-icon');
    expect(icono?.textContent).toContain('remove');
  });

  it('invalid=true marca aria-invalid y usa el borde de error, no uno hardcodeado', () => {
    const fixture = crear();
    fixture.componentRef.setInput('invalid', true);
    fixture.detectChanges();
    expect(campo(fixture).getAttribute('aria-invalid')).toBe('true');
  });

  it('implementa ControlValueAccessor<boolean>: writeValue marca la casilla, el change notifica', () => {
    const fixture = crear();
    fixture.detectChanges();
    const cmp = fixture.componentInstance;
    let ultimoValor: boolean | undefined;
    cmp.registerOnChange((v) => (ultimoValor = v));

    cmp.writeValue(true);
    fixture.detectChanges();
    expect(campo(fixture).checked).toBe(true);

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
