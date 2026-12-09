import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RadioGroupComponent } from './radio-group.component';
import { RadioComponent } from './radio.component';

@Component({
  standalone: true,
  imports: [RadioGroupComponent, RadioComponent],
  template: `
    <app-radio-group>
      <app-radio value="a" label="Opción A" />
      <app-radio value="b" label="Opción B" />
      <app-radio value="c" label="Opción C" [disabled]="true" />
    </app-radio-group>
  `,
})
class HostComponent {}

describe('RadioGroupComponent + RadioComponent (HU-006b)', () => {
  function crear() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [HostComponent] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    return fixture;
  }

  function radios(fixture: ReturnType<typeof crear>): HTMLInputElement[] {
    return Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('input[type="radio"]'));
  }

  function grupo(fixture: ReturnType<typeof crear>): RadioGroupComponent {
    return fixture.debugElement.children[0].componentInstance as RadioGroupComponent;
  }

  it('usa role="radiogroup" en el contenedor (R9)', () => {
    const fixture = crear();
    const el = (fixture.nativeElement as HTMLElement).querySelector('app-radio-group')!;
    expect(el.getAttribute('role')).toBe('radiogroup');
  });

  it('todas las opciones comparten el mismo name nativo, generado por el grupo (R4)', () => {
    const fixture = crear();
    const [a, b, c] = radios(fixture);
    expect(a.name).toBeTruthy();
    expect(a.name).toBe(b.name);
    expect(a.name).toBe(c.name);
  });

  it('escribir un valor en el grupo (vía ControlValueAccessor) marca solo la opción que coincide', () => {
    const fixture = crear();
    grupo(fixture).writeValue('b');
    fixture.detectChanges();
    const [a, b, c] = radios(fixture);
    expect(a.checked).toBe(false);
    expect(b.checked).toBe(true);
    expect(c.checked).toBe(false);
  });

  it('hacer clic en una opción notifica el cambio al ControlValueAccessor del grupo', () => {
    const fixture = crear();
    const g = grupo(fixture);
    let ultimoValor: string | undefined;
    g.registerOnChange((v) => (ultimoValor = v));

    const [a] = radios(fixture);
    a.click();
    expect(ultimoValor).toBe('a');
  });

  it('una opción con disabled propio no se puede marcar, aunque el grupo no esté deshabilitado', () => {
    const fixture = crear();
    const g = grupo(fixture);
    const [, , c] = radios(fixture);
    expect(c.disabled).toBe(true);
    c.click();
    expect(g.value()).not.toBe('c');
  });

  it('setDisabledState del grupo deshabilita todas las opciones', () => {
    const fixture = crear();
    grupo(fixture).setDisabledState(true);
    fixture.detectChanges();
    const [a, b] = radios(fixture);
    expect(a.disabled).toBe(true);
    expect(b.disabled).toBe(true);
  });
});
