import { TestBed } from '@angular/core/testing';
import { CdkTextareaAutosize } from '@angular/cdk/text-field';
import { TextareaComponent } from './textarea.component';

describe('TextareaComponent (HU-006a)', () => {
  function crear() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [TextareaComponent] });
    const fixture = TestBed.createComponent(TextareaComponent);
    fixture.detectChanges();
    return fixture;
  }

  function area(fixture: ReturnType<typeof crear>): HTMLTextAreaElement {
    return (fixture.nativeElement as HTMLElement).querySelector('textarea')!;
  }

  it('nunca usa radio de borde al 100% (R1): siempre var(--radius-md), igual que app-input', () => {
    expect(area(crear()).style.borderRadius).toBe('var(--radius-md)');
  });

  it('rows por defecto es 3', () => {
    expect(area(crear()).rows).toBe(3);
  });

  it('maxLength define el atributo nativo y muestra el contador "N/max"', () => {
    const fixture = crear();
    fixture.componentRef.setInput('maxLength', 20);
    fixture.componentInstance.writeValue('hola');
    fixture.detectChanges();

    expect(area(fixture).maxLength).toBe(20);
    const contador = (fixture.nativeElement as HTMLElement).textContent;
    expect(contador).toContain('4/20');
  });

  it('sin maxLength no muestra ningún contador', () => {
    const fixture = crear();
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('/');
  });

  function autosizeDirective(fixture: ReturnType<typeof crear>): CdkTextareaAutosize {
    return fixture.debugElement.query((n) => n.nativeElement?.tagName === 'TEXTAREA')
      .injector.get(CdkTextareaAutosize);
  }

  it('autoResize=false no activa cdkTextareaAutosize', () => {
    expect(autosizeDirective(crear()).enabled).toBe(false);
  });

  it('autoResize=true activa cdkTextareaAutosize', () => {
    const fixture = crear();
    fixture.componentRef.setInput('autoResize', true);
    fixture.detectChanges();
    expect(autosizeDirective(fixture).enabled).toBe(true);
  });

  it('implementa ControlValueAccessor igual que app-input', () => {
    const fixture = crear();
    const cmp = fixture.componentInstance;
    let ultimoValor: string | undefined;
    cmp.registerOnChange((v) => (ultimoValor = v));

    cmp.writeValue('texto inicial');
    fixture.detectChanges();
    expect(area(fixture).value).toBe('texto inicial');

    const el = area(fixture);
    el.value = 'texto editado';
    el.dispatchEvent(new Event('input'));
    expect(ultimoValor).toBe('texto editado');
  });
});
