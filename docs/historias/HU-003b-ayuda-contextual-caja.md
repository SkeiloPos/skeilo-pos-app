# HU-003b: Ayuda contextual en las pantallas de caja

**Historia:** Como Tomás (cajero), quiero poder abrir ayuda contextual con un ícono "?" en las pantallas de apertura, arqueo y cierre de caja, para resolver mis dudas durante el turno sin interrumpir a un compañero ni perder tiempo de servicio.

## Prioridad y dependencias

- **Prioridad:** P1 (Must), con una dependencia técnica previa obligatoria.
- **Dependencias:** ninguna con otras historias de esta iteración, pero **requiere crear primero un test de caracterización** de las pantallas de caja antes de tocarlas (regla de `CLAUDE.md`). Puede construirse en paralelo a HU-003a (son superficies distintas del código).

## Notas

- Pantallas afectadas: `cash-open.component.ts` y `cash-arqueo-modal.component.ts`, en `modules/cash-register`. Ambas tienen hoy specs fallando (`cash-open.component.spec.ts`, `cash-arqueo-modal.component.spec.ts` — auditoría §3), lo que indica que su comportamiento de validación de saldo y estimación de diferencias ya no coincide con el código actual — motivo extra para fijar su comportamiento con un test de caracterización antes de agregar la ayuda contextual.
- `modules/cash-register` maneja directamente el dinero del negocio (auditoría §6) — cualquier cambio en estas pantallas debe evitar tocar la lógica de apertura/arqueo, solo agregar la capa de ayuda.
- Reusar el mismo patrón de tooltip con `position: fixed` de `tenant-sidebar.component.ts` (FR-007) usado en HU-003a, para mantener consistencia visual y no duplicar el mecanismo.
- **Hallazgo de revisión crítica — mismo criterio que HU-003a:** el texto de ayuda se asume estático (no viene de una API), por la misma razón: no hay evidencia de que deba cambiar con frecuencia ni justificación para una petición de red.
- **Definition of Done explícito:** esta historia no se da por iniciada hasta que exista y pase el test de caracterización de `cash-open.component.spec.ts` y `cash-arqueo-modal.component.spec.ts` (hoy fallando — auditoría §3), y hasta confirmar que esos tests reflejan el comportamiento real actual de validación de saldo.

## Criterios de aceptación

```gherkin
Escenario: Flujo feliz — Tomás consulta la ayuda de "Fondo inicial"
  Dado que Tomás está abriendo el turno de caja del 07/12/2026 a las 08:00
  Cuando hace clic en el ícono "?" junto al campo "Fondo inicial (base de efectivo)"
  Entonces ve una explicación de que debe ingresar el efectivo físico con el que arranca la caja, sin que esto envíe el formulario de apertura

Escenario: Caso de error — el ícono de ayuda no tiene contenido configurado para ese campo
  Dado que se agrega un nuevo campo al modal de arqueo sin registrar su texto de ayuda
  Cuando Tomás hace clic en el ícono "?" de ese campo
  Entonces no se muestra un tooltip vacío: el ícono de ayuda no se renderiza para ese campo
```
