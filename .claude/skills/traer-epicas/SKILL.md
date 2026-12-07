---
name: traer-epicas
description: Trae solo las épicas del usuario desde Jira (asignadas a él y sin terminar) y las deja en docs/jira/epicas.md. Úsala cuando pidan "mis épicas", "traer las épicas de Jira" o al iniciar la etapa 2.
---

# Traer mis épicas de Jira

Solo lectura: nunca crees, edites, comentes ni cambies el estado de nada en Jira.

## 1. Decide la consulta

- Por defecto: `issuetype = Epic AND assignee = currentUser() AND statusCategory != Done ORDER BY created DESC`.
- Si el usuario dio una clave de proyecto, antepón `project = "<CLAVE>" AND`.
- Si dio una JQL propia, úsala tal cual.
- Muestra la JQL y espera su "ok" antes de buscar.

## 2. Busca, en este orden

1. **MCP de Atlassian.** Si `/mcp` muestra `atlassian` conectado, usa su herramienta de búsqueda por JQL (en Rovo MCP se llama `searchJiraIssuesUsingJql`). Si pide el sitio (`cloudId`), obtenlo con la herramienta de recursos accesibles y pregunta cuál usar si hay más de uno. Pide los campos: summary, status, assignee, priority, duedate, labels, description.
2. **Script de respaldo.** Si el MCP no está conectado o falla, corre `npm run epicas` (usa `.env.local`). No leas `.env.local`: el permiso está denegado a propósito.
3. **Sin Jira.** Si no hay ninguno de los dos, corre `npm run epicas:ejemplo` y avisa que son épicas de ejemplo.

## 3. Escribe docs/jira/epicas.md

Con el MCP, escribe el archivo con el mismo formato que genera el script:

```markdown
# Mis épicas de Jira

Origen: <sitio> · JQL: `<jql>` · Fecha: <AAAA-MM-DD> · <n> épica(s)

| Clave | Épica | Estado | Prioridad | Vence |
|---|---|---|---|---|
| … |

## <CLAVE> · <título>

<descripción en texto plano>
```

## 4. Cierra

- Di cuántas épicas llegaron y cuáles.
- Si llegaron 0: sugiere revisar si tiene épicas asignadas, si el tipo se llama distinto en su sitio (p. ej. "Épica") o si debe usar `reporter = currentUser()`.
- No las conviertas todavía en historias: eso es la etapa 4.
