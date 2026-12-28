import { ChangeDetectionStrategy, Component, Input, OnInit, inject, signal } from '@angular/core';
import { ControlValueAccessor, NgControl } from '@angular/forms';
import { IconMiComponent } from '../icon-mi/icon-mi.component';
import { nextFormFieldId } from '../form-field-id.util';

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Zona de carga de un solo archivo, con arrastrar-y-soltar o clic para
 * elegir (HU-006c, specs/HU-006c/spec.md, R3/D2). No sube nada a un
 * servidor: solo captura el `File` vía `ControlValueAccessor` — el
 * consumidor decide qué hacer con él (ver `tenant-info.component.ts`, que ya
 * sube el logo del tenant a R2 con su propio `(change)` manual; este
 * componente generaliza esa zona sin acoplarla a ningún endpoint).
 */
@Component({
  selector: 'app-upload-field',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconMiComponent],
  template: `
    <div>
      @if (label) {
        <label
          [for]="fieldId"
          class="block mb-1 text-sm font-medium text-[var(--color-text-secondary)]"
        >
          {{ label }}
        </label>
      }
      <label
        [class]="zoneClass()"
        [style.border-radius]="'var(--radius-md)'"
        (dragover)="onDragOver($event)"
        (dragleave)="onDragLeave()"
        (drop)="onDrop($event)"
      >
        <input
          [id]="fieldId"
          type="file"
          class="sr-only"
          [accept]="accept ?? ''"
          [disabled]="disabled()"
          [attr.aria-invalid]="invalid ? 'true' : null"
          [attr.aria-describedby]="describedBy()"
          (change)="onFileInput($event)"
          (blur)="onTouched()"
        />
        @if (file()) {
          <app-mi-icon name="check" [size]="20" class="text-[var(--color-primary)]" />
          <span class="text-sm text-[var(--color-text-primary)] truncate max-w-full">{{
            file()!.name
          }}</span>
          <span class="text-[12px] text-[var(--color-text-muted)]">{{ formattedSize() }}</span>
          <button
            type="button"
            (click)="clear($event)"
            aria-label="Quitar archivo"
            class="mt-1 text-[12px] text-[var(--color-error)] underline"
          >
            Quitar
          </button>
        } @else {
          <app-mi-icon name="upload" [size]="20" class="text-[var(--color-text-muted)]" />
          <span class="text-sm text-[var(--color-text-secondary)]"
            >Arrastra un archivo o haz clic para elegir</span
          >
        }
      </label>
      @if (sizeError()) {
        <p [id]="messageId" class="mt-1 text-sm text-[var(--color-error)]">{{ sizeError() }}</p>
      } @else if (errorMessage) {
        <p [id]="messageId" class="mt-1 text-sm text-[var(--color-error)]">{{ errorMessage }}</p>
      } @else if (helperText) {
        <p [id]="messageId" class="mt-1 text-sm text-[var(--color-text-muted)]">{{ helperText }}</p>
      }
    </div>
  `,
})
export class UploadFieldComponent implements ControlValueAccessor, OnInit {
  @Input() accept?: string;
  @Input() maxSizeMb?: number;
  @Input() label?: string;
  @Input() helperText?: string;
  @Input() errorMessage?: string;
  @Input() invalid = false;
  @Input() id?: string;

  readonly file = signal<File | null>(null);
  readonly disabled = signal(false);
  readonly dragOver = signal(false);
  readonly sizeError = signal<string | null>(null);

  fieldId = '';
  messageId = '';

  private onChange: (value: File | null) => void = () => {};
  onTouched: () => void = () => {};

  constructor() {
    const ngControl = inject(NgControl, { self: true, optional: true });
    if (ngControl) ngControl.valueAccessor = this;
  }

  ngOnInit(): void {
    this.fieldId = this.id ?? nextFormFieldId('app-upload-field');
    this.messageId = `${this.fieldId}-message`;
  }

  describedBy(): string | null {
    return this.sizeError() || this.errorMessage || this.helperText ? this.messageId : null;
  }

  formattedSize(): string {
    const f = this.file();
    return f ? formatSize(f.size) : '';
  }

  zoneClass(): string {
    const base =
      'flex flex-col items-center justify-center gap-1 w-full min-h-28 p-4 border-2 border-dashed text-center cursor-pointer transition';
    if (this.disabled())
      return `${base} border-[var(--color-border-strong)] bg-[var(--color-surface-soft)] cursor-not-allowed opacity-60`;
    if (this.invalid || this.sizeError())
      return `${base} border-[var(--color-error)] bg-[var(--color-surface-card)]`;
    if (this.dragOver())
      return `${base} border-[var(--color-primary)] bg-[var(--color-primary-soft)]`;
    return `${base} border-[var(--color-border-strong)] bg-[var(--color-surface-card)] hover:bg-[var(--color-surface-soft)]`;
  }

  private acceptFile(f: File): void {
    if (this.maxSizeMb && f.size > this.maxSizeMb * 1024 * 1024) {
      this.sizeError.set(`El archivo supera los ${this.maxSizeMb} MB`);
      return;
    }
    this.sizeError.set(null);
    this.file.set(f);
    this.onChange(f);
  }

  onFileInput(event: Event): void {
    const f = (event.target as HTMLInputElement).files?.[0];
    if (f) this.acceptFile(f);
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    if (!this.disabled()) this.dragOver.set(true);
  }

  onDragLeave(): void {
    this.dragOver.set(false);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragOver.set(false);
    if (this.disabled()) return;
    const f = event.dataTransfer?.files?.[0];
    if (f) this.acceptFile(f);
  }

  clear(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.file.set(null);
    this.sizeError.set(null);
    this.onChange(null);
  }

  // ── ControlValueAccessor ───────────────────────────────────────────────────
  writeValue(value: File | null): void {
    this.file.set(value ?? null);
  }

  registerOnChange(fn: (value: File | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled.set(isDisabled);
  }
}
