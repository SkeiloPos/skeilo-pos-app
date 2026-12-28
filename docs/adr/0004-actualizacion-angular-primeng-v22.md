# ADR 0004: Actualizar Angular y PrimeNG a v22 para el componente `Sidebar` nuevo

## Estado

Rechazado (revertido) — ver [Revocación](#revocación) al final de este documento.

## Contexto

El usuario pidió que `TenantSidebarComponent` se vea como el componente **Sidebar** que muestra
`https://primeng.dev/sidebar` (`p-sidebar-layout`, `p-sidebar`, `p-sidebar-panel`,
`p-sidebar-group`, `p-sidebar-menu`, `pSidebarMenuButton`, etc.).

Investigando esa página se confirmó que ese componente es nuevo en PrimeNG, no existe en la
versión instalada (`primeng ^21.1.10` — no hay carpeta `sidebar` en `node_modules/primeng`), y
aparece recién en **PrimeNG 22.0.0** (está marcado **PREVIEW** en su propia documentación).

Subir PrimeNG de 21 a 22 arrastra, verificado contra el registro de npm y la página de migración
oficial (`primeng.dev/migration/v22`):

- `primeng@22.1.6` exige `@angular/core@^22.1.0` como peer dependency — este repo está en Angular
  **21.1.0**. No se puede instalar PrimeNG 22 sin subir Angular primero.
- `@primeuix/themes` debe subir de `2.x` (`^0.7.4`/`^2.0.3` de `@primeuix/styled`/`styles`) a
  `3.x` (`^1.2.0`/`^3.1.1`), la línea que PrimeNG 22 espera.
- Cambia el tamaño de fuente raíz asumido por los presets, de 14px a 16px — afecta al preset
  `AppLaraPreset` (`src/app/core/primeng/app-theme-preset.ts`) ya personalizado por ADR 0002/0003.
- Elimina API que esta app usa hoy: `pButton` (`icon`/`label`/`iconPos`/`loadingIcon`/
  `buttonProps`), `p-table` (`responsiveLayout`, `pTemplate`, template `clearFilterIcon`),
  `pTooltip` (`styleClass`/`rootPTClasses`, reemplazado por `tooltipStyleClass`).
- Introduce un modelo de licencia dual Community/Commercial (`@primeui/license-manager`) que no
  existía en v21.

Se le presentó este costo al usuario antes de decidir, incluyendo que el componente `Sidebar` en
sí está en preview (su API puede cambiar sin aviso formal de breaking change).

## Decisión

Actualizar el stack completo — Angular 21→22, PrimeNG 21→22, `@primeuix/themes` 2→3 — y adoptar
el componente `Sidebar` nuevo en `TenantSidebarComponent`, reemplazando el `<aside>` propio +
`p-menu` + `p-drawer` manual que dejó HU-012. Se migran también los usos existentes de
`pButton`/`p-table`/`pTooltip` que la actualización rompe, en el resto de la app, no solo en el
sidebar.

El trabajo se divide en fases independientes (`specs/HU-016/spec.md` §2), cada una con su propio
`npm test` en verde antes de avanzar a la siguiente, por el tamaño y riesgo combinado de subir
framework + librería UI + adoptar un componente en preview en una sola vez.

## Alternativas consideradas

- **Restyle visual sin subir versiones.** Mantener Angular 21 / PrimeNG 21 y el
  `TenantSidebarComponent` actual, ajustando solo clases/estructura para parecerse visualmente al
  patrón de `primeng.dev/sidebar`. Rechazada: el usuario, ya informado del costo real de la
  alternativa completa, prefirió adoptar el componente real en vez de una imitación visual.
- **Fijar PrimeNG en `rc` (22.1.0-rc.2).** Descartada: esa etiqueta de npm resultó ser una
  versión *anterior* a la estable 22.1.6 ya publicada: no aporta nada sobre instalar la estable.

## Consecuencias

**Positivas**

- El sidebar usa el componente real de PrimeNG pensado para este patrón, no una reconstrucción
  artesanal (menos código propio que mantener a futuro en `TenantSidebarComponent`).
- Queda la app al día con la última versión estable de Angular y PrimeNG.

**Negativas / riesgos aceptados**

- El componente `Sidebar` está en preview: su API puede cambiar en un patch/minor futuro sin aviso
  formal de breaking change — asumido por el usuario.
- Superficie de regresión amplia: cualquier pantalla con `pButton`, `p-table` o `pTooltip` puede
  romperse por los cambios de API de PrimeNG 22, no solo el sidebar.
- Pendiente de confirmar antes de cerrar la Fase 2 (`specs/HU-016/spec.md`): si el uso de este
  repo cae dentro de la licencia Community gratuita de PrimeNG 22, o si hace falta una licencia
  comercial.
- El tamaño de fuente raíz cambia de 14px a 16px en los presets de PrimeNG: puede desalinear
  medidas ya afinadas en `AppLaraPreset` y en pantallas que asumen el valor anterior.

## Revocación

Tras implementar las Fases 0-3 (Angular 22, PrimeNG 22, `@primeuix/themes` 3, y el componente
`Sidebar` real en `TenantSidebarComponent`) se confirmó en runtime el riesgo de licencia que esta
ADR dejaba "pendiente de confirmar": PrimeNG 22 (rebautizado "PrimeUI") exige una license key
incluso para el uso gratuito, verificada por `@primeui/license-manager`; sin ella, la app muestra
un banner visible "Invalid PrimeUI License" en producción. Elegibilidad para la licencia Community
gratuita aparte, el bloqueador inmediato es que requiere gestionar y renovar una clave anual — un
costo operativo no contemplado al tomar la decisión original.

Dado ese costo, el usuario decidió revertir: se deshizo la actualización completa (Angular 22→21,
PrimeNG 22→21, `@primeuix/themes` 3→2) y `TenantSidebarComponent` volvió a su implementación de
HU-012 (`<aside>` + `p-menu` + `p-drawer`, sin licencia). El pedido visual original (que el
sidebar se parezca a `primeng.dev/sidebar`) queda pendiente de resolver, si se retoma, con un
restyle visual sobre el componente existente — la alternativa que esta ADR había descartado.
