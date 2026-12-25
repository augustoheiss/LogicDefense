/**
 * Sekundo v3 — Global Semantic Design Tokens (Office / Adobe / Google Precision)
 *
 * Three calibrated themes selectable globally from any screen:
 *  - `light` (Claro Editorial): Google Workspace / Office daytime clarity
 *  - `dark`  (Escuro Studio):   Adobe / Figma low-glare precision workspace
 *  - `field` (Campo Contraste): High-contrast outdoor daylight legibility
 */

export type SekundoThemeMode = 'light' | 'dark' | 'field';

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
    },
  },
};
