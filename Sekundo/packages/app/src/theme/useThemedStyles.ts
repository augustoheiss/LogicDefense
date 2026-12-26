/**
 * Sekundo v3 — Semantic StyleSheet Theme Adapter (`useThemedStyles.ts`)
 *
 * Maps legacy dark-only React Native `StyleSheet` definitions cleanly onto the active
 * Sekundo v3 theme (`light` Claro Editorial, `dark` Escuro Studio, `field` Alto Contraste Campo).
 *
 * Smart contrast preservation:
 * - If a style object declares a solid chromatic fill (`#1D4ED8`, `#3B82F6`, `#10B981`, `#059669`,
 *   `#EF4444`, `#DC2626`, `#6366F1`, `#8B5CF6`, `#0284C7`, `#D97706`, `#F59E0B`), light text
 *   (`#FFFFFF`, `#F8FAFC`) inside that SAME style object stays high-contrast (`#FFFFFF` or `#020617`).
 * - Surface backgrounds (`#0B1120`, `#0F172A`, `#1E293B`, `#111827`, etc.) remap cleanly to
 *   `canvas`, `surface`, `surfaceMuted`, `inputBg`, and `border` of the active theme!
 */

import { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { useSekundoTheme } from './ThemeContext';
import type { SekundoThemeTokens } from './tokens';

const CANVAS_HEXES = new Set([
  '#020617', '#05080f', '#07090e', '#080c14', '#090d16', '#0a0d14', '#0a0f1a',
  '#0b0f19', '#0b1120', '#0b1220', '#0c0e15', '#0c1220', '#0d1117', '#0f172a',
  '#10141f', '#111827', '#0a0e17', '#090e1a', '#060a14',
]);

const SURFACE_HEXES = new Set([
  '#11161e', '#111828', '#121821', '#131926', '#141b29', '#151c2c', '#161c26',
  '#161e2e', '#162032', '#172033', '#182132', '#192234', '#1a2335', '#1b2436',
  '#1c2538', '#1d2533', '#1e232f', '#1e2736', '#1e293b', '#1f2937', '#1a202c', '#141926',
]);

const MUTED_SURFACE_HEXES = new Set([
  '#0f141d', '#0f1624', '#0e1525', '#141d2e', '#1a2234', '#222d42', '#263040',
  '#273449', '#293548', '#2a364a', '#2d3748', '#334155', '#1e2636', '#0d1322',
]);

const BORDER_HEXES = new Set([
  '#1e293b', '#243044', '#263040', '#293548', '#2d3748', '#2d3a4e', '#334155',
  '#3b485e', '#475569', '#374151', '#1f2937', '#2b3648', '#253145',
]);

const PRIMARY_INK_HEXES = new Set([
  '#ffffff', '#fff', '#f8fafc', '#f1f5f9', '#e2e8f0', '#f9fafb', '#f3f4f6',
]);

const SECONDARY_INK_HEXES = new Set([
  '#cbd5e1', '#d1d5db', '#94a3b8', '#9ca3af', '#a1a1aa', '#b0bec5', '#a9b4c5',
]);

const MUTED_INK_HEXES = new Set([
  '#64748b', '#6b7280', '#71717a', '#8b9bb2', '#475569', '#8a94a6', '#4f5e74',
]);

const SOLID_CHROMATIC_BG = new Set([
  '#1d4ed8', '#2563eb', '#3b82f6', '#0284c7', '#0369a1', '#0ea5e9',
  '#4f46e5', '#6366f1', '#7c3aed', '#8b5cf6', '#9333ea', '#a855f7',
  '#047857', '#059669', '#10b981', '#16a34a', '#15803d',
  '#b91c1c', '#dc2626', '#ef4444', '#e11d48',
  '#b45309', '#d97706', '#f59e0b', '#eab308', '#ca8a04',
]);

function normalizeColor(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim().toLowerCase();
  if (trimmed.startsWith('#') || trimmed.startsWith('rgba(') || trimmed.startsWith('rgb(')) {
    return trimmed;
  }
  return null;
}

function parseHexRgb(hex: string): [number, number, number] | null {
  if (!hex.startsWith('#')) return null;
  if (hex.length === 7) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return [r, g, b];
  }
  return null;
}

function mapBgColor(raw: string, c: SekundoThemeTokens['colors']): string {
  if (CANVAS_HEXES.has(raw)) return c.canvas;
  if (SURFACE_HEXES.has(raw)) return c.surface;
  if (MUTED_SURFACE_HEXES.has(raw)) return c.surfaceMuted;

  // Deterministic luminance + chroma catch-all for any legacy dark navy/slate surface hex
  // (e.g. #1a1f2c, #12151c, #161a24, #121722, #141923) so dark slabs never leak into Light/Field modes.
  const rgb = parseHexRgb(raw);
  if (rgb) {
    const [r, g, b] = rgb;
    const maxCh = Math.max(r, g, b);
    const minCh = Math.min(r, g, b);
    const chroma = maxCh - minCh;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (maxCh <= 80 && chroma <= 38) {
      if (lum < 21) return c.canvas;
      if (lum < 44) return c.surface;
      return c.surfaceMuted;
    }
  }

  // Translucent dark surfaces: preserve real backdrop translucency (e.g. 0.25, 0.55, 0.8, 0.85, 0.88)
  // instead of turning modal/CAD popover overlays into 100% opaque solid surfaces!
  const darkRgbaMatch = raw.match(
    /^rgba\(\s*(15\s*,\s*23\s*,\s*42|11\s*,\s*17\s*,\s*32|10\s*,\s*15\s*,\s*26|2\s*,\s*6\s*,\s*23|0\s*,\s*0\s*,\s*0)\s*,\s*([0-9.]+)\s*\)$/
  );
  if (darkRgbaMatch) {
    const alpha = parseFloat(darkRgbaMatch[2]);
    if (!Number.isNaN(alpha) && alpha < 0.92) {
      return alpha <= 0.32 ? 'rgba(15, 23, 42, 0.22)' : c.overlay;
    }
    return c.surface;
  }
  if (raw.startsWith('rgba(18, 21, 28') || raw.startsWith('rgba(18,21,28')) {
    return c.surface;
  }
  if (raw.startsWith('rgba(30, 41, 59') || raw.startsWith('rgba(17, 24, 39')) {
    return c.surfaceMuted;
  }
  if (raw.startsWith('rgba(255, 255, 255, 0.0') || raw.startsWith('rgba(255,255,255,0.0')) {
    return c.surfaceMuted;
  }
  if (raw.startsWith('rgba(59, 130, 246') || raw.startsWith('rgba(99, 102, 241') || raw.startsWith('rgba(56, 189, 248') || raw.startsWith('rgba(3, 105, 161')) {
    return c.accentSoft;
  }
  if (raw.startsWith('rgba(16, 185, 129') || raw.startsWith('rgba(34, 197, 94')) {
    return c.emeraldSoft;
  }
  if (raw.startsWith('rgba(245, 158, 11') || raw.startsWith('rgba(234, 179, 8')) {
    return c.amberSoft;
  }
  if (raw.startsWith('rgba(168, 85, 247') || raw.startsWith('rgba(139, 92, 246')) {
    return c.violetSoft;
  }
  if (raw.startsWith('rgba(239, 68, 68') || raw.startsWith('rgba(248, 113, 113')) {
    return c.dangerSoft;
  }
  // Tone down overly loud indigo/purple solid fills to brand accent
  if (raw === '#6366f1' || raw === '#4f46e5' || raw === '#2563eb' || raw === '#3b82f6' || raw === '#0369a1' || raw === '#0284c7') {
    return c.accent;
  }
  if (raw === '#10b981' || raw === '#059669' || raw === '#16a34a') {
    return c.emerald;
  }
  if (raw === '#ef4444' || raw === '#dc2626') {
    return c.danger;
  }
  if (raw === '#f59e0b' || raw === '#eab308' || raw === '#d97706') {
    return c.amber;
  }
  return raw;
}

function mapBorderColor(raw: string, c: SekundoThemeTokens['colors']): string {
  if (BORDER_HEXES.has(raw) || CANVAS_HEXES.has(raw) || SURFACE_HEXES.has(raw)) {
    return c.border;
  }
  const rgb = parseHexRgb(raw);
  if (rgb) {
    const [r, g, b] = rgb;
    const maxCh = Math.max(r, g, b);
    const chroma = maxCh - Math.min(r, g, b);
    if (maxCh <= 98 && chroma <= 42) {
      return c.border;
    }
  }
  if (raw.startsWith('rgba(255, 255, 255') || raw.startsWith('rgba(148, 163, 184') || raw.startsWith('rgba(51, 65, 85')) {
    return c.border;
  }
  if (raw.startsWith('rgba(59, 130, 246') || raw.startsWith('rgba(99, 102, 241') || raw === '#3b82f6' || raw === '#6366f1') {
    return c.accent;
  }
  if (raw.startsWith('rgba(16, 185, 129') || raw === '#10b981') {
    return c.emerald;
  }
  if (raw.startsWith('rgba(245, 158, 11') || raw === '#f59e0b') {
    return c.amber;
  }
  if (raw.startsWith('rgba(239, 68, 68') || raw === '#ef4444') {
    return c.danger;
  }
  return raw;
}

function mapTextColor(
  raw: string,
  c: SekundoThemeTokens['colors'],
  hasSolidChromaticBg: boolean
): string {
  if (hasSolidChromaticBg && PRIMARY_INK_HEXES.has(raw)) {
    return '#FFFFFF';
  }
  if (PRIMARY_INK_HEXES.has(raw)) return c.inkPrimary;
  if (SECONDARY_INK_HEXES.has(raw)) return c.inkSecondary;
  if (MUTED_INK_HEXES.has(raw)) return c.inkMuted;

  // Deterministic luminance + chroma catch-all for light off-white/slate text hexes
  // (e.g. #F0F4F8, #DCE4EE, #E2E8F0) so text is always WCAG AA legible in Claro & Campo modes.
  const rgb = parseHexRgb(raw);
  if (rgb) {
    const [r, g, b] = rgb;
    const maxCh = Math.max(r, g, b);
    const minCh = Math.min(r, g, b);
    const chroma = maxCh - minCh;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (lum >= 210 && chroma <= 36) {
      return hasSolidChromaticBg ? '#FFFFFF' : c.inkPrimary;
    }
    if (lum >= 165 && chroma <= 42) {
      return hasSolidChromaticBg ? '#FFFFFF' : c.inkSecondary;
    }
  }
  if (raw === '#60a5fa' || raw === '#38bdf8' || raw === '#818cf8' || raw === '#93c5fd' || raw === '#3b82f6') {
    return c.accent;
  }
  if (raw === '#34d399' || raw === '#4ade80' || raw === '#10b981' || raw === '#6ee7b7') {
    return c.emerald;
  }
  if (raw === '#fbbf24' || raw === '#fcd34d' || raw === '#f59e0b' || raw === '#fde68a' || raw === '#ffb800') {
    return c.amber;
  }
  if (raw === '#c084fc' || raw === '#a78bfa' || raw === '#a855f7' || raw === '#d8b4fe') {
    return c.violet;
  }
  if (raw === '#f87171' || raw === '#fca5a5' || raw === '#ef4444') {
    return c.danger;
  }
  return raw;
}

export function adaptStyleObject(
  styleObj: Record<string, any>,
  theme: SekundoThemeTokens
): Record<string, any> {
  const c = theme.colors;
  const out: Record<string, any> = { ...styleObj };

  const rawBg = normalizeColor(out.backgroundColor);
  const isSolidChromaticBg = Boolean(rawBg && SOLID_CHROMATIC_BG.has(rawBg));

  if (rawBg) {
    out.backgroundColor = mapBgColor(rawBg, c);
  }

  for (const borderKey of [
    'borderColor',
    'borderTopColor',
    'borderBottomColor',
    'borderLeftColor',
    'borderRightColor',
  ] as const) {
    const rawBorder = normalizeColor(out[borderKey]);
    if (rawBorder) {
      out[borderKey] = mapBorderColor(rawBorder, c);
    }
  }

  const rawColor = normalizeColor(out.color);
  if (rawColor) {
    out.color = mapTextColor(rawColor, c, isSolidChromaticBg);
  }

  return out;
}

/**
 * Adapts a static React Native `StyleSheet` object to the active Sekundo v3 theme
 * (`Claro` / `Escuro` / `Campo`) with memoization per theme mode.
 */
export function useThemedStyles<T extends Record<string, any>>(staticStyles: T): T {
  const { theme } = useSekundoTheme();
  return useMemo(() => {
    const adapted: Record<string, any> = {};
    for (const key of Object.keys(staticStyles)) {
      const flat = StyleSheet.flatten(staticStyles[key]) as Record<string, any> | undefined;
      if (flat && typeof flat === 'object') {
        adapted[key] = adaptStyleObject(flat, theme);
      } else {
        adapted[key] = staticStyles[key];
      }
    }
    return adapted as T;
  }, [staticStyles, theme]);
}
