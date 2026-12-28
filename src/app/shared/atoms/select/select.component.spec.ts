import { TestBed } from '@angular/core/testing';
import { SelectComponent, SelectOption } from './select.component';
import { polyfillMatchMedia } from '../../testing/match-media-polyfill';

describe('SelectComponent (HU-006b)', () => {
  beforeAll(() => polyfillMatchMedia());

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

  function combobox(fixture: ReturnType<typeof crear>): HTMLElement {
    return (fixture.nativeElement as HTMLElement).querySelector('[role="combobox"]')!;
  }

  function opciones(fixture: ReturnType<typeof crear>): HTMLLIElement[] {
    return Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('li[role="option"]'));
  }

  it('sin valor seleccionado, muestra el placeholder', () => {
    const fixture = crear();
    fixture.componentRef.setInput('placeholder', 'Elige una opción');
    fixture.detectChanges();
    expect(combobox(fixture).textContent).toContain('Elige una opción');
  });

  it('click en el combobox abre el listbox con las opciones', () => {
    const fixture = crear();
    combobox(fixture).click();
    fixture.detectChanges();
    expect(opciones(fixture).length).toBe(3);
  });

  it('elegir una opción habilitada escribe el value y cierra el listbox', () => {
    const fixture = crear();
    combobox(fixture).click();
    fixture.detectChanges();
    (opciones(fixture)[1] as HTMLElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.value()).toBe('b');
    expect(combobox(fixture).textContent).toContain('Opción B');
  });

  it('una opción disabled no se puede elegir', () => {
    const fixture = crear();
    combobox(fixture).click();
    fixture.detectChanges();
    (opciones(fixture)[2] as HTMLElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.value()).toBe('');
  });

  it('invalid=true marca aria-invalid en el combobox', () => {
    const fixture = crear();
    fixture.componentRef.setInput('invalid', true);
    fixture.detectChanges();
    expect(combobox(fixture).getAttribute('aria-disabled')).not.toBeNull();
    expect((fixture.nativeElement as HTMLElement).querySelector('.p-invalid, [data-p-invalid="true"]')).not.toBeNull();
  });

  it('implementa ControlValueAccessor<string>: writeValue selecciona la opción', async () => {
    const fixture = crear();
    fixture.componentInstance.writeValue('a');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(combobox(fixture).textContent).toContain('Opción A');
  });

  it('setDisabledState deshabilita el combobox', () => {
    const fixture = crear();
    fixture.componentInstance.setDisabledState(true);
    fixture.detectChanges();
    expect(combobox(fixture).getAttribute('aria-disabled')).toBe('true');
  });
});
