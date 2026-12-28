import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  OnDestroy,
  OnInit,
  Output,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { ApiErrorBody } from '../../../core/auth/auth.models';
import { ProductImportJob } from '../interfaces/product.interface';
import { ProductService } from '../services/product.service';
import { ToastService } from '../../../shared/molecules/feedback/toast.service';
import { IconMiComponent } from '../../../shared/atoms/icon-mi/icon-mi.component';
import { startVisibleInterval, VisibleInterval } from '../../../core/realtime/visible-interval';
import { ButtonComponent } from '../../../shared/atoms/button/button.component';
import { UploadFieldComponent } from '../../../shared/atoms/upload-field/upload-field.component';

/**
 * Modal de importación masiva de la carta (spec 143; fusión de hojas
 * Productos/Presentaciones, spec 155). Sube un `.xlsx` (exportado desde este
 * mismo módulo o editado a mano), confirma de inmediato que quedó "en
 * proceso" sin bloquear la pantalla (Historia 2) y sondea el resultado con
 * `startVisibleInterval` hasta que termina, mostrando el resumen (productos,
 * presentaciones, receta y adiciones creados/actualizados/fallidos, agregados en
 * las 3 hojas) y el reporte de errores descargable.
 *
 * Al abrirse, consulta `getCurrentImportJob()` para encontrar un import ya en
 * curso o recién terminado -- mismo criterio que
 * `InventoryImportModalComponent`. A diferencia de ese, no ofrece cancelar: el
 * spec no pide ese control (research.md D2).
 */
@Component({
  selector: 'app-product-import-modal',
  standalone: true,
  imports: [FormsModule, IconMiComponent, ButtonComponent, UploadFieldComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
      <div class="bg-white rounded-2xl shadow-xl w-full max-w-md">
        <div class="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
          <h2 class="text-base font-bold text-gray-900">Importar carta</h2>
          <button
            type="button"
            (click)="onClose()"
            class="text-gray-400 hover:text-gray-600 transition-colors"
          >
            <app-mi-icon name="close" ariaLabel="Cerrar" [size]="20" />
          </button>
        </div>

        <div class="p-6 space-y-4">
          @let current = job();

          @if (!current || current.status !== 'procesando') {
            <p class="text-sm text-gray-500">
              Sube un archivo <code>.xlsx</code> exportado desde "Exportar carta" (o basado en su
              plantilla) para crear o actualizar productos, presentaciones, receta y adiciones de
              forma masiva.
            </p>
            <app-upload-field
              accept=".xlsx"
              [ngModel]="selectedFile()"
              (ngModelChange)="onFileSelected($event)"
              [errorMessage]="error() ?? undefined"
            />
            <div class="flex gap-3 pt-2">
              <app-button type="button" variant="secondary" [fullWidth]="true" (clicked)="onClose()"
                >Cerrar</app-button
              >
              <app-button
                type="button"
                variant="primary"
                [fullWidth]="true"
                [disabled]="!selectedFile()"
                [loading]="uploading()"
                (clicked)="upload()"
                >Importar</app-button
              >
            </div>
          }

          @if (current && current.status === 'procesando') {
            <div class="flex items-center gap-3 py-4">
              <div
                class="h-5 w-5 rounded-full border-2 border-indigo-200 border-t-indigo-600 animate-spin"
              ></div>
              <p class="text-sm text-gray-600">
                Importando "{{ current.file_name }}" ({{ current.total_rows }} filas)... puedes
                cerrar esta ventana y seguir usando el sistema.
              </p>
            </div>
          }

          @if (current && current.status !== 'procesando') {
            <div class="rounded-xl bg-gray-50 border border-gray-100 p-4 space-y-2">
              <p class="text-sm font-medium text-gray-900">
                Resultado de "{{ current.file_name }}"
              </p>
              <div class="grid grid-cols-3 gap-2 text-center">
                <div>
                  <p class="text-lg font-bold text-green-600">{{ current.created_count }}</p>
                  <p class="text-sm text-gray-400 uppercase">Creados</p>
                </div>
                <div>
                  <p class="text-lg font-bold text-indigo-600">{{ current.updated_count }}</p>
                  <p class="text-sm text-gray-400 uppercase">Actualizados</p>
                </div>
                <div>
                  <p
                    class="text-lg font-bold"
                    [class]="current.failed_count > 0 ? 'text-red-600' : 'text-gray-400'"
                  >
                    {{ current.failed_count }}
                  </p>
                  <p class="text-sm text-gray-400 uppercase">Fallidos</p>
                </div>
              </div>
              @if (current.has_errors) {
                <app-button
                  type="button"
                  variant="secondary"
                  icon="download"
                  [fullWidth]="true"
                  class="mt-2 block"
                  (clicked)="downloadErrors(current)"
                  >Descargar reporte de errores</app-button
                >
              }
            </div>
            <app-button type="button" variant="primary" [fullWidth]="true" (clicked)="reset()"
              >Importar otro archivo</app-button
            >
          }
        </div>
      </div>
    </div>
  `,
})
export class ProductImportModalComponent implements OnInit, OnDestroy {
  @Output() close = new EventEmitter<void>();
  /** Emite cuando un import termina (finalizado o interrumpido) -- la pantalla de
   *  Productos debe refrescar su listado para mostrar lo creado/actualizado. */
  @Output() imported = new EventEmitter<void>();

  private readonly service = inject(ProductService);
  private readonly toast = inject(ToastService);

  readonly job = signal<ProductImportJob | null>(null);
  readonly selectedFile = signal<File | null>(null);
  readonly uploading = signal(false);
  readonly error = signal<string | null>(null);

  private polling: VisibleInterval | null = null;

  async ngOnInit(): Promise<void> {
    const current = await this.service.getCurrentImportJob().catch(() => null);
    if (current) {
      this.job.set(current);
      if (current.status === 'procesando') this.startPolling();
    }
  }

  ngOnDestroy(): void {
    this.polling?.stop();
  }

  onFileSelected(file: File | null): void {
    this.selectedFile.set(file);
    this.error.set(null);
  }

  async upload(): Promise<void> {
    const file = this.selectedFile();
    if (!file) return;
    this.uploading.set(true);
    this.error.set(null);
    try {
      const job = await this.service.importProducts(file);
      this.job.set(job);
      this.selectedFile.set(null);
      this.startPolling();
    } catch (err) {
      this.error.set(this.extractError(err));
    } finally {
      this.uploading.set(false);
    }
  }

  async downloadErrors(job: ProductImportJob): Promise<void> {
    try {
      const resp = await new Promise<{
        body: Blob | null;
        headers: { get(name: string): string | null };
      }>((resolve, reject) => {
        this.service.downloadImportErrors(job.id).subscribe({
          next: (r) => resolve({ body: r.body, headers: r.headers }),
          error: reject,
        });
      });
      if (!resp.body) return;
      const url = URL.createObjectURL(resp.body);
      const a = document.createElement('a');
      a.href = url;
      a.download = `errores_${job.file_name}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      this.toast.error('No se pudo descargar el reporte de errores');
    }
  }

  reset(): void {
    this.job.set(null);
    this.selectedFile.set(null);
    this.error.set(null);
  }

  onClose(): void {
    this.close.emit();
  }

  private startPolling(): void {
    this.polling?.stop();
    this.polling = startVisibleInterval(() => this.refresh(), 4000, { runOnResume: true });
  }

  private async refresh(): Promise<void> {
    const current = this.job();
    if (!current) return;
    const updated = await this.service.getImportJob(current.id).catch(() => null);
    if (!updated) return;
    this.job.set(updated);
    if (updated.status !== 'procesando') {
      this.polling?.stop();
      this.imported.emit();
    }
  }

  private extractError(err: unknown): string {
    if (err instanceof HttpErrorResponse) {
      const body = err.error as ApiErrorBody | null;
      return body?.detail ?? body?.message ?? 'No se pudo importar el archivo.';
    }
    return 'No se pudo importar el archivo.';
  }
}
