# Spec: HU-005b — Escala de espaciado estandarizada

## 1. Contexto

La historia deja abierta, a propósito, si el espaciado debe reusar la escala por defecto de Tailwind v4 o reemplazarse por tokens propios. Se investigó el código real para decidir con evidencia, no a ojo:

- **El resto de la aplicación (fuera de los 3 temas de HU-005a) ya usa la escala de espaciado por defecto de Tailwind v4** (base `--spacing: 0.25rem` = 4px, sin override en `styles.css`) de forma masiva: 125 archivos con utilidades `p-*`/`px-*`/`py-*`/`gap-*`, miles de ocurrencias (`py-2` 534 veces, `px-4` 387, `gap-2` 290, `px-5` 180, etc.).
- **`--space-xxs` a `--space-xl`** (creados en `src/styles/tokens.css` por HU-005a, a partir de lo que ya tenía `.terminal-theme` como `--terminal-space-*`) **no los consume ningún componente** (`grep` de `var(--space-` y `var(--terminal-space` en `src/app`: 0 resultados). Son una segunda escala, paralela a la de Tailwind, que nadie usa hoy.
- La escala `--space-*` actual (4/8/12/16/24/32px) **no cubre 20px** (`p-5`/`px-5`), que es el tercer valor de espaciado más usado del repo (180 ocurrencias) — un salto real en la escala propia que la de Tailwind no tiene.

**Conclusión (ver R1):** no hay un sistema de espaciado "a ojo" que estandarizar en el 95% de la app — ya existe uno, es el de Tailwind, y es consistente. El problema real y accionable es: (a) los 3 temas de HU-005a tienen una segunda escala muerta que hay que resolver, y (b) no existe una convención escrita que diga "usa las utilidades de espaciado de Tailwind, no un valor arbitrario" — que es, literalmente, el criterio de aceptación de "caso de error" de esta historia.

## 2. Criterios de aceptación

```gherkin
Escenario: Flujo feliz — un componente nuevo usa la escala de espaciado estandarizada
  Dado que existe la escala de espaciado (ej. tokens `--space-1` = 4px, `--space-2` = 8px, `--space-4` = 16px)
  Cuando el equipo construye un formulario nuevo en el módulo de ajustes
  Entonces todos los márgenes, paddings y gaps del formulario usan valores de la escala, sin valores arbitrarios como `padding: 13px`

Escenario: Caso de error — se agrega un valor de espaciado fuera de la escala
  Dado que la escala de espaciado está definida y documentada
  Cuando un desarrollador agrega una regla CSS con un valor de espaciado que no pertenece a la escala (ej. `margin: 11px`)
  Entonces la revisión de código lo marca como desviación y exige usar el token más cercano de la escala
```

## 3. Reglas de negocio

- **R1 (decisión de alcance).** La escala de espaciado estandarizada **es la escala por defecto de Tailwind v4** (múltiplos de `--spacing: 0.25rem` = 4px: `p-1`=4px, `p-2`=8px, `p-3`=12px, `p-4`=16px, `p-5`=20px, `p-6`=24px, `p-8`=32px, etc.), no una escala CSS-custom-property paralela. Esta historia no introduce un override de `--spacing`.
- **R2.** `--space-xxs` a `--space-xl` de `src/styles/tokens.css` (HU-005a) y sus alias `--terminal-space-*` en `.terminal-theme` **se eliminan**: no los consume ningún componente (confirmado, 0 resultados) y duplican, de forma incompleta (no cubren 20px), una escala que Tailwind ya resuelve. Mantenerlos sería exactamente la duplicación que HU-005a existe para evitar, aplicada ahora al espaciado.
- **R3.** La convención ("usa utilidades de espaciado de Tailwind — `p-*`, `gap-*`, `m-*` — nunca un valor en píxeles a mano, ej. `padding: 13px` o `style="margin: 11px"`") se documenta como regla escrita del sistema de diseño (ver §4), porque hoy no existe en ningún archivo del repo — es la parte real que faltaba de esta historia.
- **R4 (fuera de alcance, no se toca).** Los `padding`/`margin`/`gap` en píxeles ya existentes dentro de los bloques de HU-005a (`.auth-theme`, `.terminal-theme`, `.ajustes-theme` — ej. `padding: 0 14px` de `.auth-input`, `gap: 8px` de `.auth-button`) no se migran a utilidades de Tailwind en esta historia: son reglas de componente (Atomic Design/HU-005d, HU-005e), no tokens. Tocarlas aquí sería rehacer esas 3 pantallas sin que nadie lo haya pedido.
- **R5 (hallazgo real, no se corrige en esta historia).** El `grep` que confirmó R1/R2 también encontró **miles** de usos de utilidades de espaciado fuera de los múltiplos "redondos" documentados en el Gherkin (`px-5`/`py-5` = 20px, `px-7` = 28px, etc. — todos dentro de la escala de Tailwind, solo no mencionados explícitamente en la historia). No son una desviación: la escala de Tailwind ya los incluye. Se documentan en el contrato (§4) para que la "regla de desviación" (R3) no los marque por error como fuera de la escala.

## 4. Contrato

**Regla de desviación (para code review / lint de estilos, criterio de aceptación "caso de error"):**

> Ningún archivo nuevo o modificado declara `padding`, `margin` o `gap` con un valor en píxeles/rem fuera de la escala de espaciado de Tailwind v4 (múltiplos de 4px: 0, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48, 56, 64px, ...). Se usan las utilidades correspondientes (`p-*`, `px-*`, `py-*`, `m-*`, `gap-*`, `space-x-*`, `space-y-*`) en vez de `style="padding: Npx"` o una regla CSS con un valor hardcodeado.
>
> **Excepción:** las 3 pantallas de HU-005a (`.auth-theme`, `.terminal-theme`, `.ajustes-theme`) siguen declarando su espaciado interno en CSS plano (R4) — la regla aplica a código nuevo, no reabre esas pantallas.

**Cambios en `src/styles/tokens.css` / `styles.css`:**

- Se elimina el bloque `--space-xxs` … `--space-xl` de `:root` (tokens.css).
- En `.terminal-theme`, se eliminan los 6 alias `--terminal-space-*` (sin reemplazo: no tienen consumidores).

## 5. Fuera de alcance

- Migrar el espaciado en píxeles de `.auth-theme`/`.terminal-theme`/`.ajustes-theme` a utilidades de Tailwind (R4) — HU-005d/HU-005e.
- Configurar un lint automático que aplique la regla de desviación de forma mecánica (ej. regla de ESLint/stylelint) — esta historia documenta la regla; implementarla como lint automatizado no está pedida explícitamente y se pregunta antes de asumirla.
- Cambiar el valor base de `--spacing` de Tailwind (R1) — se usa el valor por defecto (4px), no se introduce un override.

## 6. Preguntas abiertas

Ninguna.
