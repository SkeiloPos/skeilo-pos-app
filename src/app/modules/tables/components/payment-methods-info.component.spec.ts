import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { PaymentMethodsInfoComponent } from './payment-methods-info.component';
import { ToastService } from '../../../shared/molecules/feedback/toast.service';
import { DinerPaymentMethod, PaymentMethodField } from '../interfaces/diner.interface';

/** Igual que `transfer-details-step.component.spec.ts` (mismo patrón de campos). */
function buildMethod(
  id: string,
  name: string,
  fields: PaymentMethodField[],
  paymentInfo: Record<string, string>,
): DinerPaymentMethod {
  return { id, name, type: 'transfer', is_cash: false, payment_info: paymentInfo, fields };
}

async function waitUntil(condition: () => boolean, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (!condition()) {
    if (Date.now() - start > timeoutMs) throw new Error('waitUntil: tiempo de espera agotado');
    await new Promise((r) => setTimeout(r, 10));
  }
}

describe('PaymentMethodsInfoComponent (HU-010)', () => {
  let fixture: ComponentFixture<PaymentMethodsInfoComponent>;
  let toast: ToastService;

  function createComponent(methods: DinerPaymentMethod[]): void {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [PaymentMethodsInfoComponent] });
    fixture = TestBed.createComponent(PaymentMethodsInfoComponent);
    toast = TestBed.inject(ToastService);
    fixture.componentInstance.methods = methods;
    fixture.detectChanges();
  }

  afterEach(() => vi.restoreAllMocks());

  const buttons = (): HTMLButtonElement[] =>
    Array.from(fixture.nativeElement.querySelectorAll('button'));
  const copyButtons = (): HTMLButtonElement[] =>
    buttons().filter((b) => (b.title || b.getAttribute('aria-label')) === 'Copiar');
  const downloadButtons = (): HTMLButtonElement[] =>
    buttons().filter((b) => (b.title || b.getAttribute('aria-label')) === 'Descargar');

  it('sin métodos, muestra el estado vacío', () => {
    createComponent([]);

    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Este negocio solo acepta pagos en efectivo',
    );
  });

  it('pinta una tarjeta por método, con sus campos de texto e imagen', () => {
    createComponent([
      buildMethod(
        'm1',
        'Nequi',
        [{ key: 'numero_celular', label: 'Número de celular', format: 'text' }],
        { numero_celular: '3106448749' },
      ),
      buildMethod('m2', 'Daviplata', [{ key: 'codigo_qr', label: 'Código QR', format: 'image' }], {
        codigo_qr: 'https://cdn.example.com/qr.png',
      }),
    ]);

    const texto = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(texto).toContain('Nequi');
    expect(texto).toContain('3106448749');
    expect(texto).toContain('Daviplata');
    expect(copyButtons().length).toBe(1);
    expect(downloadButtons().length).toBe(1);
  });

  it('copia el valor del campo al portapapeles y notifica éxito (mismo contrato que el paso 3 del checkout)', async () => {
    createComponent([
      buildMethod(
        'm1',
        'Nequi',
        [{ key: 'numero_celular', label: 'Número de celular', format: 'text' }],
        { numero_celular: '3106448749' },
      ),
    ]);
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const successSpy = vi.spyOn(toast, 'success');

    copyButtons()[0].click();
    await waitUntil(() => writeText.mock.calls.length > 0);

    expect(writeText).toHaveBeenCalledWith('3106448749');
    expect(successSpy).toHaveBeenCalledWith(expect.any(String), 5000);
  });

  it('descarga la imagen (fetch + blob) y notifica éxito', async () => {
    createComponent([
      buildMethod('m1', 'Nequi', [{ key: 'codigo_qr', label: 'Código QR', format: 'image' }], {
        codigo_qr: 'https://cdn.example.com/qr.png',
      }),
    ]);
    const blob = new Blob(['fake'], { type: 'image/png' });
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, blob: () => Promise.resolve(blob) });
    vi.stubGlobal('fetch', fetchMock);
    const createObjectURL = vi.fn().mockReturnValue('blob:fake');
    const revokeObjectURL = vi.fn();
    (URL as unknown as { createObjectURL: typeof createObjectURL }).createObjectURL = createObjectURL;
    (URL as unknown as { revokeObjectURL: typeof revokeObjectURL }).revokeObjectURL = revokeObjectURL;
    const realCreateElement = document.createElement.bind(document);
    const clicks: { download: string }[] = [];
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      const el = realCreateElement(tag);
      if (tag === 'a') {
        vi.spyOn(el as HTMLAnchorElement, 'click').mockImplementation(() => {
          clicks.push({ download: (el as HTMLAnchorElement).download });
        });
      }
      return el;
    });
    const successSpy = vi.spyOn(toast, 'success');

    downloadButtons()[0].click();
    await waitUntil(() => clicks.length > 0);

    expect(fetchMock).toHaveBeenCalledWith(
      'https://cdn.example.com/qr.png',
      expect.objectContaining({ mode: 'cors', cache: 'no-store' }),
    );
    expect(clicks[0].download).toContain('qr-nequi');
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:fake');
    expect(successSpy).toHaveBeenCalledWith(expect.any(String), 5000);
  });
});
