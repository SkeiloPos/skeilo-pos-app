import { Component, Input, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { DinerPaymentMethod, PaymentMethodField } from '../interfaces/diner.interface';
import { IconComponent } from '../../../shared/atoms/icon/icon.component';
import { ToastService } from '../../../shared/molecules/feedback/toast.service';

/**
 * HU-010: tarjeta por cada método de transferencia activo del negocio, con
 * sus datos de cuenta/QR siempre consultables desde la sección "Pago" del
 * menú QR — no depende de ninguna orden puntual (ver spec, Contexto). Pinta
 * cada campo de `payment_info` según su `format`, con el mismo criterio que
 * `transfer-details-step.component.ts` usa en el paso 3 del checkout
 * (FR-011/FR-012/FR-013 de spec 034), pero duplicado aquí a propósito en vez
 * de extraído de ese componente: evita tocar el flujo crítico de checkout ya
 * probado por una pantalla nueva de solo lectura.
 */
@Component({
  selector: 'app-payment-methods-info',
  standalone: true,
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <div class="space-y-4">
      @for (method of methods; track method.id) {
        <div class="bg-white rounded-md border border-gray-300 p-5">
          <h2 class="text-lg font-bold text-gray-900 mb-4">{{ method.name }}</h2>

          <div class="space-y-4">
            @for (f of textFields(method); track f.key) {
              <div class="flex items-center justify-between gap-3 flex-wrap">
                <div class="min-w-0">
                  <p class="text-xs font-semibold text-gray-400 uppercase tracking-wide">
                    {{ f.label ?? f.key }}
                  </p>
                  <p class="text-xl font-bold text-gray-900 tabular-nums truncate">
                    {{ method.payment_info?.[f.key] }}
                  </p>
                </div>
                <button
                  type="button"
                  (click)="copyField(method.id, f.key, method.payment_info?.[f.key] ?? '')"
                  title="Copiar"
                  aria-label="Copiar"
                  class="h-11 px-3.5 border border-gray-300 rounded-lg text-sm font-semibold text-gray-700 hover:bg-gray-50 transition-colors flex items-center gap-2 shrink-0"
                >
                  <span class="w-4 h-4 block"><app-icon name="copy" /></span>
                  {{ copiedKey() === method.id + ':' + f.key ? 'Copiado' : 'Copiar' }}
                </button>
              </div>
            }

            @if (textFields(method).length > 0 && imageFields(method).length > 0) {
              <div class="border-t border-gray-300"></div>
            }

            @for (f of imageFields(method); track f.key) {
              <div class="flex items-center gap-4">
                <img
                  [src]="$safeNavigationMigration(method.payment_info?.[f.key])"
                  [alt]="f.label ?? f.key"
                  class="w-24 h-24 rounded-xl border border-gray-300 object-cover shrink-0"
                />
                <div class="min-w-0">
                  <p class="text-sm font-semibold text-gray-900">O escanea el código QR</p>
                  <button
                    type="button"
                    (click)="downloadImage(method.payment_info?.[f.key] ?? '', qrFilename(method, f))"
                    title="Descargar"
                    aria-label="Descargar"
                    class="mt-1.5 inline-flex items-center gap-1.5 text-sm font-semibold text-violet-600 hover:text-violet-700 transition-colors"
                  >
                    <span class="w-4 h-4 block"><app-icon name="download" /></span>
                    Guardar QR
                  </button>
                </div>
              </div>
            }
          </div>
        </div>
      } @empty {
        <div
          class="text-center py-16 border border-dashed border-gray-300 rounded-xl text-gray-400"
        >
          <p class="font-medium">Este negocio solo acepta pagos en efectivo</p>
        </div>
      }
    </div>
  `,
})
export class PaymentMethodsInfoComponent {
  private readonly toast = inject(ToastService);

  @Input() methods: DinerPaymentMethod[] = [];

  /** `<method.id>:<field.key>` del botón "Copiar" que muestra "Copiado" ahora mismo. */
  readonly copiedKey = signal<string | null>(null);

  textFields(method: DinerPaymentMethod): PaymentMethodField[] {
    return (method.fields ?? []).filter((f) => f.format !== 'image' && method.payment_info?.[f.key]);
  }

  imageFields(method: DinerPaymentMethod): PaymentMethodField[] {
    return (method.fields ?? []).filter((f) => f.format === 'image' && method.payment_info?.[f.key]);
  }

  async copyField(methodId: string, key: string, value: string): Promise<void> {
    const composedKey = `${methodId}:${key}`;
    try {
      await navigator.clipboard.writeText(value);
      this.toast.success('Copiado al portapapeles', 5000);
      this.copiedKey.set(composedKey);
      setTimeout(() => {
        if (this.copiedKey() === composedKey) this.copiedKey.set(null);
      }, 2000);
    } catch {
      this.toast.error('No se pudo copiar', 5000);
    }
  }

  /** Mismo motivo de `cache: 'no-store'` que `transfer-details-step.component.ts` (research.md
   *  D2-D3): el `<img [src]>` ya pintó el QR sin CORS, y Cloudflare lo deja cacheado sin
   *  cabeceras CORS — revalidar esa entrada para un `fetch` `mode: 'cors'` rompe con un 504. */
  async downloadImage(url: string, filename: string): Promise<void> {
    try {
      const response = await fetch(url, { mode: 'cors', cache: 'no-store' });
      if (!response.ok) throw new Error('Respuesta no exitosa');
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(objectUrl);
      this.toast.success('Imagen descargada', 5000);
    } catch {
      this.toast.error('No se pudo descargar la imagen', 5000);
    }
  }

  qrFilename(method: DinerPaymentMethod, f: PaymentMethodField): string {
    const slug = (value: string) =>
      value
        .toLowerCase()
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
    const base = `qr-${slug(method.name)}`;
    return this.imageFields(method).length > 1 ? `${base}-${slug(f.label ?? f.key)}.png` : `${base}.png`;
  }
}
