/**
 * jsdom no implementa `matchMedia`; algunos componentes de PrimeNG con overlay
 * (p. ej. `p-select`) lo consultan al abrirse. Sin este polyfill los tests que
 * abren su overlay lanzan `matchMedia is not a function`.
 */
export function polyfillMatchMedia(): void {
  try {
    if (window.matchMedia('(min-width: 0px)')) return;
  } catch {
    // jsdom no la implementa: cae al polyfill de abajo.
  }
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList;
}
