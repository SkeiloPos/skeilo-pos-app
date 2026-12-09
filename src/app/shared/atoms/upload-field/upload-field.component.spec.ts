import { TestBed } from '@angular/core/testing';
import { UploadFieldComponent } from './upload-field.component';

function archivo(nombre: string, bytes: number, tipo = 'image/png'): File {
  const contenido = new Uint8Array(bytes);
  return new File([contenido], nombre, { type: tipo });
}

describe('UploadFieldComponent (HU-006c)', () => {
  function crear() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [UploadFieldComponent] });
    const fixture = TestBed.createComponent(UploadFieldComponent);
    fixture.detectChanges();
    return fixture;
  }

  function zona(fixture: ReturnType<typeof crear>): HTMLLabelElement {
    return (fixture.nativeElement as HTMLElement).querySelector('label[class*="border-dashed"]')!;
  }

  function campo(fixture: ReturnType<typeof crear>): HTMLInputElement {
    return (fixture.nativeElement as HTMLElement).querySelector('input[type="file"]')!;
  }

  it('nunca usa radio de borde al 100% (R6): siempre var(--radius-md)', () => {
    expect(zona(crear()).style.borderRadius).toBe('var(--radius-md)');
  });

  it('sin archivo, muestra la invitación a arrastrar o elegir, sin botón "Quitar"', () => {
    const fixture = crear();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Arrastra un archivo o haz clic para elegir');
    expect(el.querySelector('button')).toBeNull();
  });

  it('elegir un archivo vía el input notifica el cambio y muestra su nombre', () => {
    const fixture = crear();
    const cmp = fixture.componentInstance;
    let ultimoValor: File | null | undefined;
    cmp.registerOnChange((v) => (ultimoValor = v));

    const f = archivo('logo.png', 2048);
    const input = campo(fixture);
    Object.defineProperty(input, 'files', { value: [f], configurable: true });
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(cmp.file()).toBe(f);
    expect(ultimoValor).toBe(f);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('logo.png');
  });

  it('soltar un archivo sobre la zona lo captura igual que el input (R5)', () => {
    const fixture = crear();
    const cmp = fixture.componentInstance;
    const f = archivo('foto.jpg', 4096);
    const dropEvent = new Event('drop', { cancelable: true }) as DragEvent;
    Object.defineProperty(dropEvent, 'dataTransfer', { value: { files: [f] } });
    zona(fixture).dispatchEvent(dropEvent);
    fixture.detectChanges();

    expect(cmp.file()).toBe(f);
  });

  it('un archivo que supera maxSizeMb se rechaza, no notifica el cambio y muestra el error interno (R4)', () => {
    const fixture = crear();
    fixture.componentRef.setInput('maxSizeMb', 1);
    fixture.detectChanges();
    const cmp = fixture.componentInstance;
    let notificado = false;
    cmp.registerOnChange(() => (notificado = true));

    const f = archivo('grande.png', 2 * 1024 * 1024);
    const input = campo(fixture);
    Object.defineProperty(input, 'files', { value: [f], configurable: true });
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(cmp.file()).toBeNull();
    expect(notificado).toBe(false);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('supera los 1 MB');
  });

  it('con un archivo elegido, el botón "Quitar" limpia el valor y notifica null', () => {
    const fixture = crear();
    const cmp = fixture.componentInstance;
    cmp.writeValue(archivo('x.png', 10));
    fixture.detectChanges();
    let ultimoValor: File | null | undefined = undefined;
    cmp.registerOnChange((v) => (ultimoValor = v));

    const quitar = (fixture.nativeElement as HTMLElement).querySelector('button')!;
    quitar.click();
    fixture.detectChanges();

    expect(cmp.file()).toBeNull();
    expect(ultimoValor).toBeNull();
  });

  it('setDisabledState deshabilita el <input type="file"> nativo', () => {
    const fixture = crear();
    fixture.componentInstance.setDisabledState(true);
    fixture.detectChanges();
    expect(campo(fixture).disabled).toBe(true);
  });
});
