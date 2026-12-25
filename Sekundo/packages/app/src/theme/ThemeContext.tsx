/**
 * Sekundo v3 — Global Theme & Command Palette Context (`ThemeContext.tsx`)
 *
 * Persists user preference (`light` | `dark` | `field`) cleanly without SSR hydration mismatch
 * (initial state is deterministic `'dark'` during SSR, then hydrates stored preference in `useEffect`).
 * Syncs Web `<html data-sekundo-theme>` and `<meta name="theme-color">` immediately on change.
 */

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SEKUNDO_THEMES, type SekundoThemeMode, type SekundoThemeTokens } from './tokens';

const STORAGE_KEY = 'sekundo:theme_mode_v1';

interface SekundoThemeContextValue {
  mode: SekundoThemeMode;
  theme: SekundoThemeTokens;
  setMode: (next: SekundoThemeMode) => void;
  cycleMode: () => void;
  commandPaletteOpen: boolean;
  setCommandPaletteOpen: (open: boolean) => void;
  openCommandPalette: () => void;
}

const SekundoThemeContext = createContext<SekundoThemeContextValue>({
  mode: 'dark',
  theme: SEKUNDO_THEMES.dark,
  setMode: () => {},
  cycleMode: () => {},
  commandPaletteOpen: false,
  setCommandPaletteOpen: () => {},
  openCommandPalette: () => {},
});

function syncWebDocumentTheme(mode: SekundoThemeMode): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  const tokens = SEKUNDO_THEMES[mode];
  document.documentElement.setAttribute('data-sekundo-theme', mode);
  document.documentElement.style.backgroundColor = tokens.colors.canvas;
  document.documentElement.style.color = tokens.colors.inkPrimary;
  if (document.body) {
    document.body.style.backgroundColor = tokens.colors.canvas;
    document.body.style.color = tokens.colors.inkPrimary;
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', tokens.colors.canvas);
  }
}

export function SekundoThemeProvider({ children }: { children: React.ReactNode }) {
  // Deterministic initial value prevents SSR React #418 hydration mismatch
  const [mode, setModeState] = useState<SekundoThemeMode>('dark');
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        let saved: string | null = null;
        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
          saved = window.localStorage.getItem(STORAGE_KEY);
        } else {
          saved = await AsyncStorage.getItem(STORAGE_KEY);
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
    }),
    [mode, setMode, cycleMode, commandPaletteOpen, openCommandPalette]
  );

  return <SekundoThemeContext.Provider value={value}>{children}</SekundoThemeContext.Provider>;
}

export function useSekundoTheme(): SekundoThemeContextValue {
  return useContext(SekundoThemeContext);
}
