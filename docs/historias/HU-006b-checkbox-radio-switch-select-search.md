# HU-006b: Checkbox, Radio, Switch, Select, Select Field y Search Field

**Historia:** Como equipo de desarrollo de SkeiloPOS, quiero componentes reutilizables de
casilla, radio, interruptor, selector desplegable (con y sin etiqueta) y campo de búsqueda, con
sus estados y accesibilidad documentados, para dejar de declarar estos controles de selección con
HTML/Tailwind sueltos y radio de borde distinto en cada pantalla.

## Prioridad y dependencias

- **Dependencias:** [HU-006a](./HU-006a-button-input-textarea.md) (mismo radio `--radius-md`,
  tokens de color/foco, patrón `ControlValueAccessor` sin `NG_VALUE_ACCESSOR`, helper
  `nextFormFieldId`).
- Bloquea HU-006c (Date Picker, Upload Field).

## Notas

- Ningún radio de borde al 100% (ver HU-006, regla de forma) — **incluido `Switch`**: su pista y
  perilla usan `--radius-sm`, no la forma de píldora convencional de un toggle (decisión explícita
  del usuario, HU-006b).
- **Select vs Select Field:** 2 componentes separados, no 1. `app-select` es el control desnudo
  (sin `<label>`), pensado para casos donde el layout ya aporta su propia etiqueta (ej. una celda
  de tabla). `app-select-field` es la versión con `label`/`helperText`/`errorMessage` integrados,
  mismo criterio que ya tiene `app-input` (HU-006a) — no delega en `app-select` internamente (ver
  spec, Decisión D1): cada uno implementa su propio listbox, mismo precedente que `Input`/
  `Textarea` en HU-006a no compartieron una clase base.
- **Radio:** grupo con `ControlValueAccessor`, no átomo suelto. `app-radio-group` expone el valor
  seleccionado; `app-radio` (hijo, inyecta el grupo) representa una opción y usa el mismo `name`
  nativo del grupo para que las flechas del teclado naveguen entre opciones (comportamiento nativo
  del navegador en radios con igual `name`, sin JS adicional).
- Solo se construye la biblioteca, no se adopta en pantallas existentes (ver HU-006, alcance).

## Criterios de aceptación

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

## Estado

**Completada.** 6 componentes nuevos en `shared/atoms/` (`checkbox`, `switch`, `radio` +
`radio-group`, `select`, `select-field`, `search-field`), 35 tests nuevos (todos en verde),
suite completa sin regresiones (15 failed files / 82 failed tests / línea base idéntica antes y
después). Ver `specs/HU-006b/spec.md` para el contrato completo y las decisiones D1-D3 confirmadas
con el usuario antes de implementar.
