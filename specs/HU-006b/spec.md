# Spec: HU-006b — Checkbox, Radio, Switch, Select, Select Field, Search Field

## 1. Contexto

HU-006a dejó `Button`/`Input`/`Textarea` en `shared/atoms/`, con `--radius-md` como radio único,
`var(--color-*)` como paleta y el patrón `ControlValueAccessor` sin `NG_VALUE_ACCESSOR`
(`inject(NgControl, { self: true, optional: true })`). Esta historia extiende la misma base a los
6 controles de selección pedidos en HU-006: `Checkbox`, `Radio Button`, `Switch`, `Select`,
`Select Field`, `Search Field`.

Ya existe `shared/molecules/searchable-select` (combo con buscador + resultados remotos) — no se
duplica ni se reemplaza. `Select`/`Select Field` de esta historia son más simples a propósito:
listas cortas de opciones ya conocidas por el consumidor, sin buscador ni carga remota. `Search
Field` tampoco es un dropdown: es un `<input>` de una sola línea para filtrar listas en pantalla,
con ícono de lupa y botón de limpiar.

**Decisión D1 (Select vs Select Field, confirmada con el usuario):** son 2 componentes separados,
no una envoltura del uno sobre el otro. `app-select` es el control desnudo (sin `<label>`);
`app-select-field` agrega `label`/`helperText`/`errorMessage` pero **no** delega en `app-select`
internamente — implementa su propio listbox. Se prefiere esta duplicación acotada (~40 líneas de
template) sobre una composición con `ControlValueAccessor` anidado (el hijo necesitaría exponer un
`@Output` propio además de CVA, y el padre tendría que reenviar `writeValue`/`setDisabledState` a
una referencia de `viewChild` con problemas de temporización en el primer ciclo) — mismo criterio
que ya estableció HU-006a: `Input`/`Textarea` tampoco comparten una clase base pese a ser casi
idénticos.

**Decisión D2 (Radio, confirmada con el usuario):** se construye un grupo, no solo el átomo
individual. `app-radio-group` implementa `ControlValueAccessor` para el valor seleccionado;
`app-radio` (hijo) se inyecta en el grupo vía `inject(RadioGroupComponent, { optional: true })` y
renderiza un `<input type="radio">` nativo con el `name` del grupo — así la navegación con flechas
entre opciones es gratis (comportamiento nativo del navegador), sin reimplementar teclado a mano.

**Decisión D3 (forma de Switch, confirmada con el usuario):** pista y perilla usan `--radius-sm`
(4px), no la forma de píldora convencional de un toggle — consistente con la regla de HU-006 de
no usar radio al 100% en ninguno de los 10 componentes de la épica, sin excepción para `Switch`.

## 2. Criterios de aceptación

```gherkin
Escenario: Flujo feliz — un grupo de radio botones con una opción preseleccionada
  Dado que existe `app-radio-group` con `app-radio` como hijos, integrado a un formulario reactivo
  Cuando el formulario asigna un valor que coincide con el `value` de una opción
  Entonces esa opción aparece marcada y las demás no, y las flechas de teclado navegan entre todas

Escenario: Caso de error — un select con error de validación
  Dado que existe `app-select-field` con soporte de `errorMessage` y `aria-invalid`
  Cuando un formulario reactivo marca el control como inválido y se le pasa un `errorMessage`
  Entonces el select muestra el borde/color de error del sistema y el mensaje debajo, con `aria-invalid="true"`
```

## 3. Reglas de negocio

- **R1.** Ningún radio de borde al 100%. `Checkbox`/`Select`/`Select Field`/`Search Field` usan
  `--radius-sm` (4px, casillas y controles pequeños) salvo `Select`/`Select Field`, que usan
  `--radius-md` (8px, igual que `Input`, por ser controles de ancho completo tipo campo). `Switch`
  usa `--radius-sm` en pista y perilla (D3). `Radio` no usa radio de borde: su forma circular nativa
  (`<input type="radio">`) está fuera de la regla, que habla de `border-radius` en contenedores
  rectangulares, no de la forma intrínseca de un radio — ningún radio custom se dibuja a mano.
- **R2.** Ningún color hardcodeado: todo vía `var(--color-*)` (tokens HU-005a). Foco:
  `focus-visible:ring-2 ring-indigo-500` en los 6, mismo criterio que HU-006a (R7).
- **R3. `Checkbox`:** `label`, `indeterminate` (booleano, independiente del `checked` del CVA —
  misma idea que `invalid` en `Input`: un consumidor puede forzar el estado visual intermedio sin
  que afecte el valor real), `invalid`, `errorMessage`, `disabled` vía CVA
  (`setDisabledState`). Implementa `ControlValueAccessor<boolean>`.
- **R4. `Radio`/`RadioGroup`:** `RadioGroupComponent` implementa `ControlValueAccessor<string>`,
  expone `name` (autogenerado con `nextFormFieldId('app-radio-group')` si no se pasa, para que
  todos los `app-radio` hijos comparyan un `name` único y no colisionen con otro grupo en la misma
  página) y `disabled` (CVA). `RadioComponent` recibe `value` (requerido), `label`, `disabled`
  propio (se combina con el del grupo, igual criterio que R3 de HU-006a para `loading`/`disabled`
  en `Button`); sin CVA propio — su estado lo decide el grupo inyectado.
- **R5. `Switch`:** `label`, `invalid`, `errorMessage`, `disabled` vía CVA. Implementa
  `ControlValueAccessor<boolean>`, mismo contrato que `Checkbox`. `role="switch"` +
  `aria-checked` (WCAG 2.2, ya que no es un checkbox semántico).
- **R6. `Select`:** `options: { value: string; label: string; disabled?: boolean }[]`,
  `placeholder`, `invalid`, `disabled` (CVA), `size` (`sm`/`md`/`lg`, igual enum que `Input`). Sin
  `label` (ver D1). Implementa `ControlValueAccessor<string>`. Listbox desplegable con teclado
  (↑/↓ para navegar, Enter para elegir, Escape para cerrar) — mismo patrón de teclado que
  `searchable-select` (`onKeydown`), sin el buscador.
- **R7. `Select Field`:** mismo contrato que `Select` (R6) más `label`/`helperText`/`errorMessage`
  — no delega en `Select` (ver D1).
- **R8. `Search Field`:** `placeholder` (default `"Buscar…"`), `disabled`, implementa
  `ControlValueAccessor<string>`. Ícono de lupa (`app-icon-mi` `search`) fijo a la izquierda; botón
  "✕" (`app-icon-mi` `close`) a la derecha que limpia el valor, visible **solo** cuando el campo
  tiene texto (igual criterio que el contador de `Textarea` en HU-006a: aparece condicionado a un
  estado, sin un toggle aparte). No tiene `label`/`helperText`/`errorMessage` — un campo de
  búsqueda no se valida, se usa para filtrar (ver Fuera de alcance).
- **R9.** Accesibilidad: `Checkbox`/`Switch`/`Select`/`Select Field` asocian `<label for>` con id
  autogenerado vía `nextFormFieldId` (mismo helper de HU-006a); `aria-invalid="true"` cuando
  `invalid`; `aria-describedby` hacia `helperText`/`errorMessage` cuando existen. `RadioGroup` usa
  `role="radiogroup"` en el contenedor. `Search Field` tiene `aria-label` por defecto
  (`"Buscar"`) ya que normalmente no lleva `<label>` visible en su lugar de uso (barra de
  búsqueda sobre una tabla).
- **R10.** No se adopta en ninguna pantalla existente (ver HU-006, alcance) — no se toca ningún
  archivo fuera de las 6 carpetas nuevas de componentes.

## 4. Contrato

```ts
// shared/atoms/checkbox/checkbox.component.ts — implementa ControlValueAccessor<boolean>
export class CheckboxComponent implements ControlValueAccessor {
  @Input() label?: string;
  @Input() indeterminate = false;
  @Input() invalid = false;
  @Input() errorMessage?: string;
  @Input() id?: string;
  readonly checked = signal(false);
  readonly disabled = signal(false);
}
```

```ts
// shared/atoms/radio/radio-group.component.ts — implementa ControlValueAccessor<string>
export class RadioGroupComponent implements ControlValueAccessor {
  @Input() name?: string;   // autogenerado si no se pasa
  readonly value = signal<string | null>(null);
  readonly disabled = signal(false);
  select(v: string): void;   // llamado por RadioComponent hijo
}

// shared/atoms/radio/radio.component.ts — sin CVA propio, inyecta RadioGroupComponent
export class RadioComponent {
  @Input({ required: true }) value!: string;
  @Input() label?: string;
  @Input() disabled = false;
}
```

```ts
// shared/atoms/switch/switch.component.ts — implementa ControlValueAccessor<boolean>
export class SwitchComponent implements ControlValueAccessor {
  @Input() label?: string;
  @Input() invalid = false;
  @Input() errorMessage?: string;
  @Input() id?: string;
  readonly checked = signal(false);
  readonly disabled = signal(false);
}
```

```ts
// shared/atoms/select/select.component.ts — implementa ControlValueAccessor<string>
export interface SelectOption { value: string; label: string; disabled?: boolean }

export class SelectComponent implements ControlValueAccessor {
  @Input() options: SelectOption[] = [];
  @Input() placeholder = 'Seleccionar…';
  @Input() invalid = false;
  @Input() size: 'sm' | 'md' | 'lg' = 'md';
  readonly value = signal('');
  readonly disabled = signal(false);
  readonly open = signal(false);
}
```

```ts
// shared/atoms/select-field/select-field.component.ts — implementa ControlValueAccessor<string>
export class SelectFieldComponent implements ControlValueAccessor {
  @Input() options: SelectOption[] = [];
  @Input() placeholder = 'Seleccionar…';
  @Input() label?: string;
  @Input() helperText?: string;
  @Input() errorMessage?: string;
  @Input() invalid = false;
  @Input() id?: string;
  @Input() size: 'sm' | 'md' | 'lg' = 'md';
  readonly value = signal('');
  readonly disabled = signal(false);
  readonly open = signal(false);
}
```

```ts
// shared/atoms/search-field/search-field.component.ts — implementa ControlValueAccessor<string>
export class SearchFieldComponent implements ControlValueAccessor {
  @Input() placeholder = 'Buscar…';
  @Input() ariaLabel = 'Buscar';
  readonly value = signal('');
  readonly disabled = signal(false);
}
```

**Tokens consumidos (todos ya existentes, ninguno nuevo):** `--radius-sm`, `--radius-md`,
`--color-primary*`, `--color-surface*`, `--color-border*`, `--color-text-*`, `--color-error*`,
`--color-on-primary`, `--font-ui`.

## 5. Fuera de alcance

- Adopción en pantallas existentes (ver HU-006).
- Carga remota/buscador en `Select`/`Select Field` (eso ya lo resuelve
  `shared/molecules/searchable-select`, sin tocar).
- Debounce incorporado en `Search Field` — emite cada cambio de inmediato vía CVA; si un consumidor
  necesita debounce, lo aplica él mismo (igual que hace hoy `pos-terminal.store` con RxJS en otros
  buscadores, sin que el campo lo imponga).
- `label`/`helperText`/`errorMessage` en `Search Field` (R8) y en `Radio`/`RadioGroup` a nivel de
  grupo completo (`RadioGroup` no lleva su propio mensaje de error en esta historia — un consumidor
  que necesite "selecciona una opción" lo renderiza aparte, mismo nivel de alcance que el resto).
- Date Picker, Upload Field — HU-006c.

## 6. Preguntas abiertas

Ninguna (Select vs Select Field, Radio individual vs grupo, y forma de Switch ya confirmados con
el usuario antes de escribir esta spec).
