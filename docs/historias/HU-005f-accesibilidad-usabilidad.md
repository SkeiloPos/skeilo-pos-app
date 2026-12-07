# HU-005f: Accesibilidad y usabilidad del sistema de diseño (WCAG 2.2 AA)

**Historia:** Como Marcela y Tomás (usuarios finales del POS), quiero que los componentes y pantallas del sistema de diseño cumplan criterios básicos de accesibilidad (contraste de color, navegación por teclado, foco visible, mensajes comprensibles, diseño responsive), para poder usar SkeiloPOS sin importar mis condiciones de visión, el dispositivo que use o si navego con teclado en vez de mouse.

## Prioridad y dependencias

- **Prioridad:** P5 dentro de HU-005 (Should). Es transversal: aplica sobre los tokens y componentes ya definidos en HU-005a–HU-005e.
- **Dependencias:** requiere HU-005a (tokens de color, para validar contraste), HU-005c (tipografía, para tamaño mínimo legible) y HU-005e (componentes, para validar estados de foco).

## Notas

- Esta es la única sub-historia de HU-005 con persona de usuario final (Marcela/Tomás) en vez de equipo interno, porque la accesibilidad impacta directamente su experiencia de uso, a diferencia de los pilares puramente internos (tokens, arquitectura de componentes).
- **Pregunta abierta (no se asume):** el nivel de auditoría (automatizada con una herramienta tipo axe/Lighthouse vs. revisión manual) y si se audita todo el POS de una vez o módulo por módulo — se decide en spec técnica.

## Criterios de aceptación

```gherkin
Escenario: Flujo feliz — Tomás navega el formulario de apertura de caja solo con teclado
  Dado que Tomás abre el formulario de apertura de caja sin usar el mouse
  Cuando presiona Tab repetidamente para moverse entre los campos y el botón "Abrir caja"
  Entonces cada campo y botón muestra un indicador de foco visible, en el orden lógico del formulario, y puede confirmar la apertura de caja sin tocar el mouse

Escenario: Caso de error — un componente nuevo no cumple el contraste mínimo de color
  Dado que el token de color de texto secundario sobre fondo claro tiene un contraste de 2.8:1
  Cuando se audita ese componente contra el criterio WCAG 2.2 AA de contraste mínimo (4.5:1 para texto normal)
  Entonces la auditoría lo marca como incumplimiento y bloquea su uso hasta que se ajuste el token de color
```
