import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ContentChild,
  EventEmitter,
  Input,
  Output,
  TemplateRef,
} from '@angular/core';
import { TableModule } from 'primeng/table';
import type { TableLazyLoadEvent } from 'primeng/types/table';
import { IconMiComponent } from '../../atoms/icon-mi/icon-mi.component';

export const DEFAULT_PAGE_SIZES = [10, 20, 50, 100];

export interface DataTablePageEvent {
  page: number;
  size: number;
}

/**
 * Tabla reutilizable (HU-013, specs/HU-013/spec.md) que envuelve `p-table` de
 * PrimeNG, igual que `app-button` envuelve `pButton`: estandariza la tarjeta
 * (`bg-white rounded-2xl shadow-sm border`), el spinner de carga inicial, el
 * estado vacío y la paginación `lazy` -- pero NO abstrae columnas/celdas.
 * Cada consumidor sigue proyectando su propio encabezado (`<ng-template
 * #header>`, contenido de `<tr><th>...</th></tr>`) y fila (`<ng-template
 * #body let-row>`, contenido de `<tr><td>...</td></tr>`), tal como lo hacía
 * con el `<table>` nativo -- así se conserva la flexibilidad que ya usan 28
 * páginas (imágenes, badges, switches, acciones con `stopPropagation`,
 * tablas anidadas) sin inventar una API de columnas que no las cubriría.
 *
 * Paginación: en modo `[lazy]="true"` traduce el `onLazyLoad` de PrimeNG
 * (`first`/`rows`) a `(page, size)` vía `(load)`, para que el consumidor siga
 * llamando a su servicio igual que con `app-pagination-bar`
 * (`loadProducts(page, size)`, etc.) -- ningún servicio cambia su firma.
 */
@Component({
  selector: 'app-data-table',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, TableModule, IconMiComponent],
  // `.p-paginator` de PrimeNG centra su contenido por defecto (ver
  // @primeuix/styles/paginator); se fuerza a la derecha en las 28 páginas que
  // usan este organismo, sin importar cuántos controles tenga (reporte,
  // flechas, selector de filas por página).
  styles: [
    `
    :host ::ng-deep .p-paginator {
      justify-content: flex-end;
    }
    `,
  ],
  template: `
    @if (loading && value.length === 0) {
      <div class="flex justify-center py-12">
        <div
          class="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin"
        ></div>
      </div>
    } @else {
      @if (card) {
        <div class="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <div class="overflow-x-auto">
            <ng-container [ngTemplateOutlet]="tableTpl"></ng-container>
          </div>
        </div>
      } @else {
        <div class="overflow-x-auto">
          <ng-container [ngTemplateOutlet]="tableTpl"></ng-container>
        </div>
      }
    }

    <ng-template #tableTpl>
      <p-table
            [value]="value"
            [loading]="loading"
            [lazy]="lazy"
            [totalRecords]="totalRecords"
            [rows]="rows"
            [first]="first"
            [paginator]="lazy && totalRecords > 0"
            [rowsPerPageOptions]="rowsPerPageOptions"
            paginatorDropdownAppendTo="body"
            [currentPageReportTemplate]="currentPageReportTemplate"
            [showCurrentPageReport]="true"
            tableStyleClass="w-full"
            [tableStyle]="tableStyle"
            (onLazyLoad)="onLazyLoad($event)"
          >
            <ng-template #header>
              <ng-container *ngTemplateOutlet="headerTpl ?? null"></ng-container>
            </ng-template>
            <ng-template #body let-row let-rowIndex="rowIndex">
              <ng-container
                *ngTemplateOutlet="bodyTpl ?? null; context: { $implicit: row, rowIndex: rowIndex }"
              ></ng-container>
            </ng-template>
            @if (footerTpl) {
              <ng-template #footer>
                <ng-container *ngTemplateOutlet="footerTpl!"></ng-container>
              </ng-template>
            }
            <ng-template #emptymessage>
              @if (emptyMessageTpl) {
                <ng-container *ngTemplateOutlet="emptyMessageTpl"></ng-container>
              } @else {
                <tr>
                  <td [attr.colspan]="100" class="px-4 py-16">
                    <div class="flex flex-col items-center justify-center text-center">
                      @if (emptyIcon) {
                        <app-mi-icon [name]="emptyIcon" [size]="48" class="mb-4" />
                      }
                      <p class="text-gray-600 font-medium">{{ emptyTitle }}</p>
                      @if (emptySubtitle) {
                        <p class="text-gray-400 text-sm mt-1">{{ emptySubtitle }}</p>
                      }
                      <ng-content select="[emptyAction]"></ng-content>
                    </div>
                  </td>
                </tr>
              }
            </ng-template>
      </p-table>
    </ng-template>
  `,
})
export class DataTableComponent<T = unknown> {
  @Input() value: T[] = [];
  @Input() loading = false;
  /** `false` cuando el consumidor ya envuelve la tabla en su propia tarjeta
   *  (ej. `inventory-page`, que anida filtros + tabla en un mismo
   *  `bg-white rounded-xl border`) -- evita una tarjeta duplicada. */
  @Input() card = true;
  /** Pasa a `[tableStyle]` de `p-table` (ej. `{ 'min-width': '1100px' }` en una
   *  tabla editable con muchas columnas angostas). */
  @Input() tableStyle?: Record<string, string>;

  @Input() lazy = false;
  @Input() totalRecords = 0;
  @Input() rows = 20;
  @Input() first = 0;
  @Input() rowsPerPageOptions: number[] = DEFAULT_PAGE_SIZES;
  @Input() currentPageReportTemplate = '{first}–{last} de {totalRecords} · Página {currentPage} de {totalPages}';

  @Input() emptyIcon?: string;
  @Input() emptyTitle = 'No hay datos';
  @Input() emptySubtitle?: string;

  @Output() readonly load = new EventEmitter<DataTablePageEvent>();

  @ContentChild('header') headerTpl?: TemplateRef<unknown>;
  @ContentChild('body') bodyTpl?: TemplateRef<unknown>;
  @ContentChild('footer') footerTpl?: TemplateRef<unknown>;
  @ContentChild('emptymessage') emptyMessageTpl?: TemplateRef<unknown>;

  onLazyLoad(event: TableLazyLoadEvent): void {
    const size = event.rows ?? this.rows;
    const first = event.first ?? 0;
    const page = Math.floor(first / size) + 1;
    this.load.emit({ page, size });
  }
}
