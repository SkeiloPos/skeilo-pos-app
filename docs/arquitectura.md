# Arquitectura real de SkeiloPOS (C4, niveles 1 y 2)

> Dibuja lo que **existe hoy**, verificado desde este repo (`package.json`, `src/environments/*`,
> `src/app/app.config.ts`, `src/app/app.routes.ts`, `core/tenant/*`, `core/realtime/*`,
> `core/notifications/push-registration.service.ts`) y desde `docs/auditoria-legado.md`. Este
> repositorio es **solo frontend** (`"name": "frontend"` en `package.json`); todo lo que no es
> verificable desde aquí se marca como tal, en vez de inventarse. Las mejoras de arquitectura van a
> un ADR aparte (`docs/adr/`), no a este documento.

## Nivel 1 — Contexto

Quién y qué habla con SkeiloPOS hoy: las personas que lo usan y los sistemas externos con los que
el producto se integra (no el backend propio, que es parte del sistema — ver Nivel 2).

```mermaid
flowchart TB
    admin["Admin / dueño del negocio<br/>(configura, reportes)"]
    staff["Staff<br/>(mesero, cajero, cocina)"]
    comensal["Comensal<br/>(anonimo, via QR de mesa)"]
    superadmin["Super Admin<br/>(plataforma, dominio raiz)"]

    subgraph sistema["Sistema SkeiloPOS"]
        skeilopos["POS SaaS multi-tenant<br/>mesa -> pedido -> cocina -> cobro -> caja -> inventario"]
    end

    pushsvc["Servicio de push del navegador<br/>(FCM / Mozilla push, del vendor)"]
    storage["Almacenamiento de objetos<br/>(ej. R2 - recibos, logos, imagenes de producto)"]

    admin -->|usa, por subdominio del tenant| skeilopos
    staff -->|usa, por subdominio del tenant| skeilopos
    comensal -->|escanea QR de mesa, sin login| skeilopos
    superadmin -->|usa, por dominio raiz| skeilopos

    skeilopos -->|registra suscripcion / envia push| pushsvc
    pushsvc -->|entrega notificacion al Service Worker| skeilopos
    skeilopos -->|sube archivo via URL firmada presign| storage
    storage -->|sirve el archivo publico| comensal
    storage -->|sirve el archivo publico| staff
```

- Cuatro tipos de persona hablan con el sistema, cada una con un canal de entrada distinto: `admin`
  y `staff` por el subdominio del tenant (`{slug}.skeilopos.com`), `super-admin` por el dominio raíz
  (`skeilopos.com`), y el `comensal` sin login, resolviendo la mesa desde el QR (`resolveTenantContext`,
  `core/tenant/tenant.initializer.ts`; rutas `super-admin` vs `dashboard`, `app.routes.ts`).
- Hay exactamente dos sistemas externos verificables desde este repo: el **servicio de push del
  navegador** (`SwPush`/`push-sw.js`, `core/notifications/push-registration.service.ts`) que
  entrega notificaciones aunque la pestaña esté cerrada, y un **almacenamiento de objetos** al que
  el cliente sube directo con una URL firmada (`ReceiptPresignResponse.upload_url`,
  `diner.interface.ts`; mismo patrón en logos de tenant y en imágenes de producto).
- No se modela como "sistema externo" ningún ERP, pasarela de pago ni servicio de delivery: la
  ficha de producto (`docs/ficha-producto.md`) confirma explícitamente que SkeiloPOS no se integra
  con repartidores ni es un marketplace — lo que se ve arriba es todo lo que hoy cruza la frontera
  del producto.

## Nivel 2 — Contenedores

Cómo está organizado hoy el sistema por dentro: qué corre en el navegador, qué corre en el
servidor y cómo se hablan.

```mermaid
flowchart TB
    admin["Admin / Staff / Super Admin"]
    comensal["Comensal (QR)"]

    subgraph navegador["Navegador"]
        spa["SPA Angular 21<br/>(este repo - src/app)<br/>Angular Router + TanStack Query"]
        sw["Service Worker<br/>push-sw.js envuelve ngsw-worker.js<br/>(@angular/service-worker)"]
    end

    subgraph servidor["Servidor (fuera de este repo)"]
        api["API REST<br/>https://api.skeilopos.com/api/v1<br/>tecnologia real NO verificable desde este repo"]
        sse["Stream de eventos (SSE)<br/>mismo backend, EventSource con reconexion propia"]
        db[("Base de datos<br/>NO verificable desde este repo<br/>inferida: esquema/host por tenant, paginacion Page[T]")]
    end

    pushsvc["Servicio de push del navegador<br/>(externo, FCM/Mozilla)"]
    storage["Almacenamiento de objetos<br/>(externo, ej. R2)"]

    admin -->|HTTPS, subdominio del tenant o dominio raiz| spa
    comensal -->|HTTPS, link /menu/qr-token/:token| spa

    spa -->|"REST, header X-Tenant-Host + Bearer JWT"| api
    spa -->|"SSE /events, reconexion con ultimo-id propio"| sse
    sse -.->|mismo proceso/servicio que| api
    api --> db

    spa <-->|registra/recibe suscripcion| sw
    sw <-->|push message| pushsvc
    api -->|dispara push al confirmar evento| pushsvc

    spa -->|PUT directo con URL firmada presign| storage
    api -->|genera la URL firmada| storage
```

- Este repositorio es **un único contenedor**: la SPA Angular que corre en el navegador (`ng
  build`, Angular 21, TanStack Query para datos remotos, Tailwind para estilos) más el Service
  Worker que ella misma registra para push (`provideServiceWorker('push-sw.js', ...)`,
  `app.config.ts`). No hay backend-for-frontend ni SSR en este repo: todo el resto de contenedores
  (API, stream de eventos, base de datos) vive fuera de él.
- La SPA habla con el backend por **dos canales**: peticiones REST normales (con el header
  `X-Tenant-Host` que identifica el tenant por subdominio, y el JWT del interceptor de auth) y un
  stream de Server-Sent Events para tiempo real (`core/realtime/sse-client.ts`), con reconexión
  manual propia porque `EventSource` no reintenta tras un `401`. La existencia de una base de datos
  se infiere (paginación `Page<T>`, aislamiento por `schema`/`host` del tenant) pero su motor real
  **no es verificable desde este repo**, igual que señala `docs/auditoria-legado.md` §1.
- Dos piezas de infraestructura ajenas al negocio: el **Service Worker** media la entrega de push
  del navegador aun con la pestaña cerrada, y los archivos (recibos de pago, logos de tenant,
  imágenes de producto) nunca pasan por la API como bytes — la API solo emite una URL firmada y el
  navegador sube/lee directo contra el almacenamiento de objetos.
