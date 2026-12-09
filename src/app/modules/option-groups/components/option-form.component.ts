import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnInit,
  Output,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { InventoryService } from '../../inventory/services/inventory.service';
import { buildUnitLookup } from '../../inventory/services/unit-lookup';
import { UnitMeasureService } from '../../../core/services/unit-measure.service';
import { PlanSummaryService } from '../../plan/services/plan-summary.service';
import { Option, OptionForm, OptionGroup } from '../../products/interfaces/product.interface';
import { OptionGroupService } from '../services/option-group.service';
import { SearchableSelectComponent } from '../../../shared/molecules/searchable-select/searchable-select.component';
import { MoneyInputComponent } from '../../../shared/atoms/money-input/money-input.component';
import { IconMiComponent } from '../../../shared/atoms/icon-mi/icon-mi.component';

@Component({
  selector: 'app-option-form',
  standalone: true,
  imports: [ReactiveFormsModule, SearchableSelectComponent, MoneyInputComponent, IconMiComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ajustes-theme fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
      <div class="aj-card shadow-xl w-full max-w-md" style="background-color: var(--aj-color-surface)">
        <div class="px-6 py-4 flex items-center justify-between" style="border-bottom: 1px solid var(--aj-color-border)">
          <h2 class="aj-title text-base font-bold">
            {{ option ? 'Editar opción' : 'Nueva opción' }} @if (group) { <span> · {{ group.name }} </span> }
          </h2>
          <button type="button" (click)="close.emit()" class="aj-muted transition-colors">
            <app-mi-icon name="close" ariaLabel="Cerrar" [size]="20" />
          </button>
        </div>

        <form [formGroup]="form" (ngSubmit)="onSubmit()" novalidate class="p-6 space-y-4">
          <div>
            <label class="block text-sm font-medium mb-1" style="color: var(--aj-color-text-secondary)">Nombre *</label>
            <input formControlName="name" type="text" placeholder="Ej. Chocolate" class="aj-input w-full px-3 py-2 text-sm">
          </div>

          @if (isIncluido()) {
            <div class="aj-muted rounded-xl p-3 text-sm" style="border: 1px solid var(--aj-color-border); background-color: var(--aj-color-surface-soft)">
              Este grupo es "Incluido" — el precio ya está cubierto por la presentación, sin
              recargo por opción.
            </div>
          } @else {
            <div>
              <label class="block text-sm font-medium mb-1" style="color: var(--aj-color-text-secondary)">Precio extra</label>
              <app-money-input formControlName="extra_price" [decimals]="2" placeholder="0"
                sizeClass="px-3 py-2 rounded-xl text-sm" />
            </div>
          }

          @if (inventarioIncluido) {
            <div>
              <label class="block text-sm font-medium mb-1" style="color: var(--aj-color-text-secondary)">Insumo que consume (opcional)</label>
              <!-- Buscador y no un select plano: el catálogo real pasa de 70 insumos. -->
              <app-searchable-select formControlName="inventory_item_id"
                [options]="inventoryOptions()" [search]="searchInventoryItems" placeholder="Ninguno" />
            </div>

            @if (form.value.inventory_item_id) {
              <div>
                <label class="block text-sm font-medium mb-1" style="color: var(--aj-color-text-secondary)">
                  Cantidad consumida
                  @if (selectedUnit(); as u) { <span class="aj-muted font-normal">(en {{ u }})</span> }
                </label>
                <input formControlName="item_quantity" type="number" min="0" step="0.001" placeholder="0" class="aj-input w-full px-3 py-2 text-sm">
                <p class="aj-muted text-xs mt-1">
                  <strong>Solo se usa si ningún tamaño define una cantidad</strong> para este
                  grupo. Si un tamaño la define, manda la suya y esta se ignora — nunca se suman.
                </p>
              </div>
            }
          } @else {
            <div class="aj-muted rounded-xl p-3 text-sm" style="border: 1px solid var(--aj-color-border); background-color: var(--aj-color-surface-soft)">
              Tu plan actual no incluye el módulo de inventario — esta opción solo puede
              configurarse por nombre y precio.
            </div>
          }

          @if (service.error()) {
            <p class="text-sm" style="color: var(--aj-color-error)">{{ service.error() }}</p>
          }

          <div class="flex gap-3 pt-2">
            <button type="button" (click)="close.emit()" class="aj-btn-secondary flex-1 py-2.5 text-sm">
              Cancelar
            </button>
            <button type="submit" [disabled]="form.invalid || service.isSubmitting()" class="aj-btn-primary flex-1 py-2.5 text-sm">
              {{ service.isSubmitting() ? 'Guardando...' : option ? 'Guardar cambios' : 'Agregar opción' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  `,
})
export class OptionFormComponent implements OnInit {
  /** Grupo al que pertenece la opción (siempre presente). */
  @Input() group: OptionGroup | null = null;
  /** Opción a editar; `null` crea una nueva dentro de `group`. */
  @Input() option: Option | null = null;
  /**
   * Si el plan del tenant incluye el módulo Inventario (spec 064). Gating por PLAN, no por
   * producto -- un grupo de opciones es una entidad de catálogo compartida entre productos
   * (no pertenece a uno solo), así que el switch "maneja inventario" de un producto
   * concreto no puede gobernar este editor. Sin el módulo, solo quedan editables nombre y
   * precio.
   */
  @Input() inventarioIncluido = false;
  @Output() close = new EventEmitter<void>();
  @Output() saved = new EventEmitter<void>();

  readonly service = inject(OptionGroupService);
  readonly inventoryService = inject(InventoryService);
  private readonly unitMeasureService = inject(UnitMeasureService);
  private readonly planSummaryService = inject(PlanSummaryService);
  private readonly fb = inject(FormBuilder);

  /** `true` en cuanto se pidieron (o se descartaron por tenerlos ya) los insumos y las unidades. */
  private inventoryDataRequested = false;

  constructor() {
    // Spec 141 (FR-014): sin el módulo Inventario el formulario abre igual (precio puro), sin pedir
    // `/inventory/items` ni `/unit-measures`. Reactivo: si el resumen del plan llega tarde, sale al llegar.
    effect(() => {
      if (this.planSummaryService.includes('inventario')) {
        untracked(() => this.ensureInventoryData());
      }
    });
  }

  private ensureInventoryData(): void {
    if (this.inventoryDataRequested || !this.planSummaryService.includes('inventario')) return;
    this.inventoryDataRequested = true;
    // `allItems()`, no `items()`: este último es la página actual (20), así que un
    // insumo fuera de la primera página era inseleccionable — y sin poder ligar el
    // insumo, la opción no descuenta nada.
    if (this.inventoryService.allItems().length === 0) this.inventoryService.loadAllItems();
    if (this.unitMeasureService.unitMeasures().length === 0) {
      this.unitMeasureService.loadUnitMeasures();
    }
  }

  readonly inventoryOptions = computed(() =>
    this.inventoryService.allItems().map((i) => ({ id: i.id, label: i.name })),
  );

  /** Búsqueda remota del picker de insumo (spec 098): ver product-form.component.ts. */
  readonly searchInventoryItems = (query: string): Promise<{ id: string; label: string }[]> =>
    this.inventoryService
      .searchActiveItems(query)
      .then((items) => items.map((i) => ({ id: i.id, label: i.name })));

  /** spec 064: el grupo "Incluido" bloquea el precio de todas sus opciones en $0. */
  isIncluido(): boolean {
    return this.group?.pricing_type === 'incluido';
  }

  /** Insumo elegido en el formulario, para poder rotular la cantidad con su unidad. */
  private readonly selectedItemId = signal<string | null>(null);

  readonly selectedUnit = computed(() =>
    buildUnitLookup(
      this.inventoryService.allItems(),
      this.unitMeasureService.unitMeasures(),
    ).abbrOf(this.selectedItemId()),
  );

  form: FormGroup = this.fb.group({
    name: ['', Validators.required],
    extra_price: [0, [Validators.required, Validators.min(0)]],
    inventory_item_id: [null as string | null],
    item_quantity: [0, [Validators.min(0)]],
  });

  ngOnInit(): void {
    this.ensureInventoryData();
    this.service.error.set(null);
    if (this.option) {
      this.form.setValue({
        name: this.option.name,
        extra_price: this.option.extra_price,
        inventory_item_id: this.option.inventory_item_id,
        item_quantity: this.option.item_quantity,
      });
    }
    // FR-002: "Incluido" bloquea el precio en $0, sin control editable.
    if (this.isIncluido()) {
      this.form.patchValue({ extra_price: 0 });
      this.form.controls['extra_price'].disable();
    }
    this.selectedItemId.set(this.form.value.inventory_item_id ?? null);
    this.form.controls['inventory_item_id'].valueChanges.subscribe((id) =>
      this.selectedItemId.set((id as string | null) ?? null),
    );
  }

  async onSubmit(): Promise<void> {
    if (this.form.invalid || (!this.option && !this.group)) {
      this.form.markAllAsTouched();
      return;
    }
    const val = this.form.getRawValue(); // incluye controles deshabilitados (extra_price)
    // Sin el módulo Inventario, los campos de insumo están ocultos -- se reenvía el valor
    // que ya traía el formulario (sin cambios del usuario), nunca uno nuevo (research.md
    // Decisión 5: el gating es de PLAN, el backend igual lo respalda si algo lo intenta).
    const inventoryItemId: string | null = this.inventarioIncluido
      ? val.inventory_item_id || null
      : (this.option?.inventory_item_id ?? null);
    const formData: OptionForm = {
      name: val.name.trim(),
      extra_price: this.isIncluido() ? 0 : Number(val.extra_price),
      inventory_item_id: inventoryItemId,
      item_quantity: this.inventarioIncluido
        ? (inventoryItemId ? Number(val.item_quantity) : 0)
        : (this.option?.item_quantity ?? 0),
    };
    const ok = this.option
      ? await this.service.updateOption(this.option.id, formData)
      : await this.service.addOption(this.group!.id, formData);
    if (ok) {
      this.saved.emit();
      this.close.emit();
    }
  }
}
