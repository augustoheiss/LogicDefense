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
      const routeMeta: Record<string, { title: string; iconSlug: string }> = {
        '/': { title: 'Sekundo · Workspace Soberano Local-First & Agentes A2A', iconSlug: 'home' },
        '/agent-hub': { title: 'Agent Hub · A2A v1.0, MCP & Passaporte did:key · Sekundo', iconSlug: 'agent-hub' },
        '/schedule-hub': { title: 'Programação, Escalas & WhatsApp · Sekundo', iconSlug: 'schedule-hub' },
        '/roster-swap': { title: 'Banco de Reservas & Trocas de Escala · Sekundo', iconSlug: 'roster-swap' },
        '/territory-checklist': { title: 'Prancheta & Registro de Territórios · Sekundo', iconSlug: 'territory-checklist' },
        '/territory-map': { title: 'Mapa de Territórios CAD 2D & GIS · Sekundo', iconSlug: 'territory-map' },
        '/publisher': { title: 'Operação de Campo & GPS Offline · Sekundo', iconSlug: 'publisher' },
        '/share': { title: 'Sincronização Google Drive Privado · Sekundo', iconSlug: 'share' },
        '/guia': { title: 'Central de Guias & Vídeos Passo a Passo · Sekundo', iconSlug: 'guia' },
        '/drive': { title: 'Espaço Privado Google Drive · Sekundo', iconSlug: 'drive' },
        '/view': { title: 'Visualizador Colaborativo E2EE · Sekundo', iconSlug: 'view' },
        '/studio': { title: 'Estúdio Documental YAML ⇄ PDF · Sekundo', iconSlug: 'studio' },
        '/pdf-forms': { title: 'Formulários Oficiais & Fichas PDF · Sekundo', iconSlug: 'pdf-forms' },
        '/pdf-mapper': { title: 'Mapeador Visual de Campos PDF · Sekundo', iconSlug: 'pdf-mapper' },
        '/skeleton-editor': { title: 'Editor Estrutural de Eventos & Árvore · Sekundo', iconSlug: 'skeleton-editor' },
        '/hoje': { title: 'Cockpit Hoje & Rituais · Sekundo', iconSlug: 'hoje' },
        '/ics-command': { title: 'Comando de Incidentes ICS & NIMS · Sekundo', iconSlug: 'ics-command' },
        '/run-of-show': { title: 'Mesa de Corte & Régie ao Vivo · Sekundo', iconSlug: 'run-of-show' },
        '/tournament-bracket': { title: 'Chaves & Emparceiramento Suíço · Sekundo', iconSlug: 'tournament-bracket' },
        '/csv-import': { title: 'Central Omni-CSV, Excel & GIS · Sekundo', iconSlug: 'csv-import' },
        '/create-event': { title: 'Nova Base Multi-Engine · Sekundo', iconSlug: 'create-event' },
        '/p2p-sync': { title: 'Sincronização P2P WebRTC E2EE · Sekundo', iconSlug: 'p2p-sync' },
      };

      const cleanPath = (pathname || '/').replace(/\/+$/, '') || '/';
      let targetTitle = 'Sekundo · Workspace Soberano';
      let iconSlug = 'home';

      if (cleanPath.startsWith('/s/')) {
        targetTitle = 'Escopo Compartilhado Protegido · Sekundo';
        iconSlug = 'shared-scope';
      } else if (cleanPath.startsWith('/coin')) {
        targetTitle = 'Coin-Engine · Finanças Pessoais, DRE & Fluxo · Sekundo';
        iconSlug = 'coin';
      } else if (routeMeta[cleanPath]) {
        targetTitle = routeMeta[cleanPath].title;
        iconSlug = routeMeta[cleanPath].iconSlug;
      }

      document.title = targetTitle;

      const basePrefix =
        typeof window !== 'undefined' &&
        window.location.pathname.startsWith('/laboratorio/sekundo')
          ? '/laboratorio/sekundo'
          : '';
      const targetHref = `${basePrefix}/icons/routes/${iconSlug}.png`;

      let iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
      if (!iconLink) {
        iconLink = document.createElement('link');
        iconLink.rel = 'icon';
        iconLink.type = 'image/png';
        document.head.appendChild(iconLink);
      }
      if (iconLink.getAttribute('href') !== targetHref) {
        iconLink.setAttribute('href', targetHref);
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
