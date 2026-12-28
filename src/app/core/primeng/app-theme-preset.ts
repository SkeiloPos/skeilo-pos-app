import { definePreset, palette } from '@primeuix/themes';
import Lara from '@primeuix/themes/lara';

/**
 * ADR 0002 + HU-011 + ADR 0003/HU-015: preset Lara con dos personalizaciones,
 * ambas tokens oficiales del sistema de theming de Lara (no una paleta
 * paralela):
 *
 * 1. Color primario (violeta, `--color-primary` #7c3aed / `--color-primary-
 *    active` #6d28d9) en vez del esmeralda por defecto de Lara. Son los
 *    valores exactos de la escala "violet" de Tailwind para que el 600/700
 *    coincida con la marca sin inventar un valor nuevo.
 * 2. Paleta de superficie fijada a `slate` en los dos modos (pedido del
 *    usuario). Lara ya usa `slate` en claro por defecto, pero en oscuro usa
 *    `zinc` (ligeramente más neutro/frío, sin matiz azulado) -- se fija
 *    `slate` explícitamente en ambos para que no cambie de familia al
 *    alternar de modo.
 *
 * Desde HU-015, `src/styles/tokens.css` deja de tener su propia paleta y pasa
 * a ser un alias de las variables que este preset genera (`--p-*`), en ambos
 * modos.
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
        surface: palette('{slate}'),
      },
      dark: {
        // bugfix: Lara pinta el botón primario en modo oscuro con
        // {primary.400} (versión pálida/desaturada) + texto oscuro
        // ({surface.900}) -- convención propia de Lara para "aclarar" el
        // color en fondos oscuros, pero con la marca (violeta) se ve como un
        // botón deshabilitado en vez de la acción principal. Se usa el mismo
        // violeta vivo que en claro (contraste ya probado con texto blanco),
        // un escalón más claro que el reposo de luz (500 en vez de 600) para
        // no perder legibilidad sobre el fondo oscuro del tema.
        primary: {
          color: '{primary.500}',
          contrastColor: '#ffffff',
          hoverColor: '{primary.400}',
          activeColor: '{primary.300}',
        },
        surface: palette('{slate}'),
      },
    },
  },
});
