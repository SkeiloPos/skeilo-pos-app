# Spec: HU-005d — Reorganizar componentes bajo Atomic Design

## 1. Contexto

`src/app/shared/` tenía 9 carpetas de componentes de interfaz sueltas, sin clasificación (`icon`, `icon-lucide`, `icon-mi`, `money-input`, `password-input`, `searchable-select`, `pagination`, `feedback`, `charts`), más 3 carpetas que no son componentes UI (`data/`, `pipes/`, `validators/`) y varios archivos de utilidades sueltos en la raíz (`money.ts`, `normalize-text.ts`, etc.) — estos últimos quedan fuera de esta historia, no son "componentes de interfaz".

**Decisión (confirmada con el equipo, no asumida):** la reorganización **mueve físicamente** las carpetas, no solo las documenta. Se auditó el impacto antes de decidir: **106 archivos** importaban estos componentes desde su ruta actual.

## 2. Criterios de aceptación

```gherkin
Escenario: Flujo feliz — un desarrollador encuentra un componente existente antes de crear uno nuevo
  Dado que existe la clasificación Atomic Design documentada (átomos: botón, input, icono; moléculas: campo de búsqueda; organismos: header, tabla)
  Cuando un desarrollador necesita un campo de búsqueda para una pantalla nueva
  Entonces encuentra la molécula "campo de búsqueda" ya clasificada y la reutiliza, en vez de construir un input y un ícono sueltos desde cero

Escenario: Caso de error — se crea un componente que ya existe en otra capa
  Dado que ya existe el átomo "botón primario" documentado
  Cuando un desarrollador crea un nuevo componente de botón con el mismo comportamiento visual
  Entonces la revisión de código lo marca como componente duplicado y exige reusar el átomo existente
```

## 3. Reglas de negocio

- **R1. Clasificación aplicada** (criterio: átomo = sin composición de otro componente propio; molécula = combina átomos o tiene lógica de interacción propia; organismo = sección compleja/visualización con varias piezas internas):

  | Carpeta nueva | Contenido | Capa | Por qué |
  |---|---|---|---|
  | `shared/atoms/icon/` | `icon.component.ts` | Átomo | Ícono SVG artesanal, sin dependencias |
  | `shared/atoms/icon-lucide/` | `icon-lucide.component.ts` + catálogo | Átomo | Ícono de librería, sin dependencias |
  | `shared/atoms/icon-mi/` | `icon-mi.component.ts` + catálogo | Átomo | Ícono Material, sin dependencias |
  | `shared/atoms/money-input/` | `money-input.component.ts` | Átomo | Input formateado, sin dependencias |
  | `shared/atoms/password-input/` | `password-input.component.ts` | Átomo* | Input + `IconMiComponent` (otro átomo) |
  | `shared/molecules/searchable-select/` | `searchable-select.component.ts` | Molécula | Select + búsqueda + `IconMiComponent` |
  | `shared/molecules/pagination/` | `pagination-bar.component.ts` | Molécula | Botones + info de página + `IconMiComponent` |
  | `shared/molecules/feedback/` | `toast.service.ts`, `toast-container.component.ts`, `confirm.service.ts`, `confirm-dialog.component.ts`, `sound.service.ts` | Molécula | Overlay de feedback (toast/confirm) con su servicio acoplado 1:1; se mueve como unidad para no separar componente de su servicio |
  | `shared/molecules/chart-card/` | `chart-card.component.ts` | Molécula | Envoltorio título + contenido, sin acoplarse a un chart concreto |
  | `shared/molecules/stat-tile/` | `stat-tile.component.ts` | Molécula | Ícono + valor + etiqueta |
  | `shared/organisms/charts/` | `bars-chart`, `line-chart`, `pie-chart`, `ranked-bars-chart`, `share-bar-chart` (+ `chart-theme.ts`, helper interno) | Organismo | Visualización compleja con estado propio (Chart.js), `chart-theme.ts` es un helper **solo** de este paquete, no un componente |

  *`password-input` queda en átomos a pesar de depender de `icon-mi`: es un input con un botón de mostrar/ocultar, no combina roles distintos — se mantiene su clasificación original, un átomo compuesto de otro átomo es común en Atomic Design (molécula exigiría combinar comportamientos, no solo visual).

- **R2.** `data/`, `pipes/`, `validators/` y los archivos sueltos de la raíz de `shared/` (`money.ts`, `normalize-text.ts`, `date-format.util.ts`, etc.) **no se tocan**: no son componentes de interfaz (son pipes, validadores de formulario y utilidades puras), fuera del alcance literal de la historia ("componentes de interfaz").
- **R3.** Los ~106 archivos que importaban estos componentes se actualizan a la ruta nueva (mecánico, sin cambiar ningún comportamiento). Los imports relativos *internos* entre componentes movidos (ej. `password-input` → `icon-mi`, `searchable-select`/`pagination` → `icon-mi`, los 5 charts → `chart-theme`/`panel-theme.service`/`money.ts`) se recalculan a su nueva profundidad.
- **R4.** No se reescribe ningún componente (API, comportamiento, plantilla) — es una historia de reorganización pura, confirmado con `ng build` y la suite completa de tests (ver §4).

## 4. Contrato

**Verificación de que el movimiento no cambió comportamiento:**
- `ng build` compila sin errores tras el movimiento.
- La suite de tests (`npm test`) da **el mismo resultado exacto** antes y después del movimiento: 15 archivos / 82 tests fallando (fallas preexistentes, no relacionadas — confirmado corriendo la suite completa en ambos estados), 2753 pasando, 1 skipped. Ninguna falla nueva, ninguna falla resuelta por este cambio.

**Estructura final de `src/app/shared/`:**
```
shared/
├── atoms/        (icon, icon-lucide, icon-mi, money-input, password-input)
├── molecules/    (searchable-select, pagination, feedback, chart-card, stat-tile)
├── organisms/    (charts/)
├── data/         (sin cambios)
├── pipes/        (sin cambios)
├── validators/   (sin cambios)
└── *.ts sueltos  (sin cambios: money.ts, normalize-text.ts, etc.)
```

## 5. Fuera de alcance

- Clasificar/mover `data/`, `pipes/`, `validators/` o los archivos sueltos de `shared/` (R2) — no son componentes de interfaz.
- Crear nuevos componentes para roles que hoy no existen (ej. no hay un átomo "botón primario" reusable todavía, solo clases CSS por tema de HU-005a/c) — eso es HU-005e.
- Documentar la clasificación como un catálogo visual/Storybook — no pedido.
- Reescribir la lógica interna de cualquier componente movido (R4).

## 6. Preguntas abiertas

Ninguna.
