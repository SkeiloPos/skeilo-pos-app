# Arquitectura actual

> Fuente: `src/app/**` (código) y `*.spec.ts` (pruebas). Base: [`docs/estado-actual.md`](./estado-actual.md). Solo lo que existe hoy — ninguna mejora propuesta. Donde el código no responde algo, se dice explícitamente en vez de inventarlo.

## 1. C4 Nivel 1 — Contexto

```mermaid
flowchart TB
    comensal["Comensal\n(escanea QR en la mesa)"]
    mesero["Mesero / Cajero / Cocina\n(staff del negocio)"]
    admin["Admin del negocio"]
    superadmin["Super-admin\n(plataforma, host 'admin.*')"]

    pos["POS Heladería\n(SPA Angular, este repo)"]

    backend["Backend HTTP propio\n(no Supabase)\nhttp://localhost:8000/api/v1 (dev)\nhttps://api.skeilopos.com/api/v1 (prod)"]

    comensal -->|"navegador, QR"| pos
    mesero -->|"navegador"| pos
    admin -->|"navegador"| pos
    superadmin -->|"navegador, host admin.*"| pos
    pos -->|"HTTPS/JSON + SSE"| backend
```

El sistema es una sola SPA (`pos-heladeria`) que sirve a cuatro tipos de actor distintos según el subdominio por el que entran: comensal anónimo vía QR, staff operativo (mesero/cajero/cocina), admin del negocio y super-admin de la plataforma (`src/app/core/tenant/tenant-resolver.ts:17-43`). Todos los actores hablan únicamente con esta SPA, que a su vez es el único cliente del backend HTTP propio — no hay otro sistema externo verificado en el código de negocio (`src/environments/environment.ts:9`, `environment.development.ts:9`). La URL del backend cambia por entorno (`apiBaseUrl`) pero el contrato es el mismo en ambos.

## 2. C4 Nivel 2 — Contenedores

```mermaid
flowchart TB
    subgraph navegador["Navegador del usuario"]
        spa["SPA Angular\n(bootstrap: src/main.ts)"]
        storage["localStorage / sessionStorage\n(tokens, carrito, caja recordada, prefs)"]
        spa <-->|"lectura/escritura síncrona"| storage
    end

    api["Backend HTTP\n({apiBaseUrl}/api/v1)\nauth, tenant, productos, pedidos,\ncaja, ventas, inventario..."]
    sse["Canal realtime (SSE)\n{apiBaseUrl}/realtime\ncore/realtime/realtime.service.ts"]

    spa -->|"HttpClient + interceptor\n(Bearer / x-session-token / X-Tenant-Host)"| api
    spa -->|"EventSource"| sse
    sse -.->|"ticket de un solo uso (staff)\no token en query (comensal)"| api
```

Hay dos contenedores de cómputo reales: la SPA Angular (todo este repositorio, arranca en [`src/main.ts`](../src/main.ts)) y el backend HTTP externo, que no vive en este repo. El navegador añade un tercer contenedor de hecho — `localStorage`/`sessionStorage` — donde la SPA guarda tokens, sesión de comensal, caja recordada y preferencias (detalle completo en `docs/estado-actual.md` sección 4). El realtime es un canal aparte (Server-Sent Events) contra `{apiBaseUrl}/realtime`, autenticado con un ticket de un solo uso para el staff o con el token en la query para el comensal (`src/app/core/realtime/realtime.service.ts:70-85`); no se verificó ningún otro contenedor (cola de mensajes, caché, base de datos) porque no están en este repo de frontend.

## 3. Modelo de datos actual

```mermaid
erDiagram
    TENANT ||--o{ TENANT_USER : "emplea"
    TENANT ||--o{ MESA : "tiene"
    TENANT ||--o{ PRODUCTO : "cataloga"
    TENANT ||--o{ CASH_REGISTER : "tiene"
    TENANT ||--o{ INSUMO : "controla stock de"

    MESA ||--o{ SESION_MESA : "abre"
    SESION_MESA ||--o{ PARTICIPANTE : "incluye"
    SESION_MESA ||--o{ PEDIDO : "agrupa"

    PRODUCTO ||--o{ VARIANTE : "ofrece"
    VARIANTE ||--o{ GRUPO_OPCION_VARIANTE : "usa"
    GRUPO_OPCION ||--o{ OPCION : "contiene"
    GRUPO_OPCION_VARIANTE }o--|| GRUPO_OPCION : "referencia"
    VARIANTE ||--o{ RECETA_ITEM : "consume"
    RECETA_ITEM }o--|| INSUMO : "descuenta"
    OPCION }o--o| INSUMO : "puede descontar (item_quantity)"

    PEDIDO ||--o{ LINEA_PEDIDO : "contiene"
    LINEA_PEDIDO }o--|| VARIANTE : "es de"
    LINEA_PEDIDO ||--o{ ADICION_OPCION : "agrega"
    ADICION_OPCION }o--|| OPCION : "selecciona"
    PEDIDO ||--o{ INTENTO_PAGO : "recibe"
    INTENTO_PAGO }o--|| METODO_PAGO : "usa"

    CASH_REGISTER ||--o{ TURNO_CAJA : "abre"
    TURNO_CAJA ||--o{ MOVIMIENTO_CAJA : "registra"
    TURNO_CAJA ||--o{ VENTA : "cobra"
    VENTA ||--o{ LINEA_VENTA : "contiene"
    VENTA ||--o{ PAGO_VENTA : "recibe"
    PAGO_VENTA }o--|| METODO_PAGO : "usa"

    TENANT {
        number id
        string name
        string schema
        string host
        string plan_id
        string timezone
    }
    TENANT_USER {
        string id
        string name
        string email
        string role_name
        boolean active
    }
    MESA {
        string id
        number number
        string qr_token
        string status
    }
    SESION_MESA {
        string id
        string dining_table_id
        string status
        string billing_mode
        datetime opened_at
        datetime closed_at
    }
    PARTICIPANTE {
        string id
        string display_name
        string status
        datetime joined_at
        datetime expires_at
    }
    PRODUCTO {
        string id
        string category_id
        string name
        string preparation_type
        boolean active
        boolean available
    }
    VARIANTE {
        string id
        string product_id
        string presentation_id
        string sku
        number price
        boolean active
    }
    GRUPO_OPCION {
        string id
        string name
        number min_select
        number max_select
        string pricing_type
        string selection_mode
    }
    OPCION {
        string id
        string option_group_id
        string name
        number extra_price
        string inventory_item_id
        number item_quantity
    }
    RECETA_ITEM {
        string inventory_item_id
        number quantity
    }
    INSUMO {
        string id
        string code
        string name
        number current_stock
        number min_stock
        number unit_cost
    }
    PEDIDO {
        string id
        string channel
        string status
        string table_session_id
        string payment_status
        number version
    }
    LINEA_PEDIDO {
        string id
        string product_variant_id
        number quantity
        string unit_price
        string estado_cocina
    }
    ADICION_OPCION {
        string option_id
        number quantity
    }
    METODO_PAGO {
        string id
        string name
        string type
        boolean is_cash
        boolean active
    }
    INTENTO_PAGO {
        string id
        string order_id
        string payment_method_id
        string status
    }
    CASH_REGISTER {
        string id
        string name
        boolean active
    }
    TURNO_CAJA {
        string id
        string cash_register_id
        string user_id
        string opening_amount
        string status
        datetime opened_at
        datetime closed_at
    }
    MOVIMIENTO_CAJA {
        string id
        string cash_shift_id
        string kind
        string amount
        string category
    }
    VENTA {
        string id
        string cash_shift_id
        string status
        string total
        datetime sold_at
    }
    LINEA_VENTA {
        string id
        string product_variant_id
        number quantity
        string line_total
    }
    PAGO_VENTA {
        string id
        string payment_method_id
        string amount
    }
```

Entidades y campos tomados literalmente de las interfaces TypeScript reales: `Product`/`Variant`/`OptionGroup`/`Option` en [`src/app/modules/products/interfaces/product.interface.ts`](../src/app/modules/products/interfaces/product.interface.ts), `TableSession`/`SessionParticipant`/`DiningOrder`/`DiningOrderItem` en [`src/app/modules/tables/interfaces/dining.interface.ts`](../src/app/modules/tables/interfaces/dining.interface.ts), `CashRegister`/`CashShift`/`CashMovement` en [`src/app/modules/cash-register/interfaces/cash.interface.ts`](../src/app/modules/cash-register/interfaces/cash.interface.ts) y `Sale`/`SaleItem`/`SalePayment`/`PaymentMethod` en [`src/app/modules/sales/interfaces/sales.interface.ts`](../src/app/modules/sales/interfaces/sales.interface.ts). Son los tipos tal como el **frontend** los consume (campos numéricos del backend a veces llegan como `string`, ej. `price` en centavos textual, tal cual están tipados); no es necesariamente el esquema de la base de datos del backend, que no está en este repositorio. Las cardinalidades (ej. un pedido con N líneas, una variante con N grupos de opciones vía `VariantOptionGroup`) se infieren de los arrays en esas mismas interfaces, no de una documentación de base de datos.

## 4. La API actual

> Todas las rutas son relativas a `{apiBaseUrl}` (`http://localhost:8000/api/v1` en desarrollo). El header `X-Tenant-Host` y el `Authorization: Bearer` (o `x-session-token` para el comensal) los añade `authTokenInterceptor` (`src/app/core/auth/auth-token.interceptor.ts:36-60`), no cada llamada individual.

| Método | Ruta | Entrada | Salida | Errores (mensaje exacto) |
|---|---|---|---|---|
| POST | `/auth/login` | `{ email, password }` (`LoginRequest`) | `{ message, access_token, refresh_token, user }` (`LoginResponse`) — [`auth-api.service.ts:28-30`](../src/app/core/auth/auth-api.service.ts) | 401/403 → `"Credenciales inválidas"` (mismo texto para ambos, a propósito); otro error → `"No pudimos procesar la solicitud. Intenta de nuevo."` — [`auth.service.ts:84-89`](../src/app/core/services/auth.service.ts); si el backend no asigna rol ni `is_super_admin` → `"Tu rol de usuario no es válido para este sistema."` — [`auth.service.ts:58`](../src/app/core/services/auth.service.ts) |
| GET | `/auth/refresh-token` | Header `Authorization: Bearer <refresh_token>`, sin body — [`auth-api.service.ts:32-36`](../src/app/core/auth/auth-api.service.ts) | `{ access_token, refresh_token?, message? }` (`RefreshResponse`) | Si falla, se fuerza logout; no hay un mensaje de error propio para el usuario (`auth-token.interceptor.ts:52-60`) |
| GET | `/auth/logout` | Header `Authorization: Bearer <access_token>` — [`auth-api.service.ts:38-42`](../src/app/core/auth/auth-api.service.ts) | sin tipar (`unknown`) | No se verificó manejo de error específico |
| POST | `/auth/change-password` | `{ current_password, new_password }` | sin tipar | `"No se pudo cambiar la contraseña. Intenta de nuevo."` (fallback genérico) — [`auth.service.ts:115`](../src/app/core/services/auth.service.ts) |
| POST | `/auth/forgot-password` | `{ email }` | sin tipar | No se verificó mensaje específico |
| GET | `/auth/reset-password/validate?token=` | query `token` | `{ valid, reason? }` (`ValidateResetTokenResponse`) | No se verificó mensaje específico |
| POST | `/auth/reset-password` | `{ token, new_password }` | sin tipar | No se verificó mensaje específico |
| GET | `/table-sessions` | — | `TableSession[]` | — |
| GET | `/table-sessions/{id}/bill` | query params | `SessionBill` | — |
| POST | `/table-sessions/{id}/close` | `CloseSessionPayload` (`cash_shift_id`, `billing_mode`, `payments?`...) | `CloseSessionResponse` | — |
| POST | `/table-sessions/{id}/charge` | `CloseSessionPayload` | `CloseSessionResponse` | — |
| GET | `/orders` | query params (filtros) | `DiningOrder[]` / `Page<DiningOrder>` | — |
| POST | `/orders` | `OrderCreatePayload` (`items`, `dining_session_id?`, `order_type?`...) | `DiningOrder` | — |
| POST | `/orders/{id}/checkout-and-send` | `CheckoutAndSendPayload` (`version`, `cash_shift_id`, `payments`...) | `Sale` | — |
| POST | `/orders/{id}/confirm` \| `/cancel` \| `/receive` \| `/deliver` \| `/send-to-kitchen` | body varía (`{ motivo }` en `/cancel`) | `DiningOrder` | — |
| GET | `/registers` | — | `CashRegister[]` — [`cash.service.ts:98`](../src/app/modules/cash-register/services/cash.service.ts) | — |
| POST | `/registers` | `{ name }` | `CashRegister` — [`cash.service.ts:102`](../src/app/modules/cash-register/services/cash.service.ts) | — |
| POST | `/shifts/open` | apertura de turno (monto inicial) | `CashShift` — [`cash.service.ts:107`](../src/app/modules/cash-register/services/cash.service.ts) | — |
| GET | `/shifts/current` | query (caja) | `CashShift` — [`cash.service.ts:117`](../src/app/modules/cash-register/services/cash.service.ts) | Usado por `discoverOpenShift` (BR-03 en `estado-actual.md`); sin mensaje de error propio verificado |
| POST | `/shifts/{id}/movements` | `CashMovementPayload` (`kind`, `amount|lines`, `category`...) | `CashMovement[]` — [`cash.service.ts:127`](../src/app/modules/cash-register/services/cash.service.ts) | — |
| POST | `/shifts/{id}/close` | `ShiftClosePayload` (`denominations`, `close_note?`) | `CashShift` — [`cash.service.ts:145`](../src/app/modules/cash-register/services/cash.service.ts) | — |
| GET | `/shifts/{id}/reconciliation` | — | `Reconciliation` — [`cash.service.ts:139`](../src/app/modules/cash-register/services/cash.service.ts) | — |
| Errores genéricos de caja (todas las rutas de `cash.service.ts`) | — | — | — | `extractError()` toma `err.error.detail` (string o `detail[0].msg` de FastAPI) o `err.error.message`, si no hay ninguno usa el `fallback` que pasa cada llamada — [`cash.service.ts:175-186`](../src/app/modules/cash-register/services/cash.service.ts) |
| GET | `/sales` | query (filtros, paginado) | `Page<Sale>` — [`sales.service.ts:81`](../src/app/modules/sales/services/sales.service.ts) | — |
| GET | `/sales/{id}` | — | `Sale` — [`sales.service.ts:113`](../src/app/modules/sales/services/sales.service.ts) | — |
| POST | `/sales` | `SaleCreatePayload` (`cash_shift_id`, `items[]`, `payments[]`...) | `Sale` — [`sales.service.ts:123`](../src/app/modules/sales/services/sales.service.ts) | — |

No se listan aquí los endpoints de productos, inventario, usuarios, promociones, proveedores ni super-admin: existen (ver interfaces en `src/app/modules/*/interfaces`) pero no se verificó cada uno línea por línea para esta tabla, por priorizar los flujos ya cubiertos en `estado-actual.md`. Varios mensajes de error de la tabla quedan como "no se verificó" en vez de inventarse — varias rutas usan el mismo `extractError()` genérico (código del backend, no texto fijo en el frontend), así que el mensaje real depende de lo que responda el backend en cada caso, que no está en este repositorio.
