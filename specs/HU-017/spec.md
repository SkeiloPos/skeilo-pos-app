# Spec: HU-017 — Restyle del `p-menu` del sidebar a estructura/tokens nativos de PrimeNG (Lara)

> **Ajuste (2026-12-25):** la primera versión de esta historia mantuvo clases propias
> (`sidebar-menu-item-link`, `sidebar-menu-item-icon`, `sidebar-menu-submenu-label`) con un
> bloque `styles` en el componente que fijaba el color vía tokens nativos "a mano". El usuario
> revisó el resultado visual y pidió ir más lejos: **cero clases/CSS propios**, usar el `p-menu`
> tal cual su propia documentación/código fuente lo da por defecto. Las secciones 2 y 3 quedan
> reemplazadas por lo siguiente; se conserva el resto del documento (contexto, fuera de alcance,
> pruebas) sin cambios de fondo.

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

- Los templates `#item` y `#submenuheader` de `p-menu` en `tenant-sidebar.component.ts` quedan
  **sin ninguna clase ni CSS propios**: se limitan a reproducir el template por defecto que el
  propio código fuente de PrimeNG usa para un ítem con `routerLink` (`primeng/fesm2022/
  primeng-menu.mjs`) — mismas clases (`p-menu-item-link`, `p-menu-item-icon`, `p-menu-item-label`)
  y mismo `routerLinkActive="p-menu-item-link-active"` (el nombre que PrimeNG usa para esa marca,
  sin estilo propio — lo deja para que la app lo pinte, cosa que esta historia **no** hace). Color,
  fondo, hover, padding, radio y gap del ítem y del header de grupo (`p-menu-submenu-label`, en el
  `<li>` que ya pone PrimeNG) quedan 100% a cargo del CSS nativo del componente (preset Lara) —
  cero overrides.
- Se elimina la barra de acento del ítem activo (franja de 3px): era un agregado propio, no algo
  que trae `p-menu`.
- Se conserva `app-icon` (SVG propio) en el slot de ícono porque `MenuItem.icon` solo admite una
  clase de fuente de íconos (`pi pi-*`, que este proyecto no usa) — es la única desviación
  obligada del template por defecto. Por la misma razón se le da un tamaño explícito
  (`w-[18px] h-[18px]`) al `<span class="p-menu-item-icon">`: `app-icon` es
  `host: { class: 'inline-flex w-full h-full' }`, así que sin una medida en el contenedor el SVG
  colapsa a 0 — no es una decisión de estilo, es requisito para que el ícono exista en el DOM.
- **Consecuencia aceptada:** sin CSS propio para `.p-menu-item-link-active`, el ítem de la ruta
  activa no tiene ningún resaltado visual más allá de lo que ya traiga PrimeNG (que no estiliza esa
  clase por defecto) — se pidió explícitamente "tal cual la documentación", y los ejemplos de esa
  documentación no resuelven "ruta activa de una SPA real". Si hace falta distinguir la página
  activa, es una historia futura explícita, no implícita en esta.

## 3. Reglas de negocio — comportamiento a preservar (sin cambios, ver HU-012 §3)

- **R1-R8 de HU-012** se mantienen intactos: drawer con backdrop (<1024px), colapso a 72px en
  escritorio con `pTooltip`, agrupación por `TENANT_FRAME_GROUP_ORDER` sin acordeón, cierre del
  drawer al seleccionar en móvil, encabezado/pie sin cambios, Super Admin con el mismo componente,
  API pública sin cambios. **Excepción expresa a R4** (resaltado visual del ítem activo): se
  retira, ver §2.
- **R9.** El cambio es puramente visual/estructural: ninguna lógica de
  `visibleItems`/`groupedItems`/`menuModel`/`collapsed`/`widthPx`/`onItemSelected`/
  `onDrawerVisibleChange` se modifica.
- **R10.** Cero clases o reglas CSS propias para el ítem/header del `p-menu` (ni Tailwind ni un
  bloque `styles` del componente) — todo el pintado sale del CSS nativo del preset Lara.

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
