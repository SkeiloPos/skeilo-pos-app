# Spec: HU-013 — Componente reutilizable `app-data-table` sobre PrimeNG (`p-table`)

## 1. Contexto

ADR 0002 adoptó PrimeNG (preset Lara) libre para componentes nuevos, y fija que migrar una
pantalla/componente **existente** en producción necesita que una historia lo pida de forma
explícita, con su propia spec. HU-011 hizo esa migración para `app-button`; HU-012 para el
sidebar. Esta historia hace lo mismo para las tablas: hoy hay **28 archivos** con un `<table>`
nativo artesanal, todos repitiendo la misma plantilla visual (tarjeta `bg-white rounded-2xl
shadow-sm border border-gray-100 overflow-hidden`, `<thead>` gris con texto uppercase, filas con
hover, estado vacío con ícono/texto/CTA, spinner de carga) sin componente compartido. 7 de esos
28 archivos además pagina con `app-pagination-bar` o `app-orders-pagination` (paginación
server-side, botones propios).

## 2. Decisión

- Nuevo átomo/organismo `app-data-table` (`src/app/shared/organisms/data-table/
  data-table.component.ts`) que envuelve `<p-table>` (`primeng/table`), igual que `app-button`
  envuelve `pButton`: estandariza el *chrome* (tarjeta, carga, vacío, paginación) pero no
  abstrae columnas/celdas — cada página sigue proyectando su propio encabezado y fila vía
  `ng-template`, para no perder la flexibilidad que hoy tienen (imágenes, badges, switches,
  iconos, acciones con `stopPropagation`, tablas anidadas).
- **Paginación**: se reemplaza `app-pagination-bar`/`app-orders-pagination` por el paginador
  integrado de `p-table` en modo `lazy` (`[lazy]="true"`). El componente traduce el
  `onLazyLoad` de PrimeNG (`first`/`rows`) a `(page, size)` para no tocar la firma de los
  servicios (`loadProducts(page, size)`, etc.). El texto de rango ("X–Y de Z · Página P de T")
  se reproduce con `currentPageReportTemplate`.
- **Responsive**: sin modo nuevo. Donde ya existe una tarjeta propia para móvil (p. ej.
  `ProductListCardComponent` en `products-page`) se conserva tal cual, y `app-data-table`
  reemplaza solo la vista de escritorio. El resto sigue con scroll horizontal del contenedor,
  igual que hoy.
- Se migran las 28 páginas/componentes que hoy tienen un `<table>` real (ver lista en el plan
  de implementación). Páginas con listas en tarjetas (sin `<table>`, ej. `orders-page`) quedan
  fuera de esta historia.

## 3. API de `app-data-table`

- `[value]: T[]` — filas a pintar.
- `[loading]: boolean` — muestra el spinner centrado que hoy pintan las páginas a mano.
- `[emptyIcon]`, `[emptyTitle]`, `[emptySubtitle]` — estado vacío; `<ng-content
  select="[emptyAction]">` para el botón "Crear..." que algunas páginas muestran solo sin
  filtros activos.
- `[lazy]`, `[totalRecords]`, `[rows]`, `[first]`, `[rowsPerPageOptions]` — paginación
  server-side; opcionales, ausentes en las páginas sin paginación.
- `(load): { page: number; size: number }` — reemplaza `(pageChange)`/`(sizeChange)` de
  `app-pagination-bar` en un solo evento.
- `<ng-template #header>` — contenido de `<tr><th>...</th></tr>` (PrimeNG pone `<thead>`).
- `<ng-template #body let-row>` — contenido de `<tr><td>...</td></tr>` por fila (PrimeNG pone
  `<tbody>`).

## 4. Reglas de negocio — comportamiento a preservar (sin cambios)

- **R1.** Mismas columnas, mismo orden, mismo contenido de celda (texto, badges, imágenes,
  switches, acciones) en cada página migrada — solo cambia el envoltorio `<table>` → `p-table`.
- **R2.** Mismo comportamiento de filtros/búsqueda/orden de cada página (sin cambios de lógica
  de servicio).
- **R3.** Paginación server-side: mismo `(page, size)` resultante hacia el servicio de cada
  módulo; mismo texto de rango visible para el usuario.
- **R4.** Estado vacío y de carga visualmente equivalentes al actual (ícono, título, subtítulo,
  CTA condicional donde existía).
- **R5.** Tarjeta móvil propia de `products-page` (`ProductListCardComponent`) sin cambios.
- **R6.** Accesibilidad: `p-table` debe seguir exponiendo una tabla semántica navegable por
  teclado/lector de pantalla (hereda roles ARIA de PrimeNG).

## 5. Fuera de alcance

- Abstraer definición de columnas (sorting/filtrado de `p-table`, `pSortableColumn`, etc.): no
  se pide y cambiaría UX no solicitada.
- Páginas con listas en tarjetas sin `<table>` (ej. `orders-page.component.ts`, que usa
  `app-orders-pagination` sin tabla).
- Rediseño visual de columnas/colores: se mantiene el estilo actual (Tailwind existente dentro
  de cada `ng-template`).
