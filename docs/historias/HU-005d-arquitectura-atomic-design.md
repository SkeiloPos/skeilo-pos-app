# HU-005d: Reorganizar componentes bajo Atomic Design

**Historia:** Como equipo de desarrollo de SkeiloPOS, quiero que los componentes de interfaz estén organizados bajo una arquitectura modular (átomos, moléculas, organismos, templates, pages), para encontrar y reusar componentes existentes en vez de crear uno nuevo cada vez que no se sabe que ya existe.

## Prioridad y dependencias

- **Prioridad:** P3 dentro de HU-005 (Should).
- **Dependencias:** requiere HU-005a, HU-005b y HU-005c (los componentes de cada capa consumen tokens de color, espaciado y tipografía ya centralizados).

## Notas

- Hoy no existe `components/ui/` ni ninguna carpeta con esta organización. Los componentes reutilizables viven sueltos en `src/app/shared/` (`icon`, `icon-lucide`, `icon-mi`, `feedback` [toast, confirm-dialog], `charts`, `pagination`, `money-input`, `password-input`, `searchable-select`).
- Esta historia es de **reorganización y convención**, no de reescribir esos componentes desde cero: el inventario de `src/app/shared/` es el punto de partida para clasificar en átomos/moléculas/organismos.
- **Pregunta abierta (no se asume):** si la reorganización implica mover físicamente las carpetas de `src/app/shared/` o solo documentar la clasificación sin mover archivos en una primera etapa — se decide en spec técnica para no generar un diff masivo de movimiento de archivos sin necesidad.

## Criterios de aceptación

```gherkin
Escenario: Flujo feliz — un desarrollador encuentra un componente existente antes de crear uno nuevo
  Dado que existe la clasificación Atomic Design documentada (átomos: botón, input, icono; moléculas: campo de búsqueda; organismos: header, tabla)
  Cuando un desarrollador necesita un campo de búsqueda para una pantalla nueva
  Entonces encuentra la molécula "campo de búsqueda" ya clasificada y la reutiliza, en vez de construir un input y un ícono sueltos desde cero

Escenario: Caso de error — se crea un componente que ya existe en otra capa
  Dado que ya existe el átomo "botón primario" documentado
  Cuando un desarrollador crea un nuevo componente de botón con el mismo comportamiento visual
  Entonces la revisión de código lo marca como componente duplicado y exige reusar el átomo existente
```
