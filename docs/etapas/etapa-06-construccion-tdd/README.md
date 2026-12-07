# Etapa 6 · Construcción con TDD y harness, sin romper lo que existe

| Campo | Valor |
|---|---|
| Equivale a | Clases 5 y 6 de la cohorte (taller agéntico y construcción dirigida) |
| Rama | `etapa-06-construccion-tdd` |
| Duración | 2 h 30 |
| Requiere | Etapa 5 fusionada (spec con impacto en `main`). `jq` instalado |

**Al terminar podrás:** activar un harness con guardarraíles, construir una historia con TDD sobre código existente, mantener verde la red de seguridad en cada paso y hacer que un subagente revise el cambio contra la spec.

> Lo nuevo se prueba en rojo primero. Lo viejo se prueba en verde siempre.

---

## 0. Arranque

```bash
./scripts/iniciar-etapa.sh 6
npm test                    # punto de partida: todo en verde
claude
```

## Conceptos clave

| Concepto | En una línea |
|---|---|
| Harness | Lo que rodea al modelo en tu repo: CLAUDE.md, permisos, hooks, skills y subagentes |
| Hook | Script que corre en un evento. Si sale con código 2, **bloquea** la acción |
| Subagente revisor | Un agente de solo lectura que compara el cambio con la spec |
| TDD | Rojo (test que falla) → verde (código mínimo) → refactor |
| Red de seguridad | Las pruebas que ya existían: deben pasar después de cada paso |
| Commits pequeños | Un commit por paso en verde: si algo se rompe, sabes dónde |

---

## Paso a paso

### Paso 1 · Activar el harness (20 min)

```bash
cp referencia/harness/settings.json .claude/settings.json
cp -r referencia/harness/hooks referencia/harness/skills referencia/harness/agents .claude/
chmod +x .claude/hooks/*.sh
bash .claude/hooks/test-proteger-git.sh        # "Todos los casos pasan"
```

En Windows corre estos comandos en **Git Bash**. Reinicia Claude Code (`/exit` y `claude`) y compruébalo:

```text
/hooks
/agents
```

Prueba el guardarraíl: pide al agente que haga commit en `main`. Debe bloquearse. Lee `referencia/harness/README.md` para ver qué hace cada pieza.

```bash
git add .claude && git commit -m "chore: activar el harness del proyecto"
```

### Paso 2 · Rojo (25 min)

Plan mode:

```text
Lee specs/<HU>/spec.md. Escribe las pruebas nuevas en tests/<hu>.test.js: UNA por escenario Gherkin
(felices y de error), nombrada con el escenario. NO cambies código de src/ ni las pruebas existentes.
Corre npm test y muéstrame que las nuevas fallan y las existentes siguen en verde.
```

Así se ve una prueba en rojo de TUR-18:

```js
it("Dado un día bloqueado para todo el negocio, no hay horarios libres", () => {
  const conBloqueo = { ...negocio, bloqueos: [{ fecha: "2026-12-24", desde: "09:00", hasta: "18:00", motivo: "Festivo" }] };
  expect(horariosLibres(conBloqueo, [], { fecha: "2026-12-24", servicioId: "corte" })).toEqual([]);
});
```

✅ Las pruebas nuevas fallan **por la razón correcta** (falta el comportamiento), no por un error de sintaxis.

```bash
git add tests && git commit -m "test: pruebas en rojo de <HU>"
```

### Paso 3 · Verde (35 min)

```text
Implementa el código mínimo en src/ para que pasen las pruebas nuevas, en el orden de la sección "Impacto" de la spec.
Después de cada cambio corre npm test completo. Si una prueba EXISTENTE falla, detente y explícame por qué
antes de tocar nada más. No cambies pruebas para que pasen.
```

> Si el agente "arregla" una prueba existente para que pase, recházalo con `Esc`: es una regresión disfrazada.

```bash
git add src && git commit -m "feat: <qué hace la historia>"
```

### Paso 4 · Refactor y revisión (25 min)

```text
Usa el subagente revisor para revisar la rama frente a specs/<HU>/spec.md y CLAUDE.md.
Aplica solo los hallazgos de severidad alta. Después corre npm test.
```

Actualiza lo que cambió: la spec (si el contrato se ajustó), `docs/estado-actual.md` (la regla nueva con su archivo y línea) y el ADR si hizo falta.

### Paso 5 · Cierre con la skill (15 min)

```text
/cierre-de-etapa
```

La skill verifica el entregable, actualiza `CONTEXT.md` y abre el PR. **El merge lo haces tú.**

⏩ Con tiempo: la segunda historia, igual.

---

## Verificación

```bash
bash .claude/hooks/test-proteger-git.sh
npm test                                            # todas en verde, nuevas y existentes
git log --oneline main..HEAD                        # test → feat → docs
git diff main --stat -- tests                        # solo archivos nuevos, salvo cambios justificados en la spec
```

Prueba de fuego: comenta la línea que aplica la nueva regla y corre `npm test`. **Debe fallar.** Revierte con `git checkout -- src`.

**Hecho cuando:**

- [ ] El harness está activo: el hook bloquea un commit en `main` y el revisor aparece en `/agents`.
- [ ] Cada escenario Gherkin de la historia tiene su prueba.
- [ ] Todas las pruebas pasan, y ninguna prueba existente cambió sin una razón escrita en la spec.
- [ ] El historial muestra rojo → verde (`test:` antes de `feat:`).
- [ ] El PR está abierto con la revisión del subagente.

## Problemas comunes

| Síntoma | Solución |
|---|---|
| `\r: command not found` al correr un hook | Finales de línea de Windows: `git config core.autocrlf false` y vuelve a copiar los hooks |
| `jq: command not found` | `winget install jqlang.jq` y abre otra terminal |
| Los hooks no se ejecutan | Reinicia Claude Code y revisa `/hooks` |
| Una prueba existente falla | Es lo que la red de seguridad debía detectar: revisa el análisis de impacto antes de tocarla |

## Conexión con lo siguiente

En la **etapa 7** las pruebas pasan a ser puertas: nada entra a `main` sin CI en verde, y el servicio se empaqueta para desplegarse.
