/**
 * Sekundo v3 — Global Theme, Rail & Command Palette Context (`ThemeContext.tsx`)
 *
 * Persists user preference (`light` | `dark` | `field`) cleanly without SSR hydration mismatch
 * (initial state is deterministic `'dark'` during SSR, then hydrates stored preference in `useEffect`).
 * Syncs Web `<html data-sekundo-theme>`, `color-scheme`, focus-visible rings, scrollbars,
 * and `<meta name="theme-color">` immediately on change.
 */

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SEKUNDO_THEMES, type SekundoThemeMode, type SekundoThemeTokens } from './tokens';

const STORAGE_KEY = 'sekundo:theme_mode_v1';
const RAIL_STORAGE_KEY = 'sekundo:rail_collapsed_v1';

interface SekundoThemeContextValue {
  mode: SekundoThemeMode;
  theme: SekundoThemeTokens;
  setMode: (next: SekundoThemeMode) => void;
  cycleMode: () => void;
  commandPaletteOpen: boolean;
  setCommandPaletteOpen: (open: boolean) => void;
  openCommandPalette: () => void;
  railCollapsed: boolean;
  setRailCollapsed: (collapsed: boolean) => void;
  toggleRailCollapsed: () => void;
}

const SekundoThemeContext = createContext<SekundoThemeContextValue>({
  mode: 'dark',
  theme: SEKUNDO_THEMES.dark,
  setMode: () => {},
  cycleMode: () => {},
  commandPaletteOpen: false,
  setCommandPaletteOpen: () => {},
  openCommandPalette: () => {},
  railCollapsed: false,
  setRailCollapsed: () => {},
  toggleRailCollapsed: () => {},
});

function syncWebDocumentTheme(mode: SekundoThemeMode): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  const tokens = SEKUNDO_THEMES[mode];
  const root = document.documentElement;
  root.setAttribute('data-sekundo-theme', mode);
  root.style.colorScheme = tokens.isDark ? 'dark' : 'light';
  root.style.backgroundColor = tokens.colors.canvas;
  root.style.color = tokens.colors.inkPrimary;
  if (document.body) {
    document.body.style.backgroundColor = tokens.colors.canvas;
    document.body.style.color = tokens.colors.inkPrimary;
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', tokens.colors.canvas);
  }

  // Remove any stale legacy CosmicBackground hijack if still present
  const staleCosmic = document.getElementById('sekundo-cosmic-transparency');
  if (staleCosmic) {
    staleCosmic.remove();
  }

  // Keep global browser surfaces (focus-visible, scrollbars, selection, native inputs) crisp
  let styleEl = document.getElementById('sekundo-v3-runtime-surface') as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'sekundo-v3-runtime-surface';
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = `
    html, body, #root {
      background-color: ${tokens.colors.canvas};
      color: ${tokens.colors.inkPrimary};
      color-scheme: ${tokens.isDark ? 'dark' : 'light'};
    }
    ::selection {
      background: ${tokens.colors.accentSoft};
      color: ${tokens.colors.inkPrimary};
    }
    :focus-visible {
      outline: 2px solid ${tokens.colors.accent};
      outline-offset: 2px;
    }
    input, textarea, select {
      color-scheme: ${tokens.isDark ? 'dark' : 'light'};
    }
    ::-webkit-scrollbar {
      width: 8px;
      height: 8px;
    }
    ::-webkit-scrollbar-track {
      background: transparent;
    }
    ::-webkit-scrollbar-thumb {
      background: ${tokens.colors.borderStrong};
      border-radius: 999px;
    }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation-duration: 0.01ms !important;
        transition-duration: 0.01ms !important;
      }
    }
  `;
}

export function SekundoThemeProvider({ children }: { children: React.ReactNode }) {
  // Deterministic initial value prevents SSR React #418 hydration mismatch
  const [mode, setModeState] = useState<SekundoThemeMode>('dark');
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [railCollapsed, setRailCollapsedState] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        let saved: string | null = null;
        let savedRail: string | null = null;
        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
          saved = window.localStorage.getItem(STORAGE_KEY);
          savedRail = window.localStorage.getItem(RAIL_STORAGE_KEY);
        } else {
          saved = await AsyncStorage.getItem(STORAGE_KEY);
          savedRail = await AsyncStorage.getItem(RAIL_STORAGE_KEY);
        }
        if (active && savedRail === '1') {
          setRailCollapsedState(true);
        }
        if (active && (saved === 'light' || saved === 'dark' || saved === 'field')) {
          setModeState(saved);
          syncWebDocumentTheme(saved);
        } else if (active) {
          syncWebDocumentTheme('dark');
        }
      } catch {
        if (active) syncWebDocumentTheme('dark');
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Global keyboard shortcut: Ctrl+K / Cmd+K opens Command Palette across ALL Sekundo screens
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setCommandPaletteOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const setMode = useCallback((next: SekundoThemeMode) => {
    setModeState(next);
    syncWebDocumentTheme(next);
    try {
      if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(STORAGE_KEY, next);
      }
      AsyncStorage.setItem(STORAGE_KEY, next).catch(() => {});
    } catch {
      // ignore storage failures
    }
  }, []);

  const cycleMode = useCallback(() => {
    setModeState((prev) => {
      const next: SekundoThemeMode = prev === 'light' ? 'dark' : prev === 'dark' ? 'field' : 'light';
      syncWebDocumentTheme(next);
      try {
        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(STORAGE_KEY, next);
        }
        AsyncStorage.setItem(STORAGE_KEY, next).catch(() => {});
      } catch {}
      return next;
    });
  }, []);

  const setRailCollapsed = useCallback((collapsed: boolean) => {
    setRailCollapsedState(collapsed);
    try {
      const val = collapsed ? '1' : '0';
      if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(RAIL_STORAGE_KEY, val);
      }
      AsyncStorage.setItem(RAIL_STORAGE_KEY, val).catch(() => {});
    } catch {}
  }, []);

  const toggleRailCollapsed = useCallback(() => {
    setRailCollapsedState((prev) => {
      const next = !prev;
      try {
        const val = next ? '1' : '0';
        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(RAIL_STORAGE_KEY, val);
        }
        AsyncStorage.setItem(RAIL_STORAGE_KEY, val).catch(() => {});
      } catch {}
      return next;
    });
  }, []);

  const openCommandPalette = useCallback(() => setCommandPaletteOpen(true), []);

  const value = useMemo<SekundoThemeContextValue>(
    () => ({
      mode,
      theme: SEKUNDO_THEMES[mode],
      setMode,
      cycleMode,
      commandPaletteOpen,
      setCommandPaletteOpen,
      openCommandPalette,
      railCollapsed,
      setRailCollapsed,
      toggleRailCollapsed,
    }),
    [
      mode,
      setMode,
      cycleMode,
      commandPaletteOpen,
      openCommandPalette,
      railCollapsed,
      setRailCollapsed,
      toggleRailCollapsed,
    ]
  );

  return <SekundoThemeContext.Provider value={value}>{children}</SekundoThemeContext.Provider>;
}

export function useSekundoTheme(): SekundoThemeContextValue {
  return useContext(SekundoThemeContext);
}
