# HU-005e: Librería de componentes reutilizables con variantes y estados documentados

**Historia:** Como equipo de desarrollo de SkeiloPOS, quiero que cada componente reutilizable tenga sus variantes, propiedades y estados (default, hover, focus, active, disabled) definidos y documentados, para que su comportamiento visual sea predecible y no se reimplemente ni se rompa al cambiarlo en un solo lugar.

## Prioridad y dependencias

- **Prioridad:** P4 dentro de HU-005 (Should).
- **Dependencias:** requiere HU-005a, HU-005b, HU-005c y HU-005d (parte de la clasificación Atomic Design ya hecha, y consume los tokens de color/espaciado/tipografía).

## Notas

- Esta historia construye sobre el inventario existente de `src/app/shared/` (ver HU-005d): el trabajo es documentar y completar estados faltantes, no reescribir los componentes que ya funcionan.
- Los estados de foco visibles se validan en conjunto con HU-005f (accesibilidad), no se duplica el criterio de contraste de foco aquí.

## Criterios de aceptación

```gherkin
Escenario: Flujo feliz — un botón reutilizable cubre todos sus estados documentados
  Dado que el componente "botón primario" está documentado con sus variantes (primario, secundario, destructivo) y estados (default, hover, focus, active, disabled)
  Cuando un desarrollador usa el botón destructivo en estado disabled para "Eliminar producto"
  Entonces el botón se ve y se comporta exactamente como documentado, sin necesidad de sobreescribir estilos manualmente

Escenario: Caso de error — un componente no define el estado disabled y se usa como si lo tuviera
  Dado que el componente "input de búsqueda" no tiene documentado un estado disabled
  Cuando un desarrollador intenta deshabilitarlo pasándole una propiedad `disabled`
  Entonces el componente no aplica un estilo visual inconsistente por su cuenta: la ausencia de ese estado queda registrada como gap pendiente en la documentación del componente, en vez de improvisarse pantalla por pantalla
```
