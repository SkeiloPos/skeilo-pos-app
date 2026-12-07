# HU-005a: Design tokens como fuente única de verdad visual

**Historia:** Como equipo de desarrollo y diseño de SkeiloPOS, quiero una única fuente de tokens de color, tipografía, espaciado, bordes/radios y sombras (con variantes de tema claro/oscuro), para dejar de redeclarar estos valores pantalla por pantalla y poder cambiar el lenguaje visual completo editando un solo lugar.

## Prioridad y dependencias

- **Prioridad:** P1 dentro de HU-005 (Should). Es la base de la que dependen HU-005b, HU-005c, HU-005d y HU-005e.
- **Dependencias:** ninguna hacia atrás. Bloquea el resto de sub-historias de HU-005.

## Notas

- Hallazgo real: `src/styles.css` ya tiene 3 bloques de tokens redeclarados por pantalla (auth, terminal de mesas, ajustes — specs internas 095/131/137), cada uno dentro de su propio tema (ej. `.auth-theme`) para no "repintar pantallas que esa spec no toca". Esa es exactamente la señal de que falta una fuente única: hoy cambiar un color implica tocar 3+ lugares distintos y arriesgar inconsistencia.
- La carpeta `design/_ds/skeilopos-design-system-.../tokens/{colors,spacing,typography,theme-light,theme-dark}.css` que citan esos comentarios no existe en el repo (se aplicó fuera de control de versiones). Esta historia es la oportunidad de traer esos tokens de vuelta al repo como fuente versionada, en vez de reconstruirlos desde cero.
- No hay `tailwind.config.*` explícito (el proyecto usa Tailwind v4 vía `@import "tailwindcss"`), así que los tokens de esta historia deben convivir con ese esquema, no asumir un `tailwind.config.js` clásico.
- **Pregunta abierta (no se asume, se resuelve en spec técnica):** si los tokens viven como CSS custom properties en `:root`/`styles.css`, o se migran a un archivo de configuración de Tailwind v4 (`@theme`).

## Criterios de aceptación

```gherkin
Escenario: Flujo feliz — cambiar el color primario desde un solo lugar
  Dado que existen los tokens centralizados de color (ej. `--color-primary`, `--color-surface`)
  Cuando el equipo cambia el valor de `--color-primary` en el archivo de tokens
  Entonces el cambio se refleja en todas las pantallas que lo consumen (auth, terminal de mesas, ajustes), sin editar ningún otro archivo

Escenario: Caso de error — una pantalla redeclara un token en vez de consumirlo
  Dado que existe el token `--color-primary` definido en la fuente única de tokens
  Cuando se agrega una regla CSS que define un valor de color hardcodeado (ej. `#3B82F6`) en lugar de `var(--color-primary)` dentro de un componente nuevo
  Entonces la revisión de código rechaza el cambio y exige usar el token existente
```
