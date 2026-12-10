# HU-008: Adopción de la biblioteca de componentes en Carta del Menú

**Historia:** Como equipo de desarrollo de SkeiloPOS, quiero que el módulo "Carta del Menú"
(`modules/products`) use los componentes reutilizables de HU-006 en vez de botones/inputs/selects
sueltos, para extender a este módulo la consistencia visual ya lograda en Categorías (HU-007).

## Prioridad y dependencias

- **Dependencias:** [HU-006a](./HU-006a-button-input-textarea.md),
  [HU-006b](./HU-006b-checkbox-radio-switch-select-search.md),
  [HU-007](./HU-007-adopcion-componentes-categorias.md) (mismo patrón de adopción ya validado).

## Alcance

El módulo tiene 5 archivos; por tamaño/riesgo se divide en 2 entregas:

1. **Esta entrega:** `products-page.component.ts`, `product-list-card.component.ts`,
   `product-detail-page.component.ts`, `product-import-modal.component.ts` (4 archivos chicos).
2. **Aparte, a decidir después:** `product-form.component.ts` (1787 líneas, ~30 controles
   nativos — switches/radios a mano, líneas de receta/grupos de opciones — con 1924 líneas de
   tests ya existentes). No se toca en esta historia.

**Fuera de alcance en los 4 archivos de esta entrega (mismo criterio que HU-007):** los botones
de solo ícono en la tabla/tarjetas (marcar agotado, editar, activar/desactivar, ver detalle) — no
son el caso de uso de `app-button`.

`product-import-modal.component.ts` no tenía test — se le crea un test de caracterización antes
de tocarlo (regla de CLAUDE.md: "antes de modificar un flujo sin tests, crea primero un test de
caracterización que fije su comportamiento actual").

## Criterios de aceptación

```gherkin
Escenario: Flujo feliz — crear un producto nuevo desde el listado
  Dado que "Nuevo producto", "Exportar carta" e "Importar Excel" ahora son app-button
  Cuando el usuario hace clic en "Nuevo producto"
  Entonces navega al formulario de creación igual que antes, con el radio de borde moderado del sistema en todos los controles

Escenario: Caso de error — importar un Excel con filas inválidas
  Dado que app-upload-field reemplaza el <input type="file"> oculto del modal de importación
  Cuando el usuario elige un archivo y el backend responde con errores de fila
  Entonces el modal muestra el mismo resumen de errores que antes (sin cambiar el servicio ni el parseo de la respuesta)
```

## Estado

**Completada** (4 archivos chicos: `products-page.component.ts`, `product-list-card.component.ts`
sin cambios, `product-detail-page.component.ts`, `product-import-modal.component.ts` con su test
de caracterización nuevo). Build limpio y suite completa sin regresiones. `product-form.component.ts`
se abordó aparte en
[HU-008b](./HU-008b-adopcion-componentes-formulario-producto.md) — también completada.
