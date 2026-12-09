import { TestBed } from '@angular/core/testing';
import { SelectFieldComponent } from './select-field.component';
import type { SelectOption } from '../select/select.component';

describe('SelectFieldComponent (HU-006b)', () => {
  const OPCIONES: SelectOption[] = [
    { value: 'a', label: 'Opción A' },
    { value: 'b', label: 'Opción B' },
  ];

  function crear() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [SelectFieldComponent] });
    const fixture = TestBed.createComponent(SelectFieldComponent);
    fixture.componentRef.setInput('options', OPCIONES);
    fixture.detectChanges();
    return fixture;
  }

  function boton(fixture: ReturnType<typeof crear>): HTMLButtonElement {
    return (fixture.nativeElement as HTMLElement).querySelector('button')!;
  }

  it('nunca usa radio de borde al 100% (R1): siempre var(--radius-md)', () => {
    expect(boton(crear()).style.borderRadius).toBe('var(--radius-md)');
  });

  it('autogenera un id cuando no se pasa uno, para asociar <label for> (R9)', () => {
    const fixture = crear();
    fixture.componentRef.setInput('label', 'País');
    fixture.detectChanges();
    const label = (fixture.nativeElement as HTMLElement).querySelector('label')!;
    const btn = boton(fixture);
    expect(btn.id).toBeTruthy();
    expect(label.getAttribute('for')).toBe(btn.id);
  });

  it('errorMessage se asocia por aria-describedby y se muestra debajo del campo', () => {
    const fixture = crear();
    fixture.componentRef.setInput('errorMessage', 'Selecciona un país');
    fixture.detectChanges();
    const btn = boton(fixture);
    const describedBy = btn.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    const mensaje = (fixture.nativeElement as HTMLElement).querySelector(`#${describedBy}`);
    expect(mensaje?.textContent).toContain('Selecciona un país');
  });

  it('elegir una opción escribe el value y notifica al ControlValueAccessor', () => {
    const fixture = crear();
    const cmp = fixture.componentInstance;
    let ultimoValor: string | undefined;
    cmp.registerOnChange((v) => (ultimoValor = v));

    boton(fixture).click();
    fixture.detectChanges();
    const opcion = (fixture.nativeElement as HTMLElement).querySelectorAll('li[role="option"]')[0] as HTMLLIElement;
    opcion.click();

    expect(ultimoValor).toBe('a');
  });

  it('setDisabledState deshabilita el botón nativo', () => {
    const fixture = crear();
    fixture.componentInstance.setDisabledState(true);
    fixture.detectChanges();
    expect(boton(fixture).disabled).toBe(true);
  });
});
