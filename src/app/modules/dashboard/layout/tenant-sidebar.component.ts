import { Component, computed, inject, ChangeDetectionStrategy } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { BreakpointObserver } from '@angular/cdk/layout';
import { map } from 'rxjs/operators';
import { Drawer } from 'primeng/drawer';
import { Tooltip } from 'primeng/tooltip';
import {
  Sidebar,
  SidebarHeader,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
} from 'primeng/sidebar';
import { AuthService } from '../../../core/services/auth.service';
import { NAV_ITEMS, SUPER_ADMIN_NAV_ITEMS } from '../../../core/config/navigation.config';
import { NavItem, TENANT_FRAME_GROUP_ORDER } from '../../../core/interfaces/navigation.interface';
import { IconComponent } from '../../../shared/atoms/icon/icon.component';
import { TenantInfoService } from '../../../core/tenant/tenant-info.service';
import { PlanSummaryService } from '../../plan/services/plan-summary.service';
import { LayoutService } from './layout.service';
import { PanelThemeService } from './panel-theme.service';

interface TenantNavGroup {
  title: (typeof TENANT_FRAME_GROUP_ORDER)[number];
  items: NavItem[];
}

const DESKTOP_BREAKPOINT_QUERY = '(min-width: 1024px)';
const DRAWER_WIDTH_PX = 256;
const DESKTOP_EXPANDED_WIDTH_PX = 248;
const DESKTOP_COLLAPSED_WIDTH_PX = 72;

/**
 * Sidebar rediseñado del panel de tenant (Administrador/Cajero/Mesero) — spec
 * 116. También lo usa Super Admin (sin tenant propio): muestra
 * `SUPER_ADMIN_NAV_ITEMS` en vez de `NAV_ITEMS`, sin filtro de plan/módulo.
 * `SidebarComponent` (legado) queda sin uso en `DashboardLayoutComponent`.
 *
 * HU-016: la navegación agrupada deja `p-menu` (HU-012) por el compound
 * `Sidebar` nuevo de PrimeNG 22 (`primeng/sidebar`, el mismo patrón que
 * `https://primeng.dev/sidebar`) -- pero solo para la ESTRUCTURA visual
 * (header/content/footer/group/menu). El posicionamiento/animación del panel
 * de escritorio (`<aside>` con ancho Tailwind) y el overlay móvil/tablet
 * (`p-drawer`) de HU-012 NO cambian: `<p-sidebar>` se monta con
 * `class="contents"` (sin caja propia) para no competir con ese
 * posicionamiento ya probado -- solo aporta los atributos `[data-*]` que
 * consumen los sub-componentes y los tokens de tema `--p-sidebar-*` de Lara
 * (ADR 0004/HU-016). El estado colapsado/visible lo sigue gobernando esta
 * clase (`collapsed()`/`viewMode()`), igual que antes.
 */
@Component({
  selector: 'app-tenant-sidebar',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    RouterLink,
    RouterLinkActive,
    IconComponent,
    NgTemplateOutlet,
    Drawer,
    Tooltip,
    Sidebar,
    SidebarHeader,
    SidebarContent,
    SidebarFooter,
    SidebarGroup,
    SidebarGroupLabel,
    SidebarGroupContent,
    SidebarMenu,
    SidebarMenuItem,
    SidebarMenuButton,
  ],
  template: `
    <ng-template #sidebarBody>
      <p-sidebar class="contents" [collapsible]="collapsed() ? 'icon' : 'none'" [open]="!collapsed()">
        <!-- Encabezado: logo + nombre del negocio (research.md R9: una sola
             línea, sin "sede"). El botón de colapso ya NO vive aquí -- research.md
             R15 revierte el ajuste de R13: Layout base.dc.html vuelve a ser la
             fuente de verdad, y ahí ese botón vive en app-tenant-header, único y
             siempre visible (ver tenant-header.component.ts). -->
        <p-sidebar-header>
          <div class="flex items-center gap-2 min-h-11" [class.justify-center]="collapsed()">
            <div class="flex items-center gap-2.5 min-w-0 pt-2" [class.flex-1]="!collapsed()">
              @if (logoUrl()) {
                <img
                  [src]="logoUrl()"
                  alt=""
                  class="w-9 h-9 rounded-lg object-cover shrink-0 max-w-none bg-[var(--panel-color-primary-soft)]"
                />
              } @else {
                <span
                  class="w-9 h-9 rounded-lg shrink-0 flex items-center justify-center font-semibold
                         bg-[var(--panel-color-primary-soft)] text-[var(--panel-color-primary-text)]"
                  style="font-family: var(--panel-font-display)"
                >
                  {{ businessName().charAt(0).toUpperCase() }}
                </span>
              }
              @if (!collapsed()) {
                <h1
                  class="text-sm font-semibold leading-tight truncate text-[var(--panel-color-text-primary)]"
                >
                  {{ businessName() }}
                </h1>
              }
            </div>
          </div>
        </p-sidebar-header>

        <!-- Navegación: 6 grupos (contracts/navigation-grouping-contract.md), vía
             el Sidebar compound de PrimeNG -- grupos siempre visibles (no
             acordeón, se descarta a propósito un modo colapsable por grupo,
             ver specs/HU-012/spec.md paragraph 2 y specs/HU-016/spec.md R3). -->
        <p-sidebar-content>
          @for (group of groupedItems(); track group.title) {
            <p-sidebar-group>
              @if (!collapsed()) {
                <p-sidebar-group-label>{{ group.title }}</p-sidebar-group-label>
              }
              <p-sidebar-group-content>
                <p-sidebar-menu>
                  @for (item of group.items; track item.route + item.frame!.label) {
                    <p-sidebar-menu-item>
                      <a
                        pSidebarMenuButton
                        [isActive]="rla.isActive"
                        [routerLink]="item.route"
                        routerLinkActive
                        #rla="routerLinkActive"
                        [routerLinkActiveOptions]="{ exact: false }"
                        (click)="onItemSelected()"
                        pTooltip
                        [pTooltip]="item.frame!.label"
                        appendTo="body"
                        tooltipPosition="right"
                        [tooltipDisabled]="!collapsed()"
                        [attr.data-tooltip-disabled]="!collapsed()"
                        class="relative flex items-center rounded-lg text-sm transition-colors"
                        [class]="rla.isActive ? activeClass : inactiveClass"
                        [class.justify-center]="collapsed()"
                        [class.mx-auto]="collapsed()"
                        [class.gap-3]="!collapsed()"
                        [class.h-10]="!collapsed()"
                        [class.px-2.5]="!collapsed()"
                        [attr.title]="collapsed() ? item.frame!.label : null"
                        [attr.aria-label]="item.frame!.label"
                      >
                        <!-- Barra de acento del ítem activo (SkeiloPOS App.dc.html) -->
                        @if (rla.isActive) {
                          <span
                            class="absolute -left-2 top-2 bottom-2 w-[3px] rounded-r-[3px]"
                            style="background: var(--panel-color-primary)"
                          ></span>
                        }
                        <span class="w-5 h-5 flex items-center justify-center shrink-0">
                          <app-icon [name]="item.frame!.icon" />
                        </span>
                        @if (!collapsed()) {
                          <span class="truncate">{{ item.frame!.label }}</span>
                        }
                      </a>
                    </p-sidebar-menu-item>
                  }
                </p-sidebar-menu>
              </p-sidebar-group-content>
            </p-sidebar-group>
          }
        </p-sidebar-content>

        <!-- Pie: wordmark oficial SkeiloPOS (SkeiloPOS App.dc.html) -- activos
             reales del sistema de diseño (_ds/.../assets/logo-horizontal-*),
             no el ícono antiguo de app/favicon (/logo.svg, distinto). Una sola
             imagen (el lockup horizontal completo, ícono+texto) con ancho de
             contenedor variable + overflow-hidden: colapsado recorta al
             ícono (misma técnica que el propio prototipo: contenedor de
             ancho dinámico + overflow hidden alrededor del Wordmark). El
             botón "Ayuda" del diseño se omite a propósito: no hay pantalla,
             ruta ni enlace de soporte real en el panel hoy (spec.md,
             Clarifications). -->
        <p-sidebar-footer>
          <div
            class="h-8 flex items-center overflow-hidden"
            [class.mx-auto]="collapsed()"
            [style.width.px]="collapsed() ? 24 : 128"
          >
            <img
              [src]="
                panelThemeService.theme() === 'dark'
                  ? '/images/logo-horizontal-dark.webp'
                  : '/images/logo-horizontal.webp'
              "
              alt="SkeiloPOS"
              class="h-8 w-auto shrink-0 max-w-none"
            />
          </div>
        </p-sidebar-footer>
      </p-sidebar>
    </ng-template>

    @if (viewMode() === 'desktop') {
      <aside
        class="fixed inset-y-0 left-0 z-40 flex flex-col shrink-0 h-full
               bg-[var(--panel-color-surface)] text-[var(--panel-color-text-secondary)]
               border-r border-[var(--panel-color-border)]
               transition-[width] duration-200 ease-in-out"
        [style.width.px]="widthPx()"
      >
        <ng-container *ngTemplateOutlet="sidebarBody" />
      </aside>
    } @else {
      <!-- Overlay móvil/tablet (< 1024px) vía p-drawer: reemplaza el backdrop
           + traslación manual de antes -- gana de fábrica cierre con Esc y
           trampa de foco (contracts/tenant-layout-contract.md §2, HU-012). -->
      <p-drawer
        [visible]="layoutService.sidebarOpen()"
        (visibleChange)="onDrawerVisibleChange($event)"
        position="left"
        [modal]="true"
        [dismissible]="true"
        [closeOnEscape]="true"
        [closable]="false"
        [style]="{ width: drawerWidthPx + 'px' }"
        styleClass="!p-0 !border-r !border-[var(--panel-color-border)] !bg-[var(--panel-color-surface)] !shadow-none"
      >
        <ng-template #headless>
          <div class="flex flex-col h-full">
            <ng-container *ngTemplateOutlet="sidebarBody" />
          </div>
        </ng-template>
      </p-drawer>
    }
  `,
  // `.p-sidebar[data-collapsible="icon"] .p-sidebar-menu-button` fija su propio
  // `padding` (asimétrico: 0.625rem horizontal / 0.25rem vertical, pensado para
  // el botón expandido) y nunca declara `justify-content` -- en el botón
  // cuadrado de modo ícono eso deja el ícono pegado a la izquierda en vez de
  // centrado, visiblemente desalineado contra el logo (sí centrado, vía
  // `justify-center` en su propio contenedor). Se sobreescribe con un
  // selector más específico (añade el tipo `a`) para ganarle a la regla de
  // PrimeNG sin depender del orden de inserción de ambas hojas de estilo.
  styles: [
    `
      .p-sidebar[data-collapsible='icon'] a.p-sidebar-menu-button {
        padding: 0;
      }

      /* .p-sidebar-menu-button svg { width/height: dt('sidebar.menu.button.
         icon.size') } de PrimeNG apunta al tag <svg> dentro de <app-icon>, la
         vista de OTRO componente -- la encapsulación de vista de Angular le
         agrega a ese <svg> el atributo de alcance de app-icon, no el de este
         componente, así que una regla de aquí sin ::ng-deep nunca llega a
         coincidir con él (no alcanza con solo sumar especificidad vía el
         tipo "a": el selector compilado buscaba el atributo equivocado). Por
         eso el primer intento no tuvo efecto: el ícono seguía fijo al
         tamaño del token de PrimeNG (14px) pese al contenedor de 20x20. */
      :host ::ng-deep a.p-sidebar-menu-button svg {
        width: 100%;
        height: 100%;
      }
    `,
  ],
})
export class TenantSidebarComponent {
  private readonly authService = inject(AuthService);
  readonly layoutService = inject(LayoutService);
  readonly panelThemeService = inject(PanelThemeService);
  private readonly tenantInfo = inject(TenantInfoService);
  private readonly planSummaryService = inject(PlanSummaryService);
  private readonly breakpointObserver = inject(BreakpointObserver);

  readonly drawerWidthPx = DRAWER_WIDTH_PX;

  readonly isSuperAdmin = computed(() => !!this.authService.currentUser()?.isSuperAdmin);

  // Super admin nunca tiene tenant (`tenant_id IS NULL`): no hay logo/nombre
  // de negocio que leer -- el encabezado muestra la marca de la plataforma.
  readonly logoUrl = computed(() => (this.isSuperAdmin() ? null : this.tenantInfo.logoUrl()));
  readonly businessName = computed(() =>
    this.isSuperAdmin() ? 'SkeiloPOS' : this.tenantInfo.businessName(),
  );

  // Solo color/peso de fuente -- la estructura (flex, alto, radio, padding)
  // vive en la clase estática del <a> en el template, para no duplicar
  // utilidades conflictivas entre ambas.
  readonly inactiveClass =
    'font-medium text-[var(--panel-color-text-secondary)] hover:bg-[var(--panel-color-overlay-hover)] hover:text-[var(--panel-color-text-primary)]';
  readonly activeClass =
    'font-semibold bg-[var(--panel-color-primary-soft)] text-[var(--panel-color-primary-text)]';

  /**
   * Punto de quiebre reactivo (research.md R6) — acotado a este componente,
   * sin tocar `LayoutService` ni afectar a Super Admin. `toSignal` desregistra
   * la suscripción por sí solo al destruirse el componente.
   */
  private readonly isDesktop = toSignal(
    this.breakpointObserver.observe(DESKTOP_BREAKPOINT_QUERY).pipe(map((state) => state.matches)),
    {
      initialValue: typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
    },
  );

  readonly viewMode = computed<'desktop' | 'drawer'>(() =>
    this.isDesktop() ? 'desktop' : 'drawer',
  );

  /** `true` solo cuando el colapso de escritorio aplica (data-model.md §3). */
  readonly collapsed = computed(
    () => this.viewMode() === 'desktop' && this.layoutService.desktopCollapsed(),
  );

  readonly isVisible = computed(() =>
    this.viewMode() === 'desktop' ? true : this.layoutService.sidebarOpen(),
  );

  readonly widthPx = computed(() => {
    if (this.viewMode() === 'drawer') return DRAWER_WIDTH_PX;
    return this.collapsed() ? DESKTOP_COLLAPSED_WIDTH_PX : DESKTOP_EXPANDED_WIDTH_PX;
  });

  /** Mismo filtro de `SidebarComponent.visibleItems` (research.md R1,
   *  data-model.md §5), trasladado sin reescribirlo. Super admin se
   *  identifica por el flag, no por un rol de tenant (mismo criterio que el
   *  legado): su navegación (Tenants, Usuarios...) no pasa por el filtro de
   *  plan, que no aplica a la plataforma. */
  readonly visibleItems = computed<NavItem[]>(() => {
    const user = this.authService.currentUser();
    if (!user) return [];
    if (user.isSuperAdmin) return SUPER_ADMIN_NAV_ITEMS;
    const summary = this.planSummaryService.summary();
    return NAV_ITEMS.filter((item) => item.roles.includes(user.role)).filter((item) => {
      if (!item.moduleKey) return true;
      if (!summary) return true;
      if (summary.vencido) return false;
      return summary.modules[item.moduleKey];
    });
  });

  /** Agrupado por `item.frame.group` contra `TENANT_FRAME_GROUP_ORDER`
   *  (data-model.md §4) — mismo criterio de grupo vacío que `groupedItems()`
   *  ya aplica hoy en `SidebarComponent` (FR-016). */
  readonly groupedItems = computed<TenantNavGroup[]>(() => {
    const items = this.visibleItems();
    return TENANT_FRAME_GROUP_ORDER.map((title) => ({
      title,
      items: items.filter((i) => i.frame?.group === title),
    })).filter((g) => g.items.length > 0);
  });

  /** FR-008 (Historia 3, Escenario 2): seleccionar un ítem en modo drawer lo cierra. */
  onItemSelected(): void {
    if (this.viewMode() === 'drawer') this.layoutService.close();
  }

  /** `p-drawer` emite `visibleChange(false)` al cerrarse por Esc, clic en el
   *  mask o su propio botón de cierre -- nunca lo abre por sí mismo (eso lo
   *  decide `LayoutService.open()` desde `app-tenant-header`), así que solo
   *  reaccionamos al cierre. */
  onDrawerVisibleChange(visible: boolean): void {
    if (!visible) this.layoutService.close();
  }
}
