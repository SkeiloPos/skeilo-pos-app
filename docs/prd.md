# PRD: SkeiloPOS

> PRD de la próxima iteración sobre el producto existente. Se completa en la guía `docs/guias/03-prd-iteracion/`.

## 1. Visión

Que admin y staff operen SkeiloPOS con fluidez desde el primer día, sin necesitar semanas para dominarlo.

## 2. Problema

El MVP ya resuelve el flujo mesa → pedido → cocina → cobro → caja → inventario, pero admin y staff tardan alrededor de **2 semanas** en dominar el sistema (línea base documentada en `docs/ficha-producto.md`, sección 3). Esa curva de aprendizaje retrasa la adopción real del producto en cada negocio nuevo y consume tiempo de soporte/onboarding por cada alta.

**Ampliación de alcance (posterior a la redacción original de este PRD):** la falta de un sistema de diseño centralizado agrava el mismo problema. Hoy la UI se ha "rediseñado" al menos 3 veces de forma aislada y sin coordinación (auth, terminal de mesas, ajustes — ver hallazgo en la sección 5), cada vez con sus propios tokens de color/tipografía/espaciado duplicados en `src/styles.css`. Una interfaz inconsistente entre pantallas añade carga cognitiva y contradice la visión de la sección 1 (fluidez desde el primer día), además de hacer más lento y más propenso a errores el desarrollo de cada nueva pantalla.

## 3. Usuarios

- **Marcela, dueña de una heladería de un solo local**: su objetivo es poder configurar y operar el negocio (caja, reportes de ventas) sin depender de un técnico ni de soporte externo. Su dolor es que hoy necesita semanas para sentirse segura usando el sistema, lo que le genera desconfianza al momento de suscribirse.
- **Tomás, mesero en la heladería de Marcela**: su objetivo es tomar pedidos y cobrar rápido en el turno, sin pensar en cómo funciona el sistema. Su dolor es que la curva de aprendizaje le hace cometer errores o ser lento las primeras semanas, lo que afecta el servicio en mesa.

## 4. Métricas de éxito

- Reducir el tiempo que tardan admin y staff en dominar el uso diario del sistema, hoy en ~2 semanas (línea base de `docs/ficha-producto.md`). **Pendiente de definir junto al responsable de producto**: a cuántos días/semanas se quiere bajar esa línea base, y cómo se va a medir (encuesta, tiempo hasta primera operación sin ayuda, tickets de soporte, etc.).
- Métricas de negocio ya establecidas en la ficha de producto, que esta iteración no debe empeorar: reducción del tiempo de cobro y cantidad de admins/negocios suscritos.

## 5. Alcance de esta iteración

Lista de mejoras consideradas para atacar la curva de aprendizaje, clasificadas con MoSCoW. Antes de clasificar se revisó el código (no solo la ficha): varios hallazgos cambiaron el alcance del Must #4 y agregaron notas de riesgo a los Must #1, #2 y #3 — ver detalle debajo de la tabla.

Los 4 "Must" (documentados en 5 historias en `docs/historias/`, porque el #3 se dividió en HU-003a/HU-003b por tamaño) forman un único flujo de punta a punta: **admin se registra → completa la configuración guiada del negocio → staff toma su primer pedido y cobra con ayuda contextual, sin quedarse bloqueado por un error confuso.** La prioridad P1/P2 dentro de cada historia es el orden de construcción sugerido, no una reclasificación MoSCoW: las 5 siguen siendo Must.

| # | Funcionalidad | MoSCoW |
|---|---|---|
| 1 | Checklist de primeros pasos en el dashboard del admin (negocio, menú, mesas, usuarios) | Must |
| 2 | Tour guiado interactivo en el primer login del admin, sobre ese mismo checklist | Must |
| 3 | Ayuda contextual ("?") en las pantallas de toma de pedido y caja, para staff (dividida en HU-003a y HU-003b por tamaño) | Must |
| 4 | Centralizar y pulir los mensajes de error de login, caja y pedidos (ya existen como fallback por acción, duplicados en 43 archivos; falta un servicio compartido y cubrir los huecos restantes) | Must |
| 5 | Dashboard de progreso de configuración ("% completado") | Should |
| 6 | Simplificar el flujo de apertura/cierre de caja (menos pasos) | Should |
| 7 | Atajos de teclado para toma de pedidos rápida | Should |
| 8 | Glosario/tooltips de términos del negocio (ej. "arqueo", "sesión de mesa") | Should |
| 9 | Centro de ayuda/FAQ con buscador dentro de la app | Could |
| 10 | Modo sandbox con datos de ejemplo para practicar sin afectar datos reales | Could |
| 11 | Plantillas predefinidas de menú/categorías para arranque rápido | Could |
| 12 | Rol "capacitación" con permisos limitados para practicar sin riesgo | Could |
| 16 | Sistema de diseño centralizado (design tokens, tipografía, espaciado, Atomic Design, componentes reutilizables, accesibilidad WCAG 2.2 AA) — documentado en HU-005 (épica) y HU-005a–HU-005f | Should |
| 13 | Video tutoriales cortos embebidos por módulo | Won't |
| 14 | Rediseño completo de la UI del módulo `tables` para simplificarlo | Won't |
| 15 | Gamificación/certificación del aprendizaje (puntos, insignias, niveles) | Won't |

**Hallazgos del código que ajustan el alcance:**

- **Must #4 se redefinió de "construir" a "centralizar y pulir".** Ya existe el patrón `this.api.extractError(err, 'No se pudo X')` con mensaje de fallback por acción, repetido en 43 archivos (`pos-terminal.store.ts`, `table.service.ts`, `dining-session.service.ts`, módulos de inventario y productos, entre otros). El trabajo real de esta iteración es extraerlo a un servicio compartido y completar los casos sin fallback, no crearlo desde cero.
- **Ya existe un onboarding de seguridad parcial** (cambio de contraseña obligatorio en el primer login, `mustChangePassword` en `auth.service.ts`, con checklist de reglas en vivo en `change-password.component.ts`). Los Must #1 y #2 deben construirse **aparte** de ese flujo, no extenderlo: su test (`auth.service.spec.ts`) está fallando hoy (auditoría §3) y es zona frágil (`core/auth`, guards, `dashboard/routes`). Si el checklist o el tour necesitan engancharse al login o a un guard de ruta, hay que crear primero un test de caracterización de ese flujo.
- **⚠️ El Must #3 toca pantallas dentro de `modules/tables`**, el módulo más grande y frágil del repo (43 041 líneas, 70 de 82 tests fallando hoy — auditoría §3 y §5). Antes de tocarlo conviene crear un test de caracterización de esas pantallas, según la regla de `CLAUDE.md`.
- Ya existe infraestructura reutilizable para los Must #1–#3: un patrón de tooltip con `position: fixed` (`tenant-sidebar.component.ts`) y un patrón de modal bloqueante montado una vez en `dashboard-layout.component.ts` (`platform-acceptance-modal.component.ts`). Conviene reusarlos en vez de crear mecanismos nuevos de tooltip/modal.
- **Sobre el ítem 16 (sistema de diseño):** `src/styles.css` ya documenta en sus propios comentarios 3 aplicaciones puntuales de un "sistema de diseño SkeiloPOS" (specs internas 095, 131 y 137, para auth, terminal de mesas y ajustes respectivamente), cada una con tokens redeclarados dentro de su propio tema (`.auth-theme`, etc.) en vez de usar una fuente única. Los comentarios referencian una carpeta `design/_ds/skeilopos-design-system-.../tokens/` que **no existe en este repositorio**: el diseño se entregó y aplicó fuera de control de versiones, y solo quedó el rastro en CSS duplicado. El ítem 16 no es un rediseño visual nuevo, sino centralizar lo que ya se construyó 3 veces por separado.
- **El ítem 16 es distinto del ítem 14 (Won't):** el 14 es rediseñar la experiencia del módulo `tables`; el 16 es extraer y estandarizar los tokens/componentes que ya existen (incluidos los de `tables`), sin cambiar su UX. No reabre el ítem 14.

## 6. Fuera de alcance

- **Video tutoriales cortos embebidos por módulo**: requiere producción audiovisual (guion, grabación, edición), que no es trabajo de ingeniería de esta iteración.
- **Rediseño completo de la UI del módulo `tables`**: es el módulo más grande y frágil del repo (ver `docs/auditoria-legado.md`); tocarlo a fondo sin antes estabilizar sus tests es un riesgo de regresión que esta iteración no debe asumir.
- **Gamificación/certificación del aprendizaje** (puntos, insignias, niveles): no cubre un flujo de punta a punta con valor inmediato, es una capa adicional sobre el onboarding base que esta iteración ya resuelve.
- **Centro de ayuda/FAQ con buscador, modo sandbox, plantillas de menú y rol de capacitación** (ítems 9 a 12): quedan como candidatos para una iteración futura una vez validado que el checklist, el tour y la ayuda contextual mueven la métrica de la sección 4.

## 7. Supuestos y riesgos

_(Lo que se asume sin validar y lo que podría salir mal.)_
