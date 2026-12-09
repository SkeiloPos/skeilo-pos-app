# HU-006a: Componentes Button, Input y Textarea

**Historia:** Como equipo de desarrollo de SkeiloPOS, quiero componentes reutilizables de botón,
campo de texto y área de texto, con sus variantes, tamaños y estados documentados, para dejar de
declarar botones e inputs con clases de Tailwind sueltas y distinto radio de borde en cada
pantalla.

## Prioridad y dependencias

- **Dependencias:** HU-005a (tokens), HU-005c (tipografía), HU-005d (ubicación Atomic Design).
  Bloquea HU-006b/HU-006c (reusan el mismo radio/altura/tipografía base).

## Notas

- Ningún radio de borde al 100% (ver HU-006, regla de forma). Radio moderado: `--radius-md` (8px),
  el mismo que ya usan `.auth-input`/`.auth-button` (HU-005a) — no se inventa un valor nuevo.
- `Input` no reimplementa `password` (ver `shared/atoms/password-input`, ya existente) ni el
  formateo de montos (ver `shared/atoms/money-input`, ya existente) — cubre `text`/`number`/`email`.
- Solo se construye la biblioteca, no se adopta en pantallas existentes (ver HU-006, alcance).

## Criterios de aceptación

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
