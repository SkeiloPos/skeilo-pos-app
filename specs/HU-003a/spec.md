# Spec: HU-003a — Ayuda contextual en la pantalla de toma de pedido

> ⚠️ **Bloqueo de proceso, no de esta spec:** la propia HU-003a fija como Definition of Done explícito que esta historia "no se da por iniciada hasta que exista y pase el test de caracterización" de `pos-order-panel.component.spec.ts` y `manual-order-page.component.spec.ts`. Verificado ahora mismo corriendo la suite real: `pos-order-panel.component.spec.ts` tiene **8 de 54 tests fallando**, y `manual-order-page.component.spec.ts` tiene **54 de 85 fallando (63.5%)**. Esta spec documenta el comportamiento deseado de la ayuda contextual, pero **no se debe empezar a implementar código sobre `modules/tables` hasta resolver ese gate** (ver Pregunta abierta Q1).

## 1. Contexto

Tomás (mesero) no tiene forma de resolver dudas durante el turno sin interrumpir a un compañero. Esta historia agrega íconos "?" con tooltips de ayuda en la pantalla de toma de pedido, reusando el patrón de tooltip `position: fixed` ya probado en `tenant-sidebar.component.ts`, sin modificar la lógica de negocio del pedido.

## 2. Criterios de aceptación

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

## 3. Reglas de negocio

- **R1.** El texto de ayuda es contenido estático, empaquetado con el frontend (no viene de una API) — decisión ya tomada por la propia historia por defecto, al no haber evidencia de que deba cambiar con frecuencia.
- **R2.** Abrir el tooltip de ayuda **nunca** modifica el pedido en curso ni dispara ninguna petición al backend.
- **R3.** Si un botón no tiene texto de ayuda registrado, el ícono "?" de ese botón no se renderiza (en vez de renderizarse y mostrar un tooltip vacío al hacer clic).
- **R4.** El mecanismo de tooltip reusa el patrón `position: fixed` de `tenant-sidebar.component.ts` (no uno nuevo), para no reintroducir el problema ya resuelto de recorte dentro de contenedores con `overflow-y: auto`.

## 4. Contrato

- **Entrada:** clic del usuario en un ícono "?" asociado a un control del panel de pedido (ej. botón "Dividir cuenta"). No recibe parámetros de negocio (no depende del estado del pedido, la mesa o el usuario).
- **Salida (éxito):** tooltip visible con el texto de ayuda estático de ese control, posicionado con `position: fixed` para no recortarse.
- **Salida (ausencia de contenido):** ningún ícono "?" se renderiza para ese control. No hay mensaje de error (no es un error de red ni de validación, es una omisión de configuración de contenido).
- **Alcance de pantallas:** `pos-order-panel.component.ts` y `manual-order-page.component.ts` (`modules/tables`), confirmado en el código real.

## 5. Fuera de alcance

- Cualquier cambio a la lógica de negocio de `pos-order-panel.component.ts`, `manual-order-page.component.ts` o `pos-terminal.store.ts` (cantidades, promociones, cálculo de líneas, dividir cuenta real). Esta historia solo agrega una capa de ayuda visual.
- Ayuda contextual en caja (HU-003b, historia separada).
- Un mecanismo de contenido de ayuda vía API (R1 lo descarta para esta iteración).

## 6. Preguntas abiertas

- **Q1 (bloqueante, Definition of Done).** `pos-order-panel.component.spec.ts` (8/54 fallando) y sobre todo `manual-order-page.component.spec.ts` (54/85 fallando) no sirven hoy como test de caracterización confiable del comportamiento actual. Antes de tocar estas pantallas hay que, archivo por archivo y fallo por fallo, decidir si cada test fallando describe (a) un comportamiento que cambió legítimamente y el spec quedó desactualizado, o (b) un bug real — y solo entonces fijar el comportamiento actual verificado como test de caracterización. Esto es trabajo previo a esta spec, no parte de ella.
- **Q2.** La lista completa de botones/controles del panel de pedido que necesitan ícono de ayuda (más allá del ejemplo "Dividir cuenta" del Gherkin) no está definida en el PRD ni en la historia — queda pendiente de que producto la liste.
