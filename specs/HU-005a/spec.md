# Spec: HU-005a — Design tokens como fuente única de verdad visual

## 1. Contexto

`src/styles.css` tiene hoy **4 bloques de tokens redeclarados**, cada uno con su propio prefijo, en vez de una fuente única:

- `.panel-theme` (shell del panel, `--panel-color-*`, `--panel-font-*`)
- `.auth-theme` (login, spec 095, `--auth-*`)
- `.terminal-theme` (terminal de mesas, spec 131, `--terminal-color-*`, `--terminal-space-*`, `--terminal-radius-*`)
- `.ajustes-theme` (ajustes, spec 137, `--aj-color-*`, `--aj-radius-*`)

Se confirmó en código que los 4 bloques usan, en su variante clara, **los mismos valores literales** (ej. primario `#7c3aed`, error `#e11d48`, texto primario `#090d16`, radios 6/8/12/16px) bajo nombres distintos — es decir, es el mismo sistema de diseño copiado y pegado 4 veces con un prefijo distinto cada vez, no 4 sistemas distintos. `.panel-theme`, `.terminal-theme` y `.ajustes-theme` además tienen una variante oscura (`[data-theme='dark']`), también duplicada entre sí con los mismos valores; `.auth-theme` no tiene variante oscura (el login vive fuera del shell del panel y nunca entra en modo oscuro — esto se preserva, no se asume que deba agregarse una).

La carpeta `design/_ds/skeilopos-design-system-.../tokens/` que citan los comentarios de `styles.css` no existe en el repo: se entregó y aplicó fuera de control de versiones. Esta spec trae esos tokens de vuelta al repo como fuente versionada en `:root`.

**Decisión tomada (no es una pregunta abierta de esta spec):** los tokens consolidados viven como **CSS custom properties en `:root`** de `src/styles.css` (no se migra a Tailwind v4 `@theme`). Es el mecanismo que el proyecto ya usa (custom properties + `[data-theme='dark']`), y evita introducir un segundo mecanismo de theming en la misma iteración.

## 2. Criterios de aceptación

```gherkin
Escenario: Flujo feliz — cambiar el color primario desde un solo lugar
  Dado que existen los tokens centralizados de color (ej. `--color-primary`, `--color-surface`)
  Cuando el equipo cambia el valor de `--color-primary` en el archivo de tokens
  Entonces el cambio se refleja en todas las pantallas que lo consumen (auth, terminal de mesas, ajustes), sin editar ningún otro archivo

Escenario: Caso de error — una pantalla redeclara un token en vez de consumirlo
  Dado que existe el token `--color-primary` definido en la fuente única de tokens
  Cuando se agrega una regla CSS que define un valor de color hardcodeado (ej. `#3B82F6`) en lugar de `var(--color-primary)` dentro de un componente nuevo
  Entonces la revisión de código rechaza el cambio y exige usar el token existente
```

## 3. Reglas de negocio

- **R1.** Se crea en `:root` de `src/styles.css` un bloque único de tokens de **color, tipografía, espaciado, radios y sombras** (variante clara), con los valores ya confirmados como idénticos entre los 4 bloques actuales (ej. `--color-primary: #7c3aed`, `--color-error: #e11d48`, `--font-ui: 'Figtree', ...`, `--radius-md: 8px`). No se inventan valores nuevos: cada token de `:root` toma el valor literal que ya comparten hoy `.panel-theme`, `.auth-theme`, `.terminal-theme` y `.ajustes-theme`.
- **R2.** Se crea un único bloque de variante oscura, anidado en `.panel-theme[data-theme='dark']` (ver R6), con los valores ya confirmados como idénticos entre `.panel-theme[data-theme='dark']`, `.panel-theme[data-theme='dark'] .terminal-theme` y `.panel-theme[data-theme='dark'] .ajustes-theme`.
- **R3.** `.panel-theme`, `.terminal-theme` y `.ajustes-theme` **dejan de redeclarar valores literales**: sus custom properties (`--panel-color-primary`, `--terminal-color-primary`, `--aj-color-primary`, etc.) pasan a ser alias de los tokens centrales (ej. `--terminal-color-primary: var(--color-primary);`). Esta historia **no renombra** las variables que ya consumen los componentes existentes (ej. `.auth-theme .auth-button` sigue leyendo `var(--auth-primary)`) — eso implicaría tocar cada componente y es trabajo de HU-005d/HU-005e, no de esta historia. Aquí solo se elimina la duplicación de *valores*, no de *nombres*.
- **R4.** `.auth-theme` no recibe variante oscura en esta historia (preserva el comportamiento actual: el login no tiene modo oscuro). Agregarla sería un requisito nuevo no pedido — si se necesita, se pregunta antes de asumirlo.
- **R5 (hallazgo real, resuelto).** El nombre de token `surface` **no significa lo mismo** entre bloques hoy: en `.panel-theme[data-theme='dark']`, `--panel-color-surface` es el fondo de página (`#111827`) y `--panel-color-surface-card` es la tarjeta (`#1e293b`); en `.terminal-theme`/`.ajustes-theme` (claro y oscuro) es al revés — `--terminal-color-surface`/`--aj-color-surface` es la tarjeta (`#1e293b` en oscuro) y `--terminal-color-surface-soft`/`--aj-color-surface-soft` es el fondo de página (`#111827` en oscuro). Los *valores* son consistentes entre bloques (siempre los mismos 2 colores), pero el *nombre* que apunta a cada uno está invertido. **Decisión:** el token central adopta la convención de `.panel-theme` (el shell raíz que envuelve a los otros 3): `--color-surface` = fondo de página, `--color-surface-card` = tarjeta. `.terminal-theme` y `.ajustes-theme` invierten el mapeo al conectarse a los tokens centrales (ej. `--terminal-color-surface: var(--color-surface-card)`, `--terminal-color-surface-soft: var(--color-surface)`).
- **R6 (decidido).** La variante oscura de los tokens centrales se declara anidada en `.panel-theme[data-theme='dark']` (no en `:root[data-theme='dark']`): es donde `PanelThemeService` ya escribe el atributo hoy, y así esta historia no toca ese servicio.
- **R7 (decidido).** Los tokens centrales (claro y oscuro) viven en un archivo nuevo `src/styles/tokens.css`, importado desde `src/styles.css`. Deja un lugar fijo para que HU-005b (espaciado) y HU-005c (tipografía) sigan agregando tokens sin seguir creciendo el archivo de 1511 líneas.

## 4. Contrato

**Tokens de `:root` (variante clara) — nombres mínimos a crear, basados en los valores ya duplicados en los 4 bloques:**

```
/* Color */
--color-primary, --color-primary-active, --color-primary-soft, --color-primary-text, --color-primary-border
--color-canvas, --color-surface, --color-surface-card, --color-surface-elevated   /* convención panel-theme: surface=página, surface-card=tarjeta (R5) */
--color-border, --color-border-strong
--color-text-primary, --color-text-secondary, --color-text-muted, --color-text-subtle
--color-on-primary
--color-success, --color-success-soft
--color-warning, --color-warning-soft
--color-error, --color-error-active, --color-error-soft
--color-info, --color-info-soft
--color-overlay-hover

/* Tipografía */
--font-display: 'Sora', ui-sans-serif, system-ui, sans-serif
--font-ui: 'Figtree', ui-sans-serif, system-ui, sans-serif
--tracking-display: -0.02em
--tracking-caps: 0.08em

/* Espaciado (de .terminal-theme, el único de los 3 que ya lo tenía tokenizado) */
--space-xxs: 4px, --space-xs: 8px, --space-sm: 12px, --space-md: 16px, --space-lg: 24px, --space-xl: 32px

/* Radios */
--radius-xs: 4px, --radius-sm: 6px, --radius-md: 8px, --radius-lg: 12px, --radius-xl: 16px, --radius-pill: 9999px

/* Sombras */
--shadow-overlay, --shadow-dropdown
--focus-ring-input: 0 0 0 3px rgba(124, 58, 237, 0.18)
```

**Variante oscura:** mismo set de nombres, bajo el selector que resuelva Q1, con los valores ya confirmados en `.panel-theme[data-theme='dark']` / `.terminal-theme` oscuro / `.ajustes-theme` oscuro (ej. `--color-success: #00ff87`, `--color-canvas: #090d16`).

**Alias por tema (ejemplo con `.terminal-theme`):**

```css
.terminal-theme {
  --terminal-color-primary: var(--color-primary);
  --terminal-space-md: var(--space-md);
  /* ... resto de las ~35 variables actuales, cada una apuntando a su token central */
}
```

## 5. Fuera de alcance

- Renombrar las variables que hoy consumen los componentes (`--auth-*`, `--terminal-color-*`, `--aj-*`) — HU-005d/HU-005e.
- Migrar a Tailwind v4 `@theme` (decisión tomada: se queda en custom properties de `:root`).
- Agregar variante oscura a `.auth-theme` (R4) — no pedido.
- Tocar componentes fuera de `styles.css` (Atomic Design, librería de componentes) — HU-005d/HU-005e.
- Accesibilidad (contraste WCAG de los tokens) — HU-005f, aunque esta historia no introduce ningún valor nuevo de color (todos ya están en producción hoy).

## 6. Preguntas abiertas

Ninguna: Q1–Q3 se resolvieron y quedaron incorporadas en R5–R7 y en el contrato (§4).
