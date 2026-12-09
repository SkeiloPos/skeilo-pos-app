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

**Imagen:**
- El `<label>` + `<input type="file" accept="image/*" class="hidden">` → `app-upload-field`
  `accept="image/*"`, con `[ngModel]`/`(ngModelChange)` — `onImageSelected` cambia de firma
  (`Event` → `File | null`), mismo ajuste que `onFileSelected` en
  `product-import-modal.component.ts` (HU-008 1/2, sección 2).
- "Cancelar imagen" (texto solo, sin borde) → `app-button` `variant="ghost"` `size="sm"`.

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

1. **`variant="ghost"` `size="sm"` para los 6 botones de texto simple** (Cancelar imagen,
   Inventario, + Agregar insumo, + Agregar sabores a elegir, Copiar insumos…, Restaurar):
   **aprobado**. `ghost` agrega altura fija (`h-8`) y hover con fondo que hoy no tienen, pero es
   el mismo tipo de ajuste visual menor ya aceptado en HU-007/HU-008 (1/2) para otros botones de
   texto — no cambia el patrón de interacción ni el caso de uso del control.
2. **"+ Agregar tamaño" con `app-button fullWidth` sin borde punteado** (la biblioteca no tiene
   variante punteada): **aprobado**. Pierde el borde discontinuo; se mantiene el ícono "+" y el
   texto, ancho completo, igual ubicación.

## 6. Tests afectados (ajuste de selector, no de intención)

A determinar en la implementación — `product-form.component.spec.ts` (1924 líneas) probablemente
consulta varios `nativeElement.querySelector('input')`/`textarea`/`button[role="switch"]` que
dejarán de existir como nativos; se ajustan los selectores igual que la sección 5 de
`specs/HU-007/spec.md`, sin cambiar la aserción final sobre el método del servicio invocado.

## 7. Estado

**Pendiente.** Sin empezar — spec resuelta, lista para implementar.
