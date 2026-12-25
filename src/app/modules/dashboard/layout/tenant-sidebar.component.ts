import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { BreakpointObserver } from '@angular/cdk/layout';
import { map } from 'rxjs/operators';
import { MenuItem } from 'primeng/api';
import { Menu } from 'primeng/menu';
import { Drawer } from 'primeng/drawer';
import { Tooltip } from 'primeng/tooltip';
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

/** `MenuItem` (PrimeNG) de hoja, con el `NavItem` original adjunto -- el
 *  template de ítem (`#item`) lo usa para resolver ícono/label/ruta sin
 *  duplicar esa información en el modelo de PrimeNG (HU-012). */
interface TenantMenuItem extends MenuItem {
  navItem: NavItem;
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
 * HU-012: el overlay móvil/tablet y el tooltip del modo colapsado se apoyan
 * en `p-drawer`/`pTooltip` de PrimeNG (ADR 0002); la navegación agrupada usa
 * `p-menu` con los grupos siempre visibles (sin acordeón). El panel fijo de
 * escritorio sigue siendo un `<aside>` propio -- `p-drawer` es para overlay,
 * no para un panel fijo colapsable a 72px.
 */
@Component({
  selector: 'app-tenant-sidebar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, IconComponent, NgTemplateOutlet, Menu, Drawer, Tooltip],
  template: `
    <ng-template #sidebarBody>
      <!-- Encabezado: logo + nombre del negocio (research.md R9: una sola
           línea, sin "sede"). El botón de colapso ya NO vive aquí -- research.md
           R15 revierte el ajuste de R13: Layout base.dc.html vuelve a ser la
           fuente de verdad, y ahí ese botón vive en app-tenant-header, único y
           siempre visible (ver tenant-header.component.ts). -->
      <div class="flex items-center gap-2 px-2 pb-4 min-h-11" [class.justify-center]="collapsed()">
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

      <!-- Navegación: 6 grupos (contracts/navigation-grouping-contract.md), vía
           p-menu -- grupos siempre visibles (submenuheader), nunca acordeón
           (se descarta p-panelmenu a propósito, ver specs/HU-012/spec.md §2). -->
      <nav class="flex-1 min-h-0 overflow-y-auto px-2 py-3">
        <p-menu
          [model]="menuModel()"
          [style]="{ width: '100%', border: 'none', background: 'transparent', padding: '0' }"
          styleClass="app-sidebar-menu"
        >
          <ng-template #submenuheader let-group>
            <!-- HU-017: clase nativa de p-menu (sin Tailwind propio) -- el color,
                 fondo y peso de fuente salen de los tokens del preset Lara
                 (--p-menu-submenu-label-*, ver styles del componente), ya
                 verificados por PrimeNG para contraste AA. -->
            @if (!collapsed()) {
              <p class="sidebar-menu-submenu-label">
                {{ group.label }}
              </p>
            }
          </ng-template>
          <ng-template #item let-item>
            <!-- exact: false (FR-004, spec.md Session 2026-10-14): el Router compara por
                 segmento de ruta, no por substring, así que una subvista sin ítem propio
                 (editar/crear/detalle) sigue resaltando a su módulo padre sin que rutas
                 distintas que comparten prefijo de texto (p. ej. /dashboard/mesas vs.
                 /dashboard/mesas-sesiones) se confundan entre sí.

                 HU-017: "p-menu-item-link-active" es el nombre de clase que el propio
                 template por defecto de p-menu usa para routerLinkActive (PrimeNG no la
                 estiliza -- la deja para que la app lo haga); el fondo/color de hover y
                 de activo salen de los mismos tokens nativos (--p-menu-item-focus-*). -->
            <a
              [routerLink]="item.navItem.route"
              routerLinkActive="p-menu-item-link-active"
              #rla="routerLinkActive"
              [routerLinkActiveOptions]="{ exact: false }"
              (click)="onItemSelected()"
              pTooltip
              [pTooltip]="item.navItem.frame!.label"
              appendTo="body"
              tooltipPosition="right"
              [tooltipDisabled]="!collapsed()"
              [attr.data-tooltip-disabled]="!collapsed()"
              class="sidebar-menu-item-link relative flex items-center gap-3 h-10 px-2.5 rounded-lg text-sm transition-colors"
              [attr.title]="collapsed() ? item.navItem.frame!.label : null"
              [attr.aria-label]="item.navItem.frame!.label"
            >
              <!-- Barra de acento del ítem activo (necesaria en modo colapsado
                   ícono-solo, donde el fondo nativo no alcanza por sí solo) -->
              @if (rla.isActive) {
                <span
                  class="absolute -left-2 top-2 bottom-2 w-[3px] rounded-r-[3px]"
                  style="background: var(--p-primary-color)"
                ></span>
              }
              <span class="sidebar-menu-item-icon w-[18px] h-[18px] flex items-center justify-center shrink-0">
                <app-icon [name]="item.navItem.frame!.icon" />
              </span>
              @if (!collapsed()) {
                <span class="truncate">{{ item.navItem.frame!.label }}</span>
              }
            </a>
          </ng-template>
        </p-menu>
      </nav>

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
      <div class="shrink-0 border-t border-[var(--panel-color-border)] px-2 pt-3 pb-1">
        <div
          class="h-8 flex items-center overflow-hidden"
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
      </div>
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
  // HU-017: color/fondo del ítem y del header de grupo vía tokens nativos del
  // componente p-menu (preset Lara, `AppLaraPreset`) -- no una paleta propia.
  // `--p-menu-item-focus-background`/`-color` ya es el mismo violeta de marca
  // (`--p-primary-color`, ver tokens.css §HU-015), así que no cambia el tono,
  // solo cómo se aplica (clases/tokens reales de PrimeNG, no Tailwind suelto).
  styles: `
    .sidebar-menu-item-link {
      color: var(--p-menu-item-color);
      text-decoration: none;
    }
    .sidebar-menu-item-link:hover,
    .sidebar-menu-item-link.p-menu-item-link-active {
      background: var(--p-menu-item-focus-background);
      color: var(--p-menu-item-focus-color);
    }
    .sidebar-menu-item-icon {
      color: var(--p-menu-item-icon-color);
    }
    .sidebar-menu-item-link:hover .sidebar-menu-item-icon,
    .sidebar-menu-item-link.p-menu-item-link-active .sidebar-menu-item-icon {
      color: var(--p-menu-item-icon-focus-color);
    }
    .sidebar-menu-submenu-label {
      background: var(--p-menu-submenu-label-background);
      color: var(--p-menu-submenu-label-color);
      font-weight: var(--p-menu-submenu-label-font-weight);
      padding: var(--p-menu-submenu-label-padding);
    }
  `,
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

  /** Modelo de `p-menu` (HU-012) — un grupo por `TenantNavGroup`, siempre con
   *  `items` (nunca vacío, por el filtro de `groupedItems()`), así `p-menu`
   *  siempre toma la rama "con submenús" (`hasSubMenu()`) y renderiza el
   *  header de grupo vía `#submenuheader`, nunca como acordeón colapsable. */
  readonly menuModel = computed<MenuItem[]>(() =>
    this.groupedItems().map((group) => ({
      label: group.title,
      items: group.items.map(
        (item): TenantMenuItem => ({
          label: item.frame!.label,
          routerLink: item.route,
          navItem: item,
        }),
      ),
    })),
  );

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
