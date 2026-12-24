# Spec: HU-011 — Adopción de `app-button` (PrimeNG/Lara) en el panel admin

## 1. Contexto

`specs/HU-006a/spec.md` R9 dejó expresamente fuera de alcance adoptar `app-button` en pantallas
existentes. Hoy (antes de esta historia) solo lo usan 3 páginas (`product-form`, `products-page`,
`categories-page`) y 2 componentes internos (`product-import-modal`, `category-form`); el resto
sigue con clases CSS por tema o Tailwind suelto. `app-button` ya se refactorizó para usar la
directiva `pButton` de PrimeNG por dentro (ver nota §7 de HU-006a y ADR 0002), con el mismo
contrato público.

Esta historia adopta `app-button` en las páginas del **panel admin**. Quedan fuera, a propósito,
las pantallas con marca/tema propio distinto del panel (decisión confirmada con el usuario):
auth (`auth-theme`), ajustes (`ajustes-theme` y los módulos que lo comparten), terminal de mesas
(`terminal-theme`) y todo el flujo cliente/QR (`diner-theme` y sus páginas sin tema propio pero
dentro de esa misma ruta pública).

## 2. Alcance — páginas incluidas (33)

```
account/pages/account-settings.component.ts
cash-register/pages/cash-page.component.ts
categories/pages/categories-page.component.ts
dashboard/pages/admin-dashboard.component.ts
dashboard/pages/module-unavailable-page.component.ts
inventory/pages/inventory-item-detail-page.component.ts
inventory/pages/inventory-page.component.ts
inventory/pages/purchase-view.component.ts
inventory/pages/suggested-purchase-page.component.ts
kitchen/pages/kitchen-board-page.component.ts
orders/pages/order-detail.component.ts
orders/pages/orders-page.component.ts
plan/pages/plan-summary-page.component.ts
presentations/pages/presentations-page.component.ts
products/pages/product-detail-page.component.ts
products/pages/product-form.component.ts        (ya usa app-button — se revisan botones sueltos)
products/pages/products-page.component.ts        (ya usa app-button — se revisan botones sueltos)
promotions/pages/promotions-page.component.ts
reports/pages/reports-page.component.ts
sales/pages/sales-page.component.ts
super-admin/pages/legal/legal-master-template-page.component.ts
super-admin/pages/legal/legal-platform-documents-page.component.ts
super-admin/pages/payment-method-catalog-page.component.ts
super-admin/pages/plans-page.component.ts
super-admin/pages/super-admin-audit-page.component.ts
super-admin/pages/super-admin-user-detail-page.component.ts
super-admin/pages/super-admin-users-page.component.ts
super-admin/pages/tenants-page.component.ts
suppliers/pages/supplier-detail-page.component.ts
suppliers/pages/suppliers-page.component.ts
tables/pages/table-qr-sheet.component.ts          (admin — ruta dashboard, no diner/terminal)
tables/pages/tables-page.component.ts             (gestión de mesas del staff, no terminal-theme)
users/pages/users-page.component.ts
```

## 3. Fuera de alcance (26 páginas) — no se tocan en esta historia

- `auth/pages/*` (4): login, forgot-password, reset-password, change-password (`auth-theme`).
- `settings/pages/*` + módulos que comparten `ajustes-theme` (6): `settings-page`, `tenant-info`,
  `settings/pages/legal/tenant-legal-document-page`, `unit-measures/pages/unit-measures-page`,
  `option-groups/pages/option-groups-page`, `sales/pages/payment-methods-page`.
- `tables/pages/*` con `terminal-theme` (3): `manual-order-page`, `table-order-detail`,
  `table-sessions`.
- Flujo cliente/QR, montado bajo las rutas públicas (`menu/t/:token`, `menu/qr/:token`,
  `legal/documento/:id` en `app.routes.ts`), sin layout de panel admin (13): `public-menu`
  (`diner-theme`), `diner-shell`, `expired-qr`, `legal-document-viewer`, y los 9 pasos de
  `tables/pages/checkout/*`.

Sus botones (`.auth-button`, `.aj-btn-primary`, `.dm-btn-primary`, Tailwind suelto) y el CSS que
los define en `styles.css` no se tocan ni se eliminan — quedan como están, documentados aquí como
deuda/decisión consciente, no como olvido.

## 4. Reglas de negocio

- **R1 (mapeo variante↔uso).** `primary` = la acción principal de la pantalla/sección (guardar,
  crear, confirmar, el único botón "fuerte" visible en ese grupo). `secondary` = acción
  secundaria junto a una primaria (cancelar, editar, volver). `ghost` = acciones terciarias o
  ícono-solo en barras de herramientas y filas de tabla (ver, más opciones, expandir). `danger` =
  acciones destructivas o irreversibles (eliminar, desactivar, anular).
- **R2 (tamaño).** `size="sm"` en botones dentro de filas de tabla/listas densas; `size="md"`
  (default) en el resto; `size="lg"` solo donde ya existía un control de altura
  `--control-h-lg` (48px) antes de esta historia.
- **R3 (accesibilidad — ícono-solo).** Todo botón que quede sin texto visible (`icon` sin
  `<ng-content>`) lleva `aria-label` explícito describiendo la acción (ej. `aria-label="Eliminar
  producto"`), tomado del `title`/`aria-label` que ya tuviera el `<button>` original si existía, o
  redactado de nuevo si no.
- **R4 (accesibilidad — type).** Se revisa cada `<button>` reemplazado: si el original era
  `type="submit"` dentro de un `<form>`, el `app-button` resultante mantiene `[type]="'submit'"`
  explícito (el default del componente es `'button'`, HU-006a R3 — evita convertir un submit real
  en no-submit por omisión).
- **R5 (estado).** `disabled`/`loading` del `app-button` nuevo se cablean a la misma señal/
  expresión que ya tenía el `<button>` original — no se agregan ni se quitan condiciones de
  habilitación existentes.
- **R6.** No se modifica ningún archivo de las 26 páginas de §3, ni `styles.css` en las reglas
  `.auth-theme`/`.ajustes-theme`/`.terminal-theme`/`.diner-theme` existentes.
- **R7.** Por cada módulo migrado se corren sus tests (`npm test` acotado a ese módulo) antes de
  pasar al siguiente; un commit `feat:` por módulo (o por página si el módulo es grande).
- **R8 (excepciones descubiertas en ejecución).** Dos clases de `<button>` se dejan sin migrar,
  aunque estén dentro de una página incluida en §2, porque `app-button` no las representa bien
  hoy:
  - **Controles segmentados/toggle** (grupos de pestañas tipo `[attr.aria-pressed]` o
    `role="radio"` dentro de `role="radiogroup"`, ej. los filtros de período de `reports-page`,
    el selector "Ver por" de `admin-dashboard`, los chips de tamaño de `product-form`): el modelo
    de variantes de `app-button` (primary/secondary/ghost/danger) no representa un estado
    "seleccionado" de grupo — forzarlo sería inventar un quinto estado fuera del contrato de
    HU-006a. Quedan con sus clases Tailwind actuales.
  - **Botones que depende de un atributo ARIA que `app-button` no reenvía al `<button>` nativo**
    (`aria-expanded`, `aria-controls`, `aria-pressed` sueltos) — hoy el único atributo que
    `app-button` expone al elemento real es `ariaLabel` (ver nota de HU-006a §7). Forzar la
    migración perdería ese atributo en el elemento que de verdad recibe el foco, empeorando la
    accesibilidad en vez de mejorarla (ej. el botón "Filtros" colapsable de `products-page`, móvil).
    Quedan nativos hasta que `app-button` soporte ese passthrough (fuera de alcance aquí).
  - **Trigger de un menú de acciones (overlay/dropdown)** con `cdkOverlayOrigin`/`aria-haspopup`
    (ej. "Exportar Inventario" y el botón "⚙" de fila en `inventory-page`, el trigger de acciones
    por fila en `promotions-page`): igual que el caso anterior, el atributo ARIA que señala el
    popup no se reenvía al `<button>` real. Quedan nativos.
  - **Ítems de un menú desplegable** (ej. Editar/Ajustar/Kardex/Proveedores/Activar-Desactivar en
    `inventory-page`, Configurar/Duplicar/cambio de estado/Eliminar en `promotions-page`): su
    layout es de ítem de lista — alineado a la izquierda, a todo el ancho, a veces con ícono +
    texto en una fila y detalle en otra — mientras que `app-button` solo soporta contenido
    centrado en una fila. Migrarlos rompería el layout visualmente. Quedan nativos.
  - **Controles con layout propio que no son un simple botón de texto**: un `role="switch"` (toggle
    "visible en QR" de `promotions-page`, consultado por su spec como `button[role="switch"]`) y
    una tarjeta-estadística con etiqueta + contador apilados en dos líneas usada como filtro
    ("Bajo mínimo" en `inventory-page` y el disclosure `toggleExpanded` de la fila de compra, cuyo
    contenido también se apila en vez de ir en una sola fila). El `<ng-content>` de `app-button`
    asume una fila flex centrada; forzar contenido apilado o un rol de switch rompería el control.
    Quedan nativos.

## 5. Fuera de alcance

- Las 26 páginas de §3 (quedan para una historia futura, si se decide).
- Eliminar el CSS muerto de `.auth-button`/`.aj-btn-primary`/`.dm-btn-primary` (sigue en uso por
  esas pantallas).
- Cambiar la paleta de PrimeNG más allá del color primario ya fijado en ADR 0002/HU-011 (Fase A).

## 6. Preguntas abiertas

Ninguna.
