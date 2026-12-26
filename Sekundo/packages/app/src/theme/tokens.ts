/**
 * Sekundo v3 — Global Semantic Design Tokens (Office / Adobe / Google Precision)
 *
 * Three calibrated themes selectable globally from any screen:
 *  - `light` (Claro Editorial): Google Workspace / Office daytime clarity
 *  - `dark`  (Escuro Studio):   Adobe / Figma low-glare precision workspace
 *  - `field` (Campo Contraste): High-contrast outdoor daylight legibility
 */

export type SekundoThemeMode = 'light' | 'dark' | 'field';

export type SekundoTone = 'neutral' | 'accent' | 'emerald' | 'amber' | 'violet' | 'danger';

export const SEKUNDO_SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const SEKUNDO_RADIUS = {
  sm: 6,
  md: 8,
  lg: 12,
  xl: 16,
  pill: 999,
} as const;

export interface SekundoThemeTokens {
  mode: SekundoThemeMode;
  isDark: boolean;
  label: string;
  colors: {
    canvas: string;
    rail: string;
    surface: string;
    surfaceHover: string;
    surfaceMuted: string;
    inputBg: string;
    inputBorder: string;
    focusRing: string;
    rowHover: string;
    rowSelected: string;
    border: string;
    borderStrong: string;
    inkPrimary: string;
    inkSecondary: string;
    inkMuted: string;
    accent: string;
    accentSoft: string;
    accentInk: string;
    emerald: string;
    emeraldSoft: string;
    amber: string;
    amberSoft: string;
    violet: string;
    violetSoft: string;
    danger: string;
    dangerSoft: string;
    kbdBg: string;
    kbdBorder: string;
    overlay: string;
    // CVD-safe cartographic semantics (Blue / Emerald / Amber / Slate)
    mapPrimary: string;
    mapDone: string;
    mapPending: string;
    mapAlert: string;
  };
}

export const SEKUNDO_THEMES: Record<SekundoThemeMode, SekundoThemeTokens> = {
  light: {
    mode: 'light',
    isDark: false,
    label: 'Claro',
    colors: {
      canvas: '#F6F8FB',
      rail: '#EDF1F7',
      surface: '#FFFFFF',
      surfaceHover: '#F1F5FA',
      surfaceMuted: '#EEF2F6',
      inputBg: '#FFFFFF',
      inputBorder: '#CBD5E1',
      focusRing: 'rgba(29, 78, 216, 0.28)',
      rowHover: '#F8FAFC',
      rowSelected: '#EFF6FF',
      border: '#DCE3EC',
      borderStrong: '#B8C4D4',
      inkPrimary: '#0F172A',
      inkSecondary: '#334155',
      inkMuted: '#64748B',
      accent: '#1D4ED8',
      accentSoft: '#DBEAFE',
      accentInk: '#FFFFFF',
      emerald: '#047857',
      emeraldSoft: '#D1FAE5',
      amber: '#B45309',
      amberSoft: '#FEF3C7',
      violet: '#6D28D9',
      violetSoft: '#EDE9FE',
      danger: '#B91C1C',
      dangerSoft: '#FEE2E2',
      kbdBg: '#F1F5F9',
      kbdBorder: '#CBD5E1',
      overlay: 'rgba(15, 23, 42, 0.45)',
      mapPrimary: '#1D4ED8',
      mapDone: '#059669',
      mapPending: '#D97706',
      mapAlert: '#475569',
    },
  },
  dark: {
    mode: 'dark',
    isDark: true,
    label: 'Escuro',
    colors: {
      canvas: '#0D1117',
      rail: '#11161E',
      surface: '#161C26',
      surfaceHover: '#1D2533',
      surfaceMuted: '#121821',
      inputBg: '#0F141D',
      inputBorder: '#2D3A4E',
      focusRing: 'rgba(59, 130, 246, 0.35)',
      rowHover: '#1A2230',
      rowSelected: 'rgba(59, 130, 246, 0.14)',
      border: '#263040',
      borderStrong: '#3B485E',
      inkPrimary: '#F1F5F9',
      inkSecondary: '#CBD5E1',
      inkMuted: '#8B9BB2',
      accent: '#3B82F6',
      accentSoft: 'rgba(59, 130, 246, 0.16)',
      accentInk: '#FFFFFF',
      emerald: '#10B981',
      emeraldSoft: 'rgba(16, 185, 129, 0.16)',
      amber: '#F59E0B',
      amberSoft: 'rgba(245, 158, 11, 0.16)',
      violet: '#A78BFA',
      violetSoft: 'rgba(167, 139, 250, 0.16)',
      danger: '#F87171',
      dangerSoft: 'rgba(248, 113, 113, 0.16)',
      kbdBg: '#1E2736',
      kbdBorder: '#334155',
      overlay: 'rgba(2, 6, 23, 0.72)',
      mapPrimary: '#3B82F6',
      mapDone: '#10B981',
      mapPending: '#F59E0B',
      mapAlert: '#94A3B8',
    },
  },
  field: {
    mode: 'field',
    isDark: false,
    label: 'Campo',
    colors: {
      canvas: '#FFFFFF',
      rail: '#F1F5F9',
      surface: '#FFFFFF',
      surfaceHover: '#E2E8F0',
      surfaceMuted: '#F8FAFC',
      inputBg: '#FFFFFF',
      inputBorder: '#0F172A',
      focusRing: 'rgba(30, 58, 138, 0.40)',
      rowHover: '#F1F5F9',
      rowSelected: '#DBEAFE',
      border: '#0F172A',
      borderStrong: '#020617',
      inkPrimary: '#020617',
      inkSecondary: '#0F172A',
      inkMuted: '#334155',
      accent: '#1E3A8A',
      accentSoft: '#DBEAFE',
      accentInk: '#FFFFFF',
      emerald: '#065F46',
      emeraldSoft: '#A7F3D0',
      amber: '#92400E',
      amberSoft: '#FDE68A',
      violet: '#4C1D95',
      violetSoft: '#DDD6FE',
      danger: '#991B1B',
      dangerSoft: '#FECACA',
      kbdBg: '#E2E8F0',
      kbdBorder: '#0F172A',
      overlay: 'rgba(2, 6, 23, 0.60)',
      mapPrimary: '#1E3A8A',
      mapDone: '#065F46',
      mapPending: '#B45309',
      mapAlert: '#0F172A',
    },
  },
};

export function getToneColors(
  theme: SekundoThemeTokens,
  tone: SekundoTone
): { fg: string; bg: string; border: string } {
  const c = theme.colors;
  switch (tone) {
    case 'accent':
      return { fg: c.accent, bg: c.accentSoft, border: c.accent };
    case 'emerald':
      return { fg: c.emerald, bg: c.emeraldSoft, border: c.emerald };
    case 'amber':
      return { fg: c.amber, bg: c.amberSoft, border: c.amber };
    case 'violet':
      return { fg: c.violet, bg: c.violetSoft, border: c.violet };
    case 'danger':
      return { fg: c.danger, bg: c.dangerSoft, border: c.danger };
    default:
      return { fg: c.inkSecondary, bg: c.surfaceMuted, border: c.border };
  }
}
