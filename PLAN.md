# PLAN.md · Ciclo brownfield

Siete etapas, de leer el código a desplegar un cambio. Cada una deja un entregable que es la entrada de la siguiente:

```
Etapa 1              Etapa 2           Etapa 3        Etapa 4              Etapa 5                Etapa 6              Etapa 7
estado actual    →   mis épicas    →   PRD        →   historias +      →   spec + impacto     →   harness + TDD    →   API tests, CI,
+ arquitectura       + análisis        as-is/to-be    Gherkin con          + dominio + C4         sin romper la        revisión IA,
  as-is + ADR          de impacto      + reglas       regresión            to-be + ADR            red de seguridad     Docker, seguridad
```

## Tiempos

| Etapa | Duración | Cambia código |
|---|---|---|
| 1 · Ingeniería inversa | 2 h | No |
| 2 · Mis épicas de Jira | 1 h 30 | No |
| 3 · PRD | 1 h 30 | No |
| 4 · Historias y Gherkin | 1 h 30 | No |
| 5 · Spec y arquitectura | 2 h | No |
| 6 · Construcción con TDD | 2 h 30 | Sí |
| 7 · Calidad y despliegue | 2 h | Sí (pruebas, CI, Docker) |

Total: unas 13 horas. Para usarlo dentro de la cohorte, las etapas 1 a 4 caben en una sesión larga o en la clase 3 más su laboratorio, y desde la 5 siguen el ritmo de las clases 4 a 7.

## Diferencias con el camino desde cero (greenfield)

| Desde cero (cohorte) | Proyecto existente (este repo) |
|---|---|
| Ficha de la idea | Ingeniería inversa: estado actual con evidencia |
| Backlog que inventas | Tus épicas reales de Jira, solo lectura |
| PRD de un producto nuevo | PRD que separa existe / cambia / nueva |
| Escenarios feliz y de error | Más escenarios de **regresión** |
| Spec | Spec con **análisis de impacto** |
| Esqueleto nuevo | Código existente con red de seguridad |

## Ejemplo de referencia

Con las épicas de ejemplo, el camino recomendado es **TUR-18 · Bloquear días y pausas**: cambia una regla que ya existe (horario libre), tiene pruebas existentes en riesgo y obliga a decidir compatibilidad de la configuración.
