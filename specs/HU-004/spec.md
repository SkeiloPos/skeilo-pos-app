# Spec: HU-004 — Centralizar y pulir los mensajes de error de login, caja y pedidos

> ✅ **Gate de test de caracterización:** confirmado corriendo la suite real. `table.service.spec.ts` y `dining-session.service.spec.ts` (servicios base de caja/pedidos) **pasan sin fallos**. `pos-terminal.store.spec.ts` tiene **1 de 246 fallando** (caso ajeno a `extractError`: `saveOrder()` con líneas hermanas), que conviene arreglar antes de tocar ese archivo por ser el de mayor riesgo del repo, pero no bloquea escribir esta spec.

## 1. Contexto

Los mensajes de error de caja y pedidos están duplicados en decenas de archivos, cada uno con su propio `extractError` casi idéntico. Esta historia extrae esa lógica a un servicio compartido y completa los mensajes de fallback faltantes, **sin tocar login** (ya resuelto a propósito por una decisión de seguridad) ni los módulos fuera de caja/pedidos.

## 2. Criterios de aceptación

```gherkin
Escenario: Flujo feliz — credenciales incorrectas en login (comportamiento ya existente, se preserva)
  Dado que Marcela intenta iniciar sesión con el correo "marcela@gelatoluna.com" y una contraseña incorrecta
  Cuando envía el formulario de login
  Entonces ve el mensaje "Credenciales inválidas" (no revela si el correo existe), igual que hoy

Escenario: Caso de error — falla el cobro de un saldo pendiente por caída de red
  Dado que Tomás intenta cobrar un saldo pendiente de $25.000 de la mesa 5 y la petición al backend no responde (timeout)
  Cuando hace clic en "Cobrar"
  Entonces se rechaza con el mensaje "No se pudo cobrar el saldo pendiente. Verifica tu conexión e intenta de nuevo."
```

## 3. Reglas de negocio

- **R1.** El servicio compartido de errores (`error-message.service.ts` o nombre equivalente a confirmar) implementa exactamente la lógica ya duplicada hoy (confirmada en código, idéntica en `auth.service.ts:287-305`, `dining-session.service.ts:367-382` y otros): si el error HTTP trae `detail` como string, se devuelve tal cual; si `detail` es un arreglo (422 de FastAPI), se devuelve el `msg` del primer elemento; si `detail` es un objeto con `error` (bloqueo por ítems sin terminar), se devuelve ese campo; si no hay nada reconocible, se devuelve el mensaje de fallback de cada llamada.
- **R2.** `loginError()` de `auth.service.ts` **no se migra** al servicio compartido ni se modifica: colapsa 401 y 403 en "Credenciales inválidas" a propósito, para no revelar si un correo existe (decisión de seguridad, spec 095 FR-012/SC-003). Extraer esto al servicio genérico reabriría esa decisión sin que nadie la haya pedido.
- **R3.** El alcance de la migración son los archivos de **caja y pedidos** (`modules/cash-register`, `modules/tables`: `pos-terminal.store.ts`, `table.service.ts`, `dining-session.service.ts` y los componentes que llaman a su `extractError`), no los ~40 archivos restantes del patrón en otros módulos (inventario, productos, super-admin, etc.) — fuera de esta iteración.
- **R4 (hallazgo real, a resolver).** El mensaje de fallback que usa hoy `pos-terminal.store.ts` al fallar `settleComplementaryPayment` (confirmado en código, `pos-terminal.store.ts:3220`) es **"No se pudo cobrar el saldo pendiente."**, sin la frase "Verifica tu conexión e intenta de nuevo." que pide el criterio de aceptación de esta historia. Esta spec documenta el mensaje **deseado** (el del Gherkin); completar ese fallback es parte del trabajo de esta historia, no un comportamiento ya cumplido.

## 4. Contrato

**Firma del servicio compartido (basada en las 2+ variantes reales ya existentes):**

```
extractError(err: unknown, fallback: string): string
```

- **Entrada:** `err` (típicamente `HttpErrorResponse`, puede ser cualquier error no-HTTP), `fallback` (mensaje por defecto, distinto para cada acción — ej. `'No se pudo cobrar el saldo pendiente. Verifica tu conexión e intenta de nuevo.'`).
- **Salida:**
  1. Si `err` es `HttpErrorResponse` y `err.error.detail` es `string` → se devuelve ese `detail` literal.
  2. Si `err.error.detail` es un arreglo no vacío (422 FastAPI) → se devuelve `detail[0].msg`, o `fallback` si ese campo no existe.
  3. Si `err.error.detail` es un objeto con `error` (bloqueo de negocio, ej. ítems sin terminar) → se devuelve `detail.error`, o `fallback` si no existe.
  4. Si no hay `detail` reconocible → se devuelve `err.error.message`, o `fallback` si tampoco existe.
  5. Si `err` no es `HttpErrorResponse` (ej. error de red/timeout sin respuesta del servidor) → se devuelve `fallback` directamente.
- **Mensajes de fallback exactos a definir/confirmar por acción** (uno de ellos ya fijado por el Gherkin): cobrar saldo pendiente → `"No se pudo cobrar el saldo pendiente. Verifica tu conexión e intenta de nuevo."` (reemplaza el actual `"No se pudo cobrar el saldo pendiente."`, ver R4). El resto de mensajes de fallback de caja/pedidos que no estén ya definidos en el código actual quedan en Q2.

## 5. Fuera de alcance

- `loginError()` y cualquier cambio al mensaje "Credenciales inválidas" (R2).
- Los ~40 archivos del patrón `extractError` fuera de caja y pedidos (R3).
- El único test fallando de `pos-terminal.store.spec.ts` ajeno a este cambio (`saveOrder()` con líneas hermanas) — se recomienda arreglarlo antes de tocar ese archivo, pero no es parte de esta historia.

## 6. Preguntas abiertas

- **Q1.** Nombre y ubicación exactos del servicio compartido (`core/services/error-message.service.ts` es la sugerencia de la propia historia, no una decisión confirmada).
- **Q2.** Lista completa de mensajes de fallback de caja y pedidos que hoy no tienen uno definido (la historia dice que faltan "casos de login, caja y pedidos sin mensaje de fallback" pero no los enumera) — hay que auditar `pos-terminal.store.ts`, `table.service.ts` y `dining-session.service.ts` llamada por llamada para completar esta lista antes de implementar.
- **Q3.** ¿El servicio compartido debe exponerse como método de instancia (como hoy, `this.api.extractError(...)`) o como función pura/inyectable independiente de cada servicio? Afecta cómo se migran las llamadas existentes.
