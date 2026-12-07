# Auditoría del Código Legado: SkeiloPOS

> Este informe documenta el estado real del código **tal como se encontró**, con evidencia (comandos ejecutados, archivos leídos), no supuestos. Se completa en la guía `docs/guias/01-auditoria-legado/`.

## 1. Stack real

- **Lenguaje:** TypeScript ~5.9.2 (`strict: true`, `target: ES2022`, `tsconfig.json`).
- **Framework:** Angular 21 (`@angular/core` ^21.1.0, `@angular/cli`/`@angular/build` ^21.1.1) — versión actual, sin deuda de actualización.
- **Gestor de paquetes:** npm, fijado como `packageManager: npm@10.9.2`.
- **Testing:** Vitest ^4.0.8 vía `@angular/build:unit-test` (reemplaza Karma/Jasmine). `jsdom` ^27.1.0 como entorno DOM. `playwright` ^1.60.0 está en `devDependencies` pero no hay script `test:e2e` ni configuración visible — su uso real no está confirmado.
- **Estilos:** Tailwind CSS v4.1.12 + `@tailwindcss/postcss` + postcss 8.5.3.
- **Gráficos:** `chart.js` ^4.5.1 + `ng2-charts` ^10.0.0. **QR:** `qrcode` ^1.5.4.
- **Consultas remotas:** `@tanstack/angular-query-experimental` ^5.101.4 — el nombre "experimental" indica API aún no estable.
- **Base de datos / backend:** este repo es solo frontend (`"name": "frontend"` en `package.json`). `environment.ts` apunta a `https://api.skeilopos.com/api/v1` (prod) y `environment.development.ts` a `http://localhost:8000/api/v1` (dev); la tecnología real del backend no es verificable desde este repo. El `README.md` describe una arquitectura basada en **Supabase** (cliente con `fetch` propio + header `X-Tenant-Host`), pero no se encontró ningún archivo `supabase*` en `src/` — el README parece desactualizado respecto al código actual.
- **Dependencias obsoletas o deprecadas:** ninguna detectada en `package.json`; todas las versiones son recientes. Único punto a vigilar: `@tanstack/angular-query-experimental` por su API inestable.

## 2. Estado de build y ejecución

No se ejecutó `ng build` ni `ng serve` en esta auditoría (fuera del alcance pedido). Lo verificado:

- `angular.json` define build con `@angular/build:application`, configuraciones `production` (budgets 500kB/1MB, `outputHashing: all`, service worker vía `ngsw-config.json`) y `development` (sin optimización, con sourcemaps).
- Sí se ejecutó `npx ng test --watch=false` dos veces de forma consistente (ver sección 3), lo que confirma que el proyecto al menos compila para pruebas con la configuración actual.
- Estado de arranque real (`ng serve`) y de build de producción: **no verificado en esta sesión**.

## 3. Cobertura de tests existente

- **Framework:** Vitest (vía `ng test`), sin herramienta de coverage (líneas/ramas) configurada — no se encontró la palabra `coverage` en `angular.json` ni `package.json`.
- **Volumen:** 195 archivos `*.spec.ts` sobre 296 archivos `*.ts` no-spec en `src/app` (una pista de densidad de pruebas por presencia de archivo, no una métrica de cobertura real).
- **Ejecución real (`npx ng test --watch=false`, dos corridas consistentes):**
  - Test Files: **180 pasan / 15 fallan** (195 total)
  - Tests: **2752 pasan / 82 fallan / 1 skip** (2835 total)
- **Los 15 archivos con fallos:**
  - `src/app/app.spec.ts`
  - `src/app/core/services/auth.service.spec.ts`
  - `src/app/core/services/menu.service.spec.ts`
  - `src/app/modules/cash-register/components/cash-arqueo-modal.component.spec.ts`
  - `src/app/modules/cash-register/components/cash-open.component.spec.ts`
  - `src/app/modules/dashboard/layout/sidebar.component.spec.ts`
  - `src/app/modules/dashboard/routes.spec.ts`
  - `src/app/modules/super-admin/services/tenant.service.spec.ts`
  - `src/app/modules/tables/components/payment-input.component.spec.ts`
  - `src/app/modules/tables/components/pos-checkout-panel.component.spec.ts`
  - `src/app/modules/tables/components/pos-order-panel.component.spec.ts`
  - `src/app/modules/tables/components/session-bill-panel.component.spec.ts`
  - `src/app/modules/tables/pages/manual-order-page.component.spec.ts`
  - `src/app/modules/tables/services/pos-terminal.store.spec.ts`
  - `src/app/shared/date-usage.guard.spec.ts`
  - De los 82 tests que fallan, **70 pertenecen al módulo `modules/tables`** (la mayoría dentro de `manual-order-page.component.spec.ts`), concentrando casi toda la rotura actual en un solo módulo.
- **Módulos sin ninguna prueba:** `account` (0/1 archivos), `unit-measures` (0/3 archivos). Varios otros módulos tienen cobertura parcial por archivo: `suppliers` (1/5), `kitchen` (1/4), `settings` (2/5), `plan` (2/3), `presentations` (2/3), `reports` (2/3).

## 4. Estado de CI/CD

**No hay CI configurado.** Se buscó explícitamente:

- `.github/workflows/` → no existe.
- GitLab CI (`.gitlab-ci.yml`), CircleCI (`.circleci/`), Jenkins (`Jenkinsfile`), Drone (`.drone.yml`), Bitbucket Pipelines (`bitbucket-pipelines.yml`) → ninguno presente.

Hoy, ningún test ni build corre automáticamente al hacer push o abrir un PR; las 82 pruebas que fallan (sección 3) no son bloqueadas por ningún pipeline.

## 5. Deuda técnica y riesgos

- **`modules/tables` es un módulo desproporcionadamente grande y caliente.** 43 041 líneas (el resto de módulos de negocio juntos no llega a esa cifra; el siguiente más grande, `products`, tiene 7 586). Un solo archivo, `pos-terminal.store.ts`, tiene **3 970 líneas** y acumuló **75 commits en los últimos 6 meses** — más que cualquier otro archivo del repo. Es el punto de mayor riesgo de regresión: concentra 70 de los 82 fallos de test actuales.
- **Acoplamiento invertido `core`/`shared` → `modules`.** `core/module-access/*`, `core/guards/plan-module.guard.ts`, `core/bootstrap/*` y `core/interfaces/navigation.interface.ts` importan directamente de `modules/plan/*`; `core/auth/auth-token.interceptor.ts` importa de `modules/tables/services/diner-token.store.ts`; `core/services/menu.service.ts` importa de `modules/products/interfaces/*`. Además, los 5 componentes de `shared/charts/*` dependen de `PanelThemeService` en `modules/dashboard/layout/`. Es decir, capas pensadas como base/reutilizables dependen "hacia abajo" de módulos de negocio concretos — dificulta extraer o reusar `core`/`shared` de forma aislada.
- **82 tests fallando hoy sin CI que los bloquee.** Sin pipeline, estas fallas pueden acumularse sin que nadie las note hasta que alguien corra `ng test` manualmente (ver secciones 3 y 4).
- **Sin cobertura de código medida.** No hay herramienta de coverage configurada; la única señal disponible es la ratio de archivos con/sin `.spec.ts`, no cobertura real de líneas/ramas. Dos módulos (`account`, `unit-measures`) no tienen ninguna prueba.
- **Sin `CODEOWNERS` ni especialización visible por módulo.** Los mismos dos autores (`Deimer Hernandez` / `LeonardoGomezz`) tocan prácticamente todos los módulos en los últimos 6 meses — no hay evidencia de propiedad formal de ningún módulo.
- **Módulo `suppliers` sin actividad desde 2026-10-09** (~2 meses), el más antiguo de todos; convive con `supplier-items`, un módulo separado y relacionado conceptualmente (no se verificó si hay lógica duplicada entre ambos).
- **README desactualizado respecto al backend real.** Documenta una arquitectura Supabase que ya no tiene rastro en `src/` (ningún archivo `supabase*`), mientras `environment.ts` apunta a una API REST propia (`api.skeilopos.com`).
- **Un JWT de prueba hardcodeado en `src/app/core/auth/jwt.util.spec.ts`.** No se encontraron credenciales ni API keys reales en el código ni en los archivos de entorno; el único hallazgo relacionado con secretos es este fixture de test, que decodifica a un payload con datos de ejemplo (email y UID ficticios). No parece un token vigente real, pero conviene confirmar que no sea un dato real reutilizado como fixture.
- **`@tanstack/angular-query-experimental` como dependencia de producción con API "experimental"** — riesgo de breaking changes en actualizaciones menores.

## 6. Flujos críticos y tests de caracterización

| Flujo | Por qué es crítico | Test de caracterización |
|---|---|---|
| **Toma de pedido y cobro en mesa (terminal POS, `modules/tables`)** | Es, con diferencia, el módulo más grande (43 041 líneas) y más cambiado del repo (`pos-terminal.store.ts`: 3 970 líneas, 75 commits en 6 meses). Concentra 42 de los 195 archivos de prueba del proyecto y, hoy, 70 de los 82 tests que fallan — es el corazón operativo del negocio (crear pedidos, asignar mesas, cobrar) y el de mayor riesgo de regresión. | `src/app/modules/tables/pages/manual-order-page.component.spec.ts` y `src/app/modules/tables/services/pos-terminal.store.spec.ts` (existen y hoy fallan parcialmente; sirven de base para fijar el comportamiento actual antes de tocar el módulo). |
| **Cierre y arqueo de caja (`modules/cash-register`)** | Maneja directamente el dinero del negocio (apertura, arqueo y cierre de caja); dos de sus specs fallan hoy (`cash-open.component.spec.ts`, `cash-arqueo-modal.component.spec.ts`), lo que indica que el comportamiento esperado de validación de saldo y estimación de diferencias ya no coincide con el código actual. | `src/app/modules/cash-register/components/cash-open.component.spec.ts` y `cash-arqueo-modal.component.spec.ts` (existen, fallan hoy). |
| **Autenticación y control de acceso (`core/auth`, `core/guards`, `modules/dashboard` sidebar)** | Es la puerta de entrada a todo lo demás: si falla, ningún otro flujo es alcanzable. Hoy fallan `auth.service.spec.ts` (cambio de contraseña obligatorio), `dashboard/layout/sidebar.component.spec.ts` (navegación según plan/rol) y `dashboard/routes.spec.ts` (guardia de módulo por ruta) — es decir, tanto el login como el control de qué puede ver cada usuario están actualmente desalineados con sus propios tests. | `src/app/core/services/auth.service.spec.ts`, `src/app/modules/dashboard/layout/sidebar.component.spec.ts`, `src/app/modules/dashboard/routes.spec.ts` (existen, fallan hoy). |

---

**Nombre del producto:** SkeiloPOS
