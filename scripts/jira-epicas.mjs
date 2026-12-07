// Trae SOLO tus épicas de Jira Cloud y las deja en docs/jira/epicas.md (y .json).
// Es de solo lectura: no crea ni modifica nada en Jira.
//
//   npm run epicas            → usa .env.local (JIRA_URL, JIRA_EMAIL, JIRA_API_TOKEN)
//   npm run epicas:ejemplo    → sin Jira: usa docs/jira/epicas-ejemplo.json
//
// Por defecto "mis épicas" = asignadas a ti y sin terminar. Cámbialo con JIRA_JQL o JIRA_PROYECTO.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const RAIZ = new URL("..", import.meta.url);
const SALIDA_MD = new URL("docs/jira/epicas.md", RAIZ);
const SALIDA_JSON = new URL("docs/jira/epicas.json", RAIZ);
const EJEMPLO = process.argv.includes("--ejemplo");

function jqlPorDefecto() {
  const proyecto = process.env.JIRA_PROYECTO ? `project = "${process.env.JIRA_PROYECTO}" AND ` : "";
  return `${proyecto}issuetype = Epic AND assignee = currentUser() AND statusCategory != Done ORDER BY created DESC`;
}

// El campo description de Jira Cloud viene en ADF (Atlassian Document Format): lo pasamos a texto plano.
function adfATexto(nodo) {
  if (!nodo) return "";
  if (typeof nodo === "string") return nodo;
  if (nodo.type === "text") return nodo.text || "";
  const hijos = (nodo.content || []).map(adfATexto).join(nodo.type === "bulletList" || nodo.type === "orderedList" ? "\n" : "");
  if (nodo.type === "listItem") return "- " + hijos.trim();
  if (["paragraph", "heading"].includes(nodo.type)) return hijos + "\n";
  return hijos;
}

async function traerDeJira() {
  const { JIRA_URL, JIRA_EMAIL, JIRA_API_TOKEN } = process.env;
  const faltan = ["JIRA_URL", "JIRA_EMAIL", "JIRA_API_TOKEN"].filter((k) => !process.env[k]);
  if (faltan.length) {
    console.error(`Faltan variables en .env.local: ${faltan.join(", ")}. Copia .env.example a .env.local y complétalo.`);
    process.exit(1);
  }
  const jql = process.env.JIRA_JQL || jqlPorDefecto();
  const auth = "Basic " + Buffer.from(`${JIRA_EMAIL}:${JIRA_API_TOKEN}`).toString("base64");
  const base = JIRA_URL.replace(/\/+$/, "");
  const epicas = [];
  let nextPageToken;
  do {
    const r = await fetch(`${base}/rest/api/3/search/jql`, {
      method: "POST",
      headers: { Authorization: auth, Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ jql, maxResults: 50, fields: ["summary", "status", "assignee", "description", "duedate", "priority", "labels"], ...(nextPageToken && { nextPageToken }) }),
    });
    if (!r.ok) {
      const detalle = await r.text();
      const ayuda = { 401: "Correo o token incorrectos.", 403: "Tu usuario no tiene permiso para buscar en ese sitio.", 400: "La JQL no es válida (revisa JIRA_JQL o el nombre del tipo 'Epic')." }[r.status] || "";
      console.error(`Jira respondió ${r.status}. ${ayuda}\n${detalle.slice(0, 400)}`);
      process.exit(1);
    }
    const datos = await r.json();
    for (const i of datos.issues || []) {
      epicas.push({
        clave: i.key,
        titulo: i.fields.summary,
        estado: i.fields.status?.name ?? "",
        asignada: i.fields.assignee?.displayName ?? "Sin asignar",
        prioridad: i.fields.priority?.name ?? "",
        vence: i.fields.duedate ?? "",
        etiquetas: i.fields.labels ?? [],
        descripcion: adfATexto(i.fields.description).trim(),
        enlace: `${base}/browse/${i.key}`,
      });
    }
    nextPageToken = datos.isLast === false || datos.nextPageToken ? datos.nextPageToken : undefined;
  } while (nextPageToken);
  return { epicas, jql, origen: base };
}

function traerEjemplo() {
  const todas = JSON.parse(readFileSync(new URL("docs/jira/epicas-ejemplo.json", RAIZ), "utf8"));
  // Simula la JQL por defecto: asignadas a ti y sin terminar.
  const epicas = todas.epicas.filter((e) => e.asignada === todas.yo && e.estado !== "Hecho");
  return { epicas, jql: `${jqlPorDefecto()}  (simulada sobre el ejemplo: yo = ${todas.yo})`, origen: "docs/jira/epicas-ejemplo.json" };
}

const { epicas, jql, origen } = EJEMPLO ? traerEjemplo() : await traerDeJira();

const md = [
  "# Mis épicas de Jira",
  "",
  `Origen: ${origen}  `,
  `JQL: \`${jql}\`  `,
  `Fecha: ${new Date().toLocaleDateString("sv-SE")} · ${epicas.length} épica(s)`,
  "",
  "| Clave | Épica | Estado | Prioridad | Vence |",
  "|---|---|---|---|---|",
  ...epicas.map((e) => `| ${e.clave} | ${e.titulo} | ${e.estado} | ${e.prioridad} | ${e.vence || "—"} |`),
  "",
  ...epicas.flatMap((e) => [`## ${e.clave} · ${e.titulo}`, "", e.descripcion || "_Sin descripción._", "", e.enlace.startsWith("http") ? `[Abrir en Jira](${e.enlace})` : "", ""]),
].join("\n");

mkdirSync(new URL("docs/jira/", RAIZ), { recursive: true });
writeFileSync(SALIDA_MD, md);
writeFileSync(SALIDA_JSON, JSON.stringify({ jql, origen, epicas }, null, 2));
console.log(`${epicas.length} épica(s) → docs/jira/epicas.md`);
if (!epicas.length) console.log("No llegó ninguna. Revisa la JQL: ¿tienes épicas asignadas? ¿el tipo se llama 'Epic' en tu sitio?");
