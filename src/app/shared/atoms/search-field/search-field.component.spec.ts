import { TestBed } from '@angular/core/testing';
import { SearchFieldComponent } from './search-field.component';

describe('SearchFieldComponent (HU-006b)', () => {
  function crear() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [SearchFieldComponent] });
    const fixture = TestBed.createComponent(SearchFieldComponent);
    fixture.detectChanges();
    return fixture;
  }

  function campo(fixture: ReturnType<typeof crear>): HTMLInputElement {
    return (fixture.nativeElement as HTMLElement).querySelector('input')!;
  }

  function botonLimpiar(fixture: ReturnType<typeof crear>): HTMLButtonElement | null {
    return (fixture.nativeElement as HTMLElement).querySelector('button');
  }

  it('nunca usa radio de borde al 100% (R1): siempre var(--radius-md)', () => {
    expect(campo(crear()).style.borderRadius).toBe('var(--radius-md)');
  });

  it('tiene aria-label "Buscar" por defecto, sin requerir <label> visible (R9)', () => {
    expect(campo(crear()).getAttribute('aria-label')).toBe('Buscar');
  });

  it('sin texto, el botón de limpiar no aparece (R8)', () => {
    expect(botonLimpiar(crear())).toBeNull();
  });

  it('con texto, aparece el botón de limpiar y al hacer clic vacía el campo', () => {
    const fixture = crear();
    const cmp = fixture.componentInstance;
    let ultimoValor: string | undefined;
    cmp.registerOnChange((v) => (ultimoValor = v));

    cmp.writeValue('helado');
    fixture.detectChanges();
    expect(campo(fixture).value).toBe('helado');

    const limpiar = botonLimpiar(fixture);
    expect(limpiar).not.toBeNull();
    limpiar!.click();
    fixture.detectChanges();

    expect(cmp.value()).toBe('');
    expect(ultimoValor).toBe('');
    expect(botonLimpiar(fixture)).toBeNull();
  });

  it('implementa ControlValueAccessor<string>: onInput notifica el cambio', () => {
    const fixture = crear();
    const cmp = fixture.componentInstance;
    let ultimoValor: string | undefined;
    cmp.registerOnChange((v) => (ultimoValor = v));

    const el = campo(fixture);
    el.value = 'vainilla';
    el.dispatchEvent(new Event('input'));
    expect(ultimoValor).toBe('vainilla');
  });

  it('setDisabledState deshabilita el <input> nativo', () => {
    const fixture = crear();
    fixture.componentInstance.setDisabledState(true);
    fixture.detectChanges();
    expect(campo(fixture).disabled).toBe(true);
  });
});
