import { TestBed } from '@angular/core/testing';
import { TagComponent } from './tag.component';

describe('TagComponent', () => {
  function crear() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [TagComponent] });
    const fixture = TestBed.createComponent(TagComponent);
    return fixture;
  }

  function tag(fixture: ReturnType<typeof crear>): HTMLElement {
    return (fixture.nativeElement as HTMLElement).querySelector('.p-tag')!;
  }

  it('pinta el label como contenido del tag', () => {
    const fixture = crear();
    fixture.componentRef.setInput('label', 'Activo');
    fixture.detectChanges();
    expect(tag(fixture).textContent?.trim()).toBe('Activo');
  });

  it('severity="success" usa la clase p-tag-success de PrimeNG', () => {
    const fixture = crear();
    fixture.componentRef.setInput('label', 'Activo');
    fixture.componentRef.setInput('severity', 'success');
    fixture.detectChanges();
    expect(tag(fixture).classList.contains('p-tag-success')).toBe(true);
  });

  it('severity="warn" usa la clase p-tag-warn de PrimeNG (p. ej. "Agotado")', () => {
    const fixture = crear();
    fixture.componentRef.setInput('label', 'Agotado');
    fixture.componentRef.setInput('severity', 'warn');
    fixture.detectChanges();
    expect(tag(fixture).classList.contains('p-tag-warn')).toBe(true);
  });

  it('rounded=true (default) agrega p-tag-rounded', () => {
    const fixture = crear();
    fixture.componentRef.setInput('label', 'Activo');
    fixture.detectChanges();
    expect(tag(fixture).classList.contains('p-tag-rounded')).toBe(true);
  });

  it('rounded=false no agrega p-tag-rounded', () => {
    const fixture = crear();
    fixture.componentRef.setInput('label', 'Activo');
    fixture.componentRef.setInput('rounded', false);
    fixture.detectChanges();
    expect(tag(fixture).classList.contains('p-tag-rounded')).toBe(false);
  });
});
