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

const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];
const DIAS_SEMANA = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

interface Celda {
  day: number | null;
  iso: string;
  isToday: boolean;
  isSelected: boolean;
  isDisabled: boolean;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toIso(y: number, m: number, d: number): string {
  return `${y}-${pad2(m + 1)}-${pad2(d)}`;
}

function parseIso(iso: string): { y: number; m: number; d: number } {
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m: m - 1, d };
}

function todayIso(): string {
  const now = new Date();
  return toIso(now.getFullYear(), now.getMonth(), now.getDate());
}

/**
 * Selector de un solo día (HU-006c, specs/HU-006c/spec.md, R1/D1). No es un
 * `<input type="date">` nativo (decisión del usuario): dibuja su propio
 * calendario para verse igual en todos los navegadores. Para un rango de
 * fechas sigue existiendo `app-order-date-filter`
 * (`modules/orders/components/`), sin tocar. "Hoy" se calcula con la fecha
 * del navegador (R2) — este componente vive en `shared/atoms/`, sin
 * dependencia de `TenantDatePipe` (`core/`).
 */
@Component({
  selector: 'app-date-picker',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block relative' },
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
        <app-mi-icon
          name="calendar_month"
          [size]="16"
          class="text-[var(--color-text-muted)] shrink-0"
        />
        <span class="truncate" [class.text-[var(--color-text-muted)]]="!value()">{{
          displayLabel()
        }}</span>
      </button>

      @if (open()) {
        <div
          role="dialog"
          aria-label="Elegir fecha"
          class="absolute z-20 mt-1 w-64 border bg-[var(--color-surface-card)] border-[var(--color-border-strong)] shadow-lg p-3 flex flex-col gap-2"
          [style.border-radius]="'var(--radius-md)'"
        >
          <div class="flex items-center justify-between">
            <button
              type="button"
              aria-label="Mes anterior"
              (click)="prevMonth()"
              class="w-7 h-7 flex items-center justify-center text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-soft)]"
              [style.border-radius]="'var(--radius-sm)'"
            >
              <app-mi-icon name="chevron_left" [size]="16" />
            </button>
            <b class="text-sm text-[var(--color-text-primary)]">{{ monthLabel() }}</b>
            <button
              type="button"
              aria-label="Mes siguiente"
              (click)="nextMonth()"
              class="w-7 h-7 flex items-center justify-center text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-soft)]"
              [style.border-radius]="'var(--radius-sm)'"
            >
              <app-mi-icon name="chevron_right" [size]="16" />
            </button>
          </div>
          <div class="grid grid-cols-7 gap-1 text-center">
            @for (w of weekDays; track w) {
              <div class="text-sm font-semibold text-[var(--color-text-muted)] py-1">{{ w }}</div>
            }
            @for (c of cells(); track $index) {
              @if (c.day === null) {
                <div></div>
              } @else {
                <button
                  type="button"
                  [disabled]="c.isDisabled"
                  [attr.aria-pressed]="c.isSelected"
                  (click)="pick(c.iso)"
                  class="h-8 text-sm disabled:opacity-30 disabled:cursor-not-allowed"
                  [style.border-radius]="'var(--radius-sm)'"
                  [class]="dayClass(c)"
                >
                  {{ c.day }}
                </button>
              }
            }
          </div>
        </div>
      }
      @if (errorMessage) {
        <p [id]="messageId" class="mt-1 text-sm text-[var(--color-error)]">
          {{ errorMessage }}
        </p>
      } @else if (helperText) {
        <p [id]="messageId" class="mt-1 text-sm text-[var(--color-text-muted)]">
          {{ helperText }}
        </p>
      }
    </div>
  `,
})
export class DatePickerComponent implements ControlValueAccessor, OnInit {
  @Input() label?: string;
  @Input() placeholder = 'Elegir fecha';
  @Input() helperText?: string;
  @Input() errorMessage?: string;
  @Input() invalid = false;
  @Input() minDate?: string;
  @Input() maxDate?: string;
  @Input() id?: string;

  private readonly elementRef = inject(ElementRef<HTMLElement>);

  readonly value = signal('');
  readonly disabled = signal(false);
  readonly open = signal(false);
  private readonly viewIso = signal(todayIso());
  readonly weekDays = DIAS_SEMANA;

  fieldId = '';
  messageId = '';

  private onChange: (value: string) => void = () => {};
  onTouched: () => void = () => {};

  constructor() {
    const ngControl = inject(NgControl, { self: true, optional: true });
    if (ngControl) ngControl.valueAccessor = this;
  }

  ngOnInit(): void {
    this.fieldId = this.id ?? nextFormFieldId('app-date-picker');
    this.messageId = `${this.fieldId}-message`;
  }

  describedBy(): string | null {
    return this.errorMessage || this.helperText ? this.messageId : null;
  }

  hostClass(): string {
    const base =
      'w-full flex items-center gap-2 border bg-[var(--color-surface-card)] text-[var(--color-text-primary)] h-10 px-3 text-sm text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:bg-[var(--color-surface-soft)] disabled:text-[var(--color-text-muted)] disabled:cursor-not-allowed';
    const border = this.invalid
      ? 'border-[var(--color-error)]'
      : 'border-[var(--color-border-strong)]';
    return `${base} ${border}`;
  }

  displayLabel(): string {
    return this.value() ? this.shortLabel(this.value()) : this.placeholder;
  }

  shortLabel(iso: string): string {
    const { y, m, d } = parseIso(iso);
    return `${d} ${MESES[m].slice(0, 3)} ${y}`;
  }

  monthLabel(): string {
    const { y, m } = parseIso(this.viewIso());
    return `${MESES[m][0].toUpperCase()}${MESES[m].slice(1)} ${y}`;
  }

  dayClass(c: Celda): string {
    if (c.isSelected) return 'bg-[var(--color-primary)] text-[var(--color-on-primary)] font-bold';
    if (c.isToday)
      return 'font-bold text-[var(--color-text-primary)] hover:bg-[var(--color-surface-soft)]';
    return 'text-[var(--color-text-primary)] hover:bg-[var(--color-surface-soft)]';
  }

  cells(): Celda[] {
    const { y, m } = parseIso(this.viewIso());
    const today = todayIso();
    const selected = this.value();
    const firstDow = (new Date(y, m, 1).getDay() + 6) % 7; // lunes = 0
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const cells: Celda[] = [];
    for (let i = 0; i < firstDow; i++) {
      cells.push({ day: null, iso: '', isToday: false, isSelected: false, isDisabled: false });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = toIso(y, m, d);
      cells.push({
        day: d,
        iso,
        isToday: iso === today,
        isSelected: iso === selected,
        isDisabled:
          (!!this.minDate && iso < this.minDate) || (!!this.maxDate && iso > this.maxDate),
      });
    }
    return cells;
  }

  toggle(): void {
    if (this.disabled()) return;
    if (this.open()) {
      this.open.set(false);
      return;
    }
    this.viewIso.set(this.value() || todayIso());
    this.open.set(true);
    this.onTouched();
  }

  prevMonth(): void {
    const { y, m } = parseIso(this.viewIso());
    this.viewIso.set(toIso(m === 0 ? y - 1 : y, m === 0 ? 11 : m - 1, 1));
  }

  nextMonth(): void {
    const { y, m } = parseIso(this.viewIso());
    this.viewIso.set(toIso(m === 11 ? y + 1 : y, m === 11 ? 0 : m + 1, 1));
  }

  pick(iso: string): void {
    this.value.set(iso);
    this.onChange(iso);
    this.open.set(false);
  }

  @HostListener('document:click', ['$event.target'])
  onDocumentClick(target: EventTarget | null): void {
    if (this.open() && !this.elementRef.nativeElement.contains(target as Node | null)) {
      this.open.set(false);
    }
  }

  @HostListener('keydown.escape')
  onEscape(): void {
    this.open.set(false);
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
