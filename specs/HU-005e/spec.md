# Spec: HU-005e — Librería de componentes reutilizables con variantes y estados documentados

## 1. Contexto

Se auditaron, en código, los 10 componentes reales clasificados en HU-005d (`specs/HU-005d/spec.md`): 5 átomos, 5 moléculas, 1 paquete de organismos. **Ningún componente "botón primario" ni "input de búsqueda" existe hoy como componente Angular reutilizable** — los ejemplos del Gherkin de esta historia son ilustrativos. Los "botones" del sistema de diseño son clases CSS por tema (HU-005a/c), no un componente con variantes `@Input`. Esta historia documenta lo que existe de verdad, no construye ese componente (ver `docs/sistema-diseno/componentes.md`, sección final).

**Hallazgos reales de estados faltantes (confirmados en código, no hipotéticos):**
- `app-money-input` (`shared/atoms/money-input`): `focus:outline-none` sin ningún anillo de reemplazo — al enfocarlo con teclado, no hay ningún indicador visual. `app-password-input` y `app-searchable-select` sí tienen anillo de foco.
- `app-pagination-bar` (`shared/molecules/pagination`), botones anterior/siguiente: sin estilo de foco propio (quedan con el contorno por defecto del navegador — no suprimido, pero sin estilo de marca).

**Decisión (confirmada con el equipo, no asumida):** ambos gaps se documentan **y se corrigen** en esta historia (agregar el anillo de foco faltante), no se dejan solo como nota pendiente. La validación de **contraste WCAG** de ese anillo de foco es trabajo de HU-005f, no de esta historia (ya lo aclaran las notas de la propia HU-005e) — aquí solo se garantiza que el estado existe y es visualmente consistente con los componentes hermanos que ya lo tienen.

## 2. Criterios de aceptación

```gherkin
Escenario: Flujo feliz — un botón reutilizable cubre todos sus estados documentados
  Dado que el componente "botón primario" está documentado con sus variantes (primario, secundario, destructivo) y estados (default, hover, focus, active, disabled)
  Cuando un desarrollador usa el botón destructivo en estado disabled para "Eliminar producto"
  Entonces el botón se ve y se comporta exactamente como documentado, sin necesidad de sobreescribir estilos manualmente

Escenario: Caso de error — un componente no define el estado disabled y se usa como si lo tuviera
  Dado que el componente "input de búsqueda" no tiene documentado un estado disabled
  Cuando un desarrollador intenta deshabilitarlo pasándole una propiedad `disabled`
  Entonces el componente no aplica un estilo visual inconsistente por su cuenta: la ausencia de ese estado queda registrada como gap pendiente en la documentación del componente, en vez de improvisarse pantalla por pantalla
```

## 3. Reglas de negocio

- **R1.** Se documentan, para cada uno de los 10 componentes de HU-005d, sus props/variantes reales y cuáles de los 5 estados (default/hover/focus/active/disabled) aplican y están implementados — ver `docs/sistema-diseno/componentes.md`. Los componentes puramente visuales (íconos, `chart-card`, `stat-tile`, organismos de charts) se documentan como "no aplica" en vez de forzarles estados que no tienen sentido para un elemento sin interacción propia.
- **R2 (decidido).** `app-money-input` gana `focus:ring-2 focus:ring-indigo-400 focus:border-transparent` (idéntico al de `app-password-input`, mismo color de marca ya usado en el resto de inputs del sistema) — antes tenía `focus:outline-none` sin reemplazo.
- **R3 (decidido).** Los botones anterior/siguiente de `app-pagination-bar` ganan `focus-visible:ring-2 focus-visible:ring-indigo-400` (se usa `focus-visible`, no `focus`, porque son `<button>` con `hover`: con `:focus` a secas el anillo también aparecería al hacer click con mouse, no solo con teclado — inconsistente con el resto de controles que usan `focus:` porque son inputs de texto, sin estado de hover que ya distinga mouse de teclado).
- **R4.** `app-searchable-select` no tiene un estado `invalid` (a diferencia de `money-input`/`password-input`) — se documenta como gap, **no se agrega** en esta historia: ningún consumidor actual lo necesita (verificado: ninguna pantalla pasa `invalid` a `searchable-select` hoy), y agregarlo sin un caso de uso real sería inventar requisito.
- **R5.** No se crea ningún componente nuevo (botón, campo de búsqueda) — la historia es de documentar y completar lo existente, no de construir desde cero (ver Contexto).

## 4. Contrato

**Cambios de código (2 archivos, 1 línea de clase cada uno):**

```diff
# src/app/shared/atoms/money-input/money-input.component.ts
- class="w-full focus:outline-none transition placeholder-gray-400 text-gray-900 disabled:bg-gray-50 disabled:text-gray-400"
+ class="w-full focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-transparent transition placeholder-gray-400 text-gray-900 disabled:bg-gray-50 disabled:text-gray-400"
```

```diff
# src/app/shared/molecules/pagination/pagination-bar.component.ts (botones anterior Y siguiente)
- class="w-8 h-8 flex items-center justify-center rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
+ class="w-8 h-8 flex items-center justify-center rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
```

**Documentación:** `docs/sistema-diseno/componentes.md` (nuevo).

## 5. Fuera de alcance

- Crear un componente `<app-button>`/`<app-search-input>` reutilizable (R5).
- Agregar el estado `invalid` a `searchable-select` (R4).
- Validar contraste WCAG del anillo de foco agregado — HU-005f.
- Auditar el estilo de los botones internos de `confirm-dialog` (son del sistema de diseño de cada pantalla que lo invoca, no de la molécula).

## 6. Preguntas abiertas

Ninguna.
