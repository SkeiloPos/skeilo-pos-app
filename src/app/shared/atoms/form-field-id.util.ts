let nextId = 0;

/** Autogenera un `id` único para asociar `<label for>` con su control cuando
 *  el consumidor no pasó uno explícito (HU-006a, specs/HU-006a/spec.md R8).
 *  Compartido entre `app-input` y `app-textarea` para no duplicar el mismo
 *  contador en cada componente. */
export function nextFormFieldId(prefix: string): string {
  return `${prefix}-${++nextId}`;
}
