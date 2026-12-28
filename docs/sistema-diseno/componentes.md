# Catálogo de componentes reutilizables (HU-005e)

> Documenta los componentes ya clasificados en HU-005d (`docs/historias/HU-005d-arquitectura-atomic-design.md`,
> `specs/HU-005d/spec.md`). No es un rediseño: registra variantes, props y estados
> (default/hover/focus/active/disabled) tal como existen hoy, y deja constancia explícita
> de los que faltan — ver «Gaps» en cada componente.

## Átomos

### `app-icon` / `app-icon-lucide` / `app-icon-mi` (`shared/atoms/icon*`)
- **Props:** `name` (requerido), `ariaLabel`, `size` (lucide/mi).
- **Estados:** no aplica — son elementos visuales puros, sin interacción propia; heredan `color`/`font-size` del elemento padre (`currentColor`/`inherit`).
- **Gaps:** ninguno.

### `app-money-input` (`shared/atoms/money-input`)
- **Props/variantes:** `decimals` (0 = pesos enteros, >0 = centavos), `sizeClass`, `bordered`, `invalid`, `autofocus`, `placeholder`.
- **Estados:**
  - Default: borde `border-gray-200`.
  - Invalid (`invalid=true`): borde `border-red-400`.
  - Disabled: `disabled:bg-gray-50 disabled:text-gray-400` (vía `ControlValueAccessor.setDisabledState`).
  - Focus: **antes de esta historia, no tenía** (`focus:outline-none` sin anillo de reemplazo) — **corregido aquí**: `focus:ring-2 focus:ring-indigo-400 focus:border-transparent`, igual que `app-password-input`.
  - Hover/active: no aplica (campo de texto).
- **Gaps:** ninguno después de esta historia. El contraste WCAG del anillo de foco se valida en HU-005f, no aquí.

### `app-password-input` (`shared/atoms/password-input`)
- **Props:** `placeholder`, `autocomplete`, `invalid`, `sizeClass`.
- **Estados:** default (`border-gray-200`), invalid (`border-red-400`), focus (`focus:ring-2 focus:ring-indigo-400`), disabled (`disabled:bg-gray-50 disabled:text-gray-400`). Botón de mostrar/ocultar con su propio hover.
- **Gaps:** ninguno.

## Moléculas

### `app-searchable-select` (`shared/molecules/searchable-select`)
- **Props:** `options` (con `disabled` por opción), `placeholder`, `search` (callback async para búsqueda remota).
- **Estados:** default, focus (`focus:ring-1 focus:ring-indigo-500`), disabled (`disabled:bg-gray-50 disabled:text-gray-400`, también deshabilita por opción individual). No tiene prop `invalid` (a diferencia de `money-input`/`password-input`).
- **Gaps:** no tiene estado `invalid` documentado/implementado — si una pantalla nueva necesita marcarlo como inválido (ej. un formulario con validación), hoy no hay forma de hacerlo sin sobreescribir estilos por fuera. Pendiente, no se agrega en esta historia (ningún consumidor actual lo necesita; se agrega cuando aparezca el primero, no especulativamente).

### `app-pagination-bar` (`shared/molecules/pagination`)
- **Props:** `page`, `size`, `total`, `totalPages`, `pageSizes`, `loading`.
- **Estados:**
  - Select de tamaño de página: default, focus (`focus:ring-2 focus:ring-indigo-400`), disabled.
  - Botones anterior/siguiente: default, hover (`hover:bg-gray-50`), disabled (`disabled:opacity-40`). **Antes de esta historia, sin foco propio** (quedaban con el contorno por defecto del navegador, sin estilo de marca) — **corregido aquí**: `focus-visible:ring-2 focus-visible:ring-indigo-400`.
- **Gaps:** ninguno después de esta historia.

### `shared/molecules/feedback` (`toast-container` + `confirm-dialog`)
- **Variantes:** toast (`ToastKind`: `success` | `error` | `info`); confirm (`tone`: `primary` | `danger`).
- **Estados:** no son controles con hover/focus/disabled propios (son overlays que aparecen/desaparecen); sus botones internos (ej. "Confirmar"/"Cancelar" del `confirm-dialog`) usan los estilos de botón de cada pantalla que los invoca, no un estilo propio del componente.
- **Gaps:** ninguno nuevo detectado; no se audita el estilo de los botones internos del `confirm-dialog` en esta historia (es una molécula de orquestación, no define su propio átomo de botón).

### `app-chart-card` / `app-stat-tile` (`shared/molecules/chart-card`, `shared/molecules/stat-tile`)
- **Props:** `chart-card`: `title`, `subtitle`, `loading`, `error`, `empty`, `emptyText`, `emptyHint`, `height`. `stat-tile`: `label`, `value`, `hint`, `loading`, `tone` (`neutral` | `positive`).
- **Estados:** no aplica — son contenedores de presentación (loading/empty/error son estados de *datos*, no de interacción del usuario; no tienen hover/focus/active/disabled porque no son controles).
- **Gaps:** ninguno.

## Organismos

### `shared/organisms/charts` (bars/line/pie/ranked-bars/share-bar)
- **Variantes:** `ValueKind` (moneda/cantidad/porcentaje, ver `chart-theme.ts`), serie primaria/secundaria.
- **Estados:** no aplica directamente — la interacción (tooltip, hover de puntos) la gestiona Chart.js internamente, no es un estado que este sistema de diseño documente por separado.
- **Gaps:** ninguno evaluado (fuera del criterio "default/hover/focus/active/disabled", que es para controles de formulario/acción, no para visualizaciones de datos).

## PrimeNG (preset Lara) — disponible para componentes nuevos

Ver `docs/adr/0002-libreria-componentes-primeng.md`. Desde esta decisión, PrimeNG 21 (theme por
tokens, preset `Lara`, configurado en `src/app/app.config.ts` vía `providePrimeNG`) está
disponible como librería de componentes para pantallas/componentes que se construyan de ahora en
adelante. No reemplaza ni toca los átomos/moléculas ya documentados en este archivo
(`app-money-input`, `app-searchable-select`, `app-pagination-bar`, botones por tema): esos siguen
exactamente como están hasta que una historia futura decida migrarlos explícitamente.

**Actualización HU-011:** el preset se personalizó (`core/primeng/app-theme-preset.ts`,
`AppLaraPreset`) para usar el violeta de marca (`--color-primary` #7c3aed/`--color-primary-active`
#6d28d9) como color primario semántico, en vez del esmeralda por defecto de Lara. El resto del
preset (surfaces, secondary, danger, etc.) sigue con los valores por defecto de Lara. `app-button`
(abajo) ya usa este preset; es el único átomo migrado hasta ahora.

**Actualización HU-014:** Lara mapea el relleno del botón primario en modo claro a
`semantic.colorScheme.light.primary.color = {primary.500}` (hover 600, active 700) — un escalón
más claro que `--color-primary` (600). Se agregó el override
`semantic.colorScheme.light.primary.{color,hoverColor,activeColor}` a `{primary.600}`/`{primary.700}`/
`{primary.800}`, para que el botón primario de PrimeNG pinte igual que `--color-primary`/
`--color-primary-active` del resto del sistema.

### `app-button` (`shared/atoms/button`) — ahora sobre PrimeNG

Misma API documentada en `specs/HU-006a/spec.md` (`variant`, `size`, `icon`, `iconTrailing`,
`loading`, `disabled`, `fullWidth`), pero pintado con la directiva `pButton` de PrimeNG
(`severity`/`outlined`/`text`/`size`) en vez de clases Tailwind a mano. Variantes → severidad:
`primary`→`severity="primary"`, `secondary`→`severity="secondary"` outlined,
`ghost`→`severity="secondary"` text, `danger`→`severity="danger"`. El radio (`--radius-md`) y el
anillo de foco (`indigo-500`, consistente con `money-input`/`password-input`) se mantienen
explícitos, no se delegan al estilo por defecto de PrimeNG. Adoptado en el panel admin — ver
`specs/HU-011/spec.md` para el alcance exacto (páginas incluidas/excluidas).

## No hay "botón primario" ni "input de búsqueda" reutilizables todavía

Los ejemplos del Gherkin de esta historia (botón primario con variantes, input de búsqueda) son **ilustrativos, no componentes reales existentes**: hoy no existe un `<app-button>` en `shared/`. Los "botones" del sistema de diseño son clases CSS por tema (`.auth-button`, `.aj-btn-primary`, `.dm-btn-primary`, HU-005a/c) o utilidades de Tailwind sueltas en cada pantalla — no un componente Angular con `@Input` de variante. Construir ese componente desde cero **no está pedido por esta historia** ("documentar y completar estados faltantes... no reescribir") y sería una historia nueva, no una sub-tarea implícita de HU-005e.
