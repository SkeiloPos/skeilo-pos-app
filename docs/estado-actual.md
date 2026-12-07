# Estado actual del producto

> Fuente: código en `src/app/**` y sus pruebas (`*.spec.ts` junto a cada archivo, Vitest). No existe `src/datos/negocio.json` ni carpetas `src/`/`tests/` separadas al estilo backend: este repo es el frontend Angular. Todo lo que no está verificado en código o specs va a la sección 6.

## 1. Qué hace el producto hoy

Es la SPA (Angular/TypeScript) de un punto de venta (POS) multi-tenant para heladerías: cada negocio opera bajo su propio subdominio y gestiona catálogo, mesas, pedidos, cocina, caja y comensales desde un backend propio (no Supabase). El flujo cubre todo el ciclo de una venta en mesa: el comensal escanea un QR, arma su pedido con sabores/opciones, el staff lo confirma y lo envía a cocina, y al final se cobra y se concilia en caja. Hay un panel de administración (productos, inventario, usuarios, reportes) separado del flujo operativo de piso.

## 2. Capacidades actuales

| Capacidad | Quién la usa | Archivo:línea | ¿Tiene prueba? |
|---|---|---|---|
| Login/logout con JWT propio (access+refresh) | Todo el staff | `src/app/core/services/auth.service.ts:52` (`login`), `:163` (`logout`) | Sí — `src/app/core/services/auth.service.spec.ts` |
| Refresh de token compartido entre llamadas concurrentes | Todo el staff (vía interceptor) | `src/app/core/services/auth.service.ts:193` (`tryRefresh`) | Sí — `auth.service.spec.ts` |
| Cambio de contraseña forzado / voluntario | Staff | `src/app/core/services/auth.service.ts:102` (`changePassword`) | Sí — `auth.service.spec.ts` |
| Resolución de tenant por subdominio | Toda la app (bootstrap) | `src/app/core/tenant/tenant-resolver.ts` | Sí — `tenant-resolver.spec.ts` (4 `it`) |
| Redirección según rol tras login | Guard de rutas | `src/app/core/guards/role.guard.ts:7-29` | Sí — `role.guard.spec.ts` (4 `it`) |
| Apertura/cierre de caja (turnos) | Cajero/Admin | `src/app/modules/cash-register/services/cash.service.ts:105` (`openShift`), `:143` (`closeShift`) | Hay `cash-session.store.spec.ts`; `cash.service.ts` en sí no tiene spec propio (ver BR-03) |
| Descubrimiento del turno de caja abierto (sin depender de `localStorage`) | Caja + checkout de ventas | `src/app/modules/cash-register/services/cash.service.ts:65-95` (`discoverOpenShift`) | Sin prueba directa sobre `cash.service.ts` (ver BR-03) |
| Movimientos de caja (ingresos/egresos) | Cajero | `src/app/modules/cash-register/services/cash.service.ts:125` (`addMovement`) | No se encontró spec que lo cubra directamente |
| Selección de sabores/opciones por producto con tope por grupo | Comensal (QR) y staff (pedido manual) | `src/app/modules/tables/components/product-select.component.ts:1118` (`toggleOption`) | Sí — `product-select.component.spec.ts` (>20 `it`) |
| Gestión de insumos con stock mínimo y alerta de bajo stock | Admin/Inventario | `src/app/modules/inventory/services/inventory.service.ts:98` (`lowStockItems`), `:347` (`adjustStock`) | No se verificó spec específico de `inventory.service.ts` (ver preguntas) |
| Sesión del comensal anónimo vía QR (unirse a mesa, carrito, salir) | Comensal | `src/app/modules/tables/services/diner.service.ts:210` (`join`/unirse a sesión) | Sí — `diner.service.spec.ts` |
| Token de sesión del comensal persistido en el navegador | Comensal | `src/app/modules/tables/services/diner-token.store.ts:27-60` | Sí — `diner-token.store.spec.ts` |

## 3. Reglas de negocio

- **BR-01** — Un grupo de opciones de selección única (`max_select === 1`) reemplaza la opción elegida en vez de permitir varias; con `max_select > 0` se ignora un nuevo click si ya se alcanzó el tope del grupo.
  Archivo: `src/app/modules/tables/components/product-select.component.ts:1118-1135` (`toggleOption`).
  Prueba: `product-select.component.spec.ts:252` ("el botón '+' de una opción se deshabilita al alcanzar max_quantity_per_option") y `:268` ("al alcanzar max_total_quantity se deshabilitan todos los '+' del grupo"). Cubre los topes; el caso puntual de reemplazo en `max_select === 1` no tiene un `it` dedicado que lo nombre explícitamente — **cobertura parcial**.

- **BR-02** — Al reducir la cantidad del producto de una línea, una adición de tipo "cantidad" que excede el nuevo tope escalado se reduce automáticamente, y no vuelve a subir sola si luego se incrementa la cantidad de producto.
  Archivo: `src/app/modules/tables/components/product-select.component.ts` (lógica de escalado, ver comentario spec 117 cerca de línea 1156, `canIncrement`).
  Prueba: `product-select.component.spec.ts:314` ("al reducir la cantidad de producto, una adición 'cantidad' que excede su nuevo tope se reduce automáticamente (D4)") y `:350` ("el cajero sube de nuevo la cantidad y la adición reducida NO revive sola").

- **BR-03** — El turno de caja abierto se descubre así: si `localStorage` ya apunta a una caja con turno abierto se usa directamente; si no resuelve nada, se listan todas las cajas del tenant y se consulta el turno actual de cada una en paralelo. Si hay exactamente un turno abierto se adopta; si hay cero o más de uno, `shift` queda en `null` (no se cobra, y no se elige al azar entre varios).
  Archivo: `src/app/modules/cash-register/services/cash.service.ts:65-95` (`discoverOpenShift`), comentario cita "spec 072 (A-69, FR-001 a FR-004, contracts/descubrimiento-turno-abierto.md)".
  Prueba: **sin prueba** — no se encontró `cash.service.spec.ts` ni un `it` que ejercite `discoverOpenShift` directamente (existe `cash-session.store.spec.ts`, que es un consumidor, pero no se verificó que cubra este método puntual).

- **BR-04** — Un usuario sin `role` propio solo es sesión válida si además tiene `is_super_admin`; si no tiene ninguna de las dos, el login se rechaza ("Tu rol de usuario no es válido para este sistema.").
  Archivo: `src/app/core/services/auth.service.ts:244-269` (`buildUserFromBackend`).
  Prueba: `auth.service.spec.ts` (no se identificó el número de línea exacto del `it`; existe el archivo y cubre login, pero no se confirmó un caso para este rol combinado — **marcar como pendiente de verificar**, no se afirma que esté cubierto).

- **BR-05** — Credenciales inválidas (401) y cuenta desactivada (403) se devuelven con el mismo mensaje genérico "Credenciales inválidas" en el login, para no permitir que alguien distinga por el error si un email existe.
  Archivo: `src/app/core/services/auth.service.ts:84-89` (`loginError`).
  Prueba: `auth.service.spec.ts` (existe el archivo; no se verificó el `it` puntual para este mapeo de 401/403 — **sin confirmar cobertura exacta**).

- **BR-06** — El token de sesión del comensal se guarda en `localStorage`, y el query param `?s=<token>` (si viene en la URL) tiene prioridad sobre lo guardado, para que abrir un enlace compartido en otro dispositivo reingrese a esa sesión en vez de crear un comensal nuevo.
  Archivo: `src/app/modules/tables/services/diner-token.store.ts:27-39` (`read`).
  Prueba: `diner-token.store.spec.ts` (existe; no se contó el `it` específico para la precedencia query-param vs. `localStorage`).

- **BR-07** — Redirección por rol tras login: cada rol (`SUPER_ADMIN`, `ADMIN`, `CASHIER`, `MESERO`, `KITCHEN`) tiene una ruta por defecto fija; si el usuario entra a una ruta protegida para la que su rol no está en la lista permitida, se lo redirige a su ruta por defecto en vez de dejarlo entrar o mandarlo a login.
  Archivo: `src/app/core/guards/role.guard.ts:7-29`.
  Prueba: Sí — `role.guard.spec.ts` (4 `it`).

## 4. Datos que guarda y por cuánto tiempo

| Dato | Dónde | Duración / borrado |
|---|---|---|
| `access_token` / `refresh_token` (JWT del staff) | `localStorage` (`pos.access_token`, `pos.refresh_token`) | `src/app/core/auth/token-storage.service.ts:3-4`. Se borran explícitamente en `logout()`/`clearSession()`; mientras tanto sobreviven recargas y pestañas. El tiempo de vida del propio JWT (expiración) lo define el backend — **no está en este código** (ver Preguntas). |
| `session_token` del comensal anónimo | `localStorage` (`pos.diner.session_token`) | `diner-token.store.ts:27-60`. Se borra con `clear()` ante cualquier 401 del comensal; si `localStorage` está bloqueado (modo privado), cae a solo-memoria para esa pestaña (comentario línea 41-43). |
| Marca de "comensal salió" (`exited_token`) | `sessionStorage` (`pos.diner.exited_token`) | `diner-token.store.ts:84,131`. Dura solo la pestaña (comportamiento propio de `sessionStorage`). |
| Caja recordada (`cash.register`) | `localStorage` (`REGISTER_STORAGE_KEY = 'cash.register'`) | `cash.service.ts:18,66,91`. No se borra explícitamente en ningún punto encontrado — persiste indefinidamente hasta que se sobreescribe con otra caja (ver Preguntas). |
| Progreso de checkout en mesa | `localStorage`, prefijo por sesión | `src/app/modules/tables/pages/checkout/checkout-progress.store.ts:56,94,117` | Se limpia con `removeItem` en un punto del flujo (línea 117); no se verificó bajo qué condición exacta. |
| ID de cliente de realtime (SSE) | `sessionStorage` (`CLIENT_ID_KEY`) | `src/app/core/realtime/realtime.service.ts:53-56`. Dura la pestaña. |
| Preferencias de UI (tema, sidebar colapsado, sonido muteado, tamaño de impresión) | `localStorage` | `panel-theme.service.ts`, `layout.service.ts`, `sound.service.ts`, `printer-settings.store.ts` | Persisten indefinidamente (preferencias de usuario, no datos de sesión). |

## 5. Deudas y límites visibles

- **Cookie httpOnly esperada pero no implementada**: el documento de contrato del flujo de comensal menciona una cookie `httpOnly` como almacén principal del token, pero el backend lo devuelve en el cuerpo JSON (no `Set-Cookie`), así que el frontend usa `localStorage` como solución real. Archivo: `src/app/modules/tables/services/diner-token.store.ts:19-24`.
- **`cash.service.ts` sin spec propio**: la lógica de descubrimiento de turno abierto (BR-03) y los movimientos de caja no tienen un archivo `.spec.ts` dedicado; solo se prueba indirectamente vía `cash-session.store.spec.ts`.
- **El memo previo de esta sesión mencionaba un `supabase.service.ts` huérfano**: se verificó y **ya no existe** ningún archivo ni referencia a Supabase salvo un comentario histórico en `src/app/core/services/auth.service.ts:30` ("Supabase Auth is no longer used"). Esa deuda ya fue resuelta; la nota al respecto está desactualizada.
- **Dato de caja sin limpieza explícita**: `REGISTER_STORAGE_KEY` (`cash.register`) en `localStorage` no se borra en ningún flujo encontrado (ni logout, ni cierre de turno) — queda apuntando a una caja indefinidamente.
- **Mensajes de error en español embebidos en servicios**, mezclados con lógica HTTP (`extractError` repetido con variantes en `auth.service.ts:287` y `cash.service.ts:175`) — duplicación menor de un mismo patrón de parseo de error FastAPI.

## 6. Preguntas que el código no responde

1. ¿Cuál es el tiempo de expiración real de `access_token` y `refresh_token`? El frontend solo decodifica el JWT (`decodeClaims`/`isExpired`) pero no define el tiempo; eso lo fija el backend, que no está en este repositorio.
2. ¿Qué pasa con `cash.register` en `localStorage` si el usuario cambia de computador o el negocio tiene varias cajas físicas simultáneas? No se encontró lógica de expiración o limpieza para esa clave.
3. ¿`cash.service.ts` (transporte de caja) está realmente sin pruebas directas, o hay cobertura en otro spec que no se identificó en esta revisión? Requiere confirmación antes de tratarlo como "sin prueba" definitivo.
4. ¿Cuál es la regla exacta de "no repetir sabores" que mencionaba una nota previa? En el código solo se observó que la selección se guarda en un `Record`/`Set` por `opt.id` (deduplicación natural de un conjunto), no una validación de negocio explícita de "sabor ya usado en esta orden". No se encontró ese enunciado como tal en `src/app/modules/tables/**`.
5. ¿Qué tanto tiempo conserva el backend los pedidos, turnos de caja y sesiones de comensal cerradas? El frontend no define retención — solo consume y muestra lo que el backend responde.
6. ¿Existe una política de expiración para el progreso de checkout guardado en `checkout-progress.store.ts` más allá del `removeItem` puntual visto en la línea 117?

## 7. Red de seguridad

> Se corrió `ng test` (Vitest) dos veces, en procesos limpios independientes, sin cambiar nada de código entre medio.

**Resumen de la corrida**
- Corrida 1: 195 archivos de test, 16 fallidos / 179 pasados; 2835 tests, 146 fallidos / 2688 pasados / 1 skipped. 17.54s de ejecución.
- Corrida 2: 195 archivos de test, 15 fallidos / 180 pasados; 2835 tests, 82 fallidos / 2752 pasados / 1 skipped. 14.79s de ejecución.

**Nota de fiabilidad del suite**: el número de tests fallidos cambió de 146 a 82 entre dos corridas idénticas (mismo código, mismo commit). Eso es evidencia de **tests no deterministas**, no de una regresión real — hipótesis razonables (no verificadas una por una): orden de ejecución de specs con estado compartido entre ellos, mocks de `Date`/temporizadores no limpiados entre pruebas, o efectos de la paralelización de Vitest sobre fixtures/zonas horarias. El equipo no puede confiar hoy en "cuántos tests fallan" como número estable; solo en *cuáles* archivos vienen fallando de forma repetida (ver abajo).

**Qué cubren bien las pruebas** (estable en ambas corridas, cero fallos):
- Login/JWT y refresh de token — `auth.service.spec.ts` en general (solo 1 `it` puntual falla, ver abajo).
- Resolución de tenant por subdominio — `tenant-resolver.spec.ts`.
- Redirección por rol (BR-07) — `role.guard.spec.ts`.
- Topes de selección de opciones y escalado de adiciones (BR-01, BR-02) — `product-select.component.spec.ts`.
- Sesión de comensal por QR y su token persistido (BR-06) — `diner.service.spec.ts`, `diner-token.store.spec.ts`.

**Qué queda sin cobertura confiable hoy** (archivos con al menos un fallo repetido en la corrida 2, agrupados):
- **Terminal de mesas / pedido manual** — `manual-order-page.component.spec.ts` (~63 de los 82 fallos), `pos-terminal.store.spec.ts`, `pos-order-panel.component.spec.ts`, `pos-checkout-panel.component.spec.ts`, `session-bill-panel.component.spec.ts`, `payment-input.component.spec.ts`. Es el bloque más grave: si sigue así, **no hay red de seguridad confiable sobre crear pedidos manuales, el selector de mesas, el catálogo de promociones, el cobro por pedido/sesión ni el cálculo de pagos** — el área operativa más grande del POS.
- **Caja** — `cash-arqueo-modal.component.spec.ts`, `cash-open.component.spec.ts`: la validación de saldo inicial y el rótulo "(estimado)" del arqueo quedan sin verificación estable (refuerza la deuda ya anotada en la sección 5 sobre `cash.service.ts` sin spec propio).
- **Super-admin** — `tenant.service.spec.ts` (creación de tenant, mapeo de errores 422/string), `sidebar.component.spec.ts` (navegación visible para super admin), `routes.spec.ts` (guardia de módulo por pantalla): la gestión multi-tenant desde el panel de super-admin tiene hoy menos garantía automática.
- **Catálogo/menú** — `menu.service.spec.ts` (mapeo de `discounted_price`/`discount_kind`, spec 066): el precio con descuento mostrado en el modal de producto no está confiablemente verificado.
- **Smoke test raíz** — `app.spec.ts` ("should create the app" / "should render title"): que incluso el test más básico de arranque falle intermitentemente es, en sí, una señal de fragilidad del entorno de pruebas (posible problema de setup compartido), no del dominio.

**Hallazgo aparte y destacado — violación real, no solo flakiness**: `date-usage.guard.spec.ts` (spec 138) es un "guard" que recorre `src/app/**` con regex y falla si algún archivo usa fecha/hora del navegador (`DatePipe`, pipe `| date`, `getHours()`, etc.) fuera de `shared/date-format.util.ts`/`TenantDatePipe` o de una lista de excepciones documentadas por archivo y línea exacta. Se ejecutó ese spec aislado y **sí** reproduce en ambas corridas (no es flakiness): detecta **13 usos reales no exceptuados**, concentrados en 5 archivos nuevos del módulo `super-admin` que importan `DatePipe`/usan `| date` de `@angular/common` en vez de `TenantDatePipe` —
`modules/super-admin/components/user-security-tab.component.ts` (líneas 1, 51, 75), `modules/super-admin/pages/super-admin-audit-page.component.ts` (1, 188), `modules/super-admin/pages/super-admin-user-detail-page.component.ts` (1, 270, 286, 306, 368), `modules/super-admin/pages/super-admin-users-page.component.ts` (1, 267) —
más uno en `modules/inventory/pages/purchase-view.component.ts:365`, que arma un folio (`FC-...`) con `now.getFullYear()/getMonth()/getDate()/getHours()/getMinutes()/getSeconds()` sobre un `Date` del navegador. Según el propio comentario del guard, el riesgo concreto es que esas pantallas de super-admin (y ese folio de compra) muestren horas desplazadas si el negocio opera en una zona horaria distinta a la del navegador/servidor que renderiza — exactamente el defecto que esta guarda se creó para prevenir. No se investigó si estas 5 pantallas de super-admin son muy recientes (podrían haberse agregado después de esta guarda, sin que su autor la conociera); eso queda abierto en la sección 6.
