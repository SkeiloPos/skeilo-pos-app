# Etapa 4 · Historias de usuario y Gherkin, con regresión

| Campo | Valor |
|---|---|
| Equivale a | Clase 3 de la cohorte (historias y criterios de aceptación) |
| Rama | `etapa-04-historias` |
| Duración | 1 h 30 |
| Requiere | Etapa 3 fusionada (`docs/prd.md` en `main`) |

**Al terminar podrás:** partir las épicas del ciclo en historias de usuario, escribir sus criterios en Gherkin con datos concretos y agregar escenarios de regresión que protegen lo que ya funciona.

> En un proyecto existente cada historia tiene dos trabajos: hacer algo nuevo y no romper nada de lo anterior.

---

## 0. Arranque

```bash
./scripts/iniciar-etapa.sh 4
mkdir -p docs/historias
claude
```

## Conceptos clave

| Concepto | En una línea |
|---|---|
| Historia de usuario | Como \<usuario\> quiero \<acción\> para \<beneficio\>. Una acción, no "gestionar" |
| INVEST | Independiente, negociable, valiosa, estimable, pequeña y verificable |
| Gherkin | Dado / Cuando / Entonces: se lee como texto y se prueba como código |
| Escenario de regresión | Algo que hoy funciona y debe seguir funcionando después del cambio |
| Trazabilidad | De cada épica a sus historias y a las reglas que aplican |
| Datos concretos | Fechas, horas y nombres; nunca "un valor válido" |

---

## Paso a paso

### Paso 1 · Partir las épicas en historias (25 min)

```text
Lee docs/prd.md. Por cada Must del ciclo crea historias en docs/historias/HU-<EPICA>-NN-<slug>.md con:
- Título y "Como … quiero … para …"
- Épica de origen y reglas que aplica (BR-xx)
- Estado: nueva o cambia una capacidad existente (cuál)
- Dependencias con otras historias
Revisa cada una con INVEST y dime cuál no lo cumple y por qué.
```

✅ Ninguna historia dice "gestionar": cada una es una acción.

### Paso 2 · Criterios en Gherkin (30 min)

```text
Agrega a cada historia "Criterios de aceptación" con escenarios en un bloque ```gherkin:
- al menos un escenario feliz y uno de error, con datos concretos y mensajes de error exactos
- al menos un escenario de REGRESIÓN, tomado de una prueba existente de tests/, que debe seguir pasando
Cita la prueba de origen de cada escenario de regresión.
```

Ejemplo para la épica de ejemplo TUR-18 (bloquear días y pausas):

```gherkin
Escenario: Día bloqueado para todo el negocio
  Dado que el 24 de diciembre está bloqueado de 09:00 a 18:00 por "Festivo"
  Cuando Ana consulta los horarios libres de "Corte" el 24 de diciembre
  Entonces no hay horarios disponibles

Escenario: Pausa de almuerzo de una empleada
  Dado que Sofía tiene una pausa el 7 de diciembre de 12:00 a 13:00
  Cuando Ana intenta reservar "Corte" con Sofía el 7 de diciembre a las 12:15
  Entonces la reserva se rechaza con "Ese horario está bloqueado"

Escenario: Regresión · un cruce sigue rechazándose
  Dado que Laura tiene una cita el 7 de diciembre de 10:00 a 10:30
  Cuando Luis intenta reservar con Laura a las 10:15
  Entonces la reserva se rechaza con "Ese horario ya está ocupado"
```

### Paso 3 · Trazabilidad (15 min)

```text
Crea docs/historias/README.md con una tabla: épica · historia · reglas · escenarios (felices, error, regresión) · orden.
Señala cualquier Must del PRD que no tenga historia.
```

✅ Todos los Must tienen al menos una historia, y todas las historias tienen regresión.

---

## Verificación

```bash
ls docs/historias
grep -L "Escenario" docs/historias/HU-*.md          # no debe listar nada
grep -c "Regresión" docs/historias/HU-*.md
```

**Hecho cuando:**

- [ ] Cada Must del PRD tiene al menos una historia en `docs/historias/`.
- [ ] Cada historia tiene escenarios feliz, de error y de regresión, con datos concretos.
- [ ] `docs/historias/README.md` traza épica → historia → reglas.

## Cierre

```bash
git add docs/historias
git commit -m "docs: historias con Gherkin y escenarios de regresión"
git push -u origin HEAD
gh pr create --base main --fill
```

## Problemas comunes

| Síntoma | Solución |
|---|---|
| Escenarios vagos ("un horario válido") | Exige valores concretos: serán los datos de las pruebas en la etapa 6 |
| La regresión repite el escenario feliz | La regresión sale de una prueba que ya existe en `tests/`, no de la historia nueva |
| Historias que dependen todas entre sí | Pide al agente que las reordene para que la primera entregue valor sola |

## Conexión con lo siguiente

En la **etapa 5** la primera historia se convierte en spec con análisis de impacto sobre el código.
