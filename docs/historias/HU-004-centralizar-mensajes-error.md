# HU-004: Centralizar y pulir los mensajes de error de login, caja y pedidos

**Historia:** Como Marcela o Tomás (cualquier usuario del sistema), quiero que los mensajes de error que veo en login, caja y pedidos me digan claramente qué pasó y qué puedo hacer, para no quedarme bloqueado ni depender de soporte para entender un fallo.

## Prioridad y dependencias

- **Prioridad:** P1 (Must).
- **Dependencias:** ninguna — puede construirse en paralelo a las demás historias de esta iteración.

## Notas

- **No se construye desde cero.** Ya existe el patrón `this.api.extractError(err, 'No se pudo X')`, que intenta extraer el mensaje del backend y si no hay, usa un mensaje de fallback por acción. Está duplicado en **43 archivos** (`pos-terminal.store.ts`, `table.service.ts`, `dining-session.service.ts`, servicios de inventario y productos, entre otros).
- El trabajo de esta historia es: (1) extraer esa lógica a un servicio compartido (p. ej. `core/services/error-message.service.ts`) y (2) completar los casos de login, caja y pedidos que todavía no tienen un mensaje de fallback definido.
- **Mantener el alcance acotado a login, caja y pedidos** (lo que define el Must #4 en `docs/prd.md`). Migrar los 43 archivos de una sola vez se saldría del alcance de esta iteración y es candidato a una tarea de refactor aparte.
- **Corrección de revisión crítica:** login **ya está resuelto** y no debe tocarse como si fuera un hueco. `auth.service.ts` tiene un `loginError()` dedicado (spec 095, FR-012/SC-003) que colapsa 401 y 403 en el mensaje genérico **"Credenciales inválidas"** a propósito, para no revelar si un correo está registrado (evitar enumeración de usuarios). Un mensaje más específico como "Correo o contraseña incorrectos" **retrocedería esa decisión de seguridad** — no se debe cambiar sin una decisión explícita de producto/seguridad. El esfuerzo real de esta historia es en **caja y pedidos**, donde el patrón sí está disperso en 43 archivos sin servicio compartido.

## Criterios de aceptación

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
