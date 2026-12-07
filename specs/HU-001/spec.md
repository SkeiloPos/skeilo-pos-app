# Spec: HU-001 — Checklist de primeros pasos en el dashboard del admin

## 1. Contexto

Marcela tarda ~2 semanas en dominar SkeiloPOS porque no sabe qué le falta configurar tras darse de alta (PRD §2, §4). Esta historia agrega un checklist visible en el dashboard del admin que lista los pasos pendientes (negocio, menú, mesas, usuarios), sin bloquear el resto de la pantalla. Es la base de HU-002 (tour guiado), que recorre este mismo checklist.

## 2. Criterios de aceptación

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

## 3. Reglas de negocio

- **R1.** El checklist solo se muestra a usuarios de tenant (admin), nunca a Super Admin — mismo criterio que ya aplica `platform-acceptance-modal.component.ts` para el modal de aceptación de términos (ver Contrato, patrón de referencia).
- **R2.** El checklist nunca bloquea el dashboard: a diferencia de `platform-acceptance-modal.component.ts` (que sí bloquea hasta aceptar), el admin debe poder cerrarlo y seguir operando aunque queden pasos pendientes.
- **R3.** El checklist tiene exactamente 4 pasos posibles: "Datos del negocio", "Menú", "Mesas", "Usuarios". Un paso se considera pendiente o completo según el estado real de esa área del tenant (fuente de datos sin confirmar — ver Pregunta abierta Q1).
- **R4.** Si el cálculo del estado de configuración falla, el checklist se oculta por completo (no se muestra en estado de error ni parcial) y el resto del dashboard sigue funcionando con normalidad.

## 4. Contrato

**Patrón técnico de referencia (confirmado en código):** `platform-acceptance-modal.component.ts`, montado una vez en `dashboard-layout.component.ts` (línea 94, `<app-platform-acceptance-modal />`). Expone `pendientes()` y `error()` desde su servicio (`PlatformAcceptanceService`) y renderiza condicionalmente con `@if`. El checklist de HU-001 debe seguir el mismo patrón de montaje único en `dashboard-layout.component.ts`, pero sin el bloqueo modal (R2).

- **Entrada:** ninguna acción del usuario dispara el checklist; se calcula al cargar el dashboard, a partir del estado de configuración del tenant actual (usuario autenticado, vía sesión existente en `AuthService`).
- **Salida (éxito):** lista de 0 a 4 pasos pendientes, cada uno con su etiqueta exacta ("Datos del negocio", "Menú", "Mesas", "Usuarios") y su estado (pendiente/completo).
- **Salida (error):** el checklist no se renderiza (ningún mensaje de error visible al admin); el resto del dashboard no se ve afectado. No hay mensaje de error de usuario definido para este caso porque el criterio de aceptación pide "no bloquear", no "mostrar un error" — **no inventar un texto de error que la historia no pide.**

## 5. Fuera de alcance

- El tour guiado que recorre este checklist (HU-002, historia separada).
- El dashboard de "% completado" (PRD §5, ítem 5, Should — iteración futura).
- Definir o construir el endpoint de estado de configuración del tenant (ver Q1): esta spec no puede fijar su contrato porque no se confirmó que exista.

## 6. Preguntas abiertas

- **Q1 (bloqueante).** No existe hoy, confirmado en el código, ningún endpoint de "estado de configuración del tenant". La HU-001 original ya lo marca como hallazgo no resuelto. Dos caminos posibles, a decidir antes de implementar: (a) un endpoint nuevo en el backend que agregue el estado de negocio/menú/mesas/usuarios, o (b) calcularlo en el cliente consultando los servicios existentes (`tenant`, `products`, `tables`, `users`) por separado. Esta decisión cambia el Contrato de la sección 4 (una sola llamada vs. varias) y el Escenario de error (qué significa "falla el servicio" si son 4 llamadas independientes).
- **Q2.** No existe un test de caracterización para `platform-acceptance-modal.component.ts` (el patrón que esta historia va a imitar) — hoy no tiene ningún `.spec.ts`. Antes de construir el checklist sobre ese patrón, conviene escribir ese test de caracterización (regla de `CLAUDE.md`), para no copiar un comportamiento no verificado.
- **Q3.** ¿Qué significa "completo" para cada paso? Por ejemplo, ¿"Menú" se marca completo con 1 producto creado, o requiere al menos una categoría y un producto con precio? No está definido en el PRD ni en la historia.
