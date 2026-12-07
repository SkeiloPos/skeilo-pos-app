# HU-005b: Escala de espaciado estandarizada

**Historia:** Como equipo de desarrollo y diseño de SkeiloPOS, quiero una escala de espaciado estandarizada (base 4 u 8px) expresada como tokens, para que márgenes, paddings y gaps sean consistentes entre pantallas y no se definan a ojo en cada componente nuevo.

## Prioridad y dependencias

- **Prioridad:** P2 dentro de HU-005 (Should). Puede construirse en paralelo con HU-005c.
- **Dependencias:** requiere HU-005a (consume la fuente única de tokens; esta historia define específicamente los tokens de spacing dentro de esa fuente).

## Notas

- Hoy el espaciado se define pantalla por pantalla dentro de los bloques de `src/styles.css` asociados a cada "mini-rediseño" (auth, terminal de mesas, ajustes), sin una escala compartida — mismo patrón de duplicación que motivó HU-005a.
- Tailwind v4 ya trae una escala de espaciado por defecto (`p-1`, `p-2`, `gap-4`, etc.); esta historia decide si se reusa esa escala con una convención de uso, o se sobreescribe con tokens propios — **pregunta abierta, no se asume la respuesta aquí**, se resuelve en spec técnica.

## Criterios de aceptación

```gherkin
Escenario: Flujo feliz — un componente nuevo usa la escala de espaciado estandarizada
  Dado que existe la escala de espaciado (ej. tokens `--space-1` = 4px, `--space-2` = 8px, `--space-4` = 16px)
  Cuando el equipo construye un formulario nuevo en el módulo de ajustes
  Entonces todos los márgenes, paddings y gaps del formulario usan valores de la escala, sin valores arbitrarios como `padding: 13px`

Escenario: Caso de error — se agrega un valor de espaciado fuera de la escala
  Dado que la escala de espaciado está definida y documentada
  Cuando un desarrollador agrega una regla CSS con un valor de espaciado que no pertenece a la escala (ej. `margin: 11px`)
  Entonces la revisión de código lo marca como desviación y exige usar el token más cercano de la escala
```
