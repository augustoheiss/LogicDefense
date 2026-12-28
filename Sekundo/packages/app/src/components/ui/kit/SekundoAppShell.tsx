/**
 * Sekundo v3 — Canonical Suite Shell (`SekundoAppShell.tsx`)
 *
 * Brings the exact visual architecture of the redesigned Home (`/`) to every engine:
 * - Desktop App Rail (`228px` standard / `60px` icon-only in `canvas` mode for Map & Studio)
 * - Unified Topbar (`52px` standard / `46px` canvas) with Breadcrumb/Title, `⌘K`, 3-Theme Switcher,
 *   1 Primary Action, and optional overflow/secondary actions
 * - Mobile Bottom Bar (<= 5 primary destinations) on `< 900px`
 * - 100% SSR hydration-safe (`isHydrated` guard prevents React #418)
 */

import React from 'react';
import {
  View,
  Text,
  Pressable,
  Image,
  StyleSheet,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSekundoTheme } from '../../../theme/ThemeContext';
import type { SekundoThemeMode } from '../../../theme/tokens';
import { SekundoIcon, type SekundoIconName } from '../SekundoIcons';
import {
  loadLastActiveEventId,
  rememberLastActiveEventId,
} from '../../../sync/driveWorkspaceStore';

const appIcon = require('../../../../assets/images/app-icon.png');

export type SekundoShellRouteKey =
  | 'home'
  | 'hoje'
  | 'coin'
  | 'territory-checklist'
  | 'territory-map'
  | 'schedule-hub'
  | 'studio'
  | 'agent-hub'
  | 'skeleton-editor'
  | 'csv-import'
  | 'create-event'
  | 'share'
  | 'guia'
  | 'p2p-sync'
  | 'ics-command'
  | 'run-of-show'
  | 'tournament-bracket'
  | 'roster-swap'
  | 'pdf-forms'
  | 'pdf-mapper'
  | 'publisher'
  | 'view';

export interface SekundoAppShellProps {
  activeRoute?: SekundoShellRouteKey;
  title: string;
  subtitle?: string;
  eventId?: string;
  /**
   * - `standard`: Expanded 228px Desktop App Rail + 52px Topbar (Lists, Hub, Wizards)
   * - `canvas`:   Slim 60px Icon Rail + 46px Topbar (Mapa CAD, Estúdio PDF, Régie, PDF Mapper)
   * - `public`:   Minimal guest Topbar without Rail (Shared View, Capability Links)
   */
  variant?: 'standard' | 'canvas' | 'public';
  /** Center toolbar controls inside Topbar (e.g. Studio document controls or Map filters) */
  headerCenter?: React.ReactNode;
  /** Right-side controls before Theme/⌘K (Primary CTA + compact secondary actions) */
  headerRight?: React.ReactNode;
  /** Optional quick handler to open Privilege Matrix from the Rail footer */
  onOpenPrivileges?: () => void;
  /** Optional toast/status feedback bar just beneath Topbar */
  toastMessage?: string | null;
  /** Hide mobile bottom bar when screen has its own fixed field bottom bar (e.g. Publisher) */
  hideMobileBottomNav?: boolean;
  children: React.ReactNode;
}

interface NavSpec {
  key: SekundoShellRouteKey;
  label: string;
  shortLabel: string;
  icon: SekundoIconName;
  href: string;
  matchKeys: SekundoShellRouteKey[];
}

export function SekundoAppShell({
  activeRoute,
  title,
  subtitle,
  eventId,
  variant = 'standard',
  headerCenter,
  headerRight,
  onOpenPrivileges,
  toastMessage,
  hideMobileBottomNav = false,
  children,
}: SekundoAppShellProps) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { theme, mode, setMode, cycleMode, openCommandPalette, railCollapsed, toggleRailCollapsed } =
    useSekundoTheme();
  const { colors } = theme;

  const [isHydrated, setIsHydrated] = React.useState(false);
  const [resolvedFallbackEventId, setResolvedFallbackEventId] = React.useState<string>('');
  React.useEffect(() => {
    setIsHydrated(true);
    if (eventId) {
      rememberLastActiveEventId(eventId);
    } else {
      setResolvedFallbackEventId(loadLastActiveEventId());
    }
  }, [eventId]);

  const isDesktop = isHydrated && width >= 960;
  const isWideDesktop = isHydrated && width >= 1220;
  const isCompactRail = variant === 'canvas' || railCollapsed;
  const showRail = variant !== 'public' && isDesktop;
  const showMobileBottom = variant !== 'public' && isHydrated && !isDesktop && !hideMobileBottomNav;

  const effectiveEventId = eventId || resolvedFallbackEventId;
  const query = effectiveEventId ? `?id=${encodeURIComponent(effectiveEventId)}` : '';

  const primaryNav: NavSpec[] = [
    {
      key: 'home',
      label: 'Início',
      shortLabel: 'Início',
      icon: 'home',
      href: '/',
      matchKeys: ['home'],
    },
    {
      key: 'hoje',
      label: 'Hoje & Rituais',
      shortLabel: 'Hoje',
      icon: 'sparkles',
      href: `/hoje${query}`,
      matchKeys: ['hoje'],
    },
    {
      key: 'coin',
      label: 'Finanças',
      shortLabel: 'Finanças',
      icon: 'wallet',
      href: '/coin',
      matchKeys: ['coin'],
    },
    {
      key: 'territory-checklist',
      label: 'Territórios',
      shortLabel: 'Territórios',
      icon: 'checklist',
      href: `/territory-checklist${query}`,
      matchKeys: ['territory-checklist', 'publisher'],
    },
    {
      key: 'territory-map',
      label: 'Mapa CAD 2D',
      shortLabel: 'Mapa',
      icon: 'map',
      href: `/territory-map${query}`,
      matchKeys: ['territory-map'],
    },
    {
      key: 'schedule-hub',
      label: 'Escalas & Agenda',
      shortLabel: 'Escalas',
      icon: 'calendar',
      href: `/schedule-hub${query}`,
      matchKeys: ['schedule-hub', 'roster-swap', 'ics-command', 'run-of-show', 'tournament-bracket'],
    },
    {
      key: 'studio',
      label: 'Estúdio PDF',
      shortLabel: 'Estúdio',
      icon: 'studio',
      href: `/studio${query}`,
      matchKeys: ['studio', 'pdf-forms', 'pdf-mapper'],
    },
    {
      key: 'skeleton-editor',
      label: 'Estrutura (Árvore)',
      shortLabel: 'Árvore',
      icon: 'layers',
      href: `/skeleton-editor${query}`,
      matchKeys: ['skeleton-editor'],
    },
    {
      key: 'agent-hub',
      label: 'Agent Hub (A2A)',
      shortLabel: 'Agentes',
      icon: 'bot',
      href: '/agent-hub',
      matchKeys: ['agent-hub'],
    },
  ];

  const themeOptions: { id: SekundoThemeMode; label: string; icon: SekundoIconName }[] = [
    { id: 'light', label: 'Claro', icon: 'sun' },
    { id: 'dark', label: 'Escuro', icon: 'moon' },
    { id: 'field', label: 'Campo', icon: 'contrast' },
  ];

  const mobileTabs: NavSpec[] = [
    primaryNav[0], // Início
    primaryNav[1], // Hoje
    primaryNav[2], // Finanças
    primaryNav[3], // Territórios
    primaryNav[8], // Agentes
  ];

  return (
    <View style={[styles.shellRoot, { backgroundColor: colors.canvas }]}>
      {/* Desktop App Rail */}
      {showRail && (
        <View
          style={[
            styles.rail,
            {
              width: isCompactRail ? 76 : 228,
              backgroundColor: colors.rail,
              borderRightColor: colors.border,
            },
          ]}
        >
          <View style={[styles.railBrandRow, isCompactRail && { justifyContent: 'center', paddingHorizontal: 6 }]}>
            <Pressable
              onPress={() => router.push('/' as any)}
              accessibilityRole="button"
              accessibilityLabel="Sekundo Início"
              style={styles.railBrandPress}
            >
              <Image source={appIcon} style={styles.brandIcon} />
              {!isCompactRail && (
                <View>
                  <Text style={[styles.brandName, { color: colors.inkPrimary }]}>Sekundo</Text>
                  <Text style={[styles.brandTag, { color: colors.inkMuted }]}>Sovereign v3</Text>
                </View>
              )}
            </Pressable>
            {!isCompactRail && variant === 'standard' && (
              <Pressable
                onPress={toggleRailCollapsed}
                accessibilityRole="button"
                accessibilityLabel="Recolher barra lateral"
                {...(Platform.OS === 'web' ? ({ title: 'Recolher menu lateral' } as any) : {})}
                style={[styles.railCollapseBtn, { borderColor: colors.border }]}
              >
                <SekundoIcon name="panelLeft" size={13} color={colors.inkMuted} />
                <Text style={[styles.railCollapseText, { color: colors.inkMuted }]} numberOfLines={1}>
                  Recolher
                </Text>
              </Pressable>
            )}
          </View>

          <View style={styles.railNavGroup}>
            {primaryNav.map((item) => {
              const active = Boolean(activeRoute && item.matchKeys.includes(activeRoute));
              return (
                <Pressable
                  key={item.key}
                  onPress={() => router.push(item.href as any)}
                  accessibilityRole="button"
                  accessibilityLabel={item.label}
                  {...(Platform.OS === 'web' ? ({ title: item.label } as any) : {})}
                  style={[
                    styles.railItem,
                    isCompactRail && styles.railItemCompact,
                    active && {
                      backgroundColor: colors.accentSoft,
                      borderColor: colors.accent,
                    },
                  ]}
                >
                  <SekundoIcon
                    name={item.icon}
                    size={16}
                    color={active ? colors.accent : colors.inkSecondary}
                  />
                  {isCompactRail ? (
                    <Text
                      style={[
                        styles.railItemCompactText,
                        { color: active ? colors.accent : colors.inkSecondary },
                        active && { fontWeight: '700' },
                      ]}
                      numberOfLines={1}
                    >
                      {item.shortLabel}
                    </Text>
                  ) : (
                    <Text
                      style={[
                        styles.railItemText,
                        { color: active ? colors.accent : colors.inkSecondary },
                        active && { fontWeight: '700' },
                      ]}
                      numberOfLines={1}
                    >
                      {item.label}
                    </Text>
                  )}
                </Pressable>
              );
            })}
          </View>

          <View style={[styles.railFooter, { borderTopColor: colors.border }]}>
            {isCompactRail && variant === 'standard' && (
              <Pressable
                onPress={toggleRailCollapsed}
                accessibilityRole="button"
                accessibilityLabel="Expandir menu lateral"
                {...(Platform.OS === 'web' ? ({ title: 'Expandir menu lateral' } as any) : {})}
                style={[styles.railItem, styles.railItemCompact]}
              >
                <SekundoIcon name="panelLeft" size={15} color={colors.inkMuted} />
                <Text style={[styles.railItemCompactText, { color: colors.inkMuted }]} numberOfLines={1}>
                  Menu
                </Text>
              </Pressable>
            )}
            <Pressable
              onPress={() => {
                if (onOpenPrivileges) {
                  onOpenPrivileges();
                } else {
                  router.push(`/schedule-hub${query ? `${query}&openPrivileges=1` : '?openPrivileges=1'}` as any);
                }
              }}
              accessibilityRole="button"
              accessibilityLabel="Privilégios e Equipe"
              {...(Platform.OS === 'web' ? ({ title: 'Privilégios & Equipe' } as any) : {})}
              style={[styles.railItem, isCompactRail && styles.railItemCompact]}
            >
              <SekundoIcon name="shield" size={15} color={colors.inkMuted} />
              {isCompactRail ? (
                <Text style={[styles.railItemCompactText, { color: colors.inkSecondary }]} numberOfLines={1}>
                  Equipe
                </Text>
              ) : (
                <Text style={[styles.railFooterText, { color: colors.inkSecondary }]}>Privilégios</Text>
              )}
            </Pressable>
            <Pressable
              onPress={() => router.push('/csv-import' as any)}
              accessibilityRole="button"
              accessibilityLabel="Central CSV e GIS"
              {...(Platform.OS === 'web' ? ({ title: 'Central Omni-CSV & GIS' } as any) : {})}
              style={[
                styles.railItem,
                isCompactRail && styles.railItemCompact,
                activeRoute === 'csv-import' && { backgroundColor: colors.accentSoft },
              ]}
            >
              <SekundoIcon
                name="upload"
                size={15}
                color={activeRoute === 'csv-import' ? colors.accent : colors.inkMuted}
              />
              {isCompactRail ? (
                <Text
                  style={[
                    styles.railItemCompactText,
                    { color: activeRoute === 'csv-import' ? colors.accent : colors.inkSecondary },
                  ]}
                  numberOfLines={1}
                >
                  Importar
                </Text>
              ) : (
                <Text
                  style={[
                    styles.railFooterText,
                    { color: activeRoute === 'csv-import' ? colors.accent : colors.inkSecondary },
                  ]}
                >
                  Central CSV / GIS
                </Text>
              )}
            </Pressable>
            <Pressable
              onPress={() => router.push('/guia' as any)}
              accessibilityRole="button"
              accessibilityLabel="Central de Guias e Vídeos"
              {...(Platform.OS === 'web'
                ? ({ title: 'Central de Guias e Vídeos' } as any)
                : {})}
              style={[
                styles.railItem,
                isCompactRail && styles.railItemCompact,
                activeRoute === 'guia' && {
                  backgroundColor: colors.accentSoft,
                },
              ]}
            >
              <SekundoIcon
                name="info"
                size={15}
                color={activeRoute === 'guia' ? colors.accent : colors.inkMuted}
              />
              {isCompactRail ? (
                <Text
                  style={[
                    styles.railItemCompactText,
                    { color: activeRoute === 'guia' ? colors.accent : colors.inkSecondary },
                  ]}
                  numberOfLines={1}
                >
                  Guia
                </Text>
              ) : (
                <Text
                  style={[
                    styles.railFooterText,
                    { color: activeRoute === 'guia' ? colors.accent : colors.inkSecondary },
                  ]}
                >
                  Guia &amp; Vídeos
                </Text>
              )}
            </Pressable>
            <Pressable
              onPress={() => router.push(`/share${query}` as any)}
              accessibilityRole="button"
              accessibilityLabel="Google Drive (Compartilhar Privado)"
              {...(Platform.OS === 'web'
                ? ({ title: 'Google Drive (Compartilhar Privado)' } as any)
                : {})}
              style={[
                styles.railItem,
                isCompactRail && styles.railItemCompact,
                activeRoute === 'share' && {
                  backgroundColor: colors.accentSoft,
                },
              ]}
            >
              <SekundoIcon
                name="share"
                size={15}
                color={activeRoute === 'share' ? colors.accent : colors.inkMuted}
              />
              {isCompactRail ? (
                <Text
                  style={[
                    styles.railItemCompactText,
                    {
                      color: activeRoute === 'share' ? colors.accent : colors.inkSecondary,
                    },
                  ]}
                  numberOfLines={1}
                >
                  Drive
                </Text>
              ) : (
                <Text
                  style={[
                    styles.railFooterText,
                    {
                      color: activeRoute === 'share' ? colors.accent : colors.inkSecondary,
                    },
                  ]}
                >
                  Google Drive
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      )}

      {/* Main Column */}
      <View style={styles.mainColumn}>
        {/* Unified Top Bar */}
        <View
          style={[
            styles.topBar,
            {
              minHeight: variant === 'canvas' ? 48 : 54,
              backgroundColor: colors.surface,
              borderBottomColor: colors.border,
            },
          ]}
        >
          {/* Left: Home/Brand on Mobile or Public + Page Title */}
          <View style={styles.topBarLeft}>
            {!showRail && (
              <Pressable
                onPress={() => router.push('/' as any)}
                accessibilityRole="button"
                accessibilityLabel="Voltar ao Início"
                style={[styles.mobileHomeBtn, { borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
              >
                <SekundoIcon name="home" size={14} color={colors.inkPrimary} />
                <Text style={[styles.mobileHomeBtnText, { color: colors.inkPrimary }]}>Início</Text>
              </Pressable>
            )}
            <View style={{ minWidth: 0, flexShrink: 1 }}>
              <Text
                accessibilityRole="header"
                {...(Platform.OS === 'web' ? ({ 'aria-level': 1 } as any) : {})}
                style={[styles.topTitle, { color: colors.inkPrimary }]}
                numberOfLines={1}
              >
                {title}
              </Text>
              {subtitle ? (
                <Text style={[styles.topSubtitle, { color: colors.inkMuted }]} numberOfLines={1}>
                  {subtitle}
                </Text>
              ) : null}
            </View>
          </View>

          {/* Optional Center Slot (Canvas engines: Studio / Map) */}
          {headerCenter ? <View style={styles.topBarCenter}>{headerCenter}</View> : null}

          {/* Right: Screen Actions + ⌘K + 3-Theme Switcher */}
          <View style={styles.topBarRight}>
            {headerRight}

            {variant !== 'public' && (
              <Pressable
                onPress={openCommandPalette}
                accessibilityRole="button"
                accessibilityLabel="Abrir paleta de comandos"
                {...(Platform.OS === 'web' ? ({ title: 'Paleta de Comandos (Ctrl+K / ⌘K)' } as any) : {})}
                style={[
                  styles.cmdChip,
                  { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
                ]}
              >
                <SekundoIcon name="search" size={14} color={colors.inkMuted} />
                {isWideDesktop && variant === 'standard' && (
                  <Text style={[styles.cmdChipText, { color: colors.inkMuted }]}>Buscar</Text>
                )}
                <View style={[styles.kbdBox, { backgroundColor: colors.kbdBg, borderColor: colors.kbdBorder }]}>
                  <Text style={[styles.kbdText, { color: colors.inkMuted }]}>⌘K</Text>
                </View>
              </Pressable>
            )}

            {/* Theme Switcher: Full 3-pill on wide desktop standard; single cycle button in compact/canvas/mobile */}
            {isWideDesktop && variant === 'standard' ? (
              <View
                style={[
                  styles.themeSegment,
                  { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
                ]}
              >
                {themeOptions.map((opt) => {
                  const active = mode === opt.id;
                  return (
                    <Pressable
                      key={opt.id}
                      onPress={() => setMode(opt.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`Tema ${opt.label}`}
                      style={[
                        styles.themePill,
                        active && { backgroundColor: colors.surface, borderColor: colors.border },
                      ]}
                    >
                      <SekundoIcon
                        name={opt.icon}
                        size={13}
                        color={active ? colors.accent : colors.inkMuted}
                      />
                      <Text
                        style={[
                          styles.themePillText,
                          { color: active ? colors.inkPrimary : colors.inkMuted },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <Pressable
                onPress={cycleMode}
                accessibilityRole="button"
                accessibilityLabel={`Alternar tema (atual: ${theme.label})`}
                {...(Platform.OS === 'web' ? ({ title: `Tema: ${theme.label} (clique para alternar)` } as any) : {})}
                style={[
                  styles.iconSquareBtn,
                  { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
                ]}
              >
                <SekundoIcon
                  name={mode === 'light' ? 'sun' : mode === 'dark' ? 'moon' : 'contrast'}
                  size={14}
                  color={colors.inkPrimary}
                />
                <Text style={[styles.themePillText, { color: colors.inkPrimary }]} numberOfLines={1}>
                  {mode === 'light' ? 'Claro' : mode === 'dark' ? 'Escuro' : 'Campo'}
                </Text>
              </Pressable>
            )}
          </View>
        </View>

        {/* Inline Toast Feedback */}
        {toastMessage ? (
          <View
            style={[styles.toastBar, { backgroundColor: colors.accent }]}
            {...(Platform.OS === 'web' ? ({ 'aria-live': 'polite' } as any) : {})}
          >
            <SekundoIcon name="check" size={14} color={colors.accentInk} />
            <Text style={[styles.toastText, { color: colors.accentInk }]} numberOfLines={2}>
              {toastMessage}
            </Text>
          </View>
        ) : null}

        {/* Viewport Content */}
        <View style={styles.contentArea}>{children}</View>

        {/* Mobile Bottom Navigation */}
        {showMobileBottom && (
          <View
            style={[
              styles.mobileBottomBar,
              { backgroundColor: colors.surface, borderTopColor: colors.border },
            ]}
          >
            {mobileTabs.map((item) => {
              const active = Boolean(activeRoute && item.matchKeys.includes(activeRoute));
              return (
                <Pressable
                  key={item.key}
                  onPress={() => router.push(item.href as any)}
                  accessibilityRole="button"
                  accessibilityLabel={item.label}
                  style={styles.mobileTabItem}
                >
                  <SekundoIcon
                    name={item.icon}
                    size={18}
                    color={active ? colors.accent : colors.inkSecondary}
                  />
                  <Text
                    style={[
                      styles.mobileTabLabel,
                      { color: active ? colors.accent : colors.inkSecondary },
                      active && { fontWeight: '700' },
                    ]}
                    numberOfLines={1}
                  >
                    {item.shortLabel}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shellRoot: {
    flex: 1,
    flexDirection: 'row',
    width: '100%',
    height: '100%',
    overflow: 'hidden',
  },
  rail: {
    borderRightWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 8,
    justifyContent: 'space-between',
  },
  railBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingBottom: 14,
  },
  railBrandPress: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brandIcon: {
    width: 28,
    height: 28,
    borderRadius: 7,
  },
  brandName: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  brandTag: {
    fontSize: 10,
    fontWeight: '600',
  },
  railCollapseBtn: {
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: 7,
    height: 28,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  railCollapseText: {
    fontSize: 10,
    fontWeight: '600',
  },
  railNavGroup: {
    flex: 1,
    gap: 2,
  },
  railItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'transparent',
    minHeight: 38,
  },
  railItemCompact: {
    flexDirection: 'column',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
    paddingVertical: 6,
    gap: 3,
  },
  railItemCompactText: {
    fontSize: 10,
    fontWeight: '600',
    textAlign: 'center',
  },
  railItemText: {
    fontSize: 13,
    fontWeight: '600',
  },
  railFooter: {
    borderTopWidth: 1,
    paddingTop: 10,
    gap: 2,
  },
  railFooterText: {
    fontSize: 12,
    fontWeight: '600',
  },
  mainColumn: {
    flex: 1,
    minWidth: 0,
    minHeight: 0,
    flexDirection: 'column',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderBottomWidth: 1,
    gap: 10,
    flexWrap: 'wrap',
  },
  topBarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
    flexShrink: 1,
  },
  mobileHomeBtn: {
    flexDirection: 'row',
    gap: 5,
    paddingHorizontal: 9,
    height: 34,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mobileHomeBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
  topTitle: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  topSubtitle: {
    fontSize: 11,
    fontWeight: '500',
  },
  topBarCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    flexShrink: 1,
  },
  topBarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
    maxWidth: '100%',
  },
  cmdChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  cmdChipText: {
    fontSize: 12,
    fontWeight: '500',
  },
  kbdBox: {
    borderWidth: 1,
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  kbdText: {
    fontSize: 10,
    fontWeight: '700',
  },
  themeSegment: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 8,
    padding: 2,
    gap: 2,
    height: 34,
  },
  themePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    height: 28,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  themePillText: {
    fontSize: 11,
    fontWeight: '600',
  },
  iconSquareBtn: {
    flexDirection: 'row',
    gap: 5,
    paddingHorizontal: 9,
    height: 34,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toastBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  toastText: {
    fontSize: 12,
    fontWeight: '700',
  },
  contentArea: {
    flex: 1,
    minWidth: 0,
    minHeight: 0,
  },
  mobileBottomBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingTop: 6,
    paddingBottom: 8,
    paddingHorizontal: 4,
  },
  mobileTabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    minHeight: 44,
  },
  mobileTabLabel: {
    fontSize: 10,
    fontWeight: '600',
  },
});
