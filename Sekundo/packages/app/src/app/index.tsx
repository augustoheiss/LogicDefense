/**
 * Sekundo v3 — Workspace Hub (Editorial Precision Studio)
 *
 * Inspired by Microsoft 365, Google Workspace, Adobe Creative Cloud, and Linear:
 * - Persistent vector SVG App Rail (desktop) + compact utility bar (mobile)
 * - Global 3-theme selector (Claro Editorial · Escuro Studio · Alto Contraste Campo)
 * - Instant Command Palette (`Ctrl+K` / `⌘K`)
 * - Dedicated Agent-Native strip (Passaporte did:key · A2A v1.0 · @heisslab/sekundo-mcp · OpenRide Bridge)
 * - Zero emoji chrome, zero horizontal overflow, hydration-safe SSR (`isHydrated` guard)
 */

import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  Pressable,
  ActivityIndicator,
  Platform,
  useWindowDimensions,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useLocalEvent } from '../hooks/useLocalEvent';
import {
  getActiveEngines,
  DEFAULT_PRIVILEGE_MATRIX_PARTICIPANTS,
  generateOmniMasterSampleCsv,
  extractTokenFromURL,
  extractRoomFromURL,
  type ParticipantProfile,
} from '@sekundo/core';
import { deliverFile } from '../utils/deliverFile';
import { PrivilegeMatrixModal } from '../components/PrivilegeMatrixModal';
import {
  loadSavedPrivilegeParticipants,
  exportFullSiteOmniCsvFromStorage,
} from '../storage/omniStorageBridge';
import {
  hydrateMissingDriveEventsFromStoredSnapshots,
  isDriveLinkedEvent,
  getSpaceBadgeLabel,
  syncDriveLinkedEvent,
  resolveParticipantsForEvent,
  saveParticipantsForEvent,
} from '../sync/driveWorkspaceStore';
import { useSekundoTheme } from '../theme/ThemeContext';
import { SekundoIcon, type SekundoIconName } from '../components/ui/SekundoIcons';
import type { SekundoThemeMode } from '../theme/tokens';

interface WorkspaceDomainCard {
  id: string;
  title: string;
  description: string;
  route: string;
  secondaryLabel?: string;
  secondaryRoute?: string;
  icon: SekundoIconName;
  accentTone: 'accent' | 'emerald' | 'amber' | 'violet';
  meta: string;
}

export default function Dashboard() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { theme, mode, setMode, openCommandPalette } = useSekundoTheme();
  const { colors } = theme;

  const [isHydrated, setIsHydrated] = useState(false);
  const { events, loading, deleteEventState, refreshEvents } = useLocalEvent();
  const [participants, setParticipants] = useState<ParticipantProfile[]>(
    DEFAULT_PRIVILEGE_MATRIX_PARTICIPANTS
  );
  const [privilegeTargetEventId, setPrivilegeTargetEventId] = useState<string | undefined>(undefined);
  const [privilegeModalOpen, setPrivilegeModalOpen] = useState(false);
  const [syncingEventId, setSyncingEventId] = useState<string | null>(null);
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    setIsHydrated(true);
    if (typeof window !== 'undefined' && window.location?.hash?.startsWith('#/view')) {
      const tok = extractTokenFromURL(window.location.href) || '';
      const rm = extractRoomFromURL(window.location.href) || '';
      const q = new URLSearchParams();
      if (tok) q.set('data', tok);
      if (rm) q.set('room', rm);
      router.replace(`/view${q.toString() ? `?${q.toString()}` : ''}` as any);
      return;
    }
    hydrateMissingDriveEventsFromStoredSnapshots()
      .then((count) => {
        if (count > 0) void refreshEvents();
      })
      .catch(() => undefined);
    loadSavedPrivilegeParticipants().then((loaded) => {
      if (loaded && loaded.length > 0) {
        setParticipants(loaded);
      }
    });
  }, []);

  const showToast = (msg: string) => {
    setStatusToast(msg);
    setTimeout(() => setStatusToast(null), 4000);
  };

  const handleSaveParticipants = async (next: ParticipantProfile[]) => {
    setParticipants(next);
    await saveParticipantsForEvent(privilegeTargetEventId, events, next);
    showToast(
      privilegeTargetEventId
        ? `${next.length} perfis salvos na base do Google Drive. Clique em "Sincronizar" para gravar na planilha.`
        : `${next.length} perfis salvos na matriz local (Só PC).`
    );
  };

  const handleSyncDriveEventRow = async (ev: (typeof events)[number]) => {
    if (!isDriveLinkedEvent(ev) || syncingEventId) return;
    try {
      setSyncingEventId(ev.config.id);
      const isReader = ev.config.driveSync?.role === 'reader';
      const res = await syncDriveLinkedEvent({
        event: ev,
        mode: isReader ? 'pull' : 'push',
      });
      await refreshEvents();
      showToast(`✓ ${res.message}`);
    } catch (err: any) {
      showToast(`Erro ao sincronizar: ${err?.message || 'falha no Google Drive.'}`);
    } finally {
      setSyncingEventId(null);
    }
  };

  const handleDownloadOmniCsvGeral = async () => {
    try {
      const csv = await exportFullSiteOmniCsvFromStorage({ participants });
      await deliverFile(csv, 'sekundo_omni_geral.csv', 'text/csv;charset=utf-8');
      showToast('Backup Omni-CSV integral exportado.');
    } catch (e: any) {
      showToast(`Erro ao exportar: ${e?.message ?? e}`);
    }
  };

  const handleDownloadSampleOmniCsv = async () => {
    try {
      const csv = generateOmniMasterSampleCsv();
      await deliverFile(csv, 'sekundo_omni_exemplo.csv', 'text/csv;charset=utf-8');
      showToast('Arquivo modelo Omni-CSV baixado.');
    } catch (e: any) {
      showToast(`Erro ao gerar modelo: ${e?.message ?? e}`);
    }
  };

  const isDesktop = isHydrated && width >= 960;
  const isTablet = isHydrated && width >= 640 && width < 960;

  const driveUnitEvent =
    events.find((e) => e.config.driveSync?.spaceId === 'unit_operations') || null;
  const territoryEvents = events.filter((e) =>
    getActiveEngines(e.config).includes('territory_logistics')
  );
  const activeTerritoryEvent =
    driveUnitEvent ||
    territoryEvents.find((e) => e.config.id !== 'seed-territorios-padrao') ||
    territoryEvents[0] ||
    events[0] ||
    null;

  const activeScheduleEvent =
    driveUnitEvent ||
    events.find(
      (e) =>
        getActiveEngines(e.config).includes('roster_assignments') &&
        e.config.driveSync?.spaceId !== 'admin_governance'
    ) ||
    events[0] ||
    null;

  const scheduleRoute = activeScheduleEvent
    ? `/schedule-hub?id=${encodeURIComponent(activeScheduleEvent.config.id)}`
    : '/schedule-hub';
  const territoryRoute = activeTerritoryEvent
    ? `/territory-checklist?id=${encodeURIComponent(activeTerritoryEvent.config.id)}`
    : '/territory-checklist';
  const mapRoute = activeTerritoryEvent
    ? `/territory-map?id=${encodeURIComponent(activeTerritoryEvent.config.id)}`
    : '/territory-map';
  const primaryActiveEventId = activeScheduleEvent?.config.id || activeTerritoryEvent?.config.id || '';
  const hojeRoute = primaryActiveEventId
    ? `/hoje?id=${encodeURIComponent(primaryActiveEventId)}`
    : '/hoje';
  const studioRoute = primaryActiveEventId
    ? `/studio?id=${encodeURIComponent(primaryActiveEventId)}`
    : '/studio';
  const pdfFormsRoute = primaryActiveEventId
    ? `/pdf-forms?id=${encodeURIComponent(primaryActiveEventId)}`
    : '/pdf-forms';

  const railItems: Array<{ label: string; shortLabel: string; route: string; icon: SekundoIconName; active?: boolean }> = [
    { label: 'Início', shortLabel: 'Início', route: '/', icon: 'home', active: true },
    { label: 'Hoje & Rituais', shortLabel: 'Hoje', route: hojeRoute, icon: 'sparkles' },
    { label: 'Finanças', shortLabel: 'Finanças', route: '/coin', icon: 'wallet' },
    { label: 'Territórios', shortLabel: 'Territórios', route: territoryRoute, icon: 'checklist' },
    { label: 'Mapa CAD 2D', shortLabel: 'Mapa', route: mapRoute, icon: 'map' },
    { label: 'Escalas & Agenda', shortLabel: 'Escalas', route: scheduleRoute, icon: 'calendar' },
    { label: 'Estúdio PDF', shortLabel: 'Estúdio', route: studioRoute, icon: 'studio' },
    { label: 'Google Drive', shortLabel: 'Drive', route: '/share', icon: 'share' },
    { label: 'Guia & Vídeos', shortLabel: 'Guia', route: '/guia', icon: 'info' },
    { label: 'Agent Hub (A2A)', shortLabel: 'Agentes', route: '/agent-hub', icon: 'bot' },
  ];

  const domainCards: WorkspaceDomainCard[] = [
    {
      id: 'finance',
      title: 'Finanças & Coin-Engine',
      description: 'Planilha soberana com DRE determinística, modo privacidade, OpenAPI 3.1 e ponte direta com a carteira OpenRide.',
      route: '/coin',
      secondaryLabel: 'Console API',
      secondaryRoute: '/coin/api-test',
      icon: 'wallet',
      accentTone: 'emerald',
      meta: 'Local-First · sekundo_omni',
    },
    {
      id: 'territories',
      title: 'Territórios & Mapa CAD 2D',
      description: 'Prancheta tática de campo, polígonos GIS (GeoJSON, KML, XLSX), simbologia dinâmica e rotas otimizadas.',
      route: territoryRoute,
      secondaryLabel: 'Abrir Mapa CAD',
      secondaryRoute: mapRoute,
      icon: 'map',
      accentTone: 'amber',
      meta: 'WebGIS · Offline Tiles',
    },
    {
      id: 'schedules',
      title: 'Programação & Escalas',
      description: 'Matriz de 26 privilégios com rotação justa, anti-conflito, trocas auditadas e saída para WhatsApp e calendário ICS.',
      route: scheduleRoute,
      secondaryLabel: 'Privilégios',
      icon: 'calendar',
      accentTone: 'accent',
      meta: `${participants.length} perfis`,
    },
    {
      id: 'studio',
      title: 'Estúdio Documental SDOC',
      description: 'Editor bidirecional YAML em milímetros, 6 Templates Editoriais (A3/A4/A5/Carta/Tabloid), AcroForms e Smart PDF offline.',
      route: studioRoute,
      secondaryLabel: 'Formulários 1-Click',
      secondaryRoute: pdfFormsRoute,
      icon: 'studio',
      accentTone: 'violet',
      meta: 'YAML ⇄ SVG ⇄ PDF',
    },
    {
      id: 'hoje',
      title: 'Cockpit Hoje & Rituais HITL',
      description: 'Consolida dados reais da base ativa (Drive ou Local), Coin-Engine, WhatsApp, PDFs e rituais sob confirmação humana.',
      route: hojeRoute,
      secondaryLabel: 'Importar CSV/GIS',
      secondaryRoute: '/csv-import',
      icon: 'sparkles',
      accentTone: 'accent',
      meta: '10 Leis Universais',
    },
    {
      id: 'agents',
      title: 'Agent Hub · A2A v1.0 & MCP',
      description: 'Passaporte Pessoal did:key (compatível com OpenRide), servidor MCP de 23 tools (Escalas, Territórios GIS, Quadro PDF A4), propostas HITL e BYOK em RAM.',
      route: '/agent-hub',
      secondaryLabel: 'Google Drive',
      secondaryRoute: '/share',
      icon: 'bot',
      accentTone: 'violet',
      meta: 'A2A v1.0 · Zero-PII',
    },
  ];

  const tonePalette = (tone: WorkspaceDomainCard['accentTone']) => {
    if (tone === 'emerald') return { fg: colors.emerald, bg: colors.emeraldSoft };
    if (tone === 'amber') return { fg: colors.amber, bg: colors.amberSoft };
    if (tone === 'violet') return { fg: colors.violet, bg: colors.violetSoft };
    return { fg: colors.accent, bg: colors.accentSoft };
  };

  const themeOptions: Array<{ id: SekundoThemeMode; label: string; icon: SekundoIconName }> = [
    { id: 'light', label: 'Claro', icon: 'sun' },
    { id: 'dark', label: 'Escuro', icon: 'moon' },
    { id: 'field', label: 'Campo', icon: 'contrast' },
  ];

  return (
    <SafeAreaView style={[styles.safeRoot, { backgroundColor: colors.canvas }]}>
      <View style={styles.shellRow}>
        {/* Left Navigation Rail (Desktop & Tablet — Google Workspace / Office / Linear) */}
        {(isDesktop || isTablet) && (
          <View
            style={[
              styles.appRail,
              {
                width: isDesktop ? 228 : 76,
                backgroundColor: colors.rail,
                borderRightColor: colors.border,
              },
            ]}
          >
            <View style={[styles.railBrand, { borderBottomColor: colors.border }]}>
              <Image
                source={require('../../assets/images/app-icon.png')}
                style={styles.brandMark}
              />
              {isDesktop && (
                <View>
                  <Text style={[styles.brandName, { color: colors.inkPrimary }]}>Sekundo</Text>
                  <Text style={[styles.brandVersion, { color: colors.inkMuted }]}>Sovereign v3</Text>
                </View>
              )}
            </View>

            <ScrollView style={styles.railNav} contentContainerStyle={{ gap: 4 }}>
              {railItems.map((item) => (
                <Pressable
                  key={item.label}
                  onPress={() => router.push(item.route as any)}
                  accessibilityLabel={item.label}
                  style={[
                    styles.railBtn,
                    !isDesktop && styles.railBtnCompact,
                    {
                      backgroundColor: item.active ? colors.accentSoft : 'transparent',
                      justifyContent: isDesktop ? 'flex-start' : 'center',
                    },
                  ]}
                >
                  <SekundoIcon
                    name={item.icon}
                    size={17}
                    color={item.active ? colors.accent : colors.inkSecondary}
                  />
                  {isDesktop ? (
                    <Text
                      style={[
                        styles.railBtnText,
                        {
                          color: item.active ? colors.accent : colors.inkSecondary,
                          fontWeight: item.active ? '700' : '500',
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {item.label}
                    </Text>
                  ) : (
                    <Text
                      style={[
                        styles.railBtnCompactText,
                        {
                          color: item.active ? colors.accent : colors.inkSecondary,
                          fontWeight: item.active ? '700' : '600',
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {item.shortLabel}
                    </Text>
                  )}
                </Pressable>
              ))}
            </ScrollView>

            <View style={[styles.railFooter, { borderTopColor: colors.border }]}>
              <Pressable
                onPress={() => setPrivilegeModalOpen(true)}
                accessibilityLabel="Matriz de Privilégios"
                style={[
                  styles.railBtn,
                  !isDesktop && styles.railBtnCompact,
                  { justifyContent: isDesktop ? 'flex-start' : 'center' },
                ]}
              >
                <SekundoIcon name="shield" size={16} color={colors.inkMuted} />
                {isDesktop ? (
                  <Text style={[styles.railFooterText, { color: colors.inkSecondary }]}>
                    Privilégios ({participants.length})
                  </Text>
                ) : (
                  <Text style={[styles.railBtnCompactText, { color: colors.inkSecondary }]} numberOfLines={1}>
                    Equipe
                  </Text>
                )}
              </Pressable>
              <Pressable
                onPress={handleDownloadOmniCsvGeral}
                accessibilityLabel="Exportar Backup Omni-CSV"
                style={[
                  styles.railBtn,
                  !isDesktop && styles.railBtnCompact,
                  { justifyContent: isDesktop ? 'flex-start' : 'center' },
                ]}
              >
                <SekundoIcon name="download" size={16} color={colors.inkMuted} />
                {isDesktop ? (
                  <Text style={[styles.railFooterText, { color: colors.inkSecondary }]}>
                    Backup Omni-CSV
                  </Text>
                ) : (
                  <Text style={[styles.railBtnCompactText, { color: colors.inkSecondary }]} numberOfLines={1}>
                    Backup
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        )}

        {/* Right Main Column: Top Utility Bar + Scrollable Workspace Canvas */}
        <View style={styles.mainColumn}>
          <View style={[styles.topBar, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
            {!isDesktop && !isTablet && (
              <View style={styles.mobileBrand}>
                <Image
                  source={require('../../assets/images/app-icon.png')}
                  style={styles.brandMarkSm}
                />
                <Text style={[styles.brandName, { color: colors.inkPrimary }]}>Sekundo</Text>
              </View>
            )}

            {/* Global Command Palette Search Trigger */}
            <Pressable
              onPress={openCommandPalette}
              accessibilityLabel="Abrir paleta de comandos"
              style={[
                styles.commandTrigger,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                },
              ]}
            >
              <SekundoIcon name="search" size={15} color={colors.inkMuted} />
              <Text style={[styles.commandTriggerText, { color: colors.inkMuted }]} numberOfLines={1}>
                {isDesktop ? 'Buscar módulo, comando, Passaporte ou tema...' : 'Buscar...'}
              </Text>
              <View style={[styles.kbdChip, { backgroundColor: colors.kbdBg, borderColor: colors.kbdBorder }]}>
                <Text style={[styles.kbdText, { color: colors.inkMuted }]}>⌘K</Text>
              </View>
            </Pressable>

            {/* 3-Theme Segmented Switcher (Claro | Escuro | Campo) */}
            <View style={[styles.themeSegment, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
              {themeOptions.map((opt) => {
                const active = mode === opt.id;
                return (
                  <Pressable
                    key={opt.id}
                    onPress={() => setMode(opt.id)}
                    accessibilityLabel={`Tema ${opt.label}`}
                    style={[
                      styles.themeOption,
                      active && { backgroundColor: colors.surface, borderColor: colors.border },
                    ]}
                  >
                    <SekundoIcon
                      name={opt.icon}
                      size={14}
                      color={active ? colors.accent : colors.inkMuted}
                    />
                    <Text
                      style={[
                        styles.themeOptionText,
                        { color: active ? colors.inkPrimary : colors.inkMuted },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Pressable
              onPress={() => router.push('/create-event' as any)}
              style={[styles.newBtn, { backgroundColor: colors.accent }]}
            >
              <SekundoIcon name="plus" size={15} color={colors.accentInk} />
              {isDesktop && <Text style={[styles.newBtnText, { color: colors.accentInk }]}>Novo</Text>}
            </Pressable>
          </View>

          {statusToast && (
            <View style={[styles.toastBar, { backgroundColor: colors.accent }]}>
              <SekundoIcon name="check" size={14} color={colors.accentInk} />
              <Text style={[styles.toastText, { color: colors.accentInk }]}>{statusToast}</Text>
            </View>
          )}

          <ScrollView contentContainerStyle={styles.canvasScroll}>
            {/* Editorial Workspace Header + Contextual 3-Action Ribbon */}
            <View style={styles.heroSection}>
              <View style={{ flex: 1, minWidth: 240 }}>
                <Text
                  accessibilityRole="header"
                  {...(Platform.OS === 'web' ? ({ 'aria-level': 1 } as any) : {})}
                  style={[styles.heroTitle, { color: colors.inkPrimary }]}
                >
                  Workspace Soberano Local-First
                </Text>
                <Text style={[styles.heroLead, { color: colors.inkSecondary }]}>
                  Seus dados ficam no seu dispositivo. Opere finanças, mapas CAD, escalas e documentos PDF manualmente ou conecte agentes autônomos via A2A v1.0 e MCP.
                </Text>
              </View>

              <View style={styles.ribbonActions}>
                <Pressable
                  onPress={() => router.push('/csv-import' as any)}
                  style={[styles.ribbonBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
                >
                  <SekundoIcon name="upload" size={15} color={colors.inkPrimary} />
                  <Text style={[styles.ribbonBtnText, { color: colors.inkPrimary }]}>Importar CSV / GIS</Text>
                </Pressable>
                <Pressable
                  onPress={handleDownloadOmniCsvGeral}
                  style={[styles.ribbonBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
                >
                  <SekundoIcon name="download" size={15} color={colors.inkPrimary} />
                  <Text style={[styles.ribbonBtnText, { color: colors.inkPrimary }]}>Exportar Backup</Text>
                </Pressable>
                <Pressable
                  onPress={handleDownloadSampleOmniCsv}
                  style={[styles.ribbonBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
                >
                  <SekundoIcon name="studio" size={15} color={colors.inkMuted} />
                  <Text style={[styles.ribbonBtnText, { color: colors.inkSecondary }]}>Modelo CSV</Text>
                </Pressable>
              </View>
            </View>

            {/* Agent-Native Callout Strip (Distinctive Architectural Focal Point) */}
            <View
              style={[
                styles.agentBanner,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.accent,
                },
              ]}
            >
              <View style={[styles.agentIconBadge, { backgroundColor: colors.accentSoft }]}>
                <SekundoIcon name="bot" size={20} color={colors.accent} />
              </View>
              <View style={{ flex: 1, minWidth: 220 }}>
                <Text style={[styles.agentBannerTitle, { color: colors.inkPrimary }]}>
                  Pronto para Agentes · A2A v1.0, Passaporte did:key e MCP
                </Text>
                <Text style={[styles.agentBannerDesc, { color: colors.inkSecondary }]}>
                  Use o mesmo Cartão Pessoal Ed25519 do OpenRide, sincronize sua carteira (orfk_*) ou conecte Claude, Cursor e Antigravity com 23 tools determinísticas (0 tokens LLM).
                </Text>
              </View>
              <Pressable
                onPress={() => router.push('/agent-hub' as any)}
                style={[styles.agentCtaBtn, { backgroundColor: colors.accent }]}
              >
                <SekundoIcon name="key" size={15} color={colors.accentInk} />
                <Text style={[styles.agentCtaText, { color: colors.accentInk }]}>Abrir Agent Hub</Text>
              </Pressable>
            </View>

            {/* 6 Clean Workspace Modules Grid */}
            <View style={styles.sectionHeader}>
              <Text style={[styles.sectionTitle, { color: colors.inkPrimary }]}>Módulos do Workspace</Text>
              <Text style={[styles.sectionMeta, { color: colors.inkMuted }]}>
                Pressione ⌘K para saltar direto para qualquer ferramenta
              </Text>
            </View>

            <View style={styles.domainGrid}>
              {domainCards.map((card) => {
                const tone = tonePalette(card.accentTone);
                return (
                  <Pressable
                    key={card.id}
                    onPress={() => router.push(card.route as any)}
                    style={[
                      styles.domainCard,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                        width: isDesktop ? '31.8%' : isTablet ? '48.2%' : '100%',
                      },
                    ]}
                  >
                    <View style={styles.domainTopRow}>
                      <View style={[styles.domainIcon, { backgroundColor: tone.bg }]}>
                        <SekundoIcon name={card.icon} size={18} color={tone.fg} />
                      </View>
                      <Text style={[styles.domainMeta, { color: colors.inkMuted }]}>{card.meta}</Text>
                    </View>

                    <Text style={[styles.domainTitle, { color: colors.inkPrimary }]}>{card.title}</Text>
                    <Text style={[styles.domainDesc, { color: colors.inkSecondary }]}>
                      {card.description}
                    </Text>

                    <View style={[styles.domainFooter, { borderTopColor: colors.border }]}>
                      <Text style={[styles.domainPrimaryLink, { color: tone.fg }]}>Abrir módulo</Text>
                      {card.secondaryLabel && (
                        <Pressable
                          onPress={(e) => {
                            e.stopPropagation();
                            if (card.secondaryRoute) {
                              router.push(card.secondaryRoute as any);
                            } else if (card.id === 'schedules') {
                              setPrivilegeModalOpen(true);
                            }
                          }}
                          style={[styles.domainSecondaryChip, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}
                        >
                          <Text style={[styles.domainSecondaryText, { color: colors.inkSecondary }]}>
                            {card.secondaryLabel}
                          </Text>
                        </Pressable>
                      )}
                    </View>
                  </Pressable>
                );
              })}
            </View>

            {/* Local & Google Drive Events List (strictly badged: Drive vs Local Só PC) */}
            <View style={[styles.sectionHeader, { marginTop: 8 }]}>
              <Text style={[styles.sectionTitle, { color: colors.inkPrimary }]}>
                Bases &amp; Planilhas ({events.length}) — Drive Privado vs. Local (Só PC)
              </Text>
              <Pressable
                onPress={() => router.push('/share' as any)}
                style={[styles.inlineLinkBtn, { borderColor: colors.border, backgroundColor: colors.surface }]}
              >
                <SekundoIcon name="share" size={14} color={colors.accent} />
                <Text style={[styles.inlineLinkText, { color: colors.accent }]}>Google Drive</Text>
              </Pressable>
            </View>

            <View style={[styles.eventsTable, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              {loading ? (
                <View style={styles.emptyEvents}>
                  <ActivityIndicator size="small" color={colors.accent} />
                </View>
              ) : events.length === 0 ? (
                <View style={styles.emptyEvents}>
                  <Text style={[styles.emptyTitle, { color: colors.inkPrimary }]}>
                    Nenhuma base personalizada salva ainda
                  </Text>
                  <Text style={[styles.emptySub, { color: colors.inkMuted }]}>
                    Crie um evento multi-engine ou importe uma planilha CSV, XLSX, KML ou GeoJSON para começar.
                  </Text>
                  <View style={styles.emptyActions}>
                    <Pressable
                      onPress={() => router.push('/create-event' as any)}
                      style={[styles.agentCtaBtn, { backgroundColor: colors.accent }]}
                    >
                      <SekundoIcon name="plus" size={15} color={colors.accentInk} />
                      <Text style={[styles.agentCtaText, { color: colors.accentInk }]}>Criar Evento</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => router.push('/csv-import' as any)}
                      style={[styles.ribbonBtn, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}
                    >
                      <SekundoIcon name="upload" size={15} color={colors.inkPrimary} />
                      <Text style={[styles.ribbonBtnText, { color: colors.inkPrimary }]}>Importar Arquivo</Text>
                    </Pressable>
                  </View>
                </View>
              ) : (
                events.map((ev, idx) => {
                  const engines = getActiveEngines(ev.config);
                  const isDrive = isDriveLinkedEvent(ev);
                  const driveSync = ev.config.driveSync;
                  const isAdminsSpace = driveSync?.spaceId === 'admin_governance';
                  const hasSchedule =
                    !isAdminsSpace &&
                    (engines.includes('roster_assignments') ||
                      Boolean(driveSync?.modules?.includes('schedules')));
                  const hasTerritory =
                    !isAdminsSpace &&
                    (engines.includes('territory_logistics') ||
                      Boolean(driveSync?.modules?.includes('territories')));
                  const isSyncing = syncingEventId === ev.config.id;
                  const isConfirming = confirmDeleteId === ev.config.id;
                  return (
                    <View
                      key={ev.config.id}
                      style={[
                        styles.eventRow,
                        idx > 0 && { borderTopWidth: 1, borderTopColor: colors.border },
                      ]}
                    >
                      <View style={{ flex: 1, minWidth: 200 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <Text style={[styles.eventName, { color: colors.inkPrimary }]}>
                            {ev.config.name}
                          </Text>
                          <View
                            style={{
                              paddingHorizontal: 8,
                              paddingVertical: 2,
                              borderRadius: 999,
                              borderWidth: 1,
                              backgroundColor: isDrive ? colors.emeraldSoft : colors.surfaceMuted,
                              borderColor: isDrive ? colors.emerald : colors.border,
                            }}
                          >
                            <Text
                              style={{
                                fontSize: 11,
                                fontWeight: '700',
                                color: isDrive ? colors.emerald : colors.inkMuted,
                              }}
                            >
                              {isDrive
                                ? `Google Drive · ${getSpaceBadgeLabel(driveSync?.spaceId)}`
                                : 'Local · Só PC'}
                            </Text>
                          </View>
                        </View>
                        <Text style={[styles.eventMeta, { color: colors.inkMuted }]}>
                          {isDrive
                            ? `${driveSync?.role === 'reader' ? 'Somente Leitura' : 'Admin (Sincronizável)'}${
                                driveSync?.lastSyncedAtIso
                                  ? ` · Sincronizado ${new Date(driveSync.lastSyncedAtIso).toLocaleString('pt-BR')}`
                                  : ''
                              }`
                            : `100% local (nunca compartilhada automaticamente) · ${engines.join(', ')}`}
                        </Text>
                      </View>
                      <View style={styles.eventActions}>
                        {hasSchedule && (
                          <Pressable
                            onPress={() =>
                              router.push(`/schedule-hub?id=${encodeURIComponent(ev.config.id)}` as any)
                            }
                            style={[styles.rowActionBtn, { borderColor: colors.accent, backgroundColor: colors.accentSoft }]}
                          >
                            <Text style={[styles.rowActionText, { color: colors.accent }]}>Escalas</Text>
                          </Pressable>
                        )}
                        {hasTerritory && (
                          <>
                            <Pressable
                              onPress={() =>
                                router.push(
                                  `/territory-checklist?id=${encodeURIComponent(ev.config.id)}` as any
                                )
                              }
                              style={[styles.rowActionBtn, { borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
                            >
                              <Text style={[styles.rowActionText, { color: colors.inkPrimary }]}>Territórios</Text>
                            </Pressable>
                            <Pressable
                              onPress={() =>
                                router.push(`/territory-map?id=${encodeURIComponent(ev.config.id)}` as any)
                              }
                              style={[styles.rowActionBtn, { borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
                            >
                              <Text style={[styles.rowActionText, { color: colors.inkPrimary }]}>Mapa</Text>
                            </Pressable>
                          </>
                        )}
                        {isAdminsSpace && (
                          <Pressable
                            onPress={async () => {
                              const loaded = await resolveParticipantsForEvent(ev.config.id, events);
                              setParticipants(loaded);
                              setPrivilegeTargetEventId(ev.config.id);
                              setPrivilegeModalOpen(true);
                            }}
                            style={[styles.rowActionBtn, { borderColor: colors.accent, backgroundColor: colors.accentSoft }]}
                          >
                            <Text style={[styles.rowActionText, { color: colors.accent }]}>Privilégios</Text>
                          </Pressable>
                        )}
                        {isDrive && (
                          <Pressable
                            onPress={() => handleSyncDriveEventRow(ev)}
                            disabled={Boolean(syncingEventId)}
                            style={[styles.rowActionBtn, { borderColor: colors.emerald, backgroundColor: colors.emeraldSoft }]}
                          >
                            <Text style={[styles.rowActionText, { color: colors.emerald }]}>
                              {isSyncing
                                ? 'Sincronizando…'
                                : driveSync?.role === 'reader'
                                  ? 'Puxar'
                                  : 'Sincronizar'}
                            </Text>
                          </Pressable>
                        )}
                        <Pressable
                          onPress={() =>
                            router.push(`/skeleton-editor?id=${encodeURIComponent(ev.config.id)}` as any)
                          }
                          style={[styles.rowActionBtn, { borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
                        >
                          <Text style={[styles.rowActionText, { color: colors.inkPrimary }]}>Editor</Text>
                        </Pressable>
                        {isConfirming ? (
                          <Pressable
                            onPress={async () => {
                              await deleteEventState(ev.config.id);
                              setConfirmDeleteId(null);
                              showToast(`Base "${ev.config.name}" removida deste navegador.`);
                            }}
                            style={[styles.rowActionBtn, { borderColor: colors.danger, backgroundColor: colors.dangerSoft }]}
                          >
                            <Text style={[styles.rowActionText, { color: colors.danger }]}>Confirmar</Text>
                          </Pressable>
                        ) : (
                          <Pressable
                            onPress={() => setConfirmDeleteId(ev.config.id)}
                            style={[styles.rowActionBtn, { borderColor: colors.border, backgroundColor: 'transparent' }]}
                          >
                            <Text style={[styles.rowActionText, { color: colors.inkMuted }]}>Remover</Text>
                          </Pressable>
                        )}
                      </View>
                    </View>
                  );
                })
              )}
            </View>
          </ScrollView>

          {/* Compact Bottom Bar on Mobile (< 640px) */}
          {!isDesktop && !isTablet && (
            <View style={[styles.mobileBottomBar, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
              {[
                { label: 'Hoje', route: '/hoje', icon: 'sparkles' as SekundoIconName },
                { label: 'Finanças', route: '/coin', icon: 'wallet' as SekundoIconName },
                { label: 'Mapa', route: mapRoute, icon: 'map' as SekundoIconName },
                { label: 'Estúdio', route: '/studio', icon: 'studio' as SekundoIconName },
                { label: 'Agentes', route: '/agent-hub', icon: 'bot' as SekundoIconName },
              ].map((tab) => (
                <Pressable
                  key={tab.label}
                  onPress={() => router.push(tab.route as any)}
                  style={styles.mobileTabBtn}
                >
                  <SekundoIcon name={tab.icon} size={18} color={colors.inkSecondary} />
                  <Text style={[styles.mobileTabText, { color: colors.inkSecondary }]}>{tab.label}</Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      </View>

      <PrivilegeMatrixModal
        visible={privilegeModalOpen}
        onClose={() => setPrivilegeModalOpen(false)}
        participants={participants}
        onChangeParticipants={handleSaveParticipants}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeRoot: { flex: 1 },
  shellRow: { flex: 1, flexDirection: 'row' },
  appRail: {
    borderRightWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 10,
    justifyContent: 'space-between',
  },
  railBrand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingBottom: 14,
    marginBottom: 10,
    borderBottomWidth: 1,
    paddingHorizontal: 4,
  },
  brandMark: { width: 32, height: 32, borderRadius: 8 },
  brandMarkSm: { width: 26, height: 26, borderRadius: 6 },
  brandName: { fontSize: 16, fontWeight: '700', letterSpacing: -0.3 },
  brandVersion: { fontSize: 11, fontWeight: '500' },
  railNav: { flex: 1 },
  railBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 8,
  },
  railBtnCompact: {
    flexDirection: 'column',
    gap: 3,
    paddingHorizontal: 4,
    paddingVertical: 6,
  },
  railBtnCompactText: {
    fontSize: 10,
    textAlign: 'center',
  },
  railBtnText: { fontSize: 13 },
  railFooter: {
    paddingTop: 10,
    borderTopWidth: 1,
    gap: 4,
  },
  railFooterText: { fontSize: 12, fontWeight: '500' },
  mainColumn: { flex: 1, minWidth: 0 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 10,
  },
  mobileBrand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  commandTrigger: {
    flex: 1,
    maxWidth: 460,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    height: 36,
    borderRadius: 9,
    borderWidth: 1,
  },
  commandTriggerText: { flex: 1, fontSize: 13 },
  kbdChip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
    borderWidth: 1,
  },
  kbdText: { fontSize: 11, fontWeight: '600' },
  themeSegment: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 3,
    borderRadius: 9,
    borderWidth: 1,
    gap: 2,
  },
  themeOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  themeOptionText: { fontSize: 12, fontWeight: '600' },
  newBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    height: 36,
    borderRadius: 8,
  },
  newBtnText: { fontSize: 13, fontWeight: '700' },
  toastBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  toastText: { fontSize: 13, fontWeight: '600' },
  canvasScroll: {
    padding: 20,
    gap: 20,
    maxWidth: 1180,
    width: '100%',
    alignSelf: 'center',
    paddingBottom: 40,
  },
  heroSection: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 16,
  },
  heroTitle: { fontSize: 26, fontWeight: '700', letterSpacing: -0.5 },
  heroLead: { fontSize: 14, lineHeight: 21, marginTop: 6, maxWidth: 640 },
  ribbonActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  ribbonBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 8,
    borderWidth: 1,
  },
  ribbonBtnText: { fontSize: 13, fontWeight: '600' },
  agentBanner: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
  },
  agentIconBadge: {
    width: 42,
    height: 42,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  agentBannerTitle: { fontSize: 15, fontWeight: '700' },
  agentBannerDesc: { fontSize: 13, lineHeight: 19, marginTop: 2 },
  agentCtaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 8,
  },
  agentCtaText: { fontSize: 13, fontWeight: '700' },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  sectionMeta: { fontSize: 12 },
  domainGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
  },
  domainCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 16,
    gap: 10,
    justifyContent: 'space-between',
  },
  domainTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  domainIcon: {
    width: 36,
    height: 36,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  domainMeta: { fontSize: 11, fontWeight: '500' },
  domainTitle: { fontSize: 15, fontWeight: '700' },
  domainDesc: { fontSize: 13, lineHeight: 19 },
  domainFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    marginTop: 4,
    borderTopWidth: 1,
    gap: 8,
  },
  domainPrimaryLink: { fontSize: 13, fontWeight: '700' },
  domainSecondaryChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
  },
  domainSecondaryText: { fontSize: 11, fontWeight: '600' },
  inlineLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  inlineLinkText: { fontSize: 12, fontWeight: '600' },
  eventsTable: {
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
  },
  emptyEvents: {
    padding: 24,
    alignItems: 'flex-start',
    gap: 8,
  },
  emptyTitle: { fontSize: 15, fontWeight: '700' },
  emptySub: { fontSize: 13, lineHeight: 19 },
  emptyActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  eventRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 13,
    gap: 12,
    flexWrap: 'wrap',
  },
  eventName: { fontSize: 14, fontWeight: '600' },
  eventMeta: { fontSize: 12, marginTop: 2 },
  eventActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowActionBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 7,
    borderWidth: 1,
  },
  rowActionText: { fontSize: 12, fontWeight: '600' },
  mobileBottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 8,
    borderTopWidth: 1,
  },
  mobileTabBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  mobileTabText: { fontSize: 11, fontWeight: '600' },
});
