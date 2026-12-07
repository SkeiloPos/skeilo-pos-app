# HU-001: Checklist de primeros pasos en el dashboard del admin

**Historia:** Como Marcela (dueña de una heladería que acaba de dar de alta su negocio), quiero ver un checklist de primeros pasos en mi dashboard (configurar negocio, menú, mesas, usuarios), para saber exactamente qué me falta por configurar sin tener que adivinarlo ni pedir ayuda a soporte.

## Prioridad y dependencias

- **Prioridad:** P1 (Must).
- **Dependencias:** ninguna hacia atrás. **HU-002 (tour guiado) depende de esta historia**: el tour recorre este checklist, así que no puede construirse antes.

## Notas

- Reusar el patrón técnico de modal/panel montado una vez en `dashboard-layout.component.ts`, como hace `platform-acceptance-modal.component.ts` (FR-019) — pero **sin bloquear** el dashboard: a diferencia del modal de aceptación de términos, el admin debe poder cerrar el checklist y seguir operando.
- El checklist no debe mostrarse a Super Admin, siguiendo el mismo criterio que ya aplica `platform-acceptance-modal.component.ts` (solo usuarios de tenant).
- **Pendiente de confirmar (no verificado en el código actual):** qué fuente de datos indica si el tenant ya tiene negocio/menú/mesas/usuarios configurados. No se encontró un endpoint de "estado de configuración" en esta auditoría — hay que definirlo en la spec de `specs/` antes de implementar, o derivarlo client-side consultando los servicios existentes (`tenant`, `products`, `tables`, `users`).

## Criterios de aceptación

> ⚠️ **Hallazgo de revisión crítica, no resuelto:** el escenario feliz asume que existe un servicio que indica el estado de configuración del tenant. Como dice la nota anterior, ese endpoint **no está confirmado** en el código actual. Este criterio no se puede verificar (ni escribir el test) hasta que esa fuente de datos se defina en `specs/`. No implementar esta historia sin resolver antes ese punto.

```gherkin
Escenario: Flujo feliz — tenant nuevo sin configurar
  Dado que la heladería "Gelato Luna" se dio de alta el 01/12/2026 y no tiene negocio, menú, mesas ni usuarios adicionales configurados
  Cuando Marcela inicia sesión por primera vez y entra al dashboard
  Entonces ve un checklist con 4 pasos pendientes: "Datos del negocio", "Menú", "Mesas" y "Usuarios"

Escenario: Caso de error — falla el servicio de estado de configuración
  Dado que el servicio que calcula el estado de configuración del tenant responde con error 500
  Cuando Marcela entra al dashboard
  Entonces el checklist no se muestra y el resto del dashboard carga con normalidad, sin bloquear a Marcela
```
