import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnInit,
  Output,
  inject,
  signal,
} from '@angular/core';
import { Table } from '../interfaces/table.interface';
import { TableService } from '../services/table.service';
import { QrPreset, labeledQrDataUrl, menuUrlForToken, qrDataUrl } from '../services/table-qr.util';
import { ButtonComponent } from '../../../shared/atoms/button/button.component';

@Component({
  selector: 'app-table-qr',
  standalone: true,
  imports: [ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div class="bg-white rounded-2xl shadow-xl w-full max-w-sm">
        <div class="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <h2 class="text-lg font-semibold text-gray-900">QR — Mesa {{ table.number }}</h2>
          <app-button variant="ghost" size="sm" icon="close" ariaLabel="Cerrar" (clicked)="onClose()" />
        </div>

        <div class="px-6 py-5 flex flex-col items-center gap-4">
          @if (loading()) {
            <div class="flex items-center justify-center h-64 w-64">
              <div class="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
            </div>
          } @else if (error()) {
            <div class="flex flex-col items-center justify-center h-64 w-64 text-center">
              <div class="text-4xl mb-2">🚫</div>
              <p class="text-sm text-red-600">{{ error() }}</p>
            </div>
          } @else {
            <img [src]="qrDataUrl()" alt="Código QR de la mesa" class="rounded-xl w-64 h-64" />
            <p class="text-xs text-gray-400 text-center break-all">{{ menuUrl() }}</p>
          }

          <div class="flex gap-3 w-full">
            <app-button variant="secondary" class="flex-1 block" [fullWidth]="true" (clicked)="onClose()">
              Cerrar
            </app-button>
            <app-button variant="primary" class="flex-1 block" [fullWidth]="true" [disabled]="loading() || !!error() || downloading()" (clicked)="download('mostrador')">
              Mostrador
            </app-button>
            <app-button variant="primary" class="flex-1 block" [fullWidth]="true" [disabled]="loading() || !!error() || downloading()" (clicked)="download('sticker')">
              Sticker
            </app-button>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class TableQrComponent implements OnInit {
  @Input() table!: Table;
  @Output() closed = new EventEmitter<void>();

  readonly loading = signal(true);
  readonly downloading = signal(false);
  readonly error = signal<string | null>(null);
  readonly menuUrl = signal<string>('');
  readonly qrDataUrl = signal<string>('');

  private readonly tables = inject(TableService);
  /** Token **firmado** del QR de esta mesa — el mismo que codifica la vista previa. */
  private signedToken = '';

  async ngOnInit(): Promise<void> {
    try {
      // El QR codifica un token **firmado** que el backend emite para esta mesa;
      // lleva el tenant dentro, así que no depende del dominio ni de cabeceras.
      const { qr_token } = await this.tables.getQrToken(this.table.id);
      this.signedToken = qr_token;
      this.menuUrl.set(menuUrlForToken(qr_token));
      this.qrDataUrl.set(await qrDataUrl(qr_token));
      this.loading.set(false);
    } catch {
      this.error.set('No se pudo generar el código QR de la mesa.');
      this.loading.set(false);
    }
  }

  /** Identificador visible de la mesa, compuesto sobre el PNG descargado. */
  private tableLabel(): string {
    return this.table.name ? `Mesa ${this.table.number} · ${this.table.name}` : `Mesa ${this.table.number}`;
  }

  async download(preset: QrPreset): Promise<void> {
    this.downloading.set(true);
    try {
      const dataUrl = await labeledQrDataUrl(this.signedToken, this.tableLabel(), preset);
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `qr-mesa-${this.table.number}-${preset}.png`;
      a.click();
    } finally {
      this.downloading.set(false);
    }
  }

  onClose(): void {
    this.closed.emit();
  }
}
