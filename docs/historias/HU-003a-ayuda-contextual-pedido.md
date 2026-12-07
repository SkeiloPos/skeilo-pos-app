# HU-003a: Ayuda contextual en la pantalla de toma de pedido

**Historia:** Como Tomás (mesero), quiero poder abrir ayuda contextual con un ícono "?" en la pantalla de toma de pedido, para resolver mis dudas durante el turno sin interrumpir a un compañero ni perder tiempo de servicio.

## Prioridad y dependencias

- **Prioridad:** P1 (Must), con una dependencia técnica previa obligatoria.
- **Dependencias:** ninguna con otras historias de esta iteración, pero **requiere crear primero un test de caracterización** de la pantalla de toma de pedido antes de tocarla (regla de `CLAUDE.md`).

## Notas

- Pantallas afectadas: `pos-order-panel.component.ts` y `manual-order-page.component.ts`, dentro de `modules/tables`. Ambas tienen hoy specs fallando (`pos-order-panel.component.spec.ts`, `manual-order-page.component.spec.ts` — auditoría §3), así que el test de caracterización va primero.
- `modules/tables` es el módulo más grande y frágil del repo (43 041 líneas, `pos-terminal.store.ts` con 3 970 líneas y 70 de 82 tests fallando hoy en todo el proyecto — auditoría §5). Cualquier cambio aquí es de alto riesgo de regresión.
- Reusar el patrón de tooltip con `position: fixed` ya implementado en `tenant-sidebar.component.ts` (FR-007, research.md R7): ese componente ya resolvió el problema de que un tooltip `absolute` queda recortado dentro de un contenedor con `overflow-y: auto`, que es justamente el caso del panel de pedido.
- **Hallazgo de revisión crítica:** ni el PRD ni esta historia definen si el texto de ayuda es contenido estático (empaquetado con el frontend) o se obtiene de una API. Si es estático, el escenario de error de abajo ("falla la petición") es imposible de implementar o probar, porque no hay ninguna petición que pueda fallar. **Decisión por defecto, salvo que se diga lo contrario:** el texto de ayuda es estático (vive en el propio componente o en un JSON empaquetado), así se evita una dependencia de red innecesaria para algo que no cambia seguido. El escenario de error se reescribe abajo para ese caso.
- **Definition of Done explícito:** esta historia no se da por iniciada hasta que exista y pase el test de caracterización de `pos-order-panel.component.spec.ts` y `manual-order-page.component.spec.ts` (hoy fallando — auditoría §3).

## Criterios de aceptación

```gherkin
Escenario: Flujo feliz — Tomás consulta la ayuda de "Dividir cuenta"
  Dado que Tomás tiene abierta la mesa 5 con un pedido de 3 ítems en el panel de toma de pedido
  Cuando hace clic en el ícono "?" junto al botón "Dividir cuenta"
  Entonces se despliega un tooltip explicando que puede repartir los ítems del pedido entre varios comensales, sin modificar el pedido en curso

Escenario: Caso de error — el ícono de ayuda no tiene contenido configurado para ese botón
  Dado que se agrega un nuevo botón al panel de pedido sin registrar su texto de ayuda
  Cuando Tomás hace clic en el ícono "?" de ese botón
  Entonces no se muestra un tooltip vacío: el ícono de ayuda no se renderiza para ese botón
```
