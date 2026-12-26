/**
 * Theme Barrel — Assistente Moeda Design System
 *
 * Re-exports all theme tokens for convenient single-import usage:
 *   import { colors, spacing, radius, typography, shadows } from '@coin/theme';
 */

export {
  colors,
  COIN_PALETTES,
  getCoinPalette,
  applyCoinThemeToDocument,
  CoinThemeProvider,
  useCoinTheme,
} from './colors';
export type { CoinThemeMode, CoinPalette, CoinThemeContextValue } from './colors';
export { spacing, radius } from './spacing';
export { typography, fontFamily, monoFamily } from './typography';
export { shadows } from './shadows';
