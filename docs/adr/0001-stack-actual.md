# ADR 0001: Mantener el stack actual para esta iteración

## Estado

Aceptado

## Contexto

SkeiloPOS ya es un producto en producción, no un proyecto nuevo. `docs/auditoria-legado.md`
(fase 1) documenta el stack real con evidencia, no supuestos:

- **Lenguaje**: TypeScript ~5.9.2 (`strict: true`, `target: ES2022`).
- **Framework**: Angular 21 (`@angular/core`/`@angular/cli` ^21.1.x) — versión actual, sin deuda de
  actualización.
- **Gestor de paquetes**: npm, fijado como `packageManager: npm@10.9.2`.
- **Pruebas**: Vitest ^4.0.8 vía `@angular/build:unit-test` (reemplaza Karma/Jasmine), con `jsdom`
  como entorno DOM. `playwright` está en `devDependencies` pero sin script `test:e2e` ni
  configuración visible — su uso real no está confirmado.
- **Estilos**: Tailwind CSS v4.1.12 + `@tailwindcss/postcss`.
- **Datos remotos**: `@tanstack/angular-query-experimental` ^5.101.4 — API todavía "experimental".
- **Gráficos y QR**: `chart.js`/`ng2-charts`, `qrcode`.
- **Backend y base de datos**: este repositorio es **solo frontend** (`"name": "frontend"` en
  `package.json`). Habla con `https://api.skeilopos.com/api/v1` (prod) / `http://localhost:8000/api/v1`
  (dev) por REST y SSE (`docs/arquitectura.md`, Nivel 2). La tecnología real del backend y de la
  base de datos **no es verificable desde este repo**.

El PRD de esta iteración (`docs/prd.md`) pide onboarding guiado, ayuda contextual, centralización
de mensajes de error y un sistema de diseño — los 4 "Must" más el ítem 16. Ninguno exige cambiar
lenguaje, framework, backend ni base de datos: son features de UI/UX sobre la app existente. Por
otro lado, la auditoría ya deja registrados riesgos del stack actual que esta iteración no
resuelve por sí misma: **82 de 2835 tests fallan hoy sin CI que los bloquee**, `modules/tables`
concentra 70 de esos 82 fallos y es el módulo más grande y más cambiado del repo, y
`@tanstack/angular-query-experimental` sigue siendo una dependencia de producción con API
inestable.

## Decisión

Mantener el stack tal como está (TypeScript + Angular 21 + Vitest + Tailwind + npm, contra el
backend REST/SSE existente) para esta iteración, por estas razones puntuales:

1. **Ninguna historia del PRD lo requiere.** Los 4 Must y el ítem 16 son trabajo de UI/UX
   (checklist, tour, ayuda contextual, mensajes de error, design tokens) construible con lo que ya
   hay: Angular, Tailwind y los patrones ya reutilizables que el propio PRD señala (`tooltip`
   `position: fixed` de `tenant-sidebar.component.ts`, modal bloqueante de
   `platform-acceptance-modal.component.ts`).
2. **El framework no tiene deuda que justifique migrarlo.** Angular 21 es la versión actual del
   framework; no hay versión más nueva a la que subir ni motivo de seguridad/soporte para bajar de
   versión.
3. **Vitest ya reemplazó a Karma/Jasmine**; no hay razón para revertir ni para introducir un tercer
   runner de pruebas a mitad de esta iteración.
4. **Cambiar el backend o la base de datos está fuera de alcance** y, además, no es decidible
   desde este repo: ni siquiera se puede verificar qué motor usan hoy (`docs/auditoria-legado.md`
   §1).

Sí se documentan aparte, como riesgos aceptados **sin resolver en esta iteración** (ver
Consecuencias), en vez de intentar arreglarlos de paso dentro de una historia de UI:

- Las 82 pruebas fallando y la ausencia de CI (candidato a ADR propio o a tarea de estabilización,
  no a esta iteración).
- `@tanstack/angular-query-experimental` como dependencia de producción con API inestable.

## Alternativas consideradas

- **Migrar de Angular a otro framework (React, Vue, Svelte).** Rechazada: no hay deuda técnica de
  Angular en sí (versión vigente, sin hallazgos de obsolescencia en la auditoría) y el costo de
  reescribir 296 archivos `.ts` no-spec para una iteración de UI/UX sería desproporcionado frente
  al problema que el PRD resuelve (curva de aprendizaje, no arquitectura).
- **Estabilizar primero las 82 pruebas fallidas y montar CI, antes de tocar cualquier historia
  nueva.** Considerada seriamente — la auditoría la señala como el mayor riesgo del repo — pero
  **no** es la decisión de este ADR: el PRD y la guía de esta fase piden documentar el stack
  existente, no resolver su deuda. Queda anotada como trabajo pendiente para un ADR o tarea
  aparte, en vez de ampliar el alcance de esta iteración a mitad de camino.
- **Reemplazar `@tanstack/angular-query-experimental` por una solución estable (p. ej. llamadas
  HTTP directas con `HttpClient` + señales, o esperar una versión no-experimental).** Rechazada por
  ahora: no hay evidencia de que la API "experimental" haya roto algo hoy, y migrar el acceso a
  datos de toda la app es un cambio transversal que no aporta a ninguna historia Must de esta
  iteración. Se deja como riesgo vigilado, no como decisión a tomar aquí.
- **Agregar Playwright real (`test:e2e`) ya que la dependencia está instalada.** Rechazada para
  esta iteración: no hay historia que lo requiera y añadiría una superficie de mantenimiento nueva
  sin un flujo crítico identificado que solo e2e pueda cubrir.

## Consecuencias

**Positivas**

- Cero costo de migración o reentrenamiento: el equipo sigue trabajando con las mismas
  herramientas, y las historias de esta iteración pueden empezar de inmediato sobre la base
  existente.
- La arquitectura real (`docs/arquitectura.md`) y el dominio real (`docs/dominio.md`) documentados
  en esta misma fase siguen siendo válidos: no hay que re-describir nada por un cambio de stack.

**Negativas / riesgos que se aceptan sin resolver aquí**

- Las 82 pruebas que fallan hoy (`docs/auditoria-legado.md` §3) siguen sin CI que las bloquee;
  pueden acumularse más fallos sin que nadie lo note hasta correr `ng test` a mano.
- Cualquier historia de esta iteración que toque pantallas de `modules/tables` (como el Must #3,
  ayuda contextual) hereda el riesgo de regresión de ese módulo — por eso el PRD ya exige un test
  de caracterización antes de tocarlo (`docs/prd.md` §5, hallazgo del Must #3).
- `@tanstack/angular-query-experimental` sigue siendo una dependencia de producción con API
  "experimental": una actualización menor podría introducir un breaking change sin aviso.
- Seguir sin verificar la tecnología real del backend/base de datos desde este repo limita lo que
  cualquier ADR futuro de este mismo documento puede decidir sobre esa capa sin cruzar al otro
  repositorio.
