import { definePreset } from '@primeuix/themes';
import Lara from '@primeuix/themes/lara';

/**
 * ADR 0002 + HU-011: preset Lara con el color primario del sistema (violeta,
 * `--color-primary` #7c3aed / `--color-primary-active` #6d28d9 de
 * `src/styles/tokens.css`) en vez del esmeralda por defecto de Lara. Son los
 * valores exactos de la escala "violet" de Tailwind — la misma que ya usa
 * `tokens.css` — para que el 600/700 coincida con la marca sin inventar un
 * valor nuevo. El resto del preset (colorScheme, superficies, componentes)
 * queda tal cual lo trae Lara: solo se pidió conservar el color primario, no
 * igualar toda la paleta.
 */
export const AppLaraPreset = definePreset(Lara, {
  semantic: {
    primary: {
      50: '#f5f3ff',
      100: '#ede9fe',
      200: '#ddd6fe',
      300: '#c4b5fd',
      400: '#a78bfa',
      500: '#8b5cf6',
      600: '#7c3aed',
      700: '#6d28d9',
      800: '#5b21b6',
      900: '#4c1d95',
      950: '#2e1065',
    },
  },
});
