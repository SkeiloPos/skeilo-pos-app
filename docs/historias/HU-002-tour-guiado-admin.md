# HU-002: Tour guiado interactivo en el primer login del admin

**Historia:** Como Marcela, quiero que un tour guiado interactivo me acompañe la primera vez que entro al dashboard, para entender cómo usar el checklist de primeros pasos sin necesitar ayuda externa.

## Prioridad y dependencias

- **Prioridad:** P2 (Must, pero depende de HU-001).
- **Dependencias:** **depende de HU-001** — el tour recorre y explica el checklist de primeros pasos; no tiene sentido construirlo antes de que el checklist exista.

## Notas

- Debe dispararse **una sola vez**, en el primer login real del admin, no en cada visita al dashboard.
- **No acoplarse** al flujo de cambio de contraseña obligatorio (`mustChangePassword` en `auth.service.ts`): aunque ambos son "cosas que pasan en el primer login", ese flujo vive en `core/auth`, zona frágil hoy (`auth.service.spec.ts` está fallando — auditoría §3). Usar una bandera independiente (p. ej. `has_seen_onboarding_tour` por usuario o tenant) para no tocar ese código.
- Si en algún punto se decide disparar el tour desde un guard de ruta o desde el propio login, crear primero un test de caracterización de ese flujo, según la regla de `CLAUDE.md` de no modificar código sin tests.
- **Hallazgo de revisión crítica:** igual que en HU-001, esta historia asume que `has_seen_onboarding_tour` se puede persistir vía una petición al backend, pero no se confirmó que exista ese campo o endpoint. Antes de implementar, confirmar en `specs/` dónde vive esa bandera (¿nueva columna en `users`/`tenants`, o basta con `localStorage` por ahora?). Si se opta por `localStorage`, el escenario de error de red de abajo no aplicaría y habría que reescribirlo.

## Criterios de aceptación

```gherkin
Escenario: Flujo feliz — primer login con checklist visible
  Dado que Marcela nunca ha visto el tour (has_seen_onboarding_tour = false) y el checklist de primeros pasos ya está en pantalla
  Cuando Marcela entra al dashboard por primera vez
  Entonces el tour inicia resaltando el paso "Datos del negocio" del checklist y muestra el botón "Siguiente"

Escenario: Caso de error — falla el guardado del progreso del tour
  Dado que Marcela está en el paso 3 de 4 del tour y hace clic en "Cerrar"
  Cuando la petición para guardar has_seen_onboarding_tour = true responde con error de red
  Entonces se rechaza con el mensaje "No pudimos guardar tu progreso. Intenta de nuevo." y el tour vuelve a aparecer en el siguiente login
```
