# ADR 0001 — Decisiones heredadas

> Decisiones de diseño que el código impone de hecho, sin que exista un ADR previo que las haya decidido explícitamente. Base: [`docs/estado-actual.md`](../estado-actual.md) y [`docs/arquitectura-actual.md`](../arquitectura-actual.md). Donde el motivo original no se puede inferir del código, se dice explícitamente en vez de inventarlo.

## DH-01 — Tokens JWT del staff en `localStorage`, no en cookie httpOnly

**Contexto que se deduce**: el propio código documenta la tensión — un comentario en `diner-token.store.ts:19-24` dice que el contrato esperaba una cookie `httpOnly` como almacén principal, pero el backend devuelve el token en el cuerpo JSON (no `Set-Cookie`), así que el frontend no tuvo más opción que guardarlo él mismo.

**Decisión**: `TokenStorageService` guarda `access_token`/`refresh_token` en `localStorage` bajo las claves `pos.access_token` / `pos.refresh_token` (`src/app/core/auth/token-storage.service.ts:3-28`), legibles por cualquier script que corra en la página.

**Consecuencias**: sobreviven recargas y pestañas (conveniente para una app de un solo turno largo), pero quedan expuestos a robo vía XSS (una cookie `httpOnly` no sería legible por JS). No hay mitigación adicional (CSP, sanitización reforzada) visible en el código que compense este riesgo.

**¿Conviene revisarla?** Depende del backend, no del frontend: si el backend empezara a emitir `Set-Cookie: httpOnly`, el frontend podría dejar de necesitar `localStorage` para esto. Mientras el backend solo devuelva el token en el body, la decisión actual es forzada, no evitable desde aquí.

---

## DH-02 — Identidad del tenant resuelta por subdominio, sin modo "local" de respaldo

**Decisión**: `resolveTenantContext` (`src/app/core/tenant/tenant-resolver.ts:23-41`) clasifica el host en TENANT/SUPER_ADMIN/UNRECOGNIZED leyendo solo la primera etiqueta del subdominio (`<slug>.<rootDomain>` o `<slug>.localhost`); el dominio raíz pelado nunca resuelve a ningún tenant ("no hay modo local").

**Contexto que se deduce**: el propio comentario del archivo lo deja explícito como regla de diseño deliberada ("solo `admin.<rootDomain>` llega al login de plataforma; no hay 'modo local'"), probablemente para que un desarrollador no pueda abrir la app sin elegir subdominio y terminar operando sobre un tenant por accidente.

**Consecuencias**: obliga a todo entorno (dev incluido) a usar subdominios reales (`heladeria.localhost:4200`), lo que complica pruebas manuales rápidas pero elimina ambigüedad sobre "¿a qué negocio le estoy pegando?". Un subdominio con varios niveles (`a.b.heladeria.com`) se colapsa a la primera etiqueta (`extractLeadingLabel`), lo que puede ser una limitación si algún día se necesitan subdominios anidados.

**¿Conviene revisarla?** No — es una decisión de seguridad/claridad bien razonada y ya está probada (`tenant-resolver.spec.ts`, 4 `it`).

---

## DH-03 — El turno de caja abierto se "recuerda" en `localStorage`, con el backend como árbitro final

**Decisión**: `CashService.discoverOpenShift()` (`src/app/modules/cash-register/services/cash.service.ts:49-89`) primero intenta la caja que ya apunta `REGISTER_STORAGE_KEY` (`cash.register`) en `localStorage`; solo si eso falla, lista todas las cajas del tenant y pregunta al backend el turno abierto de cada una. Si hay exactamente un turno abierto en todo el tenant, lo adopta y vuelve a guardar esa caja en `localStorage`.

**Contexto que se deduce**: el comentario cita un contrato explícito ("spec 072 (A-69, FR-001 a FR-004)") — es decir, sí hubo una especificación escrita para esta regla de negocio, pero no un ADR de arquitectura sobre el atajo de `localStorage`. El atajo parece existir por rendimiento (evitar N llamadas paralelas cuando ya se sabe la caja) más que por necesidad funcional, ya que el camino lento (listar + `Promise.all`) es el que de verdad decide la verdad (BR-03 en `estado-actual.md`).

**Consecuencias**: si el valor de `localStorage` queda desincronizado (otra persona cerró esa caja desde otra terminal, o se cambió de computador), el camino rápido falla silenciosamente (`catch` vacío) y cae al camino lento de todas formas — así que la fuente de verdad real siempre es el backend; `localStorage` es solo una optimización de lectura, no un riesgo de integridad de caja. El riesgo real documentado en `estado-actual.md` es otro: esa clave nunca se borra (ni en logout ni en cierre de turno), por lo que queda "apuntando" a una caja indefinidamente sin que haya evidencia de que cause un bug (el valor desactualizado es tolerado por diseño del propio método).

**¿Conviene revisarla?** No la lógica de arbitraje (ya es sólida y está especificada); sí conviene revisar la falta de limpieza de la clave, pero eso ya está listado como deuda en `estado-actual.md` sección 5, no se repite aquí como decisión de arquitectura.

---

## DH-04 — Realtime por Server-Sent Events, no WebSockets

**Decisión**: `RealtimeService` se conecta vía `EventSource`/SSE a `{apiBaseUrl}/realtime` (`src/app/core/realtime/realtime.service.ts`), con autenticación distinta por actor: un ticket de un solo uso para el staff (`connectStaff()`, pide `POST /realtime/ticket` porque `EventSource` no permite cabeceras custom) y el token en query para el comensal (`connectDiner()`).

**Contexto que se deduce**: el propio comentario de clase explica la elección de diseño en el nivel de *estado vs. stream* ("un signal con 'el último evento' pierde los que lleguen en el mismo tick"), lo que indica que el equipo pensó conscientemente el modelo de datos del realtime. El motivo de SSE sobre WebSockets específicamente no está documentado en el código — se puede inferir que SSE basta porque el flujo es mayormente servidor→cliente (notificaciones de pedidos, pagos) sin necesidad de mensajes cliente→servidor por el mismo canal, pero esto es una inferencia, no un hecho verificado.

**Consecuencias**: SSE es más simple de operar (HTTP plano, reconexión automática del navegador, funciona bien detrás de proxies que bloquean WS), pero es unidireccional — cualquier futura necesidad de enviar datos del cliente por el mismo canal exigiría una petición HTTP aparte (como ya hace `connectStaff` con el ticket), nunca el propio stream.

**¿Conviene revisarla?** No — no hay evidencia de un caso de uso bloqueado por esta elección; cambiarla sería una reescritura no justificada por ningún problema visible.

---

## DH-05 — El checkout estima el total en el cliente; el backend sigue siendo quien cobra

**Decisión**: `MenuLookup.variantPrice`/`optionPrice`/promoción vigente (`src/app/modules/tables/services/menu-lookup.ts:29-40`) permiten calcular un total estimado en el navegador a partir del catálogo (`GET /menu`), para mostrarlo antes de que exista un pedido con precio congelado del backend.

**Contexto que se deduce**: un comentario del propio archivo lo dice sin ambigüedad: es "una estimación, nunca el importe autoritativo del cobro" (`menu-lookup.ts:40`). Es decir, el equipo ya fue explícito sobre los límites de esta decisión — solo falta el registro formal en un ADR.

**Consecuencias**: la UI puede mostrar un total momentáneamente distinto al que el backend finalmente registre (ej. si el catálogo cambió de precio entre que se cargó el menú y se confirma el pedido), porque el cálculo autoritativo vive en `POST /sales`/`checkout-and-send` del backend, no en este cálculo local. Es un riesgo de UX (número que "salta"), no de integridad de cobro, siempre que ninguna pantalla trate ese estimado como el monto final a cobrar sin pasar por el backend.

**¿Conviene revisarla?** No — ya está acotada con intención explícita en el propio código; es un patrón correcto (estimar para UX, cobrar con el dato autoritativo del servidor).

---

## DH-06 — Un mismo mensaje de error para credenciales inválidas y cuenta desactivada

**Decisión**: en el login, un 401 (credenciales inválidas) y un 403 (cuenta desactivada) producen exactamente el mismo texto al usuario: `"Credenciales inválidas"` (`src/app/core/services/auth.service.ts:84-89`).

**Contexto que se deduce**: es un patrón de seguridad reconocible (no permitir enumeración de cuentas por el mensaje de error), aunque el código no trae un comentario que lo explique explícitamente como tal — se infiere de que ambos códigos de estado HTTP, que normalmente significarían cosas distintas, se colapsan a propósito al mismo string.

**Consecuencias**: mejora la seguridad (no se puede distinguir "el email no existe/clave mal" de "el email existe pero está desactivado"), a costa de que un admin legítimo con cuenta desactivada no reciba una pista útil para saber qué pasó — tiene que preguntarle a alguien con acceso.

**¿Conviene revisarla?** No — es el trade-off correcto para un sistema con cuentas de negocio; cambiarlo degradaría la seguridad sin un beneficio claro.

---

## DH-07 — Redirección forzada por rol en vez de bloqueo simple

**Decisión**: `roleGuard` (`src/app/core/guards/role.guard.ts:7-29`) no deja a un usuario sin permiso simplemente fuera de la ruta (403/pantalla de error) ni lo manda a login: lo redirige a la ruta por defecto fija de su propio rol (`ROLE_DEFAULT_ROUTES`).

**Contexto que se deduce**: parece una decisión de UX operativa — en un POS de piso, un mesero que por error (o por un enlace viejo) cae en una ruta de cajero probablemente deba volver a su pantalla de trabajo, no ver un error técnico. No hay comentario que lo confirme explícitamente, así que esta motivación es una inferencia razonable, no un hecho verificado en el código.

**Consecuencias**: mantiene el flujo operativo sin pantallas de error para el staff, pero también oculta que hubo un intento de acceso fuera de su rol — no se ve ningún registro/log de ese evento en el guard; si se quisiera auditar accesos indebidos, no hay rastro de este caso en el frontend.

**¿Conviene revisarla?** Depende — es razonable para la experiencia de piso, pero si en algún momento importa auditar intentos de acceso fuera de rol, haría falta añadir registro en algún punto (no necesariamente cambiar la redirección en sí).

---

## DH-08 — El `clientId` del realtime vive en `sessionStorage` (por pestaña), no en `localStorage` (por navegador)

**Decisión**: `RealtimeService` guarda un UUID de correlación en `sessionStorage` (`CLIENT_ID_KEY = 'pos.realtime.clientId'`, `realtime.service.ts:20-22,47-61`) en vez de `localStorage`.

**Contexto que se deduce**: el comentario lo explicita con cita a spec: "una pestaña/dispositivo distinto cuenta como otra terminal, aunque sea el mismo cajero" (spec 125, FR-007) — para que esa terminal pueda silenciar su propio aviso de pago en tiempo real sin afectar a otras pestañas/terminales del mismo cajero.

**Consecuencias**: cada pestaña nueva es una "terminal" nueva a ojos del realtime; si se bloquea `sessionStorage` (navegación privada), cae a un UUID en memoria que no sobrevive un refresh — el propio comentario del código ya reconoce ese peor caso como aceptable ("volver a notificarse en la propia terminal tras recargar, no un error").

**¿Conviene revisarla?** No — la decisión está especificada, su peor caso es conocido y aceptado explícitamente en el propio código.

---

## Resumen

8 decisiones documentadas (DH-01 a DH-08). Ninguna se marca como "conviene revisar" sin matices: la mayoría son decisiones sólidas y ya razonadas en el propio código (DH-02, DH-04, DH-05, DH-06, DH-08); DH-01 depende de un cambio en el backend, no del frontend; DH-03 solo necesita la limpieza de una clave (ya listada como deuda en `estado-actual.md`, no repetida aquí); DH-07 es la única con un "depende" genuino (falta de auditoría de accesos fuera de rol, si eso llegara a importar).
