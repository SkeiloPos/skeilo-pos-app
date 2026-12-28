# Spec: HU-016 — Actualizar Angular y PrimeNG a v22 para adoptar el componente `Sidebar` nuevo

> **Revertida.** Implementada hasta la Fase 3 y luego deshecha: PrimeNG 22 exige license key
> (`@primeui/license-manager`) incluso en el uso gratuito, mostrando un banner "Invalid PrimeUI
> License" en runtime. Ver [ADR 0004 — Revocación](../../docs/adr/0004-actualizacion-angular-primeng-v22.md#revocación).
> El resto de este documento queda como registro de lo que se intentó.

## 1. Contexto

HU-012 migró `TenantSidebarComponent` (`src/app/modules/dashboard/layout/tenant-sidebar.component.ts`)
a `p-drawer` (overlay móvil/tablet) + `p-menu` (lista de navegación agrupada), manteniendo un
`<aside>` propio para el panel fijo de escritorio. Es el único sidebar montado hoy
(`dashboard-layout.component.ts`); `SidebarComponent` (legado) ya no se usa.

El usuario pidió que el sidebar se vea como el que muestra `https://primeng.dev/sidebar`. Ese
componente — llamado **Sidebar** (`p-sidebar-layout`, `p-sidebar`, `p-sidebar-panel`,
`p-sidebar-group`, `p-sidebar-menu`, `pSidebarMenuButton`, `pSidebarMenuSubButton`,
`pSidebarTrigger`, `pSidebarRail`) — es nuevo en PrimeNG y **no existe** en la versión instalada
(`primeng ^21.1.10`, confirmado: no hay carpeta `sidebar` en `node_modules/primeng`). Aparece
desde PrimeNG **22.0.0** y en su propia documentación está marcado **PREVIEW**.

Subir PrimeNG a 22 no es un cambio aislado:

- `primeng@22.1.6` exige `@angular/core` `^22.1.0` como peer — este repo está en Angular 21.1.0.
  Hay que subir Angular primero.
- `@primeuix/themes` debe subir de `2.x` a `3.x` (PrimeNG 22 depende de `@primeuix/styled ^1.2.0` /
  `@primeuix/styles ^3.1.1`, frente a `^0.7.4` / `^2.0.3` en v21).
- PrimeNG 22 asume un tamaño de fuente raíz de 16px (antes 14px) — afecta directamente
  `AppLaraPreset` (`src/app/core/primeng/app-theme-preset.ts`, ADR 0002/0003).
- Rompe API que esta app ya usa: `pButton` (se quitaron `icon`/`label`/`iconPos`/`loadingIcon`/
  `buttonProps`), `p-table` (se quitó `responsiveLayout`, `pTemplate`, el template
  `clearFilterIcon`), `pTooltip` (`styleClass`/`rootPTClasses` quitados, usar
  `tooltipStyleClass`).
- Licenciamiento dual Community/Commercial (`@primeui/license-manager`) nuevo en v22 — pendiente
  de confirmar con el usuario que el uso de este repo cae en la parte gratuita.

Decisión del usuario (informado de este costo): hacer la actualización completa de Angular y
PrimeNG, no un restyle visual sin subir versiones. Ver `docs/adr/0004-actualizacion-angular-primeng-v22.md`.

## 2. Alcance

Esta historia cubre, en fases propias (cada una su propio PR/rama, no un solo cambio gigante):

1. **Angular 21 → 22** (`@angular/core`, `cdk`, `cli`, `build`, `compiler-cli`).
2. **PrimeNG 21 → 22** + **`@primeuix/themes` 2 → 3**, con la migración de los usos rotos de
   `pButton`/`p-table`/`pTooltip` en toda la app (no solo el sidebar) y el ajuste del preset Lara
   al nuevo tamaño base.
3. **`TenantSidebarComponent`**: reemplazar `<aside>` propio + `p-menu` + `p-drawer` manual por
   `p-sidebar-layout`/`p-sidebar`/`p-sidebar-panel`/`p-sidebar-group`/`p-sidebar-menu`.

Cada fase necesita `npm test` en verde antes de pasar a la siguiente, para aislar roturas.

## 3. Reglas de negocio — comportamiento a preservar (sin cambios)

Las mismas que fijó HU-012 para el sidebar, ahora sobre el componente `Sidebar` nuevo:

- **R1.** Overlay con backdrop en < 1024px controlado por `LayoutService.sidebarOpen` (antes
  `p-drawer`, ahora `[overlay]="true"` + `collapsible="offcanvas"` del `p-sidebar`).
- **R2.** Colapso a icono (72px) en escritorio vía `LayoutService.desktopCollapsed`, persistido
  igual que hoy (antes `<aside>` con ancho animado a mano, ahora `collapsible="icon"` +
  `iconWidth="72px"` del `p-sidebar`).
- **R3.** Navegación agrupada por `TENANT_FRAME_GROUP_ORDER` (6 grupos), siempre visibles — nunca
  acordeón (se mantiene el criterio de HU-012 de descartar comportamiento tipo PanelMenu).
- **R4.** Ítem activo resaltado según `routerLinkActive` (`exact: false`), con el mismo criterio
  de ruta-segmento que FR-004 de HU-012.
- **R5.** Tooltip con el label completo cuando el sidebar está colapsado (antes `pTooltip`
  manual, ahora el propio patrón de `p-sidebar` en modo icono, o `pTooltip` si el componente
  nuevo no trae su propio tooltip — a confirmar en Fase 3 leyendo la API real instalada).
  Deshabilitado cuando está expandido.
- **R6.** Super Admin (sin tenant) sigue mostrando `SUPER_ADMIN_NAV_ITEMS`, sin el filtro de
  plan/módulo que sí aplica a Administrador/Cajero/Mesero.
- **R7.** Cierre del overlay al seleccionar un ítem en modo móvil/tablet (`onItemSelected`),
  igual que hoy.
- **R8.** Branding del encabezado (logo o inicial del nombre del negocio) y wordmark del pie,
  igual que hoy — solo cambia el contenedor que los envuelve si el nuevo `p-sidebar-header`/
  `p-sidebar-footer` lo exige.

## 4. Fuera de alcance

- Cambiar la agrupación de navegación (`navigation.config.ts`) o los íconos de cada ítem.
- Tocar `SidebarComponent` legado más allá de confirmar que sigue sin uso y, si así es, borrarlo.
- Resolver dudas de licenciamiento comercial de PrimeNG 22 sin el visto bueno explícito del
  usuario — se confirma antes de cerrar la Fase 2.
- Adoptar otras piezas nuevas de PrimeNG 22 (Zoneless, Signal Forms) no pedidas por esta historia.

## 5. Verificación

- `npm test` (Vitest) en verde tras cada fase.
- Characterization test de `tenant-sidebar.component.spec.ts` (ya existe, 461 líneas, HU-012) se
  actualiza para seguir fijando R1-R8 sobre la nueva estructura, no se reescribe desde cero.
- Verificación visual manual (`ng serve`) comparando contra `primeng.dev/sidebar`, modo claro y
  oscuro, escritorio (expandido/colapsado) y móvil (overlay).
