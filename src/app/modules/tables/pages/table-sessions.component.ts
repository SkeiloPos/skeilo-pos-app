import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Card } from 'primeng/card';
import { IconField } from 'primeng/iconfield';
import { InputIcon } from 'primeng/inputicon';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { SelectButton } from 'primeng/selectbutton';
import { PosTerminalStore } from '../services/pos-terminal.store';
import { PosTablesPanelComponent } from '../components/pos-tables-panel.component';
import { IconLucideComponent } from '../../../shared/atoms/icon-lucide/icon-lucide.component';
import { ButtonComponent } from '../../../shared/atoms/button/button.component';

/**
 * Terminal POS de mesas (staff) -- diseño alineado al mockup de referencia
 * (`terminal-de-mesas/code.html`): cabecera de estado de terminal + sub-barra
 * de pestañas de tipo de orden y resumen de salón, tarjeta blanca flotante
 * sobre fondo gris, radio de 6px y sin sombras.
 *
 * Esta pantalla es SOLO la grilla de mesas/pedidos sueltos -- el detalle de
 * un pedido (armar/cobrar) vive en su propia ruta
 * (`table-order-detail.component.ts`, `mesas-sesiones/:mesa` o
 * `mesas-sesiones/pedido/:pedido`), no acá. Antes ambas vivían en este mismo
 * componente/instancia de store, alternando con una columna oculta por CSS
 * (`showingDetail()`); se separaron por ruta para que cada instancia de
 * `PosTerminalStore` cargue solo lo que su pantalla necesita (ver `scope` en
 * `pos-terminal.store.ts`).
 */
@Component({
  selector: 'app-table-sessions',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [PosTerminalStore],
  imports: [
    FormsModule,
    PosTablesPanelComponent,
    IconLucideComponent,
    ButtonComponent,
    Card,
    IconField,
    InputIcon,
    InputText,
    Select,
    SelectButton,
  ],
  template: `
    <div class="terminal-theme flex flex-col -m-4 md:-m-6 bg-[var(--terminal-color-canvas)] ">
      <!-- A pedido del usuario: la tarjeta blanca ahora envuelve SOLO la
           sub-barra (buscador + pestañas + filtro + CTA) -- antes también
           envolvía la grilla de mesas, metiendo cada tarjeta de mesa (ya con
           su propio borde/radio, ver order-summary-card.component.ts) dentro
           de una tarjeta más grande, un efecto de "caja dentro de caja".
           La grilla (app-pos-tables-panel de abajo) ahora vive directo sobre
           el fondo gris de la página (el gap-3 del flex-col de abajo ya
           separa ambos bloques, sin necesitar su propio margen). -->
      <div class="flex-1 flex flex-col p-3 gap-3 min-h-0 overflow-hidden">
        <!-- Encabezado "Pedido de la mesa" (mismo diseño que "Nueva orden" en
             manual-order-page.component.ts): vive POR FUERA de la tarjeta
             blanca de abajo, directo sobre el fondo de la página -- antes
             estaba dentro de la sub-barra, que a su vez vivía dentro de la
             tarjeta, dando el efecto visual de "encabezado metido en la
             tarjeta" reportado por el usuario. -->
        <!-- A pedido del usuario: p-card en vez de un <div> a mano -- mismo
             patrón que order-summary-card.component.ts (neutraliza el
             padding/gap propios de la tarjeta de PrimeNG vía las variables
             --p-card-body-padding/-gap en 0, porque el padding real lo
             siguen poniendo los <div> internos de abajo, sin cambios). -->
        <p-card
          class="shrink-0 rounded-[16px] overflow-hidden border border-gray-200"
          [style.background]="'var(--terminal-color-surface)'"
          [style.box-shadow]="'none'"
          [style.--p-card-body-padding]="'0'"
          [style.--p-card-body-gap]="'0'"
        >
          <!-- Sub-barra: pestañas de tipo de orden + resumen de salón + CTA
               "Crear pedido nuevo" -- el detalle de un pedido vive en su
               propia ruta (table-order-detail.component.ts), así que esta
               franja ya no necesita conditionarse a showingDetail(). -->
          <div
            class="px-4 py-3 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 shrink-0"
            style="border-bottom:1px solid var(--terminal-color-border);background:var(--terminal-color-surface)"
          >
            <!-- spec 131 (FR-002/FR-003, fidelidad al mockup): buscador +
                 pestañas + filtro de ocupación viven en LA MISMA franja
                 (isTerminal del mockup los pone todos juntos en una sola fila) —
                 antes el buscador/filtro vivían un nivel abajo, dentro de
                 pos-tables-panel.component.ts, dando el efecto de "caja dentro
                 de caja" reportado contra el diseño de referencia. -->
            <div class="flex items-center gap-3 flex-wrap min-w-0 w-full sm:w-auto">
              @if (store.orderTypeTab() === 'mesas') {
                <!-- spec 131 (fidelidad responsive al mockup): el buscador de
                       texto solo se muestra desde el breakpoint "sm" -- en móvil
                       el mockup no lo ofrece en esta franja (se llega a él con
                       el atajo F2); el ancho estrecho lo prioriza para las
                       pestañas.
                       bugfix: "hidden"/"sm:block" no pueden ir en el propio
                       p-iconfield -- su hoja de estilos (@primeuix/styles)
                       define ".p-iconfield { display: block }" con la misma
                       especificidad que la utilidad de Tailwind y se inyecta
                       después en el head, así que siempre ganaba y el buscador
                       quedaba visible (duplicado) también en móvil. La
                       visibilidad ahora vive en un div envolvente plano, sin
                       clase de PrimeNG que compita. -->
                <div class="shrink-0 hidden sm:block">
                  <p-iconfield iconPosition="left">
                    <p-inputicon style="color:var(--terminal-color-text-muted)">
                      <app-lucide-icon name="search" [size]="16" />
                    </p-inputicon>
                    <input
                      #searchInput
                      pInputText
                      type="text"
                      [value]="store.search()"
                      (input)="store.search.set($any($event.target).value)"
                      placeholder="Buscar mesa…"
                      class="w-44 sm:w-52 h-9 pr-12 text-[14px]"
                      style="background:var(--terminal-color-surface);border-color:var(--terminal-color-border-strong);color:var(--terminal-color-text-primary)"
                    />
                    <span
                      class="absolute right-2.5 top-1/2 -translate-y-1/2 px-1.5 py-0.5 border text-sm font-semibold rounded-[4px] pointer-events-none"
                      style="border-color:var(--terminal-color-border-strong);color:var(--terminal-color-text-muted)"
                    >
                      F2
                    </span>
                  </p-iconfield>
                </div>
              }
              <!-- Pestañas: ocupan todo el ancho de su propia fila en móvil
                     (mismo patrón que el mockup de referencia en pantallas
                     angostas), auto-ancho desde sm.
                     bugfix: "w-full" en <p-selectbutton> solo estira su propio
                     contenedor (invisible, sin borde) -- cada pestaña real es
                     un <p-togglebutton> hijo con ancho propio de contenido
                     (".p-togglebutton" no tiene flex-grow por defecto), así
                     que sobraba espacio en blanco a la derecha del grupo. Se
                     fuerza cada pestaña a repartirse el ancho en partes
                     iguales en móvil (mismo resultado que el input nativo
                     fluid de PrimeNG, aplicado solo bajo "sm" vía Tailwind). -->
              <p-selectbutton
                class="shrink-0 w-full sm:w-auto overflow-x-auto sm:overflow-visible [&_.p-togglebutton]:flex-1 sm:[&_.p-togglebutton]:flex-none"
                [options]="orderTypeTabs"
                optionLabel="label"
                optionValue="key"
                [ngModel]="store.orderTypeTab()"
                (ngModelChange)="selectTab($event)"
              />
              @if (store.orderTypeTab() === 'mesas') {
                <!-- Filtro de ocupación (FR-003): un único selector en vez de
                       un botón por opción (mockup: tPills como <select>), misma
                       exclusividad mutua y mismos conteos que antes. Oculto en
                       móvil -- su versión compacta (solo ícono) vive junto al
                       CTA "Crear pedido nuevo", como en el mockup de referencia
                       a ese ancho. -->
                <!-- bugfix: misma colisión de especificidad que el buscador
                       de arriba (".p-select { display: inline-flex }" vs.
                       "hidden"/"sm:block" en el mismo elemento) -- la
                       visibilidad va en el div envolvente, no en p-select. -->
                <div class="shrink-0 hidden sm:block">
                  <!-- Bugfix (a pedido del usuario): appendTo="body" -- con
                       "self" el panel desplegable quedaba recortado por el
                       overflow-hidden de la p-card que envuelve esta franja
                       (ver arriba), y el navegador scrolleaba la página
                       intentando mostrarlo. "body" lo saca de ese
                       contenedor por completo. -->
                  <p-select
                    aria-label="Filtrar por estado"
                    appendTo="body"
                    [options]="filterOptions()"
                    optionLabel="label"
                    optionValue="key"
                    [ngModel]="store.filter()"
                    (ngModelChange)="store.filter.set($event)"
                  />
                </div>
              }
            </div>

            <!-- CTA "Crear pedido nuevo": visible y habilitado en las tres
                 pestañas y en los tres anchos, con etiqueta de texto siempre
                 (nunca solo el ícono +). El detalle (donde esto se ocultaba
                 para una mesa, porque esa capacidad vive en "Nueva cuenta"
                 dentro de pos-order-panel.component.ts) ahora es una ruta
                 aparte (table-order-detail.component.ts), así que aquí
                 siempre se muestra. -->
            <div
              data-testid="sub-bar-new-order-cta"
              class="flex items-center gap-2 shrink-0 w-full sm:w-auto"
            >
              @if (store.orderTypeTab() === 'mesas') {
                <!-- Botón "Filtros" (solo ícono) en móvil (spec 131,
                       fidelidad responsive): despliega el buscador + el
                       filtro de ocupación debajo de esta franja (mismo
                       patrón que el mockup de referencia, tToggleFilt/
                       tFiltOpen) -- en vez del truco de <select> transparente
                       que usaba antes, ahora es un botón real que muestra/
                       oculta el panel de abajo. -->
                <button
                  type="button"
                  aria-label="Filtros"
                  [attr.aria-expanded]="mobileFiltersOpen()"
                  (click)="mobileFiltersOpen.set(!mobileFiltersOpen())"
                  class="sm:hidden shrink-0 w-11 h-11 rounded-[8px] border flex items-center justify-center transition-colors"
                  [style]="
                    mobileFiltersOpen()
                      ? 'border-color:var(--terminal-color-primary-border);background:var(--terminal-color-primary-soft);color:var(--terminal-color-primary-text)'
                      : 'border-color:var(--terminal-color-border-strong);background:var(--terminal-color-surface);color:var(--terminal-color-text-secondary)'
                  "
                >
                  <app-lucide-icon name="list-filter" [size]="20" />
                </button>
              }
              <!-- bugfix: "flex-1"/"sm:flex-none" en <app-button> solo
                     estiran el HOST del componente (custom element) -- Angular
                     aplica ese atributo class directamente al host, nunca al
                     <button> nativo de adentro (ButtonComponent arma el suyo
                     propio con [class]="hostClass()"); el <button> real
                     quedaba con su ancho de contenido, dejando el hueco en
                     blanco a la derecha dentro del host ya estirado. Se fuerza
                     también el <button> interno con un selector Tailwind. -->
              <app-button
                variant="primary"
                icon="add"
                class="flex-1 sm:flex-none [&>button]:w-full sm:[&>button]:w-auto"
                (clicked)="goToNewOrder()"
              >
                <span>Crear pedido nuevo</span>
                <span
                  class="hidden md:inline px-1.5 py-0.5 bg-white/20 rounded-[6px] text-[10px] font-semibold uppercase tracking-wider"
                  >[F3]</span
                >
              </app-button>
            </div>
          </div>

          @if (mobileFiltersOpen() && store.orderTypeTab() === 'mesas') {
            <!-- Panel desplegable del botón "Filtros" en móvil (spec 131,
                 fidelidad responsive al mockup: tFiltOpen): buscador + filtro
                 de ocupación, cada uno a todo el ancho, apilados -- mismos
                 controles que la franja de escritorio (arriba, oculta en este
                 ancho), solo que aquí van en su propia fila cada uno. Ya sin
                 "border-b" -- este panel ahora es el último contenido de la
                 tarjeta (la grilla vive afuera), así que esa línea solo
                 duplicaría el borde redondeado de la tarjeta justo encima. -->
            <div
              class="sm:hidden flex flex-col gap-3 px-4 py-3"
              style="border-color:var(--terminal-color-border);background:var(--terminal-color-surface)"
            >
              <p-iconfield class="w-full" iconPosition="left">
                <p-inputicon style="color:var(--terminal-color-text-muted)">
                  <app-lucide-icon name="search" [size]="16" />
                </p-inputicon>
                <input
                  pInputText
                  type="text"
                  [value]="store.search()"
                  (input)="store.search.set($any($event.target).value)"
                  placeholder="Buscar mesa…"
                  class="w-full h-11 text-[14px]"
                  style="background:var(--terminal-color-surface);border-color:var(--terminal-color-border-strong);color:var(--terminal-color-text-primary)"
                />
              </p-iconfield>
              <!-- Mismo bugfix que el selector de escritorio de arriba:
                   appendTo="body" en vez de "self", para no quedar recortado
                   por el overflow-hidden de la p-card. -->
              <p-select
                class="w-full"
                styleClass="w-full"
                aria-label="Filtrar por estado"
                appendTo="body"
                [options]="filterOptions()"
                optionLabel="label"
                optionValue="key"
                [ngModel]="store.filter()"
                (ngModelChange)="store.filter.set($event)"
              />
            </div>
          }
        </p-card>

        @if (store.loading()) {
          <div
            class="flex-1 flex items-center justify-center text-sm"
            style="color:var(--terminal-color-text-muted)"
          >
            Cargando terminal…
          </div>
        } @else {
          @if (store.error()) {
            <div
              class="rounded-[8px] bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-700 shrink-0"
            >
              {{ store.error() }}
            </div>
          }
          <!-- El detalle de un pedido vive en su propia ruta
               (table-order-detail.component.ts) -- esta vista ya solo es
               la grilla, sin la columna de detalle que antes se ocultaba
               con CSS. A pedido del usuario: ya no vive dentro de la
               tarjeta blanca de arriba -- queda directo en el contenedor
               (fondo gris de la página), igual que cada tarjeta de mesa
               (order-summary-card.component.ts) ya trae su propio
               borde/radio. -->
          <div class="flex-1 flex flex-col min-h-0 overflow-hidden">
            <app-pos-tables-panel />
          </div>
        }
      </div>
    </div>
  `,
})
export class TableSessionsComponent implements OnInit, OnDestroy {
  readonly store = inject(PosTerminalStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');

  readonly orderTypeTabs = [
    { key: 'mesas' as const, label: 'Mesas' },
    { key: 'domicilios' as const, label: 'Domicilios' },
    { key: 'para-llevar' as const, label: 'Para llevar' },
  ];

  /** Filtro de ocupación de la grilla de mesas (FR-003) -- movido aquí junto
   *  al buscador (spec 131, misma franja que el mockup de referencia). */
  readonly filters = [
    { key: 'todas' as const, label: 'Todas' },
    { key: 'libres' as const, label: 'Libres' },
    { key: 'ocupadas' as const, label: 'Ocupadas' },
    { key: 'pendientes' as const, label: 'Pendientes' },
  ];

  /** Botón "Filtros" de móvil (spec 131, fidelidad responsive al mockup:
   *  tFiltOpen): despliega/oculta el buscador + filtro de ocupación debajo
   *  de la sub-barra en anchos angostos, donde no caben en la misma fila. */
  readonly mobileFiltersOpen = signal(false);

  /** Opciones del filtro de ocupación (`p-select`) con su conteo ya incluido
   *  en la etiqueta ("Todas · 3") -- `p-select` no soporta una segunda
   *  interpolación por opción como el `<option>` nativo de antes. */
  readonly filterOptions = computed(() =>
    this.filters.map((f) => ({ key: f.key, label: `${f.label} · ${this.countFor(f.key)}` })),
  );

  focusSearch(): void {
    this.searchInput()?.nativeElement.focus();
  }

  /** Número a mostrar en cada opción del filtro de ocupación (store.tableCounts()). */
  countFor(key: 'todas' | 'libres' | 'ocupadas' | 'pendientes'): number {
    const counts = this.store.tableCounts();
    if (key === 'todas') return counts.total;
    if (key === 'libres') return counts.libres;
    if (key === 'ocupadas') return counts.ocupadas;
    return counts.pendientes;
  }

  ngOnInit(): void {
    void this.store.init();
    // spec 111 (FR-001/FR-008): tras crear un pedido desde "Nueva orden", esta misma pantalla
    // recibe a qué pestaña volver (`pestana`) -- su store no es singleton y arranca en "Mesas",
    // así que sin esto siempre se quedaría ahí al volver de Domicilio/Para llevar.
    const pestana = this.route.snapshot.queryParamMap.get('pestana');
    if (pestana === 'mesas' || pestana === 'para-llevar' || pestana === 'domicilios') {
      this.store.setOrderTypeTab(pestana);
    }
  }

  /** Sincroniza la pestaña con `?pestana=` en la URL (sin agregar una entrada
   *  nueva al historial) -- esta instancia de store ya no es la misma que el
   *  detalle de un pedido (ahora en su propia ruta), así que sin esto la
   *  pestaña se perdía cada vez que el cajero volvía de un detalle. */
  selectTab(key: 'mesas' | 'para-llevar' | 'domicilios'): void {
    this.store.setOrderTypeTab(key);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { pestana: key },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  ngOnDestroy(): void {
    this.store.stop();
  }

  /** CTA "Crear pedido nuevo" de la sub-barra (spec 078, US2, FR-008–FR-010).
   *  El destino depende de la pestaña activa:
   *  - "Domicilios" / "Para llevar" → ruta sin `:tableId` con `?tipo=` (no
   *    exigen mesa; `createManualOrderFromDraft()` lo contempla).
   *  - "Mesas" → navega con `newOrderTableId()` si hay una mesa ya
   *    seleccionada; si no hay ninguna, va a la ruta genérica (sin
   *    `:tableId`) para que el usuario elija la mesa en el formulario --
   *    bugfix: antes auto-asignaba la primera mesa libre y el cajero
   *    terminaba en el detalle de una mesa que nunca tocó. */
  goToNewOrder(): void {
    const tab = this.store.orderTypeTab();
    if (tab === 'domicilios' || tab === 'para-llevar') {
      const tipo = tab === 'domicilios' ? 'domicilio' : 'para-llevar';
      this.router.navigate(['/dashboard/mesas-sesiones/orden-manual'], { queryParams: { tipo } });
      return;
    }
    const tableId = this.store.newOrderTableId();
    if (tableId) {
      // `existente: '1'` solo si esta mesa YA tiene un pedido vivo --
      // `newOrderTableId()` no distingue mesa libre de ocupada (es solo
      // `selectedTableId()`), así que se calcula acá con lo que el tablero ya
      // tiene cargado (`store.orders()`), sin pedir nada nuevo. Mismo aviso
      // que manda `pos-order-panel.component.ts::createNewOrderForTable()`
      // para que `orden-manual` no tenga que volver a preguntarlo.
      const tieneOrden = this.store.orders().some((o) => o.dining_table_id === tableId);
      const ruta = ['/dashboard/mesas-sesiones', tableId, 'orden-manual'];
      if (tieneOrden) {
        this.router.navigate(ruta, { queryParams: { existente: '1' } });
      } else {
        this.router.navigate(ruta);
      }
    } else {
      this.router.navigate(['/dashboard/mesas-sesiones/orden-manual']);
    }
  }

  @HostListener('window:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    if (e.key === 'F2') {
      e.preventDefault();
      this.focusSearch();
    } else if (e.key === 'F3') {
      e.preventDefault();
      this.goToNewOrder();
    }
  }
}
