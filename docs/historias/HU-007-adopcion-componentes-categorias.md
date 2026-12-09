# HU-007: Adopción de la biblioteca de componentes en el módulo Categorías

**Historia:** Como equipo de desarrollo de SkeiloPOS, quiero que la pantalla de Categorías (una
de las 2 capturas que motivaron la épica HU-006) use los componentes reutilizables ya construidos
en vez de HTML/Tailwind sueltos, para eliminar la inconsistencia de radio de borde que originó el
pedido (el botón "Nueva Categoría" y el buscador con `rounded-xl`/pill, contra el radio moderado
de `--radius-md` que ya usa el resto del sistema de diseño).

## Prioridad y dependencias

- **Dependencias:** [HU-006a](./HU-006a-button-input-textarea.md),
  [HU-006b](./HU-006b-checkbox-radio-switch-select-search.md) — esta historia solo consume
  componentes ya existentes, no agrega ninguno nuevo.
- Primera adopción de la épica HU-006 (antes, solo se había construido la biblioteca, sin
  consumirla en ninguna pantalla — ver esas historias, "Fuera de alcance"). Sirve de precedente
  para adopciones futuras en otros módulos.

## Alcance

**Dentro:** `categories-page.component.ts` y `category-form.component.ts` — las 2 pantallas de
este módulo.

**Fuera (ver spec, Fuera de alcance):** los 2 botones de ícono solo (editar / activar-desactivar
en la columna "Acciones" de la tabla) y el ícono decorativo de categoría en cada fila — no son el
caso de uso de `app-button` (texto + ícono opcional), cambiarlos sería forzar el componente fuera
de su contrato en vez de adoptarlo limpiamente.

## Notas

- Ningún cambio de comportamiento: misma validación, mismos mensajes, mismo flujo de guardado.
  Esta historia es visual/estructural, no funcional.
- Los 2 tests de caracterización (`categories-page.component.spec.ts`,
  `category-form.component.spec.ts`, ya existentes) deben seguir en verde sin modificarlos en su
  intención — solo ajustes de selector si el HTML cambia (ej. ya no hay un `<select>` nativo que
  buscar por `nativeElement.querySelector('select')`, ahora es `app-select`).

## Criterios de aceptación

```gherkin
Escenario: Flujo feliz — crear una categoría nueva
  Dado que la pantalla de Categorías ahora usa app-button/app-input/app-textarea/app-select-field/app-checkbox
  Cuando el usuario llena el formulario y guarda
  Entonces la categoría se crea igual que antes (mismo servicio, misma validación), con el radio de borde moderado del sistema en todos los controles

Escenario: Caso de error — nombre duplicado
  Dado que el campo "Nombre" ahora es app-input con errorMessage
  Cuando el usuario escribe el nombre de una categoría que ya existe
  Entonces el campo muestra el borde/color de error del sistema y el mensaje "Ya existe una categoría con ese nombre" debajo, igual que antes
```

## Estado

**Completada.** `categories-page.component.ts` y `category-form.component.ts` ahora usan
`app-button`, `app-search-field`, `app-select`, `app-switch`, `app-input` (incluido "Orden",
`type="number"`), `app-textarea` y `app-checkbox` (ver `specs/HU-007/spec.md` para el mapeo
completo). Único control explícitamente fuera de alcance: los 2 botones de solo ícono
("Editar"/"Activar-Desactivar") y el ícono decorativo de categoría. El campo "Orden" (R9) y el
toggle "Visible/Oculta en QR" (R10) se adoptaron en 2 correcciones posteriores a pedido del
usuario, tras ver la primera versión:
- "Orden": `app-input` sigue sin coerción numérica real (CVA<string>), así que `onSubmit()`
  coerciona a `number | null` justo antes de construir el payload, con un test nuevo que lo fija.
- El toggle de la tabla: se le agregó `@Input() disabled` a `SwitchComponent` (además de su CVA)
  para poder deshabilitarlo por fila sin un `FormControl`, mismo criterio que ya usaba `app-radio`.

Un test existente (`categories-page.component.spec.ts`, filtro "Ocultas en QR") se ajustó de
selector (ya no hay `<select>` nativo) sin cambiar su intención. Suite completa sin regresiones
(15 failed files / 82 failed tests, idéntico a la línea base).
