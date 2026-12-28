import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  CdkDrag,
  CdkDragDrop,
  CdkDragHandle,
  CdkDropList,
  moveItemInArray,
} from '@angular/cdk/drag-drop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CategoryService } from '../../categories/services/category.service';
import { InventoryService } from '../../inventory/services/inventory.service';
import { buildUnitLookup, formatQuantity } from '../../inventory/services/unit-lookup';
import { OptionGroupService } from '../../option-groups/services/option-group.service';
import { UnitMeasureService } from '../../../core/services/unit-measure.service';
import { ConfirmService } from '../../../shared/molecules/feedback/confirm.service';
import { PlanSummaryService } from '../../plan/services/plan-summary.service';
import { PresentationService } from '../../presentations/services/presentation.service';
import {
  normalizeVariantName,
  VARIANT_NAME_MESSAGE,
} from '../../../shared/validators/variant-name.validator';
import {
  DEFAULT_PRESENTATION_NAME,
  DeactivatedVariant,
  PreparationType,
  ProductDraft,
  RecipeLineDraft,
  VariantDraft,
  VariantOptionGroupDraft,
} from '../interfaces/product.interface';
import { ProductService } from '../services/product.service';
import { SearchableSelectComponent } from '../../../shared/molecules/searchable-select/searchable-select.component';
import { MoneyInputComponent } from '../../../shared/atoms/money-input/money-input.component';
import { IconMiComponent } from '../../../shared/atoms/icon-mi/icon-mi.component';
import { InputComponent } from '../../../shared/atoms/input/input.component';
import { TextareaComponent } from '../../../shared/atoms/textarea/textarea.component';
import { SwitchComponent } from '../../../shared/atoms/switch/switch.component';
import { ButtonComponent } from '../../../shared/atoms/button/button.component';
import { DataTableComponent } from '../../../shared/organisms/data-table/data-table.component';

/** Una fila del desglose: qué pasa si el cliente elige esta opción. */
interface SlotBreakdownRow {
  optionId: string;
  optionName: string;
  /** Vacío si la opción no tiene insumo ligado (no descontaría nada). */
  itemName: string;
  /** Cantidad total con unidad, ya resuelta: '80 g'. */
  amount: string;
  /** Desglose de la suma cuando la opción aporta consumo propio; vacío si no. */
  extra: string;
}

interface SlotBreakdown {
  rows: SlotBreakdownRow[];
  /** 'Helado chocolate, Helado fresa y 20 más'. */
  summary: string;
  /** Cuántas opciones activas no tienen insumo. */
  missing: number;
}

/**
 * Página unificada de crear/editar producto (rediseño del prototipo, adaptado al
 * backend real). Mantiene un draft en memoria — datos generales, toggle de
 * tamaños, receta por variante e grupos de opciones — y delega el guardado en
 * `ProductService.saveProduct`, que orquesta las llamadas planas del backend.
 */
@Component({
  selector: 'app-product-form',
  standalone: true,
  imports: [
    RouterLink,
    FormsModule,
    DecimalPipe,
    NgTemplateOutlet,
    SearchableSelectComponent,
    MoneyInputComponent,
    CdkDropList,
    CdkDrag,
    CdkDragHandle,
    IconMiComponent,
    InputComponent,
    TextareaComponent,
    SwitchComponent,
    ButtonComponent,
    DataTableComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="max-w-3xl mx-auto space-y-5">
      <div class="flex flex-col gap-1">
        <a
          routerLink="/dashboard/products"
          class="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:text-indigo-700 w-fit"
        >
          <app-mi-icon name="back" [size]="16" />
          Volver al catálogo
        </a>
        <h1
          class="mt-1 text-2xl font-bold text-gray-900"
          style="font-family:Sora,ui-sans-serif,system-ui,sans-serif"
        >
          {{ draft().id ? 'Editar producto' : 'Nuevo producto' }}
        </h1>
        <p class="text-sm text-gray-400">Completa los datos. Los campos con * son obligatorios.</p>
      </div>

      @if (loading()) {
        <p class="text-sm text-gray-400">Cargando producto…</p>
      } @else {
        @if (service.error()) {
          <div class="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-700">
            {{ service.error() }}
          </div>
        }

        <!-- ===== 1. Datos generales ===== -->
        <section class="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
          <div class="mb-4">
            <h2
              class="text-base font-semibold text-gray-900"
              style="font-family:Sora,ui-sans-serif,system-ui,sans-serif"
            >
              Datos generales
            </h2>
            <p class="text-xs text-gray-500 mt-1">Lo que verán tus clientes en la carta.</p>
          </div>
          <div class="flex flex-col sm:flex-row gap-5">
            <div class="shrink-0 flex flex-col items-start gap-2">
              @if (previewUrl() ?? draft().image_url; as img) {
                <img
                  [src]="img"
                  alt=""
                  class="w-[140px] h-[140px] rounded-xl object-cover border border-gray-100"
                />
              } @else {
                <div
                  class="w-[140px] h-[140px] rounded-xl bg-gray-50 border border-dashed border-gray-300 flex flex-col items-center justify-center gap-1.5 text-gray-400"
                >
                  <app-mi-icon name="image-off" ariaLabel="Sin imagen" [size]="28" />
                  <span class="text-xs">Sin imagen</span>
                </div>
              }
              <label
                class="h-10 px-3.5 rounded-lg border border-gray-300 bg-white text-sm font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer inline-flex items-center gap-2 transition-colors"
              >
                <app-mi-icon name="upload" [size]="16" />
                {{ uploading() ? 'Subiendo…' : 'Cambiar imagen' }}
                <input
                  type="file"
                  accept="image/*"
                  (change)="onImageSelected($event)"
                  class="hidden"
                  [disabled]="uploading()"
                />
              </label>
              <p class="text-sm text-gray-400">PNG, JPG o WEBP. Máx. 5 MB.</p>
              @if (pendingImage()) {
                <div class="flex items-center gap-2">
                  <p class="text-sm text-gray-400">Se subirá al guardar</p>
                  <app-button variant="ghost" size="sm" (clicked)="clearPendingImage()"
                    >Cancelar imagen</app-button
                  >
                </div>
              }
            </div>
            <div class="flex-1 space-y-4">
              <div>
                <app-input
                  label="Nombre *"
                  [ngModel]="draft().name"
                  (ngModelChange)="setField('name', $event)"
                  placeholder="Ej. Copa de Helado"
                />
              </div>
              <div>
                <label class="block mb-1 text-sm font-medium text-[var(--color-text-secondary)]"
                  >Categoría *</label
                >
                <app-searchable-select
                  [ngModel]="draft().category_id"
                  (ngModelChange)="setField('category_id', $event)"
                  (optionPicked)="onCategoryPicked($event)"
                  [options]="categoryOptions()"
                  [search]="searchCategories"
                  placeholder="Seleccionar categoría…"
                />
              </div>
              @if (!draft().hasSizes && activeVariant(); as av) {
                <div>
                  <label class="block mb-1 text-sm font-medium text-[var(--color-text-secondary)]"
                    >Precio *</label
                  >
                  <div
                    class="flex items-center gap-1.5 h-10 px-3 w-full bg-[var(--color-surface-card)] border border-[var(--color-border-strong)] focus-within:ring-2 focus-within:ring-indigo-500 focus-within:border-transparent transition"
                    style="border-radius: var(--radius-md)"
                  >
                    <span class="text-[var(--color-text-muted)] text-sm">$</span>
                    <app-money-input
                      class="flex-1 min-w-0"
                      [ngModel]="av.price"
                      (ngModelChange)="setVariantField(av.localId, 'price', $event ?? 0)"
                      [bordered]="false"
                      sizeClass="text-sm"
                    />
                  </div>
                </div>
              }
              <div>
                <label class="block mb-1 text-sm font-medium text-[var(--color-text-secondary)]"
                  >Tipo de preparación</label
                >
                <div
                  role="radiogroup"
                  aria-label="Tipo de preparación"
                  class="inline-flex w-full rounded-xl border border-gray-300 overflow-hidden"
                >
                  <button
                    type="button"
                    role="radio"
                    [attr.aria-checked]="draft().preparation_type === 'prepared'"
                    (click)="setField('preparation_type', 'prepared')"
                    class="flex-1 px-4 py-2 text-sm font-semibold transition-colors"
                    [class]="
                      draft().preparation_type === 'prepared'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-white text-gray-600 hover:bg-gray-50'
                    "
                  >
                    Preparado
                  </button>
                  <button
                    type="button"
                    role="radio"
                    [attr.aria-checked]="draft().preparation_type === 'packaged'"
                    (click)="setField('preparation_type', 'packaged')"
                    class="flex-1 px-4 py-2 text-sm font-semibold transition-colors border-l border-gray-300"
                    [class]="
                      draft().preparation_type === 'packaged'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-white text-gray-600 hover:bg-gray-50'
                    "
                  >
                    Empacado
                  </button>
                </div>
              </div>
              <div>
                <app-textarea
                  label="Descripción"
                  [ngModel]="draft().description"
                  (ngModelChange)="setField('description', $event)"
                  [rows]="2"
                  placeholder="Ingredientes, sabores o lo que quieras destacar"
                />
              </div>
            </div>
          </div>
        </section>

        <!-- Chips compartidos por las tarjetas 3 y 4 para elegir qué tamaño se está
             configurando -- un solo bloque para no duplicar el markup entre ambas. -->
        <ng-template #sizeContextChips let-variants="variants">
          <div class="flex items-center gap-2 flex-wrap">
            @for (v of variants; track v.localId) {
              <button
                type="button"
                (click)="activeLocalId.set(v.localId)"
                [attr.aria-pressed]="v.localId === activeLocalId()"
                class="h-9 px-3.5 rounded-full text-sm font-semibold border transition-colors whitespace-nowrap"
                [class]="
                  v.localId === activeLocalId()
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'
                "
              >
                {{ variantLabel(v) }}
              </button>
            }
          </div>
        </ng-template>

        <!-- ===== 2. Tamaños y precios ===== -->
        <section class="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
          <div class="flex items-start justify-between gap-4">
            <div>
              <h2
                class="text-base font-semibold text-gray-900"
                style="font-family:Sora,ui-sans-serif,system-ui,sans-serif"
              >
                Tamaños y precios
              </h2>
              <p class="text-xs text-gray-500 mt-1">
                Cada tamaño tiene su propio precio. Si el producto se vende en un solo tamaño,
                desactívalo.
              </p>
            </div>
            <app-switch
              class="shrink-0"
              [ngModel]="draft().hasSizes"
              (ngModelChange)="toggleHasSizes()"
              [attr.title]="'Actívalo si este producto se vende en más de un tamaño'"
            />
          </div>

          @if (draft().hasSizes) {
            <div class="mt-4 rounded-xl border border-gray-200 overflow-hidden">
              <div
                class="grid grid-cols-[28px_28px_1fr_1fr_140px_150px] gap-x-3 items-center px-3 py-2 bg-gray-50 text-sm font-semibold text-gray-500 uppercase tracking-wide border-b border-gray-200"
              >
                <span></span>
                <span class="text-center">#</span>
                <span>Presentación</span>
                <span>Nombre (opcional)</span>
                <span>Precio</span>
                <span></span>
              </div>
              <div
                cdkDropList
                [cdkDropListData]="draft().variants"
                (cdkDropListDropped)="onVariantDrop($event)"
                class="divide-y divide-gray-100"
              >
                @for (v of draft().variants; track v.localId; let i = $index) {
                  <div
                    cdkDrag
                    (click)="activeLocalId.set(v.localId)"
                    class="grid grid-cols-[28px_28px_1fr_1fr_140px_150px] gap-x-3 items-center px-3 py-2 cursor-pointer transition-colors"
                    [class]="v.localId === activeLocalId() ? 'bg-indigo-50' : 'hover:bg-gray-50'"
                  >
                    <span
                      cdkDragHandle
                      (click)="$event.stopPropagation()"
                      class="flex items-center justify-center text-gray-300 hover:text-gray-500 cursor-move"
                    >
                      <app-mi-icon name="drag-handle" [size]="16" />
                    </span>
                    <span class="text-center text-xs text-gray-400">{{ i + 1 }}</span>
                    <div class="min-w-0">
                      <app-searchable-select
                        [ngModel]="v.presentationId ?? ''"
                        (ngModelChange)="setVariantPresentation(v.localId, $event || null)"
                        (optionPicked)="onPresentationPicked(v.localId, $event)"
                        (click)="$event.stopPropagation()"
                        [attr.aria-invalid]="isPresentationMissing(v)"
                        [options]="presentationSelectOptionsFor(v)"
                        [search]="searchPresentations"
                        placeholder="Elige una presentación"
                      />
                      @if (isPresentationMissing(v)) {
                        <p class="text-xs text-red-600 mt-1">
                          @if (hasFreePresentations()) {
                            <span>Elige una presentación</span>
                          } @else {
                            <span
                              >No hay más presentaciones disponibles: créalas en
                              Presentaciones</span
                            >
                          }
                        </p>
                      }
                    </div>
                    <div class="min-w-0">
                      <app-input
                        [ngModel]="v.name ?? ''"
                        (ngModelChange)="setVariantField(v.localId, 'name', $event)"
                        (click)="$event.stopPropagation()"
                        [placeholder]="variantNamePlaceholder(v)"
                        size="sm"
                      />
                    </div>
                    <div
                      class="flex items-center gap-1 h-8 px-2 bg-[var(--color-surface-card)] border border-[var(--color-border-strong)] focus-within:ring-2 focus-within:ring-indigo-500 focus-within:border-transparent transition"
                      style="border-radius: var(--radius-md)"
                    >
                      <span class="text-[var(--color-text-muted)] text-sm">$</span>
                      <app-money-input
                        class="flex-1 min-w-0"
                        [ngModel]="v.price"
                        (ngModelChange)="setVariantField(v.localId, 'price', $event ?? 0)"
                        [bordered]="false"
                        sizeClass="text-sm"
                      />
                    </div>
                    <div class="flex items-center justify-end gap-1 flex-wrap">
                      @if (inventarioIncluido()) {
                        <app-button
                          variant="ghost"
                          size="sm"
                          icon="inventory"
                          (clicked)="goToInventory(v.localId); $event.stopPropagation()"
                          >Inventario</app-button
                        >
                      }
                      @if (draft().variants.length > 1) {
                        <app-button
                          variant="danger"
                          size="sm"
                          (clicked)="removeVariant(v.localId); $event.stopPropagation()"
                          >Eliminar</app-button
                        >
                      }
                    </div>
                  </div>
                }
                @if (variantNameError()) {
                  <p class="text-xs text-red-600 px-3 py-2">{{ variantNameError() }}</p>
                }
              </div>
              <app-button variant="ghost" [fullWidth]="true" icon="add" (clicked)="addVariant()"
                >Agregar tamaño</app-button
              >
            </div>
          }
        </section>

        <!-- ===== 3. Inventario =====
             Apagado por defecto. Habilita/deshabilita "Insumos fijos" (siempre) y la
             parte de inventario de "Sabores a elegir" (cantidad de consumo, detalle de
             insumo -- el selector de grupo y min/max siguen editables sin importar este
             switch, spec 064 FR-006). Apagarlo NO borra los insumos ya guardados, solo
             deja de exigirlos y de aplicarlos al vender. Oculta (no deshabilitada) sin
             el módulo Inventario en el plan (spec 160, FR-002) -- un producto existente
             con tracks_inventory/insumos ya guardados conserva ese valor intacto aunque
             la sección no se renderice mientras el plan no incluya el módulo. -->
        @if (inventarioIncluido()) {
          <section
            id="product-form-inventario"
            class="bg-white rounded-2xl border border-gray-100 shadow-sm p-6"
          >
            <div class="flex items-start justify-between gap-4">
              <div>
                <h2
                  class="text-base font-semibold text-gray-900"
                  style="font-family:Sora,ui-sans-serif,system-ui,sans-serif"
                >
                  Inventario
                </h2>
                <p class="text-xs text-gray-500 mt-1">
                  <span
                    >Actívalo para descontar insumos del stock cada vez que se venda este
                    producto.</span
                  >
                </p>
              </div>
              <app-switch
                class="shrink-0"
                [ngModel]="draft().tracks_inventory"
                (ngModelChange)="toggleTracksInventory()"
                [attr.title]="
                  'Actívalo si este producto descuenta insumos del inventario al venderse'
                "
              />
            </div>

            <div class="mt-4 space-y-4">
              @if (draft().tracks_inventory && draft().hasSizes && draft().variants.length > 1) {
                <div class="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 space-y-2">
                  @if (activeVariant(); as av) {
                    <div class="text-sm text-indigo-800">
                      Configurando el inventario de: <strong>{{ variantLabel(av) }}</strong> · $
                      {{ av.price | number: '1.0-0' }}
                    </div>
                  }
                  <ng-container
                    [ngTemplateOutlet]="sizeContextChips"
                    [ngTemplateOutletContext]="{ variants: draft().variants }"
                  />
                </div>
              }

              @if (showsInventoryWarning()) {
                <div
                  class="rounded-xl border border-amber-200 bg-amber-50/40 p-3 text-sm text-amber-700"
                >
                  <app-mi-icon name="warning" [size]="16" class="inline-flex align-text-bottom" />
                  Este producto no podrá venderse hasta que se le configure al menos un insumo en
                  alguna presentación.
                </div>
              }

              @if (activeVariant(); as av) {
                @if (sectionsEnabled()) {
                  <div>
                    <h4 class="text-xs font-semibold text-gray-700 uppercase tracking-wide">
                      Insumos fijos
                    </h4>
                    <p class="text-xs text-gray-400 mt-0.5 mb-2">
                      Se descuentan siempre que se venda este tamaño.
                    </p>
                    <div class="space-y-2">
                      @if (av.recipe.length === 0) {
                        <p class="text-sm text-gray-400">Ninguno todavía.</p>
                      }
                      @for (line of av.recipe; track $index) {
                        <div class="flex items-center gap-2">
                          <app-searchable-select
                            [ngModel]="line.inventory_item_id"
                            (ngModelChange)="
                              setRecipeField(av.localId, $index, 'inventory_item_id', $event)
                            "
                            (optionPicked)="onInventoryItemPicked($event)"
                            [options]="inventoryOptions()"
                            [search]="searchInventoryItems"
                            placeholder="Insumo…"
                            class="flex-1"
                          />
                          <app-input
                            type="number"
                            size="sm"
                            class="w-24 text-right"
                            [ngModel]="line.quantity.toString()"
                            (ngModelChange)="
                              setRecipeField(av.localId, $index, 'quantity', +$event)
                            "
                            placeholder="Cant."
                          />
                          <span class="w-12 text-xs text-gray-400">{{
                            unitAbbr(line.inventory_item_id)
                          }}</span>
                          <app-button
                            variant="ghost"
                            size="sm"
                            icon="close"
                            ariaLabel="Quitar"
                            (clicked)="removeRecipeLine(av.localId, $index)"
                          ></app-button>
                        </div>
                      }
                      <app-button variant="ghost" size="sm" (clicked)="addRecipeLine(av.localId)"
                        >+ Agregar insumo</app-button
                      >
                    </div>
                  </div>
                } @else {
                  <div
                    class="rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm text-gray-500"
                  >
                    Activa "Maneja inventario" arriba para configurar los insumos fijos que este
                    tamaño descuenta.
                  </div>
                }
              }
            </div>
          </section>
        }

        <!-- ===== 4. Sabores a elegir (spec 064) =====
             A diferencia de "Insumos fijos" (100% inventario), esta sección SIEMPRE está
             disponible: qué grupo ofrece la variante y cuántas opciones elige el cliente
             (min/max) son datos de menú/precio, no de inventario. Solo la cantidad de
             consumo y el detalle de insumo (sectionsEnabled(), combina el switch del
             producto con el acceso por plan) dependen de inventario. -->
        <section class="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
          <div>
            <h2
              class="text-base font-semibold text-gray-900"
              style="font-family:Sora,ui-sans-serif,system-ui,sans-serif"
            >
              Sabores a elegir
            </h2>
            <p class="text-xs text-gray-500 mt-1">
              @if (sectionsEnabled()) {
                <span
                  >El cliente elige, y se descuenta la cantidad indicada del insumo de
                  <strong>cada</strong> opción que elija.</span
                >
              } @else {
                <span
                  >El cliente elige entre las opciones del grupo (sin descuento de
                  inventario).</span
                >
              }
            </p>
          </div>

          @if (draft().hasSizes && draft().variants.length > 1) {
            <div class="mt-4 rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 space-y-2">
              @if (activeVariant(); as av) {
                <div class="text-sm text-indigo-800">
                  Configurando sabores de: <strong>{{ variantLabel(av) }}</strong> · $
                  {{ av.price | number: '1.0-0' }}
                </div>
              }
              <ng-container
                [ngTemplateOutlet]="sizeContextChips"
                [ngTemplateOutletContext]="{ variants: draft().variants }"
              />
            </div>
          }

          @if (activeVariant(); as av) {
            <div class="mt-4 space-y-3">
              @if (av.optionGroups.length === 0) {
                <p class="text-sm text-gray-400">Ninguno. Este tamaño no pide elegir nada.</p>
              }
              @for (g of av.optionGroups; track $index) {
                @let bd = groupBreakdown(g);
                <div class="rounded-xl border border-amber-200 bg-amber-50/40 p-3">
                  <div class="flex flex-wrap items-center gap-2">
                    <app-searchable-select
                      [ngModel]="g.option_group_id"
                      (ngModelChange)="setGroupField(av.localId, $index, 'option_group_id', $event)"
                      [options]="groupOptionsFor(av.localId, $index)"
                      placeholder="Grupo…"
                      class="flex-1 min-w-40"
                    />
                    <app-button
                      variant="ghost"
                      size="sm"
                      icon="close"
                      ariaLabel="Quitar"
                      (clicked)="removeGroup(av.localId, $index)"
                    ></app-button>
                  </div>

                  <div class="flex flex-wrap items-center gap-x-3 gap-y-2 mt-2 text-sm">
                    <span class="text-gray-600">elige</span>
                    <app-input
                      type="number"
                      size="sm"
                      class="w-16 text-right"
                      [ngModel]="g.min_select.toString()"
                      (ngModelChange)="setGroupField(av.localId, $index, 'min_select', +$event)"
                    />
                    <span class="text-gray-600">a</span>
                    <app-input
                      type="number"
                      size="sm"
                      class="w-16 text-right"
                      [ngModel]="g.max_select.toString()"
                      (ngModelChange)="setGroupField(av.localId, $index, 'max_select', +$event)"
                    />
                    @if (sectionsEnabled()) {
                      <span class="text-gray-600 ml-2">descuenta</span>
                      <app-input
                        type="number"
                        size="sm"
                        class="w-24 text-right"
                        [ngModel]="g.quantity_per_option.toString()"
                        (ngModelChange)="
                          setGroupField(av.localId, $index, 'quantity_per_option', +$event)
                        "
                      />
                      <span class="text-gray-500 text-xs">{{ groupUnit(g) }} por cada uno</span>
                      @if (groupTotalHint(g); as hint) {
                        <span class="text-xs font-semibold text-gray-700">{{ hint }}</span>
                      }
                    }
                  </div>

                  @if (groupError(g); as err) {
                    <p class="text-xs text-red-600 mt-1.5">{{ err }}</p>
                  }
                  @if (sectionsEnabled()) {
                    @for (w of groupWarnings(g); track w) {
                      <p class="text-xs text-amber-700 mt-1.5">
                        <app-mi-icon
                          name="warning"
                          [size]="14"
                          class="inline-flex align-text-bottom"
                        />
                        {{ w }}
                      </p>
                    }
                  }

                  @if (sectionsEnabled() && g.option_group_id) {
                    <div class="mt-2 pt-2 border-t border-amber-200/70">
                      <div class="flex items-start justify-between gap-3">
                        <p class="text-xs text-gray-500 min-w-0">
                          <span class="font-medium text-gray-600">Descuenta de:</span>
                          {{ bd.summary }}
                          @if (bd.missing > 0) {
                            <span
                              class="text-amber-700 font-medium inline-flex items-center gap-0.5"
                              >· <app-mi-icon name="warning" [size]="14" /> {{ bd.missing }} sin
                              insumo</span
                            >
                          }
                        </p>
                        <a
                          routerLink="/dashboard/ajustes/grupos-opciones"
                          target="_blank"
                          rel="noopener"
                          class="shrink-0 text-xs font-semibold text-indigo-600 hover:text-indigo-800 transition-colors"
                          title="Se abre en otra pestaña para no perder los cambios sin guardar"
                        >
                          Editar grupo ↗
                        </a>
                      </div>

                      @if (bd.rows.length > 0) {
                        <app-button
                          variant="ghost"
                          size="sm"
                          class="mt-1"
                          (clicked)="toggleGroupDetail(av.localId, $index)"
                        >
                          {{
                            isGroupOpen(av.localId, $index)
                              ? 'Ocultar detalle ▴'
                              : 'Ver detalle (' + bd.rows.length + ') ▾'
                          }}
                        </app-button>

                        @if (isGroupOpen(av.localId, $index)) {
                          <app-data-table [value]="bd.rows">
                            <ng-template #header>
                              <tr class="bg-gray-50 text-gray-500">
                                <th class="text-left font-medium px-3 py-1.5">Si elige…</th>
                                <th class="text-left font-medium px-3 py-1.5">Descuenta de</th>
                                <th class="text-right font-medium px-3 py-1.5">Cantidad</th>
                              </tr>
                            </ng-template>
                            <ng-template #body let-r>
                              <tr [class]="r.itemName ? '' : 'bg-amber-50'">
                                <td class="px-3 py-1.5 text-gray-700">{{ r.optionName }}</td>
                                <td
                                  class="px-3 py-1.5"
                                  [class]="r.itemName ? 'text-gray-600' : 'text-amber-700'"
                                >
                                  {{ r.itemName || 'Sin insumo asignado' }}
                                </td>
                                <td
                                  class="px-3 py-1.5 text-right whitespace-nowrap"
                                  [class]="
                                    r.itemName ? 'text-gray-900 font-medium' : 'text-amber-700'
                                  "
                                >
                                  {{ r.itemName ? r.amount : 'no descuenta' }}
                                  @if (r.itemName && r.extra) {
                                    <span class="block text-gray-400 font-normal">{{
                                      r.extra
                                    }}</span>
                                  }
                                </td>
                              </tr>
                            </ng-template>
                          </app-data-table>
                        }
                      }
                    </div>
                  }
                </div>
              }
              <app-button variant="ghost" size="sm" (clicked)="addGroup(av.localId)"
                >+ Agregar sabores a elegir</app-button
              >

              @if (draft().hasSizes && draft().variants.length > 1) {
                <app-button variant="ghost" size="sm" (clicked)="copyConfigToOthers(av.localId)">
                  Copiar insumos y sabores de «{{ variantLabel(av) }}» a los otros tamaños
                </app-button>
              }
            </div>
          }
        </section>

        <!-- ===== 5. Toppings (spec 129) =====
             Unifica "Toppings" del mockup con "Adiciones disponibles": qué adiciones
             (productos is_topping=true) ofrece este producto -- a nivel de producto,
             aplica a todas sus variantes (FR-002/FR-003). -->
        @if (!draft().is_topping) {
          <section class="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
            <div class="mb-4">
              <h2
                class="text-base font-semibold text-gray-900"
                style="font-family:Sora,ui-sans-serif,system-ui,sans-serif"
              >
                Toppings
              </h2>
              <p class="text-xs text-gray-500 mt-1">
                Productos del catálogo que el cliente puede añadir. Cada uno conserva su propio
                precio -- aplica a todas las presentaciones.
              </p>
            </div>
            <div class="space-y-2">
              @if (draft().topping_ids.length === 0) {
                <p class="text-sm text-gray-400">
                  Sin adiciones. Este producto no ofrece adicionales.
                </p>
              }
              @for (toppingId of draft().topping_ids; track toppingId) {
                <div class="flex items-center gap-2">
                  <span
                    class="flex-1 px-3 py-2.5 border border-gray-200 rounded-xl text-sm bg-gray-50 text-gray-700"
                    >{{ toppingLabel(toppingId) }}</span
                  >
                  <app-button
                    variant="ghost"
                    icon="delete"
                    ariaLabel="Quitar adición"
                    (clicked)="removeTopping(toppingId)"
                  ></app-button>
                </div>
              }
              <app-searchable-select
                [ngModel]="toppingPickerValue()"
                (ngModelChange)="toppingPickerValue.set($event)"
                (optionPicked)="addTopping($event)"
                [options]="[]"
                [search]="searchToppings"
                placeholder="+ Agregar adición…"
              />
            </div>
          </section>
        }

        <!-- ===== 6. Configuración adicional =====
             Agrupa lo que no modela el mockup: estado del producto y visibilidad. -->
        <section class="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
          <div class="mb-1">
            <h2
              class="text-base font-semibold text-gray-900"
              style="font-family:Sora,ui-sans-serif,system-ui,sans-serif"
            >
              Configuración adicional
            </h2>
            <p class="text-xs text-gray-500 mt-1">Estado y visibilidad del producto.</p>
          </div>

          @if (draft().id) {
            <div class="flex items-start justify-between gap-4 mt-4 pt-4 border-t border-gray-100">
              <div>
                <h4 class="text-xs font-semibold text-gray-700 uppercase tracking-wide">
                  Producto activo
                </h4>
                <p class="text-xs text-gray-500 mt-1">
                  Si lo desactivas, deja de venderse y de mostrarse en la carta.
                </p>
              </div>
              <app-switch
                class="shrink-0"
                [ngModel]="productActive()"
                (ngModelChange)="toggleActive()"
                [attr.title]="'Actívalo/desactívalo para que el producto se pueda vender'"
              />
            </div>
          }

          <!-- ===== Es una adición (spec 129) =====
               Marca este producto como adición (topping) ofrecible dentro de otros
               productos, además de poder venderse como línea independiente. Al
               activarlo se oculta del menú QR por defecto (FR-010) -- el administrador
               puede mostrarla igual con el switch de abajo. -->
          <div class="flex items-start justify-between gap-4 mt-4 pt-4 border-t border-gray-100">
            <div>
              <h4 class="text-xs font-semibold text-gray-700 uppercase tracking-wide">
                Es una adición
              </h4>
              <p class="text-xs text-gray-500 mt-1">
                Se puede vender sola (ej. "Gomitas") y además ofrecerse como adición de otros
                productos. No aparece como plato propio en el menú QR.
              </p>
            </div>
            <app-switch
              class="shrink-0"
              [ngModel]="draft().is_topping"
              (ngModelChange)="toggleIsTopping()"
              [attr.title]="'Actívalo si este producto funciona como adición de otros productos'"
            />
          </div>

          <!-- ===== Visible en menú QR (spec 129, análogo a categorías spec 128) ===== -->
          <div class="flex items-start justify-between gap-4 mt-4 pt-4 border-t border-gray-100">
            <div>
              <h4 class="text-xs font-semibold text-gray-700 uppercase tracking-wide">
                Visible en menú QR
              </h4>
              <p class="text-xs text-gray-500 mt-1">
                Si se oculta, el comensal no puede pedirlo por su cuenta desde el menú QR, pero
                sigue disponible en el pedido manual (caja/mesa).
              </p>
            </div>
            <app-switch
              class="shrink-0"
              [ngModel]="draft().visible_en_qr"
              (ngModelChange)="toggleVisibleEnQr()"
              [attr.title]="'Apágalo para ocultar este producto del menú QR'"
            />
          </div>

          <!-- Presentaciones retiradas: siguen ocupando su presentación, así que la salida es
               restaurarlas, no volver a crearlas. -->
          @if (draft().deactivated.length) {
            <div class="mt-4 pt-4 border-t border-gray-100">
              <h4 class="text-xs font-semibold text-gray-500 uppercase tracking-wide">
                Presentaciones desactivadas
              </h4>
              <p class="text-xs text-gray-400 mt-0.5 mb-2">
                No se venden ni salen en la carta. Restaurar se aplica de inmediato.
              </p>
              <ul class="space-y-1.5">
                @for (dv of draft().deactivated; track dv.id) {
                  <li class="flex items-center gap-3 text-sm">
                    <span class="text-gray-700">{{ dv.presentationName }}</span>
                    <span class="text-gray-400">$ {{ dv.price | number: '1.0-0' }}</span>
                    <app-button
                      variant="ghost"
                      size="sm"
                      [disabled]="service.isSubmitting()"
                      (clicked)="restoreVariant(dv)"
                      >Restaurar</app-button
                    >
                  </li>
                }
              </ul>
            </div>
          }
        </section>

        <!-- ===== Acciones ===== -->
        <div class="flex justify-end gap-3 pb-2">
          <app-button variant="secondary" (clicked)="cancel()">Cancelar</app-button>
          <app-button
            variant="primary"
            icon="check"
            [loading]="service.isSubmitting()"
            [disabled]="!canSave() || uploading()"
            (clicked)="save()"
            >Guardar producto</app-button
          >
        </div>
      }
    </div>
  `,
})
export class ProductFormComponent implements OnInit, OnDestroy {
  readonly service = inject(ProductService);
  readonly categoryService = inject(CategoryService);
  readonly inventoryService = inject(InventoryService);
  readonly presentationService = inject(PresentationService);
  private readonly optionGroupService = inject(OptionGroupService);
  private readonly unitMeasureService = inject(UnitMeasureService);
  private readonly confirm = inject(ConfirmService);
  private readonly planSummaryService = inject(PlanSummaryService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  /**
   * spec 064: si el plan del tenant incluye el módulo Inventario. Fail-closed mientras
   * `summary()` no ha cargado (mismo criterio que `PlanSummaryService.includes()`, spec 141)
   * -- más seguro que dejar activar el switch y toparse con un 403 del backend después.
   */
  readonly inventarioIncluido = computed(() => {
    const summary = this.planSummaryService.summary();
    return summary !== null && summary.modules.inventario && !summary.vencido;
  });

  /**
   * Gobierna la parte de "Sabores a elegir" que sí es de inventario (cantidad de consumo,
   * detalle de insumo) -- el selector de grupo y min/max quedan siempre editables (spec
   * 064, FR-006: restructura el `@if` único que antes ocultaba también eso). Combina el
   * switch del producto (spec 027) con el acceso por plan (spec 064, US5): sin el módulo,
   * ni siquiera un producto con el switch encendido puede mostrar estos campos.
   */
  readonly sectionsEnabled = computed(
    () => this.draft().tracks_inventory && this.inventarioIncluido(),
  );

  private lidCounter = 0;

  readonly loading = signal(false);
  readonly uploading = signal(false);
  readonly productActive = signal(true);
  /** Imagen elegida pero aún NO subida (se sube al guardar para evitar huérfanos). */
  readonly pendingImage = signal<File | null>(null);
  /** Preview local (`URL.createObjectURL`) de la imagen pendiente. */
  readonly previewUrl = signal<string | null>(null);
  readonly activeLocalId = signal('');
  readonly draft = signal<ProductDraft>(this.emptyDraft());
  /**
   * Desgloses abiertos, por `${variantLocalId}:${índice}`. La clave lleva la variante
   * porque el mismo grupo puede estar en varios tamaños con cantidades distintas, y
   * son desgloses distintos.
   */
  private readonly openGroups = signal<ReadonlySet<string>>(new Set());

  /** spec 129: el picker de "Adiciones disponibles" se usa en modo "agregar" -- su
   *  valor se fuerza de vuelta a `''` tras cada elección (en `addTopping`), para que
   *  quede listo para agregar la siguiente sin reflejar una selección fija. */
  readonly toppingPickerValue = signal('');

  readonly activeVariant = computed(
    () => this.draft().variants.find((v) => v.localId === this.activeLocalId()) ?? null,
  );

  /**
   * `allItems()` (una sola página de 100) combinada con los insumos resueltos por id
   * (spec 102, `InventoryService.resolveMissingItems()`) porque el Administrador los eligió
   * por búsqueda durante esta sesión y quedaron fuera de esa página. Así, cualquier insumo
   * elegido muestra su nombre real sin importar cuántos insumos tenga el tenant.
   */
  private readonly combinedInventoryItems = computed(() => {
    const extra = this.inventoryService.resolvedExtraItems();
    if (extra.length === 0) return this.inventoryService.allItems();
    const known = new Set(this.inventoryService.allItems().map((i) => i.id));
    return [...this.inventoryService.allItems(), ...extra.filter((i) => !known.has(i.id))];
  });

  private readonly unitLookup = computed(() =>
    buildUnitLookup(this.combinedInventoryItems(), this.unitMeasureService.unitMeasures()),
  );

  /**
   * Nombre/unidad de cada insumo de receta ya guardado, denormalizados directamente en el
   * detalle del producto (spec 105, research.md -- mismo patrón que `category_name`/
   * `presentationName`): resguardo para pintar una línea de receta ya guardada sin ninguna
   * resolución por id, sin importar cuántos insumos tenga el tenant ni si ese insumo está en
   * `allItems()`/`resolvedExtraItems()`.
   */
  private readonly recipeItemLookup = computed(() => {
    const map = new Map<string, { name: string; unitMeasureId?: string }>();
    for (const v of this.draft().variants) {
      for (const line of v.recipe) {
        if (line.inventory_item_id && line.inventory_item_name) {
          map.set(line.inventory_item_id, {
            name: line.inventory_item_name,
            unitMeasureId: line.unit_measure_id,
          });
        }
      }
    }
    return map;
  });

  /**
   * Opciones para el select con buscador de insumos de la receta: `combinedInventoryItems()`
   * (insumos elegidos por búsqueda en esta sesión) más un resguardo por cada insumo de receta
   * ya guardado que no esté ahí (spec 105, Decisión D1 de `research.md`) -- mismo patrón que
   * `categoryOptions()`.
   */
  readonly inventoryOptions = computed(() => {
    const options = this.combinedInventoryItems().map((i) => ({ id: i.id, label: i.name }));
    const known = new Set(options.map((o) => o.id));
    for (const [id, info] of this.recipeItemLookup()) {
      if (!known.has(id)) options.push({ id, label: info.name });
    }
    return options;
  });

  /**
   * Búsqueda remota del picker de "Insumos fijos" (spec 098): a diferencia de
   * `inventoryOptions` (acotado a `allItems()`, una sola página de 100), esto busca en
   * el servidor con el texto escrito, así que un insumo fuera de esa página sigue
   * siendo encontrable.
   */
  readonly searchInventoryItems = (query: string): Promise<{ id: string; label: string }[]> =>
    this.inventoryService
      .searchActiveItems(query)
      .then((items) => items.map((i) => ({ id: i.id, label: i.name })));

  /**
   * Registra el insumo recién elegido por búsqueda (spec 105, Decisión D1 de
   * `research.md`): `app-searchable-select` solo entrega `{id, label}`, sin el
   * `InventoryItem` completo (unidad de medida, stock), así que se resuelve por id -- igual
   * que cualquier insumo ya guardado que quedó fuera de `allItems()` (spec 102) -- en vez de
   * duplicar esa información en el resultado de búsqueda.
   */
  onInventoryItemPicked(opt: { id: string; label: string }): void {
    void this.inventoryService.resolveMissingItems([opt.id]);
  }

  /**
   * Opciones del selector de categoría (spec 102, D3/D4): el catálogo cargado
   * (`allCategories()`, hasta 100), más un resguardo para no perder de vista la categoría ya
   * elegida del producto si quedó fuera de esa página — usando `category_name`, ya
   * denormalizado en el draft (mismo patrón que `presentationOptionsFor` ya usa para la
   * presentación de cada tamaño).
   */
  readonly categoryOptions = computed(() => {
    const options = this.categoryService.allCategories().map((c) => ({ id: c.id, label: c.name }));
    const id = this.draft().category_id;
    if (id && !options.some((o) => o.id === id)) {
      options.push({ id, label: this.draft().category_name || '' });
    }
    return options;
  });

  /**
   * Búsqueda remota del picker de Categoría (spec 102, D3): mismo patrón que
   * `searchInventoryItems`, para que una categoría fuera de `allCategories()` (100) siga
   * siendo encontrable escribiendo su nombre.
   */
  readonly searchCategories = (query: string): Promise<{ id: string; label: string }[]> =>
    this.categoryService
      .searchActiveCategories(query)
      .then((items) => items.map((c) => ({ id: c.id, label: c.name })));

  /**
   * Fija el nombre real de la categoría recién elegida por búsqueda (spec 105, Decisión D1
   * de `research.md`): el resultado de búsqueda ya trae el nombre, así que no hace falta
   * ninguna petición adicional para mostrarlo de inmediato.
   */
  onCategoryPicked(opt: { id: string; label: string }): void {
    this.draft.update((d) => ({ ...d, category_name: opt.label }));
  }

  /**
   * Grupos elegibles en una fila: los activos, menos los que ya usa **esta misma
   * presentación** (salvo el de la propia fila, que debe seguir seleccionable).
   */
  /**
   * Opciones del selector de presentación de una fila (spec 084, A-79): las activas que
   * ninguna **otra** fila del producto ya eligió (sin la columna «Nombre», el selector es la
   * única pista visual de un duplicado; el 409 del backend queda de respaldo), más la que esta
   * fila ya tenga aunque se haya desactivado después o aún no esté cargado el catálogo.
   */
  presentationOptionsFor(v: VariantDraft): { id: string; name: string }[] {
    const takenByOthers = new Set(
      this.draft()
        .variants.filter((o) => o.localId !== v.localId && o.presentationId)
        .map((o) => o.presentationId as string),
    );
    const options: { id: string; name: string }[] = this.presentationService
      .allPresentations()
      .filter((p) => (p.active && !takenByOthers.has(p.id)) || p.id === v.presentationId)
      .map((p) => ({ id: p.id, name: p.name }));
    if (v.presentationId && !options.some((o) => o.id === v.presentationId)) {
      options.push({ id: v.presentationId, name: v.presentationName });
    }
    return options.sort((a, b) => a.name.localeCompare(b.name));
  }

  /**
   * Igual que `presentationOptionsFor()` pero en la forma `{id, label}` que espera
   * `app-searchable-select` (spec 102, D3) — sin duplicar la lógica de exclusión/resguardo.
   */
  presentationSelectOptionsFor(v: VariantDraft): { id: string; label: string }[] {
    return this.presentationOptionsFor(v).map((p) => ({ id: p.id, label: p.name }));
  }

  /**
   * Búsqueda remota del picker de Presentación de una fila (spec 102, D3): mismo patrón que
   * `searchInventoryItems`/`searchCategories`.
   */
  readonly searchPresentations = (query: string): Promise<{ id: string; label: string }[]> =>
    this.presentationService
      .searchActivePresentations(query)
      .then((items) => items.map((p) => ({ id: p.id, label: p.name })));

  /**
   * Catálogo de presentaciones activas resuelto de forma perezosa (spec 105, Decisión D2 de
   * `research.md`), para los dos cálculos que antes dependían de la precarga completa ya
   * eliminada (FR-002): `hasFreePresentations` y la preselección de Grande/Mediana/Pequeña de
   * `toggleHasSizes()`. `null` mientras no se ha pedido todavía o la petición está en curso.
   */
  private readonly activePresentationsCatalog = signal<{ id: string; name: string }[] | null>(null);
  private activePresentationsRequested = false;

  /**
   * Cuántas presentaciones activas quedan sin usar en el producto (para el aviso de lista
   * vacía). Ya no depende de `presentationService.allPresentations()` (precarga eliminada,
   * FR-002): dispara, de forma perezosa (no en `ngOnInit()`), una única búsqueda puntual vía
   * `searchActivePresentations('')` -- el mismo endpoint de búsqueda que ya se mantiene
   * vigente para el selector -- y cachea el resultado mientras el formulario está abierto.
   * Mientras la petición está en curso devuelve `true` (optimista: evita mostrar "no hay más
   * presentaciones" sin saberlo con certeza).
   */
  readonly hasFreePresentations = computed(() => {
    const catalog = this.activePresentationsCatalog();
    if (catalog === null) {
      this.loadActivePresentationsCatalog();
      return true;
    }
    const used = new Set(this.draft().variants.map((v) => v.presentationId));
    return catalog.some((p) => !used.has(p.id));
  });

  private loadActivePresentationsCatalog(): void {
    if (this.activePresentationsRequested) return;
    this.activePresentationsRequested = true;
    void this.presentationService.searchActivePresentations('').then((results) => {
      this.activePresentationsCatalog.set(results);
    });
  }

  /** Filas de tamaño que aún no eligieron presentación (bloquean el guardado). */
  isPresentationMissing(v: VariantDraft): boolean {
    return this.draft().hasSizes && !v.presentationId;
  }

  /**
   * Asocia la presentación de una fila (spec 084, A-79) -- solo el id; el nombre llega por
   * `onPresentationPicked` (spec 105, Decisión D1 de `research.md`), disparado por el mismo
   * clic de selección, en vez de buscarlo en `presentationService.allPresentations()` (ya
   * sin datos tras quitar la precarga, FR-002).
   */
  setVariantPresentation(localId: string, presentationId: string | null): void {
    this.draft.update((d) => ({
      ...d,
      variants: d.variants.map((v) =>
        v.localId === localId ? { ...v, presentationId, presentationName: '' } : v,
      ),
    }));
  }

  /**
   * Fija el nombre real de la presentación recién elegida por búsqueda en una fila (spec
   * 105, Decisión D1): el resultado de búsqueda ya trae el nombre, así que no hace falta
   * ninguna petición adicional para mostrarlo de inmediato.
   */
  onPresentationPicked(localId: string, opt: { id: string; label: string }): void {
    this.draft.update((d) => ({
      ...d,
      variants: d.variants.map((v) =>
        v.localId === localId ? { ...v, presentationName: opt.label } : v,
      ),
    }));
  }

  /** spec 099 (FR-010): ayuda del campo "Nombre (opcional)" de una fila. */
  variantNamePlaceholder(v: VariantDraft): string {
    return v.presentationName
      ? `Se mostrará: ${v.presentationName}`
      : 'Se mostrará la presentación';
  }

  /**
   * spec 099 (FR-007/FR-008): mensaje de error del nombre propio -- longitud o nombre
   * duplicado dentro del producto (insensible a mayúsculas, sobre la etiqueta que
   * resultaría, no sobre el texto crudo) -- o `null` si todas las filas están bien.
   */
  readonly variantNameError = computed<string | null>(() => {
    const variants = this.draft().variants;
    const normalizados: string[] = [];
    for (const v of variants) {
      const resultado = normalizeVariantName(v.name ?? '');
      if ('error' in resultado) return resultado.error;
      normalizados.push(resultado.value);
    }
    const vistos = new Set<string>();
    for (let i = 0; i < variants.length; i++) {
      const etiqueta = (normalizados[i] || variants[i].presentationName || '').toLowerCase();
      if (!etiqueta) continue;
      if (vistos.has(etiqueta)) {
        return 'Ya existe un tamaño con ese nombre en este producto';
      }
      vistos.add(etiqueta);
    }
    return null;
  });

  groupOptionsFor(localId: string, index: number) {
    const variant = this.draft().variants.find((v) => v.localId === localId);
    const usados = new Set(
      (variant?.optionGroups ?? []).filter((_, i) => i !== index).map((g) => g.option_group_id),
    );
    return this.optionGroupService
      .groups()
      .filter((g) => g.active && !usados.has(g.id))
      .map((g) => ({ id: g.id, label: g.name }));
  }

  readonly canSave = computed(() => {
    const d = this.draft();
    return (
      d.name.trim().length > 0 &&
      !!d.category_id &&
      d.variants.length > 0 &&
      d.variants.every((v) => Number(v.price) >= 0) &&
      // Con tamaños, cada fila necesita presentación: es lo que la nombra (spec 084, A-79).
      // Sin tamaños, la única variante va con `null` y el backend usa «Presentación única».
      (!d.hasSizes || d.variants.every((v) => !!v.presentationId)) &&
      // Una fila sin grupo o con min/max incoherentes la rechaza el backend con 422;
      // mejor bloquear el botón que perder el guardado a medias.
      d.variants.every((v) => v.optionGroups.every((g) => !this.groupError(g))) &&
      // spec 099 (FR-007/FR-008): nombre propio dentro del límite y sin duplicados.
      !this.variantNameError()
    );
  });

  /** Mensaje de configuración inválida de una fila, o null si está bien. */
  groupError(g: VariantOptionGroupDraft): string | null {
    if (!g.option_group_id) return 'Elige un grupo.';
    if (Number(g.min_select) < 0) return 'El mínimo no puede ser negativo.';
    if (Number(g.max_select) < 1) return 'El máximo debe ser al menos 1.';
    if (Number(g.max_select) < Number(g.min_select)) {
      return 'El máximo no puede ser menor que el mínimo.';
    }
    const disponibles = this.groupOptions(g.option_group_id).filter((o) => o.active).length;
    if (Number(g.min_select) > disponibles) {
      return `Este grupo solo tiene ${disponibles} opción(es) activa(s): el cliente no podría elegir ${g.min_select}.`;
    }
    return null;
  }

  /** Unidad de lo que descuenta un grupo, si todas sus opciones la comparten. */
  groupUnit(g: VariantOptionGroupDraft): string {
    if (!g.option_group_id) return '';
    const units = new Set(
      this.groupOptions(g.option_group_id)
        .filter((o) => o.inventory_item_id)
        .map((o) => this.unitAbbr(o.inventory_item_id)),
    );
    return units.size === 1 ? [...units][0] : '';
  }

  /**
   * Lo que se descontará por venta, escrito entero: `2 sabores × 120 g = 240 g`.
   *
   * Es el guardarraíl contra el dedazo. Un 6000 tecleado en vez de 60 se ve raro en un
   * campo suelto, pero salta a la vista cuando el total dice "12000 g por venta".
   * Solo se muestra si el número es determinista (`min = max`).
   */
  groupTotalHint(g: VariantOptionGroupDraft): string | null {
    if (!g.option_group_id) return null;
    const n = Number(g.min_select) || 0;
    if (n <= 0 || n !== Number(g.max_select)) return null;

    const delTamano = Number(g.quantity_per_option) || 0;
    // Sin cantidad propia del tamaño manda la de la opción, que puede variar entre
    // opciones; entonces no hay un total único que mostrar.
    if (delTamano <= 0) return null;

    const unidad = this.groupUnit(g);
    const total = formatQuantity(delTamano * n);
    const cada = formatQuantity(delTamano);
    const u = unidad ? ` ${unidad}` : '';
    return n === 1 ? `= ${total}${u} por venta` : `${n} × ${cada}${u} = ${total}${u} por venta`;
  }

  /**
   * Avisos que no impiden guardar pero casi siempre son un error de captura.
   * Se devuelven todos para no ir descubriéndolos de uno en uno.
   */
  groupWarnings(g: VariantOptionGroupDraft): string[] {
    if (!g.option_group_id) return [];
    const avisos: string[] = [];
    const options = this.groupOptions(g.option_group_id).filter((o) => o.active);
    const delTamano = Number(g.quantity_per_option) || 0;

    // (a) El fallo simétrico del doble descuento, y más silencioso: vender sin mover
    // stock. Ocurre si ni el tamaño ni las opciones ponen cantidad.
    if (delTamano <= 0) {
      const conPropia = options.filter((o) => o.inventory_item_id && Number(o.item_quantity) > 0);
      if (conPropia.length === 0) {
        avisos.push(
          'Nadie define cuánto descontar: elegir aquí no moverá el inventario. ' +
            'Pon una cantidad por sabor.',
        );
      } else if (conPropia.length < options.length) {
        avisos.push(
          `Solo ${conPropia.length} de ${options.length} opciones traen cantidad propia; ` +
            'el resto no descontará nada.',
        );
      }
    }

    // (b) Dedazo de magnitud: pedir más de lo que hay en la despensa entera.
    if (delTamano > 0) {
      // Spec 105: `combinedInventoryItems()` (allItems() + resolvedExtraItems(), ya resuelto
      // reactivamente por el efecto del constructor), no solo `allItems()` -- un insumo fuera
      // de la primera página de 100 (o, sin precarga, cualquiera) sigue trayendo su stock.
      const stocks = options
        .map((o) => this.combinedInventoryItems().find((i) => i.id === o.inventory_item_id))
        .filter((i): i is NonNullable<typeof i> => !!i)
        .map((i) => Number(i.current_stock));
      const mayor = stocks.length ? Math.max(...stocks) : 0;
      if (stocks.length > 0 && delTamano > mayor) {
        const u = this.groupUnit(g);
        avisos.push(
          `${formatQuantity(delTamano)}${u ? ` ${u}` : ''} supera el stock de todos los ` +
            `sabores (el mayor tiene ${formatQuantity(mayor)}${u ? ` ${u}` : ''}). ` +
            '¿Es la cantidad correcta?',
        );
      }
    }

    return avisos;
  }

  /**
   * Qué descontaría cada opción del grupo si el cliente la elige.
   *
   * Es la respuesta a "¿sobre qué insumo estoy aplicando este grupo?": el insumo vive
   * en cada opción (otro módulo) y la cantidad aquí, así que sin este cruce la fila no
   * dice de dónde sale el stock.
   *
   * La cantidad replica `plan_line_consumption` del backend:
   * `quantity_per_option` si el tamaño la define, y si no la de la opción. **Nunca se
   * suman**, y la tabla lo dice fila por fila: sin eso, ver un "80 g" configurado en el
   * sabor invita a pensar que se acumula con el del tamaño.
   */
  groupBreakdown(g: VariantOptionGroupDraft): SlotBreakdown {
    const empty: SlotBreakdown = { rows: [], summary: '', missing: 0 };
    if (!g.option_group_id) return empty;

    // Solo activas: una opción desactivada no se puede elegir, así que no descuenta.
    const options = this.groupOptions(g.option_group_id).filter((o) => o.active);
    if (options.length === 0) return { ...empty, summary: 'este grupo no tiene opciones activas.' };

    const lookup = this.unitLookup();
    const delTamano = Number(g.quantity_per_option) || 0;
    const mandaElTamano = delTamano > 0;

    const rows: SlotBreakdownRow[] = options.map((o) => {
      const propia = Number(o.item_quantity) || 0;
      // La misma regla que el backend: manda el tamaño y, si no la define, la opción.
      const efectiva = mandaElTamano ? delTamano : propia;
      const unit = lookup.abbrOf(o.inventory_item_id);
      return {
        optionId: o.id,
        optionName: o.name,
        itemName: lookup.nameOf(o.inventory_item_id),
        amount:
          efectiva > 0 ? `${formatQuantity(efectiva)}${unit ? ` ${unit}` : ''}` : 'no descuenta',
        // Se explica solo cuando hay un valor propio en juego: o se está ignorando
        // (para que nadie lo cuente dos veces) o es el que manda.
        extra:
          propia > 0
            ? mandaElTamano
              ? `reemplaza los ${formatQuantity(propia)} del sabor`
              : 'viene del sabor, no del tamaño'
            : '',
      };
    });

    // Las problemáticas primero: son las que hay que ir a arreglar.
    rows.sort((a, b) => Number(!!a.itemName) - Number(!!b.itemName));

    const named = rows.filter((r) => r.itemName).map((r) => r.itemName);
    const shown = named.slice(0, 2).join(', ');
    const rest = named.length - 2;
    const summary = named.length
      ? rest > 0
        ? `${shown} y ${rest} más`
        : shown
      : 'ningún insumo — este grupo no descuenta nada.';

    return { rows, summary, missing: rows.length - named.length };
  }

  isGroupOpen(localId: string, index: number): boolean {
    return this.openGroups().has(`${localId}:${index}`);
  }

  toggleGroupDetail(localId: string, index: number): void {
    const key = `${localId}:${index}`;
    this.openGroups.update((open) => {
      const next = new Set(open);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  }

  private groupOptions(groupId: string | null) {
    if (!groupId) return [];
    return this.optionGroupService.groups().find((g) => g.id === groupId)?.options ?? [];
  }

  /** Igual que `group_discounts` del backend: manda la cantidad del tamaño, y si no
   *  la define, alguna opción activa con insumo propio y cantidad mayor a cero. */
  private groupHasConsumption(g: VariantOptionGroupDraft): boolean {
    if (!g.option_group_id) return false;
    if (Number(g.quantity_per_option) > 0) return true;
    return this.groupOptions(g.option_group_id).some(
      (o) => o.active && o.inventory_item_id && Number(o.item_quantity) > 0,
    );
  }

  /**
   * FR-013: con el switch activado, si ninguna presentación tiene receta fija ni
   * grupo que realmente descuente, el producto no podrá venderse (spec 003,
   * RN-CAT-34) — se avisa de inmediato en el formulario en vez de esperar a que un
   * cajero lo descubra al intentar vender.
   */
  readonly showsInventoryWarning = computed(() => {
    const d = this.draft();
    if (!d.tracks_inventory) return false;
    return d.variants.every(
      (v) => v.recipe.length === 0 && v.optionGroups.every((g) => !this.groupHasConsumption(g)),
    );
  });

  /** `true` en cuanto se pidió (o se descartó por tenerlas ya) la lista de unidades de medida. */
  private unitMeasuresRequested = false;

  constructor() {
    // Spec 141 (FR-014): `/unit-measures` es del módulo Inventario. Sin él el formulario carga igual, sin
    // esa petición. Si el resumen del plan llega después de `ngOnInit` (recarga directa), la carga sale
    // en cuanto llega — una sola vez (`unitMeasuresRequested`).
    effect(() => {
      if (this.planSummaryService.includes('inventario')) {
        untracked(() => void this.ensureUnitMeasures());
      }
    });
  }

  private ensureUnitMeasures(): Promise<void> | null {
    if (this.unitMeasuresRequested || !this.planSummaryService.includes('inventario')) return null;
    this.unitMeasuresRequested = true;
    return this.unitMeasureService.unitMeasures().length === 0
      ? this.unitMeasureService.loadUnitMeasures()
      : null;
  }

  async ngOnInit(): Promise<void> {
    this.loading.set(true);
    // Spec 105 (FR-001/FR-002): ya no se precarga el catálogo completo de categorías,
    // insumos ni presentaciones -- `app-searchable-select` (spec 102) resuelve sus
    // opciones de forma reactiva (búsqueda remota al escribir), así que no necesita que
    // ningún catálogo completo exista de antemano. Unidades y grupos de opciones siguen
    // precargándose: fuera del alcance de esta corrección (FR-001/FR-002 solo cubren los
    // tres selectores de categoría, insumos y presentación).
    await Promise.all([
      this.ensureUnitMeasures(),
      this.optionGroupService.groups().length === 0 ? this.optionGroupService.loadGroups() : null,
    ]);

    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      const draft = await this.service.getProductDraft(id);
      if (!draft) {
        this.loading.set(false);
        this.router.navigate(['/dashboard/products']);
        return;
      }
      this.draft.set(draft);
      this.productActive.set(draft.active);
      this.activeLocalId.set(draft.variants[0]?.localId ?? '');
      // Spec 105 (research.md): el nombre/unidad de cada insumo de receta ya guardado
      // viaja denormalizado en el propio detalle del producto (`recipeItemLookup()`),
      // igual que `category_name`/`presentationName` -- ya no hace falta resolverlos por
      // id contra `GET /inventory/items/{id}` al abrir el formulario.
    } else {
      const d = this.emptyDraft();
      this.draft.set(d);
      this.activeLocalId.set(d.variants[0].localId);
    }
    this.loading.set(false);
  }

  private emptyDraft(): ProductDraft {
    return {
      id: null,
      name: '',
      category_id: '',
      description: '',
      preparation_type: 'prepared',
      image_url: '',
      image_url_base: null,
      active: true,
      hasSizes: false,
      tracks_inventory: false,
      is_topping: false,
      visible_en_qr: true,
      topping_ids: [],
      toppingNames: {},
      variants: [this.newVariant()],
      deactivated: [],
    };
  }

  private newVariant(price = 0, presentation?: { id: string; name: string } | null): VariantDraft {
    return {
      id: null,
      localId: this.nextLid(),
      price,
      presentationId: presentation?.id ?? null,
      presentationName: presentation?.name ?? '',
      name: '',
      recipe: [],
      optionGroups: [],
    };
  }

  private nextLid(): string {
    return 'l' + ++this.lidCounter;
  }

  setField<K extends keyof ProductDraft>(field: K, value: string): void {
    this.draft.update((d) => ({ ...d, [field]: value as ProductDraft[K] }));
  }

  /**
   * Sólo prepara la imagen (preview local); NO la sube. La subida ocurre en
   * `save()`, de modo que si el usuario cancela o se sale, no queda un objeto
   * huérfano en R2.
   */
  onImageSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // permite reelegir el mismo archivo
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      this.service.otherError.set('El archivo debe ser una imagen.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      this.service.otherError.set('La imagen supera el máximo de 5 MB.');
      return;
    }
    this.service.otherError.set(null);
    this.revokePreview();
    this.pendingImage.set(file);
    this.previewUrl.set(URL.createObjectURL(file));
  }

  clearPendingImage(): void {
    this.revokePreview();
    this.pendingImage.set(null);
    this.previewUrl.set(null);
  }

  private revokePreview(): void {
    const url = this.previewUrl();
    if (url) URL.revokeObjectURL(url);
  }

  ngOnDestroy(): void {
    this.revokePreview();
  }

  // --- Variantes ---
  toggleHasSizes(): void {
    this.draft.update((d) => {
      if (!d.hasSizes) {
        const base = d.variants[0];
        // La variante única de un producto sin tamaños se llama «Presentación única»: al
        // pasar a tener tamaños esa presentación ya no aplica y hay que elegir una real.
        const baseKeeps =
          !!base.presentationId && base.presentationName !== DEFAULT_PRESENTATION_NAME;
        const taken = new Set<string>(baseKeeps ? [base.presentationId as string] : []);
        // Los tamaños nuevos heredan también los grupos, no solo los insumos: si no,
        // habría que volver a elegirlos uno por uno en cada tamaño. Se preseleccionan las
        // presentaciones típicas si el catálogo las tiene (antes se sembraban por nombre).
        // Spec 105: ya no lee `presentationService.allPresentations()` (precarga eliminada,
        // FR-002) -- usa el mismo catálogo perezoso de `hasFreePresentations` (Decisión D2).
        // Si la petición todavía está en curso la primera vez que se activa el switch, esta
        // preselección puede no encontrar nada esa vez (se puede elegir a mano); no bloquea
        // nada, solo deja de adelantar un valor por defecto.
        if (this.activePresentationsCatalog() === null) this.loadActivePresentationsCatalog();
        const pick = (...names: string[]) => {
          const found = (this.activePresentationsCatalog() ?? []).find(
            (p) => !taken.has(p.id) && names.includes(p.name.trim().toLowerCase()),
          );
          if (found) taken.add(found.id);
          return found ? { id: found.id, name: found.name } : null;
        };
        const copy = (presentation: { id: string; name: string } | null): VariantDraft => ({
          ...this.newVariant(base.price, presentation),
          recipe: base.recipe.map((r) => ({ ...r })),
          optionGroups: base.optionGroups.map((g) => ({ ...g })),
        });
        const first = baseKeeps ? base : { ...base, ...this.presentationFields(pick('grande')) };
        const variants = [
          first,
          copy(pick('mediana', 'mediano')),
          copy(pick('pequeña', 'pequeño', 'pequena', 'pequeno')),
        ];
        this.activeLocalId.set(variants[0].localId);
        return { ...d, hasSizes: true, variants };
      }
      // Sin tamaños: se conserva la primera fila y pasa a «Presentación única» (el backend
      // la resuelve cuando `presentation_id` va nulo).
      const only = {
        ...d.variants[0],
        presentationId: null,
        presentationName: DEFAULT_PRESENTATION_NAME,
      };
      this.activeLocalId.set(only.localId);
      return { ...d, hasSizes: false, variants: [only] };
    });
  }

  /** Nombre a mostrar de una fila: el de su presentación, o «este tamaño» si aún no eligió. */
  variantLabel(v: VariantDraft): string {
    return v.presentationName || 'este tamaño';
  }

  /** Botón "Inventario" de la tabla de tamaños: cambia el tamaño activo y lleva la
   *  vista a la tarjeta de Inventario, para no obligar a buscarla manualmente. */
  goToInventory(localId: string): void {
    this.activeLocalId.set(localId);
    document
      .getElementById('product-form-inventario')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  private presentationFields(p: { id: string; name: string } | null) {
    return { presentationId: p?.id ?? null, presentationName: p?.name ?? '' };
  }

  /**
   * Prende/apaga si el producto maneja inventario (spec 027). Apagar NO borra los
   * insumos ya guardados en el draft — solo deja de mostrarlos como editables mientras
   * el switch esté apagado (FR-008); se conservan intactos si se reactiva después.
   *
   * Apagarlo cuando el producto ya tiene insumos configurados en alguna presentación
   * pide confirmación explícita primero (FR-014): es la única dirección arriesgada,
   * porque detiene el descuento de inventario de un producto que hoy sí lo hace.
   * Encenderlo, o apagarlo sobre un producto sin insumos, se aplica directo.
   */
  async toggleTracksInventory(): Promise<void> {
    const d = this.draft();
    if (d.tracks_inventory && this.hasAnyInventoryConfig(d)) {
      const ok = await this.confirm.ask({
        title: 'Desactivar "Maneja inventario"',
        message:
          'Este producto dejará de descontar inventario en cada venta. Los insumos ya ' +
          'configurados no se borran — si vuelves a activarlo, seguirán ahí.',
        confirmText: 'Desactivar',
        tone: 'danger',
      });
      if (!ok) return;
    }
    this.draft.update((cur) => ({ ...cur, tracks_inventory: !cur.tracks_inventory }));
  }

  private hasAnyInventoryConfig(d: ProductDraft): boolean {
    return d.variants.some(
      (v) => v.recipe.length > 0 || v.optionGroups.some((g) => this.groupHasConsumption(g)),
    );
  }

  /** spec 129 (FR-001). Una adición no puede tener sus propias adiciones asociadas
   *  (fuera de alcance) -- activar el switch limpia cualquier `topping_ids` previo. */
  toggleIsTopping(): void {
    this.draft.update((cur) => ({
      ...cur,
      is_topping: !cur.is_topping,
      topping_ids: cur.is_topping ? cur.topping_ids : [],
    }));
  }

  /** spec 129 (FR-010/FR-011). */
  toggleVisibleEnQr(): void {
    this.draft.update((cur) => ({ ...cur, visible_en_qr: !cur.visible_en_qr }));
  }

  /** spec 129 (FR-002): opciones para el select con buscador de "Adiciones
   *  disponibles" -- mismo criterio que `searchInventoryItems`/`searchCategories`. */
  readonly searchToppings = (query: string): Promise<{ id: string; label: string }[]> =>
    this.service
      .searchActiveToppingProducts(query)
      .then((items) => items.map((p) => ({ id: p.id, label: p.name })));

  addTopping(opt: { id: string; label: string }): void {
    this.draft.update((cur) =>
      cur.topping_ids.includes(opt.id)
        ? cur
        : {
            ...cur,
            topping_ids: [...cur.topping_ids, opt.id],
            toppingNames: { ...cur.toppingNames, [opt.id]: opt.label },
          },
    );
    this.toppingPickerValue.set('');
  }

  removeTopping(id: string): void {
    this.draft.update((cur) => ({
      ...cur,
      topping_ids: cur.topping_ids.filter((t) => t !== id),
    }));
  }

  toppingLabel(id: string): string {
    return this.draft().toppingNames[id] ?? 'Adición';
  }

  addVariant(): void {
    // Parte de una copia del tamaño activo: casi siempre se ajusta el precio y las
    // cantidades, no se empieza de cero.
    const base = this.activeVariant();
    const nv: VariantDraft = {
      ...this.newVariant(base?.price ?? 0),
      recipe: (base?.recipe ?? []).map((r) => ({ ...r })),
      optionGroups: (base?.optionGroups ?? []).map((g) => ({ ...g })),
    };
    this.draft.update((d) => ({ ...d, variants: [...d.variants, nv] }));
    this.activeLocalId.set(nv.localId);
  }

  /** Propaga insumos y grupos del tamaño activo al resto (los precios no se tocan). */
  async copyConfigToOthers(localId: string): Promise<void> {
    const source = this.draft().variants.find((v) => v.localId === localId);
    if (!source) return;
    const otros = this.draft().variants.filter((v) => v.localId !== localId);
    if (otros.length === 0) return;
    const ok = await this.confirm.ask({
      title: 'Copiar insumos y sabores',
      message:
        `Se reemplazarán los insumos y los sabores de ${otros.map((v) => this.variantLabel(v)).join(', ')} ` +
        `por los de «${this.variantLabel(source)}». Los precios no cambian.`,
      confirmText: 'Copiar',
    });
    if (!ok) return;
    this.draft.update((d) => ({
      ...d,
      variants: d.variants.map((v) =>
        v.localId === localId
          ? v
          : {
              ...v,
              recipe: source.recipe.map((r) => ({ ...r })),
              optionGroups: source.optionGroups.map((g) => ({ ...g })),
            },
      ),
    }));
  }

  /**
   * Devuelve una presentación desactivada a la carta y la trae al draft con su id real, su
   * receta y sus grupos — así el guardado la actualiza (reactivándola) en vez de intentar
   * crearla otra vez, que es justo el choque que la constraint de nombre rechaza.
   *
   * Spec 043 (research.md Decisión 4): a diferencia de antes, esto ya NO dispara ninguna
   * petición de red por sí solo — solo mueve la presentación dentro del draft en memoria. La
   * reactivación se persiste recién en el siguiente guardado consolidado, junto con el resto de
   * los cambios (igual que agregar cualquier otra presentación nueva).
   */
  async restoreVariant(dv: DeactivatedVariant): Promise<void> {
    const enUso = this.draft().variants.some((v) => v.presentationId === dv.presentationId);
    if (enUso) {
      this.service.otherError.set(
        `Ya tienes un tamaño «${dv.presentationName}». Cámbiale la presentación o quítalo antes de restaurar este.`,
      );
      return;
    }

    const [recipe, optionGroups] = await Promise.all([
      this.service.getVariantRecipe(dv.id),
      this.service.getVariantOptionGroups(dv.id),
    ]);
    const restored: VariantDraft = {
      id: dv.id,
      localId: dv.id,
      price: dv.price,
      presentationId: dv.presentationId,
      presentationName: dv.presentationName,
      recipe,
      optionGroups,
    };
    this.draft.update((d) => {
      const variants = [...d.variants, restored];
      return {
        ...d,
        variants,
        hasSizes: d.hasSizes || variants.length > 1,
        deactivated: d.deactivated.filter((x) => x.id !== dv.id),
      };
    });
    this.activeLocalId.set(restored.localId);
  }

  /**
   * Reordena `draft().variants` al soltar (spec 042, FR-001/FR-003). Puramente local:
   * no dispara ninguna llamada al backend — el nuevo orden se persiste recién al
   * guardar el producto (`ProductService.saveExistingProduct`), igual que el resto de
   * los cambios en memoria de este formulario.
   */
  onVariantDrop(event: CdkDragDrop<VariantDraft[]>): void {
    if (event.previousIndex === event.currentIndex) return;
    this.draft.update((d) => {
      const variants = [...d.variants];
      moveItemInArray(variants, event.previousIndex, event.currentIndex);
      return { ...d, variants };
    });
  }

  /**
   * Quita una fila de tamaño. Si ya tenía insumos fijos o sabores a elegir configurados
   * (en memoria, aún sin guardar), pide confirmación primero -- a diferencia de una fila
   * recién agregada sin nada que perder, esto descarta configuración real sin forma de
   * deshacerlo salvo cancelando el formulario entero.
   */
  async removeVariant(localId: string): Promise<void> {
    const target = this.draft().variants.find((v) => v.localId === localId);
    if (!target) return;
    if (target.recipe.length > 0 || target.optionGroups.length > 0) {
      const ok = await this.confirm.ask({
        title: 'Eliminar tamaño',
        message:
          `Se perderán los insumos y sabores configurados para «${this.variantLabel(target)}». ` +
          'Esto no se puede deshacer una vez guardes el producto.',
        confirmText: 'Eliminar',
        tone: 'danger',
      });
      if (!ok) return;
    }
    this.draft.update((d) => {
      if (d.variants.length <= 1) return d;
      const variants = d.variants.filter((v) => v.localId !== localId);
      if (this.activeLocalId() === localId) this.activeLocalId.set(variants[0].localId);
      return { ...d, variants };
    });
  }

  setVariantField(localId: string, field: 'name' | 'price', value: string | number | null): void {
    this.draft.update((d) => ({
      ...d,
      variants: d.variants.map((v) => (v.localId === localId ? { ...v, [field]: value } : v)),
    }));
  }

  // --- Insumos fijos ---
  addRecipeLine(localId: string): void {
    const line: RecipeLineDraft = {
      inventory_item_id: this.inventoryService.allItems()[0]?.id ?? null,
      quantity: 1,
    };
    this.draft.update((d) => ({
      ...d,
      variants: d.variants.map((v) =>
        v.localId === localId ? { ...v, recipe: [...v.recipe, line] } : v,
      ),
    }));
  }

  removeRecipeLine(localId: string, index: number): void {
    this.draft.update((d) => ({
      ...d,
      variants: d.variants.map((v) =>
        v.localId === localId ? { ...v, recipe: v.recipe.filter((_, i) => i !== index) } : v,
      ),
    }));
  }

  setRecipeField(
    localId: string,
    index: number,
    field: 'inventory_item_id' | 'quantity',
    value: string | number,
  ): void {
    this.draft.update((d) => ({
      ...d,
      variants: d.variants.map((v) =>
        v.localId === localId
          ? {
              ...v,
              recipe: v.recipe.map((l, i) =>
                i === index
                  ? { ...l, [field]: field === 'quantity' ? value : (value as string) || null }
                  : l,
              ),
            }
          : v,
      ),
    }));
  }

  /**
   * Abreviatura de la unidad de un insumo: `unitLookup()` (insumos elegidos por búsqueda en
   * esta sesión) o, si no está ahí, el `unit_measure_id` denormalizado de la propia línea de
   * receta ya guardada (spec 105, Decisión D1 de `research.md`), resuelto contra las unidades
   * ya precargadas (`unitMeasureService`, fuera del alcance de esta spec).
   */
  unitAbbr(itemId: string | null): string {
    const abbr = this.unitLookup().abbrOf(itemId);
    if (abbr || !itemId) return abbr;
    const unitMeasureId = this.recipeItemLookup().get(itemId)?.unitMeasureId;
    if (!unitMeasureId) return '';
    return (
      this.unitMeasureService.unitMeasures().find((u) => u.id === unitMeasureId)?.abbreviation ?? ''
    );
  }

  // --- Sabores a elegir (grupos de la presentación) ---
  addGroup(localId: string): void {
    // Preselecciona el primer grupo activo que esta presentación no use ya.
    const variant = this.draft().variants.find((v) => v.localId === localId);
    const usados = new Set((variant?.optionGroups ?? []).map((g) => g.option_group_id));
    const candidato = this.optionGroupService.groups().find((g) => g.active && !usados.has(g.id));
    const nuevo: VariantOptionGroupDraft = {
      option_group_id: candidato?.id ?? null,
      name: candidato?.name ?? '',
      // Arranca en "elige exactamente 1": es el caso normal y evita que un grupo
      // opcional pase inadvertido y no descuente nada.
      min_select: 1,
      max_select: 1,
      quantity_per_option: 0,
    };
    this.draft.update((d) => ({
      ...d,
      variants: d.variants.map((v) =>
        v.localId === localId ? { ...v, optionGroups: [...v.optionGroups, nuevo] } : v,
      ),
    }));
  }

  removeGroup(localId: string, index: number): void {
    this.draft.update((d) => ({
      ...d,
      variants: d.variants.map((v) =>
        v.localId === localId
          ? { ...v, optionGroups: v.optionGroups.filter((_, i) => i !== index) }
          : v,
      ),
    }));
  }

  setGroupField(
    localId: string,
    index: number,
    field: 'option_group_id' | 'min_select' | 'max_select' | 'quantity_per_option',
    value: string | number,
  ): void {
    this.draft.update((d) => ({
      ...d,
      variants: d.variants.map((v) =>
        v.localId === localId
          ? {
              ...v,
              optionGroups: v.optionGroups.map((g, i) => {
                if (i !== index) return g;
                if (field !== 'option_group_id') return { ...g, [field]: value };
                const id = (value as string) || null;
                // El nombre se guarda resuelto para poder mostrarlo sin volver a buscar.
                const found = this.optionGroupService.groups().find((x) => x.id === id);
                return { ...g, option_group_id: id, name: found?.name ?? '' };
              }),
            }
          : v,
      ),
    }));
  }

  // --- Acciones ---
  async toggleActive(): Promise<void> {
    const id = this.draft().id;
    if (!id) return;
    const ok = await this.service.toggleActive(id, this.productActive());
    if (ok) this.productActive.update((a) => !a);
  }

  async save(): Promise<void> {
    if (!this.canSave() || this.service.isSubmitting() || this.uploading()) return;

    // Sube la imagen pendiente ahora (una sola vez); si falla, aborta sin guardar.
    const file = this.pendingImage();
    if (file) {
      this.uploading.set(true);
      this.service.otherError.set(null);
      try {
        const url = await this.service.uploadProductImage(file);
        // spec 088: solo cambia `image_url`; `image_url_base` sigue siendo la imagen vigente al
        // abrir el formulario, para que el servicio sepa que la imagen cambió y el backend
        // detecte un formulario desactualizado.
        this.draft.update((d) => ({ ...d, image_url: url }));
        this.clearPendingImage();
      } catch {
        this.service.otherError.set('No se pudo subir la imagen.');
        return;
      } finally {
        this.uploading.set(false);
      }
    }

    const id = await this.service.saveProduct(this.draft());
    if (id) {
      this.router.navigate(['/dashboard/products']);
      return;
    }
    // Si el guardado chocó con una presentación desactivada, hay que ponerle el botón
    // «Restaurar» delante: puede no estar en pantalla si la desactivó otro usuario, o
    // en otra pestaña, después de que se cargara este formulario. Se refresca solo esa
    // lista, no el draft entero, para no perder lo que lleva escrito.
    const conflict = this.service.lastVariantConflict();
    const productId = this.draft().id;
    if (conflict && !conflict.active && productId) {
      const deactivated = await this.service.loadDeactivated(productId);
      this.draft.update((d) => ({ ...d, deactivated }));
    }
  }

  cancel(): void {
    this.router.navigate(['/dashboard/products']);
  }
}
