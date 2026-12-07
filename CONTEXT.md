# CONTEXT.md

Memoria del proyecto entre sesiones de trabajo. El agente lee la sección **Estado actual** al iniciar (desde la fase 5, con un hook). Mantenla corta.

## Estado actual

| Campo | Valor |
|---|---|
| Producto | SkeiloPOS |
| Fase en curso | 4 · Spec, arquitectura y dominio (DDD, C4, ADR) |
| Última fase completada | 3 · PRD e historias |
| Fecha | 2026-12-07 |
| Siguiente paso | Pasos 1-2 de la fase 4: test de caracterización + `specs/HU-001/spec.md`; luego paso 6 (verificar `npm install`/`build`/`dev`) |
| Progreso | 3 / 7 |
| Deuda técnica conocida | 82/2835 tests fallan sin CI (concentrados en `modules/tables`); detalle en `docs/auditoria-legado.md` |

---

## Mi perfil

- Rol actual y experiencia: _(p. ej., backend 3 años, frontend 1 año)_
- Lo que quiero lograr con este producto: _(una frase)_
- Horas por semana disponibles: _(número)_

## Stack

_(Describe el stack real del proyecto existente: lenguaje, framework, pruebas, CI/CD, infraestructura. Si lo cambias, enlaza el ADR correspondiente.)_

## Bitácora

Entradas nuevas **arriba**. No se reescriben las anteriores.

### Fase 4 · Spec, arquitectura y dominio (parcial) · 2026-12-07

- Entregable: `docs/dominio.md` (glosario, entidades/objetos de valor, agregados con su regla
  protegida, eventos de dominio reales de `core/realtime/realtime-event.model.ts`, contextos
  delimitados) · `docs/arquitectura.md` (C4 niveles 1 y 2 en Mermaid, describiendo lo que existe)
  · `docs/adr/0001-stack-actual.md` (mantener el stack actual, sin cambios de lenguaje/framework/
  backend para esta iteración) · sección "Código" nueva en `CLAUDE.md`.
- Decisiones: `docs/adr/0001-stack-actual.md` — seguir con TypeScript/Angular 21/Vitest/Tailwind
  y el backend REST/SSE existente; no migrar framework ni reemplazar
  `@tanstack/angular-query-experimental` en esta iteración.
- Aprendí: el código ya emite eventos de dominio en pasado por SSE (no hay que inventarlos); el
  negocio llama "presentación" a lo que el código modela como `Variant` (y reserva `Presentation`
  para el catálogo de tamaños) — inconsistencia de nombres sin resolver, anotada en
  `docs/dominio.md` §6; `KitchenStatus` significa cosas distintas en `tables` y en `kitchen`.
- Pendiente: paso 1 (test de caracterización del flujo de HU-001, si no existe ya) y paso 2
  (`specs/HU-001/spec.md`) de la guía de fase 4; paso 6 (confirmar `npm install`/`build`/`dev`);
  commit y PR de esta fase.

### Ficha de producto · 2026-12-07

- Entregable: `docs/ficha-producto.md` (entrevista PM con 6 preguntas) y sección "Producto"
  de `CLAUDE.md` completada (nombre SkeiloPOS + frase), commiteados en `feature/auditoria-legado`.
- Pendiente: avanzar a `docs/prd.md` como siguiente fase.

### Fase 1 · Auditoría del código legado · 2026-12-07

- Entregable: `docs/auditoria-legado.md` completo (stack real, build/ejecución, cobertura
  de tests, CI/CD, deuda técnica y riesgos, flujos críticos) + un primer test de
  caracterización (`pos-terminal.store.characterization.spec.ts`) que fija el cálculo
  real del total de carrito, corrido en verde. Todo commiteado en `feature/auditoria-legado`.
- Decisiones: ninguna de diseño aún; solo se documentó el estado encontrado.
- Aprendí: `modules/tables` concentra el 70% del código y la mayoría de los 82 tests que
  fallan hoy (15 archivos); no hay CI configurado; `core`/`shared` tienen imports
  invertidos hacia `modules` (acoplamiento a corregir eventualmente).
- Pendiente: decidir si se arreglan los 82 tests que fallan antes de avanzar, abrir PR de
  `feature/auditoria-legado`, y definir la siguiente fase (ficha de producto / PRD).

```
### Fase N · Título · AAAA-MM-DD
- Entregable: …
- Decisiones: … (enlace al ADR si aplica)
- Aprendí: …
- Pendiente: …
```
