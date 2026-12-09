import { TestBed } from '@angular/core/testing';
import { InputComponent } from './input.component';

describe('InputComponent (HU-006a)', () => {
  function crear() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [InputComponent] });
    const fixture = TestBed.createComponent(InputComponent);
    fixture.detectChanges();
    return fixture;
  }

  function campo(fixture: ReturnType<typeof crear>): HTMLInputElement {
    return (fixture.nativeElement as HTMLElement).querySelector('input')!;
  }

  it('nunca usa radio de borde al 100% (R1): siempre var(--radius-md)', () => {
    expect(campo(crear()).style.borderRadius).toBe('var(--radius-md)');
  });

  it('type por defecto es "text", no "password" (R6: eso lo resuelve app-password-input)', () => {
    expect(campo(crear()).type).toBe('text');
  });

  it('autogenera un id cuando no se pasa uno, para asociar <label for> (R8)', () => {
    const fixture = crear();
    fixture.componentRef.setInput('label', 'Nombre');
    fixture.detectChanges();
    const el = (fixture.nativeElement as HTMLElement);
    const label = el.querySelector('label')!;
    const input = campo(fixture);
    expect(input.id).toBeTruthy();
    expect(label.getAttribute('for')).toBe(input.id);
  });

  it('invalid=true marca aria-invalid y usa el borde de error, no uno hardcodeado', () => {
    const fixture = crear();
    fixture.componentRef.setInput('invalid', true);
    fixture.detectChanges();
    const el = campo(fixture);
    expect(el.getAttribute('aria-invalid')).toBe('true');
    expect(el.className).toContain('border-[var(--color-error)]');
  });

  it('errorMessage se asocia por aria-describedby y se muestra debajo del campo', () => {
    const fixture = crear();
    fixture.componentRef.setInput('errorMessage', 'Este campo es obligatorio');
    fixture.detectChanges();
    const el = campo(fixture);
    const describedBy = el.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    const mensaje = (fixture.nativeElement as HTMLElement).querySelector(`#${describedBy}`);
    expect(mensaje?.textContent).toContain('Este campo es obligatorio');
  });

  it('implementa ControlValueAccessor: writeValue actualiza el input, onInput notifica el cambio', () => {
    const fixture = crear();
    const cmp = fixture.componentInstance;
    let ultimoValor: string | undefined;
    cmp.registerOnChange((v) => (ultimoValor = v));

    cmp.writeValue('hola');
    fixture.detectChanges();
    expect(campo(fixture).value).toBe('hola');

    const el = campo(fixture);
    el.value = 'nuevo valor';
    el.dispatchEvent(new Event('input'));
    expect(ultimoValor).toBe('nuevo valor');
  });

  it('setDisabledState deshabilita el <input> nativo', () => {
    const fixture = crear();
    fixture.componentInstance.setDisabledState(true);
    fixture.detectChanges();
    expect(campo(fixture).disabled).toBe(true);
  });
});
