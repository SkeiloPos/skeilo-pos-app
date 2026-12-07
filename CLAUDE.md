# CLAUDE.md

> Plantilla base-reverse. Complétala con tu producto en la guía 1 (`docs/guias/01-auditoria-legado/`) y mejórala en cada fase.

## Producto

- Nombre: SkeiloPOS
- En una frase: Sistema POS SaaS multi-tenant que cubre todo el ciclo mesa → pedido → cocina → cobro → caja → inventario, con un menú QR para que el comensal pida directo desde la mesa.
- Fuentes de verdad, en este orden: `docs/auditoria-legado.md` → `docs/ficha-producto.md` → `docs/prd.md` → `specs/` → `docs/adr/`.

## Cómo trabajamos

- Explica antes de cambiar código: qué harás y por qué.
- Si el cambio toca varios archivos, propón un plan y espera mi "ok".
- Antes de implementar una historia nueva, verifica que exista su spec en `specs/`; si no existe, créala primero.
- Antes de modificar un flujo sin tests, crea primero un test de caracterización que fije su comportamiento actual.
- No inventes requisitos: si algo no está en el PRD o la spec, pregúntame.

## Git

- Trabaja siempre en una rama de feature (`feature/<slug>` o `fix/<slug>`), nunca en `main`.
- Commits pequeños, en español, con prefijo: `feat:`, `fix:`, `docs:`, `test:`, `chore:`.
- No hagas merge ni push a `main`: los PR los fusiono yo.
- no te asignes como autor en los commit

## Código

> Basado en `docs/dominio.md` y `docs/arquitectura.md` (fase 4). Este repo es solo frontend
> (Angular 21): no hay backend ni base de datos en este repositorio — ver `docs/arquitectura.md`
> Nivel 2.

- **Lógica de dominio**: en cada módulo de negocio, `src/app/modules/<módulo>/interfaces/*.ts`
  (entidades, objetos de valor y payloads reales — ver glosario en `docs/dominio.md` §1-2) y
  `src/app/modules/<módulo>/services/*.ts` (orquestan las llamadas REST a `/api/v1/*` y aplican las
  reglas de los agregados, ej. `pos-terminal.store.ts` en `modules/tables/services/`). Los eventos
  de dominio en tiempo real (SSE) viven en `src/app/core/realtime/realtime-event.model.ts`, espejo
  de los eventos que emite el backend.
- **UI / capa de presentación**: `src/app/modules/<módulo>/pages/*.ts` (pantallas, con sus rutas) y
  `src/app/modules/<módulo>/components/*.ts` (piezas reutilizables dentro del módulo).
  `src/app/shared/*` tiene componentes transversales (charts, inputs, paginación); `src/app/core/*`
  tiene infraestructura transversal (auth, tenant, guards, interceptores) — con el acoplamiento
  invertido hacia módulos de negocio que señala `docs/auditoria-legado.md` §5, no tratar `core`
  como aislado de `modules` todavía.
- **Pruebas**: `npm test` (= `ng test`, Vitest vía `@angular/build:unit-test`). Los tests de
  caracterización se nombran `*.characterization.spec.ts` junto al archivo que fijan (ej.
  `src/app/modules/tables/services/pos-terminal.store.characterization.spec.ts`, el primero,
  creado en la fase 1) y corren con el mismo comando, sin bandera aparte.

## Idioma

Español, Markdown limpio.
