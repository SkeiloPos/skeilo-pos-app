import { TestBed } from '@angular/core/testing';
import { SelectComponent, SelectOption } from './select.component';

describe('SelectComponent (HU-006b)', () => {
  const OPCIONES: SelectOption[] = [
    { value: 'a', label: 'Opción A' },
    { value: 'b', label: 'Opción B' },
    { value: 'c', label: 'Opción C', disabled: true },
  ];

  function crear() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [SelectComponent] });
    const fixture = TestBed.createComponent(SelectComponent);
    fixture.componentRef.setInput('options', OPCIONES);
    fixture.detectChanges();
    return fixture;
  }

  function boton(fixture: ReturnType<typeof crear>): HTMLButtonElement {
    return (fixture.nativeElement as HTMLElement).querySelector('button')!;
  }

  function opciones(fixture: ReturnType<typeof crear>): HTMLLIElement[] {
    return Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('li[role="option"]'));
  }

  it('nunca usa radio de borde al 100% (R1): siempre var(--radius-md)', () => {
    expect(boton(crear()).style.borderRadius).toBe('var(--radius-md)');
  });

  it('sin valor seleccionado, muestra el placeholder', () => {
    const fixture = crear();
    fixture.componentRef.setInput('placeholder', 'Elige una opción');
    fixture.detectChanges();
    expect(boton(fixture).textContent).toContain('Elige una opción');
  });

  it('click en el botón abre el listbox con las opciones', () => {
    const fixture = crear();
    boton(fixture).click();
    fixture.detectChanges();
    expect(opciones(fixture).length).toBe(3);
  });

  it('elegir una opción habilitada escribe el value y cierra el listbox', () => {
    const fixture = crear();
    boton(fixture).click();
    fixture.detectChanges();
    opciones(fixture)[1].click();
    fixture.detectChanges();
    expect(fixture.componentInstance.value()).toBe('b');
    expect(fixture.componentInstance.open()).toBe(false);
    expect(boton(fixture).textContent).toContain('Opción B');
  });

  it('una opción disabled no se puede elegir', () => {
    const fixture = crear();
    boton(fixture).click();
    fixture.detectChanges();
    opciones(fixture)[2].click();
    fixture.detectChanges();
    expect(fixture.componentInstance.value()).toBe('');
  });

  it('invalid=true marca aria-invalid y usa el borde de error', () => {
    const fixture = crear();
    fixture.componentRef.setInput('invalid', true);
    fixture.detectChanges();
    const el = boton(fixture);
    expect(el.getAttribute('aria-invalid')).toBe('true');
    expect(el.className).toContain('border-[var(--color-error)]');
  });

  it('implementa ControlValueAccessor<string>: writeValue selecciona la opción', () => {
    const fixture = crear();
    fixture.componentInstance.writeValue('a');
    fixture.detectChanges();
    expect(boton(fixture).textContent).toContain('Opción A');
  });

  it('setDisabledState deshabilita el botón nativo', () => {
    const fixture = crear();
    fixture.componentInstance.setDisabledState(true);
    fixture.detectChanges();
    expect(boton(fixture).disabled).toBe(true);
  });
});
