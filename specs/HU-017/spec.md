# Spec: HU-017 — Restyle del `p-menu` del sidebar a estructura/tokens nativos de PrimeNG (Lara)

## 1. Contexto

HU-012 migró `TenantSidebarComponent` a `p-menu`/`p-drawer`/`pTooltip` de PrimeNG, pero dejó
explícitamente fuera de alcance los colores/tokens del panel (`--panel-color-*`): el ítem (`#item`)
y el encabezado de grupo (`#submenuheader`) se reescribieron como templates 100% artesanales
(Tailwind + variables `--panel-color-*`), reproduciendo pixel a pixel el diseño previo. El
resultado funciona sobre `p-menu` mecánicamente (model `MenuItem[]`, grupos vía
`TENANT_FRAME_GROUP_ORDER`), pero nunca usa las clases/tokens reales del componente Menu de
PrimeNG (`p-menu-item`, `p-menu-item-link`, `p-menu-item-icon`, `p-menu-item-label`,
`p-menu-submenu-label`, `--p-menu-item-focus-background`, etc.), así que no se ve como el demo de
PrimeNG v21 (https://v21.primeng.org/menu).

Dato relevante (no documentado en HU-012): desde HU-015, `--panel-color-primary-soft` ya resuelve,
por cadena de alias, a `color-mix(in srgb, var(--p-primary-color) 10%, transparent)`
(`tokens.css:52-57`) — es decir, el tono violeta **ya** sale del preset `AppLaraPreset`
(`core/primeng/app-theme-preset.ts`). Lo que falta para que se vea como el demo no es el color,
sino la estructura/clases nativas del componente.

## 2. Decisión

- Se reescriben los templates `#item` y `#submenuheader` de `p-menu` en
  `tenant-sidebar.component.ts` para usar las clases reales de PrimeNG Menu (`p-menu-item`,
  `p-menu-item-content`, `p-menu-item-link`, `p-menu-item-icon`, `p-menu-item-label`,
  `p-menu-submenu-label`) en vez de utilidades Tailwind sueltas calcadas del diseño anterior. El
  estado activo/hover/focus pasa a apoyarse en los tokens nativos del componente
  (`--p-menu-item-focus-background`, `--p-menu-item-focus-color`,
  `--p-menu-item-icon-focus-color`, `--p-menu-submenu-label-*`), que ya resuelven al violeta de
  marca vía el preset (§1) — no se introduce una paleta nueva.
- Se conserva `app-icon` (SVG propio) dentro del slot de ícono del ítem — PrimeNG asume una clase
  de fuente de íconos (`pi pi-*`) en `MenuItem.icon`, que este proyecto no usa; el template custom
  sigue siendo necesario para eso, pero ya no decide el color/fondo del ítem con clases Tailwind.
- Se conserva la barra de acento del ítem activo (franja de 3px a la izquierda) porque señala el
  item seleccionado en modo colapsado (ícono-solo), donde el fondo/focus nativo de PrimeNG es
  insuficiente por sí solo (no hay texto que lo acompañe). Pasa a usar `--p-primary-color`
  directamente en vez de `var(--panel-color-primary)`.
- `#submenuheader` dejan de usar `text-[var(--panel-color-text-secondary)]` + utilidades Tailwind
  sueltas; usan la clase `p-menu-submenu-label` (sin estilos propios adicionales) para que el color
  salga de `--p-menu-submenu-label-color`/`background` del preset.

## 3. Reglas de negocio — comportamiento a preservar (sin cambios, ver HU-012 §3)

- **R1-R8 de HU-012** se mantienen intactos: drawer con backdrop (<1024px), colapso a 72px en
  escritorio con `pTooltip`, agrupación por `TENANT_FRAME_GROUP_ORDER` sin acordeón, resaltado de
  ítem activo con `routerLinkActive` (`exact: false`), cierre del drawer al seleccionar en móvil,
  encabezado/pie sin cambios, Super Admin con el mismo componente, API pública sin cambios.
- **R9 (nuevo).** El cambio es puramente visual/estructural: ninguna lógica de
  `visibleItems`/`groupedItems`/`menuModel`/`collapsed`/`widthPx`/`onItemSelected`/
  `onDrawerVisibleChange` se modifica.
- **R10 (nuevo).** El color final percibido no cambia de familia (sigue siendo el violeta de
  marca, `--p-primary-color`); cambia cómo se le aplica (tokens/clases nativos del componente en
  vez de utilidades Tailwind con el alias `--panel-color-*`).

## 4. Fuera de alcance

- `SidebarComponent` legado (no se usa en ningún shell) — igual que HU-012 §4.
- Cambiar el preset/paleta de PrimeNG (`app-theme-preset.ts`) — sin cambios.
- `p-drawer`/`pTooltip`: sin cambios de estructura, solo se heredan los mismos tokens de Menu
  donde aplique (encabezado/pie del sidebar no son parte de `p-menu`, quedan igual).
- Verificación formal de Lighthouse/contraste (SC-006 de HU-012) — se confía en que los tokens
  semánticos del preset Lara (`navigation.item.color`, `navigation.submenu.label.color`, etc.) ya
  cumplen AA por diseño del tema; no se repite la auditoría manual que motivó R3 de HU-012 salvo
  que una revisión visual muestre un problema evidente.

## 5. Pruebas

- `tenant-sidebar.component.spec.ts` (461 líneas, base de regresión de HU-012): las aserciones que
  hoy buscan `var(--panel-color-primary-soft)` en `className` del link activo (líneas ~228, 242,
  262-263) se actualizan para reflejar la nueva clase/token de estado activo, sin tocar el resto
  del archivo (sigue siendo la fuente de verdad del comportamiento, ahora con la nueva aserción
  visual).

## 6. Preguntas abiertas

Ninguna (alcance confirmado con el usuario: también los colores deben salir del preset Lara, no
solo la estructura).
