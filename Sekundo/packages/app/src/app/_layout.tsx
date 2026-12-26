/**
 * Root Layout — Sekundo v3
 *
 * Wraps the entire Expo Router Stack with:
 * - `SekundoThemeProvider` (3 global themes: Claro Editorial, Escuro Studio, Alto Contraste Campo)
 * - Global `CommandPaletteModal` (`Ctrl+K` / `⌘K` across ALL 22 Sekundo routes)
 * - Clean neutral canvas surfaces (zero legacy CosmicBackground `#0C0E15 !important` hijack)
 * - Dynamic Web `document.title` and `RootErrorBoundary`
 */

import React, { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { Stack, usePathname } from 'expo-router';
import { Platform, View, Text, Pressable, StyleSheet } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import * as NavigationBar from 'expo-navigation-bar';
import { SekundoThemeProvider, useSekundoTheme } from '../theme/ThemeContext';
import { CommandPaletteModal } from '../components/ui/CommandPaletteModal';

if (Platform.OS !== 'web') {
  SplashScreen.preventAutoHideAsync().catch(() => {});
}

class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <View style={styles.errorContainer}>
          <Text style={styles.errorTitle}>Sekundo — Recuperação do Sistema</Text>
          <Text style={styles.errorMessage}>{this.state.error.message}</Text>
          <Pressable
            onPress={() => {
              this.setState({ error: null });
              if (Platform.OS === 'web' && typeof window !== 'undefined') {
                window.location.reload();
              }
            }}
            style={styles.retryButton}
          >
            <Text style={styles.retryButtonText}>Recarregar Aplicação</Text>
          </Pressable>
        </View>
      );
    }
    return this.props.children;
  }
}

function SekundoShellContent() {
  const pathname = usePathname();
  const { theme } = useSekundoTheme();

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const routeTitles: Record<string, string> = {
        '/': 'Sekundo — Workspace Soberano & Agentes',
        '/agent-hub': 'Sekundo — Agent Hub · A2A v1.0 & Passaporte did:key',
        '/schedule-hub': 'Sekundo — Programação, Escalas & WhatsApp',
        '/roster-swap': 'Sekundo — Banco de Reservas & Trocas',
        '/territory-checklist': 'Sekundo — Prancheta de Territórios',
        '/territory-map': 'Sekundo — Mapa de Territórios CAD 2D',
        '/publisher': 'Sekundo — Operação de Campo (Territórios)',
        '/share': 'Sekundo — Compartilhar Espaços Privados (Google Drive)',
        '/drive': 'Sekundo — Espaço Privado Google Drive',
        '/view': 'Sekundo — Visualizador Colaborativo',
        '/studio': 'Sekundo — Estúdio Documental YAML ⇄ PDF',
        '/pdf-forms': 'Sekundo — Formulários Oficiais PDF',
        '/pdf-mapper': 'Sekundo — Mapeador de Campos PDF',
        '/skeleton-editor': 'Sekundo — Editor Estrutural (Árvore)',
        '/hoje': 'Sekundo — Cockpit Hoje & Rituais',
        '/ics-command': 'Sekundo — Comando de Incidentes (ICS / NIMS)',
        '/run-of-show': 'Sekundo — Mesa de Corte & Régie',
        '/tournament-bracket': 'Sekundo — Chaves & Emparceiramento Suíço',
        '/csv-import': 'Sekundo — Central Omni-CSV & GIS',
        '/create-event': 'Sekundo — Nova Base Multi-Engine',
        '/p2p-sync': 'Sekundo — Sincronização P2P WebRTC',
      };
      const cleanPath = (pathname || '/').replace(/\/+$/, '') || '/';
      if (cleanPath.startsWith('/s/')) {
        document.title = 'Sekundo — Escopo Compartilhado';
      } else if (cleanPath.startsWith('/coin')) {
        document.title = 'Sekundo — Finanças (Coin-Engine)';
      } else {
        document.title = routeTitles[cleanPath] || 'Sekundo — Workspace Soberano';
      }
    }
  }, [pathname]);

  useEffect(() => {
    if (Platform.OS !== 'web') {
      SplashScreen.hideAsync().catch(() => {});
      const timer = setTimeout(() => {
        SplashScreen.hideAsync().catch(() => {});
      }, 1500);
      return () => clearTimeout(timer);
    }
  }, []);

  useEffect(() => {
    if (Platform.OS === 'android') {
      Promise.resolve(NavigationBar.setVisibilityAsync('hidden')).catch(() => {});
      const navBarAny = NavigationBar as any;
      if (typeof navBarAny.setBehaviorAsync === 'function') {
        Promise.resolve(navBarAny.setBehaviorAsync('sticky-immersive')).catch(() => {});
      }
    }
  }, []);

  return (
    <View style={[styles.rootWrapper, { backgroundColor: theme.colors.canvas }]}>
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.colors.canvas },
        }}
      >
        <Stack.Screen name="index" />
      </Stack>
      <CommandPaletteModal />
    </View>
  );
}

export default function RootLayout() {
  return (
    <RootErrorBoundary>
      <SekundoThemeProvider>
        <SekundoShellContent />
      </SekundoThemeProvider>
    </RootErrorBoundary>
  );
}

const styles = StyleSheet.create({
  rootWrapper: {
    flex: 1,
    width: '100%',
    maxWidth: '100%',
    height: Platform.OS === 'web' ? ('100dvh' as any) : '100%',
    maxHeight: Platform.OS === 'web' ? ('100dvh' as any) : '100%',
    overflow: 'hidden',
  },
  errorContainer: {
    flex: 1,
    backgroundColor: '#0D1117',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  errorTitle: {
    color: '#3B82F6',
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 8,
  },
  errorMessage: {
    color: '#94A3B8',
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 20,
  },
  retryButton: {
    backgroundColor: '#1D4ED8',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 8,
  },
  retryButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
});
