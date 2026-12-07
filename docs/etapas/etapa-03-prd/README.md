# Etapa 3 · PRD: lo que existe y lo que se pide

| Campo | Valor |
|---|---|
| Equivale a | Clase 3 de la cohorte (Tu PRD con IA) |
| Rama | `etapa-03-prd` |
| Duración | 1 h 30 |
| Requiere | Etapas 1 y 2 fusionadas |

**Al terminar podrás:** escribir un PRD que parte de un sistema existente: separa lo que ya hace de lo que piden las épicas, define el MVP de este ciclo con MoSCoW y convierte las preguntas abiertas en reglas de negocio.

> En un proyecto existente el PRD no describe un producto nuevo: describe el siguiente paso de uno que ya funciona.

---

## 0. Arranque

```bash
./scripts/iniciar-etapa.sh 3
claude
```

## Conceptos clave

| Concepto | En una línea |
|---|---|
| PRD | Qué se construye, para quién y por qué. El cómo va en la spec (etapa 5) |
| As-is / to-be | Cómo está hoy / cómo quedará al final de este ciclo |
| Origen | Cada capacidad dice de dónde sale: del código existente o de una épica |
| MoSCoW | Must, Should, Could y Won't. El ciclo son solo los Must |
| Regla de negocio | Una decisión numerada (BR-xx), no una pregunta |
| Conflicto ⚠ | Una épica que cambia o contradice algo que ya existe |

---

## Paso a paso

### Paso 1 · Visión, problema y usuarios (20 min)

Plan mode:

```text
Lee docs/estado-actual.md, docs/arquitectura-actual.md, docs/analisis-epicas.md y docs/jira/epicas.md.
Propón docs/prd.md con 8 secciones: 1 Visión del ciclo · 2 Problema · 3 Usuarios · 4 Métricas de éxito ·
5 Alcance · 6 Fuera de alcance · 7 Reglas de negocio · 8 Supuestos, riesgos y preguntas.
Llena 1 a 4. Usuarios: máximo 2 perfiles con nombre, objetivo y dolor; usa lo que dicen las épicas.
Si falta información, pregúntame antes de inventar.
```

✅ La visión dice qué cambia en este ciclo, no qué es el producto en general.

### Paso 2 · Alcance con origen y MoSCoW (25 min)

```text
Llena las secciones 5 y 6. En Alcance, una tabla con: capacidad · origen (código existente o épica TUR-xx) ·
estado (existe / cambia / nueva) · MoSCoW. Las capacidades que existen y no cambian van como "existe" para
que se vea el producto completo. El ciclo son máximo 5 Must nuevos o que cambian.
Marca con ⚠ cada épica que cambie o contradiga algo que existe, y di qué.
En Fuera de alcance, cada punto con su porqué.
```

**Con las épicas de ejemplo:** "Bloquear días y pausas" (TUR-18) cambia ⚠ la regla de horario libre. "Pagos en línea" (TUR-20) no aparece: no es tuya.

### Paso 3 · Reglas de negocio (20 min)

```text
Sección 7: copia las BR-xx de docs/estado-actual.md y agrega las nuevas o cambiadas que piden las épicas del ciclo,
marcadas como "nueva" o "cambia BR-xx". Las preguntas abiertas que puedan decidirse, conviértelas en reglas
y muéstramelas para que yo decida el valor. Las que queden, con responsable y fecha.
```

Decide tú los valores (por ejemplo: ¿un bloqueo de vacaciones cancela las citas existentes o impide crearlo?).

### Paso 4 · Revisión crítica (15 min)

```text
Revisa docs/prd.md como un tech lead escéptico: contradicciones con el código, métricas que no se pueden medir,
Must demasiado grandes y reglas ambiguas. Lista los hallazgos; no corrijas nada todavía.
```

Corrige lo que aceptes. Si tienes la skill `evaluate-spec`, córrela: al terminar esta etapa lo normal es una **C**, porque arquitectura y contratos llegan en la etapa 5.

---

## Verificación

```bash
grep -c "^## " docs/prd.md         # 8 secciones
grep -c "BR-" docs/prd.md
git status --short src tests       # vacío
```

**Hecho cuando:**

- [ ] `docs/prd.md` tiene las 8 secciones.
- [ ] Cada capacidad del alcance dice su origen y su estado (existe, cambia, nueva).
- [ ] Las épicas que chocan con algo existente están marcadas con ⚠.
- [ ] Las reglas son decisiones numeradas; las preguntas que quedan tienen responsable y fecha.

## Cierre

```bash
git add docs/prd.md
git commit -m "docs: PRD del ciclo a partir del sistema actual y mis épicas"
git push -u origin HEAD
gh pr create --base main --fill
```

## Problemas comunes

| Síntoma | Solución |
|---|---|
| El PRD describe el producto como si fuera nuevo | Pídele que marque "existe / cambia / nueva" en cada capacidad |
| Las reglas quedan como preguntas | Decide tú. Una pregunta abierta es una decisión que el agente tomará por ti |
| Más de 5 Must | Recorta: pasa a Should lo que no sea imprescindible para este ciclo |

## Conexión con lo siguiente

En la **etapa 4** cada Must se convierte en historias con criterios en Gherkin, incluidos escenarios de regresión.
