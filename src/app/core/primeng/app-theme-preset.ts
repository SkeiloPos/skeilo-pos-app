import { definePreset } from '@primeuix/themes';
import Lara from '@primeuix/themes/lara';

/**
 * ADR 0002 + HU-011 + ADR 0003/HU-015: preset Lara con el color primario del
 * sistema (violeta, `--color-primary` #7c3aed / `--color-primary-active`
 * #6d28d9) en vez del esmeralda por defecto de Lara. Son los valores exactos
 * de la escala "violet" de Tailwind para que el 600/700 coincida con la marca
 * sin inventar un valor nuevo. Es la ÚNICA personalización del preset: desde
 * HU-015, `src/styles/tokens.css` deja de tener su propia paleta y pasa a ser
 * un alias de las variables que este preset genera (`--p-*`), en ambos modos
 * — así que no se agrega aquí ningún otro override (ni `colorScheme.dark`,
 * que Lara ya resuelve solo).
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
    colorScheme: {
      // Lara pinta el botón primario con {primary.500} en reposo (más claro/
      // desaturado que el violeta de marca). `tokens.css` usa el 600 como el
      // tono "normal" (`--color-primary`) y el 700 como el estado activo
      // (`--color-primary-active`), así que se corre un escalón: 600/700/800.
      light: {
        primary: {
          color: '{primary.600}',
          hoverColor: '{primary.700}',
          activeColor: '{primary.800}',
        },
      },
    },
  },
});
