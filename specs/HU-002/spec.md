# Spec: HU-002 — Tour guiado interactivo en el primer login del admin

## 1. Contexto

Una vez que existe el checklist de HU-001, Marcela todavía puede no entender qué significa cada paso. Esta historia agrega un tour interactivo que la guía una sola vez, en su primer login real, resaltando los pasos del checklist. Depende de HU-001 (recorre ese mismo checklist) y debe evitar acoplarse al flujo de cambio de contraseña obligatorio, que es zona frágil hoy.

## 2. Criterios de aceptación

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

## 3. Reglas de negocio

- **R1.** El tour se dispara una sola vez: solo cuando `has_seen_onboarding_tour = false` (o equivalente). No se repite en cada visita al dashboard.
- **R2.** El tour recorre los mismos 4 pasos del checklist de HU-001, en el mismo orden: "Datos del negocio", "Menú", "Mesas", "Usuarios".
- **R3.** El tour es independiente del flujo de cambio de contraseña obligatorio (`mustChangePassword`, `auth.service.ts`). No debe leer, escribir ni esperar a esa bandera — usa su propia bandera (`has_seen_onboarding_tour` u otro nombre a confirmar, ver Q1).
- **R4.** Si falla el guardado del progreso al cerrar el tour, la bandera no queda marcada como vista: el tour vuelve a aparecer en el siguiente login (reintento implícito por reaparición, no hay botón de "reintentar" explícito en el criterio de aceptación).

## 4. Contrato

- **Entrada:** ninguna acción explícita dispara el inicio del tour; se evalúa `has_seen_onboarding_tour` al cargar el dashboard (igual momento que el checklist de HU-001). El cierre del tour (botón "Cerrar" o completar el último paso) dispara una petición para persistir `has_seen_onboarding_tour = true`.
- **Salida (éxito del guardado):** la bandera queda en `true`; el tour no vuelve a mostrarse en logins futuros.
- **Salida (error del guardado):** mensaje exacto **"No pudimos guardar tu progreso. Intenta de nuevo."**; la bandera permanece en `false` (no se asume optimista); el tour reaparece en el siguiente login.
- **No se toca** `AuthService.login()`, `changePassword()` ni ningún método de `auth.service.ts` (confirmado en código: `mustChangePassword` se maneja ahí, ver `auth.service.ts:125`, `:268`) — la bandera del tour vive en un mecanismo separado (Q1).

## 5. Fuera de alcance

- El checklist mismo (HU-001, ya construido como prerrequisito).
- Cualquier cambio a `auth.service.ts`, guards de ruta o al flujo de `mustChangePassword` (R3). Si en el futuro se decide disparar el tour desde ahí, hay que crear primero un test de caracterización de ese flujo (regla de `CLAUDE.md`) — no está en el alcance de esta historia.

## 6. Preguntas abiertas

- **Q1 (bloqueante).** No se confirmó que exista un campo o endpoint de backend para `has_seen_onboarding_tour`. Alternativa viable: persistirlo en `localStorage` del navegador en vez de una petición al backend. Si se opta por `localStorage`, el escenario de error de "falla el guardado por red" **no aplicaría** (no hay petición que pueda fallar) y habría que reescribir ese criterio de aceptación junto con el PRD/historia antes de implementar.
- **Q2.** Hoy `auth.service.spec.ts` tiene 1 test fallando (`AuthService.login > clears mustChangePassword after a successful password change`, verificado corriendo la suite). Esta historia no toca ese archivo (R3), así que no es bloqueante para HU-002, pero queda registrado: si cualquier cambio futuro del tour necesita tocar `auth.service.ts`, ese test debe arreglarse primero.
- **Q3.** ¿Qué pasa si Marcela recarga la página a mitad del tour (ej. en el paso 2)? ¿Retoma en el paso 2 o reinicia en el paso 1? No está definido en el criterio de aceptación.
