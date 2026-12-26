/**
 * Color Tokens — Assistente Moeda Design System (Adaptive Dark / Light / Field)
 *
 * Calibrated across all three Sekundo v3 themes:
 * - `dark`  (Escuro Studio):   Default Assistente Moeda low-glare workspace
 * - `light` (Claro Editorial): High-clarity daylight spreadsheet & dashboard surfaces
 * - `field` (Campo Contraste): Maximum outdoor legibility with crisp dark borders
 *
 * On Web, `colors` resolves to live CSS custom properties (`var(--coin-*, <dark-fallback>)`)
 * so every screen, modal, and CAD widget updates atomically when the user toggles themes.
 * On Native/Node, `colors` holds canonical hex/rgba strings and `useCoinTheme()` provides
 * the reactive active palette.
 */

import React, { createContext, useContext, useEffect } from 'react';

export type CoinThemeMode = 'dark' | 'light' | 'field';

export interface CoinPalette {
  background: {
    primary: string;
    secondary: string;
    tertiary: string;
    elevated: string;
  };
  text: {
    primary: string;
    secondary: string;
    tertiary: string;
    disabled: string;
    inverse: string;
  };
  accent: {
    purple: string;
    purpleHover: string;
    purpleLight: string;
    purpleBorder: string;
  };
  success: {
    main: string;
    light: string;
    border: string;
  };
  warning: {
    main: string;
    light: string;
    border: string;
  };
  danger: {
    main: string;
    light: string;
    border: string;
  };
  info: {
    main: string;
    light: string;
    border: string;
  };
  border: {
    default: string;
    subtle: string;
    strong: string;
  };
  entryType: {
    revenue: string;
    deposit: string;
    waiver: string;
    expense: string;
    partner_in: string;
    partner_out: string;
  };
  chart: {
    primary: string;
    secondary: string;
    tertiary: string;
    quaternary: string;
    negative: string;
  };
}

export const COIN_PALETTES: Record<CoinThemeMode, CoinPalette> = {
  dark: {
    background: {
      primary: '#0d1117',
      secondary: '#161b22',
      tertiary: '#1c2128',
      elevated: '#21262d',
    },
    text: {
      primary: 'rgba(255, 255, 255, 0.92)',
      secondary: 'rgba(255, 255, 255, 0.65)',
      tertiary: 'rgba(255, 255, 255, 0.48)',
      disabled: 'rgba(255, 255, 255, 0.28)',
      inverse: '#0d1117',
    },
    accent: {
      purple: '#a855f7',
      purpleHover: '#9333ea',
      purpleLight: 'rgba(168, 85, 247, 0.15)',
      purpleBorder: 'rgba(168, 85, 247, 0.30)',
    },
    success: {
      main: '#10b981',
      light: 'rgba(16, 185, 129, 0.15)',
      border: 'rgba(16, 185, 129, 0.30)',
    },
    warning: {
      main: '#f59e0b',
      light: 'rgba(245, 158, 11, 0.15)',
      border: 'rgba(245, 158, 11, 0.30)',
    },
    danger: {
      main: '#ef4444',
      light: 'rgba(239, 68, 68, 0.10)',
      border: 'rgba(239, 68, 68, 0.24)',
    },
    info: {
      main: '#3b82f6',
      light: 'rgba(59, 130, 246, 0.15)',
      border: 'rgba(59, 130, 246, 0.30)',
    },
    border: {
      default: 'rgba(255, 255, 255, 0.08)',
      subtle: 'rgba(255, 255, 255, 0.04)',
      strong: 'rgba(255, 255, 255, 0.15)',
    },
    entryType: {
      revenue: '#10b981',
      deposit: '#3b82f6',
      waiver: '#f59e0b',
      expense: '#ef4444',
      partner_in: '#06b6d4',
      partner_out: '#f97316',
    },
    chart: {
      primary: '#a855f7',
      secondary: '#10b981',
      tertiary: '#3b82f6',
      quaternary: '#f59e0b',
      negative: '#ef4444',
    },
  },

  light: {
    background: {
      primary: '#F6F8FB',
      secondary: '#FFFFFF',
      tertiary: '#EEF2F6',
      elevated: '#FFFFFF',
    },
    text: {
      primary: '#0F172A',
      secondary: '#334155',
      tertiary: '#64748B',
      disabled: '#94A3B8',
      inverse: '#FFFFFF',
    },
    accent: {
      purple: '#7C3AED',
      purpleHover: '#6D28D9',
      purpleLight: '#EDE9FE',
      purpleBorder: '#C4B5FD',
    },
    success: {
      main: '#047857',
      light: '#D1FAE5',
      border: '#6EE7B7',
    },
    warning: {
      main: '#B45309',
      light: '#FEF3C7',
      border: '#FCD34D',
    },
    danger: {
      main: '#B91C1C',
      light: '#FEE2E2',
      border: '#FCA5A5',
    },
    info: {
      main: '#1D4ED8',
      light: '#DBEAFE',
      border: '#93C5FD',
    },
    border: {
      default: '#DCE3EC',
      subtle: '#E2E8F0',
      strong: '#B8C4D4',
    },
    entryType: {
      revenue: '#047857',
      deposit: '#1D4ED8',
      waiver: '#B45309',
      expense: '#B91C1C',
      partner_in: '#0E7490',
      partner_out: '#C2410C',
    },
    chart: {
      primary: '#7C3AED',
      secondary: '#047857',
      tertiary: '#1D4ED8',
      quaternary: '#B45309',
      negative: '#B91C1C',
    },
  },

  field: {
    background: {
      primary: '#FFFFFF',
      secondary: '#FFFFFF',
      tertiary: '#F1F5F9',
      elevated: '#FFFFFF',
    },
    text: {
      primary: '#020617',
      secondary: '#0F172A',
      tertiary: '#334155',
      disabled: '#64748B',
      inverse: '#FFFFFF',
    },
    accent: {
      purple: '#5B21B6',
      purpleHover: '#4C1D95',
      purpleLight: '#DDD6FE',
      purpleBorder: '#4C1D95',
    },
    success: {
      main: '#065F46',
      light: '#A7F3D0',
      border: '#065F46',
    },
    warning: {
      main: '#92400E',
      light: '#FDE68A',
      border: '#92400E',
    },
    danger: {
      main: '#991B1B',
      light: '#FECACA',
      border: '#991B1B',
    },
    info: {
      main: '#1E3A8A',
      light: '#DBEAFE',
      border: '#1E3A8A',
    },
    border: {
      default: '#0F172A',
      subtle: '#CBD5E1',
      strong: '#020617',
    },
    entryType: {
      revenue: '#065F46',
      deposit: '#1E3A8A',
      waiver: '#92400E',
      expense: '#991B1B',
      partner_in: '#155E75',
      partner_out: '#9A3412',
    },
    chart: {
      primary: '#5B21B6',
      secondary: '#065F46',
      tertiary: '#1E3A8A',
      quaternary: '#92400E',
      negative: '#991B1B',
    },
  },
};

const CSS_VAR_MAP: Array<[string, (p: CoinPalette) => string]> = [
  ['--coin-bg-primary', (p) => p.background.primary],
  ['--coin-bg-secondary', (p) => p.background.secondary],
  ['--coin-bg-tertiary', (p) => p.background.tertiary],
  ['--coin-bg-elevated', (p) => p.background.elevated],
  ['--coin-text-primary', (p) => p.text.primary],
  ['--coin-text-secondary', (p) => p.text.secondary],
  ['--coin-text-tertiary', (p) => p.text.tertiary],
  ['--coin-text-disabled', (p) => p.text.disabled],
  ['--coin-text-inverse', (p) => p.text.inverse],
  ['--coin-accent-purple', (p) => p.accent.purple],
  ['--coin-accent-purple-hover', (p) => p.accent.purpleHover],
  ['--coin-accent-purple-light', (p) => p.accent.purpleLight],
  ['--coin-accent-purple-border', (p) => p.accent.purpleBorder],
  ['--coin-success-main', (p) => p.success.main],
  ['--coin-success-light', (p) => p.success.light],
  ['--coin-success-border', (p) => p.success.border],
  ['--coin-warning-main', (p) => p.warning.main],
  ['--coin-warning-light', (p) => p.warning.light],
  ['--coin-warning-border', (p) => p.warning.border],
  ['--coin-danger-main', (p) => p.danger.main],
  ['--coin-danger-light', (p) => p.danger.light],
  ['--coin-danger-border', (p) => p.danger.border],
  ['--coin-info-main', (p) => p.info.main],
  ['--coin-info-light', (p) => p.info.light],
  ['--coin-info-border', (p) => p.info.border],
  ['--coin-border-default', (p) => p.border.default],
  ['--coin-border-subtle', (p) => p.border.subtle],
  ['--coin-border-strong', (p) => p.border.strong],
  ['--coin-entry-revenue', (p) => p.entryType.revenue],
  ['--coin-entry-deposit', (p) => p.entryType.deposit],
  ['--coin-entry-waiver', (p) => p.entryType.waiver],
  ['--coin-entry-expense', (p) => p.entryType.expense],
  ['--coin-entry-partner-in', (p) => p.entryType.partner_in],
  ['--coin-entry-partner-out', (p) => p.entryType.partner_out],
  ['--coin-chart-primary', (p) => p.chart.primary],
  ['--coin-chart-secondary', (p) => p.chart.secondary],
  ['--coin-chart-tertiary', (p) => p.chart.tertiary],
  ['--coin-chart-quaternary', (p) => p.chart.quaternary],
  ['--coin-chart-negative', (p) => p.chart.negative],
];

export function getCoinPalette(mode: CoinThemeMode = 'dark'): CoinPalette {
  return COIN_PALETTES[mode] || COIN_PALETTES.dark;
}

/**
 * Applies all `--coin-*` CSS custom properties onto `document.documentElement` (Web).
 */
export function applyCoinThemeToDocument(mode: CoinThemeMode): void {
  if (typeof document === 'undefined' || !document.documentElement) return;
  const palette = getCoinPalette(mode);
  const root = document.documentElement;
  root.setAttribute('data-coin-theme', mode);
  for (const [cssVar, getter] of CSS_VAR_MAP) {
    root.style.setProperty(cssVar, getter(palette));
  }
}

const IS_BROWSER_WEB =
  typeof document !== 'undefined' && typeof window !== 'undefined';

function tok(cssVar: string, fallback: string): string {
  return IS_BROWSER_WEB ? `var(${cssVar}, ${fallback})` : fallback;
}

const d = COIN_PALETTES.dark;

/**
 * Canonical Assistente Moeda color tokens.
 * - On Web: dynamically reflects the active Sekundo theme (`dark` | `light` | `field`) via CSS vars.
 * - On Native / Node: static dark palette defaults (use `useCoinTheme()` for reactive native palettes).
 */
export const colors: CoinPalette = {
  background: {
    primary: tok('--coin-bg-primary', d.background.primary),
    secondary: tok('--coin-bg-secondary', d.background.secondary),
    tertiary: tok('--coin-bg-tertiary', d.background.tertiary),
    elevated: tok('--coin-bg-elevated', d.background.elevated),
  },
  text: {
    primary: tok('--coin-text-primary', d.text.primary),
    secondary: tok('--coin-text-secondary', d.text.secondary),
    tertiary: tok('--coin-text-tertiary', d.text.tertiary),
    disabled: tok('--coin-text-disabled', d.text.disabled),
    inverse: tok('--coin-text-inverse', d.text.inverse),
  },
  accent: {
    purple: tok('--coin-accent-purple', d.accent.purple),
    purpleHover: tok('--coin-accent-purple-hover', d.accent.purpleHover),
    purpleLight: tok('--coin-accent-purple-light', d.accent.purpleLight),
    purpleBorder: tok('--coin-accent-purple-border', d.accent.purpleBorder),
  },
  success: {
    main: tok('--coin-success-main', d.success.main),
    light: tok('--coin-success-light', d.success.light),
    border: tok('--coin-success-border', d.success.border),
  },
  warning: {
    main: tok('--coin-warning-main', d.warning.main),
    light: tok('--coin-warning-light', d.warning.light),
    border: tok('--coin-warning-border', d.warning.border),
  },
  danger: {
    main: tok('--coin-danger-main', d.danger.main),
    light: tok('--coin-danger-light', d.danger.light),
    border: tok('--coin-danger-border', d.danger.border),
  },
  info: {
    main: tok('--coin-info-main', d.info.main),
    light: tok('--coin-info-light', d.info.light),
    border: tok('--coin-info-border', d.info.border),
  },
  border: {
    default: tok('--coin-border-default', d.border.default),
    subtle: tok('--coin-border-subtle', d.border.subtle),
    strong: tok('--coin-border-strong', d.border.strong),
  },
  entryType: {
    revenue: tok('--coin-entry-revenue', d.entryType.revenue),
    deposit: tok('--coin-entry-deposit', d.entryType.deposit),
    waiver: tok('--coin-entry-waiver', d.entryType.waiver),
    expense: tok('--coin-entry-expense', d.entryType.expense),
    partner_in: tok('--coin-entry-partner-in', d.entryType.partner_in),
    partner_out: tok('--coin-entry-partner-out', d.entryType.partner_out),
  },
  chart: {
    primary: tok('--coin-chart-primary', d.chart.primary),
    secondary: tok('--coin-chart-secondary', d.chart.secondary),
    tertiary: tok('--coin-chart-tertiary', d.chart.tertiary),
    quaternary: tok('--coin-chart-quaternary', d.chart.quaternary),
    negative: tok('--coin-chart-negative', d.chart.negative),
  },
};

export interface CoinThemeContextValue {
  mode: CoinThemeMode;
  isDark: boolean;
  palette: CoinPalette;
}

const CoinThemeContext = createContext<CoinThemeContextValue>({
  mode: 'dark',
  isDark: true,
  palette: COIN_PALETTES.dark,
});

export function CoinThemeProvider({
  mode = 'dark',
  children,
}: {
  mode?: CoinThemeMode;
  children: React.ReactNode;
}) {
  useEffect(() => {
    applyCoinThemeToDocument(mode);
  }, [mode]);

  const palette = getCoinPalette(mode);
  return React.createElement(
    CoinThemeContext.Provider,
    { value: { mode, isDark: mode === 'dark', palette } },
    children
  );
}

export function useCoinTheme(): CoinThemeContextValue {
  return useContext(CoinThemeContext);
}
