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

  it('ariaLabel pone aria-label en el <button> nativo (HU-011 R3, ícono-solo)', () => {
    const fixture = crear();
    fixture.componentRef.setInput('ariaLabel', 'Eliminar producto');
    fixture.detectChanges();
    expect(boton(fixture).getAttribute('aria-label')).toBe('Eliminar producto');
  });

  it('emite (clicked) al hacer clic', () => {
    const fixture = crear();
    fixture.detectChanges();
    const spy = vi.fn();
    fixture.componentInstance.clicked.subscribe(spy);
    boton(fixture).click();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('variant="danger" usa severity="danger" de PrimeNG (HU-011)', () => {
    const fixture = crear();
    fixture.componentRef.setInput('variant', 'danger');
    fixture.detectChanges();
    expect(boton(fixture).classList.contains('p-button-danger')).toBe(true);
  });

  it('variant="secondary" se ve outlined (HU-011: pButton sin relleno)', () => {
    const fixture = crear();
    fixture.componentRef.setInput('variant', 'secondary');
    fixture.detectChanges();
    expect(boton(fixture).classList.contains('p-button-outlined')).toBe(true);
  });

  it('variant="ghost" se ve como botón de texto (HU-011: pButton sin fondo/borde)', () => {
    const fixture = crear();
    fixture.componentRef.setInput('variant', 'ghost');
    fixture.detectChanges();
    expect(boton(fixture).classList.contains('p-button-text')).toBe(true);
  });

  it('variant="success" usa severity="success" de PrimeNG (acciones positivas, p. ej. "Marcar disponible"/"Activar")', () => {
    const fixture = crear();
    fixture.componentRef.setInput('variant', 'success');
    fixture.detectChanges();
    expect(boton(fixture).classList.contains('p-button-success')).toBe(true);
  });

  it('variant="neutral" usa severity="contrast" de PrimeNG (acciones no destructivas, p. ej. "Bloquear"/"Editar")', () => {
    const fixture = crear();
    fixture.componentRef.setInput('variant', 'neutral');
    fixture.detectChanges();
    expect(boton(fixture).classList.contains('p-button-contrast')).toBe(true);
  });

  it('ariaLabel también pone title (tooltip nativo) en el <button>', () => {
    const fixture = crear();
    fixture.componentRef.setInput('ariaLabel', 'Bloquear');
    fixture.detectChanges();
    expect(boton(fixture).getAttribute('title')).toBe('Bloquear');
  });

  it('iconClass tiñe el ícono líder sin cambiar el color del botón (p. ej. acento ámbar de estado)', () => {
    const fixture = crear();
    fixture.componentRef.setInput('icon', 'lock_open');
    fixture.componentRef.setInput('iconClass', 'text-amber-600');
    fixture.detectChanges();
    const icon = boton(fixture).querySelector('app-mi-icon')!;
    expect(icon.classList.contains('text-amber-600')).toBe(true);
  });
});
