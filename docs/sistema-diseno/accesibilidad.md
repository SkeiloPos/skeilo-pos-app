# Auditoría de accesibilidad del sistema de diseño (HU-005f)

> Alcance: tokens de color (HU-005a), jerarquía tipográfica (HU-005c) y estados de foco de
> componentes (HU-005e). **No** audita las ~49 pantallas fuera del sistema de diseño
> (fuera de alcance, decidido con el equipo — ver `specs/HU-005f/spec.md`).
> Método: cálculo manual de contraste WCAG (luminancia relativa, el mismo método que ya
> usan los comentarios existentes de `styles.css`), sin herramienta automatizada.

## Contraste de color — resultado completo

| Par | Claro | Oscuro | Veredicto |
|---|---|---|---|
| `--color-text-primary` / superficie | 19.43:1 | 13.98:1 (sobre card) | ✅ AA/AAA |
| `--color-text-secondary` / superficie | 10.35:1 | 9.85:1 | ✅ AA/AAA |
| `--color-text-muted` / superficie | 4.76:1 | 5.71:1 | ✅ AA (texto normal) |
| `--color-text-subtle` / superficie | 2.56:1 | 3.07:1 | ⚠️ Ver nota 1 |
| `--color-primary-text` / superficie | 7.10:1 | 5.38:1 (oscuro) | ✅ AA/AAA |
| `--color-on-primary` / `--color-primary` (botón) | 5.70:1 | 5.70:1 | ✅ AA |
| `--color-error` / superficie (texto) | 4.70:1 (claro) | 3.98:1→**corregido** | ⚠️→✅ Ver nota 2 |
| `--color-warning` / superficie (texto) | 5.02:1 | 6.81:1 | ✅ AA |
| Anillo de foco (`ring-indigo-400`→**corregido**) | 2.98:1→4.47:1 | 4.90:1→3.27:1 | ⚠️→✅ Ver nota 3 |

### Nota 1 — `--color-text-subtle` (no corregido en esta historia)
Mide 2.56:1 en claro y 3.07:1 en oscuro — por debajo de 4.5:1 (texto normal), aunque el valor
oscuro ya pasa el umbral de 3:1 de texto grande/componentes no textuales. **No tiene ningún
consumidor directo como texto dentro de `styles.css`** hoy: solo alimenta, en oscuro, el puente
`--color-gray-400`/`--color-slate-400` de Tailwind que sí usan ~18 módulos de tenant vía clases
como `text-gray-400`. Auditar esos usos reales (tamaño de fuente, si es texto informativo o
decorativo) requiere revisar las pantallas de esos módulos — eso es exactamente el trabajo "módulo
por módulo" que el equipo decidió dejar fuera del alcance de esta historia (ver spec). **Gap
documentado, no corregido.**

### Nota 2 — `--color-error` en oscuro, usado como texto (corregido)
El token central (`#f43f5e`, 3.98:1) está por debajo de AA cuando se usa como `color:` de texto
real (confirmado: 10 usos en `manual-order-page.component.ts`/`pos-checkout-panel.component.ts` a
11-13px, más 3 en `.ajustes-theme`). `.panel-theme` ya tenía, desde antes de HU-005a, una excepción
para este mismo problema (`#fb7185`, rose-400, 5.44:1). Se extendió esa misma excepción a
`.terminal-theme` y `.ajustes-theme` (oscuro) — ver `src/styles.css`. Los fondos/bordes de error
(`--color-error-soft`, etc.) no cambiaron: la excepción es solo para el color de texto.

### Nota 3 — Anillo de foco de componentes compartidos (corregido)
`focus:ring-indigo-400` (usado en `password-input`, `money-input`, `pagination-bar`) medía 2.98:1
en claro — por debajo del mínimo 3:1 que exige WCAG 2.2 para indicadores de foco (1.4.11/2.4.11).
Se subió a `indigo-500` en los 3 componentes (y se corrigió el comentario de `money-input`). Pasa
a 4.47:1 en claro y se mantiene en 3.27:1 en oscuro. `searchable-select` ya usaba `indigo-500`
desde antes — quedan consistentes los 4.

## Tamaño mínimo legible (HU-005c)

Los roles tipográficos de HU-005c (`specs/HU-005c/spec.md`) usan, como mínimo, 12px
(`--text-label-sm`, badges/labels cortos en mayúsculas o negrita) y 13px (`--text-body-sm`,
texto de ayuda/descripción). Ninguno baja de 12px. El único valor por debajo de eso que existía
en el sistema (`.dm-badge`, 11px) ya se subió a 12px en HU-005c. No hay texto de cuerpo (400,
no negrita) por debajo de 13px en los componentes auditados.

## Estados de foco de componentes (HU-005e)

Ver `docs/sistema-diseno/componentes.md` — todos los controles interactivos documentados
(`money-input`, `password-input`, `searchable-select`, `pagination-bar`) tienen estado de foco
visible tras HU-005e. El único gap de estados que queda documentado y sin corregir es
`searchable-select` sin estado `invalid` (R4 de esa spec, sin consumidor real hoy).

## Navegación por teclado

No se re-verificó manualmente la navegación completa por Tab de ninguna pantalla real (eso
requeriría abrir la app en un navegador, fuera de lo que esta sesión pudo ejecutar). Lo que sí
se confirma por código: ningún componente auditado en HU-005e suprime el foco con
`outline: none`/`focus:outline-none` sin un reemplazo visible (ver corrección de Nota 3 y de
HU-005e R2/R3) dentro del alcance de esta auditoría.
