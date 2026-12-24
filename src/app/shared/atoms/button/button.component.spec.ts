import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { ButtonComponent } from './button.component';

describe('ButtonComponent (HU-006a)', () => {
  function crear() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [ButtonComponent] });
    const fixture = TestBed.createComponent(ButtonComponent);
    return fixture;
  }

  function boton(fixture: ReturnType<typeof crear>): HTMLButtonElement {
    return (fixture.nativeElement as HTMLElement).querySelector('button')!;
  }

  it('nunca usa radio de borde al 100% (R1): siempre var(--radius-md)', () => {
    const fixture = crear();
    fixture.detectChanges();
    const el = boton(fixture);
    expect(el.style.borderRadius).toBe('var(--radius-md)');
  });

  it('type por defecto es "button", no "submit" (R3: evita submits accidentales)', () => {
    const fixture = crear();
    fixture.detectChanges();
    expect(boton(fixture).type).toBe('button');
  });

  it('loading=true deshabilita el botón y muestra el spinner, oculta el ícono líder', () => {
    const fixture = crear();
    fixture.componentRef.setInput('loading', true);
    fixture.componentRef.setInput('icon', 'save');
    fixture.detectChanges();

    const el = boton(fixture);
    expect(el.disabled).toBe(true);
    expect(el.querySelector('[aria-hidden="true"].animate-spin')).toBeTruthy();
    expect(el.querySelector('app-mi-icon')).toBeFalsy();
  });

  it('disabled=true deshabilita el botón sin estar en loading', () => {
    const fixture = crear();
    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();
    expect(boton(fixture).disabled).toBe(true);
  });

  it('emite (clicked) al hacer clic', () => {
    const fixture = crear();
    fixture.detectChanges();
    const spy = vi.fn();
    fixture.componentInstance.clicked.subscribe(spy);
    boton(fixture).click();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('variant="danger" usa el token de error, no un hex hardcodeado', () => {
    const fixture = crear();
    fixture.componentRef.setInput('variant', 'danger');
    fixture.detectChanges();
    expect(boton(fixture).className).toContain('bg-[var(--color-error)]');
  });

  it('variant="success" se ve en verde (acciones positivas, p. ej. "Marcar disponible"/"Activar")', () => {
    const fixture = crear();
    fixture.componentRef.setInput('variant', 'success');
    fixture.detectChanges();
    expect(boton(fixture).className).toContain('bg-green-600');
  });
});
