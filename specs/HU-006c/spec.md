# Spec: HU-006c — Date Picker y Upload Field

## 1. Contexto

Cierra la épica HU-006. Ya existen 9 de los 10 componentes pedidos (HU-006a/b). Quedan los 2 más
complejos: un selector de fecha y un campo de carga de archivos.

Ya existe `app-order-date-filter` (`modules/orders/components/`), un calendario de **rango** de
fechas específico del módulo de Órdenes (con atajos "Hoy"/"Ayer"/etc. y bloqueo de fechas
futuras) — no se toca. `app-date-picker` de esta historia es más simple a propósito: un solo
día, sin atajos ni restricción de futuro por defecto (un consumidor que necesite acotar el rango
usa `minDate`/`maxDate`, ver R1).

**Decisión D1 (confirmada con el usuario):** `app-date-picker` dibuja su propio calendario
(botón + panel desplegable mes a mes), no un `<input type="date">` nativo — un nativo se ve
distinto en cada navegador/SO, rompiendo la consistencia visual que es el objetivo de toda la
épica HU-006.

**Decisión D2 (confirmada con el usuario):** `app-upload-field` acepta un solo archivo a la vez
(`ControlValueAccessor<File | null>`), con zona de arrastrar-y-soltar o clic para elegir. No sube
nada a un servidor — mismo criterio que la búsqueda remota opt-in de `searchable-select`: el
control captura el dato, el consumidor decide qué hacer con él (ver `tenant-info.component.ts`,
que ya sube el logo del tenant a R2 con su propio `(change)` manual; este componente generaliza
esa zona de carga sin acoplarla a R2 ni a ningún endpoint).

## 2. Criterios de aceptación

```gherkin
Escenario: Flujo feliz — elegir una fecha del calendario
  Dado que existe `app-date-picker` con un botón que abre un calendario mes a mes
  Cuando el usuario hace clic en un día del mes visible
  Entonces el calendario se cierra, el botón muestra la fecha elegida y el valor ISO (`yyyy-MM-dd`) se notifica vía ControlValueAccessor

Escenario: Caso de error — soltar un archivo sobre la zona de carga
  Dado que existe `app-upload-field` con una zona de arrastrar-y-soltar
  Cuando el usuario suelta un archivo sobre la zona
  Entonces el componente lo captura como `File` (sin subirlo a ningún servidor) y muestra su nombre con un botón para quitarlo
```

## 3. Reglas de negocio

- **R1. `DatePicker`:** `ControlValueAccessor<string>` (ISO `yyyy-MM-dd`, igual formato que
  `<input type="date">` nativo — mismo valor, para que un consumidor pueda migrar sin convertir
  formatos). `label`, `placeholder` (default `"Elegir fecha"`), `helperText`, `errorMessage`,
  `invalid`, `minDate`/`maxDate` (ISO, opcionales — sin ellos, cualquier fecha es elegible; no hay
  bloqueo de fechas futuras por defecto, a diferencia de `app-order-date-filter`, que sí lo
  impone porque su caso de uso real — filtrar órdenes ya cobradas — nunca necesita una fecha
  futura). Botón con ícono de calendario (`app-icon-mi` `calendar_month`, ya en el catálogo) +
  fecha elegida o `placeholder`. El panel usa el mismo patrón de teclado que `app-select`
  (Escape cierra, clic fuera cierra) más navegación de mes con ‹/› (sin repetir la aritmética de
  calendario de `order-date-filter.component.ts` palabra por palabra — misma idea, implementación
  propia y más simple al ser un solo día, no un rango con `pendingFrom`).
- **R2. `DatePicker`, "hoy":** se calcula con `new Date()` del navegador, no con `TenantDatePipe`
  — ese pipe depende del tenant autenticado (`core/`), y este componente vive en `shared/atoms/`
  sin esa dependencia (mismo motivo por el que `Input`/`Textarea` no dependen de nada de
  `core/`). Un consumidor que necesite "hoy en la zona del tenant" sigue usando
  `app-order-date-filter` para ese caso, o resuelve el valor inicial él mismo antes de pasarlo.
- **R3. `UploadField`:** `ControlValueAccessor<File | null>`. `accept` (string, tipo MIME/extensión
  tal como lo acepta el atributo `accept` nativo, ej. `"image/*"`), `maxSizeMb` (opcional; si el
  archivo elegido/soltado supera el límite, se rechaza y se muestra `errorMessage` interno — ver
  R4), `label`, `helperText`, `errorMessage` (externo, de un formulario padre — convive con el
  interno de tamaño, ver R4), `invalid`, `disabled` (CVA).
- **R4. `UploadField`, validación de tamaño:** si `maxSizeMb` está definido y el archivo elegido
  lo supera, el componente **no** llama a `onChange` (el valor del CVA no cambia) y muestra un
  mensaje de error propio ("El archivo supera los N MB") en el mismo lugar que `errorMessage` —
  si el consumidor también pasó un `errorMessage` por fuera, el interno tiene prioridad mientras
  esté activo (son mutuamente excluyentes en el tiempo, no se concatenan).
- **R5. `UploadField`, interacción:** clic en la zona abre el selector nativo de archivos
  (`<input type="file" class="hidden">`, mismo patrón ya usado en
  `tenant-info.component.ts`); arrastrar un archivo sobre la zona la resalta (`dragover`/
  `dragleave`); soltarlo (`drop`) lo captura igual que el selector. Con un archivo ya elegido, se
  muestra su nombre + tamaño legible (`KB`/`MB`) y un botón "✕" que limpia el valor (mismo
  criterio que el botón de limpiar de `app-search-field`, HU-006b: aparece condicionado a un
  estado, sin toggle aparte).
- **R6.** Ningún radio de borde al 100%: `DatePicker` (botón y panel) y `UploadField` (zona de
  carga) usan `--radius-md`, igual que `Input`/`Select` — son controles de ancho completo tipo
  campo, mismo criterio de HU-006a/b.
- **R7.** Accesibilidad: `DatePicker` asocia `<label for>` con id autogenerado
  (`nextFormFieldId`), `aria-invalid`/`aria-describedby` igual que el resto de la biblioteca; el
  panel usa `role="dialog"` con `aria-label="Elegir fecha"` (mismo patrón que
  `order-date-filter.component.ts`). `UploadField` usa un `<label>` envolvente sobre toda la zona
  (clic en cualquier parte abre el selector, sin un `<label for>` separado — el `<input
  type="file">` vive dentro del `<label>`, igual patrón que `tenant-info.component.ts`).
- **R8.** No se adopta en ninguna pantalla existente (ver HU-006, alcance) — no se toca
  `app-order-date-filter` ni `tenant-info.component.ts`.

## 4. Contrato

```ts
// shared/atoms/date-picker/date-picker.component.ts — implementa ControlValueAccessor<string>
export class DatePickerComponent implements ControlValueAccessor {
  @Input() label?: string;
  @Input() placeholder = 'Elegir fecha';
  @Input() helperText?: string;
  @Input() errorMessage?: string;
  @Input() invalid = false;
  @Input() minDate?: string;  // ISO yyyy-MM-dd
  @Input() maxDate?: string;  // ISO yyyy-MM-dd
  @Input() id?: string;
  readonly value = signal('');     // ISO yyyy-MM-dd, '' = sin elegir
  readonly disabled = signal(false);
  readonly open = signal(false);
}
```

```ts
// shared/atoms/upload-field/upload-field.component.ts — implementa ControlValueAccessor<File | null>
export class UploadFieldComponent implements ControlValueAccessor {
  @Input() accept?: string;
  @Input() maxSizeMb?: number;
  @Input() label?: string;
  @Input() helperText?: string;
  @Input() errorMessage?: string;
  @Input() invalid = false;
  @Input() id?: string;
  readonly file = signal<File | null>(null);
  readonly disabled = signal(false);
  readonly dragOver = signal(false);
  readonly sizeError = signal<string | null>(null);  // R4, interno
}
```

**Tokens consumidos (todos ya existentes, ninguno nuevo):** `--radius-md`, `--color-primary*`,
`--color-surface*`, `--color-border*`, `--color-text-*`, `--color-error*`.

## 5. Fuera de alcance

- Adopción en pantallas existentes, incluida la migración de `tenant-info.component.ts` a
  `app-upload-field` o de `app-order-date-filter` a `app-date-picker` (ver HU-006).
- Selección de rango de fechas en `DatePicker` (eso lo sigue resolviendo
  `app-order-date-filter`, sin tocar).
- Múltiples archivos en `UploadField` (confirmado con el usuario: un solo archivo).
- Subida real del archivo a un servidor/R2 — el componente solo captura el `File` (R3).
- Vista previa de imagen dentro de `UploadField` — solo nombre + tamaño, sin miniatura (no
  pedido; se puede agregar en una historia de adopción si se necesita).

## 6. Preguntas abiertas

Ninguna (Date Picker de un solo día con calendario propio, y Upload Field de un solo archivo con
drag&drop, ya confirmados con el usuario antes de escribir esta spec).
