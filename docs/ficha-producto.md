# Ficha de Producto: SkeiloPOS

> Fuente de verdad del producto, construida a partir de `docs/auditoria-legado.md`, el código y una entrevista con el responsable del producto. Ver `CLAUDE.md` para el orden de fuentes de verdad del proyecto.

## 1. ¿Qué problema resuelve hoy?

Centraliza y agiliza la operación completa del local: tomar el pedido en mesa, enviarlo a cocina, cobrar y cuadrar caja, todo en un solo sistema — en lugar de depender de papel, hojas sueltas o herramientas desconectadas.

## 2. ¿Para quién? (usuario principal, en concreto)

Tres usuarios principales, cada uno con su rol en el flujo:

- **Admin/dueño del negocio**: configura y supervisa el negocio, consulta reportes de ventas y caja.
- **Staff operativo** (mesero, cajero, cocina): gestiona la caja y crea los pedidos día a día.
- **Comensal final**: pide desde la mesa vía QR, sin necesidad de staff para tomar el pedido.

## 3. ¿Cómo lo usan hoy y qué les sigue doliendo?

- El admin usa el producto para consultar reportes de ventas y caja.
- El staff lo usa para gestionar cajas y crear pedidos.
- El comensal lo usa para pedir desde la mesa (flujo simple, sin fricción reportada).

El MVP resuelve el problema funcionalmente, pero el dolor actual es la **curva de aprendizaje**: a admin y staff les está tomando alrededor de **2 semanas** dominar el sistema. El comensal es la excepción, porque su flujo es mucho más simple.

## 4. ¿Qué hace el producto hoy, en una frase?

SkeiloPOS es un sistema POS SaaS multi-tenant que cubre todo el ciclo mesa → pedido → cocina → cobro → caja → inventario, incluyendo un menú QR para que el comensal pida directo desde la mesa.

## 5. ¿Cómo sabemos que funciona? (métrica real)

- Reducción del tiempo de cobro.
- Cantidad de admins/negocios que usan el sistema y se suscriben a un plan.

## 6. ¿Qué NO es este producto?

- **No es una app de delivery ni un marketplace**: no conecta con repartidores externos ni es un marketplace multi-negocio para el comensal; el QR es solo para la mesa del propio negocio.
- **No es genérico para cualquier retail**: está pensado específicamente para restauración/heladerías con mesas y cocina, no para retail genérico sin ese flujo (tienda, e-commerce, etc).
