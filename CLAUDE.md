# CLAUDE.md

## Proyecto
**pos-heladeria**: punto de venta (POS) multi-tenant para heladerías. Ya existe y funciona: SPA Angular/TypeScript, sin API HTTP propia (consume un backend externo). Pruebas con Vitest (`ng test`), `*.spec.ts` junto a cada archivo.

Dónde está cada cosa: ciclo de venta (mesas/sesiones/pedidos/cocina) en `src/app/modules/tables` y `kitchen`; caja/turnos en `cash-register`; ventas y cobro en `sales`; catálogo/inventario en `products` e `inventory`; transversal (auth, tenant, realtime) en `src/app/core/**`.

Reglas clave (detalle en `docs/estado-actual.md` BR-03/BR-07 y `docs/adr/0001-decisiones-heredadas.md` DH-05): (1) solo se cobra si hay **exactamente un** turno de caja abierto; (2) cada rol tiene una ruta por defecto fija, y una ruta no permitida redirige ahí en vez de bloquear; (3) el checkout **estima** el total en el cliente, pero el backend es siempre la fuente autoritativa del precio final.

Fuentes de verdad, en este orden:
1. El código (`src/app/**`) y sus pruebas (`*.spec.ts` junto a cada archivo): lo que el producto **hace hoy**.
2. `docs/jira/epicas.md`: lo que el equipo **quiere que haga** (solo las épicas del usuario).
3. Lo que escribimos en cada etapa: `docs/estado-actual.md` → `docs/prd.md` → `docs/historias/` → `specs/` → `docs/adr/`.

## Cómo trabajamos
- Sigue la guía de la etapa actual (`docs/etapas/etapa-NN-slug/README.md`). Construye solo lo de esa etapa.
- Las etapas 1 a 5 son de **documentación**: no cambies código de `src/app/**` ni sus `*.spec.ts`.
- Desde la etapa 6: pruebas en rojo primero, y nunca cambies una prueba existente para que pase sin una razón escrita en la spec.
- Explica antes de actuar. Si un cambio toca varios archivos, propón un plan y espera mi "ok".
- No inventes requisitos. Si algo no está en el código ni en una épica, pregúntame.
- Cuando cites el código, indica archivo y línea.
- Distingue siempre **lo que existe** (código) de **lo que se pide** (épica).

## Jira
- Solo lectura: nunca crees, edites, comentes ni cambies el estado de un issue.
- Para traer las épicas usa la skill `traer-epicas`.
- No leas `.env.local`.

## Git
- Trabaja en la rama de la etapa (`etapa-NN-slug`). Nunca hagas commit en `main`.
- Commits pequeños, en español, con prefijo: `docs:`, `feat:`, `test:`, `fix:`, `chore:`.
- Si las épicas son de tu empresa, no subas `docs/jira/` (ya está en `.gitignore`).

## Al cerrar una etapa
Desde la etapa 6, usa la skill `cierre-de-etapa`.

## Idioma
Español, Markdown limpio.
