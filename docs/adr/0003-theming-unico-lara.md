# ADR 0003: Ampliar el ADR 0002 — theming único con el preset Lara (light/dark), sin paleta custom

## Estado

Aceptado

## Contexto

El ADR 0002 adoptó PrimeNG con preset Lara, pero limitado a componentes nuevos, dejando fuera
las pantallas existentes y su sistema de color propio (`src/styles/tokens.css` +
`.auth-theme`/`.panel-theme`/`.terminal-theme`/`.ajustes-theme` en `src/styles.css`). Fijó
`darkModeSelector: false` porque entonces el repo no tenía modo oscuro, y dejó dicho
explícitamente: "se puede activar cuando exista esa historia, sin tocar esta decisión" y
"si en el futuro se decide migrar lo existente ... cada migración necesita su propio test de
caracterización ... no se resuelve con este ADR".

Desde entonces apareció `PanelThemeService`, un toggle claro/oscuro real pero acotado solo al
dashboard (`.panel-theme`). El resto de pantallas y los componentes PrimeNG seguían sin modo
oscuro.

El usuario pidió ahora, de forma explícita, usar los temas light/dark oficiales de Lara en todo
el sistema y eliminar cualquier paleta custom — exactamente la condición que el ADR 0002 dejó
puesta para revisar su propio alcance.

## Decisión

Se amplía el ADR 0002: PrimeNG/Lara deja de ser "solo para componentes nuevos" y pasa a ser la
**única fuente de color** de toda la app, en ambos modos. El mecanismo (ver
`specs/HU-015/spec.md`) no es reescribir cada pantalla para hablar con clases PrimeNG
directamente, sino convertir `tokens.css` en una capa de alias a las variables `--p-*` que genera
Lara — así ningún archivo consumidor de `var(--color-*)` necesita cambiar, pero ningún color sale
ya de una paleta propia.

`darkModeSelector` pasa de `false` a `'.p-dark'`, controlado por el mismo servicio que ya
gestionaba el toggle del dashboard, ahora para toda la app.

## Alternativas consideradas

- **Dejar el ADR 0002 tal cual y limitar el cambio a la config de PrimeNG** (sin tocar
  `tokens.css`/`styles.css`). Rechazada: el usuario pidió explícitamente eliminar la paleta
  custom, no solo habilitar dark mode en los componentes Prime.
- **Reescribir cada pantalla para usar clases/tokens de PrimeNG directamente, borrando
  `tokens.css`.** Rechazada por ahora: ~300 archivos consumen `var(--color-*)`; cambiarlos todos
  a mano sin tests de color posibles es un riesgo de regresión visual que no se puede cubrir en
  una sola sesión. La capa de alias logra el mismo resultado de fondo (cero paleta propia) con
  una superficie de cambio muchísimo menor.

## Consecuencias

**Positivas**

- Un solo sistema de color para toda la app: PrimeNG/Lara. `tokens.css` dejó de ser una fuente de
  valores propia; es una capa de nombres estables que el resto del código ya usaba.
- Dark mode real en las 4 pantallas (antes solo el dashboard lo tenía) y en los componentes
  PrimeNG, sin tocar ninguna plantilla.

**Negativas / riesgos aceptados**

- Los tests que (si los hay) fijaran un valor hex concreto de color quedan desalineados y deben
  revisarse caso por caso.
- La variable `--p-*` exacta que corresponde a cada `--color-*` depende del CSS que Lara genera en
  este momento (versión de `@primeuix/themes`); si una futura versión de Lara renombra sus
  variables, la capa de alias de `tokens.css` es el único lugar a tocar.
