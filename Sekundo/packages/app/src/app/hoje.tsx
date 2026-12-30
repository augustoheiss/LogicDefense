/**
 * Page: hoje
 *
 * Sekundo — Live Operational Cockpit "Hoje & Rituais" (100% Real Data + Workspace Isolation).
 *
 * Architecture:
 * - Resolves the active Workspace/Base (`?id=` -> user selection -> Google Drive `unit_operations`
 *   -> active local user event) and strictly isolates Google Drive bases from Local-Only PC bases.
 * - ZERO silent demo data: starts empty and loads real data from `useSkeleton(activeEventId)`,
 *   `resolveParticipantsForEvent()`, local saved registries (when non-Drive), `@sekundo/coin-engine`
 *   (`loadDB()` — strictly local/private), and operational module stores (`roster-swap`, `run-of-show`,
 *   `tournament-bracket`, `activityLogStore`). Demo mode is strictly opt-in via explicit button.
 * - Refreshes live on screen focus (`useFocusEffect`) and cross-tab storage / Coin DB updates.
 * - Exposes ALL 6 Notice Board PDF templates, multi-sheet formats (A3/A4/A5/Carta/Ofício/Tabloid),
 *   4-Up slips, and all 4 Territory PDF modes (100% parity with API & MCP) executing over REAL data.
 */

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  ScrollView,
  Pressable,
  Linking,
  StyleSheet,
  Platform,
} from 'react-native';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import {
  DEFAULT_SEKUNDO_APP_YAML,
  parseAppManifestYaml,
  computeHojeCockpitSummary,
  buildProgramacaoReuniaoRegistry,
  buildTerritoriosS13HistoricalRegistry,
  isSampleTerritorySeedRegistry,
  selectEnginePartitionNodes,
  extractStructuredSessions,
  buildWeeklyWhatsAppDispatchQueue,
  DEFAULT_WHATSAPP_ASSISTANT_CONFIG,
  writeUnifiedOutput,
  exportOmniCsvBundle,
  yieldToUiFrame,
  BOARD_TEMPLATES,
  BOARD_TEMPLATE_LIST,
  BOARD_PAGE_FORMAT_OPTIONS,
  type FlatSkeletonEntry,
  type ParticipantProfile,
  type BoardTemplateId,
  type PageFormatId,
  type PageOrientation,
  type ActivityLogEntry,
  type EventState,
} from '@sekundo/core';
import { loadDB, getPrivacyModeSync } from '@sekundo/coin-engine';
import {
  loadAppManifestYaml,
  saveAppManifestYaml,
  loadSdocTemplate,
  loadRosterSwaps,
  loadRunOfShow,
  loadTournamentState,
  loadSkeleton as loadStoredSkeleton,
} from '../storage/localStorage';
import {
  loadPersistedActivityLog,
  recordPersistedActivityEvent,
} from '../storage/activityLogStore';
import { deliverFile } from '../utils/deliverFile';
import { useLocalEvent } from '../hooks/useLocalEvent';
import { useSkeleton } from '../hooks/useSkeleton';
import {
  hydrateMissingDriveEventsFromStoredSnapshots,
  isDriveLinkedEvent,
  getSpaceBadgeLabel,
  getActiveDriveOperationalEvents,
  resolveParticipantsForEvent,
  loadCachedFolderDiagnosticsSummary,
  type CachedFolderDiagnosticsSummary,
} from '../sync/driveWorkspaceStore';
import {
  getActiveGoogleDriveSession,
  getRememberedGoogleAccount,
  restorePersistedGoogleDriveSession,
} from '../sync/googleDriveAuth';
import { SekundoDriveTopBarActions } from '../components/share/SekundoDriveTopBarActions';
import {
  exportFullSiteOmniCsvFromStorage,
  commitOmniCsvBundleToStorage,
  loadSavedScheduleRegistry,
  loadSavedTerritoryRegistry,
} from '../storage/omniStorageBridge';
import {
  pickBrowserSpreadsheetFile,
  useSekundoImportPipeline,
} from '../hooks/useSekundoImportPipeline';
import { SekundoImportModal } from '../components/csv/SekundoImportModal';
import { useSekundoTheme } from '../theme/ThemeContext';
import {
  SekundoAppShell,
  SekundoButton,
  SekundoBadge,
  SekundoCard,
  SekundoDataRow,
  SekundoEmptyState,
  SekundoOverflowMenu,
  SekundoSectionHeader,
  SekundoSegmentedTabs,
  SekundoStatStrip,
} from '../components/ui/kit';

type HojeCadToolId =
  | 'compromissos'
  | 'mensagens'
  | 'documentos'
  | 'territorios'
  | 'financas'
  | 'operacoes'
  | 'rituais'
  | 'compositor';

interface CoinLiveSummary {
  loaded: boolean;
  hasData: boolean;
  tableName: string;
  tableCount: number;
  rowCount: number;
  incomeTotal: number;
  expenseTotal: number;
  netBalance: number;
  privacyMode: boolean;
  recentRows: Array<{ id: string; date: string; description: string; category: string; amount: number; isIncome: boolean }>;
}

interface OperationalModulesSummary {
  pendingSwaps: number;
  totalSwaps: number;
  rosCueCount: number;
  tournamentMatchCount: number;
  activityCount: number;
  recentLogs: ActivityLogEntry[];
  hasSavedStudioTemplate: boolean;
}

function formatMoneyBr(value: number, privacyMode: boolean): string {
  if (privacyMode) return 'R$ •••••';
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(Number.isFinite(value) ? value : 0);
}

export default function HojeCockpitScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const { events, refreshEvents, checkAndRunRollover } = useLocalEvent();
  const importPipeline = useSekundoImportPipeline();

  const [selectedEventId, setSelectedEventId] = useState<string>(String(params.id || '').trim());
  const [manifestYaml, setManifestYaml] = useState<string>(DEFAULT_SEKUNDO_APP_YAML);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [confirmedRitualId, setConfirmedRitualId] = useState<string | null>(null);
  const [activeTool, setActiveTool] = useState<HojeCadToolId>('compromissos');

  // Strictly real loaded registries (NEVER pre-seeded with demo data!)
  const [localFallbackSchedule, setLocalFallbackSchedule] = useState<FlatSkeletonEntry[]>([]);
  const [localFallbackTerritory, setLocalFallbackTerritory] = useState<FlatSkeletonEntry[]>([]);
  const [driveMultiSchedule, setDriveMultiSchedule] = useState<FlatSkeletonEntry[]>([]);
  const [driveMultiTerritory, setDriveMultiTerritory] = useState<FlatSkeletonEntry[]>([]);
  const [participants, setParticipants] = useState<ParticipantProfile[]>([]);
  const [demoPreviewActive, setDemoPreviewActive] = useState<boolean>(false);
  const [isHydratingData, setIsHydratingData] = useState<boolean>(true);
  const [folderDiagSummary, setFolderDiagSummary] = useState<CachedFolderDiagnosticsSummary | null>(
    () =>
      loadCachedFolderDiagnosticsSummary(
        getActiveGoogleDriveSession()?.email || getRememberedGoogleAccount()?.email || null
      )
  );
  const [googleEmailBadge, setGoogleEmailBadge] = useState<string | null>(
    () => getActiveGoogleDriveSession()?.email || getRememberedGoogleAccount()?.email || null
  );

  // Quick PDF Template options directly inside Hoje -> Documentos
  const [quickBoardTemplate, setQuickBoardTemplate] = useState<BoardTemplateId>('editorial_slate');
  const [quickPageFormat, setQuickPageFormat] = useState<PageFormatId>('a4');
  const [quickOrientation, setQuickOrientation] = useState<PageOrientation>('portrait');

  // Coin-Engine live summary (100% Local-Only Personal Finance)
  const [coinSummary, setCoinSummary] = useState<CoinLiveSummary>({
    loaded: false,
    hasData: false,
    tableName: '',
    tableCount: 0,
    rowCount: 0,
    incomeTotal: 0,
    expenseTotal: 0,
    netBalance: 0,
    privacyMode: false,
    recentRows: [],
  });

  // Operational secondary modules (Swaps, Run-of-Show, Tournament, Activity Log, Studio SDOC)
  const [opsSummary, setOpsSummary] = useState<OperationalModulesSummary>({
    pendingSwaps: 0,
    totalSwaps: 0,
    rosCueCount: 0,
    tournamentMatchCount: 0,
    activityCount: 0,
    recentLogs: [],
    hasSavedStudioTemplate: false,
  });

  // Sync URL ?id= into selectedEventId when route changes
  useEffect(() => {
    const paramId = String(params.id || '').trim();
    if (paramId) {
      setSelectedEventId(paramId);
    }
  }, [params.id]);

  // Resolve the active workspace/event (Drive unit_operations preferred if no explicit ?id=)
  const activeEvent: EventState | null = useMemo(() => {
    if (selectedEventId) {
      const exact = events.find((e) => e.config.id === selectedEventId);
      if (exact) return exact;
    }
    const driveUnit = events.find(
      (e) => e.config.driveSync?.spaceId === 'unit_operations'
    );
    if (driveUnit) return driveUnit;
    const nonAdminEvent = events.find(
      (e) =>
        e.config.driveSync?.spaceId !== 'admin_governance' &&
        e.config.id !== 'seed-territorios-padrao'
    );
    if (nonAdminEvent) return nonAdminEvent;
    return events[0] || null;
  }, [events, selectedEventId]);

  const activeEventId = activeEvent?.config.id || selectedEventId || '';
  const isDriveBase = isDriveLinkedEvent(activeEvent);
  const { flatRegistry, reload: reloadSkeleton } = useSkeleton(activeEventId);

  const eventsRef = useRef<EventState[]>(events);
  eventsRef.current = events;
  const refreshEventsRef = useRef(refreshEvents);
  refreshEventsRef.current = refreshEvents;
  const loadInFlightRef = useRef<boolean>(false);

  // One-time Drive snapshot hydration & encrypted Google session restore on mount (never inside focus loop!)
  useEffect(() => {
    let active = true;
    (async () => {
      const restored = await restorePersistedGoogleDriveSession().catch(() => ({
        session: null,
        remembered: null,
      }));
      if (active) {
        setGoogleEmailBadge(restored.session?.email || restored.remembered?.email || null);
      }
      const hydrated = await hydrateMissingDriveEventsFromStoredSnapshots().catch(() => 0);
      if (active && hydrated > 0) {
        await refreshEventsRef.current().catch(() => undefined);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const loadAllCrossTabData = useCallback(async () => {
    if (loadInFlightRef.current) return;
    loadInFlightRef.current = true;
    setIsHydratingData(true);
    try {
      const savedYaml = await loadAppManifestYaml().catch(() => null);
      if (savedYaml && savedYaml.trim().length > 0) {
        setManifestYaml(savedYaml);
      }
      const currentEmail =
        getActiveGoogleDriveSession()?.email || getRememberedGoogleAccount()?.email || null;
      setGoogleEmailBadge(currentEmail);
      setFolderDiagSummary(loadCachedFolderDiagnosticsSummary(currentEmail));

      // 1. Load participants strictly scoped to Drive vs Local
      const resolvedPrivs = await resolveParticipantsForEvent(
        activeEventId || undefined,
        eventsRef.current
      ).catch(() => []);
      setParticipants(resolvedPrivs);

      // 2. Load Local-Only PC fallback registries ONLY when NOT viewing a Drive base;
      //    when viewing Drive bases, aggregate ALL simultaneously loaded Drive operational bases
      //    (e.g., Sheet 1 = Escalas + Sheet 2 = Territórios appear together in Hoje!).
      if (!isDriveBase) {
        setDriveMultiSchedule([]);
        setDriveMultiTerritory([]);
        const [sched, terr] = await Promise.all([
          loadSavedScheduleRegistry().catch(() => null),
          loadSavedTerritoryRegistry().catch(() => null),
        ]);
        const realSched = sched && sched.length > 0 ? sched : [];
        const realTerr =
          terr && terr.length > 0 && !isSampleTerritorySeedRegistry(terr) ? terr : [];
        setLocalFallbackSchedule(realSched);
        setLocalFallbackTerritory(realTerr);
      } else {
        // Strict Drive isolation: NEVER show Local PC fallbacks while inspecting a Drive base!
        setLocalFallbackSchedule([]);
        setLocalFallbackTerritory([]);
        const driveOps = getActiveDriveOperationalEvents(eventsRef.current);
        if (driveOps.length > 1) {
          const allSkels = await Promise.all(
            driveOps.map((ev) => loadStoredSkeleton(ev.config.id).catch(() => null))
          );
          const mergedSched: FlatSkeletonEntry[] = [];
          const mergedTerr: FlatSkeletonEntry[] = [];
          for (const skel of allSkels) {
            if (!skel || skel.length === 0) continue;
            mergedSched.push(...selectEnginePartitionNodes(skel, 'roster_assignments'));
            mergedTerr.push(...selectEnginePartitionNodes(skel, 'territory_logistics'));
          }
          setDriveMultiSchedule(mergedSched);
          setDriveMultiTerritory(mergedTerr);
        } else {
          setDriveMultiSchedule([]);
          setDriveMultiTerritory([]);
        }
      }

      // 3. Load REAL Coin-Engine financial DB (Local-Only Personal Finance — NEVER demo rows!)
      try {
        const db = await loadDB();
        const privacyMode = getPrivacyModeSync();
        const activeTables = (db?.tables || []).filter((t: any) => !t?.isDeleted);
        const currentTable =
          activeTables[db?.activeTableIndex ?? 0] || activeTables[0];
        const rows = Array.isArray(currentTable?.rows) ? currentTable.rows : [];
        let incomeTotal = 0;
        let expenseTotal = 0;
        const recentRows = rows.slice(-8).reverse().map((r: any, idx: number) => {
          const rawAmt = Number(r.amount ?? r.valor ?? r.value ?? 0);
          const absAmt = Number.isFinite(rawAmt) ? Math.abs(rawAmt) : 0;
          const et = String(r.entryType ?? r.type ?? '').toLowerCase();
          const isIncome =
            et === 'revenue' || et === 'income' || et === 'deposit' || et === 'partner_in' || (!et && rawAmt > 0);
          return {
            id: String(r.id || `coin_${idx}`),
            date: String(r.date || r.data || ''),
            description: String(r.description || r.descricao || r.category || 'Lançamento'),
            category: String(r.category || r.categoria || 'Geral'),
            amount: absAmt,
            isIncome,
          };
        });
        for (const r of rows as any[]) {
          if (r?.quarantined || r?.isDeleted) continue;
          const rawAmt = Number(r.amount ?? r.valor ?? r.value ?? 0);
          if (!Number.isFinite(rawAmt)) continue;
          const et = String(r.entryType ?? r.type ?? '').toLowerCase();
          if (et === 'revenue' || et === 'income' || et === 'deposit' || et === 'partner_in') {
            incomeTotal += Math.abs(rawAmt);
          } else if (et === 'expense' || et === 'partner_out' || et === 'withdrawal') {
            expenseTotal += Math.abs(rawAmt);
          } else if (rawAmt >= 0) {
            incomeTotal += rawAmt;
          } else {
            expenseTotal += Math.abs(rawAmt);
          }
        }
        setCoinSummary({
          loaded: true,
          hasData: rows.length > 0,
          tableName: String(currentTable?.name || ''),
          tableCount: activeTables.length,
          rowCount: rows.length,
          incomeTotal,
          expenseTotal,
          netBalance: incomeTotal - expenseTotal,
          privacyMode,
          recentRows,
        });
      } catch {
        setCoinSummary((prev) => ({ ...prev, loaded: true }));
      }

      // 4. Load Operational Secondary Engines (Swaps, Run-of-Show, Tournament, Activity Log, Saved Studio)
      const targetScope = activeEventId || 'global';
      const [swaps, ros, tourney, logs, savedStudio] = await Promise.all([
        loadRosterSwaps<any[]>(targetScope).catch(() => null),
        loadRunOfShow<any[]>(targetScope).catch(() => null),
        loadTournamentState<any[]>(targetScope).catch(() => null),
        loadPersistedActivityLog(targetScope).catch(() => []),
        loadSdocTemplate(`studio_${targetScope}`).catch(() => null),
      ]);
      const swapsArr: any[] = Array.isArray(swaps)
        ? swaps
        : Array.isArray((swaps as any)?.transactions)
        ? (swaps as any).transactions
        : [];
      const pendingSwaps = swapsArr.filter(
        (s: any) => s?.status === 'pending' || s?.state === 'REQUESTED' || s?.state === 'PENDING'
      ).length;
      setOpsSummary({
        pendingSwaps,
        totalSwaps: swapsArr.length,
        rosCueCount: Array.isArray(ros) ? ros.length : 0,
        tournamentMatchCount: Array.isArray(tourney) ? tourney.length : 0,
        activityCount: logs.length,
        recentLogs: logs.slice(-8).reverse(),
        hasSavedStudioTemplate: Boolean(savedStudio && savedStudio.trim().length > 20),
      });
    } finally {
      loadInFlightRef.current = false;
      setIsHydratingData(false);
    }
  }, [activeEventId, isDriveBase, events.length]);

  // Reload whenever screen gains focus or activeEventId changes
  useFocusEffect(
    useCallback(() => {
      void reloadSkeleton();
      void loadAllCrossTabData();
    }, [reloadSkeleton, loadAllCrossTabData])
  );

  // Cross-tab browser synchronization listeners
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onExternalUpdate = () => {
      void refreshEventsRef.current().catch(() => undefined);
      void reloadSkeleton();
      void loadAllCrossTabData();
    };
    window.addEventListener('focus', onExternalUpdate);
    window.addEventListener('storage', onExternalUpdate);
    window.addEventListener('coin_db_external_updated', onExternalUpdate);
    window.addEventListener('sekundo:google_session_changed', onExternalUpdate);
    return () => {
      window.removeEventListener('focus', onExternalUpdate);
      window.removeEventListener('storage', onExternalUpdate);
      window.removeEventListener('coin_db_external_updated', onExternalUpdate);
      window.removeEventListener('sekundo:google_session_changed', onExternalUpdate);
    };
  }, [reloadSkeleton, loadAllCrossTabData]);

  const activeDriveOpsCount = useMemo(
    () => getActiveDriveOperationalEvents(events).length,
    [events]
  );

  // Derive strictly partitioned REAL schedule & territory registries for the active base(s)
  const effectiveScheduleReg = useMemo(() => {
    if (demoPreviewActive) return buildProgramacaoReuniaoRegistry();
    const fromSkeleton = selectEnginePartitionNodes(flatRegistry, 'roster_assignments');
    if (isDriveBase) {
      if (!selectedEventId && driveMultiSchedule.length > 0) return driveMultiSchedule;
      return fromSkeleton.length > 0 ? fromSkeleton : driveMultiSchedule;
    }
    return fromSkeleton.length > 0 ? fromSkeleton : localFallbackSchedule;
  }, [demoPreviewActive, flatRegistry, isDriveBase, selectedEventId, driveMultiSchedule, localFallbackSchedule]);

  const effectiveTerritoryReg = useMemo(() => {
    if (demoPreviewActive) return buildTerritoriosS13HistoricalRegistry();
    const fromSkeleton = selectEnginePartitionNodes(flatRegistry, 'territory_logistics');
    const cleanSkeletonTerr =
      fromSkeleton.length > 0 && !isSampleTerritorySeedRegistry(fromSkeleton) ? fromSkeleton : [];
    if (isDriveBase) {
      if (!selectedEventId && driveMultiTerritory.length > 0) return driveMultiTerritory;
      return fromSkeleton.length > 0 ? fromSkeleton : driveMultiTerritory;
    }
    return cleanSkeletonTerr.length > 0 ? cleanSkeletonTerr : localFallbackTerritory;
  }, [demoPreviewActive, flatRegistry, isDriveBase, selectedEventId, driveMultiTerritory, localFallbackTerritory]);

  const hasAnyRealOperationalData =
    !demoPreviewActive &&
    (effectiveScheduleReg.length > 0 || effectiveTerritoryReg.length > 0 || coinSummary.hasData);

  const handleYamlChange = (next: string) => {
    setManifestYaml(next);
    saveAppManifestYaml(next).catch(() => {});
  };

  const { manifest, parseErr } = useMemo(() => {
    try {
      return { manifest: parseAppManifestYaml(manifestYaml), parseErr: null };
    } catch (err: any) {
      return {
        manifest: parseAppManifestYaml(DEFAULT_SEKUNDO_APP_YAML),
        parseErr: err?.message ?? 'Erro no YAML do Compositor',
      };
    }
  }, [manifestYaml]);

  const summary = useMemo(
    () =>
      computeHojeCockpitSummary(manifest, [], {
        scheduleRegistry: effectiveScheduleReg,
        territoryRegistry: effectiveTerritoryReg,
        maxItems: 40,
      }),
    [manifest, effectiveScheduleReg, effectiveTerritoryReg]
  );

  // Build real WhatsApp dispatch queue with participant phones & individual wa.me links
  const whatsappDispatchItems = useMemo(() => {
    if (effectiveScheduleReg.length === 0) return [];
    const sessions = extractStructuredSessions(effectiveScheduleReg);
    if (sessions.length === 0) return [];
    const allItems = sessions.flatMap((sess) =>
      buildWeeklyWhatsAppDispatchQueue(sess, participants, DEFAULT_WHATSAPP_ASSISTANT_CONFIG)
    );
    // Deduplicate by recipientName keeping earliest upcoming session
    const seen = new Set<string>();
    return allItems.filter((it) => {
      const k = it.recipientName.trim().toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [effectiveScheduleReg, participants]);

  const activeWorkspaceTitle = demoPreviewActive
    ? 'Exemplo Demo (Preview Temporário)'
    : activeEvent?.config.name || 'Workspace Local (Só PC)';

  const handleRunOutput = async (
    kind: 'pdf' | 'whatsapp' | 'csv' | 'yaml',
    template?: string,
    extraOptions?: Record<string, unknown>
  ) => {
    try {
      const lowerTpl = (template || '').toLowerCase();
      const isTerritorios =
        lowerTpl.includes('territorio') ||
        lowerTpl.includes('multiciclo') ||
        lowerTpl.includes('prioridade') ||
        lowerTpl.includes('quadra');
      const targetReg = isTerritorios ? effectiveTerritoryReg : effectiveScheduleReg;

      if (targetReg.length === 0) {
        setStatusMsg('⚠️ Não há dados reais carregados para gerar esta saída. Importe ou conecte uma base primeiro.');
        return;
      }

      const out = await writeUnifiedOutput(kind, {
        registry: targetReg,
        eventName: activeWorkspaceTitle,
        options: {
          template,
          boardTemplate: quickBoardTemplate,
          pageFormat: quickPageFormat,
          orientation: quickOrientation,
          ...extraOptions,
        },
      });

      const ext =
        kind === 'pdf'
          ? 'pdf'
          : kind === 'whatsapp'
          ? 'whatsapp.txt'
          : kind === 'yaml'
          ? 'data.yaml'
          : 'csv';
      const mime =
        kind === 'pdf'
          ? 'application/pdf'
          : kind === 'yaml'
          ? 'text/yaml;charset=utf-8'
          : 'text/plain;charset=utf-8';
      const safeSlug = (template || activeWorkspaceTitle).replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 60);
      const fileName = `${safeSlug}.${ext}`;
      await deliverFile(out, fileName, mime);
      setStatusMsg(`✅ Saída gerada com dados reais de "${activeWorkspaceTitle}": ${fileName}`);
    } catch (err: any) {
      setStatusMsg(`❌ Erro: ${err?.message ?? err}`);
    }
  };

  const handleExecuteRitual = async (fazer: string, ritualId: string, quando: string) => {
    if (confirmedRitualId !== ritualId) {
      setConfirmedRitualId(ritualId);
      setStatusMsg(
        `🛡️ Governança Humana (HITL): Clique novamente em "${fazer}" para confirmar a execução.`
      );
      return;
    }
    setConfirmedRitualId(null);

    if (quando.toLowerCase().includes('rollover') && activeEventId) {
      await checkAndRunRollover(activeEventId).catch(() => undefined);
    }

    const [kindRaw, tplRaw] = fazer.split(':');
    const kind = (
      ['pdf', 'whatsapp', 'csv', 'yaml'].includes(kindRaw) ? kindRaw : 'whatsapp'
    ) as 'pdf' | 'whatsapp' | 'csv' | 'yaml';
    await handleRunOutput(kind, tplRaw);

    await recordPersistedActivityEvent({
      eventId: activeEventId || 'global',
      actorId: 'hoje-hitl-operator',
      actorName: 'Operador (Hoje HITL)',
      actorRole: 'ADMIN_SEAL',
      actionType: kind === 'pdf' ? 'PDF_EXPORTED' : 'CSV_EXPORTED',
      summary: `Ritual HITL confirmado e executado: ${fazer} (${activeWorkspaceTitle})`,
    }).catch(() => undefined);
    void loadAllCrossTabData();
  };

  const handleExportOmniCsv = async () => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      await saveAppManifestYaml(manifestYaml);
      const csv = await exportFullSiteOmniCsvFromStorage({ hojeManifestYaml: manifestYaml });
      const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sekundo_omni_geral_salvo_${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      setStatusMsg('🌐 CSV Geral Local-PC exportado (bases Google Drive mantidas isoladas)!');
    }
  };

  const handleExportSampleOmniCsv = () => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const csv = exportOmniCsvBundle(
        { hojeManifestYaml: manifestYaml },
        { onlySheets: ['cockpit_hoje'] }
      );
      const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'sekundo_planilha_cockpit_hoje.csv';
      a.click();
      URL.revokeObjectURL(url);
      setStatusMsg('🧪 Planilha somente do Cockpit Hoje baixada!');
    }
  };

  const handleImportOmniCsv = async () => {
    let trackedId: number | null = null;
    try {
      const outcome = await pickBrowserSpreadsheetFile({
        accept: '.csv,text/csv',
        allowXlsxBinary: false,
        onFileSelected: async ({ fileName, sizeBytes }) => {
          trackedId = importPipeline.beginTracking({
            fileName,
            sizeBytes,
            initialStage: 'reading_file',
            initialDetail: 'Lendo arquivo e verificando formato/codificação...',
          });
        },
      });

      if (outcome.kind === 'cancelled') {
        importPipeline.dismiss();
        return;
      }

      if (outcome.kind === 'error') {
        const errId =
          trackedId ??
          importPipeline.beginTracking({
            fileName: outcome.fileName,
            sizeBytes: outcome.sizeBytes,
            initialStage: 'reading_file',
          });
        importPipeline.failExternal(errId, outcome.error, {
          fileName: outcome.fileName,
          binarySignature: outcome.binarySignature,
          stageFailed: 'reading_file',
        });
        return;
      }

      const picked = outcome.file;
      await importPipeline.run(
        {
          fileName: picked.fileName,
          sizeBytes: picked.sizeBytes,
          initialStage: 'parsing_rows',
          initialDetail:
            picked.decoded.detectedEncoding === 'windows-1252'
              ? 'Codificação ANSI/Windows-1252 detectada e convertida para UTF-8.'
              : 'Lendo e validando planilhas do CSV Geral...',
          diagnosticContext: {
            fileName: picked.fileName,
            detectedEncoding: picked.decoded.detectedEncoding,
          },
        },
        async ({ signal, reportProgress }) => {
          const text = picked.decoded.text;
          if (!text.trim()) {
            throw new Error(`O arquivo "${picked.fileName}" está vazio.`);
          }

          const committed = await commitOmniCsvBundleToStorage(text, {
            signal,
            onProgress: (p) => reportProgress(p),
          });
          const presentSet = new Set(committed.bundle.presentSheets || []);
          if (
            (presentSet.size === 0 || presentSet.has('cockpit_hoje')) &&
            committed.bundle.hojeManifestYaml
          ) {
            handleYamlChange(committed.bundle.hojeManifestYaml);
          }

          setDemoPreviewActive(false);
          await reloadSkeleton();
          await loadAllCrossTabData();

          reportProgress({
            stage: 'opening_table',
            stageLabel: 'Atualizando painel Hoje...',
            percent: 100,
          });
          await yieldToUiFrame();

          const summaryTxt = `CSV "${picked.fileName}" (${presentSet.size || 1} planilhas) importado com sucesso!`;
          setStatusMsg(`✅ ${summaryTxt}`);
          return {
            result: committed,
            summary: summaryTxt,
          };
        }
      );
    } catch (err) {
      const errId =
        trackedId ??
        importPipeline.beginTracking({
          fileName: 'sekundo_omni_geral.csv',
          initialStage: 'reading_file',
        });
      importPipeline.failExternal(errId, err, { stageFailed: 'reading_file' });
    }
  };

  const { theme } = useSekundoTheme();
  const c = theme.colors;
  const query = activeEventId ? `?id=${encodeURIComponent(activeEventId)}` : '';
  const visibleWidgets = new Set(manifest.hoje.mostrar);

  const hojeTabs: Array<{
    id: HojeCadToolId;
    label: string;
    icon: 'calendar' | 'message' | 'studio' | 'map' | 'wallet' | 'layers' | 'shield' | 'code';
    count?: number;
  }> = [
    ...(visibleWidgets.has('compromissos_do_dia')
      ? [{ id: 'compromissos' as const, label: 'Compromissos', icon: 'calendar' as const, count: summary.totals.compromissos }]
      : []),
    ...(visibleWidgets.has('mensagens_a_enviar')
      ? [{ id: 'mensagens' as const, label: 'WhatsApp', icon: 'message' as const, count: whatsappDispatchItems.length || summary.totals.mensagens }]
      : []),
    ...(visibleWidgets.has('documentos_a_imprimir')
      ? [{ id: 'documentos' as const, label: 'Documentos PDF', icon: 'studio' as const, count: summary.totals.documentos }]
      : []),
    ...(visibleWidgets.has('territorios_vencendo')
      ? [{ id: 'territorios' as const, label: 'Territórios', icon: 'map' as const, count: summary.totals.territorios }]
      : []),
    { id: 'financas', label: 'Finanças', icon: 'wallet', count: coinSummary.rowCount },
    { id: 'operacoes', label: 'Módulos', icon: 'layers', count: opsSummary.pendingSwaps + opsSummary.rosCueCount + opsSummary.tournamentMatchCount + opsSummary.activityCount },
    { id: 'rituais', label: 'Rituais HITL', icon: 'shield', count: manifest.rituais.length },
    { id: 'compositor', label: 'app.yaml', icon: 'code' },
  ];

  return (
    <SekundoAppShell
      activeRoute="hoje"
      eventId={activeEventId || undefined}
      title="Cockpit Hoje & Rituais"
      subtitle={
        demoPreviewActive
          ? 'MODO EXEMPLO (DEMO) — clique em "Sair do Demo" para voltar às suas bases reais'
          : isDriveBase
          ? activeDriveOpsCount > 1
            ? `Google Drive (${activeDriveOpsCount} planilhas ativas juntas) · ${activeWorkspaceTitle}`
            : `Base Google Drive (${getSpaceBadgeLabel(activeEvent?.config.driveSync?.spaceId)}) · ${activeWorkspaceTitle}`
          : `Base Local · Só PC · ${activeWorkspaceTitle}`
      }
      toastMessage={parseErr ? parseErr : statusMsg}
      headerRight={
        <>
          <SekundoDriveTopBarActions
            activeEvent={activeEvent}
            onSynced={async () => {
              await reloadSkeleton();
              await loadAllCrossTabData();
              setStatusMsg('✅ Base Google Drive sincronizada e Cockpit Hoje atualizado!');
            }}
          />
          <SekundoOverflowMenu
            triggerLabel="Dados & CSV"
            triggerIcon="upload"
            menuTitle="Backup & Importação Geral"
            actions={[
              {
                id: 'refresh-live',
                label: 'Recarregar Todas as Abas',
                description: 'Sincroniza Escalas, Territórios, Finanças e Módulos',
                icon: 'sync',
                onPress: () => {
                  void reloadSkeleton();
                  void loadAllCrossTabData();
                  setStatusMsg('↻ Dados reais recarregados de todas as abas.');
                },
              },
              {
                id: 'import-omni',
                label: 'Importar CSV Geral',
                description: 'Carregar backup unificado Omni-CSV',
                icon: 'upload',
                onPress: handleImportOmniCsv,
              },
              {
                id: 'export-omni',
                label: 'Baixar Backup CSV Geral (Local)',
                description: 'Exportar estado local do navegador (sem bases Drive)',
                icon: 'download',
                onPress: handleExportOmniCsv,
              },
              {
                id: 'sample-omni',
                label: 'Baixar Modelo CSV de Exemplo',
                description: 'Planilha sintética pronta para testes',
                icon: 'fileText',
                onPress: handleExportSampleOmniCsv,
              },
              {
                id: 'toggle-demo',
                label: demoPreviewActive ? 'Sair do Modo Exemplo (Voltar aos Reais)' : 'Pré-visualizar Dados de Exemplo (Demo)',
                description: 'Alterna preview temporário sem gravar em suas bases',
                icon: 'sparkles',
                section: 'Simulação',
                onPress: () => setDemoPreviewActive((v) => !v),
              },
              {
                id: 'pdf-forms',
                label: 'Formulários Oficiais PDF (6 Temas)',
                description: 'Quadro A3/A4/A5, 4-Up, Territórios e AcroForms',
                icon: 'printer',
                section: 'Documentos',
                onPress: () => router.push(`/pdf-forms${query}` as any),
              },
            ]}
          />
          <SekundoButton
            testID="hoje-open-studio-btn"
            variant="primary"
            size="sm"
            icon="studio"
            label="Estúdio PDF"
            onPress={() => router.push(`/studio${query}` as any)}
          />
        </>
      }
    >
      <ScrollView contentContainerStyle={styles.pageScroll}>
        <View style={styles.pageInner}>
          {/* Live Workspace / Base Selector Strip (Strict Drive vs Local Isolation) */}
          <SekundoCard style={{ gap: 10, padding: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: c.inkSecondary }}>
                  FONTE DE DADOS ATIVA:
                </Text>
                <SekundoBadge
                  label={
                    demoPreviewActive
                      ? 'Demo Temporário'
                      : isDriveBase
                      ? `Google Drive · ${getSpaceBadgeLabel(activeEvent?.config.driveSync?.spaceId)}`
                      : 'Local · Só PC (Dados Reais)'
                  }
                  tone={demoPreviewActive ? 'amber' : isDriveBase ? 'accent' : 'emerald'}
                />
                {!demoPreviewActive && !hasAnyRealOperationalData && !isHydratingData && (
                  <SekundoBadge label="Nenhuma base carregada ainda" tone="amber" />
                )}
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <SekundoButton
                  testID="hoje-google-shared-folder-btn"
                  size="sm"
                  variant="secondary"
                  icon="folder"
                  label={
                    googleEmailBadge
                      ? `Pasta Sekundo/ (${googleEmailBadge})`
                      : 'Entrar com Google (Pasta Sekundo/)'
                  }
                  onPress={() => router.push('/drive' as any)}
                />
                {demoPreviewActive && (
                  <SekundoButton
                    size="sm"
                    variant="secondary"
                    icon="close"
                    label="Sair do Demo"
                    onPress={() => setDemoPreviewActive(false)}
                  />
                )}
              </View>
            </View>

            {/* Folder Sandbox Health Banner (inheritance leak, quarantine, or spreadsheet errors/warnings) */}
            {folderDiagSummary &&
              (folderDiagSummary.hasInheritanceLeak ||
                folderDiagSummary.errorCount > 0 ||
                folderDiagSummary.quarantinedCount > 0 ||
                folderDiagSummary.warningCount > 0) && (
                <View
                  testID="hoje-drive-folder-health-banner"
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 8,
                    padding: 10,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor:
                      folderDiagSummary.hasInheritanceLeak || folderDiagSummary.errorCount > 0
                        ? c.danger
                        : c.amber,
                    backgroundColor:
                      folderDiagSummary.hasInheritanceLeak || folderDiagSummary.errorCount > 0
                        ? c.dangerSoft
                        : c.amberSoft,
                  }}
                >
                  <Text
                    style={{
                      flex: 1,
                      fontSize: 12,
                      fontWeight: '700',
                      color:
                        folderDiagSummary.hasInheritanceLeak || folderDiagSummary.errorCount > 0
                          ? c.danger
                          : c.inkPrimary,
                    }}
                  >
                    {folderDiagSummary.hasInheritanceLeak
                      ? `🚨 Pasta ${folderDiagSummary.rootFolderName || 'Sekundo'}/: ${folderDiagSummary.inheritanceLeakMessage}`
                      : folderDiagSummary.quarantinedCount > 0
                        ? `🔒 ${folderDiagSummary.quarantinedCount} compartilhamento(s) novo(s) aguardando confirmação do Anfitrião na pasta ${folderDiagSummary.rootFolderName || 'Sekundo'}/.`
                        : `📋 Pasta ${folderDiagSummary.rootFolderName || 'Sekundo'}/: ${folderDiagSummary.errorCount} erro(s) e ${folderDiagSummary.warningCount} aviso(s) de leitura.${folderDiagSummary.topProblemMessage ? ` (${folderDiagSummary.topProblemMessage})` : ''}`}
                  </Text>
                  <SekundoButton
                    size="sm"
                    variant="primary"
                    icon="folder"
                    label="Ver Diagnóstico"
                    onPress={() => router.push('/drive' as any)}
                  />
                </View>
              )}

            {events.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {events.map((ev) => {
                    const isSelected = !demoPreviewActive && ev.config.id === activeEventId;
                    const evDrive = isDriveLinkedEvent(ev);
                    return (
                      <Pressable
                        key={ev.config.id}
                        testID={`hoje-base-pill-${ev.config.id}`}
                        onPress={() => {
                          setDemoPreviewActive(false);
                          setSelectedEventId(ev.config.id);
                        }}
                        style={[
                          styles.basePill,
                          {
                            backgroundColor: isSelected ? c.accent : c.surfaceMuted,
                            borderColor: isSelected ? c.accent : c.border,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            fontSize: 11.5,
                            fontWeight: '700',
                            color: isSelected ? c.accentInk : c.inkPrimary,
                          }}
                        >
                          {evDrive
                            ? ev.config.driveSync?.compartmentId === 'admin_governance'
                              ? '👑 '
                              : ev.config.driveSync?.compartmentId === 'unit_finance'
                                ? '💰 '
                                : ev.config.driveSync?.role === 'reader'
                                  ? '👁️ '
                                  : '✏️ '
                            : '💻 '}
                          {ev.config.name}
                          {evDrive && ev.config.driveSync?.role
                            ? ` (${ev.config.driveSync.role === 'admin' ? 'Editor' : 'Leitor'})`
                            : ''}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </ScrollView>
            )}
          </SekundoCard>

          <SekundoStatStrip
            items={[
              { label: 'Compromissos', value: summary.totals.compromissos, icon: 'calendar', tone: 'accent' },
              { label: 'WhatsApp', value: whatsappDispatchItems.length || summary.totals.mensagens, icon: 'message', tone: 'emerald' },
              { label: 'Territórios', value: summary.totals.territorios, icon: 'map', tone: 'violet' },
              {
                label: 'Saldo Local (Coin)',
                value: coinSummary.hasData
                  ? formatMoneyBr(coinSummary.netBalance, coinSummary.privacyMode)
                  : 'Sem lançamentos',
                icon: 'wallet',
                tone: 'amber',
              },
            ]}
          />

          <SekundoSegmentedTabs
            options={hojeTabs}
            value={activeTool}
            onChange={(next) => setActiveTool(next)}
          />

          {/* TAB 01 — COMPROMISSOS REAIS */}
          {activeTool === 'compromissos' && (
            <View style={styles.sectionBlock} testID="hoje-compromissos-section">
              <SekundoSectionHeader
                title={`Compromissos ativos (${summary.totals.compromissos})`}
                meta={`Fonte real: ${activeWorkspaceTitle} (datas reais e sem vazamento de territórios)`}
                right={
                  <SekundoButton
                    size="sm"
                    variant="secondary"
                    icon="calendar"
                    label="Abrir Escalas"
                    onPress={() => router.push(`/schedule-hub${query}` as any)}
                  />
                }
              />
              {summary.compromissosDoDia.length === 0 ? (
                <SekundoEmptyState
                  icon="calendar"
                  title="Nenhuma designação real carregada nesta base"
                  description="Conecte sua planilha do Google Drive, importe um CSV ou abra Escalas & Agenda para carregar sua programação real. O Cockpit Hoje não exibe mais dados falsos de demo automaticamente."
                  primaryAction={{
                    label: 'Abrir Escalas & Agenda',
                    icon: 'calendar',
                    onPress: () => router.push(`/schedule-hub${query}` as any),
                  }}
                  secondaryAction={{
                    label: 'Conectar Google Drive',
                    icon: 'share',
                    onPress: () => router.push('/share' as any),
                  }}
                />
              ) : (
                <View style={styles.rowsList}>
                  {summary.compromissosDoDia.map((item) => (
                    <SekundoDataRow
                      key={item.key}
                      code={item.key}
                      title={item.partTitle}
                      subtitle={`${item.assignee}${item.assistant ? ` · Apoio: ${item.assistant}` : ''} · ${item.room}`}
                      status={{
                        label: item.date,
                        tone: item.readinessState === 'ready' ? 'emerald' : 'accent',
                      }}
                    />
                  ))}
                </View>
              )}
            </View>
          )}

          {/* TAB 02 — WHATSAPP INDIVIDUAL REAL */}
          {activeTool === 'mensagens' && (
            <View style={styles.sectionBlock} testID="hoje-mensagens-section">
              <SekundoSectionHeader
                title={`Disparo WhatsApp (${whatsappDispatchItems.length || summary.totals.mensagens})`}
                meta="Destinatários deduplicados com link individual wa.me e telefones reais da Matriz de Privilégios"
                right={
                  effectiveScheduleReg.length > 0 ? (
                    <SekundoButton
                      size="sm"
                      variant="secondary"
                      icon="download"
                      label="Baixar Quadro Semanal (.txt)"
                      onPress={() => handleRunOutput('whatsapp', 'quadro_semanal')}
                    />
                  ) : undefined
                }
              />
              {whatsappDispatchItems.length === 0 && summary.mensagensAEnviar.length === 0 ? (
                <SekundoEmptyState
                  icon="message"
                  title="Nenhuma mensagem pendente nesta base"
                  description="Carregue ou sincronize uma programação real para gerar lembretes individuais de WhatsApp."
                  primaryAction={{
                    label: 'Abrir Escalas',
                    icon: 'calendar',
                    onPress: () => router.push(`/schedule-hub${query}` as any),
                  }}
                />
              ) : whatsappDispatchItems.length > 0 ? (
                <View style={styles.rowsList}>
                  {whatsappDispatchItems.map((item) => (
                    <SekundoDataRow
                      key={item.id}
                      icon="message"
                      title={item.recipientName}
                      subtitle={`${item.assignments.length} parte(s) · ${item.sherlockPayload.sessionDate || 'Semana Atual'}${item.phoneDisplay ? ` · ${item.phoneDisplay}` : ' · Sem telefone cadastrado'}`}
                      status={{
                        label: item.hasValidPhone ? 'Telefone OK' : 'Sem número',
                        tone: item.hasValidPhone ? 'emerald' : 'amber',
                      }}
                      primaryAction={{
                        label: item.hasValidPhone ? 'Abrir WhatsApp' : 'Copiar Texto',
                        icon: item.hasValidPhone ? 'share' : 'copy',
                        variant: item.hasValidPhone ? 'primary' : 'secondary',
                        onPress: async () => {
                          if (item.hasValidPhone && item.whatsappUrl) {
                            await Linking.openURL(item.whatsappUrl);
                          } else {
                            await Clipboard.setStringAsync(item.message);
                            setStatusMsg(`📋 Mensagem individual de ${item.recipientName} copiada!`);
                          }
                        },
                      }}
                      overflowActions={[
                        {
                          id: 'copy-msg',
                          label: 'Copiar mensagem formatada',
                          icon: 'copy',
                          onPress: async () => {
                            await Clipboard.setStringAsync(item.message);
                            setStatusMsg(`📋 Mensagem de ${item.recipientName} copiada!`);
                          },
                        },
                      ]}
                    />
                  ))}
                </View>
              ) : (
                <View style={styles.rowsList}>
                  {summary.mensagensAEnviar.map((msg, idx) => (
                    <SekundoDataRow
                      key={`${msg.recipient}-${idx}`}
                      icon="message"
                      title={msg.recipient}
                      subtitle={msg.summary}
                      primaryAction={{
                        label: 'Gerar Lembrete Individual',
                        icon: 'share',
                        variant: 'secondary',
                        onPress: () =>
                          handleRunOutput('whatsapp', 'meu_compromisso', {
                            slotKey: msg.slotKey,
                            personName: msg.recipient,
                          }),
                      }}
                    />
                  ))}
                </View>
              )}
            </View>
          )}

          {/* TAB 03 — DOCUMENTOS PDF (6 TEMPLATES + FORMATOS + PARIDADE MCP) */}
          {activeTool === 'documentos' && (
            <View style={styles.sectionBlock} testID="hoje-documentos-section">
              <SekundoSectionHeader
                title={`Documentos & Smart PDF (${summary.documentosAImprimir.length})`}
                meta={`Compila direto sobre os dados reais de "${activeWorkspaceTitle}" com todos os 6 temas editoriais`}
                right={
                  <SekundoButton
                    size="sm"
                    variant="secondary"
                    icon="printer"
                    label="Console PDF Completo"
                    onPress={() => router.push(`/pdf-forms${query}` as any)}
                  />
                }
              />

              {/* Quick 6-Template & Multi-Sheet Selector inside Hoje */}
              <SekundoCard style={{ gap: 10, padding: 14 }}>
                <Text style={{ fontSize: 11, fontWeight: '800', color: c.inkMuted }}>
                  ESTILO EDITORIAL & FORMATO FÍSICO PARA SAÍDAS DO QUADRO (PARIDADE API & MCP)
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {BOARD_TEMPLATE_LIST.map((tpl) => {
                    const active = quickBoardTemplate === tpl.id;
                    return (
                      <Pressable
                        key={tpl.id}
                        testID={`hoje-pdf-tpl-${tpl.id}`}
                        onPress={() => setQuickBoardTemplate(tpl.id)}
                        style={[
                          styles.basePill,
                          {
                            backgroundColor: active ? c.accent : c.surfaceMuted,
                            borderColor: active ? c.accent : c.border,
                          },
                        ]}
                      >
                        <Text style={{ fontSize: 11, fontWeight: '700', color: active ? c.accentInk : c.inkPrimary }}>
                          {tpl.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {BOARD_PAGE_FORMAT_OPTIONS.map((fmt) => {
                    const active = quickPageFormat === fmt.id;
                    return (
                      <Pressable
                        key={fmt.id}
                        testID={`hoje-pdf-fmt-${fmt.id}`}
                        onPress={() => setQuickPageFormat(fmt.id)}
                        style={[
                          styles.basePill,
                          {
                            backgroundColor: active ? c.accent : c.surfaceMuted,
                            borderColor: active ? c.accent : c.border,
                          },
                        ]}
                      >
                        <Text style={{ fontSize: 11, fontWeight: '700', color: active ? c.accentInk : c.inkPrimary }}>
                          {fmt.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                  {(['portrait', 'landscape'] as const).map((ori) => {
                    const active = quickOrientation === ori;
                    return (
                      <Pressable
                        key={ori}
                        onPress={() => setQuickOrientation(ori)}
                        style={[
                          styles.basePill,
                          {
                            backgroundColor: active ? c.emerald : c.surfaceMuted,
                            borderColor: active ? c.emerald : c.border,
                          },
                        ]}
                      >
                        <Text style={{ fontSize: 11, fontWeight: '700', color: active ? '#FFFFFF' : c.inkPrimary }}>
                          {ori === 'portrait' ? 'Retrato' : 'Paisagem'}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </SekundoCard>

              <View style={styles.rowsList}>
                {summary.documentosAImprimir.map((doc, idx) => (
                  <SekundoDataRow
                    key={`${doc.pranchetaId}-${doc.template}-${idx}`}
                    icon="printer"
                    title={doc.template || doc.pranchetaNome}
                    subtitle={`Origem: ${doc.pranchetaNome} · ${
                      doc.template.includes('quadro') || doc.template.includes('prioridade')
                        ? `${BOARD_TEMPLATES[quickBoardTemplate].name} · ${quickPageFormat.toUpperCase()}`
                        : `Formato ${doc.kind.toUpperCase()}`
                    }`}
                    status={{ label: doc.kind.toUpperCase(), tone: 'violet' }}
                    primaryAction={{
                      label: 'Baixar',
                      icon: 'download',
                      variant: 'primary',
                      onPress: () => handleRunOutput(doc.kind, doc.template),
                    }}
                    overflowActions={[
                      {
                        id: 'open-studio',
                        label: 'Abrir no Estúdio PDF',
                        icon: 'studio',
                        onPress: () =>
                          router.push(
                            `/studio${query}${query ? '&' : '?'}preset=${encodeURIComponent(
                              doc.template.includes('quadro')
                                ? `board:${quickBoardTemplate}:${quickPageFormat}:${quickOrientation}`
                                : doc.template.includes('territorio')
                                ? 'territorios-multiciclo'
                                : 'fichas-4up'
                            )}` as any
                          ),
                      },
                    ]}
                  />
                ))}
                {opsSummary.hasSavedStudioTemplate && (
                  <SekundoDataRow
                    icon="studio"
                    title="Documento Salvo no Estúdio (SDOC)"
                    subtitle={`Template customizado salvo para ${activeWorkspaceTitle}`}
                    status={{ label: 'Salvo', tone: 'emerald' }}
                    primaryAction={{
                      label: 'Abrir no Estúdio',
                      icon: 'studio',
                      variant: 'secondary',
                      onPress: () => router.push(`/studio${query}${query ? '&' : '?'}preset=saved-board` as any),
                    }}
                  />
                )}
              </View>
            </View>
          )}

          {/* TAB 04 — TERRITÓRIOS REAIS POR RECÊNCIA */}
          {activeTool === 'territorios' && (
            <View style={styles.sectionBlock} testID="hoje-territorios-section">
              <SekundoSectionHeader
                title={`Territórios por recência (${summary.totals.territorios})`}
                meta="Ordenados do mais atrasado para o mais recente (datas DD/MM/YYYY e ISO suportadas)"
                right={
                  <SekundoButton
                    size="sm"
                    variant="secondary"
                    icon="map"
                    label="Abrir Mapa CAD"
                    onPress={() => router.push(`/territory-map${query}` as any)}
                  />
                }
              />
              {summary.territoriosVencendo.length === 0 ? (
                <SekundoEmptyState
                  icon="map"
                  title="Nenhum território real carregado nesta base"
                  description="Conecte a planilha de territórios no Google Drive ou importe seus arquivos KML/GeoJSON/XLSX no Mapa CAD 2D."
                  primaryAction={{
                    label: 'Abrir Mapa CAD 2D',
                    icon: 'map',
                    onPress: () => router.push(`/territory-map${query}` as any),
                  }}
                />
              ) : (
                <View style={styles.rowsList}>
                  {summary.territoriosVencendo.map((t) => (
                    <SekundoDataRow
                      key={t.territoryNumber}
                      code={String(t.territoryNumber)}
                      title={`Setor ${t.territoryNumber} — ${t.label}`}
                      subtitle={
                        t.daysSinceCompleted === null
                          ? t.lastCompletedAt
                            ? `Última conclusão: ${t.lastCompletedAt}`
                            : 'Em andamento · sem conclusão registrada ainda'
                          : `${t.daysSinceCompleted} dia(s) desde a última conclusão${t.lastCompletedAt ? ` (${t.lastCompletedAt})` : ''}`
                      }
                      status={{
                        label: `${t.percent}% concluído`,
                        tone:
                          t.daysSinceCompleted !== null && t.daysSinceCompleted >= 90
                            ? 'amber'
                            : t.percent >= 100
                            ? 'emerald'
                            : 'accent',
                      }}
                      primaryAction={{
                        label: 'Abrir Prancheta',
                        icon: 'checklist',
                        onPress: () =>
                          router.push(
                            `/territory-checklist${query}${query ? '&' : '?'}territory=${encodeURIComponent(
                              t.territoryNumber
                            )}` as any
                          ),
                      }}
                    />
                  ))}
                </View>
              )}
            </View>
          )}

          {/* TAB 05 — FINANÇAS REAIS (COIN-ENGINE LOCAL PRIVADO) */}
          {activeTool === 'financas' && (
            <View style={styles.sectionBlock} testID="hoje-financas-section">
              <SekundoSectionHeader
                title={`Finanças Pessoais — Coin-Engine (${coinSummary.rowCount} lançamentos)`}
                meta="Dados 100% locais e privados (IndexedDB AssistenteMoedaDB) — fisicamente isolados do Google Drive"
                right={
                  <SekundoButton
                    size="sm"
                    variant="primary"
                    icon="wallet"
                    label="Abrir Coin-Engine"
                    onPress={() => router.push('/coin' as any)}
                  />
                }
              />
              {!coinSummary.hasData ? (
                <SekundoEmptyState
                  icon="wallet"
                  title="Nenhum lançamento financeiro local ainda"
                  description="Abra o módulo Finanças (Coin-Engine) para importar extratos CSV ou registrar receitas e despesas localmente no seu dispositivo."
                  primaryAction={{
                    label: 'Abrir Finanças (Coin-Engine)',
                    icon: 'wallet',
                    onPress: () => router.push('/coin' as any),
                  }}
                />
              ) : (
                <>
                  <SekundoStatStrip
                    items={[
                      {
                        label: `Tabela ativa (${coinSummary.tableCount})`,
                        value: coinSummary.tableName || 'Principal',
                        icon: 'fileText',
                        tone: 'accent',
                      },
                      {
                        label: 'Entradas',
                        value: formatMoneyBr(coinSummary.incomeTotal, coinSummary.privacyMode),
                        icon: 'check',
                        tone: 'emerald',
                      },
                      {
                        label: 'Saídas',
                        value: formatMoneyBr(coinSummary.expenseTotal, coinSummary.privacyMode),
                        icon: 'alert',
                        tone: 'amber',
                      },
                      {
                        label: 'Saldo Líquido',
                        value: formatMoneyBr(coinSummary.netBalance, coinSummary.privacyMode),
                        icon: 'wallet',
                        tone: coinSummary.netBalance >= 0 ? 'emerald' : 'amber',
                      },
                    ]}
                  />
                  <View style={styles.rowsList}>
                    {coinSummary.recentRows.map((row) => (
                      <SekundoDataRow
                        key={row.id}
                        icon="wallet"
                        title={row.description}
                        subtitle={`${row.date || 'Sem data'} · ${row.category}`}
                        status={{
                          label: `${row.isIncome ? '+' : '-'} ${formatMoneyBr(row.amount, coinSummary.privacyMode)}`,
                          tone: row.isIncome ? 'emerald' : 'amber',
                        }}
                      />
                    ))}
                  </View>
                </>
              )}
            </View>
          )}

          {/* TAB 06 — OUTRAS ENGINES & AUDITORIA EM TEMPO REAL */}
          {activeTool === 'operacoes' && (
            <View style={styles.sectionBlock} testID="hoje-operacoes-section">
              <SekundoSectionHeader
                title="Módulos Operacionais & Log de Auditoria"
                meta={`Resumo consolidado dos motores ativos em "${activeWorkspaceTitle}"`}
              />
              <View style={styles.rowsList}>
                <SekundoDataRow
                  icon="swap"
                  title="Banco de Reservas & Trocas de Escala"
                  subtitle={`${opsSummary.totalSwaps} registro(s) · ${opsSummary.pendingSwaps} troca(s) pendente(s)`}
                  status={{
                    label: opsSummary.pendingSwaps > 0 ? `${opsSummary.pendingSwaps} pendentes` : 'Em dia',
                    tone: opsSummary.pendingSwaps > 0 ? 'amber' : 'emerald',
                  }}
                  primaryAction={{
                    label: 'Abrir Trocas',
                    icon: 'swap',
                    onPress: () => router.push(`/roster-swap${query}` as any),
                  }}
                />
                <SekundoDataRow
                  icon="play"
                  title="Produção ao Vivo (Run-of-Show)"
                  subtitle={`${opsSummary.rosCueCount} cue(s) de palco/régie salvos nesta base`}
                  primaryAction={{
                    label: 'Abrir Régie',
                    icon: 'play',
                    onPress: () => router.push(`/run-of-show${query}` as any),
                  }}
                />
                <SekundoDataRow
                  icon="layers"
                  title="Torneios & Emparelhamento"
                  subtitle={`${opsSummary.tournamentMatchCount} partida(s) registradas nesta base`}
                  primaryAction={{
                    label: 'Abrir Chaves',
                    icon: 'layers',
                    onPress: () => router.push(`/tournament-bracket${query}` as any),
                  }}
                />
                <SekundoDataRow
                  icon="shield"
                  title="Comando de Incidentes (FEMA ICS)"
                  subtitle="Estrutura operacional de span-of-control sobre a árvore ativa"
                  primaryAction={{
                    label: 'Abrir ICS',
                    icon: 'shield',
                    onPress: () => router.push(`/ics-command${query}` as any),
                  }}
                />
              </View>

              {opsSummary.recentLogs.length > 0 && (
                <View style={{ gap: 8, marginTop: 8 }}>
                  <SekundoSectionHeader
                    title={`Últimos eventos de auditoria (${opsSummary.activityCount})`}
                    meta="Cadeia imutável SHA-256 registrada localmente"
                  />
                  {opsSummary.recentLogs.map((log) => (
                    <SekundoDataRow
                      key={log.logId}
                      icon="shield"
                      title={log.summary}
                      subtitle={`${log.actorName} (${log.actorRole}) · ${new Date(log.timestamp).toLocaleString('pt-BR')}`}
                      status={{ label: log.actionType, tone: 'accent' }}
                    />
                  ))}
                </View>
              )}
            </View>
          )}

          {/* TAB 07 — RITUAIS HITL */}
          {activeTool === 'rituais' && (
            <View style={styles.sectionBlock} testID="hoje-rituais-section">
              <SekundoSectionHeader
                title={`Rituais governados (${manifest.rituais.length})`}
                meta="Nenhuma ação executa sem confirmação humana explícita (HITL) — toda execução é auditada no Log"
                right={
                  <SekundoButton
                    size="sm"
                    variant="secondary"
                    icon="bot"
                    label="Agent Hub A2A"
                    onPress={() => router.push('/agent-hub' as any)}
                  />
                }
              />
              <View style={styles.rowsList}>
                {manifest.rituais.map((r, i) => {
                  const rId = r.id || `ritual_${i}`;
                  const isArmed = confirmedRitualId === rId;
                  return (
                    <SekundoDataRow
                      key={rId}
                      icon="shield"
                      title={r.fazer}
                      subtitle={`Cadência: ${r.quando} · Base alvo: ${activeWorkspaceTitle}`}
                      status={
                        isArmed
                          ? { label: 'Aguardando confirmação', tone: 'amber', icon: 'alert' }
                          : { label: 'HITL ativo', tone: 'emerald', icon: 'shield' }
                      }
                      primaryAction={{
                        label: isArmed ? 'Confirmar agora' : 'Executar ritual',
                        icon: isArmed ? 'check' : 'play',
                        variant: isArmed ? 'success' : 'primary',
                        onPress: () => handleExecuteRitual(r.fazer, rId, r.quando),
                      }}
                    />
                  );
                })}
              </View>
            </View>
          )}

          {/* TAB 08 — COMPOSITOR DECLARATIVO */}
          {activeTool === 'compositor' && (
            <SekundoCard style={{ gap: 12 }}>
              <SekundoSectionHeader
                title="Compositor declarativo (sekundo.app.yaml)"
                meta="Define pranchetas, quais abas aparecem em hoje.mostrar e rituais HITL em YAML versionável"
                right={
                  <SekundoButton
                    size="sm"
                    variant="secondary"
                    icon="undo"
                    label="Restaurar padrão"
                    onPress={() => handleYamlChange(DEFAULT_SEKUNDO_APP_YAML)}
                  />
                }
              />
              <TextInput
                testID="hoje-manifest-editor"
                style={[
                  styles.yamlEditor,
                  {
                    backgroundColor: c.inputBg,
                    borderColor: c.inputBorder,
                    color: c.inkPrimary,
                  },
                ]}
                multiline
                value={manifestYaml}
                onChangeText={handleYamlChange}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                <SekundoBadge label="Zero tokens LLM" tone="emerald" icon="check" />
                <SekundoBadge label="Compatível com MCP & A2A v1.0" tone="accent" icon="bot" />
              </View>
            </SekundoCard>
          )}
        </View>
      </ScrollView>

      <SekundoImportModal
        state={importPipeline.state}
        technicalReport={importPipeline.technicalReport}
        onCancel={importPipeline.cancelImport}
        onResolveWarning={importPipeline.resolveWarningReview}
        onRetry={() => {
          importPipeline.dismiss();
          handleImportOmniCsv();
        }}
        onDismiss={importPipeline.dismiss}
      />
    </SekundoAppShell>
  );
}

const styles = StyleSheet.create({
  pageScroll: {
    padding: 20,
    paddingBottom: 40,
  },
  pageInner: {
    width: '100%',
    maxWidth: 1180,
    alignSelf: 'center',
    gap: 16,
  },
  sectionBlock: {
    gap: 12,
  },
  rowsList: {
    gap: 8,
  },
  basePill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  yamlEditor: {
    minHeight: 380,
    borderWidth: 1,
    borderRadius: 10,
    padding: 14,
    fontFamily: Platform.OS === 'web' ? 'monospace' : undefined,
    fontSize: 12,
    lineHeight: 19,
    textAlignVertical: 'top',
  },
});
