# HU-006c: Date Picker y Upload Field

**Historia:** Como equipo de desarrollo de SkeiloPOS, quiero un selector de fecha y un campo de
carga de archivos reutilizables, con sus estados y accesibilidad documentados, para dejar de
declarar `<input type="file">` suelto en cada pantalla y cerrar la biblioteca de HU-006 con sus
2 controles más complejos.

## Prioridad y dependencias

- **Dependencias:** [HU-006a](./HU-006a-button-input-textarea.md) (radio `--radius-md`, tokens,
  patrón `ControlValueAccessor`, `nextFormFieldId`); [HU-006b](./HU-006b-checkbox-radio-switch-select-search.md)
  (patrón de listbox desplegable con teclado, ya usado por `app-select`).
- Cierra la épica [HU-006](./HU-006-biblioteca-componentes-formulario.md).

## Notas

- **Date Picker es de un solo día, no de rango.** Ya existe `app-order-date-filter`
  (`modules/orders/components/`) para el selector de rango de fechas de Órdenes — no se
  toca ni se reemplaza. `app-date-picker` es un calendario propio (no un `<input type="date">`
  nativo, decisión del usuario: consistencia visual entre navegadores) pero de un solo valor.
- **Upload Field es de un solo archivo**, con zona de arrastrar-y-soltar o clic para elegir. No
  sube el archivo a ningún servidor — mismo criterio que `app-select` (HU-006b) con su búsqueda
  remota: el consumidor hace el POST/PUT, el componente solo captura el `File` (CVA).
- Ningún radio de borde al 100% (ver HU-006, regla de forma).
- Solo se construye la biblioteca, no se adopta en pantallas existentes (ver HU-006, alcance).

## Criterios de aceptación

```gherkin
Escenario: Flujo feliz — elegir una fecha del calendario
  Dado que existe `app-date-picker` con un botón que abre un calendario mes a mes
  Cuando el usuario hace clic en un día del mes visible
  Entonces el calendario se cierra, el botón muestra la fecha elegida y el valor ISO (`yyyy-MM-dd`) se notifica vía ControlValueAccessor

Escenario: Caso de error — soltar un archivo sobre la zona de carga
  Dado que existe `app-upload-field` con una zona de arrastrar-y-soltar
  Cuando el usuario suelta un archivo sobre la zona
  Entonces el componente lo captura como `File` (sin subirlo a ningún servidor) y muestra su nombre con un botón para quitarlo
```

## Estado

**Completada.** 2 componentes nuevos en `shared/atoms/` (`date-picker`, `upload-field`), 15 tests
nuevos (todos en verde), suite completa sin regresiones (15 failed files / 82 failed tests,
idéntico a la línea base). Cierra la épica [HU-006](./HU-006-biblioteca-componentes-formulario.md):
los 10 componentes pedidos (Button, Input, Textarea, Checkbox, Radio, Switch, Select, Select
Field, Search Field, Date Picker, Upload Field) existen en `shared/atoms/`, ninguno con radio de
borde al 100%. Ver `specs/HU-006c/spec.md` para el contrato completo.
