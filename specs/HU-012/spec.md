# Spec: HU-012 — Migrar `app-tenant-sidebar` a componentes PrimeNG (Drawer + Menu)

## 1. Contexto

ADR 0002 adoptó PrimeNG (preset Lara) libre para componentes nuevos, pero fija que migrar una
pantalla/componente **existente** en producción necesita que una historia lo pida de forma
explícita, con su propia spec. HU-011 ya hizo esa migración para `app-button` (botones). Esta
historia hace lo mismo para el sidebar del panel de tenant: `TenantSidebarComponent`
(`src/app/modules/dashboard/layout/tenant-sidebar.component.ts`), hoy un `<aside>` 100% artesanal
(Tailwind + lógica propia de backdrop móvil, colapso de escritorio, tooltip calculado a mano).

`TenantSidebarComponent` es el único sidebar montado en el shell principal
(`dashboard-layout.component.ts`); lo usan Administrador/Cajero/Mesero (con `NAV_ITEMS`) y Super
Admin (con `SUPER_ADMIN_NAV_ITEMS`, sin tenant propio). `SidebarComponent` (legado,
`sidebar.component.ts`) ya no se monta en ningún shell — confirmado por `grep` sobre `src/`: solo
aparece citado en comentarios y en su propio spec de pruebas. No se toca en esta historia.

El comportamiento actual está fijado por `tenant-sidebar.component.spec.ts` (461 líneas), que
sirve de base de regresión — no hace falta un characterization spec nuevo.

## 2. Decisión

- **Overlay móvil/tablet (< 1024px):** `p-drawer` de PrimeNG (`primeng/drawer`) reemplaza el
  `<div class="fixed inset-0 bg-black/40 ...">` manual + la traslación del `<aside>`. Gana de
  fábrica: cierre con Esc y trampa de foco (hoy ausentes).
- **Panel fijo de escritorio (≥ 1024px):** sigue siendo un `<aside>` propio con ancho animado
  (248px expandido / 72px colapsado) — `p-drawer` está pensado para overlay, no para panel fijo.
- **Tooltip en modo colapsado:** directiva `pTooltip` (`primeng/tooltip`) reemplaza el cálculo
  manual de posición (`showTooltip`/`hideTooltip`/signal `tooltip`/`getBoundingClientRect`).
- **Lista de navegación:** `p-menu` (`primeng/menu`), model-driven (`MenuItem[]`), con los grupos
  de `TENANT_FRAME_GROUP_ORDER` como headers **siempre visibles** (sin acordeón — se descarta
  `p-panelmenu` explícitamente, porque colapsaría cada grupo y cambiaría la UX actual). Un
  template de ítem custom (`pTemplate="item"`) conserva `app-icon`, el `routerLinkActive` con
  barra de acento, y el modo ícono-solo colapsado.

## 3. Reglas de negocio — comportamiento a preservar (sin cambios)

- **R1.** Drawer con backdrop en < 1024px controlado por `LayoutService.sidebarOpen`; panel fijo
  en escritorio.
- **R2.** Colapso a 72px en escritorio vía `LayoutService.desktopCollapsed` (persistido en
  localStorage), con `pTooltip` por ítem solo cuando está colapsado.
- **R3.** Agrupación por `TENANT_FRAME_GROUP_ORDER`, filtrada por rol + plan
  (`visibleItems`/`groupedItems`, sin cambios de lógica).
- **R4.** Resaltado de ítem activo con `routerLinkActive` (`exact: false`) + barra de acento
  visual.
- **R5.** Clic en un ítem cierra el drawer en modo móvil/tablet (`onItemSelected`).
- **R6.** Encabezado (logo/nombre de negocio) y pie (wordmark SkeiloPOS) sin cambios visuales ni
  de markup.
- **R7.** Super Admin sigue usando el mismo componente, con `SUPER_ADMIN_NAV_ITEMS` y su grupo
  "Plataforma".
- **R8.** API pública de la clase (`visibleItems`, `groupedItems`, `collapsed`, `widthPx`,
  `onItemSelected`, inputs/computeds existentes) no cambia — ningún consumidor externo se ve
  afectado.

## 4. Fuera de alcance

- `SidebarComponent` legado (no se usa en ningún shell).
- Colores/tokens del panel (`--panel-color-*`): se mantienen igual que HU-011 mantuvo los tokens
  de botón.
- `LayoutService`/`PanelThemeService`: sin cambios de API.
- `app.config.ts`: sin cambios esperados (PrimeNG ya configurado por ADR 0002); los módulos de
  `p-drawer`/`p-menu`/`pTooltip` se importan standalone en el propio componente.

## 5. Preguntas abiertas

Ninguna.
