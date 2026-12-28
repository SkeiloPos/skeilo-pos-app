import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  Input,
  OnInit,
  inject,
  signal,
} from '@angular/core';
import { ControlValueAccessor, NgControl } from '@angular/forms';
import { IconMiComponent } from '../icon-mi/icon-mi.component';
import { nextFormFieldId } from '../form-field-id.util';
import type { SelectFieldSize, SelectOption } from '../select/select.component';

export type { SelectFieldSize, SelectOption };

const SIZE_CLASS: Record<SelectFieldSize, string> = {
  sm: 'h-8 px-2.5 text-sm',
  md: 'h-10 px-3 text-sm',
  lg: 'h-12 px-3.5 text-[15px]',
};

/**
 * Versión de `app-select` con `label`/`helperText`/`errorMessage` integrados
 * (HU-006b, specs/HU-006b/spec.md, R7/D1) — mismo criterio que `app-input`
 * (HU-006a). No delega en `app-select` internamente (ver spec, Decisión D1):
 * implementa su propio listbox, mismo precedente que `Input`/`Textarea` en
 * HU-006a no compartieron una clase base.
 */
@Component({
  selector: 'app-select-field',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  imports: [IconMiComponent],
  template: `
    <div class="relative">
      @if (label) {
        <label
          [for]="fieldId"
          class="block mb-1 text-sm font-medium text-[var(--color-text-secondary)]"
        >
          {{ label }}
        </label>
      }
      <button
        [id]="fieldId"
        type="button"
        (click)="toggle()"
        [disabled]="disabled()"
        [attr.aria-invalid]="invalid ? 'true' : null"
        [attr.aria-describedby]="describedBy()"
        [class]="hostClass()"
        [style.border-radius]="'var(--radius-md)'"
      >
        <span class="truncate" [class.text-[var(--color-text-muted)]]="!selectedLabel()">{{
          selectedLabel() || placeholder
        }}</span>
        <app-mi-icon
          name="expand_more"
          [size]="18"
          class="text-[var(--color-text-muted)] shrink-0"
        />
      </button>

      @if (open()) {
        <ul
          role="listbox"
          class="absolute z-20 mt-1 w-full max-h-56 overflow-y-auto border bg-[var(--color-surface-card)] border-[var(--color-border-strong)] shadow-lg py-1"
          [style.border-radius]="'var(--radius-md)'"
        >
          @for (o of options; track o.value; let i = $index) {
            <li
              role="option"
              (click)="selectOption(o)"
              (mouseenter)="highlightedIndex.set(i)"
              class="px-3 py-1.5 text-sm"
              [class]="optionClass(o, i)"
            >
              {{ o.label }}
            </li>
          } @empty {
            <li class="px-3 py-2 text-sm text-[var(--color-text-muted)]">Sin opciones</li>
          }
        </ul>
      }

      @if (errorMessage) {
        <p [id]="messageId" class="mt-1 text-sm text-[var(--color-error)]">{{ errorMessage }}</p>
      } @else if (helperText) {
        <p [id]="messageId" class="mt-1 text-sm text-[var(--color-text-muted)]">{{ helperText }}</p>
      }
    </div>
  `,
})
export class SelectFieldComponent implements ControlValueAccessor, OnInit {
  @Input() options: SelectOption[] = [];
  @Input() placeholder = 'Seleccionar…';
  @Input() label?: string;
  @Input() helperText?: string;
  @Input() errorMessage?: string;
  @Input() invalid = false;
  @Input() id?: string;
  @Input() size: SelectFieldSize = 'md';

  private readonly elementRef = inject(ElementRef<HTMLElement>);

  readonly value = signal('');
  readonly disabled = signal(false);
  readonly open = signal(false);
  readonly highlightedIndex = signal(0);

  fieldId = '';
  messageId = '';

  private onChange: (value: string) => void = () => {};
  onTouched: () => void = () => {};

  constructor() {
    const ngControl = inject(NgControl, { self: true, optional: true });
    if (ngControl) ngControl.valueAccessor = this;
  }

  ngOnInit(): void {
    this.fieldId = this.id ?? nextFormFieldId('app-select-field');
    this.messageId = `${this.fieldId}-message`;
  }

  describedBy(): string | null {
    return this.errorMessage || this.helperText ? this.messageId : null;
  }

  selectedLabel(): string {
    return this.options.find((o) => o.value === this.value())?.label ?? '';
  }

  hostClass(): string {
    const base =
      'w-full flex items-center justify-between gap-2 border bg-[var(--color-surface-card)] text-[var(--color-text-primary)] text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:bg-[var(--color-surface-soft)] disabled:text-[var(--color-text-muted)] disabled:cursor-not-allowed';
    const border = this.invalid
      ? 'border-[var(--color-error)]'
      : 'border-[var(--color-border-strong)]';
    return `${base} ${SIZE_CLASS[this.size]} ${border}`;
  }

  optionClass(o: SelectOption, i: number): string {
    if (o.disabled) return 'text-[var(--color-text-muted)] cursor-not-allowed';
    return i === this.highlightedIndex()
      ? 'cursor-pointer bg-[var(--color-primary-soft)] text-[var(--color-primary-text)]'
      : 'cursor-pointer hover:bg-[var(--color-surface-soft)]';
  }

  toggle(): void {
    if (this.disabled()) return;
    if (this.open()) {
      this.open.set(false);
      return;
    }
    this.highlightedIndex.set(
      Math.max(
        0,
        this.options.findIndex((o) => o.value === this.value()),
      ),
    );
    this.open.set(true);
    this.onTouched();
  }

  selectOption(o: SelectOption): void {
    if (o.disabled) return;
    this.value.set(o.value);
    this.onChange(o.value);
    this.open.set(false);
  }

  onKeydown(event: KeyboardEvent): void {
    if (!this.open()) return;
    switch (event.key) {
      case 'Escape':
        event.preventDefault();
        this.open.set(false);
        break;
      case 'ArrowDown':
        event.preventDefault();
        this.highlightedIndex.update((i) => Math.min(i + 1, this.options.length - 1));
        break;
      case 'ArrowUp':
        event.preventDefault();
        this.highlightedIndex.update((i) => Math.max(i - 1, 0));
        break;
      case 'Enter': {
        event.preventDefault();
        const opt = this.options[this.highlightedIndex()];
        if (opt) this.selectOption(opt);
        break;
      }
    }
  }

  @HostListener('document:click', ['$event.target'])
  onDocumentClick(target: EventTarget | null): void {
    if (this.open() && !this.elementRef.nativeElement.contains(target as Node | null)) {
      this.open.set(false);
    }
  }

  @HostListener('keydown', ['$event'])
  onHostKeydown(event: KeyboardEvent): void {
    this.onKeydown(event);
  }

  // ── ControlValueAccessor ───────────────────────────────────────────────────
  writeValue(value: string | null): void {
    this.value.set(value ?? '');
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled.set(isDisabled);
  }
}
