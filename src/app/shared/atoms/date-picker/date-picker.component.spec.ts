import { TestBed } from '@angular/core/testing';
import { DatePickerComponent } from './date-picker.component';

describe('DatePickerComponent (HU-006c)', () => {
  function crear() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [DatePickerComponent] });
    const fixture = TestBed.createComponent(DatePickerComponent);
    fixture.detectChanges();
    return fixture;
  }

  function boton(fixture: ReturnType<typeof crear>): HTMLButtonElement {
    return (fixture.nativeElement as HTMLElement).querySelector('button')!;
  }

  function panel(fixture: ReturnType<typeof crear>): HTMLElement | null {
    return (fixture.nativeElement as HTMLElement).querySelector('[role="dialog"]');
  }

  it('nunca usa radio de borde al 100% (R6): siempre var(--radius-md)', () => {
    expect(boton(crear()).style.borderRadius).toBe('var(--radius-md)');
  });

  it('sin valor, el botón muestra el placeholder', () => {
    const fixture = crear();
    fixture.componentRef.setInput('placeholder', 'Elige un día');
    fixture.detectChanges();
    expect(boton(fixture).textContent).toContain('Elige un día');
  });

  it('clic en el botón abre el panel con role="dialog"', () => {
    const fixture = crear();
    boton(fixture).click();
    fixture.detectChanges();
    expect(panel(fixture)).toBeTruthy();
  });

  it('elegir un día del calendario escribe el valor ISO, notifica el cambio y cierra el panel', () => {
    const fixture = crear();
    const cmp = fixture.componentInstance;
    let ultimoValor: string | undefined;
    cmp.registerOnChange((v) => (ultimoValor = v));

    boton(fixture).click();
    fixture.detectChanges();
    const dias = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('[role="dialog"] button:not([aria-label])'),
    ) as HTMLButtonElement[];
    const diaHabilitado = dias.find((d) => !d.disabled)!;
    diaHabilitado.click();
    fixture.detectChanges();

    expect(cmp.value()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(ultimoValor).toBe(cmp.value());
    expect(cmp.open()).toBe(false);
  });

  it('minDate/maxDate deshabilitan los días fuera de rango', () => {
    const fixture = crear();
    fixture.componentRef.setInput('minDate', '2099-01-10');
    fixture.componentRef.setInput('maxDate', '2099-01-12');
    fixture.detectChanges();
    fixture.componentInstance.writeValue('2099-01-11');
    boton(fixture).click();
    fixture.detectChanges();

    const dias = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('[role="dialog"] button:not([aria-label])'),
    ) as HTMLButtonElement[];
    const habilitados = dias.filter((d) => !d.disabled);
    expect(habilitados.length).toBe(3);
  });

  it('errorMessage se asocia por aria-describedby y se muestra debajo del campo', () => {
    const fixture = crear();
    fixture.componentRef.setInput('errorMessage', 'Elige una fecha válida');
    fixture.detectChanges();
    const btn = boton(fixture);
    const describedBy = btn.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    const mensaje = (fixture.nativeElement as HTMLElement).querySelector(`#${describedBy}`);
    expect(mensaje?.textContent).toContain('Elige una fecha válida');
  });

  it('implementa ControlValueAccessor<string>: writeValue actualiza la etiqueta del botón', () => {
    const fixture = crear();
    fixture.componentInstance.writeValue('2099-01-11');
    fixture.detectChanges();
    expect(boton(fixture).textContent).toContain('2099');
  });

  it('setDisabledState deshabilita el botón nativo', () => {
    const fixture = crear();
    fixture.componentInstance.setDisabledState(true);
    fixture.detectChanges();
    expect(boton(fixture).disabled).toBe(true);
  });
});
