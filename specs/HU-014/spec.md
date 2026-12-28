# Spec: HU-014 — Extender `app-button` a caja/mesa/terminal/ajustes + corregir el primario de PrimeNG

## 1. Contexto

`specs/HU-011/spec.md` adoptó `app-button` en las 33 páginas del panel admin, dejando
expresamente fuera `auth-theme`, `ajustes-theme`, `terminal-theme` (mesas/terminal) y
`diner-theme`/flujo público. El usuario pidió revertir parte de esa exclusión: `app-button`
también en **caja** (`cash-register`), **mesa/terminal de mesa/crear pedido** (`tables`, incluida
`terminal-theme`) y **ajustes** (`settings`, parcial) — y corregir el color primario de PrimeNG,
que en modo claro se veía más claro de lo que usa el resto del sistema.

Esta historia amplía el propio alcance de HU-011 (no lo contradice): reutiliza sus reglas R1-R7
sin repetirlas, y agrega R8 propias donde `terminal-theme` tuvo casos nuevos.

## 2. Fase A — Color primario de PrimeNG

**Causa:** Lara mapea el relleno del botón primario en modo claro a `colorScheme.light.primary.color
= {primary.500}` (hover en 600, active en 700) — pero `tokens.css` define `--color-primary:
#7c3aed` (el **600** de la escala) como tono "normal", no como hover. El botón de PrimeNG pintaba
con el 500 (`#8b5cf6`, más claro/desaturado) en vez del 600 que el resto del sistema ya usa.

**Fix** (`src/app/core/primeng/app-theme-preset.ts`): se agrega a `semantic.colorScheme.light.primary`
el override `color: '{primary.600}'`, `hoverColor: '{primary.700}'`, `activeColor: '{primary.800}'`
— alineado con `--color-primary`/`--color-primary-active` (600/700). `darkModeSelector` ya está en
`false`, así que no hizo falta tocar `colorScheme.dark`.

## 3. Fase B — `cash-register` (caja)

Migrados a `app-button`: `cash-overview`, `cash-report`, `cash-history`, `cash-movement-modal`,
`cash-dashboard`, `cash-open`, `cash-arqueo-modal` (`cash-page.component.ts`, su contenedor, ya
usaba `app-button` desde HU-011). El toggle "Tabla"/"Línea de tiempo" de `cash-dashboard` queda
nativo (R8 de HU-011, segmented control).

## 4. Fase C — `tables` (mesa/terminal, subconjunto seguro)

Migrados: `table-sessions`, `table-order-detail`, `pos-checkout-panel` +
`payment-attempt-review-panel`, `payment-input`, `session-bill-panel`, `product-select-pos`,
`pos-catalog-drawer`, `table-form` (con su primer test de caracterización, no tenía spec),
`table-qr`. `order-summary-card` y `pos-tables-panel` se revisaron y no necesitaron cambios (el
primero es un único `<button>` que ES la tarjeta completa, R8; el segundo no tiene botones).

**No migrados, a propósito** (shared con el menú QR del comensal, decisión confirmada con el
usuario): `quantity-stepper.component.ts`, `addition-row.component.ts`.

## 5. Fase D — Triage y migración de `manual-order-page`/`pos-order-panel`

`specs/HU-003a/spec.md` (Q1) marcaba `manual-order-page.component.spec.ts` (54/85 fallando) y
`pos-order-panel.component.spec.ts` (9/54 fallando) como no confiables para caracterizar el
comportamiento actual. Se triajearon test por test antes de tocar ningún botón de esas pantallas
(regla de CLAUDE.md: "antes de modificar un flujo sin tests, crea primero un test de
caracterización").

### 5.1 Resultado del triage

**`pos-order-panel.component.spec.ts` (9 fallos → 0):**
- 2 fallos "Marcar pedido listo": spec desactualizada — ese botón se retiró (commit `619187e`) y
  fue reemplazado por la acción única "Entregar" (`deliverOrder`, spec 147 FR-002), documentado en
  `pos-terminal.store.ts`. Se actualizan las aserciones al texto vigente.
- 1 fallo por `findButton('Volver a la lista')`: el helper usaba igualdad estricta de
  `textContent`, rota por el ligature de Material Icons que antepone `app-button` (misma clase de
  bug ya corregida en `pos-catalog-drawer.component.spec.ts` en Fase C) — se cambia a `.includes`.
- 6 fallos "`/table-sessions` not found": `loadSessionBill()` ya no pide `/table-sessions` sin
  filtro para resolver la sesión activa — lee `activeSessionId()`, poblado por `reloadOrders()`
  (refactor ya presente en el código, documentado ahí). Estos tests no pasan por `reloadOrders()`,
  así que no disparan ningún fetch; se retiran los `flush()` ya inexistentes.

**`manual-order-page.component.spec.ts` (54 fallos → 0):**
- 48 fallos: mismo caso que arriba — esta pantalla nunca pasa `tableId` a `store.init()` (siempre
  arma un pedido nuevo, nunca sigue uno existente) y `store.init()` está mockeado en el spec, así
  que tampoco corre `reloadOrders()`/`loadTables()`; `selectTable()` → `loadSessionBill()` no
  dispara ningún fetch. Se retiran los `flush()` de `/table-sessions`.
- 6 fallos, bugs reales (confirmados y corregidos, no solo documentados):
  1. **Imagen del selector del cajero.** La spec (commit `eea3d4c`, 2026-10-23) decía que
     `product-select-pos` nunca mostraba la foto del producto. Quedó desactualizada por un cambio
     posterior (`6ba919a`/`6ed190f`, 2026-12-10) que, a pedido del usuario, sí la muestra cuando el
     producto la tiene. Se actualiza la aserción.
  2. **Tabs no deshabilitados con mesa ocupada (spec 126).** `mesaConPedidoExistente()` depende
     siempre de `?existente=1` (lo pone quien navega aquí, nunca se deriva de `store.orders()`,
     para evitar parpadeo antes de que resuelva la carga) — el test simulaba la mesa ocupada con
     datos pero nunca pasaba ese query param. Se agrega soporte para `existente` en el helper
     `createComponent()` del spec.
  3. **Falta "Eliminar ítem" en el "−" del carrito al llegar a 1.** El componente documentaba la
     intención pero el `minusLabel` quedaba fijo en "Quitar uno"; se vuelve condicional, y
     `quantity-stepper.component.ts` gana un `[attr.title]` (antes solo `aria-label`).
  4. **`min_qty` se aplicaba siempre, no solo desde "Promociones".** `product-select-pos` arrancaba
     la cantidad en `min_qty` de la promoción de paquete sin mirar `fromPromotions`, inconsistente
     con `minQty()`/`resyncQuantityForPromotions()` (que sí lo exigen) — rompía T038/T039 y, en
     cadena, el test "reabrir el modal para el mismo producto" (que asumía una ruta de 2
     adiciones de 1 unidad, imposible con `min_qty` forzado en cada apertura). Se corrige el gate;
     se actualiza el test de reapertura para reflejar la divulgación progresiva de
     `addition-row.component.ts` (commit `6ed190f`: en 0 no se pinta ningún contador, solo el "+").

### 5.2 Migración de botones

Con ambos specs en verde, se migraron los botones de los dos archivos:

- `manual-order-page.component.ts` (9 de 18 reales): "Volver a la Terminal de Mesas", cerrar hoja
  "Tu pedido", "Crear orden" (CTA de la barra fija móvil), "Quitar" (ítem agotado), "Listo"
  (guardar nota), "Nota", "Editar" (reabre modal), "Crear pedido" (CTA principal), "Regresar".
- `pos-order-panel.component.ts` (16 de 17): Recibir/Entregar/Enviar a cocina/Dividir cuenta,
  "Nueva cuenta" (pestañas), Quitar/Eliminar (línea), Mover a cuenta…/Nueva cuenta/Anular (por
  línea persistida), Confirmar/Cancelar (de los 2 pickers inline), "＋ Agregar producto", "Guardar
  pedido".

## 6. Reglas de negocio (además de R1-R7 de HU-011)

- **R8 (`terminal-theme`).** Quedan nativos, mismo criterio de HU-011 §4 R8:
  - Controles segmentados: tabs de navegación de categorías ("Todos"/"Promociones"/categoría),
    tabs de tipo de orden (Mesa/Para llevar/Domicilio), pestañas "Pedido N" (`role="tab"`).
  - Layout no-fila-centrada: la tarjeta de producto del catálogo (celda de grid, multi-línea), la
    barra "Ver pedido" (ícono + 2 líneas de texto), la caja "nota ya guardada" (fila ancha,
    multi-línea).
- **R9 (atributo `title` no reenviado).** Confirmado de nuevo (ya documentado en HU-011 §4 R8,
  nota de HU-006a §7): `app-button` solo reenvía `ariaLabel` al `<button>` nativo interno, nunca
  `title`. Donde un test dependía de `[title="..."]` sobre el botón migrado (el "Editar" de
  `manual-order-page`), se reemplaza por `ariaLabel` + se actualiza el test a
  `[aria-label="..."]` — mismo criterio ya usado en `pos-checkout-panel` (HU-014 Fase C).
- **R10 (selector de test cuando `app-button` agrega una capa de DOM).** Donde un test llegaba al
  contenedor shrink-0/padre de un botón vía `.parentElement`, se cambia a `.closest(selector)`:
  `app-button` interpone su propio elemento host entre el `<button>` real y el contenedor que el
  test necesita inspeccionar.

## 7. Fuera de alcance

- `settings/pages/unit-measures-page.component.ts`, `option-groups/pages/option-groups-page.component.ts`,
  `sales/pages/payment-methods-page.component.ts` (comparten `.ajustes-theme` pero no se tocan).
- `quantity-stepper.component.ts`, `addition-row.component.ts` (shared con `diner-theme`, el menú
  QR del comensal).
- `auth-theme` y todo el flujo público/`diner-theme` (sin cambios, igual que HU-011).

## 8. Preguntas abiertas

Ninguna — los 6 bugs reales descubiertos en el triage de Fase D se investigaron y corrigieron
dentro de esta misma historia (confirmados con evidencia de código/commits, no se asumió nada).
