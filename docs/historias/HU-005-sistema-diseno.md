# HU-005: Sistema de diseño centralizado para SkeiloPOS

**Historia:** Como equipo de desarrollo y diseño de SkeiloPOS, quiero contar con un sistema de diseño centralizado (tokens, tipografía, espaciado, arquitectura de componentes, componentes reutilizables y reglas de accesibilidad), para dejar de rediseñar e implementar cada pantalla de forma aislada y duplicada, y así construir pantallas nuevas más rápido y con una experiencia visual consistente para Marcela y Tomás.

Esta es una historia **épica** (paraguas): se divide en 6 sub-historias por pilar, cada una INVEST por sí misma. El orden de construcción sugerido es:

1. [HU-005a](./HU-005a-tokens-diseno.md) — Design tokens (fuente única de verdad)
2. [HU-005b](./HU-005b-sistema-espaciado.md) — Sistema de espaciado
3. [HU-005c](./HU-005c-sistema-tipografico.md) — Sistema tipográfico
4. [HU-005d](./HU-005d-arquitectura-atomic-design.md) — Arquitectura de componentes (Atomic Design)
5. [HU-005e](./HU-005e-componentes-reutilizables.md) — Librería de componentes reutilizables
6. [HU-005f](./HU-005f-accesibilidad-usabilidad.md) — Accesibilidad y usabilidad (WCAG 2.2 AA)

## Prioridad y dependencias

- **Prioridad:** Should (PRD §5, ítem 16). Dentro del Should, P1 de esta iniciativa (es la base de la que dependen las demás sub-historias).
- **Dependencias:** ninguna con los Must #1–#4 de la iteración actual (checklist, tour, ayuda contextual, mensajes de error); pueden avanzar en paralelo. Las sub-historias de HU-005 sí dependen entre sí — ver cada una.

## Notas

- **Motivación (hallazgo real, no hipotético):** `src/styles.css` documenta en sus propios comentarios 3 aplicaciones aisladas de un "sistema de diseño SkeiloPOS" (specs internas 095, 131, 137 — auth, terminal de mesas, ajustes), cada una redeclarando tokens dentro de su propio tema (`.auth-theme`, etc.) en vez de compartir una fuente única. La carpeta `design/_ds/skeilopos-design-system-.../tokens/` que citan esos comentarios **no existe en el repo**: se entregó y aplicó fuera de control de versiones.
- Riesgo si no se actúa: cada pantalla nueva vuelve a redeclarar sus propios valores de color/tipografía/espaciado, profundizando la inconsistencia y la duplicación ya detectada.
- No hay hoy carpeta `components/ui/` ni organización Atomic Design; los componentes reutilizables existentes viven sueltos en `src/app/shared/` (`icon`, `feedback`, `charts`, `pagination`, `money-input`, `password-input`, `searchable-select`, entre otros) — punto de partida para HU-005d/e, no para reconstruir desde cero.
- **Fuera de alcance de esta épica:** el rediseño de experiencia (UX) del módulo `tables` (PRD §6, ítem 14, Won't). HU-005 estandariza tokens/componentes que ese módulo también consumirá, pero no cambia su flujo ni su layout.
- **Pregunta abierta (no se asume):** el stack de implementación (CSS custom properties vs. una librería tipo Radix/shadcn, si se versiona una carpeta `design/_ds/` en el repo) se decide en la fase de spec técnica (`specs/`), no en esta HU.

## Criterios de aceptación

```gherkin
Escenario: Flujo feliz — una pantalla nueva usa el sistema de diseño en vez de valores hardcodeados
  Dado que las 6 sub-historias de HU-005 están implementadas
  Cuando el equipo construye una pantalla nueva del POS (por ejemplo, un nuevo módulo de reportes)
  Entonces todos sus colores, tipografías, espaciados y componentes provienen de los tokens y componentes centralizados, sin declarar valores propios duplicados

Escenario: Caso de error — se intenta agregar un color o tamaño de fuente fuera de los tokens definidos
  Dado que existe la librería de tokens de HU-005a
  Cuando un desarrollador agrega una regla CSS con un valor de color o tipografía que no está en los tokens
  Entonces la revisión de código (lint de estilos o code review) lo marca como una desviación del sistema de diseño, igual que ya pasó 3 veces antes de esta iniciativa (auth, tables, ajustes)
```
