# Spec: HU-008 — Adopción de la biblioteca de componentes en Carta del Menú (1/2)

## 1. Contexto

Segunda adopción de la biblioteca (HU-006), mismo patrón validado en HU-007 (Categorías). Cubre
los 4 archivos chicos del módulo `modules/products`; `product-form.component.ts` queda fuera (ver
historia, Alcance).

## 2. Mapeo de adopción

**`products-page.component.ts`:**
- "Nuevo producto", "Exportar carta", "Importar Excel" (cabecera y panel móvil, 2 copias cada
  uno), "Crear producto" (estado vacío) → `app-button`.
- Botón "Filtros" (toggle móvil) → se queda nativo: es un botón con icono+chevron dinámico y
  `aria-expanded`, un patrón distinto al de `app-button` (no es solo texto+ícono fijo); forzarlo
  perdería el chevron que cambia de ícono según el estado.
- Input de búsqueda → `app-search-field`.
- Selects "Estado"/"Disponibilidad"/"Categoría" → `app-select` (bare, con su propio `<label>` de
  filtro ya existente al lado — mismo criterio que el filtro de estado en HU-007).
- Botones de ícono solo en la tabla (marcar agotado, editar, activar/desactivar, ver detalle) →
  fuera de alcance (igual criterio que HU-007).

**`product-list-card.component.ts`:** sin cambios — sus 3 botones son todos de solo ícono (mismas
acciones que la tabla de `products-page`).

**`product-detail-page.component.ts`:**
- El interruptor "Agotado" (`<button role="switch">` manual) → `app-switch`, con
  `[ngModel]`/`(ngModelChange)` plano (sin `<form>` de por medio, mismo patrón ya usado en el
  toggle "Visible/Oculta en QR" de HU-007) y `[disabled]="!p.active"` (usa el `@Input() disabled`
  agregado a `SwitchComponent` en HU-007).
- El enlace "Volver" (ícono solo, `routerLink`) → sin cambios.

**`product-import-modal.component.ts`** (sin test existente — se crea uno de caracterización
antes de modificarlo, ver sección 4):
- `<input type="file" accept=".xlsx">` oculto tras un botón → `app-upload-field` `accept=".xlsx"`,
  con `[ngModel]="selectedFile()"` `(ngModelChange)="onFileSelected($event)"` — `onFileSelected`
  cambia de firma (`Event` → `File | null`, ya no lee `event.target`).
- "Cerrar", "Importar", "Descargar reporte de errores", "Importar otro archivo" → `app-button`.
- El botón "✕" de cerrar (ícono solo) → sin cambios.

## 3. Reglas de negocio

- **R1.** Ningún cambio de comportamiento ni de servicio — solo presentación. Mismos textos,
  mismas condiciones de habilitado/deshabilitado, mismo flujo de polling/import.
- **R2.** `app-upload-field` no sube el archivo (HU-006c, R3): `upload()` sigue llamando a
  `productService.importProducts(file)` exactamente igual que antes — el componente solo
  reemplaza la captura del `File`, no el flujo de subida.

## 4. Test de caracterización nuevo

`product-import-modal.component.spec.ts` (no existía): fija el comportamiento actual antes de
tocarlo — abrir sin import en curso, elegir archivo y subir, polling mientras "procesando",
resumen con conteos al terminar, descarga de errores condicionada a `has_errors`, "Importar otro
archivo" vuelve al estado inicial.

## 5. Fuera de alcance

- `product-form.component.ts` (historia aparte, a decidir después).
- Botones de solo ícono en tabla/tarjetas de `products-page`/`product-list-card`.
- El botón "Filtros" (toggle responsive) y el botón "✕" de cerrar el modal — ninguno es texto +
  ícono fijo, el caso de uso de `app-button`.

## 6. Estado

**Completada** (los 4 archivos chicos). Build limpio, 0 regresiones (línea base 15 archivos/82
tests fallidos sin cambios tras adoptar). `product-form.component.ts` se abordó en
`specs/HU-008b/spec.md` — también completada.
