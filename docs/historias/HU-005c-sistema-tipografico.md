# HU-005c: Jerarquía tipográfica estandarizada

**Historia:** Como equipo de desarrollo y diseño de SkeiloPOS, quiero una jerarquía tipográfica estandarizada (familias, pesos, tamaños, line-height y letter-spacing para títulos, subtítulos, párrafos, labels y textos de ayuda), para que el texto se vea y se lea de forma consistente en todas las pantallas, con legibilidad validada.

## Prioridad y dependencias

- **Prioridad:** P2 dentro de HU-005 (Should). Puede construirse en paralelo con HU-005b.
- **Dependencias:** requiere HU-005a (consume la fuente única de tokens; esta historia define los tokens tipográficos dentro de esa fuente).

## Notas

- Los 3 "mini-rediseños" existentes (auth, terminal de mesas, ajustes) declaran tokens tipográficos propios dentro de `src/styles.css`, cada uno dentro de su tema — mismo patrón de duplicación que las demás sub-historias de HU-005.
- La legibilidad (tamaño mínimo de fuente, contraste del texto) se valida en conjunto con HU-005f (accesibilidad), no se duplica el criterio aquí.

## Criterios de aceptación

```gherkin
Escenario: Flujo feliz — un título nuevo usa el estilo tipográfico estandarizado
  Dado que existen los estilos tipográficos definidos (ej. `.text-heading-lg`, `.text-body`, `.text-label`)
  Cuando el equipo agrega un título de sección en una pantalla nueva del módulo de reportes
  Entonces el título usa la clase/token `.text-heading-lg` (familia, peso, tamaño, line-height y letter-spacing definidos ahí), sin declarar un `font-size` o `font-weight` propio

Escenario: Caso de error — un párrafo usa un tamaño de fuente menor al mínimo legible definido
  Dado que la jerarquía tipográfica define un tamaño mínimo de 14px para texto de cuerpo
  Cuando un desarrollador agrega un párrafo con `font-size: 11px`
  Entonces la revisión de código lo rechaza por no cumplir el tamaño mínimo legible de la jerarquía
```
