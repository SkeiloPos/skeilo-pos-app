# Etapa 5 · Spec, análisis de impacto y arquitectura

| Campo | Valor |
|---|---|
| Equivale a | Clase 4 de la cohorte (especificación y arquitectura) |
| Rama | `etapa-05-spec-arquitectura` |
| Duración | 2 h |
| Requiere | Etapa 4 fusionada (historias con Gherkin en `main`) |

**Al terminar podrás:** escribir la spec viva de una historia sobre código existente, decir exactamente qué archivos y pruebas toca, actualizar el dominio y la arquitectura hacia el to-be y registrar las decisiones en ADR.

> En un sistema existente la pregunta de la spec no es solo "qué construyo", sino "qué toco y qué no puede romperse".

---

## 0. Arranque

```bash
./scripts/iniciar-etapa.sh 5
mkdir -p specs
claude
```

## Conceptos clave

| Concepto | En una línea |
|---|---|
| Spec viva | La especificación técnica de una historia; cambia en el mismo PR que el código |
| Análisis de impacto | Archivos, funciones, datos y pruebas que el cambio toca |
| Contrato | Entradas, salidas y errores de la API o de una función, con mensajes exactos |
| Compatibilidad | Lo nuevo no cambia lo que ya usan otros (la API, la configuración) sin decirlo |
| Delta de arquitectura | Solo lo que cambia entre el as-is (etapa 1) y el to-be |
| ADR | Registro corto de una decisión: contexto, decisión, alternativas y consecuencias |

---

## Paso a paso

### Paso 1 · Spec de la primera historia (30 min)

Elige la primera historia del orden de la etapa 4. Plan mode:

```text
Lee docs/prd.md, la historia <HU> y docs/estado-actual.md. Escribe specs/<HU>/spec.md con:
1. Contexto (3 líneas) y épica de origen
2. Criterios de aceptación: copia los Gherkin de la historia, no los reescribas
3. Reglas de negocio que aplica (BR-xx), indicando cuáles cambian
4. Contrato: cambios en la API y en las funciones del dominio, con entradas, salidas y errores exactos
5. Datos y configuración: qué se agrega a src/datos/negocio.json o al modelo, con un ejemplo
6. Fuera de alcance
7. Preguntas abiertas
No escribas código.
```

### Paso 2 · Análisis de impacto (25 min)

```text
Agrega a la spec la sección "Impacto":
- Archivos y funciones que cambian (con línea actual) y archivos nuevos
- Pruebas existentes que deben seguir pasando sin cambios (lista de tests/ por nombre)
- Pruebas existentes que deben cambiar y por qué (si alguna; justifícalo)
- Riesgos de compatibilidad: ¿cambia la respuesta de algún endpoint? ¿una configuración vieja sigue funcionando?
- Orden de los cambios para que las pruebas estén en verde en cada paso
```

**Con TUR-18 (bloqueos):** cambia `horariosLibres` y `reservar` en `src/dominio/agenda.js`; `negocio.json` gana una lista `bloqueos` opcional (una configuración sin bloqueos debe seguir funcionando igual); ninguna prueba existente debería cambiar.

✅ Si una prueba existente "tiene que cambiar", hay una razón escrita. Si no la hay, es una regresión.

### Paso 3 · Dominio y arquitectura to-be (25 min)

```text
1. Escribe docs/dominio.md: glosario (lenguaje ubicuo), entidades y objetos de valor, agregados y la regla que
   protege cada uno, eventos de dominio. Parte de lo que existe y marca lo nuevo.
2. Escribe docs/arquitectura.md con el C4 nivel 2 to-be en Mermaid, marcando qué cambia respecto a
   docs/arquitectura-actual.md, y 3 líneas que expliquen el delta.
```

### Paso 4 · Decisiones en ADR (20 min)

```text
Crea docs/adr/0002-<decision>.md (formato: título, estado, contexto, decisión, alternativas con por qué no,
consecuencias) para la decisión principal de esta historia.
Revisa docs/adr/0001-decisiones-heredadas.md: si esta historia cambia alguna decisión heredada, márcala "reemplazada por 0002".
```

Para TUR-18 la decisión puede ser: ¿los bloqueos viven en la configuración (`negocio.json`) o en el mismo lugar que las citas?

### Paso 5 · Evaluar la spec (20 min)

```text
Revisa specs/<HU>/spec.md como un tech lead escéptico: criterios que no se pueden probar, contratos ambiguos,
impacto incompleto y pruebas existentes que el análisis olvidó. Compáralo con el código real.
```

Si tienes la skill `evaluate-spec`, córrela: la meta es **B** o **A** para pasar a construir.

---

## Verificación

```bash
ls specs/*/spec.md docs/dominio.md docs/arquitectura.md docs/adr/
grep -c "Impacto" specs/*/spec.md
git status --short src tests       # vacío
```

**Hecho cuando:**

- [ ] La spec tiene contrato con errores exactos y la sección "Impacto" completa.
- [ ] La lista de pruebas que no pueden romperse coincide con `tests/`.
- [ ] `docs/dominio.md` y `docs/arquitectura.md` muestran el to-be y marcan el delta.
- [ ] Hay un ADR nuevo con alternativas.

## Cierre

```bash
git add specs docs
git commit -m "docs: spec con análisis de impacto, dominio, arquitectura y ADR"
git push -u origin HEAD
gh pr create --base main --fill
```

## Problemas comunes

| Síntoma | Solución |
|---|---|
| El análisis de impacto es genérico ("se modifica el dominio") | Exige función y línea, y la lista de pruebas por nombre |
| La spec rediseña todo el sistema | Recuérdale el alcance: solo lo que necesita esta historia |
| El agente quiere escribir código ya | Todavía no: la etapa 6 empieza con las pruebas en rojo |

## Conexión con lo siguiente

En la **etapa 6** armas el harness y construyes esta historia con TDD sin romper la red de seguridad.
