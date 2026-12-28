# ADR 0002: Adoptar PrimeNG (preset Lara) como librería de componentes para desarrollo nuevo

## Estado

Aceptado

## Contexto

`docs/sistema-diseno/componentes.md` (HU-005e) deja constancia de que SkeiloPOS **no tiene hoy
una librería de componentes de formulario/acción**: los "botones" son clases CSS por tema
(`.auth-button`, `.aj-btn-primary`, `.dm-btn-primary`) o utilidades de Tailwind sueltas por
pantalla, y no existe un `<app-button>` compartido. Los pocos átomos/moléculas reutilizables que
sí existen (`app-money-input`, `app-password-input`, `app-searchable-select`,
`app-pagination-bar`) están hechos a mano sobre Tailwind v4, sin un sistema de componentes
subyacente.

El ADR 0001 ya documentó mantener el stack actual (Angular 21 + Tailwind v4 + npm) porque ninguna
historia del PRD de esa iteración exigía cambiarlo. Esta decisión no contradice esa: no cambia
Angular, Tailwind, Vitest ni el acceso a datos — agrega una librería de componentes de UI que
coexiste con lo que ya hay.

Se pidió explícitamente: instalar una librería de componentes, documentarla en un ADR, con el
theme **Lara**.

## Decisión

Instalar **PrimeNG 21.1.10** (versión compatible con `@angular/core@^21.1.0` y
`@angular/cdk@^21.2.14`, ya presente en el repo) con el preset de theming **Lara**, provisto vía
`@primeuix/themes@2.0.3` (el paquete `@primeng/themes` está deprecado en favor de
`@primeuix/themes`, que usa la API de theming por tokens de diseño en vez de CSS fijo por tema).

Configuración en `src/app/app.config.ts`:

```ts
import { providePrimeNG } from 'primeng/config';
import Lara from '@primeuix/themes/lara';

providers: [
  providePrimeNG({ theme: { preset: Lara, options: { darkModeSelector: false } } }),
  // ...
]
```

`darkModeSelector: false` porque el repo no tiene hoy un sistema de modo oscuro (`docs/sistema-diseno/accesibilidad.md`
no lo menciona); se puede activar cuando exista esa historia, sin tocar esta decisión.

**Alcance: solo para componentes nuevos.** Los átomos/moléculas existentes de `shared/`
(`app-money-input`, `app-searchable-select`, `app-pagination-bar`, los botones por tema, etc.) y
las pantallas en producción **no se tocan** en esta decisión. PrimeNG queda disponible para:

- Componentes/pantallas que se construyan de ahora en adelante y para los que un componente
  Prime encaje (tablas, diálogos, selects complejos, calendarios, etc.).
- Reemplazar gradualmente lo existente, si una historia futura lo pide explícitamente — eso es
  una decisión de esa historia, no de este ADR.

## Alternativas consideradas

- **Seguir construyendo todo a mano sobre Tailwind** (lo que había hasta ahora). Rechazada para
  esta decisión: el catálogo de componentes (HU-005e) ya señaló la falta de un `<app-button>` y
  de componentes de formulario reutilizables como un gap; construirlos todos a mano (tabla con
  paginación/orden/filtro, date picker, multiselect, etc.) es mucho más costoso que adoptar una
  librería madura.
- **Angular Material**. Rechazada: el PRD pidió expresamente PrimeNG con theme Lara, no una
  librería genérica a elegir por el equipo.
- **PrimeNG con el paquete `@primeng/themes` (API vieja de CSS por tema)**. Rechazada: ese paquete
  está marcado como deprecado por el propio mantenedor, en favor de `@primeuix/themes`; instalar
  algo deprecado el mismo día que se adopta no tiene sentido.
- **Migrar ya los componentes existentes a PrimeNG.** Rechazada para esta decisión: cambiaría
  pantallas en producción sin que ninguna historia lo pida, y sin los tests de caracterización que
  CLAUDE.md exige antes de tocar un flujo sin tests. Queda como trabajo futuro opcional (ver
  Consecuencias).

## Consecuencias

**Positivas**

- Componentes nuevos (tablas de datos, diálogos, date pickers, overlays) se construyen sobre una
  librería probada en vez de reinventarse a mano, reduciendo el costo de llenar los gaps que
  `docs/sistema-diseno/componentes.md` ya señaló (sin `<app-button>`, sin estado `invalid` en
  `app-searchable-select`, etc.).
- Cero riesgo de regresión inmediato: ninguna pantalla existente cambia de comportamiento con esta
  decisión.
- El preset Lara se configura por tokens (`@primeuix/themes`), no por CSS estático, lo que permite
  ajustar color primario/bordes/radios desde un solo lugar si más adelante se quiere alinear con
  los design tokens propios (`src/styles/tokens.css`).

**Negativas / riesgos aceptados**

- **Dos sistemas de UI conviven**: las clases por tema (`.auth-button`, `.aj-btn-primary`,
  `.dm-btn-primary`) y Tailwind a mano por un lado, PrimeNG por otro. Sin una guía de "cuándo usar
  cuál" más allá de este ADR, puede haber inconsistencia visual entre pantallas nuevas y viejas si
  no se revisa en code review.
- Aumenta el bundle inicial (PrimeNG core + CDK ya estaba, pero cada componente Prime que se
  importe suma peso); al ser standalone/tree-shakeable, el impacto depende de qué componentes se
  usen, no es un costo fijo.
- Si en el futuro se decide migrar lo existente (alternativa rechazada aquí), cada migración
  necesita su propio test de caracterización antes de tocarla, por el flujo normal de CLAUDE.md —
  no se resuelve con este ADR.
