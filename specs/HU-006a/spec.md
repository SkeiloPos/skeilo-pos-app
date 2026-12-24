# Spec: HU-006a — Componentes Button, Input y Textarea

## 1. Contexto

No existe hoy ningún componente Angular reutilizable de botón ni de campo de texto genérico en
`shared/`: cada pantalla declara sus propios botones/inputs con clases de Tailwind sueltas, con
radio de borde distinto entre sí (confirmado en las 2 capturas del pedido: el buscador y el botón
"Nueva Categoría" usan radio 100%/pill; los botones de "Nueva orden" usan un radio moderado).

**Incluso dentro de `shared/` ya hay la misma inconsistencia** que motiva esta historia:
`money-input`/`password-input` (HU-005d) exponen `sizeClass` con `rounded-xl` (12px) como
default, mientras `searchable-select` tiene `rounded-[8px]` (8px) hardcodeado, sin forma de
cambiarlo. Ninguno de los dos es "el correcto" — son 2 valores distintos conviviendo sin criterio.

**Decisión de radio (ver HU-006, regla de forma):** `Button`/`Input`/`Textarea` usan
`--radius-md` (8px) — coincide con `.auth-input`/`.auth-button` (HU-005a, el tema más consistente
del repo) y con `searchable-select`. No se expone un `sizeClass` libre como en `money-input`
/`password-input`: eso es exactamente el escape hatch que permitió la inconsistencia de radio
actual. En su lugar, `size: 'sm' | 'md' | 'lg'` (enum cerrado, igual criterio que esta historia
pide para `Button`).

## 2. Criterios de aceptación

```gherkin
Escenario: Flujo feliz — un botón primario con ícono y estado de carga
  Dado que existe `app-button` con variantes (primary, secondary, ghost, danger), tamaños (sm, md, lg) e ícono opcional
  Cuando un desarrollador usa `<app-button variant="primary" [loading]="guardando()">Guardar</app-button>`
  Entonces el botón muestra un spinner y queda deshabilitado mientras `loading` es verdadero, con el radio de borde moderado del sistema

Escenario: Caso de error — un input con error de validación
  Dado que existe `app-input` con soporte de `errorMessage` y `aria-invalid`
  Cuando un formulario reactivo marca el control como inválido y se le pasa un `errorMessage`
  Entonces el input muestra el borde/color de error del sistema y el mensaje debajo, con `aria-invalid="true"` en el `<input>`
```

## 3. Reglas de negocio

- **R1.** Ningún radio de borde al 100% (`9999px`/`50%`/`rounded-full`). Los 3 componentes usan
  `border-radius: var(--radius-md)` (8px), vía `style`, no clase Tailwind (mismo patrón ya usado
  en el repo para tokens dinámicos — ej. `pos-checkout-panel.component.ts`).
- **R2.** Ningún valor hardcodeado de color: todo via `var(--color-*)` (tokens de HU-005a). El
  anillo de foco reusa `indigo-500` **solo** por continuidad con `password-input`/`money-input`
  (HU-005f) — ver R7, no es parte de la paleta de marca (`--color-primary` es violeta); se
  documenta como la misma convención ya establecida, no una nueva.
- **R3.** `Button`: variantes `primary`/`secondary`/`ghost`/`danger`; tamaños `sm`(32px/h-8)
  /`md`(40px/h-10, default)/`lg`(48px/h-12, = `--control-h-lg` ya existente); `icon`/`iconTrailing`
  (nombre de ícono vía `app-icon-mi`, opcional); `loading` (muestra spinner, fuerza `disabled`);
  `fullWidth`; `type` (`button`/`submit`, default `button` para no disparar submits accidentales).
  El texto del botón se proyecta con `<ng-content>`.
- **R4.** `Input`: `type` (`text`/`number`/`email`, **no** `password` — ver R6); `label`,
  `placeholder`, `helperText`, `errorMessage`, `invalid` (booleano independiente, igual criterio
  que `money-input`/`password-input`: `errorMessage` no implica `invalid` por sí solo, un
  consumidor puede marcar inválido sin mensaje visible todavía); `readonly`; `autofocus`; `size`
  (`sm`/`md`/`lg`, default `md`); implementa `ControlValueAccessor` (mismo patrón que
  `password-input`/`money-input`: sin proveedor `NG_VALUE_ACCESSOR`, `inject(NgControl, { self:
  true, optional: true })`).
- **R5.** `Textarea`: `rows` (default 3), `autoResize` (usa `CdkTextareaAutosize` de
  `@angular/cdk/text-field`, ya dependencia del proyecto — no se agrega ninguna librería nueva),
  `maxLength` (opcional) + contador de caracteres que aparece **solo si** `maxLength` está
  definido (no hay un botón/toggle aparte para mostrarlo). Mismo `label`/`helperText`
  /`errorMessage`/`invalid`/`size` que `Input`, mismo radio.
- **R6.** `Input` no reimplementa `type="password"`: queda fuera de su enum de `type` a propósito.
  `shared/atoms/password-input` sigue siendo el componente para contraseñas (ya resuelve el
  toggle mostrar/ocultar, HU-005d). Evita 2 componentes distintos resolviendo el mismo campo.
- **R7.** Estados de foco: `focus-visible:ring-2 ring-indigo-500` en los 3 (consistente con la
  corrección de HU-005f — contraste ya verificado: 4.47:1 claro, 3.27:1 oscuro). `Button` usa
  además `active:` (Tailwind) para un estado "presionado" visualmente distinto de `:hover`.
- **R8.** Accesibilidad: `Input`/`Textarea` asocian `<label for>` con el campo (id autogenerado si
  no se pasa uno, contador estático de instancia — mismo problema que resolver en los 2
  componentes, una sola función compartida); `aria-invalid="true"` cuando `invalid` es verdadero;
  `aria-describedby` apunta al `id` del `helperText`/`errorMessage` cuando existen, para que un
  lector de pantalla los anuncie junto con el campo.
- **R9.** No se adopta en ninguna pantalla existente (ver HU-006, alcance) — no se toca ningún
  archivo fuera de `shared/atoms/button/`, `shared/atoms/input/`, `shared/atoms/textarea/`.

## 4. Contrato

```ts
// shared/atoms/button/button.component.ts
@Component({ selector: 'app-button', ... })
export class ButtonComponent {
  @Input() variant: 'primary' | 'secondary' | 'ghost' | 'danger' = 'primary';
  @Input() size: 'sm' | 'md' | 'lg' = 'md';
  @Input() type: 'button' | 'submit' = 'button';
  @Input() icon?: string;          // nombre para app-icon-mi, al inicio
  @Input() iconTrailing?: string;  // nombre para app-icon-mi, al final
  @Input() loading = false;
  @Input() disabled = false;       // real || loading
  @Input() fullWidth = false;
  @Output() readonly clicked = new EventEmitter<MouseEvent>(); // además del (click) nativo, para closed shadow-less consistencia con otros átomos
}
```

```ts
// shared/atoms/input/input.component.ts — implementa ControlValueAccessor
export class InputComponent implements ControlValueAccessor {
  @Input() type: 'text' | 'number' | 'email' = 'text';
  @Input() label?: string;
  @Input() placeholder = '';
  @Input() id?: string;           // autogenerado si no se pasa
  @Input() helperText?: string;
  @Input() errorMessage?: string;
  @Input() invalid = false;
  @Input() readonly = false;
  @Input() autofocus = false;
  @Input() size: 'sm' | 'md' | 'lg' = 'md';
  readonly value = signal<string>('');
  readonly disabled = signal(false);
}
```

```ts
// shared/atoms/textarea/textarea.component.ts — implementa ControlValueAccessor
export class TextareaComponent implements ControlValueAccessor {
  @Input() label?: string;
  @Input() placeholder = '';
  @Input() id?: string;
  @Input() rows = 3;
  @Input() autoResize = false;
  @Input() maxLength?: number;
  @Input() helperText?: string;
  @Input() errorMessage?: string;
  @Input() invalid = false;
  @Input() readonly = false;
  @Input() size: 'sm' | 'md' | 'lg' = 'md';
  readonly value = signal<string>('');
  readonly disabled = signal(false);
}
```

**Tokens consumidos (todos ya existentes, ninguno nuevo):** `--radius-md`, `--color-primary*`,
`--color-surface*`, `--color-border*`, `--color-text-*`, `--color-error*`, `--color-on-primary`,
`--control-h-lg`, `--font-ui`, `--text-label-size`/`--text-body-sm-size` (tamaños sm/md/lg del
texto interno).

## 5. Fuera de alcance

- Adopción en pantallas existentes (ver HU-006).
- `type="password"` en `Input` (R6).
- Select/Checkbox/Radio/Switch/Date Picker/Upload Field — HU-006b/HU-006c.

## 6. Preguntas abiertas

Ninguna.

## 7. Nota de implementación (HU-011)

`app-button` (`shared/atoms/button/`) ahora usa por dentro la directiva `pButton` de PrimeNG
(preset Lara + color de marca, `core/primeng/app-theme-preset.ts` — ADR 0002) para pintar
variantes/tamaños/estados, en vez de las clases Tailwind hardcodeadas de R3 (`VARIANT_CLASS`
/`SIZE_CLASS` originales). La API pública del contrato de §4 no cambió salvo un agregado:
`@Input() ariaLabel?: string`, para que los botones ícono-solo de HU-011 tengan nombre accesible
en el `<button>` nativo (R3 de esa historia). **R9 queda derogada**: la adopción en pantallas
existentes sí se hizo, pero como historia aparte (`specs/HU-011/spec.md`), no dentro de esta.
