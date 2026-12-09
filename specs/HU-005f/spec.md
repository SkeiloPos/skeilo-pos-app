# Spec: HU-005f — Accesibilidad y usabilidad del sistema de diseño (WCAG 2.2 AA)

## 1. Contexto

La historia deja abiertos, a propósito, el método de auditoría (automatizado vs. manual) y el
alcance (todo el POS vs. solo el sistema de diseño). **Decisión confirmada con el equipo:**
cálculo manual de contraste WCAG (no se instala axe-core/Lighthouse — no estaban en el repo, y
agregar una herramienta nueva es una decisión aparte), con alcance acotado a los tokens y
componentes de HU-005a/c/e (no las ~49 pantallas fuera del sistema de diseño — ese es un trabajo
de auditoría módulo por módulo, no de esta historia).

Resultado completo del cálculo: `docs/sistema-diseno/accesibilidad.md`.

**Hallazgos reales y decisiones:**
1. **Anillo de foco `indigo-400`** (password-input, money-input, pagination-bar) medía 2.98:1 en
   claro — bajo el 3:1 mínimo de WCAG 2.2 para indicadores de foco. **Corregido** a `indigo-500`.
2. **`--color-error` en oscuro, usado como texto real** en `.terminal-theme` (10 usos confirmados
   en `manual-order-page.component.ts`/`pos-checkout-panel.component.ts`) y `.ajustes-theme` (3
   usos) medía 3.98:1 — bajo 4.5:1 para texto normal. `.panel-theme` ya tenía, desde antes de
   HU-005a, la misma corrección (`#fb7185`) para este mismo problema. **Corregido**: se extendió
   la misma excepción a `.terminal-theme` y `.ajustes-theme` (oscuro).
3. **`--color-text-subtle`** (2.56:1 claro / 3.07:1 oscuro) también queda bajo 4.5:1, pero no tiene
   ningún consumidor directo como texto dentro de `styles.css` — solo alimenta el puente de
   Tailwind `gray-400`/`slate-400` en oscuro, consumido por ~18 módulos de tenant fuera del
   alcance de esta historia. **Documentado como gap, no corregido** (ver nota 1 del documento).

## 2. Criterios de aceptación

```gherkin
Escenario: Flujo feliz — Tomás navega el formulario de apertura de caja solo con teclado
  Dado que Tomás abre el formulario de apertura de caja sin usar el mouse
  Cuando presiona Tab repetidamente para moverse entre los campos y el botón "Abrir caja"
  Entonces cada campo y botón muestra un indicador de foco visible, en el orden lógico del formulario, y puede confirmar la apertura de caja sin tocar el mouse

Escenario: Caso de error — un componente nuevo no cumple el contraste mínimo de color
  Dado que el token de color de texto secundario sobre fondo claro tiene un contraste de 2.8:1
  Cuando se audita ese componente contra el criterio WCAG 2.2 AA de contraste mínimo (4.5:1 para texto normal)
  Entonces la auditoría lo marca como incumplimiento y bloquea su uso hasta que se ajuste el token de color
```

## 3. Reglas de negocio

- **R1 (decidido).** Auditoría por cálculo manual de contraste (fórmula de luminancia relativa),
  no por herramienta automatizada — no se agrega axe-core/Lighthouse en esta historia.
- **R2 (decidido).** Alcance: tokens de color (HU-005a), jerarquía tipográfica (HU-005c) y
  componentes con estado de foco (HU-005e). No audita las ~49 pantallas fuera del sistema de
  diseño.
- **R3 (decidido).** `indigo-400` → `indigo-500` en los anillos de foco de `password-input`,
  `money-input` y los 2 botones de `pagination-bar` (ya consistente con `searchable-select`, que
  usaba `indigo-500` desde antes).
- **R4 (decidido).** `--terminal-color-error` y `--aj-color-error` (oscuro) ganan la misma
  excepción de contraste que `.panel-theme` ya tenía (`#fb7185` en vez de alias al token central
  `#f43f5e`) — solo el color de texto, no los fondos/bordes de error.
- **R5.** `--color-text-subtle` no se corrige en esta historia (ver Contexto, hallazgo 3): su
  único consumo real cae fuera del alcance decidido (R2).
- **R6.** No se verificó navegación por teclado real en un navegador (esta sesión no pudo abrir
  la app interactivamente) — se confirmó por código que ningún componente de HU-005e suprime el
  foco sin reemplazo dentro del alcance auditado. Verificación manual en navegador queda
  documentada como pendiente, no como hecha.

## 4. Contrato

**Cambios de código:**
- `src/app/shared/atoms/password-input/password-input.component.ts`: `ring-indigo-400` → `ring-indigo-500`.
- `src/app/shared/atoms/money-input/money-input.component.ts`: idem (clase + comentario).
- `src/app/shared/molecules/pagination/pagination-bar.component.ts`: idem (2 botones).
- `src/styles.css`: `--terminal-color-error`/`--aj-color-error` (oscuro) de `var(--color-error)` a `#fb7185` (excepción documentada, mismo patrón que `.panel-theme`).

**Documentación:** `docs/sistema-diseno/accesibilidad.md` (nuevo, tabla completa de contraste + hallazgos).

## 5. Fuera de alcance

- Auditar las ~49 pantallas fuera del sistema de diseño (R2).
- Corregir `--color-text-subtle` (R5).
- Instalar una herramienta automatizada de accesibilidad (R1).
- Verificación manual en navegador de navegación por teclado (R6).
- Auditar `.diner-theme` (menú QR) — su paleta nunca se tocó en HU-005a y sigue fuera de alcance aquí también.

## 6. Preguntas abiertas

Ninguna.
