# Spec: HU-003b — Ayuda contextual en las pantallas de caja

> ⚠️ **Bloqueo de proceso, no de esta spec:** el Definition of Done explícito de HU-003b exige que `cash-open.component.spec.ts` y `cash-arqueo-modal.component.spec.ts` existan y pasen, y que reflejen el comportamiento real de validación de saldo, antes de empezar. Verificado ahora mismo: `cash-open.component.spec.ts` tiene **1 de 3 tests fallando** (el caso "render inicial con una caja seleccionada, sin tocar el saldo → mensaje visible y botón deshabilitado") y `cash-arqueo-modal.component.spec.ts` tiene **1 de 12 fallando** (el caso del rótulo "(estimado)" en total y diferencia). El volumen es chico en ambos casos — candidatos razonables para arreglar puntualmente, no para reescribir — pero sigue siendo un gate pendiente (ver Q1).

## 1. Contexto

Tomás (cajero) necesita resolver dudas en apertura, arqueo y cierre de caja sin interrumpir a un compañero. Esta historia agrega íconos "?" con tooltips de ayuda en esas pantallas, sin tocar la lógica de validación de saldo ni de cálculo de diferencias, que es dinero real del negocio.

## 2. Criterios de aceptación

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

## 3. Reglas de negocio

- **R1.** El texto de ayuda es contenido estático (mismo criterio que HU-003a): no viene de una API.
- **R2.** Abrir el tooltip de ayuda **nunca** envía el formulario de apertura ni modifica ningún monto, campo o estado de la caja.
- **R3.** Si un campo no tiene texto de ayuda registrado, su ícono "?" no se renderiza (igual que R3 de HU-003a).
- **R4.** El mecanismo de tooltip reusa el patrón `position: fixed` de `tenant-sidebar.component.ts`, el mismo de HU-003a, para no duplicar el mecanismo.
- **R5 (comportamiento actual confirmado, no se toca).** En `cash-open.component.ts`: el botón "Abrir caja y comenzar turno" se deshabilita (`store.aperturaDisabled()`) mientras el saldo inicial sea inválido, y se muestra el texto exacto **"El saldo inicial debe ser mayor a cero para abrir la caja"** cuando el campo fue tocado (`amountTouched`) y el valor es `<= 0`. Esta historia no debe alterar esa validación.
- **R6 (comportamiento actual confirmado, no se toca).** En `cash-arqueo-modal.component.ts`, el total contado y la diferencia se rotulan explícitamente como **"Total contado (estimado)"** y **"Diferencia (estimado)"**, con el texto "El servidor calcula el total y la diferencia oficiales al cierre…". Esta historia no debe cambiar ese rotulado ni el cálculo.

## 4. Contrato

- **Entrada:** clic del usuario en un ícono "?" asociado a un campo de las pantallas de apertura/arqueo/cierre de caja. No depende del estado de la caja, el monto ingresado ni el turno.
- **Salida (éxito):** tooltip visible con el texto de ayuda estático de ese campo, sin efectos secundarios sobre el formulario (R2).
- **Salida (ausencia de contenido):** ningún ícono "?" se renderiza para ese campo. No hay mensaje de error.
- **Alcance de pantallas:** `cash-open.component.ts` y `cash-arqueo-modal.component.ts` (`modules/cash-register`), confirmado en el código real. El Gherkin menciona también "cierre de caja" en la Historia, pero solo arqueo y apertura están confirmados como componentes existentes — ver Q2.

## 5. Fuera de alcance

- Cualquier cambio a la validación de saldo inicial (R5) o al cálculo/rotulado de total y diferencia estimados (R6).
- Ayuda contextual en pedido (HU-003a, historia separada).
- Un mecanismo de contenido de ayuda vía API (R1 lo descarta).

## 6. Preguntas abiertas

- **Q1 (bloqueante, Definition of Done).** Confirmar, para cada uno de los 2 tests fallando, si el fallo es un spec desactualizado (el componente cambió y el test no) o un bug real en la validación de saldo/estimación de diferencia, y arreglar/actualizar el test en consecuencia antes de tocar estas pantallas.
- **Q2.** La Historia menciona "cierre de caja" pero solo se confirmaron `cash-open.component.ts` (apertura) y `cash-arqueo-modal.component.ts` (arqueo) en el código. Falta confirmar cuál es el componente real de "cierre" (si es distinto de arqueo) para incluirlo en el alcance.
- **Q3.** Lista completa de campos que necesitan ícono de ayuda más allá del ejemplo "Fondo inicial" del Gherkin — pendiente de que producto la liste.
