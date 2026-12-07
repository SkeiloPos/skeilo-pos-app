# Etapa 2 · Mis épicas de Jira: traerlas, clasificarlas y ubicarlas en el código

| Campo | Valor |
|---|---|
| Equivale a | Entrada de la clase 3 de la cohorte |
| Rama | `etapa-02-epicas-jira` |
| Duración | 1 h 30 |
| Requiere | Etapa 1 fusionada. Cuenta de Jira Cloud (o las épicas de ejemplo) |

**Al terminar podrás:** conectar el agente a Jira por MCP con tu propia cuenta, traer solo tus épicas, y clasificar cada una según lo que le hace al sistema existente.

> Una épica no dice qué archivos toca. Saberlo antes de escribir el PRD es lo que evita sorpresas.

---

## 0. Arranque

```bash
./scripts/iniciar-etapa.sh 2
claude
```

## Conceptos clave

| Concepto | En una línea |
|---|---|
| Épica | Un objetivo grande del backlog. Se parte en historias |
| MCP | El protocolo con el que el agente se conecta a Jira con tu inicio de sesión |
| JQL | El lenguaje de búsqueda de Jira. "Solo mis épicas" es una consulta, no un filtro a mano |
| Solo lectura | El agente consulta Jira pero no crea ni cambia nada: lo garantizan los permisos de `.claude/settings.json` |
| Tipo de cambio | Capacidad nueva, cambio de una regla existente o deuda técnica |
| Impacto | Qué archivos, reglas y pruebas toca una épica |

---

## Paso a paso

### Paso 1 · Conectar y traer solo tus épicas (25 min)

Elige **una** de las tres opciones.

**A. MCP de Atlassian (recomendada).** El proyecto ya trae `.mcp.json`. En Claude Code:

```text
/mcp
```

Selecciona `atlassian` → **Authenticate**. Se abre el navegador: inicia sesión en Atlassian y autoriza. Vuelve a Claude Code:

```text
/traer-epicas
```

El agente te muestra la JQL antes de buscar. Por defecto trae **solo las épicas asignadas a ti y sin terminar**:

```text
issuetype = Epic AND assignee = currentUser() AND statusCategory != Done ORDER BY created DESC
```

Para un solo proyecto: "solo del proyecto TUR".

**B. Script con token** (si tu empresa no permite el MCP). Crea un token en [id.atlassian.com → Seguridad → API tokens](https://id.atlassian.com/manage-profile/security/api-tokens), copia `.env.example` a `.env.local` y complétalo:

```bash
cp .env.example .env.local
npm run epicas
```

**C. Sin Jira:**

```bash
npm run epicas:ejemplo
```

✅ `docs/jira/epicas.md` lista tus épicas y ninguna de otra persona.

> Abre `.claude/settings.json`: el agente no puede leer `.env.local` ni usar las herramientas de Jira que escriben. Es un guardarraíl, no una instrucción.

### Paso 2 · Clasificar y ubicar cada épica (35 min)

```text
Lee docs/jira/epicas.md, docs/estado-actual.md y docs/arquitectura-actual.md.
Escribe docs/analisis-epicas.md con una tabla, una fila por épica:
clave · tipo (capacidad nueva / cambio de regla existente / deuda técnica) · reglas BR-xx que cambia ·
archivos que toca (con función) · pruebas existentes en riesgo · tamaño (S/M/L) · dudas.
Debajo, por cada épica, 3 líneas: qué cambia para el usuario y qué podría romperse.
Si una épica no se entiende, no la interpretes: ponla en dudas.
```

**Con las épicas de ejemplo:** TUR-18 (bloquear días y pausas) es un **cambio de regla existente**: modifica el cálculo de horario libre de `src/dominio/agenda.js` y pone en riesgo las pruebas de `horariosLibres`. TUR-15 (agenda por empleada) cambia la protección de la agenda, que hoy es una clave compartida.

✅ Cada épica dice qué reglas y archivos toca.

### Paso 3 · Ordenar (15 min)

```text
Propón un orden para las épicas según valor para el usuario, riesgo de romper lo existente y dependencias.
Explica en una línea por qué cada una va en su lugar. Agrégalo al final de docs/analisis-epicas.md.
```

Decide tú el orden final: el agente propone, tú priorizas.

---

## Verificación

```bash
ls docs/jira/epicas.md docs/analisis-epicas.md
git status --short src tests       # vacío
```

**Hecho cuando:**

- [ ] `docs/jira/epicas.md` tiene solo tus épicas (asignadas a ti y sin terminar).
- [ ] `docs/analisis-epicas.md` clasifica cada épica y dice qué reglas, archivos y pruebas toca.
- [ ] Hay un orden de trabajo decidido por ti.

## Cierre

```bash
git add docs/analisis-epicas.md
git commit -m "docs: análisis de mis épicas contra el sistema actual"
git push -u origin HEAD
gh pr create --base main --fill
```

`docs/jira/` no se sube (está en `.gitignore`): puede tener información de tu empresa. Si `analisis-epicas.md` también la tiene, no lo subas a un repo público.

## Problemas comunes

| Síntoma | Solución |
|---|---|
| `/mcp` no muestra `atlassian` | Reinicia Claude Code en la carpeta del proyecto y acepta el servidor del proyecto |
| El navegador dice que tu organización no permite la app | Un administrador de Atlassian debe permitir el servidor MCP. Usa la opción B o C mientras tanto |
| `Jira respondió 401` | Correo o token incorrectos en `.env.local` |
| `Jira respondió 400` | JQL inválida. Si tu Jira está en español, prueba `issuetype = "Épica"` en `JIRA_JQL` |
| Llegan 0 épicas | No tienes épicas asignadas. Prueba `reporter = currentUser()` o un `JIRA_PROYECTO` |
| `npm run epicas` no encuentra `.env.local` | Créalo: `cp .env.example .env.local` |

## Conexión con lo siguiente

En la **etapa 3** el estado actual y este análisis se convierten en el PRD.
