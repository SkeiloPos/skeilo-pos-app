# Harness de referencia

Solución de la **etapa 6 (construcción con TDD)**. No está activo: vive aquí y no en `.claude/` para que lo armes tú. Úsalo para comparar o para rescatarte si te atrasas.

| Archivo | Qué es | Se arma en |
|---|---|---|
| `settings.json` | Los permisos que ya trae el proyecto (solo lectura en Jira, no leer `.env.local`) **más** el registro de los dos hooks | Etapa 6 · Paso 1 |
| `hooks/estado-actual.sh` | Hook `SessionStart`: inyecta la rama y la tabla "Estado actual" de `CONTEXT.md` | Etapa 6 · Paso 1 |
| `hooks/proteger-git.sh` | Hook `PreToolUse` (guardarraíl): bloquea commit/push en `main`, merge y `push --force` | Etapa 6 · Paso 1 |
| `hooks/test-proteger-git.sh` | 35 casos que prueban el guardarraíl | Etapa 6 · Paso 1 |
| `skills/cierre-de-etapa/SKILL.md` | Skill que cierra la etapa y abre el PR | Etapa 6 · Paso 1 |
| `agents/revisor.md` | Subagente revisor de solo lectura | Etapa 6 · Paso 1 |

## Activarlo

```bash
cp referencia/harness/settings.json .claude/settings.json
cp -r referencia/harness/{hooks,skills,agents} .claude/
chmod +x .claude/hooks/*.sh
bash .claude/hooks/test-proteger-git.sh     # "Todos los casos pasan"
```

Requiere `jq` y, en Windows, Git Bash (Claude Code ejecuta los hooks con él). Reinicia Claude Code para que cargue los hooks.
