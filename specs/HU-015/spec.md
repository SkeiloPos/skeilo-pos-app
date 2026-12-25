# Spec: HU-015 — Theming único con el preset Lara (light/dark) de PrimeNG, sin paleta custom

## 1. Contexto

`docs/adr/0002-libreria-componentes-primeng.md` adoptó PrimeNG con preset Lara solo para
componentes nuevos, dejando expresamente fuera las pantallas existentes y su sistema de color
propio (`src/styles/tokens.css` + los 4 "theme shells" de `src/styles.css`:
`.auth-theme`, `.panel-theme`, `.terminal-theme`, `.ajustes-theme`), con `darkModeSelector: false`
(ADR 0002: "no existía un sistema de modo oscuro").

Eso cambió parcialmente con `PanelThemeService`
(`src/app/modules/dashboard/layout/panel-theme.service.ts`): ya existe un toggle claro/oscuro
real, pero solo para `.panel-theme` (dashboard admin) — `.auth-theme`, `.terminal-theme`,
`.ajustes-theme` y el menú QR del comensal (`diner-theme`) no tienen variante oscura, y los
componentes PrimeNG (botones, inputs, tablas) nunca cambian de modo porque
`darkModeSelector: false`.

El usuario pidió explícitamente: usar los temas light/dark **oficiales de Lara** en **todo el
sistema** y **eliminar cualquier paleta de color custom**. Esta historia amplía el alcance del
ADR 0002 (ver `docs/adr/0003-theming-unico-lara.md`) porque lo pide de forma explícita, cumpliendo
la condición que el propio ADR 0002 dejó puesta para ese cambio.

## 2. Decisión de enfoque: `tokens.css` como alias de las variables de Lara

Reescribir a mano las ~300 plantillas que hoy consumen `var(--color-*)` para que hablen
directamente con clases/tokens de PrimeNG sería un rewrite masivo, sin tests de caracterización
posibles para "color" y de alto riesgo de regresión visual sin poder revisarlas todas a mano en
una sola sesión.

En su lugar, `src/styles/tokens.css` deja de declarar valores hex propios y pasa a ser una capa de
alias: cada `--color-*` apunta a la variable real que PrimeNG genera para el preset Lara
(`var(--p-primary-color)`, `var(--p-surface-0)`, `var(--p-text-color)`, `var(--p-red-500)`, etc.).
Con eso:

- Cero paleta de color propia: cualquier color que la app pinta viene de Lara.
- Cero segundo sistema de dark mode: `var(--p-*)` ya cambia solo según la clase `.p-dark` en
  `<html>`, sin que `tokens.css` necesite una copia `[data-theme='dark']` de cada valor.
- Los ~300 archivos que consumen `var(--color-primary)`, `var(--color-surface)`, etc. siguen
  funcionando sin tocarlos: no saben que el valor ahora viene de Lara.

Lo que **no** es "tema de color" se mantiene en `tokens.css` tal cual (tipografía, radios,
medidas de control): `--font-display`, `--font-ui`, `--radius-*`, `--control-h-lg`, `--touch-min`
y los `--text-*`. Estos tokens no tienen variante light/dark hoy y la historia no lo pide.

## 3. Reglas

- **R1.** `app-theme-preset.ts` conserva el override de `primary` (violeta de marca) — es
  personalización oficial de un token de Lara, no un tema paralelo. `colorScheme.dark` no se
  declara a mano para color de marca: lo resuelve Lara. Único override adicional (pedido del
  usuario, post-entrega de esta historia): `surface` fijado a la paleta `slate` en ambos modos
  (`palette('{slate}')`), para que no cambie de familia de gris al pasar de claro a oscuro — Lara
  por defecto usa `slate` en claro pero `zinc` en oscuro.
- **R2.** `app.config.ts`: `darkModeSelector` pasa de `false` a `'.p-dark'`.
- **R3.** `PanelThemeService` (o su sucesor) sigue siendo el único origen de verdad de
  light/dark, ahora para toda la app: añade/quita `.p-dark` en `<html>` junto con el
  `data-theme` que ya escribe (se conserva, no se borra, porque `styles.css` aún lo usa como
  selector de los 4 shells).
- **R4.** El script inline anti-flash de `index.html` aplica `.p-dark` antes del primer pintado,
  igual que ya hace con `data-theme`.
- **R5.** `tokens.css`: cada `--color-*` se reescribe como alias `var(--p-*)`. Se borra el bloque
  `.panel-theme[data-theme='dark'] { ... }` completo (ya no hace falta: la variable de Lara cambia
  sola).
- **R6.** `styles.css`: cualquier color hardcodeado dentro de los 4 shells (fuera de
  `var(--color-*)`) se reemplaza por el token de `tokens.css` correspondiente. Los bloques
  `[data-theme='dark']` que solo reafirman valores que R5 ya resuelve se eliminan.
- **R7.** Hex sueltos en `src/app/**/*.ts|html` (fuera de `tokens.css`/`styles.css`) se
  reemplazan por el `var(--color-*)`/clase Tailwind que ya mapea a ese token, cuando corresponde a
  color de marca/estado/superficie — no SVGs decorativos ni datos.
- **R8.** Las 4 pantallas (`auth-theme`, `panel-theme`, `terminal-theme`, `ajustes-theme`) y el
  menú QR del comensal quedan con dark mode funcional tras el cambio, aunque antes solo
  `panel-theme` lo tuviera — es la consecuencia esperada de que el modo ahora es global.

## 4. Verificación

- `npm test` (Vitest) no debe romperse; ningún test debe fijar un valor hex exacto de color (si lo
  hace, se revisa caso por caso: el comportamiento importa, no el hex).
- Revisión visual manual en claro y oscuro: login, dashboard, terminal/POS, ajustes, menú QR del
  comensal, y el toggle de tema en `tenant-header`/`tenant-sidebar`.
- Los componentes PrimeNG (botones, inputs, tablas, diálogos) deben cambiar de modo junto con el
  resto de la pantalla — antes no cambiaban nunca.

## 5. Fuera de alcance

- Cambiar la tipografía, radios o escala de espaciado (no son "tema light/dark").
- Rediseñar la disposición/estructura de ninguna pantalla: solo color.
- Añadir un selector de tema distinto al toggle que ya existe en `tenant-header`.
