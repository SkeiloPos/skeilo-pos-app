# HU-006: Biblioteca de componentes de formulario reutilizables

**Historia:** Como equipo de desarrollo de SkeiloPOS, quiero una biblioteca de componentes de
formulario reutilizables (botón, input, textarea, select, campos de búsqueda, selector de fecha,
carga de archivos, checkbox, radio, switch) con variantes, tamaños y estados consistentes, para
dejar de construir e implementar cada control desde cero en cada pantalla, con estilos y radios de
borde distintos entre sí.

Esta es una historia **épica** (paraguas): se divide en 3 bloques incrementales, cada uno INVEST
por sí mismo:

1. [HU-006a](./HU-006a-button-input-textarea.md) — Button, Input, Textarea (la base)
2. HU-006b — Checkbox, Radio Button, Switch, Select, Select Field, Search Field (controles de selección)
3. HU-006c — Date Picker, Upload Field (los más complejos)

## Prioridad y dependencias

- **Dependencias:** requiere HU-005a (tokens de color/radio/espaciado), HU-005c (tipografía),
  HU-005d (ubicación en `shared/atoms`/`shared/molecules`) y HU-005e (estados de foco ya
  corregidos en los átomos existentes — `money-input`/`password-input` son precedente directo de
  cómo se integra `ControlValueAccessor` en este repo).

## Notas

- **Motivación (hallazgo real):** las pantallas actuales mezclan controles con `border-radius`
  completamente distinto entre sí — ej. el botón "Nueva Categoría" y el buscador de categorías
  usan radio 100% (`9999px`/pill), mientras que los botones de "Nueva orden" (`Crear pedido`,
  `Regresar`) usan un radio moderado (~8px). No hay un único componente de botón ni de input: cada
  pantalla declara el suyo con clases de Tailwind sueltas.
- **Regla de forma obligatoria para toda esta épica:** ningún componente nuevo usa
  `border-radius: 9999px`, `50%` ni variantes "pill" — todos consumen un radio moderado de los
  tokens ya existentes (`--radius-sm`/`--radius-md`/`--radius-lg`, HU-005a). Esta regla no aplica
  retroactivamente a los usos "pill" ya existentes en pantallas o componentes fuera de esta épica
  (ej. `.dm-badge`, `.aj-pill-toggle`) — esos son insignias/toggles, no están en la lista de 10
  componentes de esta historia, y tocarlos no está pedido.
- **Alcance de esta épica: solo construir la biblioteca.** No se reemplazan los controles ad-hoc
  de pantallas existentes por estos componentes nuevos — eso es una adopción posterior, historia
  aparte (mismo patrón que HU-005d clasificó antes de que HU-005e documentara, sin tocar consumo).
- Los componentes nuevos no duplican lo que ya existe en `shared/atoms`/`shared/molecules`:
  `money-input` (HU-005d/e) sigue siendo el input de montos; `password-input` sigue resolviendo el
  toggle mostrar/ocultar. El `Input` de esta historia cubre `text`/`number`/`email`; no reimplementa
  `password` (ver `specs/HU-006a/spec.md`).

## Criterios de aceptación (de la épica, ver cada bloque para los específicos)

```gherkin
Escenario: Flujo feliz — un desarrollador usa el botón primario en una pantalla nueva
  Dado que existe el componente de botón con sus variantes y tamaños documentados
  Cuando un desarrollador necesita un botón de acción primaria en una pantalla nueva
  Entonces lo usa con `variant="primary"` sin declarar ningún estilo propio, y el radio de borde es moderado, no 100%

Escenario: Caso de error — se intenta usar un radio de borde al 100% en un componente nuevo
  Dado que la regla de forma de esta épica prohíbe `border-radius` al 100%
  Cuando un desarrollador agrega una clase `rounded-full` a uno de estos componentes
  Entonces la revisión de código lo rechaza y exige un token de radio moderado
```
