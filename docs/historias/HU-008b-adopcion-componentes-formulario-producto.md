# HU-008b: Adopción de la biblioteca de componentes en el formulario de producto

**Historia:** Como equipo de desarrollo de SkeiloPOS, quiero que `product-form.component.ts`
(el único archivo que quedó pendiente de [HU-008](./HU-008-adopcion-componentes-carta-menu.md))
use los componentes reutilizables de HU-006 en los controles que calcen con su contrato, para
completar en el módulo "Carta del Menú" la consistencia visual ya lograda en Categorías (HU-007)
y en el resto de Productos (HU-008).

## Prioridad y dependencias

- **Dependencias:** [HU-006a](./HU-006a-button-input-textarea.md),
  [HU-006b](./HU-006b-checkbox-radio-switch-select-search.md),
  [HU-006c](./HU-006c-date-picker-upload-field.md),
  [HU-008](./HU-008-adopcion-componentes-carta-menu.md) (entrega 1/2, mismo patrón ya validado).

## Alcance

Un solo archivo: `product-form.component.ts` (1787 líneas, formulario unificado de
crear/editar producto). Ya tiene test (`product-form.component.spec.ts`, 1924 líneas) — no
aplica la regla de crear test de caracterización primero (CLAUDE.md), solo mantenerlo en verde.

**Controles que se adoptan** (ver detalle y motivo exacto por sección en
`specs/HU-008b/spec.md`):

- Input "Nombre" → `app-input`.
- Textarea "Descripción" → `app-textarea`.
- Input de nombre de variante (en la tabla de tamaños) → `app-input`.
- Switches "Tiene tamaños", "Maneja inventario", "Producto activo", "Es una adición", "Visible
  en menú QR" → `app-switch`.
- Inputs numéricos de cantidad/min/max en insumos fijos y sabores a elegir → `app-input
  type="number"`, con la misma coerción a `number` en el límite de salida que ya usa HU-007 R9
  para "Orden" (el `ControlValueAccessor` de `app-input` es de `string`).
- Botones de texto fijo (Agregar tamaño/insumo/sabores, Inventario, Eliminar, Copiar insumos,
  Restaurar, Cancelar, Guardar producto) → `app-button`.

**Fuera de alcance en este archivo** (mismo criterio que HU-007/HU-008):

- La imagen del producto (miniatura 140×140 + "Cambiar imagen" + "Cancelar imagen"): decisión
  del usuario tras comparar con `app-upload-field` (zona de drag-and-drop completa que
  reemplazaría la miniatura, no solo el input oculto).
- Botones de solo ícono (quitar variante/insumo/grupo/topping, ir a inventario en la fila).
- El selector segmentado "Tipo de preparación" (Preparado/Empacado): es un control de 2 botones
  con `role="radio"` pero estilo de píldora rellena, no el de `app-radio` (círculo + etiqueta) —
  forzarlo cambiaría la UI, no solo el markup.
- Los chips de tamaño activo (`aria-pressed`, selector de pestaña) y el toggle "Ver/Ocultar
  detalle" (texto + chevron ▴/▾ dinámico): mismo patrón que el botón "Filtros" ya excluido en
  HU-008 — no son texto+ícono fijo.
- `app-searchable-select` y `app-money-input`: no son parte de la biblioteca de HU-006, no se
  tocan.
- Cualquier cambio a `product.service.ts`, interfaces de dominio o al endpoint consumido.

## Criterios de aceptación

```gherkin
Escenario: Flujo feliz — editar un producto existente
  Dado que "Nombre", "Descripción" y los switches del formulario ahora usan los componentes de HU-006
  Cuando el usuario cambia esos campos y guarda
  Entonces el producto se actualiza igual que antes (mismo servicio, mismo payload), con el radio de borde moderado del sistema en todos los controles nuevos

Escenario: Caso de error — cantidad de insumo inválida
  Dado que las cantidades de insumos/sabores ahora son app-input numéricos
  Cuando el usuario escribe un valor y el payload se construye al guardar
  Entonces la cantidad se envía como number, igual que con el input nativo anterior
```

## Estado

**Completada.** Build limpio y `product-form.component.spec.ts` en verde (76/76). Suite
completa: 82 tests fallidos sin cambios (línea base preexistente, ninguno en este archivo —
ver `specs/HU-008b/spec.md` §6/§7). Cierra la adopción de HU-006 en `modules/products` junto
con [HU-008](./HU-008-adopcion-componentes-carta-menu.md) (1/2).
