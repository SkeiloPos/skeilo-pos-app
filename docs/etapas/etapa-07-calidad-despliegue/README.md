# Etapa 7 · Calidad, CI y despliegue

| Campo | Valor |
|---|---|
| Equivale a | Clases 6 y 7 de la cohorte (calidad y despliegue) |
| Rama | `etapa-07-calidad-despliegue` |
| Duración | 2 h |
| Requiere | Etapa 6 fusionada. Docker Desktop para el Paso 4 |

**Al terminar podrás:** probar la API de punta a punta, poner el proyecto detrás de un pipeline de GitHub Actions con revisión de IA en cada PR, empaquetarlo en Docker y revisar su seguridad.

> En un sistema que ya tiene usuarios, el pipeline es lo que te deja cambiar rápido sin miedo.

---

## 0. Arranque

```bash
./scripts/iniciar-etapa.sh 7
claude
```

## Conceptos clave

| Concepto | En una línea |
|---|---|
| Prueba de API | Levanta el servidor y prueba los endpoints como lo haría un cliente |
| Pipeline (CI) | Cada push corre las pruebas; si fallan, no se fusiona |
| Ruleset | La regla de GitHub que obliga a pasar por PR con checks en verde |
| PR revisado por IA | Un agente en GitHub Actions comenta el PR; la persona decide |
| Contenedor | El servicio con todo lo que necesita, igual en cualquier máquina |
| OWASP y prompt injection | Riesgos del producto y del agente: datos sin validar, secretos, instrucciones escondidas en datos |

---

## Paso a paso

### Paso 1 · Pruebas de la API (25 min)

```text
Crea tests/api.test.js que levante el servidor de src/api/servidor.js en un puerto libre (listen(0)) y pruebe,
con fetch, el flujo completo: disponibilidad → reservar → la agenda la muestra (con x-clave) → cancelar →
cancelar otra vez da "Esta reserva ya fue cancelada". Incluye la historia de la etapa 6 si cambió la API.
No cambies código de src/. Corre npm test.
```

El esqueleto que debe tener:

```js
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { servidor } from "../src/api/servidor.js";

let base;
beforeAll(async () => {
  await new Promise((ok) => servidor.listen(0, ok));
  base = `http://localhost:${servidor.address().port}`;
});
afterAll(() => servidor.close());
```

### Paso 2 · CI con GitHub Actions (20 min)

Crea `.github/workflows/ci.yml`:

```yaml
name: CI
on:
  pull_request:
  push:
    branches: [main]
jobs:
  pruebas:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - uses: actions/setup-node@v5
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm test
```

```bash
git add .github tests && git commit -m "ci: pruebas en cada PR" && git push -u origin HEAD
gh pr create --base main --fill
gh pr checks --watch
```

En GitHub: **Settings → Rules → Rulesets → New branch ruleset** sobre `main`, con *Require a pull request* y *Require status checks* (`pruebas`).

### Paso 3 · PR revisado por IA (20 min)

En Claude Code:

```text
/install-github-app
```

Sigue el asistente (instala la app y guarda el token como secreto). Crea `.github/workflows/revision-ia.yml`:

```yaml
name: Revisión con IA
on:
  pull_request:
    types: [opened, synchronize]
jobs:
  revisar:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      pull-requests: write
      id-token: write
    steps:
      - uses: actions/checkout@v5
        with:
          fetch-depth: 0
      - uses: anthropics/claude-code-action@v1
        with:
          claude_code_oauth_token: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}
          prompt: |
            REPO: ${{ github.repository }}
            PR: ${{ github.event.pull_request.number }}
            Revisa este PR contra la spec en specs/ y CLAUDE.md. Presta atención especial a regresiones:
            pruebas existentes modificadas o borradas. Publica un solo comentario con veredicto y hallazgos con archivo y línea.
          claude_args: '--allowedTools "Bash(gh pr comment:*),Bash(gh pr diff:*),Bash(gh pr view:*)"'
```

### Paso 4 · Docker (20 min)

`Dockerfile`:

```dockerfile
FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src
ENV PORT=3000
USER node
EXPOSE 3000
CMD ["node", "src/api/servidor.js"]
```

`.dockerignore`:

```gitignore
node_modules
.git
.env*
docs
tests
```

```bash
docker build -t turnos .
docker run --rm -p 3000:3000 -e CLAVE_DUENA=una-clave-segura turnos
```

En otra terminal: `curl "http://localhost:3000/api/disponibilidad?fecha=2026-12-07&servicioId=corte"`.

### Paso 5 · Seguridad (15 min)

```text
Usa el subagente revisor para revisar la API contra el OWASP Top 10: entradas sin validar, la clave por defecto
de la agenda, el token de cancelación, datos personales (teléfono) y dependencias (corre npm audit).
Solo hallazgos con evidencia. Escríbelos en docs/seguridad.md con severidad y una corrección propuesta.
```

Luego pregúntale qué le impediría a un texto escondido en una épica de Jira darle órdenes (prompt injection), y compara su respuesta con `.claude/settings.json` y los hooks.

---

## Verificación

```bash
npm test                              # incluye tests/api.test.js
gh pr checks                          # pruebas en verde
docker run --rm -p 3000:3000 turnos   # responde en /api/servicios
ls docs/seguridad.md
```

**Hecho cuando:**

- [ ] `tests/api.test.js` prueba el flujo completo de la API.
- [ ] El pipeline corre en cada PR y `main` lo exige.
- [ ] Cada PR recibe un comentario del revisor de IA.
- [ ] La imagen Docker se construye y responde.
- [ ] `docs/seguridad.md` tiene hallazgos con severidad y corrección.

## Para profundizar

- Infraestructura como código con Terraform y ambientes de pruebas y producción: clase 7 de la cohorte.
- Pruebas de carga con k6 contra `/api/disponibilidad`.
- La deuda heredada de la etapa 1 (citas en memoria) como siguiente épica: guardar las citas en una base de datos.

## Problemas comunes

| Síntoma | Solución |
|---|---|
| `npm ci` falla en CI | Falta `package-lock.json` en el repo: `npm install` y commit del lock |
| El servidor de las pruebas no se cierra | Falta `afterAll(() => servidor.close())` |
| `Cannot connect to the Docker daemon` | Abre Docker Desktop y espera a que el motor arranque |
| El workflow de revisión no comenta | Revisa en **Actions** el log; casi siempre falta el secreto `CLAUDE_CODE_OAUTH_TOKEN` |

## Conexión con lo siguiente

Cerraste un ciclo completo sobre un sistema existente: de leer el código a desplegar un cambio con evidencia. El siguiente ciclo empieza otra vez en la etapa 2, con las épicas que quedaron.
