# CONTEXT.md

Memoria del proyecto entre sesiones de trabajo. El agente lee la sección **Estado actual** al iniciar (desde la fase 5, con un hook). Mantenla corta.

## Estado actual

| Campo | Valor |
|---|---|
| Producto | _(nombre del producto)_ |
| Fase en curso | 1 · Auditoría del código legado |
| Última fase completada | — |
| Fecha | _(AAAA-MM-DD)_ |
| Siguiente paso | Auditar el código legado existente |
| Progreso | 0 / 7 |
| Deuda técnica conocida | _(resumen corto; detalle en docs/auditoria-legado.md)_ |

---

## Mi perfil

- Rol actual y experiencia: _(p. ej., backend 3 años, frontend 1 año)_
- Lo que quiero lograr con este producto: _(una frase)_
- Horas por semana disponibles: _(número)_

## Stack

_(Describe el stack real del proyecto existente: lenguaje, framework, pruebas, CI/CD, infraestructura. Si lo cambias, enlaza el ADR correspondiente.)_

## Bitácora

Entradas nuevas **arriba**. No se reescriben las anteriores.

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
