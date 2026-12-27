import React from 'react';
import { View, Text, Pressable, StyleSheet, Platform, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { useSekundoTheme } from '../../theme/ThemeContext';
import { SekundoIcon, type SekundoIconName } from './SekundoIcons';

export interface MultiEngineSwitcherBarProps {
  eventId?: string;
  activeRoute:
    | 'home'
    | 'schedule-hub'
    | 'territory-checklist'
    | 'territory-map'
    | 'studio'
    | 'skeleton-editor'
    | 'hoje'
    | 'coin'
    | 'agent-hub'
    | 'csv-import'
    | 'create-event';
  activeEngines?: string[];
  onOpenPrivileges?: () => void;
  participantsCount?: number;
}

interface EngineIconButtonSpec {
  id: string;
  icon: SekundoIconName;
  shortLabel: string;
  title: string;
  routeKey: MultiEngineSwitcherBarProps['activeRoute'] | 'privileges';
  accentColor: string;
  badge?: string | number;
  onPress: () => void;
}

/**
 * `<MultiEngineSwitcherBar />` (v3 — Crisp SVG Workspace Switcher)
 *
 * Replaces legacy OS emoji buttons with uniform geometric SVG icons, legible labels
 * on desktop (`>= 860px`), 1-click Agent Hub access, Command Palette (`⌘K`), and global Theme toggle.
 */
export function MultiEngineSwitcherBar({
  eventId,
  activeRoute,
  onOpenPrivileges,
  participantsCount,
}: MultiEngineSwitcherBarProps) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { theme, mode, cycleMode, openCommandPalette } = useSekundoTheme();
  const { colors } = theme;
  const [isHydrated, setIsHydrated] = React.useState(false);
  React.useEffect(() => {
    setIsHydrated(true);
  }, []);
  const showDesktopLabels = isHydrated && width >= 920;
  const isCompactMobile = isHydrated && width < 600;
  const query = eventId ? `?id=${encodeURIComponent(eventId)}` : '';

  const items: EngineIconButtonSpec[] = [
    {
      id: 'nav-home',
      icon: 'home',
      shortLabel: 'Início',
      title: 'Painel Principal',
      routeKey: 'home',
      accentColor: colors.accent,
      onPress: () => router.push('/' as any),
    },
    {
      id: 'nav-hoje',
      icon: 'sparkles',
      shortLabel: 'Hoje',
      title: 'Cockpit Hoje & Rituais',
      routeKey: 'hoje',
      accentColor: colors.amber,
      onPress: () => router.push(`/hoje${query}` as any),
    },
    {
      id: 'nav-coin',
      icon: 'wallet',
      shortLabel: 'Finanças',
      title: 'Engine Financeira (Coin-Engine)',
      routeKey: 'coin',
      accentColor: colors.emerald,
      onPress: () => router.push('/coin' as any),
    },
    {
      id: 'nav-territory-checklist',
      icon: 'checklist',
      shortLabel: 'Territórios',
      title: 'Prancheta de Territórios',
      routeKey: 'territory-checklist',
      accentColor: colors.emerald,
      onPress: () => router.push(`/territory-checklist${query}` as any),
    },
    {
      id: 'nav-territory-map',
      icon: 'map',
      shortLabel: 'Mapa',
      title: 'Mapa de Territórios CAD 2D',
      routeKey: 'territory-map',
      accentColor: colors.amber,
      onPress: () => router.push(`/territory-map${query}` as any),
    },
    {
      id: 'nav-schedule',
      icon: 'calendar',
      shortLabel: 'Escalas',
      title: 'Programação & Escalas',
      routeKey: 'schedule-hub',
      accentColor: colors.accent,
      onPress: () => router.push(`/schedule-hub${query}` as any),
    },
    {
      id: 'nav-privileges',
      icon: 'shield',
      shortLabel: 'Equipe',
      title: 'Matriz de Privilégios & Rotação',
      routeKey: 'privileges',
      accentColor: colors.violet,
      badge: participantsCount,
      onPress: () => {
        if (onOpenPrivileges) {
          onOpenPrivileges();
        } else {
          router.push(`/schedule-hub${query ? `${query}&openPrivileges=1` : '?openPrivileges=1'}` as any);
        }
      },
    },
    {
      id: 'nav-studio',
      icon: 'studio',
      shortLabel: 'PDF',
      title: 'Estúdio Documental YAML ⇄ PDF',
      routeKey: 'studio',
      accentColor: colors.violet,
      onPress: () => router.push(`/studio${query}` as any),
    },
    {
      id: 'nav-skeleton',
      icon: 'layers',
      shortLabel: 'Árvore',
      title: 'Editor Multi-Engine',
      routeKey: 'skeleton-editor',
      accentColor: colors.accent,
      onPress: () => router.push(`/skeleton-editor${query}` as any),
    },
    {
      id: 'nav-agents',
      icon: 'bot',
      shortLabel: 'Agentes',
      title: 'Agent Hub · Passaporte did:key, A2A v1.0 & MCP',
      routeKey: 'agent-hub',
      accentColor: colors.violet,
      onPress: () => router.push('/agent-hub' as any),
    },
  ];

  return (
    <View style={styles.container} testID="multi-engine-switcher-bar">
      {items.map((item) => {
        const isCurrent = item.routeKey === activeRoute;
        const webTitleProps = Platform.OS === 'web' ? ({ title: item.title } as any) : {};
        return (
          <Pressable
            key={item.id}
            testID={`engine-switch-${item.id}`}
            accessibilityRole="button"
            accessibilityLabel={item.title}
            onPress={item.onPress}
            {...webTitleProps}
            style={[
              styles.iconBtn,
              {
                backgroundColor: isCurrent ? colors.accentSoft : colors.surface,
                borderColor: isCurrent ? item.accentColor : colors.border,
                flexDirection: showDesktopLabels ? 'row' : 'column',
                paddingHorizontal: showDesktopLabels ? 9 : 6,
                gap: showDesktopLabels ? 6 : 2,
              },
            ]}
          >
            <SekundoIcon
              name={item.icon}
              size={15}
              color={isCurrent ? item.accentColor : colors.inkSecondary}
            />
            {showDesktopLabels ? (
              <Text
                style={[
                  styles.desktopLabelText,
                  { color: isCurrent ? colors.inkPrimary : colors.inkSecondary },
                ]}
                numberOfLines={1}
              >
                {item.shortLabel}
              </Text>
            ) : (
              <Text
                style={[
                  styles.shortLabelText,
                  { color: isCurrent ? colors.inkPrimary : colors.inkMuted },
                ]}
                numberOfLines={1}
              >
                {item.shortLabel}
              </Text>
            )}
            {item.badge !== undefined ? (
              <View style={[styles.badgePill, { borderColor: item.accentColor, backgroundColor: colors.surface }]}>
                <Text style={[styles.badgeText, { color: colors.inkPrimary }]}>{String(item.badge)}</Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}

      {/* Global Command Palette & Theme Switcher available on every sub-screen */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Paleta de comandos Ctrl+K"
        onPress={openCommandPalette}
        {...(Platform.OS === 'web' ? ({ title: 'Paleta de Comandos (Ctrl+K / ⌘K)' } as any) : {})}
        style={[
          styles.iconBtn,
          {
            backgroundColor: colors.surfaceMuted,
            borderColor: colors.border,
            flexDirection: 'row',
            gap: 4,
            paddingHorizontal: 8,
          },
        ]}
      >
        <SekundoIcon name="search" size={13} color={colors.inkSecondary} />
        <Text style={[styles.kbdText, { color: colors.inkSecondary }]}>Buscar</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Alternar tema Claro, Escuro ou Campo"
        onPress={cycleMode}
        {...(Platform.OS === 'web' ? ({ title: `Tema atual: ${theme.label} (clique para alternar)` } as any) : {})}
        style={[
          styles.iconBtn,
          {
            backgroundColor: colors.surfaceMuted,
            borderColor: colors.border,
            flexDirection: 'row',
            gap: 5,
            paddingHorizontal: 8,
          },
        ]}
      >
        <SekundoIcon
          name={mode === 'light' ? 'sun' : mode === 'dark' ? 'moon' : 'contrast'}
          size={14}
          color={colors.inkPrimary}
        />
        <Text style={[styles.kbdText, { color: colors.inkPrimary }]}>
          {mode === 'light' ? 'Claro' : mode === 'dark' ? 'Escuro' : 'Campo'}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 5,
  },
  iconBtn: {
    minWidth: 38,
    minHeight: 36,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  desktopLabelText: {
    fontSize: 12,
    fontWeight: '600',
  },
  shortLabelText: {
    fontSize: 9,
    fontWeight: '600',
  },
  kbdText: {
    fontSize: 11,
    fontWeight: '700',
  },
  badgePill: {
    position: 'absolute',
    top: -5,
    right: -5,
    borderWidth: 1,
    borderRadius: 7,
    paddingHorizontal: 3,
    minWidth: 15,
    alignItems: 'center',
  },
  badgeText: {
    fontSize: 8,
    fontWeight: '800',
  },
});
