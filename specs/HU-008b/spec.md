# Spec: HU-008b — Adopción de la biblioteca de componentes en el formulario de producto (2/2)

## 1. Contexto

Cierra la adopción de HU-006 en `modules/products`: el único archivo que quedó fuera de
`specs/HU-008/spec.md` (1/2) por tamaño/riesgo. Mismo patrón validado en HU-007 y HU-008 (1/2):
cambio de presentación, no de comportamiento ni de servicio.

`product-form.component.ts` ya tiene test (`product-form.component.spec.ts`, 1924 líneas) — no
aplica la regla de CLAUDE.md de crear un test de caracterización antes de tocarlo (esa regla es
para flujos *sin* test); el objetivo es mantenerlo en verde, ajustando solo los selectores que
dejen de existir (igual que la sección 5 de `specs/HU-007/spec.md`).

## 2. Mapeo de adopción

**Datos básicos (sección 1):**
- Input "Nombre" → `app-input` `[ngModel]="draft().name"`
  `(ngModelChange)="setField('name', $event)"` (sin `<form>` reactivo de por medio, mismo
  patrón plano ya usado en los switches de HU-007/HU-008).
- Textarea "Descripción" → `app-textarea`, mismo `ngModel`/`ngModelChange` sobre `setField`.
- "Categoría" (`app-searchable-select`) y "Precio" (`app-money-input`) → sin cambios, no son
  parte de la biblioteca de HU-006.
- "Tipo de preparación" (2 botones `role="radio"` en píldora rellena) → **fuera de alcance**, ver
  sección 5.

**Imagen: fuera de alcance (corrección tras revisar el markup real).** El `<label>` +
`<input type="file">` oculto conviven con una miniatura 140×140 de la imagen actual — a
diferencia del modal de importación (HU-008 1/2), donde no hay preview que compita con la zona
de `app-upload-field`. Ese componente es una zona de drag-and-drop completa (ícono + texto
"Arrastra un archivo…" o nombre+tamaño del archivo elegido): forzarlo aquí quitaría la miniatura
y cambiaría la experiencia de edición de imagen, no solo el markup. Decisión del usuario:
mantener nativo (ver sección 5). "Cancelar imagen" sigue siendo texto suelto junto a esa zona,
también nativo (va ligado a la miniatura, no tiene sentido adoptarlo aislado).

**Tamaños y precios (sección 2):**
- Switch "Tiene tamaños" (`toggleHasSizes`) → `app-switch`.
- Input de nombre de variante (texto) → `app-input`.
- Botón "Inventario" (texto + ícono fijo, navega) → `app-button` `variant="ghost"` `size="sm"`
  `icon="inventory"`.
- Botón "Eliminar" (texto, rojo) → `app-button` `variant="danger"` `size="sm"`. Se mantiene
  condicionado a `draft().variants.length > 1`, igual que hoy.
- Botón "+ Agregar tamaño" (ancho completo, borde punteado) → `app-button` `variant="ghost"`
  `fullWidth="true"` `icon="add"`.
- Chips de tamaño activo (`aria-pressed`, selector de pestaña) y botones de solo ícono
  (arrastrar, no aplica) → sin cambios.

**Inventario / insumos fijos (sección 3):**
- Switch "Maneja inventario" (`toggleTracksInventory`) → `app-switch`.
- Input "Cant." de cada línea de receta → `app-input` `type="number"` (ver R2, coerción al
  payload).
- Botón "+ Agregar insumo" (texto, sin borde) → `app-button` `variant="ghost"` `size="sm"`.
- Botón de quitar línea (solo ícono) → sin cambios.

**Sabores a elegir / grupos de opciones (sección 4):**
- Inputs "elige [min] a [max]" y "descuenta [cantidad]" → `app-input` `type="number"` cada uno
  (ver R2).
- Botón "+ Agregar sabores a elegir" (texto, sin borde) → `app-button` `variant="ghost"`
  `size="sm"`.
- Botón "Copiar insumos y sabores de «…» a los otros tamaños" (texto, borde punteado) →
  `app-button` `variant="ghost"` `size="sm"`.
- Botón "Ver/Ocultar detalle" (texto + chevron ▴/▾ dinámico) y botón de quitar grupo (solo
  ícono) → **fuera de alcance**, ver sección 5.

**Toppings (sección 5):** sin cambios — el único control es el botón de quitar (solo ícono) y
`app-searchable-select`.

**Configuración adicional (sección 6):**
- Switches "Producto activo" (`toggleActive`), "Es una adición" (`toggleIsTopping`), "Visible en
  menú QR" (`toggleVisibleEnQr`) → `app-switch`, con `[disabled]` si aplica (mismo criterio que
  el switch "Agotado" de `product-detail-page` en HU-008 1/2 — por ahora ninguno de estos 3 lo
  necesita, se deja el `@Input() disabled` ya existente en `SwitchComponent` disponible por si
  cambia).
- Botón "Restaurar" (texto, `[disabled]="service.isSubmitting()"`) → `app-button`
  `variant="ghost"` `size="sm"` `[disabled]`.

**Acciones (footer):**
- "Cancelar" → `app-button` `variant="secondary"`.
- "Guardar producto" → `app-button` `variant="primary"` `icon="check"`
  `[loading]="service.isSubmitting()"` `[disabled]="!canSave() || uploading()"` (sustituye el
  texto manual "Guardando…" — `app-button` ya resuelve el spinner, igual que R8 de
  `specs/HU-007/spec.md`).

## 3. Reglas de negocio

- **R1.** Ningún cambio de comportamiento, validación ni de servicio — solo presentación. Mismos
  textos, mismas condiciones de habilitado/deshabilitado, mismo payload al guardar.
- **R2.** `app-input` implementa `ControlValueAccessor<string>` (no numérico, R4 de
  `specs/HU-006a/spec.md`). Los 4 puntos numéricos (`quantity` de receta, `min_select`,
  `max_select`, `quantity_per_option`) siguen escribiéndose en el `draft()` tal como hoy — se
  coerciona a `number` en el mismo punto donde ya se escribe (`setRecipeField`/`setGroupField`),
  no en el `ControlValueAccessor`, igual criterio que R9 de `specs/HU-007/spec.md` con "Orden".
- **R3.** `app-upload-field` no sube el archivo (R3 de `specs/HU-006c/spec.md`, ya aplicado en
  R2 de `specs/HU-008/spec.md` para el modal de importación): `onImageSelected` sigue guardando
  el `File` pendiente en `pendingImage()` y la subida real sigue ocurriendo en `save()`, sin
  tocar `productService`.

## 4. Fuera de alcance (con motivo)

- **Selector "Tipo de preparación"** (2 botones `role="radio"`, píldora rellena de ancho
  completo). `app-radio` es círculo + etiqueta (ver `radio.component.ts`) — un patrón visual
  distinto, no un simple cambio de markup. Queda nativo, mismo criterio que HU-007/HU-008 sobre
  controles cuyo caso de uso no calza con el componente de la biblioteca.
- **Chips de tamaño activo** (`aria-pressed`, selector de pestaña entre variantes) y **botón
  "Ver/Ocultar detalle"** (texto que cambia + chevron ▴/▾ dinámico): mismo criterio que el botón
  "Filtros" ya excluido en `specs/HU-008/spec.md` — no son texto+ícono fijo.
- Botones de solo ícono (quitar variante/línea de receta/grupo/topping).
- `app-searchable-select`, `app-money-input`: no son parte de la biblioteca de HU-006.
- Cualquier cambio a `product.service.ts`, interfaces de dominio (`product.interface.ts` y
  afines) o al endpoint consumido.

## 5. Decisiones (preguntas resueltas)

1. **`variant="ghost"` `size="sm"` para los 5 botones de texto simple** (Inventario, + Agregar
   insumo, + Agregar sabores a elegir, Copiar insumos…, Restaurar): **aprobado**. `ghost` agrega
   altura fija (`h-8`) y hover con fondo que hoy no tienen, pero es el mismo tipo de ajuste
   visual menor ya aceptado en HU-007/HU-008 (1/2) para otros botones de texto — no cambia el
   patrón de interacción ni el caso de uso del control. ("Cancelar imagen" queda fuera: ver
   decisión de la sección de Imagen, más abajo — va ligado a la miniatura, que se mantiene
   nativa.)
2. **"+ Agregar tamaño" con `app-button fullWidth` sin borde punteado** (la biblioteca no tiene
   variante punteada): **aprobado**. Pierde el borde discontinuo; se mantiene el ícono "+" y el
   texto, ancho completo, igual ubicación.
3. **Input de nombre de variante pierde `maxlength="200"`** (`app-input` no expone esa opción,
   solo `app-textarea` tiene `maxLength`): aceptado como tradeoff menor — es solo un tope de
   navegador sin validación equivalente en `variant-name.validator.ts` ni en el backend conocido
   desde este archivo, no cambia ninguna regla de negocio real.
4. **Los 4 inputs numéricos (cantidad de receta, min/max/cantidad de grupos) pierden `min`/`step`
   nativos** (`app-input type="number"` no los expone): mismo tradeoff menor que el punto 3 —
   solo afectaban las flechitas del spinner y la validación nativa del navegador; la coerción a
   `number` real sigue ocurriendo en `setRecipeField`/`setGroupField` igual que antes (R2).
5. **Botón "Eliminar" de cada fila de tamaño con `app-button variant="danger"` (pastilla roja
   sólida)**, en vez de quedarse nativo: **aprobado** por el usuario, a pedido explícito tras ver
   la alternativa (pastilla sólida vs. texto rojo sin fondo) — mismo criterio que R9/R10 de
   `specs/HU-007/spec.md` (correcciones pedidas tras ver el primer corte).
6. **Imagen del producto (miniatura 140×140 + "Cambiar imagen" + "Cancelar imagen"): queda
   nativa**, no se adopta `app-upload-field`. A diferencia del modal de importación (HU-008 1/2),
   aquí convive con una miniatura real de la imagen actual; `app-upload-field` es una zona de
   drag-and-drop completa (ícono+texto o nombre+tamaño de archivo) que remplazaría esa miniatura,
   no solo el input oculto — cambiaría la experiencia de edición de imagen, no solo el markup.
   Decisión explícita del usuario tras comparar ambas opciones.

## 6. Tests afectados (ajuste de selector, no de intención)

`product-form.component.spec.ts` (1924 líneas, 76 pruebas) — todas en verde tras el ajuste:

- `switchButton()`, `isToppingSwitch()`, `visibleEnQrSwitch()`: ya no buscan
  `button[role="switch"][title*="..."]` sino `app-switch[title*="..."] input[role="switch"]` — el
  `role="switch"` y el `aria-checked` ahora viven en el `<input>` interno de `app-switch`, y el
  `title` dinámico quedó en el host del componente (`[attr.title]`), no en ese `<input>`.
- 2 pruebas que mutan el signal del formulario directamente (`component.toggleIsTopping()`,
  `component.toggleVisibleEnQr()`, sin pasar por un clic en el switch) necesitaron un
  `detectChanges()` extra después de `await fixture.whenStable()`: el `ngOnChanges` de `NgModel`
  aplica `writeValue()` en un microtask propio (`resolvedPromise.then()`, ver
  `forms_directives`) que solo marca la vista para revisión — hace falta otro `detectChanges()`
  para que efectivamente se pinte. No hizo falta en las pruebas que disparan el toggle con un
  `.click()` real sobre el switch (su `checked` interno se actualiza en el mismo handler, sin
  esperar el viaje de ida y vuelta por `NgModel`).
- Ninguna aserción sobre el servicio/payload cambió.

## 7. Estado

**Completada.** Build limpio (`ng build`), `product-form.component.spec.ts` en verde (76/76).
Suite completa: 82 tests fallidos sin cambios (línea base preexistente y no relacionada, misma
documentada en `specs/HU-008/spec.md` §6 — ninguno en `product-form`). Cierra la adopción de
HU-006 en `modules/products` junto con `specs/HU-008/spec.md` (1/2).
