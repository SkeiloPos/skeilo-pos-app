# Etapa 1 · Ingeniería inversa: qué hace hoy el proyecto y cómo está construido

| Campo      | Valor                                                                |
| ---------- | -------------------------------------------------------------------- |
| Equivale a | Clase 2 de la cohorte (entorno y producto), pero partiendo de código |
| Rama       | `etapa-01-ingenieria-inversa`                                        |
| Duración   | 2 h                                                                  |
| Requiere   | Node.js 20.6+, Claude Code, `npm install` y `npm test` en verde      |

**Al terminar podrás:** explorar un proyecto que no escribiste sin cambiarlo, documentar sus capacidades y reglas de negocio con evidencia, dibujar su arquitectura actual, saber qué protegen sus pruebas y registrar las decisiones que alguien tomó sin escribirlas.

> Antes de cambiar un sistema hay que poder explicarlo. Lo que no entiendes, lo rompes.

---

## 0. Arranque

```bash
npm install
npm test
./scripts/iniciar-etapa.sh 1        # Windows: .\scripts\iniciar-etapa.ps1 1
claude
```

## Conceptos clave

| Concepto           | En una línea                                                                      |
| ------------------ | --------------------------------------------------------------------------------- |
| Brownfield         | Trabajar sobre un sistema que ya existe, con usuarios, reglas y deudas            |
| Ingeniería inversa | Reconstruir qué hace el sistema y por qué, a partir del código                    |
| Evidencia          | Toda afirmación sobre el código lleva archivo y línea. Sin eso, es una suposición |
| As-is              | Cómo está hoy. Se documenta antes de decidir el to-be (cómo debería quedar)       |
| Red de seguridad   | Las pruebas existentes: lo que no puede dejar de funcionar                        |
| Decisión heredada  | Una elección de diseño que nadie escribió, pero que el código impone              |

---

## Paso a paso

### Paso 1 · Recorrido guiado sin cambios (20 min)

Plan mode (`Shift + Tab`). El agente solo lee:

```text
Usa un subagente para recorrer el repositorio y dame un mapa: carpetas, archivos principales,
punto de entrada, dependencias y cómo se ejecuta. No cambies nada. Máximo 15 líneas.
```

### Paso 2 · Capacidades y reglas de negocio (30 min)

```text
Lee src/, tests/ y src/datos/negocio.json. Escribe docs/estado-actual.md con:
1. Qué hace el producto hoy, en 3 líneas
2. Capacidades actuales: tabla con capacidad, quién la usa, archivo y línea, ¿tiene prueba?
3. Reglas de negocio numeradas BR-01, BR-02…, cada una con su archivo y línea y la prueba que la cubre (o "sin prueba")
4. Datos que guarda y por cuánto tiempo
5. Deudas y límites visibles
6. Preguntas que el código no responde
No inventes: si algo no está en el código, va a Preguntas.
```

Comprueba **tú** al menos tres reglas abriendo el archivo en la línea que cita. El agente puede describir de más.

✅ Cada regla tiene archivo, línea y prueba (o la marca "sin prueba").

### Paso 3 · Arquitectura actual en C4 (25 min)

```text
Escribe docs/arquitectura-actual.md con:
- C4 nivel 1 (contexto) y nivel 2 (contenedores) en Mermaid (flowchart), del sistema TAL COMO ESTÁ
- El modelo de datos actual en Mermaid (erDiagram): cita, servicio, empleada, negocio
- La API actual: tabla con método, ruta, entrada, salida y errores con su mensaje exacto
- 3 líneas debajo de cada diagrama que lo expliquen
No propongas mejoras todavía: solo lo que existe.
```

### Paso 4 · Mapa de pruebas y decisiones heredadas (25 min)

```text
1. Agrega a docs/estado-actual.md una sección "Red de seguridad": qué capacidades y reglas cubren las pruebas
   de tests/ y cuáles quedan sin cubrir. Corre npm test y pega el resumen.
2. Crea docs/adr/0001-decisiones-heredadas.md con las decisiones que el código impone sin haberlas escrito
   (por ejemplo: citas en memoria, clave compartida para la agenda, JavaScript sin tipos).
   Para cada una: contexto que se deduce, la decisión, sus consecuencias y si conviene revisarla.
```

### Paso 5 · CLAUDE.md al día (10 min)

```text
Actualiza la sección "Proyecto" de CLAUDE.md con lo que aprendimos: qué hace, dónde está cada cosa
y las 3 reglas más importantes. Máximo 10 líneas. Muéstrame el diff.
```

Completa también la tabla **Estado actual** de `CONTEXT.md`.

---

## Verificación

````bash
ls docs/estado-actual.md docs/arquitectura-actual.md docs/adr/0001-decisiones-heredadas.md
grep -c "BR-" docs/estado-actual.md
grep -c '```mermaid' docs/arquitectura-actual.md     # 3 o más
npm test
git status --short src tests                         # vacío: no tocamos código
````

**Hecho cuando:**

- [ ] `docs/estado-actual.md` tiene capacidades, reglas con archivo y línea, red de seguridad y preguntas.
- [ ] `docs/arquitectura-actual.md` tiene C4 nivel 1 y 2, modelo de datos y la API actual.
- [ ] `docs/adr/0001-decisiones-heredadas.md` existe.
- [ ] Verificaste a mano al menos tres reglas.
- [ ] `npm test` sigue en verde y no cambió nada en `src/` ni en `tests/`.

## Para profundizar

1. Busca una regla que el agente haya descrito mal o de más, y corrígela.
2. Pídele: "¿Qué pasaría si dos personas reservan el mismo hueco al mismo tiempo? Responde solo con lo que dice el código."

## Cierre

```bash
git add docs CLAUDE.md CONTEXT.md
git commit -m "docs: ingeniería inversa del proyecto"
git push -u origin HEAD
gh pr create --base main --fill
```

## Problemas comunes

| Síntoma                                         | Solución                                                                                    |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------- |
| El agente "mejora" el código mientras documenta | Rechaza con `Esc`, `git checkout -- src tests` y recuérdale: esta etapa no cambia código    |
| Cita líneas que no existen                      | Pídele que vuelva a leer el archivo y cite de nuevo. No aceptes reglas sin línea            |
| El diagrama Mermaid no se dibuja                | Revisa que el bloque empiece con ` ```mermaid ` y que los ids de los nodos no lleven tildes |

## Conexión con lo siguiente

En la **etapa 2** traes tus épicas de Jira y decides, con este mapa en la mano, qué parte del sistema toca cada una.
