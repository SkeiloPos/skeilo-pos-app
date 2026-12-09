# Spec: HU-007 — Adopción de la biblioteca de componentes en Categorías

## 1. Contexto

Primera adopción real de la biblioteca construida en HU-006a/b/c. Hasta ahora solo existía la
biblioteca, sin consumirse en ninguna pantalla (ver esas historias, "Fuera de alcance"). Esta
historia cierra el ciclo que motivó toda la épica: la captura de "Categorías" (botón "Nueva
Categoría" y buscador con radio 100%) es una de las 2 que dispararon el pedido original.

**Alcance acotado a 2 archivos:** `categories-page.component.ts` (listado + filtros) y
`category-form.component.ts` (modal de creación/edición). No se cambia ningún servicio ni
interfaz de dominio — es un cambio de presentación, no de comportamiento.

## 2. Criterios de aceptación

```gherkin
Escenario: Flujo feliz — crear una categoría nueva
  Dado que la pantalla de Categorías ahora usa app-button/app-input/app-textarea/app-checkbox
  Cuando el usuario llena el formulario y guarda
  Entonces la categoría se crea igual que antes (mismo servicio, misma validación), con el radio de borde moderado del sistema en todos los controles

Escenario: Caso de error — nombre duplicado
  Dado que el campo "Nombre" ahora es app-input con errorMessage
  Cuando el usuario escribe el nombre de una categoría que ya existe
  Entonces el campo muestra el borde/color de error del sistema y el mensaje "Ya existe una categoría con ese nombre" debajo, igual que antes
```

## 3. Reglas de negocio / mapeo de adopción

**Página (`categories-page.component.ts`):**

- **R1.** Botón "Nueva Categoría" (cabecera) → `app-button` `variant="primary"` `icon="add"`.
- **R2.** Botón "Crear categoría" (estado vacío) → `app-button` `variant="primary"`.
- **R3.** Input de búsqueda ("Buscar por nombre...") → `app-search-field`, mismo
  `[ngModel]`/`(ngModelChange)` que ya tenía (`searchSignal()`/`onSearchInput`), sin cambiar el
  debounce de 300ms existente.
- **R4.** Select de filtro de estado (Todas/Activas/Inactivas/Ocultas en QR) → `app-select`
  (bare, sin `label`: el filtro ya tiene contexto visual propio en la barra de filtros, igual
  criterio que R6 de `specs/HU-006b/spec.md` sobre cuándo usar `Select` vs `SelectField`).
  `options` mapea los 4 valores ya existentes (`all`/`active`/`inactive`/`hidden_qr`) con las
  mismas etiquetas visibles hoy.

**Formulario modal (`category-form.component.ts`):**

- **R5.** Campo "Nombre" → `app-input` `[formControlName]="'name'"`, `label="Nombre"`,
  `[invalid]="nameControl.invalid && nameControl.touched"`, `[errorMessage]` resuelto por un
  getter nuevo (`nameErrorMessage()`) que reproduce los 2 mensajes ya existentes (`required` /
  `duplicateName`) — mismo texto exacto, para que el test de caracterización de cada mensaje no
  cambie.
- **R6.** Campo "Descripción" → `app-textarea` `[formControlName]="'description'"`,
  `label="Descripción"`, `rows="3"`.
- **R7.** Lista de checkboxes de presentaciones → cada fila usa `app-checkbox`
  `[label]="p.name"` con `[ngModel]="selectedPresentationIds.has(p.id)"`
  `(ngModelChange)="togglePresentation(p.id)"` y `[ngModelOptions]="{ standalone: true }"` (no es
  parte del `FormGroup` reactivo del formulario — sigue siendo el `Set` manual ya existente, solo
  cambia el control visual). El indicador "inactiva" se mueve fuera del `<label>` que generaba el
  markup anterior (ya no existe: `app-checkbox` trae su propio `<label>` interno) a un `<span>`
  hermano en el mismo contenedor de fila.
- **R8.** Botones "Cancelar"/"Guardar" → `app-button` `variant="secondary"` (Cancelar) y
  `variant="primary"` (Guardar), con `[loading]="categoryService.isSubmitting()"` en "Guardar"
  (sustituye el texto manual `"Guardando..."` — `app-button` ya resuelve el spinner, R3 de
  `specs/HU-006a/spec.md`).

## 4. Fuera de alcance (con motivo)

- **R9 (corrección posterior al primer corte de esta historia).** El campo "Orden" **sí** se
  adoptó (`app-input` `type="number"`), a pedido del usuario tras ver la primera versión — dejarlo
  nativo era visualmente inconsistente con "Nombre"/"Descripción", exactamente lo que motivó
  HU-006. El riesgo real seguía siendo el mismo (`app-input` implementa
  `ControlValueAccessor<string>`, no numérico, ver `specs/HU-006a/spec.md` R4): su `onInput`
  siempre llama a `onChange` con un `string`. Se resolvió **sin tocar el contrato de `app-input`**
  — `CategoryFormComponent.onSubmit()` coerciona `display_order` a `number | null`
  (`coerceDisplayOrder()`) justo antes de construir el payload, el único punto que realmente
  habla con la API. El `FormControl<number | null>` sigue declarado igual; en tiempo de ejecución
  puede contener un `string` mientras el usuario escribe (no se cambia su tipo declarado, solo se
  corrige en el límite de salida). Test nuevo:
  `category-form.component.spec.ts` → "escribir en el campo de orden (string, vía app-input) se
  envía como number en el payload".
- ~~Toggle "Visible/Oculta en QR" en la tabla.~~ **Adoptado también (R10, corrección posterior a
  pedido del usuario)** — sí se justificaba: era exactamente la forma de píldora (`rounded-full`)
  que motivó HU-006, visible en la captura que el usuario señaló. Se resolvió sin forzar
  `app-switch` fuera de su contrato: se le agregó un `@Input() disabled` propio (además de
  `setDisabledState`, el CVA) — mismo criterio ya usado en `app-radio`
  (R4 de `specs/HU-006b/spec.md`: un `@Input()` propio que se combina con el estado externo, no
  lo reemplaza) — así la fila lo deshabilita por `[disabled]="!cat.active"` sin necesitar un
  `FormControl` por fila. El valor y el cambio se conectan con `[ngModel]`/`(ngModelChange)`
  plano (sin `<form>` envolvente, no hace falta `standalone: true`). El `title` dinámico se pasa
  como atributo nativo (`[attr.title]`), sin que `SwitchComponent` necesite exponerlo. Un test
  nuevo de caracterización tuvo que esperar un microtask (`await fixture.whenStable()`) antes de
  leer el DOM: `NgModel` aplica su primer `writeValue()` vía `resolvedPromise.then()`, no
  síncrono dentro de `detectChanges()`.
- **Botones de solo ícono ("Editar", "Activar"/"Desactivar") y el ícono decorativo de categoría
  en cada fila.** No son el caso de uso de `app-button` (texto + ícono opcional, R3 de
  `specs/HU-006a/spec.md`) — forzarlos perdería su estilo de ícono-solo (`p-2`, sin fondo salvo
  hover) sin ganar nada.
- Cualquier cambio a `category.service.ts`, `category.interface.ts` o al endpoint consumido.

## 5. Tests afectados (ajuste de selector, no de intención)

- `categories-page.component.spec.ts`, prueba `'el selector de filtro ofrece "Ocultas en QR"...'`
  (línea ~180): ya no hay un `<select>` nativo que consultar con
  `nativeElement.querySelector('select')` — se reemplaza por la interacción con `app-select`
  (abrir el listbox, verificar las etiquetas visibles, hacer clic en la opción), conservando la
  misma aserción final (`setVisibleQrFilter`/`setActiveFilter` llamados con los mismos
  argumentos).
- `categories-page.component.spec.ts`, prueba `'ningún ícono se renderiza ya como emoji...'`
  (línea ~86): sigue pasando sin cambios — los íconos (`add`/`category`/`edit`/`circle`) no se
  tocan.
- `category-form.component.spec.ts`: sin cambios — ninguna de sus pruebas consulta el DOM de
  nombre/descripción/orden, todas interactúan con `component.form` directamente.

## 6. Preguntas abiertas

Ninguna.
