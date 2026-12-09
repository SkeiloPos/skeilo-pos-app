# Spec: HU-005c — Jerarquía tipográfica estandarizada

## 1. Contexto

A diferencia de los tokens de color (HU-005a, idénticos entre los 4 bloques), la tipografía **no está duplicada de forma idéntica**: cada "mini-rediseño" define su propio tamaño para el mismo rol, con valores distintos. Se auditaron, en código, los 3 bloques con clases tipográficas propias en `src/styles.css`:

- `.auth-theme` (spec 095, login)
- `.ajustes-theme` (spec 137, ajustes)
- **`.diner-theme`** (menú QR del comensal) — un **cuarto bloque no citado en las notas de HU-005**, con paleta propia (`--dm-color-*`, deliberadamente distinta de la de los otros 3, confirmado en su propio comentario: "no se inventan colores nuevos, solo se fijan a variable" sobre lo que ya estaba hardcodeado en ese flujo). No se reabre su paleta (eso sería HU-005a retroactivo); esta historia solo toca su tipografía.

**Inconsistencias reales encontradas (resueltas con el usuario, no asumidas):**

- Título de página: `.auth-title` = 30px, `.aj-page-title` = 32px. Mismo rol, tamaño distinto. **Decisión: 32px** (convención de ajustes, el rediseño más reciente). `.auth-title` cambia de 30 a 32px.
- Badge corto (`.dm-badge`, ej. "AGOTADO"/"PROMO") = **11px/700** — por debajo de cualquier otro texto del sistema (el siguiente más chico es 12px, `.aj-badge`). **Decisión: sube a 12px**, mismo tamaño que `.aj-badge`. El peso 700 (más grueso que los 600 del resto de labels) se conserva deliberadamente — es específico de este badge, no se generaliza.

**Letter-spacing ya centralizado:** `--tracking-display` (-0.02em, usado en todos los títulos) y `--tracking-caps` (0.08em, usado en `.aj-th`) ya existen en `src/styles/tokens.css` desde HU-005a — esta historia los reutiliza, no los redefine.

**Roles que NO se tokenizan en esta historia (se documentan como hallazgo, no se les asigna un valor inventado):**
- `.auth-subtitle` no declara `font-size` propio hoy (hereda el tamaño por defecto del navegador/`body`). Asignarle un tamaño sería un cambio de comportamiento no pedido — queda igual.
- `.aj-pill-toggle` (13px/600) no coincide exactamente con ningún otro rol ya repetido (13px existe en `.aj-row-desc`, pero con peso 400, no 600) — con un solo consumidor, no amerita un token nuevo todavía (se tokeniza si se repite en otra pantalla).
- `.aj-row-title` (16px/600, "título de fila" dentro de Ajustes) también tiene un único consumidor — mismo criterio, queda con su valor literal actual, sin token.

## 2. Criterios de aceptación

```gherkin
Escenario: Flujo feliz — un título nuevo usa el estilo tipográfico estandarizado
  Dado que existen los estilos tipográficos definidos (ej. `.text-heading-lg`, `.text-body`, `.text-label`)
  Cuando el equipo agrega un título de sección en una pantalla nueva del módulo de reportes
  Entonces el título usa la clase/token `.text-heading-lg` (familia, peso, tamaño, line-height y letter-spacing definidos ahí), sin declarar un `font-size` o `font-weight` propio

Escenario: Caso de error — un párrafo usa un tamaño de fuente menor al mínimo legible definido
  Dado que la jerarquía tipográfica define un tamaño mínimo de 14px para texto de cuerpo
  Cuando un desarrollador agrega un párrafo con `font-size: 11px`
  Entonces la revisión de código lo rechaza por no cumplir el tamaño mínimo legible de la jerarquía
```

## 3. Reglas de negocio

- **R1.** Se crean en `src/styles/tokens.css` tokens de tamaño/line-height/peso para los roles realmente repetidos entre los 4 bloques, a partir de los valores ya confirmados en código (ver §4). No se migran a una clase de utilidad (`.text-heading-lg` como clase CSS reusable, tal como la describe el Gherkin) en esta historia: eso implica tocar el HTML/plantillas de cada consumidor, que es trabajo de HU-005d (Atomic Design) — aquí los 4 temas siguen usando sus propias clases (`.auth-title`, `.aj-page-title`, etc.), que pasan a *consumir* estos tokens en vez de declarar el tamaño literal.
- **R2 (decidido).** `--text-heading-lg` = 32px/line-height 1.2/weight 600/`letter-spacing: var(--tracking-display)`. `.auth-title` cambia su `font-size` de 30px a 32px (único cambio visual de esta historia); `.aj-page-title` queda igual.
- **R3 (decidido).** `.dm-badge` sube de `font-size: 11px` a `font-size: 12px` (alias de `--text-label-sm`), conservando `font-weight: 700` como excepción local documentada (no es parte del token compartido, que es weight 600).
- **R4.** El rol "texto de cuerpo" (`--text-body`, 16px/1.5/400) y "texto de cuerpo secundario / ayuda" (`--text-body-sm`, 13px/1.5/400) son dos tokens distintos, no una escala continua: cubren `.auth-brand-text` y `.aj-row-desc` respectivamente, los dos únicos consumidores reales de texto de cuerpo (400) hoy.
- **R5.** `.auth-subtitle` y `.aj-pill-toggle` no se tocan (ver Contexto) — no se les asigna un token nuevo sin un segundo consumidor real que confirme el rol.

## 4. Contrato

**Tokens nuevos en `src/styles/tokens.css` (`:root`, sin variante oscura — la tipografía no cambia entre temas):**

```css
--text-display-size: 36px;    /* .auth-brand-title (panel de marca, sin cambios) */
--text-display-line: 1.15;
--text-display-weight: 600;

--text-heading-lg-size: 32px;  /* .auth-title (cambia de 30→32px), .aj-page-title */
--text-heading-lg-line: 1.2;
--text-heading-lg-weight: 600;

--text-body-size: 16px;        /* .auth-brand-text */
--text-body-line: 1.5;
--text-body-weight: 400;

--text-body-sm-size: 13px;     /* .aj-row-desc */
--text-body-sm-line: 1.5;
--text-body-sm-weight: 400;

--text-label-size: 14px;       /* .auth-field-label, .auth-link-inline, .auth-alert, .dm-tab */
--text-label-weight: 600;

--text-label-sm-size: 12px;    /* .aj-badge, .aj-th (+ tracking-caps), .dm-badge (cambia de 11→12px) */
--text-label-sm-weight: 600;
```

(`letter-spacing` de los títulos reutiliza `var(--tracking-display)`, ya existente; `.aj-th` reutiliza `var(--tracking-caps)`, ya existente — ninguno se redefine aquí.)

**Alias en `styles.css` (ejemplo, `.auth-theme .auth-title`):**

```css
.auth-theme .auth-title {
  font-size: var(--text-heading-lg-size);
  line-height: var(--text-heading-lg-line);
  font-weight: var(--text-heading-lg-weight);
  letter-spacing: var(--tracking-display);
}
```

## 5. Fuera de alcance

- Clases de utilidad reusables (`.text-heading-lg` como clase CSS, según el Gherkin) y su adopción en pantallas nuevas — HU-005d/HU-005e.
- Tamaño mínimo legible como regla de lint automática — se documenta como convención (ningún texto de cuerpo nuevo baja de 13px, ningún label baja de 12px), no se implementa un lint.
- Asignar tamaño a `.auth-subtitle` o tokenizar `.aj-pill-toggle` (R5).
- Tocar la paleta de color de `.diner-theme` (sigue fuera del alcance de HU-005a).
- Tipografía de botones (`.auth-button`, `.aj-btn-*`) — son component styles, no jerarquía de texto (HU-005e).

## 6. Preguntas abiertas

Ninguna.
