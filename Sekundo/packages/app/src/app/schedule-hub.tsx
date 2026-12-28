/**
 * Page: schedule-hub
 *
 * Sekundo — AutoCAD-Style Schedule, Privilege Matrix, WhatsApp & Territory Console.
 *
 * Implements:
 * - Zero Vertical Roll-Down on Screen (`100dvh`, `overflow: hidden`):
 *   All designations of the week (and all 16 territories) are displayed as compact
 *   AutoCAD technical buttons on screen; clicking any button opens its full details
 *   and actions in the Technical Inspector Panel.
 * - Full Vertical Sheet Exclusively on PDF Print (`🖨️ Folha PDF Completa` & `🖨️ PDF Territórios`).
 * - Bidirectional CSV Import & Export (`.csv`, `.json`, `.txt`):
 *   Import/export specific Schedule Hub CSVs or the Unified Master CSV (`CSV Geral`)
 *   so edits and auto-assignments made in the app can be downloaded immediately as
 *   an updated `.csv` backup without manual spreadsheet editing.
 * - Clean-Room 26-Column Privilege Matrix & Fair-Rotation Auto-Assignment Engine
 *   (`🛡️ Privilégios (26)` + `⚡ Auto-Designar`).
 */

import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  Pressable,
  TextInput,
  Modal,
  Platform,
  ActivityIndicator,
  Linking,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSkeleton } from '../hooks/useSkeleton';
import { useLocalEvent } from '../hooks/useLocalEvent';
import * as storage from '../storage/localStorage';
import { PrivilegeMatrixModal } from '../components/PrivilegeMatrixModal';
import { ActivityLogModal } from '../components/audit/ActivityLogModal';
import { MultiEngineSwitcherBar } from '../components/ui/MultiEngineSwitcherBar';
import { SekundoDriveTopBarActions } from '../components/share/SekundoDriveTopBarActions';
import {
  hydrateMissingDriveEventsFromStoredSnapshots,
  isDriveLinkedEvent,
  getSpaceBadgeLabel,
  resolveParticipantsForEvent,
  saveParticipantsForEvent,
} from '../sync/driveWorkspaceStore';
import {
  loadPersistedActivityLog,
  recordPersistedActivityEvent,
} from '../storage/activityLogStore';
import type { ActivityLogEntry } from '@sekundo/core';
import {
  exportFullSiteOmniCsvFromStorage,
  collectFullSiteOmniBundleFromStorage,
  commitOmniCsvBundleToStorage,
  loadSavedPrivilegeParticipants,
  savePrivilegeParticipants,
  loadSavedScheduleRegistry,
  saveScheduleRegistry,
  loadSavedTerritoryRegistry,
  saveTerritoryRegistry,
  persistTerritoryRegistryMutation,
} from '../storage/omniStorageBridge';
import {
  PROGRAMACAO_UNIT_NAME,
  DEFAULT_PRIVILEGE_MATRIX_PARTICIPANTS,
  CAPABILITY_COLUMNS,
  buildProgramacaoReuniaoRegistry,
  buildTerritoriosS13HistoricalRegistry,
  isSampleTerritorySeedRegistry,
  isTerritorySpreadsheetCsvText,
  importTerritoryMultiFormat,
  parseSekundoScheduleBundle,
  parseProgramScheduleText,
  parseWeekendScheduleText,
  generateWeeklySessionsTemplate,
  filterScheduleRegistryByTrack,
  extractStructuredSessions,
  type SessionTrack,
  listOperationalGroups,
  normalizePersonKey,
  findParticipantProfile,
  normalizeWhatsAppPhone,
  formatWhatsAppPhoneDisplay,
  resolveParticipantPhone,
  updateParticipantPhoneInDirectory,
  DEFAULT_WHATSAPP_ASSISTANT_CONFIG,
  formatWeeklyScheduleWhatsApp,
  formatGroupFilterWhatsApp,
  formatIndividualCommitmentWhatsApp,
  formatPartnerSyncWhatsAppMessage,
  formatLivePocketScheduleWhatsApp,
  formatTerritoryAssignmentWhatsApp,
  buildWeeklyWhatsAppDispatchQueue,
  formatSherlockBatchJson,
  buildWhatsAppUrl,
  generateCommitmentICS,
  generateTerritoryS13AndCardsPDF,
  generateAssignmentBoardPdf,
  extractAssignmentBoardItemsFromRegistry,
  BOARD_TEMPLATES,
  BOARD_TEMPLATE_LIST,
  BOARD_PAGE_FORMAT_OPTIONS,
  sanitizeLegacySensitiveText,
  exportScheduleHubToCsv,
  importScheduleHubFromCsv,
  exportOmniCsvBundle,
  importOmniCsvBundleAsync,
  importTerritoryMultiFormatAsync,
  isOmniCsvText,
  selectEnginePartitionNodes,
  buildCombinedMultiEngineSkeleton,
  autoAssignScheduleRegistry,
  inferSlotRequiredCapability,
  ensureParticipantPrivilegeMatrix,
  getEffectiveCapabilityColumns,
  yieldToUiFrame,
  type BoardTemplateId,
  type PageFormatId,
  type PageOrientation,
  type TerritoryPdfRenderMode,
  type FlatSkeletonEntry,
  type ParticipantProfile,
  type StructuredProgramSession,
  type WhatsAppExportMode,
  type WhatsAppAssistantConfig,
  type ReadinessState,
} from '@sekundo/core';
import {
  pickBrowserSpreadsheetFile,
  useSekundoImportPipeline,
} from '../hooks/useSekundoImportPipeline';
import { SekundoImportModal } from '../components/csv/SekundoImportModal';
import { SearchableVerticalFilter } from '../components/ui/SearchableVerticalFilter';
import { useSekundoTheme } from '../theme/ThemeContext';
import { useThemedStyles } from '../theme/useThemedStyles';
import { deliverFile } from '../utils/deliverFile';
import { SekundoIcon } from '../components/ui/SekundoIcons';
import {
  SekundoAppShell,
  SekundoBadge,
  SekundoButton,
  SekundoOverflowMenu,
  SekundoSegmentedTabs,
} from '../components/ui/kit';

const MY_PARTICIPANT_STORAGE_KEY = 'sekundo:my_participant_name';
const SUNLIGHT_MODE_STORAGE_KEY = 'sekundo:sunlight_mode';
const LOCAL_BUNDLE_STORAGE_KEY = 'sekundo:loaded_schedule_bundle_v1';
const PRIVILEGE_DIRECTORY_STORAGE_KEY = 'sekundo:privilege_directory_v1';
const WHATSAPP_ASSISTANT_CONFIG_STORAGE_KEY = 'sekundo:whatsapp_assistant_config_v1';

export default function ScheduleHubConsole() {
  const router = useRouter();
  const styles = useThemedStyles(rawStyles);
  const { theme: globalTheme } = useSekundoTheme();
  const { width } = useWindowDimensions();
  const [isHydrated, setIsHydrated] = useState(false);
  useEffect(() => {
    setIsHydrated(true);
  }, []);
  const isDesktop = isHydrated && width >= 900;
  const { id, openPrivileges } = useLocalSearchParams<{ id?: string; openPrivileges?: string }>();
  const rawEventId = id || '';

  const { events, addEvent, refreshEvents } = useLocalEvent();
  const activeEvent = useMemo(() => {
    if (rawEventId) {
      const explicit = events.find((e) => e.config.id === rawEventId);
      if (explicit) return explicit;
    }
    const driveUnit = events.find((e) => e.config.driveSync?.spaceId === 'unit_operations');
    if (driveUnit) return driveUnit;
    return (
      events.find((e) => e.config.driveSync?.spaceId !== 'admin_governance') ||
      events[0] ||
      null
    );
  }, [events, rawEventId]);
  const eventId = rawEventId || activeEvent?.config.id || '';
  const isDriveBase = isDriveLinkedEvent(activeEvent);
  const isReadOnlyDriveBase = isDriveBase && activeEvent?.config.driveSync?.role === 'reader';

  const { flatRegistry, updateNode, saveSkeleton } = useSkeleton(eventId);

  const [activeUnitName, setActiveUnitName] = useState<string>(PROGRAMACAO_UNIT_NAME);
  const [activeDirectory, setActiveDirectory] = useState<ParticipantProfile[]>(() =>
    DEFAULT_PRIVILEGE_MATRIX_PARTICIPANTS.map((p, idx) => ensureParticipantPrivilegeMatrix(p, idx))
  );
  const [localScheduleRegistry, setLocalScheduleRegistry] = useState<FlatSkeletonEntry[]>(() =>
    buildProgramacaoReuniaoRegistry(undefined, DEFAULT_PRIVILEGE_MATRIX_PARTICIPANTS)
  );
  const [territoryRegistry, setTerritoryRegistry] = useState<FlatSkeletonEntry[]>(() =>
    buildTerritoriosS13HistoricalRegistry()
  );
  const importPipeline = useSekundoImportPipeline();
  const retryModeRef = useRef<'file' | 'text'>('file');

  const activeScheduleRegistry = useMemo(() => {
    const partitioned = selectEnginePartitionNodes(flatRegistry, 'roster_assignments');
    const extracted = extractStructuredSessions(partitioned);
    if (extracted.length > 0) return partitioned;
    return localScheduleRegistry;
  }, [flatRegistry, localScheduleRegistry]);

  useEffect(() => {
    const partitionedTerritories = selectEnginePartitionNodes(flatRegistry, 'territory_logistics');
    if (partitionedTerritories.length > 0 && !isSampleTerritorySeedRegistry(partitionedTerritories)) {
      setTerritoryRegistry(partitionedTerritories);
    }
  }, [flatRegistry]);

  // Consolidates hierarchical territory spreadsheets (Area -> Sector -> Territory -> Address)
  // into 1 entry per distinct Territory so the AutoCAD Button Matrix renders 1 button per sector.
  const consolidatedTerritorySectors = useMemo<FlatSkeletonEntry[]>(() => {
    if (territoryRegistry.length === 0) return [];
    const parentKeys = new Set<string>();
    for (const e of territoryRegistry) {
      const sep = e.key.includes('.') ? '.' : '-';
      const parts = e.key.split(sep);
      if (parts.length > 1) {
        for (let i = 1; i < parts.length; i++) {
          parentKeys.add(parts.slice(0, i).join(sep));
        }
      }
    }
    if (parentKeys.size === 0) return territoryRegistry;

    const sectorMap = new Map<string, FlatSkeletonEntry>();
    for (const e of territoryRegistry) {
      const meta = (e.meta || {}) as Record<string, any>;
      const parts = e.key.split(/[-.]/);
      const tNum = String(
        meta.territoryNumber ||
          meta.territory_number ||
          (parts.length >= 3 ? `T${parts.slice(0, 3).join('.')}` : e.key)
      ).trim();

      // Skip Area / Sector ancestor headers that contain child territories with deeper codes
      if (
        parentKeys.has(e.key) &&
        parts.length < 3 &&
        !Array.isArray(meta.boundaryPolygon) &&
        territoryRegistry.some((desc) => {
          if (desc.key === e.key) return false;
          if (!desc.key.startsWith(`${e.key}-`) && !desc.key.startsWith(`${e.key}.`)) return false;
          const dMeta = (desc.meta || {}) as Record<string, any>;
          const dNum = dMeta.territoryNumber || dMeta.territory_number;
          return Boolean(dNum && String(dNum) !== tNum);
        })
      ) {
        continue;
      }

      const existing = sectorMap.get(tNum);
      if (!existing) {
        const repKey = parts.length >= 3 ? parts.slice(0, 3).join('-') : e.key;
        const worker = String(meta.workerName || e.value || '').trim();
        const assignedAt = String(meta.assignedAt || meta.assigned_date || '').trim();
        const completedAt = String(
          meta.completedAt || meta.completed_date || meta.lastWorkedAt || ''
        ).trim();
        const history = Array.isArray(meta.assignmentHistory)
          ? meta.assignmentHistory
          : worker || assignedAt || completedAt
          ? [
              {
                assignedTo: worker || 'Equipe de Campo',
                assignedAt: assignedAt || completedAt || new Date().toISOString().slice(0, 10),
                completedAt: completedAt || undefined,
                serviceYear: 2026,
              },
            ]
          : [];
        sectorMap.set(tNum, {
          ...e,
          key: repKey,
          label:
            e.type === 'header'
              ? e.label
              : `${tNum} — ${meta.locality || e.label}`,
          meta: {
            ...meta,
            territoryNumber: tNum,
            territory_number: tNum,
            assignmentHistory: history,
          },
        });
      } else if (e.type === 'header' && parts.length === 3) {
        const exMeta = (existing.meta || {}) as Record<string, any>;
        sectorMap.set(tNum, {
          ...e,
          meta: {
            ...exMeta,
            ...meta,
            territoryNumber: tNum,
            territory_number: tNum,
            assignmentHistory:
              Array.isArray(meta.assignmentHistory) && meta.assignmentHistory.length > 0
                ? meta.assignmentHistory
                : exMeta.assignmentHistory || [],
          },
        });
      }
    }

    return Array.from(sectorMap.values());
  }, [territoryRegistry]);

  const allSessions = useMemo(
    () => extractStructuredSessions(activeScheduleRegistry),
    [activeScheduleRegistry]
  );

  const [sessionTrackFilter, setSessionTrackFilter] = useState<'all' | SessionTrack>('all');
  const midweekCount = useMemo(
    () => allSessions.filter((s) => (s.sessionTrack || 'midweek') === 'midweek').length,
    [allSessions]
  );
  const weekendCount = useMemo(
    () => allSessions.filter((s) => s.sessionTrack === 'weekend').length,
    [allSessions]
  );

  const sessions = useMemo(() => {
    if (sessionTrackFilter === 'all') return allSessions;
    return allSessions.filter((s) => (s.sessionTrack || 'midweek') === sessionTrackFilter);
  }, [allSessions, sessionTrackFilter]);

  const filteredTrackScheduleRegistry = useMemo(
    () => filterScheduleRegistryByTrack(activeScheduleRegistry, sessionTrackFilter),
    [activeScheduleRegistry, sessionTrackFilter]
  );

  // Add Session (Midweek / Weekend) Modal State
  const [showAddSessionModal, setShowAddSessionModal] = useState(false);
  const [newSessionTrack, setNewSessionTrack] = useState<SessionTrack>('weekend');
  const [newSessionDate, setNewSessionDate] = useState<string>(() => {
    const now = new Date();
    const daysUntilSunday = (7 - now.getDay()) % 7;
    now.setDate(now.getDate() + daysUntilSunday);
    return now.toISOString().slice(0, 10);
  });
  const [newSessionWeeksCount, setNewSessionWeeksCount] = useState<number>(4);
  const [newSessionTime, setNewSessionTime] = useState<string>('10:00');
  const [newSessionIncludeSpeaker, setNewSessionIncludeSpeaker] = useState<boolean>(false);
  const [newSessionIncludeConductor, setNewSessionIncludeConductor] = useState<boolean>(false);
  const [newSessionAutoAssign, setNewSessionAutoAssign] = useState<boolean>(true);
  const [newSessionRawPaste, setNewSessionRawPaste] = useState<string>('');

  const [selectedSessionIdx, setSelectedSessionIdx] = useState(0);
  const currentSession: StructuredProgramSession | undefined =
    sessions[selectedSessionIdx] || sessions[0];

  // Quick PDF Template & Format Picker Modal state (Full parity with Core / API / MCP)
  const [showPdfOptionsModal, setShowPdfOptionsModal] = useState(false);
  const [pdfBoardTemplate, setPdfBoardTemplate] = useState<BoardTemplateId>('editorial_slate');
  const [pdfPageFormat, setPdfPageFormat] = useState<PageFormatId>('a4');
  const [pdfOrientation, setPdfOrientation] = useState<PageOrientation>('portrait');
  const [pdfEditableAcroForm, setPdfEditableAcroForm] = useState(false);
  const [pdfBoardScope, setPdfBoardScope] = useState<'current_session' | 'all_sessions'>('current_session');
  const [pdfTerritoryMode, setPdfTerritoryMode] = useState<TerritoryPdfRenderMode>('multi_cycle_with_cards');

  // AutoCAD Selected Slot / Selected Territory in the Fixed Viewport Inspector
  const [selectedSlotKey, setSelectedSlotKey] = useState<string>('');
  const [selectedTerritoryIdx, setSelectedTerritoryIdx] = useState<number>(0);
  const [showReassignList, setShowReassignList] = useState<'primary' | 'assistant' | null>(null);

  // UX Filters & Modals
  const [sunlightMode, setSunlightMode] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState<string>('ALL');
  const [ribbonFilterOpen, setRibbonFilterOpen] = useState<'none' | 'group' | 'week'>('none');
  const [myParticipantName, setMyParticipantName] = useState<string>('');
  const [showParticipantPicker, setShowParticipantPicker] = useState(false);
  const [participantSearch, setParticipantSearch] = useState('');
  const [activeTab, setActiveTab] = useState<'schedule' | 'territories'>('schedule');
  const [showPrivilegeMatrixModal, setShowPrivilegeMatrixModal] = useState(
    () => openPrivileges === '1' || openPrivileges === 'true'
  );
  useEffect(() => {
    if (openPrivileges === '1' || openPrivileges === 'true') {
      setShowPrivilegeMatrixModal(true);
    }
  }, [openPrivileges]);
  const [showActivityLogModal, setShowActivityLogModal] = useState(false);
  const [activityLogEntries, setActivityLogEntries] = useState<ActivityLogEntry[]>([]);
  const [lastAutoAssignSummaryText, setLastAutoAssignSummaryText] = useState<string | null>(null);

  // Rehearsal Timer State
  const [rehearsalSlot, setRehearsalSlot] = useState<FlatSkeletonEntry | null>(null);
  const [rehearsalRemainingSec, setRehearsalRemainingSec] = useState<number>(0);
  const [rehearsalRunning, setRehearsalRunning] = useState<boolean>(false);

  // WhatsApp Export Studio & Sherlock Direct Dispatch State
  const [showWhatsAppModal, setShowWhatsAppModal] = useState(false);
  const [waMode, setWaMode] = useState<WhatsAppExportMode>('sherlock_dispatch');
  const [waTargetGroup, setWaTargetGroup] = useState<string>('Grupo 1');
  const [waTargetSlot, setWaTargetSlot] = useState<FlatSkeletonEntry | null>(null);
  const [waTargetRole, setWaTargetRole] = useState<'primary' | 'assistant'>('primary');
  const [waStartTime, setWaStartTime] = useState<string>('19:30');
  const [waTargetTerritoryIdx, setWaTargetTerritoryIdx] = useState<number>(0);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const [assistantConfig, setAssistantConfig] = useState<WhatsAppAssistantConfig>(
    DEFAULT_WHATSAPP_ASSISTANT_CONFIG
  );
  const [showAssistantSettings, setShowAssistantSettings] = useState(false);
  const [sentDispatchIds, setSentDispatchIds] = useState<Record<string, boolean>>({});
  const [inlinePhoneDrafts, setInlinePhoneDrafts] = useState<Record<string, string>>({});

  // Custom Text/CSV Paste Modal
  const [showImportModal, setShowImportModal] = useState(false);
  const [customScheduleText, setCustomScheduleText] = useState('');

  // PDF Generation State
  const [s13ServiceYear, setS13ServiceYear] = useState<'all' | '2027' | '2026'>('all');
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const operationalGroups = useMemo(
    () => listOperationalGroups(activeDirectory),
    [activeDirectory]
  );

  // Flatten all slots in currentSession for the AutoCAD Button Matrix
  const currentSessionSlotsFlat = useMemo(() => {
    if (!currentSession) return [];
    const list: Array<{
      slot: FlatSkeletonEntry;
      sectionLabel: string;
      sectionColor: string;
      sectionIdx: number;
      slotIdxInSection: number;
      buttonNumber: string;
    }> = [];
    let globalCounter = 1;
    currentSession.sections.forEach((sec, sIdx) => {
      sec.slots.forEach((sl, slIdx) => {
        list.push({
          slot: sl,
          sectionLabel: sec.label,
          sectionColor: sec.accentColor || '#3D5B65',
          sectionIdx: sIdx,
          slotIdxInSection: slIdx,
          buttonNumber: String(globalCounter).padStart(2, '0'),
        });
        globalCounter++;
      });
    });
    return list;
  }, [currentSession]);

  // Keep selectedSlotKey pointing to a valid slot in the current session
  const activeInspectedSlotInfo = useMemo(() => {
    if (currentSessionSlotsFlat.length === 0) return undefined;
    const found = currentSessionSlotsFlat.find((item) => item.slot.key === selectedSlotKey);
    return found || currentSessionSlotsFlat[0];
  }, [currentSessionSlotsFlat, selectedSlotKey]);

  // Restore persisted state strictly isolated between Google Drive bases and Local-Only PC bases
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const hydrated = await hydrateMissingDriveEventsFromStoredSnapshots();
        if (hydrated > 0 && mounted) {
          await refreshEvents();
        }
        const [scopedPrivs, savedAudit] = await Promise.all([
          resolveParticipantsForEvent(eventId || undefined, events),
          loadPersistedActivityLog(eventId || 'global'),
        ]);
        if (!mounted) return;
        if (scopedPrivs && scopedPrivs.length > 0) {
          setActiveDirectory(scopedPrivs);
        }
        if (savedAudit) {
          setActivityLogEntries(savedAudit);
        }
        if (activeEvent?.config.name) {
          setActiveUnitName(activeEvent.config.name);
        }

        // Only read legacy global hub keys when NOT viewing an isolated Drive-linked base
        if (!isDriveBase) {
          const [savedSched, savedTerr] = await Promise.all([
            loadSavedScheduleRegistry(),
            loadSavedTerritoryRegistry(),
          ]);
          if (!mounted) return;
          if (savedSched && savedSched.length > 0) {
            setLocalScheduleRegistry(savedSched);
          }
          if (savedTerr && savedTerr.length > 0 && !isSampleTerritorySeedRegistry(savedTerr)) {
            setTerritoryRegistry(savedTerr);
          } else {
            const fullSite = await collectFullSiteOmniBundleFromStorage();
            if (!mounted) return;
            if (fullSite.territoryRegistry && fullSite.territoryRegistry.length > 0) {
              setTerritoryRegistry(fullSite.territoryRegistry);
            } else if (savedTerr && savedTerr.length > 0) {
              setTerritoryRegistry(savedTerr);
            }
          }
        }
      } catch {
        // ignore
      }
    })();

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const savedName = window.localStorage.getItem(MY_PARTICIPANT_STORAGE_KEY);
      if (savedName) setMyParticipantName(sanitizeLegacySensitiveText(savedName).text);
      const savedSun = window.localStorage.getItem(SUNLIGHT_MODE_STORAGE_KEY);
      if (savedSun === '1') setSunlightMode(true);
      const savedAssistantRaw = window.localStorage.getItem(WHATSAPP_ASSISTANT_CONFIG_STORAGE_KEY);
      if (savedAssistantRaw) {
        try {
          const parsedCfg = JSON.parse(savedAssistantRaw);
          if (parsedCfg && typeof parsedCfg === 'object') {
            setAssistantConfig({ ...DEFAULT_WHATSAPP_ASSISTANT_CONFIG, ...parsedCfg });
          }
        } catch {
          // ignore malformed saved config
        }
      }
    }
    return () => {
      mounted = false;
    };
  }, [eventId, isDriveBase, activeEvent?.config.name, events.length, refreshEvents]);

  const handleUpdateParticipants = (updated: ParticipantProfile[]) => {
    setActiveDirectory(updated);
    saveParticipantsForEvent(eventId || undefined, events, updated).catch(() => undefined);
    recordPersistedActivityEvent({
      eventId: eventId || 'global',
      actorId: 'admin-local',
      actorName: myParticipantName || 'Coordenador Admin',
      actorGroup: 'Administração',
      actorRole: 'ADMIN_SEAL',
      actionType: 'PRIVILEGE_UPDATED',
      targetSheet: 'PRIVILEGIOS',
      summary: `Matriz de Privilégios / Selo Admin atualizada (${
        updated.filter((p) => p.hasAdminSeal).length
      } c/ Selo Admin).`,
    })
      .then(({ updatedLog }) => setActivityLogEntries(updatedLog))
      .catch(() => undefined);
  };

  // Auto-Assign Designations using the Privilege Matrix & FIFO Rotation
  const handleRunAutoAssign = async (
    scope: 'current_week' | 'all_weeks',
    strictSameCategoryPairing: boolean = true
  ) => {
    const targetKeys =
      scope === 'current_week' && currentSession
        ? [currentSession.key]
        : sessionTrackFilter !== 'all'
        ? sessions.map((s) => s.key)
        : undefined;
    const { updatedRegistry, updatedParticipants, summary } = autoAssignScheduleRegistry(
      activeScheduleRegistry,
      activeDirectory,
      {
        strictSameCategoryPairing,
        preferredGroupTag: selectedGroup,
        targetSessionKeys: targetKeys,
      }
    );

    setLocalScheduleRegistry(updatedRegistry);
    handleUpdateParticipants(updatedParticipants);
    if (eventId && flatRegistry.length > 0) {
      const preservedTerritories = selectEnginePartitionNodes(flatRegistry, 'territory_logistics');
      const combined = buildCombinedMultiEngineSkeleton({
        scheduleRegistry: updatedRegistry,
        territoryRegistry: preservedTerritories,
      });
      await saveSkeleton(combined);
    }

    const msg = `⚡ Auto-Designação (${
      scope === 'current_week' ? 'Semana Atual' : `${summary.sessionsAssigned} Semanas`
    }): ${summary.slotsAssigned} funções • ${summary.sameDayCollisions} colisões • ${
      summary.privilegeViolations
    } violações`;
    setLastAutoAssignSummaryText(msg);
    setStatusBanner(msg);
  };

  // Create or import Midweek / Weekend sessions and append cleanly to active base
  const handleCreateOrAppendSessions = async () => {
    try {
      const maxNumericKey = allSessions.reduce((acc, s) => {
        const n = parseInt(s.key, 10);
        return Number.isFinite(n) && n > acc ? n : acc;
      }, 0);
      const startIndex = maxNumericKey + 1;

      let addedEntries: FlatSkeletonEntry[] = [];
      if (newSessionRawPaste.trim().length > 0) {
        addedEntries =
          newSessionTrack === 'weekend'
            ? parseWeekendScheduleText(newSessionRawPaste, {
                unitName: activeUnitName,
                directory: activeDirectory,
                startIndex,
              })
            : parseProgramScheduleText(newSessionRawPaste, {
                unitName: activeUnitName,
                directory: activeDirectory,
                startIndex,
              });
      } else {
        const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(newSessionDate.trim())
          ? newSessionDate.trim()
          : new Date().toISOString().slice(0, 10);
        addedEntries = generateWeeklySessionsTemplate({
          track: newSessionTrack,
          startIsoDate: cleanDate,
          weeksCount: newSessionWeeksCount,
          startTime: newSessionTime.trim() || (newSessionTrack === 'weekend' ? '10:00' : '20:00'),
          unitName: activeUnitName,
          startIndex,
          includePublicTalkSlot: newSessionIncludeSpeaker,
          includeConductorSlot: newSessionIncludeConductor,
        });
      }

      if (addedEntries.length === 0) {
        setStatusBanner('⚠️ Nenhuma sessão reconhecida. Verifique a data ou o texto colado.');
        return;
      }

      const newRootKeys = addedEntries
        .filter((e) => e.type === 'header' && !e.key.includes('-'))
        .map((e) => e.key);

      let finalRegistry = [...activeScheduleRegistry, ...addedEntries];
      let finalParticipants = activeDirectory;
      let autoNote = '';

      if (newSessionAutoAssign && newSessionRawPaste.trim().length === 0) {
        const autoRes = autoAssignScheduleRegistry(finalRegistry, activeDirectory, {
          strictSameCategoryPairing: true,
          preferredGroupTag: selectedGroup,
          targetSessionKeys: newRootKeys,
        });
        finalRegistry = autoRes.updatedRegistry;
        finalParticipants = autoRes.updatedParticipants;
        autoNote = ` · ${autoRes.summary.slotsAssigned} designações auto-escaladas`;
      }

      setLocalScheduleRegistry(finalRegistry);
      if (finalParticipants !== activeDirectory) {
        handleUpdateParticipants(finalParticipants);
      }
      if (eventId) {
        const preservedTerritories = selectEnginePartitionNodes(flatRegistry, 'territory_logistics');
        const combined = buildCombinedMultiEngineSkeleton({
          scheduleRegistry: finalRegistry,
          territoryRegistry: preservedTerritories,
        });
        await saveSkeleton(combined);
      }

      setSessionTrackFilter(newSessionTrack);
      const nextFilteredSessions = extractStructuredSessions(finalRegistry).filter(
        (s) => (s.sessionTrack || 'midweek') === newSessionTrack
      );
      const createdFirstIdx = nextFilteredSessions.findIndex((s) => s.key === newRootKeys[0]);
      setSelectedSessionIdx(createdFirstIdx >= 0 ? createdFirstIdx : 0);
      setSelectedSlotKey('');
      setNewSessionRawPaste('');
      setShowAddSessionModal(false);
      setStatusBanner(
        `✅ ${newRootKeys.length} sessão(ões) de ${
          newSessionTrack === 'weekend' ? 'Fim de Semana' : 'Meio de Semana'
        } adicionadas${autoNote}!${
          isDriveBase ? ' Clique em Sincronizar para atualizar no Google Drive.' : ''
        }`
      );
    } catch (err: any) {
      setStatusBanner(`❌ Erro ao criar sessões: ${err?.message || err}`);
    }
  };

  // Pick a local .csv, .xlsx, .kml, .geojson, .json, or .txt file!
  const handlePickLocalScheduleFile = async () => {
    retryModeRef.current = 'file';
    let trackedId: number | null = null;
    try {
      const outcome = await pickBrowserSpreadsheetFile({
        accept: '.csv,.xlsx,.kml,.geojson,.json,.txt',
        allowXlsxBinary: true,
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
      const lower = picked.fileName.toLowerCase();

      await importPipeline.run(
        {
          fileName: picked.fileName,
          sizeBytes: picked.sizeBytes,
          initialStage: 'decoding',
          initialDetail:
            picked.decoded.detectedEncoding === 'windows-1252'
              ? 'Codificação ANSI/Windows-1252 detectada e convertida para UTF-8.'
              : 'Interpretando dados do arquivo selecionado...',
          diagnosticContext: {
            fileName: picked.fileName,
            binarySignature: picked.binarySignature,
            allowXlsxBinary: true,
            detectedEncoding: picked.decoded.detectedEncoding,
          },
        },
        async ({ signal, reportProgress }) => {
          if (
            lower.endsWith('.xlsx') ||
            lower.endsWith('.kml') ||
            lower.endsWith('.geojson') ||
            picked.binarySignature === 'zip_or_xlsx'
          ) {
            const parsedMulti = await importTerritoryMultiFormatAsync(
              {
                bytes: picked.binarySignature === 'zip_or_xlsx' ? picked.bytes : undefined,
                text: picked.binarySignature === 'zip_or_xlsx' ? undefined : picked.decoded.text,
                fileName: picked.fileName,
              },
              {
                privacySafeMode: false,
                signal,
                onProgress: (p) => reportProgress(p),
              }
            );
            if (!parsedMulti.nodes || parsedMulti.nodes.length === 0) {
              throw new Error(
                `Nenhum território ou polígono válido encontrado no arquivo "${picked.fileName}".`
              );
            }
            reportProgress({
              stage: 'saving_storage',
              stageLabel: 'Gravando territórios no armazenamento local...',
              percent: 82,
            });
            if (eventId) {
              await persistTerritoryRegistryMutation({
                eventId,
                cleanTerritoryNodes: parsedMulti.nodes,
                saveSkeletonFn: saveSkeleton,
              });
            } else {
              await saveTerritoryRegistry(parsedMulti.nodes);
            }
            setTerritoryRegistry(parsedMulti.nodes);
            setActiveTab('territories');
            reportProgress({
              stage: 'opening_table',
              stageLabel: 'Atualizando painel de territórios...',
              percent: 100,
            });
            await yieldToUiFrame();
            const summary = `"${picked.fileName}" (${parsedMulti.territoriesCount} territórios • ${parsedMulti.addressesCount} endereços) importado!`;
            setStatusBanner(`✅ ${summary}`);
            return { result: true, summary };
          }

          const text = picked.decoded.text;
          if (!text.trim()) {
            throw new Error(`O arquivo "${picked.fileName}" está vazio.`);
          }

          if (lower.endsWith('.csv') || isOmniCsvText(text)) {
            const loadedOmni = await importOmniCsvBundleAsync(text, {
              signal,
              onProgress: (p) => reportProgress(p),
            });
            const presentSet = new Set(loadedOmni.presentSheets || []);
            const committed = await commitOmniCsvBundleToStorage(text, {
              targetEventId: eventId || undefined,
              signal,
              onProgress: (p) => reportProgress({ ...p, cancellable: false }),
            });
            const committedSet = new Set(committed.bundle.presentSheets || presentSet);
            const hasCommittedSheet = (
              k: NonNullable<typeof committed.bundle.presentSheets>[number]
            ) => committedSet.size === 0 || committedSet.has(k);

            setActiveUnitName(committed.bundle.unitName);
            if (
              hasCommittedSheet('participant_privilege') &&
              committed.bundle.participants.length > 0
            ) {
              handleUpdateParticipants(committed.bundle.participants);
            }
            if (
              hasCommittedSheet('hub_schedule_slot') &&
              committed.bundle.scheduleRegistry.length > 0
            ) {
              setLocalScheduleRegistry(committed.bundle.scheduleRegistry);
            }
            if (
              hasCommittedSheet('hub_territory_cycle') &&
              committed.bundle.territoryRegistry.length > 0
            ) {
              setTerritoryRegistry(committed.bundle.territoryRegistry);
              if (committedSet.size === 1 && committedSet.has('hub_territory_cycle')) {
                setActiveTab('territories');
              }
            }
            setSelectedSessionIdx(0);
            reportProgress({
              stage: 'opening_table',
              stageLabel: 'Atualizando painel e planilhas do Hub...',
              percent: 100,
            });
            await yieldToUiFrame();
            const summary = `CSV "${picked.fileName}" (${committedSet.size || 1} planilhas) importado!`;
            setStatusBanner(`✅ ${summary}`);
            return { result: true, summary };
          }

          if (lower.endsWith('.json')) {
            reportProgress({
              stage: 'parsing_rows',
              stageLabel: 'Validando pacote JSON de programação...',
              percent: 50,
            });
            const loaded = parseSekundoScheduleBundle(text);
            const normalizedParticipants = loaded.participants.map((p, idx) =>
              ensureParticipantPrivilegeMatrix(p, idx, { preserveExplicitCapabilities: true })
            );
            reportProgress({
              stage: 'saving_storage',
              stageLabel: 'Gravando bundle JSON no armazenamento local...',
              percent: 82,
            });
            await storage.storage.setItem(LOCAL_BUNDLE_STORAGE_KEY, text);
            await savePrivilegeParticipants(normalizedParticipants);
            await saveTerritoryRegistry(loaded.territoryRegistry);
            if (eventId) {
              await saveSkeleton(loaded.scheduleRegistry);
            }
            setActiveUnitName(loaded.unitName);
            handleUpdateParticipants(normalizedParticipants);
            setLocalScheduleRegistry(loaded.scheduleRegistry);
            setTerritoryRegistry(loaded.territoryRegistry);
            setSelectedSessionIdx(0);
            reportProgress({
              stage: 'opening_table',
              stageLabel: 'Atualizando programação e territórios...',
              percent: 100,
            });
            await yieldToUiFrame();
            const summary = `JSON "${picked.fileName}" importado com sucesso!`;
            setStatusBanner(`✅ ${summary}`);
            return { result: true, summary };
          }

          reportProgress({
            stage: 'parsing_rows',
            stageLabel: 'Interpretando texto da programação...',
            percent: 52,
          });
          const parsed = parseProgramScheduleText(text, {
            unitName: activeUnitName,
            directory: activeDirectory,
          });
          if (parsed.length === 0) {
            throw new Error(
              `Nenhuma sessão ou designação válida foi reconhecida no arquivo "${picked.fileName}".`
            );
          }
          reportProgress({
            stage: 'saving_storage',
            stageLabel: 'Gravando programação no armazenamento local...',
            percent: 85,
          });
          await storage.storage.setItem(LOCAL_BUNDLE_STORAGE_KEY, text);
          if (eventId) {
            await saveSkeleton(parsed);
          }
          setLocalScheduleRegistry(parsed);
          setSelectedSessionIdx(0);
          reportProgress({
            stage: 'opening_table',
            stageLabel: 'Atualizando programação...',
            percent: 100,
          });
          await yieldToUiFrame();
          const summary = `Texto "${picked.fileName}" importado (${parsed.length} nós)!`;
          setStatusBanner(`✅ ${summary}`);
          return { result: true, summary };
        }
      );
    } catch (err: any) {
      const errId =
        trackedId ??
        importPipeline.beginTracking({
          fileName: 'programacao.csv',
          initialStage: 'reading_file',
        });
      importPipeline.failExternal(errId, err, { stageFailed: 'reading_file' });
    }
  };

  // Export ONLY active tab Planilha ('hub_csv'), Full Saved Site Multi-Planilha CSV ('omni_csv'), or Sample Multi-Planilha CSV ('sample_omni_csv')
  const handleExportCsvBackup = async (mode: 'hub_csv' | 'omni_csv' | 'sample_omni_csv') => {
    let csvContent = '';
    let filename = '';
    const dateStamp = new Date().toISOString().slice(0, 10);

    if (mode === 'hub_csv') {
      const onlySheets =
        activeTab === 'territories'
          ? (['hub_territory_cycle'] as const)
          : (['participant_privilege', 'hub_schedule_slot'] as const);
      csvContent = exportScheduleHubToCsv({
        unitName: activeUnitName,
        participants: activeDirectory,
        scheduleRegistry: activeScheduleRegistry,
        territoryRegistry,
        onlySheets: [...onlySheets],
      });
      filename =
        activeTab === 'territories'
          ? `sekundo_planilha_territorios_${dateStamp}.csv`
          : `sekundo_planilha_programacao_${dateStamp}.csv`;
    } else if (mode === 'sample_omni_csv') {
      csvContent = exportOmniCsvBundle();
      filename = `sekundo_omni_exemplo_limpo_${dateStamp}.csv`;
    } else {
      csvContent = await exportFullSiteOmniCsvFromStorage({
        unitName: activeUnitName,
        participants: activeDirectory,
        scheduleRegistry: activeScheduleRegistry,
        territoryRegistry: !isSampleTerritorySeedRegistry(territoryRegistry)
          ? territoryRegistry
          : undefined,
      });
      filename = `sekundo_omni_geral_salvo_${dateStamp}.csv`;
    }

    await deliverFile('\uFEFF' + csvContent, filename, 'text/csv;charset=utf-8');
    setStatusBanner(`📤 Arquivo "${filename}" exportado!`);
  };

  // Print Single-Sheet Notice Board PDF ("Quadro de Designações" — 6 Templates × 7 Formats + AcroForm)
  const handlePrintFullEventPdf = async () => {
    if (!currentSession && pdfBoardScope === 'current_session') return;
    try {
      setGeneratingPdf(true);
      const sourceRegistry =
        pdfBoardScope === 'all_sessions' ? filteredTrackScheduleRegistry : activeScheduleRegistry;
      const boardItems = extractAssignmentBoardItemsFromRegistry(sourceRegistry, {
        sessionKey: pdfBoardScope === 'current_session' ? currentSession?.key : undefined,
      });
      const tplSpec = BOARD_TEMPLATES[pdfBoardTemplate];
      const fmtUpper = pdfPageFormat.toUpperCase();
      const trackHeading =
        sessionTrackFilter === 'weekend'
          ? 'QUADRO DE DESIGNACOES — FIM DE SEMANA'
          : sessionTrackFilter === 'midweek'
          ? 'QUADRO DE DESIGNACOES — MEIO DE SEMANA'
          : 'QUADRO DE DESIGNACOES';
      const res = await generateAssignmentBoardPdf(boardItems, {
        title: trackHeading,
        subtitle:
          pdfBoardScope === 'all_sessions'
            ? `${activeUnitName} — ${
                sessionTrackFilter === 'weekend'
                  ? 'Fim de Semana'
                  : sessionTrackFilter === 'midweek'
                  ? 'Meio de Semana'
                  : 'Todas as Semanas'
              }`
            : `${activeUnitName} — ${currentSession?.label || ''}`,
        periodLabel:
          pdfBoardScope === 'current_session' ? currentSession?.sessionDate || undefined : undefined,
        template: pdfBoardTemplate,
        pageFormat: pdfPageFormat,
        orientation: pdfOrientation,
        editableAcroForm: pdfEditableAcroForm,
        embedSource: true,
      });
      const scopeTag = pdfBoardScope === 'all_sessions' ? 'Todas' : currentSession?.key || 'Semana';
      await deliverFile(
        res.pdfBytes,
        `Quadro_${pdfBoardTemplate}_${fmtUpper}_${scopeTag}${pdfEditableAcroForm ? '_Editavel' : ''}.pdf`,
        'application/pdf'
      );
      setShowPdfOptionsModal(false);
      setStatusBanner(
        `🖨️ Smart PDF "${tplSpec.name}" (${fmtUpper} · ${pdfOrientation === 'landscape' ? 'Paisagem' : 'Retrato'}) gerado com ${res.renderedItemCount} designações${pdfEditableAcroForm ? ' (AcroForm editável)' : ''}!`
      );
    } catch (e: any) {
      setStatusBanner(`❌ Erro ao gerar PDF do evento: ${e.message}`);
    } finally {
      setGeneratingPdf(false);
    }
  };

  const handleDownloadS13PDF = async () => {
    try {
      setGeneratingPdf(true);
      const res = await generateTerritoryS13AndCardsPDF(territoryRegistry, {
        eventName: activeUnitName,
        serviceYear: s13ServiceYear,
        mode: pdfTerritoryMode,
        boardTemplate: pdfBoardTemplate,
        pageFormat: pdfPageFormat,
        orientation: pdfOrientation,
        editableAcroForm: pdfEditableAcroForm,
      });
      await deliverFile(
        res.pdfBytes,
        `Territorios_${pdfTerritoryMode}_${s13ServiceYear}.pdf`,
        'application/pdf'
      );
      setShowPdfOptionsModal(false);
      setStatusBanner(`🖨️ PDF Territórios (${pdfTerritoryMode}) gerado (${res.territoryCount} setores)!`);
    } catch (e: any) {
      setStatusBanner(`❌ Erro ao gerar PDF de Territórios: ${e.message}`);
    } finally {
      setGeneratingPdf(false);
    }
  };

  // Rehearsal timer effect
  useEffect(() => {
    if (!rehearsalRunning || !rehearsalSlot) return;
    const interval = setInterval(() => {
      setRehearsalRemainingSec((prev) => prev - 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [rehearsalRunning, rehearsalSlot]);

  const startRehearsal = (slot: FlatSkeletonEntry) => {
    const meta = (slot.meta || {}) as Record<string, any>;
    const durMin = Number(meta.durationMinutes) || 5;
    setRehearsalSlot(slot);
    setRehearsalRemainingSec(durMin * 60);
    setRehearsalRunning(true);
  };

  const formatTimerMMSS = (sec: number) => {
    const isNegative = sec < 0;
    const abs = Math.abs(sec);
    const m = Math.floor(abs / 60);
    const s = abs % 60;
    return `${isNegative ? '-' : ''}${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const handleCycleReadiness = async (slot: FlatSkeletonEntry) => {
    const meta = (slot.meta || {}) as Record<string, any>;
    const current: ReadinessState = (meta.readinessState as ReadinessState) || 'pending';
    const nextOrder: Record<ReadinessState, ReadinessState> = {
      pending: 'preparing',
      preparing: 'ready',
      ready: 'pending',
    };
    const nextState = nextOrder[current];
    const nextMeta = {
      ...meta,
      readinessState: nextState,
      confirmed: nextState === 'ready',
    };

    if (eventId && flatRegistry.length > 0) {
      await updateNode(slot.key, { meta: nextMeta });
      if (!isDriveBase) {
        const updatedLocal = activeScheduleRegistry.map((entry) =>
          entry.key === slot.key ? { ...entry, meta: nextMeta } : entry
        );
        saveScheduleRegistry(updatedLocal).catch(() => undefined);
      }
    } else {
      setLocalScheduleRegistry((prev) => {
        const next = prev.map((entry) =>
          entry.key === slot.key ? { ...entry, meta: nextMeta } : entry
        );
        saveScheduleRegistry(next).catch(() => undefined);
        return next;
      });
    }
  };

  const handleManualReassignSlot = async (
    slot: FlatSkeletonEntry,
    role: 'primary' | 'assistant',
    person: ParticipantProfile
  ) => {
    const meta = { ...((slot.meta || {}) as Record<string, any>) };
    if (role === 'primary') {
      meta.assignedTo = person.name;
      meta.groupTag = person.groupTag;
    } else {
      meta.assistantTo = person.name;
      meta.assistantGroupTag = person.groupTag;
    }
    const newValue = meta.assistantTo
      ? `${meta.assignedTo || slot.value} / ${meta.assistantTo}`
      : meta.assignedTo || person.name;

    if (eventId && flatRegistry.length > 0) {
      await updateNode(slot.key, { value: newValue, meta });
      if (!isDriveBase) {
        const updatedLocal = activeScheduleRegistry.map((entry) =>
          entry.key === slot.key ? { ...entry, value: newValue, meta } : entry
        );
        saveScheduleRegistry(updatedLocal).catch(() => undefined);
      }
    } else {
      setLocalScheduleRegistry((prev) => {
        const next = prev.map((entry) =>
          entry.key === slot.key ? { ...entry, value: newValue, meta } : entry
        );
        saveScheduleRegistry(next).catch(() => undefined);
        return next;
      });
    }
    setShowReassignList(null);
    setStatusBanner(`✅ Designação "${slot.label}" atualizada para ${person.name}!`);
  };

  const handleSaveSeedToAppEvents = async (): Promise<string | null> => {
    try {
      const scheduleEventName = `${activeUnitName} — Programação Semanal`;
      let schedEvent =
        (eventId ? events.find((e) => e.config.id === eventId) : undefined) ||
        events.find((e) => e.config.name === scheduleEventName);
      if (!schedEvent) {
        schedEvent = await addEvent(scheduleEventName, 'weekly', ['01', '02', '03'], [
          'roster_assignments',
          'territory_logistics',
          'live_production_ros',
        ]);
      }
      const combinedSkeleton = buildCombinedMultiEngineSkeleton({
        scheduleRegistry: activeScheduleRegistry,
        territoryRegistry,
      });
      await storage.saveSkeleton(schedEvent.config.id, combinedSkeleton);
      await savePrivilegeParticipants(activeDirectory);
      setStatusBanner('✅ Programação, Territórios e Privilégios salvos no App Sekundo!');
      return schedEvent.config.id;
    } catch (e: any) {
      setStatusBanner(`❌ Erro ao salvar: ${e.message}`);
      return null;
    }
  };

  const handleShareScheduleLive = async () => {
    if (isDriveBase && eventId) {
      router.push(`/share?id=${encodeURIComponent(eventId)}` as any);
      return;
    }
    router.push(`/share${eventId ? `?id=${encodeURIComponent(eventId)}` : ''}` as any);
  };

  const handleImportCustomText = async () => {
    retryModeRef.current = 'text';
    const trimmed = customScheduleText.trim();
    if (!trimmed) return;

    await importPipeline.run(
      {
        fileName: 'texto_colado_hub.csv',
        sizeBytes: trimmed.length,
        initialStage: 'parsing_rows',
        initialDetail: 'Validando conteúdo colado no Hub...',
      },
      async ({ signal, reportProgress }) => {
        if (
          isOmniCsvText(trimmed) ||
          isTerritorySpreadsheetCsvText(trimmed) ||
          trimmed.startsWith('_record_kind,') ||
          trimmed.startsWith('_key,')
        ) {
          const loadedOmni = await importOmniCsvBundleAsync(trimmed, {
            signal,
            onProgress: (p) => reportProgress(p),
          });
          const presentSet = new Set(loadedOmni.presentSheets || []);
          const committed = await commitOmniCsvBundleToStorage(trimmed, {
            targetEventId: eventId || undefined,
            signal,
            onProgress: (p) => reportProgress({ ...p, cancellable: false }),
          });
          const committedSet = new Set(committed.bundle.presentSheets || presentSet);
          const hasCommittedSheet = (
            k: NonNullable<typeof committed.bundle.presentSheets>[number]
          ) => committedSet.size === 0 || committedSet.has(k);

          setActiveUnitName(committed.bundle.unitName);
          if (
            hasCommittedSheet('participant_privilege') &&
            committed.bundle.participants.length > 0
          ) {
            handleUpdateParticipants(committed.bundle.participants);
          }
          if (
            hasCommittedSheet('hub_schedule_slot') &&
            committed.bundle.scheduleRegistry.length > 0
          ) {
            setLocalScheduleRegistry(committed.bundle.scheduleRegistry);
          }
          if (
            hasCommittedSheet('hub_territory_cycle') &&
            committed.bundle.territoryRegistry.length > 0
          ) {
            setTerritoryRegistry(committed.bundle.territoryRegistry);
            if (committedSet.size === 1 && committedSet.has('hub_territory_cycle')) {
              setActiveTab('territories');
            }
          }
          reportProgress({
            stage: 'opening_table',
            stageLabel: 'Atualizando painel...',
            percent: 100,
          });
          await yieldToUiFrame();
          setShowImportModal(false);
          setCustomScheduleText('');
          const summary = 'CSV colado e importado com sucesso!';
          setStatusBanner(`✅ ${summary}`);
          return { result: true, summary };
        }

        const parsed = parseProgramScheduleText(trimmed, {
          unitName: activeUnitName,
          directory: activeDirectory,
        });
        if (parsed.length === 0) {
          throw new Error(
            'Nenhuma sessão ou linha tabular válida foi reconhecida no texto colado.'
          );
        }
        reportProgress({
          stage: 'saving_storage',
          stageLabel: 'Gravando programação no armazenamento local...',
          percent: 82,
        });
        if (eventId) {
          await saveSkeleton(parsed);
        }
        setLocalScheduleRegistry(parsed);
        reportProgress({
          stage: 'opening_table',
          stageLabel: 'Atualizando programação...',
          percent: 100,
        });
        await yieldToUiFrame();
        setShowImportModal(false);
        setCustomScheduleText('');
        const summary = `Programação importada (${parsed.length} nós)!`;
        setStatusBanner(`✅ ${summary}`);
        return { result: true, summary };
      }
    );
  };

  const handleDownloadICS = (slot: FlatSkeletonEntry) => {
    const icsContent = generateCommitmentICS(slot, currentSession);
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Compromisso_Sekundo_${slot.key}.ics`;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  const slotMatchesGroupFilter = (slot: FlatSkeletonEntry): boolean => {
    if (selectedGroup === 'ALL') return true;
    const meta = (slot.meta || {}) as Record<string, any>;
    const pGroup =
      meta.groupTag ||
      findParticipantProfile(meta.assignedTo || slot.value, activeDirectory)?.groupTag;
    const aGroup =
      meta.assistantGroupTag ||
      findParticipantProfile(meta.assistantTo, activeDirectory)?.groupTag;
    return pGroup === selectedGroup || aGroup === selectedGroup;
  };

  const isSlotMine = (slot: FlatSkeletonEntry): boolean => {
    if (!myParticipantName) return false;
    const normMe = normalizePersonKey(myParticipantName);
    const meta = (slot.meta || {}) as Record<string, any>;
    return (
      normalizePersonKey(meta.assignedTo || slot.value) === normMe ||
      normalizePersonKey(meta.assistantTo) === normMe
    );
  };

  const handleUpdateAssistantConfig = (patch: Partial<WhatsAppAssistantConfig>) => {
    setAssistantConfig((prev) => {
      const next = { ...prev, ...patch };
      const serialized = JSON.stringify(next);
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(WHATSAPP_ASSISTANT_CONFIG_STORAGE_KEY, serialized);
        } catch {
          // ignore
        }
      }
      storage.storage.setItem(WHATSAPP_ASSISTANT_CONFIG_STORAGE_KEY, serialized).catch(() => undefined);
      return next;
    });
  };

  const handleQuickSaveParticipantPhone = (personNameOrId: string, rawPhone: string) => {
    const cleanTarget = personNameOrId.trim();
    if (!cleanTarget) return;
    const norm = normalizeWhatsAppPhone(rawPhone, assistantConfig.defaultCountryCode || '55');
    const existing = findParticipantProfile(cleanTarget, activeDirectory);
    let updated: ParticipantProfile[];
    if (existing) {
      updated = updateParticipantPhoneInDirectory(
        activeDirectory,
        existing.id,
        norm || rawPhone,
        assistantConfig.defaultCountryCode || '55'
      );
    } else {
      const created = ensureParticipantPrivilegeMatrix(
        {
          id: `p-wa-${Date.now().toString().slice(-5)}`,
          name: cleanTarget,
          groupTag: 'Grupo 1',
          capabilityTags: [],
          phone: norm || rawPhone.trim(),
          active: true,
        },
        activeDirectory.length
      );
      updated = [...activeDirectory, created];
    }
    handleUpdateParticipants(updated);
    setStatusBanner(
      norm
        ? `📱 WhatsApp de ${existing?.name || cleanTarget} salvo (${formatWhatsAppPhoneDisplay(norm)})!`
        : `📱 Contato de ${existing?.name || cleanTarget} atualizado!`
    );
  };

  const weeklyDispatchQueue = useMemo(() => {
    if (!currentSession) return [];
    return buildWeeklyWhatsAppDispatchQueue(currentSession, activeDirectory, assistantConfig);
  }, [currentSession, activeDirectory, assistantConfig]);

  const whatsappPreviewText = useMemo(() => {
    if (!currentSession) return '';
    switch (waMode) {
      case 'sherlock_dispatch':
        return formatSherlockBatchJson(weeklyDispatchQueue, currentSession, assistantConfig);
      case 'full_week':
        return formatWeeklyScheduleWhatsApp(currentSession);
      case 'group_filter':
        return formatGroupFilterWhatsApp(
          currentSession,
          waTargetGroup,
          activeDirectory,
          territoryRegistry
        );
      case 'individual_card': {
        const fallbackSlot =
          waTargetSlot ||
          activeInspectedSlotInfo?.slot ||
          currentSession.sections[0]?.slots[0];
        if (!fallbackSlot) return 'Selecione uma designação.';
        return formatIndividualCommitmentWhatsApp(
          fallbackSlot,
          currentSession,
          waTargetRole,
          assistantConfig
        );
      }
      case 'live_pocket':
        return formatLivePocketScheduleWhatsApp(currentSession, waStartTime);
      case 'territory_assignment': {
        const terr =
          consolidatedTerritorySectors[waTargetTerritoryIdx] || consolidatedTerritorySectors[0];
        if (!terr) return '';
        return formatTerritoryAssignmentWhatsApp(terr);
      }
    }
  }, [
    waMode,
    currentSession,
    waTargetGroup,
    waTargetSlot,
    waTargetRole,
    waStartTime,
    waTargetTerritoryIdx,
    activeDirectory,
    territoryRegistry,
    consolidatedTerritorySectors,
    activeInspectedSlotInfo,
    weeklyDispatchQueue,
    assistantConfig,
  ]);

  const waIndividualResolvedPhone = useMemo(() => {
    if (waMode !== 'individual_card' || !currentSession) return '';
    const slot =
      waTargetSlot || activeInspectedSlotInfo?.slot || currentSession.sections[0]?.slots[0];
    if (!slot) return '';
    const meta = (slot.meta || {}) as Record<string, any>;
    const recipient =
      waTargetRole === 'assistant' && meta.assistantTo
        ? String(meta.assistantTo)
        : String(meta.assignedTo || slot.value || '');
    return resolveParticipantPhone(
      recipient,
      activeDirectory,
      assistantConfig.defaultCountryCode || '55'
    );
  }, [waMode, currentSession, waTargetSlot, activeInspectedSlotInfo, waTargetRole, activeDirectory, assistantConfig.defaultCountryCode]);

  const handleCopyWhatsAppMessage = async (customText?: string, feedbackMsg = '✅ Copiado!') => {
    const txt = customText ?? whatsappPreviewText;
    if (!txt) return;
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(txt);
      setCopyFeedback(feedbackMsg);
      setTimeout(() => setCopyFeedback(null), 2200);
    }
  };

  const handleOpenWhatsAppExternal = (text: string, phone?: string) => {
    const url = buildWhatsAppUrl(text, phone, assistantConfig.defaultCountryCode || '55');
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    } else {
      Linking.openURL(url);
    }
  };

  const theme = {
    bg: globalTheme.colors.canvas,
    panelBg: globalTheme.colors.surface,
    border: globalTheme.colors.border,
    textPrimary: globalTheme.colors.inkPrimary,
    textSecondary: globalTheme.colors.inkSecondary,
    textMuted: globalTheme.colors.inkMuted,
    accent: globalTheme.colors.accent,
    btnBg: globalTheme.colors.surfaceMuted,
  };

  // Eligible candidates for the currently inspected slot
  const inspectedRequirement = useMemo(() => {
    if (!activeInspectedSlotInfo) return null;
    return inferSlotRequiredCapability(
      activeInspectedSlotInfo.slot.label,
      activeInspectedSlotInfo.sectionIdx,
      activeInspectedSlotInfo.slotIdxInSection
    );
  }, [activeInspectedSlotInfo]);

  const eligibleCandidatesForInspector = useMemo(() => {
    if (!inspectedRequirement || !showReassignList) return [];
    const capKey =
      showReassignList === 'primary'
        ? inspectedRequirement.primaryCapability
        : inspectedRequirement.partnerCapability;
    return activeDirectory.filter((p) => p.capabilities?.[capKey]);
  }, [activeDirectory, inspectedRequirement, showReassignList]);

  const inspectedTerritory =
    consolidatedTerritorySectors[selectedTerritoryIdx] || consolidatedTerritorySectors[0];

  return (
    <SekundoAppShell
      activeRoute="schedule-hub"
      title="Programação & Escalas"
      subtitle={
        isDriveBase && activeEvent?.config.driveSync
          ? `Google Drive (${getSpaceBadgeLabel(activeEvent.config.driveSync.spaceId)}${
              isReadOnlyDriveBase ? ' · Somente Leitura' : ''
            }) · ${activeEvent.config.name}`
          : `Local (Só PC) · ${activeEvent?.config.name || activeUnitName}`
      }
      eventId={eventId}
      onOpenPrivileges={() => setShowPrivilegeMatrixModal(true)}
      toastMessage={statusBanner}
      headerRight={
        <>
          <SekundoDriveTopBarActions
            activeEvent={activeEvent}
            onOpenDrive={handleShareScheduleLive}
            onStatusMessage={(msg) => setStatusBanner(msg)}
            onSynced={async (res) => {
              if (res.scheduleRegistry.length > 0) {
                setLocalScheduleRegistry(res.scheduleRegistry);
              }
              if (res.territoryRegistry.length > 0) {
                setTerritoryRegistry(res.territoryRegistry);
              }
              if (res.participants.length > 0) {
                setActiveDirectory(res.participants);
              }
              const combined = buildCombinedMultiEngineSkeleton({
                scheduleRegistry:
                  res.scheduleRegistry.length > 0 ? res.scheduleRegistry : activeScheduleRegistry,
                territoryRegistry:
                  res.territoryRegistry.length > 0 ? res.territoryRegistry : territoryRegistry,
              });
              await saveSkeleton(combined);
              await refreshEvents();
            }}
          />
          <SekundoButton
            testID="schedule-btn-whatsapp"
            size="sm"
            variant="secondary"
            icon="message"
            label="WhatsApp"
            onPress={() => {
              setWaMode('sherlock_dispatch');
              setShowWhatsAppModal(true);
            }}
          />
          <SekundoButton
            testID="schedule-btn-pdf"
            size="sm"
            variant="secondary"
            icon="printer"
            label={generatingPdf ? 'Gerando…' : 'PDF'}
            disabled={generatingPdf}
            onPress={() => setShowPdfOptionsModal(true)}
          />
          <SekundoOverflowMenu
            triggerLabel="Mais"
            menuTitle="Ações da Programação"
            actions={[
              {
                id: 'privileges',
                label: `Matriz de Privilégios (${activeDirectory.length})`,
                description: 'Gerenciar perfis, PINs e capacidades',
                icon: 'shield',
                section: 'Equipe & Auditoria',
                onPress: () => setShowPrivilegeMatrixModal(true),
              },
              {
                id: 'roster-swap',
                label: 'Banco de Reservas & Trocas',
                description: 'Ranking IFS e ledger de substituições',
                icon: 'swap',
                section: 'Equipe & Auditoria',
                onPress: () => router.push(`/roster-swap${eventId ? `?id=${encodeURIComponent(eventId)}` : ''}` as any),
              },
              {
                id: 'activity-log',
                label: `Log de Atividades (${activityLogEntries.length})`,
                description: 'Auditoria imutável de alterações',
                icon: 'fileText',
                section: 'Equipe & Auditoria',
                onPress: () => setShowActivityLogModal(true),
              },
              {
                id: 'import-file',
                label: 'Importar Arquivo (.csv / .xlsx / .kml)',
                icon: 'upload',
                section: 'Dados & Backup',
                onPress: handlePickLocalScheduleFile,
              },
              {
                id: 'paste-csv',
                label: 'Colar Programação ou CSV',
                icon: 'copy',
                section: 'Dados & Backup',
                onPress: () => setShowImportModal(true),
              },
              {
                id: 'export-hub',
                label: 'Exportar CSV da Programação',
                icon: 'download',
                section: 'Dados & Backup',
                onPress: () => handleExportCsvBackup('hub_csv'),
              },
              {
                id: 'export-omni',
                label: 'Baixar Backup CSV Geral',
                icon: 'download',
                section: 'Dados & Backup',
                onPress: () => handleExportCsvBackup('omni_csv'),
              },
              {
                id: 'sample-omni',
                label: 'Baixar Modelo CSV de Exemplo',
                icon: 'fileText',
                section: 'Dados & Backup',
                onPress: () => handleExportCsvBackup('sample_omni_csv'),
              },
              {
                id: 'save-local',
                label: 'Salvar Base no Sekundo',
                icon: 'check',
                section: 'Dados & Backup',
                onPress: () => handleSaveSeedToAppEvents(),
              },
              {
                id: 'open-pdf-forms',
                label: 'Formulários & Modelos PDF (6 Temas)',
                description: 'Quadro A3/A4/A5, 4-Up, AcroForm e Territórios',
                icon: 'printer',
                section: 'Documentos',
                onPress: () =>
                  router.push(`/pdf-forms${eventId ? `?id=${encodeURIComponent(eventId)}` : ''}` as any),
              },
              {
                id: 'open-studio-pdf',
                label: 'Abrir no Estúdio PDF (YAML ⇄ mm)',
                description: 'Editor visual em milímetros e Smart PDF',
                icon: 'studio',
                section: 'Documentos',
                onPress: () =>
                  router.push(`/studio${eventId ? `?id=${encodeURIComponent(eventId)}` : ''}` as any),
              },
              {
                id: 'share-google-drive',
                label: 'Google Drive (Privado)',
                description: 'Planilhas privadas por e-mail Google',
                icon: 'share',
                section: 'Compartilhar',
                onPress: handleShareScheduleLive,
              },
            ]}
          />
          {!isReadOnlyDriveBase && (
            <>
              <SekundoButton
                testID="schedule-btn-new-session"
                size="sm"
                variant="secondary"
                icon="plus"
                label="Nova Reunião"
                onPress={() => setShowAddSessionModal(true)}
              />
              <SekundoButton
                testID="schedule-btn-auto-assign"
                size="sm"
                variant="primary"
                icon="sparkles"
                label="Auto-Escalar"
                onPress={() => handleRunAutoAssign('current_week', true)}
              />
            </>
          )}
        </>
      }
    >
      {/* Clean Filter & Tab Bar */}
      <View
        style={[
          styles.cadSubRibbon,
          { backgroundColor: theme.panelBg, borderBottomColor: theme.border },
        ]}
      >
        <View style={[styles.compactRow, { justifyContent: 'space-between' }]}>
          <SekundoSegmentedTabs
            value={activeTab}
            onChange={(next) => setActiveTab(next)}
            options={[
              { id: 'schedule', label: 'Designações', icon: 'calendar', count: allSessions.length },
              { id: 'territories', label: 'Territórios', icon: 'map', count: consolidatedTerritorySectors.length },
            ]}
          />

          {activeTab === 'schedule' && (
            <SekundoSegmentedTabs
              value={sessionTrackFilter}
              onChange={(next) => {
                setSessionTrackFilter(next);
                setSelectedSessionIdx(0);
                setSelectedSlotKey('');
              }}
              options={[
                { id: 'all', label: 'Todas', count: allSessions.length },
                { id: 'midweek', label: 'Meio de Semana', count: midweekCount },
                { id: 'weekend', label: 'Fim de Semana', count: weekendCount },
              ]}
            />
          )}

          <View style={styles.compactRow}>
            <SekundoButton
              testID="schedule-hub-toggle-group-filter"
              size="sm"
              variant={ribbonFilterOpen === 'group' || selectedGroup !== 'ALL' ? 'primary' : 'secondary'}
              icon="users"
              label={selectedGroup === 'ALL' ? 'Grupo' : selectedGroup}
              onPress={() => setRibbonFilterOpen((prev) => (prev === 'group' ? 'none' : 'group'))}
            />
            <SekundoButton
              size="sm"
              variant={myParticipantName !== '' ? 'primary' : 'secondary'}
              icon="filter"
              label={myParticipantName ? myParticipantName : 'Meu nome'}
              onPress={() => setShowParticipantPicker(true)}
            />
            {activeTab === 'schedule' && sessions.length > 0 && (
              <SekundoButton
                testID="schedule-hub-toggle-week-filter"
                size="sm"
                variant={ribbonFilterOpen === 'week' ? 'primary' : 'secondary'}
                icon="calendar"
                label={`Semana ${selectedSessionIdx + 1}/${sessions.length}`}
                onPress={() => setRibbonFilterOpen((prev) => (prev === 'week' ? 'none' : 'week'))}
              />
            )}
          </View>
        </View>
      </View>

      {ribbonFilterOpen !== 'none' && (
        <View style={{ paddingHorizontal: 14, paddingVertical: 10, backgroundColor: theme.panelBg, borderBottomWidth: 1, borderBottomColor: theme.border }}>
          {ribbonFilterOpen === 'group' ? (
            <SearchableVerticalFilter
              key="group-filter"
              label="Filtrar Grupo Operacional"
              testID="schedule-hub-group-vertical-filter"
              defaultExpanded
              placeholder="Digite o grupo ou toque para listar todos…"
              selectedId={selectedGroup}
              clearValueId="ALL"
              onSelect={(id) => {
                setSelectedGroup(id || 'ALL');
                setRibbonFilterOpen('none');
              }}
              options={[
                { id: 'ALL', label: 'Todos os Grupos', pinned: true, keywords: ['todos', 'all'] },
                ...operationalGroups.map((grp) => ({
                  id: grp,
                  label: grp,
                  keywords: [grp, grp.replace('Grupo ', 'G')],
                })),
              ]}
            />
          ) : (
            <SearchableVerticalFilter
              key="week-filter"
              label="Selecionar Semana"
              testID="schedule-hub-week-vertical-filter"
              defaultExpanded
              placeholder="Digite o número ou data da semana…"
              selectedId={String(selectedSessionIdx)}
              allowClear={false}
              onSelect={(id) => {
                const idx = Number(id);
                if (Number.isFinite(idx)) {
                  setSelectedSessionIdx(idx);
                  setSelectedSlotKey('');
                }
                setRibbonFilterOpen('none');
              }}
              options={sessions.map((sess, idx) => {
                const slotCount = sess.sections.reduce((acc, sec) => acc + sec.slots.length, 0);
                return {
                  id: String(idx),
                  label: `Semana S${idx + 1} — ${sess.label}`,
                  badge: `${slotCount} itens`,
                  keywords: [`s${idx + 1}`, sess.label, sess.key],
                };
              })}
            />
          )}
        </View>
      )}

      {/* ================================================================= */}
      {/* MAIN MASTER-DETAIL WORKSPACE                                      */}
      {/* ================================================================= */}
      {activeTab === 'schedule' && currentSession ? (
        <View
          style={[
            styles.cadWorkspaceSplit,
            { flexDirection: isDesktop ? 'row' : 'column' },
          ]}
        >
          {/* LEFT PANEL: LEGIBLE DESIGNATION CARDS */}
          <ScrollView
            style={[
              styles.cadMatrixPanel,
              {
                backgroundColor: theme.panelBg,
                borderColor: theme.border,
                flex: isDesktop ? 1.25 : 1,
              },
            ]}
            contentContainerStyle={{ gap: 10, paddingBottom: 16 }}
          >
            {/* Session Coordination Strip */}
            <View style={styles.sessionCoordStrip}>
              <Text style={[styles.sessionCoordTitle, { color: theme.textPrimary }]} numberOfLines={1}>
                {currentSession.label.split('|')[0]?.trim() || currentSession.label}
              </Text>
              <View style={styles.coordPillsRow}>
                <SekundoBadge label={`Coord: ${currentSession.chairPerson || '—'}`} icon="shield" tone="accent" />
                <SekundoBadge label={`Abertura: ${currentSession.openingPrayer || '—'}`} tone="neutral" />
                <SekundoBadge label={`Encerramento: ${currentSession.closingPrayer || '—'}`} tone="neutral" />
              </View>
            </View>

            {/* Designation Cards — Full Legible Titles (Zero Mid-Word Truncation) */}
            <View style={styles.slotButtonsGrid}>
              {currentSessionSlotsFlat
                .filter((item) => slotMatchesGroupFilter(item.slot))
                .map((item) => {
                  const isSelected = activeInspectedSlotInfo?.slot.key === item.slot.key;
                  const meta = (item.slot.meta || {}) as Record<string, any>;
                  const primary = meta.assignedTo || item.slot.value || '—';
                  const assistant = meta.assistantTo;
                  const readiness: ReadinessState =
                    (meta.readinessState as ReadinessState) ||
                    (meta.confirmed ? 'ready' : 'pending');
                  const mine = isSlotMine(item.slot);
                  const cleanTitle = item.slot.label.replace(/^\d+\.\s*/, '');

                  return (
                    <Pressable
                      key={item.slot.key}
                      onPress={() => {
                        setSelectedSlotKey(item.slot.key);
                        setShowReassignList(null);
                      }}
                      style={[
                        styles.cadSlotButton,
                        {
                          width: isDesktop ? '48.8%' : '100%',
                          backgroundColor: isSelected
                            ? globalTheme.colors.rowSelected
                            : globalTheme.colors.surfaceMuted,
                          borderColor: isSelected
                            ? globalTheme.colors.accent
                            : mine
                            ? globalTheme.colors.amber
                            : globalTheme.colors.border,
                        },
                      ]}
                      accessibilityLabel={`${item.buttonNumber} ${item.slot.label}`}
                    >
                      <View style={styles.cadSlotBtnHeader}>
                        <Text style={[styles.cadSlotBtnNumber, { color: globalTheme.colors.accent }]}>
                          #{item.buttonNumber}
                        </Text>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                          <Text style={[styles.cadSlotBtnDuration, { color: globalTheme.colors.inkMuted }]}>
                            {meta.durationMinutes || 5} min
                          </Text>
                          {readiness === 'ready' ? (
                            <SekundoIcon name="check" size={12} color={globalTheme.colors.emerald} />
                          ) : null}
                        </View>
                      </View>
                      <Text
                        style={[styles.cadSlotBtnTitle, { color: globalTheme.colors.inkPrimary }]}
                        numberOfLines={2}
                      >
                        {cleanTitle}
                      </Text>
                      <Text
                        style={[styles.cadSlotBtnAssignee, { color: globalTheme.colors.inkSecondary }]}
                        numberOfLines={1}
                      >
                        {primary}
                        {assistant ? ` · ${assistant}` : ''}
                      </Text>
                    </Pressable>
                  );
                })}
            </View>
          </ScrollView>

          {/* RIGHT PANEL: STRUCTURED TECHNICAL INSPECTOR */}
          <ScrollView
            style={[
              styles.cadInspectorPanel,
              {
                backgroundColor: theme.panelBg,
                borderColor: theme.border,
                flex: isDesktop ? 0.95 : undefined,
              },
            ]}
            contentContainerStyle={{ gap: 12, paddingBottom: 16 }}
          >
            {activeInspectedSlotInfo ? (
              (() => {
                const { slot, buttonNumber } = activeInspectedSlotInfo;
                const meta = (slot.meta || {}) as Record<string, any>;
                const primary = meta.assignedTo || slot.value || 'A designar';
                const assistant = meta.assistantTo as string | undefined;
                const durMin = meta.durationMinutes || 5;
                const readiness: ReadinessState =
                  (meta.readinessState as ReadinessState) ||
                  (meta.confirmed ? 'ready' : 'pending');
                const primaryGroup =
                  meta.groupTag ||
                  findParticipantProfile(primary, activeDirectory)?.groupTag ||
                  'Grupo 1';
                const assistantGroup =
                  meta.assistantGroupTag ||
                  findParticipantProfile(assistant, activeDirectory)?.groupTag;
                const primaryPhoneE164 = resolveParticipantPhone(
                  primary,
                  activeDirectory,
                  assistantConfig.defaultCountryCode || '55'
                );
                const assistantPhoneE164 = resolveParticipantPhone(
                  assistant,
                  activeDirectory,
                  assistantConfig.defaultCountryCode || '55'
                );
                const primaryDraftKey = `insp_p_${primary}`;
                const assistantDraftKey = `insp_a_${assistant || ''}`;
                const allCols = getEffectiveCapabilityColumns(activeDirectory);
                const capMeta = allCols.find(
                  (c) => c.key === inspectedRequirement?.primaryCapability
                );
                const readinessLabel =
                  readiness === 'ready'
                    ? 'Pronto'
                    : readiness === 'preparing'
                    ? 'Preparando'
                    : 'Recebido';

                return (
                  <View style={styles.inspectorContent}>
                    <View
                      style={[
                        styles.inspectorBanner,
                        {
                          backgroundColor: globalTheme.colors.surfaceMuted,
                          borderColor: globalTheme.colors.border,
                          borderWidth: 1,
                        },
                      ]}
                    >
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={[styles.inspectorBannerText, { color: globalTheme.colors.inkPrimary }]}>
                          #{buttonNumber} · {slot.label}
                        </Text>
                      </View>
                      <SekundoBadge label={`${durMin} min`} icon="clock" tone="accent" />
                    </View>

                    {capMeta && (
                      <SekundoBadge
                        label={`${capMeta.shortLabel} — ${capMeta.fullLabel}`}
                        icon="shield"
                        tone="neutral"
                      />
                    )}

                    {/* Assignees Boxes with 1-Click Reassignment & Saved WhatsApp Number */}
                    <View style={styles.inspectorAssigneesRow}>
                      <View style={styles.inspectorPersonBox}>
                        <View style={styles.inspectorPersonFooter}>
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={{ fontSize: 11, color: globalTheme.colors.inkMuted, fontWeight: '600' }}>
                              Titular
                            </Text>
                            <Text style={styles.inspectorPersonName} numberOfLines={1}>
                              {primary}
                            </Text>
                          </View>
                          <SekundoBadge label={primaryGroup} tone="neutral" />
                          {!isReadOnlyDriveBase && (
                            <SekundoButton
                              size="sm"
                              variant="secondary"
                              icon="swap"
                              label="Trocar"
                              onPress={() =>
                                setShowReassignList((prev) =>
                                  prev === 'primary' ? null : 'primary'
                                )
                              }
                            />
                          )}
                        </View>
                        {/* Saved WhatsApp or Quick Inline Register */}
                        {primaryPhoneE164 ? (
                          <View style={styles.inlinePhoneBar}>
                            <Text style={styles.inlinePhoneBadge}>
                              📱 {formatWhatsAppPhoneDisplay(primaryPhoneE164)}
                            </Text>
                            <Pressable
                              onPress={() => {
                                const msg = formatIndividualCommitmentWhatsApp(
                                  slot,
                                  currentSession,
                                  'primary',
                                  assistantConfig
                                );
                                handleOpenWhatsAppExternal(msg, primaryPhoneE164);
                              }}
                              style={styles.quickWaSendPill}
                            >
                              <Text style={styles.quickWaSendPillText}>
                                📲 Enviar ({assistantConfig.assistantName?.trim() || 'Sekundo'})
                              </Text>
                            </Pressable>
                          </View>
                        ) : !isReadOnlyDriveBase && primary !== 'A designar' ? (
                          <View style={styles.inlinePhoneBar}>
                            <TextInput
                              value={inlinePhoneDrafts[primaryDraftKey] ?? ''}
                              onChangeText={(txt) =>
                                setInlinePhoneDrafts((prev) => ({
                                  ...prev,
                                  [primaryDraftKey]: txt,
                                }))
                              }
                              placeholder="📱 WhatsApp (DDD+Nº)..."
                              placeholderTextColor="#64748B"
                              keyboardType="phone-pad"
                              style={styles.inlinePhoneInput}
                            />
                            <Pressable
                              onPress={() => {
                                const val = inlinePhoneDrafts[primaryDraftKey] || '';
                                if (val.trim()) {
                                  handleQuickSaveParticipantPhone(primary, val);
                                  setInlinePhoneDrafts((prev) => ({
                                    ...prev,
                                    [primaryDraftKey]: '',
                                  }));
                                }
                              }}
                              style={styles.quickSavePhoneBtn}
                            >
                              <Text style={styles.quickSavePhoneBtnText}>Salvar</Text>
                            </Pressable>
                          </View>
                        ) : null}
                      </View>

                      {(assistant || inspectedRequirement?.requiresPartner) && (
                        <View style={styles.inspectorPersonBox}>
                          <View style={styles.inspectorPersonFooter}>
                            <View style={{ flex: 1, minWidth: 0 }}>
                              <Text style={{ fontSize: 11, color: globalTheme.colors.inkMuted, fontWeight: '600' }}>
                                Par / Apoio
                              </Text>
                              <Text style={styles.inspectorPersonName} numberOfLines={1}>
                                {assistant || 'A definir'}
                              </Text>
                            </View>
                            {assistantGroup && <SekundoBadge label={assistantGroup} tone="neutral" />}
                            {!isReadOnlyDriveBase && (
                              <SekundoButton
                                size="sm"
                                variant="secondary"
                                icon="swap"
                                label="Trocar"
                                onPress={() =>
                                  setShowReassignList((prev) =>
                                    prev === 'assistant' ? null : 'assistant'
                                  )
                                }
                              />
                            )}
                          </View>
                          {assistant && assistantPhoneE164 ? (
                            <View style={styles.inlinePhoneBar}>
                              <Text style={styles.inlinePhoneBadge}>
                                📱 {formatWhatsAppPhoneDisplay(assistantPhoneE164)}
                              </Text>
                              <Pressable
                                onPress={() => {
                                  const msg = formatIndividualCommitmentWhatsApp(
                                    slot,
                                    currentSession,
                                    'assistant',
                                    assistantConfig
                                  );
                                  handleOpenWhatsAppExternal(msg, assistantPhoneE164);
                                }}
                                style={styles.quickWaSendPill}
                              >
                                <Text style={styles.quickWaSendPillText}>
                                  📲 Enviar ({assistantConfig.assistantName})
                                </Text>
                              </Pressable>
                            </View>
                          ) : assistant && !isReadOnlyDriveBase ? (
                            <View style={styles.inlinePhoneBar}>
                              <TextInput
                                value={inlinePhoneDrafts[assistantDraftKey] ?? ''}
                                onChangeText={(txt) =>
                                  setInlinePhoneDrafts((prev) => ({
                                    ...prev,
                                    [assistantDraftKey]: txt,
                                  }))
                                }
                                placeholder="📱 WhatsApp do Par..."
                                placeholderTextColor="#64748B"
                                keyboardType="phone-pad"
                                style={styles.inlinePhoneInput}
                              />
                              <Pressable
                                onPress={() => {
                                  const val = inlinePhoneDrafts[assistantDraftKey] || '';
                                  if (val.trim()) {
                                    handleQuickSaveParticipantPhone(assistant, val);
                                    setInlinePhoneDrafts((prev) => ({
                                      ...prev,
                                      [assistantDraftKey]: '',
                                    }));
                                  }
                                }}
                                style={styles.quickSavePhoneBtn}
                              >
                                <Text style={styles.quickSavePhoneBtnText}>Salvar</Text>
                              </Pressable>
                            </View>
                          ) : null}
                        </View>
                      )}
                    </View>

                    {/* Searchable Vertical Candidate Picker */}
                    {showReassignList && (
                      <View style={styles.reassignPickerStrip}>
                        <SearchableVerticalFilter
                          label={
                            showReassignList === 'assistant'
                              ? 'Trocar Par / Ajudante'
                              : 'Substituir Participante'
                          }
                          testID="schedule-hub-reassign-filter"
                          defaultExpanded
                          placeholder="Digite nome, grupo ou carga do candidato…"
                          allowClear={false}
                          onSelect={(id) => {
                            const picked = eligibleCandidatesForInspector.find((c) => c.id === id);
                            if (picked) {
                              handleManualReassignSlot(slot, showReassignList, picked);
                            }
                          }}
                          options={eligibleCandidatesForInspector.map((cand) => ({
                            id: cand.id,
                            label: cand.name,
                            subtitle: cand.groupTag || 'Geral',
                            badge: `${cand.assignmentCount ?? 0}x`,
                            keywords: [cand.name, cand.groupTag || ''],
                          }))}
                        />
                      </View>
                    )}

                    {/* Clean Labeled Inspector Actions (Zero Mystery Colored Squares) */}
                    <View style={{ gap: 8, marginTop: 4 }}>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: globalTheme.colors.inkSecondary }}>
                        Ações desta designação
                      </Text>
                      <View style={styles.inspectorActionsGrid}>
                        <SekundoButton
                          size="sm"
                          variant={readiness === 'ready' ? 'success' : 'primary'}
                          icon={readiness === 'ready' ? 'check' : 'sparkles'}
                          label={`Status: ${readinessLabel}`}
                          onPress={() => handleCycleReadiness(slot)}
                        />
                        <SekundoButton
                          size="sm"
                          variant="secondary"
                          icon="message"
                          label="Enviar WhatsApp"
                          onPress={() => {
                            setWaTargetSlot(slot);
                            setWaTargetRole('primary');
                            setWaMode('individual_card');
                            setShowWhatsAppModal(true);
                          }}
                        />
                        {assistant && (
                          <SekundoButton
                            size="sm"
                            variant="secondary"
                            icon="users"
                            label="Combinar com Par"
                            onPress={() => {
                              const dateLabel =
                                currentSession.label.split('|')[0]?.trim() ||
                                currentSession.label;
                              const msg = formatPartnerSyncWhatsAppMessage(
                                slot,
                                dateLabel,
                                myParticipantName || primary
                              );
                              handleOpenWhatsAppExternal(msg, assistantPhoneE164 || undefined);
                            }}
                          />
                        )}
                        <SekundoButton
                          size="sm"
                          variant="secondary"
                          icon="clock"
                          label={`Ensaiar (${durMin}m)`}
                          onPress={() => startRehearsal(slot)}
                        />
                        <SekundoButton
                          size="sm"
                          variant="secondary"
                          icon="calendar"
                          label="Calendário .ics"
                          onPress={() => handleDownloadICS(slot)}
                        />
                        <SekundoButton
                          size="sm"
                          variant="secondary"
                          icon="printer"
                          label="Imprimir PDF"
                          onPress={() => setShowPdfOptionsModal(true)}
                        />
                      </View>
                    </View>

                    {/* Active Rehearsal Timer inside Inspector if running */}
                    {rehearsalSlot && (
                      <View style={styles.inlineRehearsalBox}>
                        <SekundoIcon name="clock" size={15} color={globalTheme.colors.accent} />
                        <Text style={[styles.inlineRehearsalLabel, { fontVariant: ['tabular-nums'] }]}>
                          {formatTimerMMSS(rehearsalRemainingSec)}
                        </Text>
                        <SekundoButton
                          size="sm"
                          variant="secondary"
                          icon={rehearsalRunning ? 'pause' : 'play'}
                          label={rehearsalRunning ? 'Pausar' : 'Retomar'}
                          onPress={() => setRehearsalRunning((r) => !r)}
                        />
                        <SekundoButton
                          size="sm"
                          variant="ghost"
                          icon="close"
                          label="Fechar"
                          accessibilityLabel="Encerrar Ensaio"
                          onPress={() => {
                            setRehearsalRunning(false);
                            setRehearsalSlot(null);
                          }}
                        />
                      </View>
                    )}
                  </View>
                );
              })()
            ) : (
              <Text style={{ color: theme.textMuted, padding: 12 }}>
                Selecione uma designação na lista ao lado para inspecionar e editar.
              </Text>
            )}
          </ScrollView>
        </View>
      ) : (
        /* ================================================================= */
        /* TAB 2: AUTOCAD TERRITORY MATRIX + TERRITORY INSPECTOR             */
        /* ================================================================= */
        <View
          style={[
            styles.cadWorkspaceSplit,
            { flexDirection: isDesktop ? 'row' : 'column' },
          ]}
        >
          <View
            style={[
              styles.cadMatrixPanel,
              {
                backgroundColor: theme.panelBg,
                borderColor: theme.border,
                flex: isDesktop ? 1.1 : undefined,
              },
            ]}
          >
            <View style={styles.sessionCoordStrip}>
              <Text style={[styles.sessionCoordTitle, { color: theme.textPrimary }]}>
                🗺️ {consolidatedTerritorySectors.length} Setores
              </Text>
              <View style={{ minWidth: 190, flex: 1, maxWidth: 260 }}>
                <SearchableVerticalFilter
                  label="Ciclo Operacional"
                  testID="schedule-hub-cycle-year-filter"
                  placeholder="🔍 Filtrar ciclo..."
                  selectedId={s13ServiceYear}
                  clearValueId="all"
                  onSelect={(id) => setS13ServiceYear((id || 'all') as '2027' | '2026' | 'all')}
                  options={[
                    { id: 'all', label: '🌐 Todos os Ciclos', pinned: true, keywords: ['todos', 'all', 'ciclo'] },
                    { id: '2027', label: 'Ciclo 2027', keywords: ['2027', 'ciclo'] },
                    { id: '2026', label: 'Ciclo 2026', keywords: ['2026', 'ciclo'] },
                  ]}
                  emptyMessage="Nenhum ciclo encontrado."
                />
              </View>
            </View>

            <View style={{ marginBottom: 8 }}>
              <SearchableVerticalFilter
                label="Filtrar / Ir para Território"
                testID="schedule-hub-territory-sector-filter"
                placeholder="🔍 Digite nº do território, bairro ou dirigente..."
                selectedId={String(selectedTerritoryIdx)}
                allowClear={false}
                onSelect={(id) => {
                  const idx = Number(id);
                  if (Number.isFinite(idx) && idx >= 0 && idx < consolidatedTerritorySectors.length) {
                    setSelectedTerritoryIdx(idx);
                  }
                }}
                options={consolidatedTerritorySectors.map((t, idx) => {
                  const tMeta = (t.meta || {}) as Record<string, any>;
                  const code = String(tMeta.territoryNumber || tMeta.territory_number || t.key);
                  const history = (tMeta.assignmentHistory || []) as Array<{
                    assignedTo: string;
                    completedAt?: string;
                  }>;
                  const latest = history[history.length - 1];
                  const isOpen = Boolean(latest && !latest.completedAt);
                  const loc = String(tMeta.locality || t.label || '');
                  return {
                    id: String(idx),
                    label: `[${code}] ${loc}`,
                    subtitle: `Dirigente: ${latest?.assignedTo || 'Livre'}`,
                    badge: isOpen ? 'Em campo' : 'Livre',
                    dotColor: isOpen ? '#10B981' : '#3B82F6',
                    keywords: [code, loc, latest?.assignedTo || ''],
                  };
                })}
              />
            </View>

            <View style={styles.slotButtonsGrid}>
              {consolidatedTerritorySectors.map((t, idx) => {
                const tMeta = (t.meta || {}) as Record<string, any>;
                const code = tMeta.territoryNumber || tMeta.territory_number || t.key;
                const history = (tMeta.assignmentHistory || []) as Array<{
                  assignedTo: string;
                  completedAt?: string;
                }>;
                const latest = history[history.length - 1];
                const isOpen = Boolean(latest && !latest.completedAt);
                const isSelected = idx === selectedTerritoryIdx;

                return (
                  <Pressable
                    key={t.key}
                    onPress={() => setSelectedTerritoryIdx(idx)}
                    style={[
                      styles.cadSlotButton,
                      !isDesktop && {
                        width: '23%',
                        minWidth: 72,
                        paddingHorizontal: 4,
                        paddingVertical: 3,
                      },
                      {
                        borderLeftColor: isOpen ? '#10B981' : '#3B82F6',
                        backgroundColor: isSelected ? '#064E3B' : '#0B1120',
                        borderColor: isSelected ? '#34D399' : '#1E293B',
                      },
                    ]}
                  >
                    <View style={styles.cadSlotBtnHeader}>
                      <Text style={styles.cadSlotBtnNumber}>[{code}]</Text>
                      <Text style={styles.cadSlotBtnDuration}>
                        {isOpen ? '🟢' : '✅'}
                      </Text>
                    </View>
                    <Text style={styles.cadSlotBtnTitle} numberOfLines={1}>
                      {tMeta.locality || t.label}
                    </Text>
                    <Text style={styles.cadSlotBtnAssignee} numberOfLines={1}>
                      {latest?.assignedTo || 'Livre'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Territory Inspector Panel */}
          <View
            style={[
              styles.cadInspectorPanel,
              {
                backgroundColor: theme.panelBg,
                borderColor: theme.border,
                flex: isDesktop ? 1 : undefined,
              },
            ]}
          >
            {inspectedTerritory &&
              (() => {
                const tMeta = (inspectedTerritory.meta || {}) as Record<string, any>;
                const code = tMeta.territoryNumber || inspectedTerritory.key;
                const history = (tMeta.assignmentHistory || []) as Array<{
                  assignedTo: string;
                  assignedAt: string;
                  completedAt?: string;
                  serviceYear?: number;
                }>;
                return (
                  <View style={styles.inspectorContent}>
                    <View
                      style={[
                        styles.inspectorBanner,
                        { backgroundColor: '#065F46' },
                      ]}
                    >
                      <Text style={styles.inspectorBannerText}>
                        🔍 [{code}] {tMeta.locality || inspectedTerritory.label}
                      </Text>
                      <Text style={styles.inspectorBannerTime}>
                        {history.length}x
                      </Text>
                    </View>

                    <View style={styles.cyclesCompactGrid}>
                      {history.map((cyc, cIdx) => (
                        <View key={cIdx} style={styles.cycleCompactCard}>
                          <Text style={styles.cycleCompactYear}>
                            {cyc.serviceYear || 2026}
                          </Text>
                          <Text style={styles.cycleCompactWho} numberOfLines={1}>
                            👤 {cyc.assignedTo}
                          </Text>
                          <Text style={styles.cycleCompactDates}>
                            {cyc.assignedAt} → {cyc.completedAt || 'Campo'}
                          </Text>
                        </View>
                      ))}
                    </View>

                    <View style={styles.inspectorActionsGrid}>
                      <SekundoButton
                        size="sm"
                        variant="success"
                        icon="message"
                        label="WhatsApp"
                        accessibilityLabel="Enviar Cartão WhatsApp"
                        onPress={() => {
                          setWaTargetTerritoryIdx(selectedTerritoryIdx);
                          setWaMode('territory_assignment');
                          setShowWhatsAppModal(true);
                        }}
                      />

                      <SekundoButton
                        size="sm"
                        variant="primary"
                        icon="printer"
                        label="PDF"
                        accessibilityLabel="Escolher Modelo PDF de Territórios"
                        onPress={() => setShowPdfOptionsModal(true)}
                      />
                    </View>
                  </View>
                );
              })()}
          </View>
        </View>
      )}

      {/* ================================================================= */}
      {/* MODAL: NOVA REUNIÃO (MEIO DE SEMANA / FIM DE SEMANA)              */}
      {/* ================================================================= */}
      <Modal visible={showAddSessionModal} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { maxWidth: 620, maxHeight: '90%' }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>📅 Nova Reunião (Meio de Semana / Fim de Semana)</Text>
              <Pressable onPress={() => setShowAddSessionModal(false)}>
                <Text style={{ color: theme.textSecondary, fontSize: 18, fontWeight: '700', paddingHorizontal: 6 }}>✕</Text>
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 12 }}>
              <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                Escolha o tipo de reunião semanal para adicionar à base ativa (ou cole o texto exportado do PDF de Fim de Semana/Meio de Semana).
              </Text>
              <SekundoSegmentedTabs
                value={newSessionTrack}
                onChange={(track) => {
                  setNewSessionTrack(track);
                  setNewSessionTime(track === 'weekend' ? '10:00' : '20:00');
                }}
                options={[
                  { id: 'weekend', label: '🏛️ Fim de Semana (Presidente + Leitor)' },
                  { id: 'midweek', label: '📋 Meio de Semana (Completa)' },
                ]}
              />

              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                <View style={{ flex: 1, minWidth: 150, gap: 4 }}>
                  <Text style={{ color: theme.textSecondary, fontSize: 11, fontWeight: '700' }}>
                    DATA INICIAL (AAAA-MM-DD)
                  </Text>
                  <TextInput
                    value={newSessionDate}
                    onChangeText={setNewSessionDate}
                    placeholder="2027-02-07"
                    placeholderTextColor="#64748B"
                    style={{
                      backgroundColor: '#0F172A',
                      color: '#F8FAFC',
                      borderWidth: 1,
                      borderColor: '#334155',
                      borderRadius: 8,
                      paddingHorizontal: 10,
                      paddingVertical: 8,
                      fontSize: 13,
                    }}
                  />
                </View>
                <View style={{ width: 90, gap: 4 }}>
                  <Text style={{ color: theme.textSecondary, fontSize: 11, fontWeight: '700' }}>
                    HORÁRIO
                  </Text>
                  <TextInput
                    value={newSessionTime}
                    onChangeText={setNewSessionTime}
                    placeholder="10:00"
                    placeholderTextColor="#64748B"
                    style={{
                      backgroundColor: '#0F172A',
                      color: '#F8FAFC',
                      borderWidth: 1,
                      borderColor: '#334155',
                      borderRadius: 8,
                      paddingHorizontal: 10,
                      paddingVertical: 8,
                      fontSize: 13,
                    }}
                  />
                </View>
                <View style={{ width: 140, gap: 4 }}>
                  <Text style={{ color: theme.textSecondary, fontSize: 11, fontWeight: '700' }}>
                    SEMANAS
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {[1, 4, 8].map((n) => (
                      <Pressable
                        key={n}
                        onPress={() => setNewSessionWeeksCount(n)}
                        style={[
                          styles.microChip,
                          newSessionWeeksCount === n && {
                            backgroundColor: '#2563EB',
                            borderColor: '#60A5FA',
                          },
                        ]}
                      >
                        <Text style={styles.microChipText}>{n}x</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              </View>

              {newSessionTrack === 'weekend' && (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  <Pressable
                    onPress={() => setNewSessionIncludeSpeaker((v) => !v)}
                    style={[
                      styles.microChip,
                      newSessionIncludeSpeaker && { backgroundColor: '#1D4ED8', borderColor: '#60A5FA' },
                    ]}
                  >
                    <Text style={styles.microChipText}>
                      {newSessionIncludeSpeaker ? '✓ ' : '+ '}Slot Discurso Público (Orador)
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setNewSessionIncludeConductor((v) => !v)}
                    style={[
                      styles.microChip,
                      newSessionIncludeConductor && { backgroundColor: '#1D4ED8', borderColor: '#60A5FA' },
                    ]}
                  >
                    <Text style={styles.microChipText}>
                      {newSessionIncludeConductor ? '✓ ' : '+ '}Slot Condutor de A Sentinela
                    </Text>
                  </Pressable>
                </View>
              )}

              <Pressable
                onPress={() => setNewSessionAutoAssign((v) => !v)}
                style={[
                  styles.microChip,
                  { alignSelf: 'flex-start' },
                  newSessionAutoAssign && { backgroundColor: '#047857', borderColor: '#34D399' },
                ]}
              >
                <Text style={styles.microChipText}>
                  {newSessionAutoAssign ? '✓ ' : ''}Auto-Escalar automaticamente usando Matriz de Privilégios (FIFO)
                </Text>
              </Pressable>

              <View style={{ gap: 4 }}>
                <Text style={{ color: theme.textSecondary, fontSize: 11, fontWeight: '700' }}>
                  OU COLE TEXTO DE FIM DE SEMANA / PDF (OPCIONAL)
                </Text>
                <TextInput
                  multiline
                  numberOfLines={4}
                  value={newSessionRawPaste}
                  onChangeText={setNewSessionRawPaste}
                  placeholder="Ex.: 6 de dezembro de 2026 | 10:00&#10;Presidente ...&#10;Leitor de A Sentinela ..."
                  placeholderTextColor="#64748B"
                  style={{
                    backgroundColor: '#0F172A',
                    color: '#F8FAFC',
                    borderWidth: 1,
                    borderColor: '#334155',
                    borderRadius: 8,
                    padding: 10,
                    minHeight: 84,
                    fontSize: 12,
                    textAlignVertical: 'top',
                  }}
                />
              </View>

              <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
                <SekundoButton
                  size="sm"
                  variant="secondary"
                  label="Cancelar"
                  onPress={() => setShowAddSessionModal(false)}
                />
                <SekundoButton
                  testID="schedule-btn-confirm-new-session"
                  size="sm"
                  variant="primary"
                  icon="plus"
                  label={newSessionRawPaste.trim() ? 'Importar Sessões' : `Criar ${newSessionWeeksCount} Semana(s)`}
                  onPress={handleCreateOrAppendSessions}
                />
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ================================================================= */}
      {/* MODAL: CLEAN-ROOM PRIVILEGE MATRIX & FAIR ROTATION                */}
      {/* ================================================================= */}
      <PrivilegeMatrixModal
        visible={showPrivilegeMatrixModal}
        onClose={() => setShowPrivilegeMatrixModal(false)}
        participants={activeDirectory}
        onChangeParticipants={handleUpdateParticipants}
        onAutoAssignCurrentWeek={(strict) => handleRunAutoAssign('current_week', strict)}
        onAutoAssignAllWeeks={(strict) => handleRunAutoAssign('all_weeks', strict)}
        lastAutoAssignSummaryText={lastAutoAssignSummaryText}
      />

      <ActivityLogModal
        visible={showActivityLogModal}
        onClose={() => setShowActivityLogModal(false)}
        eventName={activeUnitName}
        entries={activityLogEntries}
        onlinePeers={[]}
        onExportLogRecorded={() => {
          recordPersistedActivityEvent({
            eventId: eventId || 'global',
            actorId: 'admin-local',
            actorName: myParticipantName || 'Coordenador Admin',
            actorGroup: 'Administração',
            actorRole: 'ADMIN_SEAL',
            actionType: 'CSV_EXPORTED',
            targetSheet: 'GERAL',
            summary: 'Exportou o Log de Atividades em CSV.',
          })
            .then(({ updatedLog }) => setActivityLogEntries(updatedLog))
            .catch(() => undefined);
        }}
      />

      {/* ================================================================= */}
      {/* MODAL: WHATSAPP EXPORT STUDIO & SHERLOCK DIRECT DISPATCH          */}
      {/* ================================================================= */}
      <Modal visible={showWhatsAppModal} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { maxWidth: 760, maxHeight: '90%' }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                📲 Central WhatsApp & Assistente {assistantConfig.assistantName || 'Sekundo'}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Pressable
                  onPress={() => setShowAssistantSettings((prev) => !prev)}
                  style={[
                    styles.microChip,
                    showAssistantSettings && { backgroundColor: '#1D4ED8', borderColor: '#60A5FA' },
                  ]}
                >
                  <Text style={styles.microChipText}>⚙️ Assistente</Text>
                </Pressable>
                <Pressable onPress={() => setShowWhatsAppModal(false)}>
                  <Text style={{ color: '#94A3B8', fontSize: 13, fontWeight: '800' }}>✕ Fechar</Text>
                </Pressable>
              </View>
            </View>

            {/* Collapsible Assistant Persona Config (100% local & customizable) */}
            {showAssistantSettings && (
              <View style={styles.sherlockConfigBox}>
                <View style={styles.compactRow}>
                  <View style={{ flex: 1, minWidth: 140 }}>
                    <Text style={styles.sherlockMiniLbl}>NOME DO ASSISTENTE</Text>
                    <TextInput
                      testID="sherlock-assistant-name-input"
                      value={assistantConfig.assistantName}
                      onChangeText={(assistantName) =>
                        handleUpdateAssistantConfig({ assistantName })
                      }
                      placeholder="Sekundo"
                      placeholderTextColor="#64748B"
                      style={styles.searchInput}
                    />
                  </View>
                  <View style={{ flex: 1, minWidth: 140 }}>
                    <Text style={styles.sherlockMiniLbl}>RESPONSÁVEL (OPCIONAL)</Text>
                    <TextInput
                      testID="sherlock-owner-name-input"
                      value={assistantConfig.ownerName}
                      onChangeText={(ownerName) => handleUpdateAssistantConfig({ ownerName })}
                      placeholder="Opcional (ex.: Coordenação)"
                      placeholderTextColor="#64748B"
                      style={styles.searchInput}
                    />
                  </View>
                  <Pressable
                    onPress={() =>
                      handleUpdateAssistantConfig({ enabled: !assistantConfig.enabled })
                    }
                    style={[
                      styles.microChip,
                      assistantConfig.enabled && {
                        backgroundColor: '#059669',
                        borderColor: '#34D399',
                      },
                    ]}
                  >
                    <Text style={styles.microChipText}>
                      {assistantConfig.enabled ? '🤖 Saudação: ON' : 'Saudação: OFF'}
                    </Text>
                  </Pressable>
                </View>
                <View>
                  <Text style={styles.sherlockMiniLbl}>
                    MENSAGEM INICIAL PERSONALIZADA (vazio = padrão neutro do Sekundo)
                  </Text>
                  <TextInput
                    value={assistantConfig.introTemplate || ''}
                    onChangeText={(introTemplate) => handleUpdateAssistantConfig({ introTemplate })}
                    multiline
                    placeholder="Automático: Olá, *{{recipient}}*! 👋 Eu sou o assistente do *Sekundo*..."
                    style={[styles.searchInput, { minHeight: 46 }]}
                    placeholderTextColor="#64748B"
                  />
                </View>
              </View>
            )}

            <View style={styles.compactRow}>
              {(
                [
                  {
                    id: 'sherlock_dispatch',
                    label: `🤖 Fila ${assistantConfig.assistantName?.trim() || 'Sekundo'} (${weeklyDispatchQueue.length})`,
                  },
                  { id: 'individual_card', label: '🎯 Individual' },
                  { id: 'full_week', label: '📋 Semana' },
                  { id: 'group_filter', label: '👥 Grupo' },
                  { id: 'live_pocket', label: '⏱️ 19:30' },
                  { id: 'territory_assignment', label: '🗺️ Território' },
                ] as const
              ).map((tab) => (
                <Pressable
                  key={tab.id}
                  testID={`wa-tab-${tab.id}`}
                  onPress={() => setWaMode(tab.id)}
                  style={[
                    styles.microChip,
                    waMode === tab.id && {
                      backgroundColor: '#10B981',
                      borderColor: '#34D399',
                    },
                  ]}
                >
                  <Text style={styles.microChipText}>{tab.label}</Text>
                </Pressable>
              ))}
            </View>

            {waMode === 'sherlock_dispatch' ? (
              <>
                <View style={styles.sherlockStatsBar}>
                  <Text style={styles.sherlockStatsText}>
                    📱 {weeklyDispatchQueue.filter((q) => q.hasValidPhone).length}/{weeklyDispatchQueue.length} com WhatsApp salvo ·{' '}
                    ✅ {Object.values(sentDispatchIds).filter(Boolean).length} disparados nesta sessão
                  </Text>
                </View>

                <ScrollView style={styles.sherlockListScroll} contentContainerStyle={{ gap: 8 }}>
                  {weeklyDispatchQueue.map((item) => {
                    const isSent = Boolean(sentDispatchIds[item.id]);
                    const draftVal =
                      inlinePhoneDrafts[item.id] !== undefined
                        ? inlinePhoneDrafts[item.id]
                        : item.phoneRaw;
                    return (
                      <View
                        key={item.id}
                        testID={`sherlock-dispatch-row-${item.id}`}
                        style={[
                          styles.sherlockRowCard,
                          isSent && { borderColor: '#10B981', backgroundColor: '#052E24' },
                        ]}
                      >
                        <View style={{ flex: 1, gap: 4 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <Text style={styles.sherlockRowName}>{item.recipientName}</Text>
                            {item.groupTag ? (
                              <Text style={styles.sherlockRowGroup}>{item.groupTag}</Text>
                            ) : null}
                            {isSent && (
                              <Text style={{ color: '#34D399', fontSize: 10, fontWeight: '800' }}>
                                ✅ ENVIADO
                              </Text>
                            )}
                          </View>
                          <Text style={styles.sherlockRowParts} numberOfLines={2}>
                            {item.assignments
                              .map((a) => `${a.partTitle} (${a.roleLabel})`)
                              .join(' • ')}
                          </Text>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
                            <TextInput
                              value={draftVal}
                              onChangeText={(txt) =>
                                setInlinePhoneDrafts((prev) => ({ ...prev, [item.id]: txt }))
                              }
                              onBlur={() => {
                                if (inlinePhoneDrafts[item.id] !== undefined) {
                                  handleQuickSaveParticipantPhone(
                                    item.participantId || item.recipientName,
                                    inlinePhoneDrafts[item.id]
                                  );
                                }
                              }}
                              placeholder="📱 Digite WhatsApp (ex: 41999998888)..."
                              placeholderTextColor="#64748B"
                              keyboardType="phone-pad"
                              style={styles.inlinePhoneInput}
                            />
                            {inlinePhoneDrafts[item.id] !== undefined &&
                              inlinePhoneDrafts[item.id] !== item.phoneRaw && (
                                <Pressable
                                  onPress={() =>
                                    handleQuickSaveParticipantPhone(
                                      item.participantId || item.recipientName,
                                      inlinePhoneDrafts[item.id]
                                    )
                                  }
                                  style={styles.quickSavePhoneBtn}
                                >
                                  <Text style={styles.quickSavePhoneBtnText}>💾 Salvar</Text>
                                </Pressable>
                              )}
                          </View>
                        </View>

                        <View style={{ gap: 5, alignItems: 'flex-end', justifyContent: 'center' }}>
                          <Pressable
                            testID={`sherlock-send-btn-${item.id}`}
                            onPress={() => {
                              const currentPhone =
                                normalizeWhatsAppPhone(
                                  draftVal,
                                  assistantConfig.defaultCountryCode || '55'
                                ) || item.phoneE164;
                              if (
                                inlinePhoneDrafts[item.id] !== undefined &&
                                inlinePhoneDrafts[item.id] !== item.phoneRaw
                              ) {
                                handleQuickSaveParticipantPhone(
                                  item.participantId || item.recipientName,
                                  inlinePhoneDrafts[item.id]
                                );
                              }
                              handleOpenWhatsAppExternal(item.message, currentPhone || undefined);
                              setSentDispatchIds((prev) => ({ ...prev, [item.id]: true }));
                            }}
                            style={[
                              styles.sherlockSendBtn,
                              !item.hasValidPhone &&
                                !normalizeWhatsAppPhone(draftVal) && {
                                  backgroundColor: '#334155',
                                },
                            ]}
                          >
                            <Text style={styles.sherlockSendBtnText}>
                              {item.hasValidPhone || normalizeWhatsAppPhone(draftVal)
                                ? '📲 Enviar Direto'
                                : '📲 Abrir WPP'}
                            </Text>
                          </Pressable>
                          <Pressable
                            onPress={() =>
                              handleCopyWhatsAppMessage(
                                item.message,
                                `✅ Mensagem de ${item.recipientName} copiada!`
                              )
                            }
                            style={styles.sherlockCopyMiniBtn}
                          >
                            <Text style={styles.sherlockCopyMiniText}>📋 Copiar Msg</Text>
                          </Pressable>
                        </View>
                      </View>
                    );
                  })}
                </ScrollView>

                {copyFeedback && (
                  <Text style={{ color: '#34D399', fontSize: 12, fontWeight: '800' }}>
                    {copyFeedback}
                  </Text>
                )}

                <View style={styles.compactRow}>
                  <Pressable
                    testID="sherlock-copy-batch-json-btn"
                    onPress={() =>
                      handleCopyWhatsAppMessage(
                        whatsappPreviewText,
                        `🤖 Pacote JSON de envio (${assistantConfig.assistantName || 'Sekundo'}) copiado!`
                      )
                    }
                    style={[styles.cadCommandBtn, styles.cadBtnBlue]}
                  >
                    <Text style={styles.cadCommandBtnText}>
                      🤖 Copiar JSON Automação ({assistantConfig.assistantName || 'Sekundo'})
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={async () => {
                      const stamp = new Date().toISOString().slice(0, 10);
                      await deliverFile(
                        whatsappPreviewText,
                        `sekundo_whatsapp_fila_${stamp}.json`,
                        'application/json;charset=utf-8'
                      );
                      setCopyFeedback('💾 Fila JSON baixada!');
                      setTimeout(() => setCopyFeedback(null), 2200);
                    }}
                    style={[styles.cadCommandBtn, styles.cadBtnEmerald]}
                  >
                    <Text style={styles.cadCommandBtnText}>💾 Baixar JSON Fila</Text>
                  </Pressable>
                </View>
              </>
            ) : (
              <>
                {waMode === 'individual_card' && waIndividualResolvedPhone ? (
                  <Text style={{ color: '#6EE7B7', fontSize: 11.5, fontWeight: '700' }}>
                    📱 Envio direto configurado para: {formatWhatsAppPhoneDisplay(waIndividualResolvedPhone)}
                  </Text>
                ) : null}

                <ScrollView style={styles.waPreviewScroll}>
                  <Text style={styles.waBubbleText}>{whatsappPreviewText}</Text>
                </ScrollView>

                {copyFeedback && (
                  <Text style={{ color: '#34D399', fontSize: 12, fontWeight: '800' }}>
                    {copyFeedback}
                  </Text>
                )}

                <View style={styles.compactRow}>
                  <Pressable
                    onPress={() => handleCopyWhatsAppMessage()}
                    style={[styles.cadCommandBtn, styles.cadBtnBlue]}
                  >
                    <Text style={styles.cadCommandBtnText}>📋 Copiar Texto</Text>
                  </Pressable>
                  <Pressable
                    onPress={() =>
                      handleOpenWhatsAppExternal(
                        whatsappPreviewText,
                        waMode === 'individual_card' ? waIndividualResolvedPhone || undefined : undefined
                      )
                    }
                    style={[styles.cadCommandBtn, styles.cadBtnEmerald]}
                  >
                    <Text style={styles.cadCommandBtnText}>
                      {waMode === 'individual_card' && waIndividualResolvedPhone
                        ? '📲 Enviar Direto no WhatsApp'
                        : '📲 Abrir WhatsApp'}
                    </Text>
                  </Pressable>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* ================================================================= */}
      {/* MODAL: QUICK PDF TEMPLATE & FORMAT SELECTOR (6 TEMPLATES + MCP)   */}
      {/* ================================================================= */}
      <Modal visible={showPdfOptionsModal} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { maxWidth: 640 }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                🖨️ Escolher Modelo PDF ({activeTab === 'schedule' ? 'Quadro de Designações' : 'Territórios'})
              </Text>
              <Pressable onPress={() => setShowPdfOptionsModal(false)}>
                <Text style={{ color: '#94A3B8', fontSize: 13, fontWeight: '800' }}>✕ Fechar</Text>
              </Pressable>
            </View>
            <ScrollView style={{ maxHeight: 460 }}>
              <View style={{ gap: 12 }}>
                {activeTab === 'territories' && (
                  <View style={{ gap: 6 }}>
                    <Text style={{ color: '#94A3B8', fontSize: 11, fontWeight: '800' }}>
                      MODO DE TERRITÓRIOS (PARIDADE MCP)
                    </Text>
                    <View style={styles.compactRow}>
                      {(
                        [
                          ['multi_cycle_with_cards', '4 Colunas + Cartões'],
                          ['multi_cycle', 'Só Registro 4 Colunas'],
                          ['quadra_cards', 'Só Cartões de Quadra'],
                          ['priority_board', 'Quadro de Prioridade'],
                        ] as const
                      ).map(([modeId, lbl]) => (
                        <Pressable
                          key={modeId}
                          testID={`sched-pdf-terr-mode-${modeId}`}
                          onPress={() => setPdfTerritoryMode(modeId)}
                          style={[
                            styles.microChip,
                            pdfTerritoryMode === modeId && { backgroundColor: '#2563EB', borderColor: '#60A5FA' },
                          ]}
                        >
                          <Text style={styles.microChipText}>{lbl}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                )}

                {(activeTab === 'schedule' || pdfTerritoryMode === 'priority_board') && (
                  <>
                    <View style={{ gap: 6 }}>
                      <Text style={{ color: '#94A3B8', fontSize: 11, fontWeight: '800' }}>
                        TEMA EDITORIAL (6 TEMPLATES OFICIAIS)
                      </Text>
                      <View style={styles.compactRow}>
                        {BOARD_TEMPLATE_LIST.map((tpl) => (
                          <Pressable
                            key={tpl.id}
                            testID={`sched-pdf-tpl-${tpl.id}`}
                            onPress={() => setPdfBoardTemplate(tpl.id)}
                            style={[
                              styles.microChip,
                              pdfBoardTemplate === tpl.id && { backgroundColor: '#2563EB', borderColor: '#60A5FA' },
                            ]}
                          >
                            <Text style={styles.microChipText}>{tpl.name}</Text>
                          </Pressable>
                        ))}
                      </View>
                    </View>

                    <View style={{ gap: 6 }}>
                      <Text style={{ color: '#94A3B8', fontSize: 11, fontWeight: '800' }}>
                        FORMATO FÍSICO DA FOLHA
                      </Text>
                      <View style={styles.compactRow}>
                        {BOARD_PAGE_FORMAT_OPTIONS.map((fmt) => (
                          <Pressable
                            key={fmt.id}
                            testID={`sched-pdf-fmt-${fmt.id}`}
                            onPress={() => setPdfPageFormat(fmt.id)}
                            style={[
                              styles.microChip,
                              pdfPageFormat === fmt.id && { backgroundColor: '#2563EB', borderColor: '#60A5FA' },
                            ]}
                          >
                            <Text style={styles.microChipText}>{fmt.name} · {fmt.badge}</Text>
                          </Pressable>
                        ))}
                      </View>
                    </View>

                    <View style={{ gap: 6 }}>
                      <Text style={{ color: '#94A3B8', fontSize: 11, fontWeight: '800' }}>
                        ORIENTAÇÃO, ESCOPO & ACROFORM
                      </Text>
                      <View style={styles.compactRow}>
                        {(['portrait', 'landscape'] as const).map((ori) => (
                          <Pressable
                            key={ori}
                            onPress={() => setPdfOrientation(ori)}
                            style={[
                              styles.microChip,
                              pdfOrientation === ori && { backgroundColor: '#2563EB', borderColor: '#60A5FA' },
                            ]}
                          >
                            <Text style={styles.microChipText}>
                              {ori === 'portrait' ? 'Retrato' : 'Paisagem'}
                            </Text>
                          </Pressable>
                        ))}
                        {activeTab === 'schedule' && (
                          <>
                            <Pressable
                              onPress={() => setPdfBoardScope('current_session')}
                              style={[
                                styles.microChip,
                                pdfBoardScope === 'current_session' && { backgroundColor: '#059669', borderColor: '#34D399' },
                              ]}
                            >
                              <Text style={styles.microChipText}>Semana Atual</Text>
                            </Pressable>
                            <Pressable
                              onPress={() => setPdfBoardScope('all_sessions')}
                              style={[
                                styles.microChip,
                                pdfBoardScope === 'all_sessions' && { backgroundColor: '#059669', borderColor: '#34D399' },
                              ]}
                            >
                              <Text style={styles.microChipText}>Todas as Semanas</Text>
                            </Pressable>
                          </>
                        )}
                        <Pressable
                          onPress={() => setPdfEditableAcroForm((v) => !v)}
                          style={[
                            styles.microChip,
                            pdfEditableAcroForm && { backgroundColor: '#D97706', borderColor: '#FDE68A' },
                          ]}
                        >
                          <Text style={styles.microChipText}>
                            {pdfEditableAcroForm ? '✓ Editável (AcroForm)' : 'Somente Impressão (Smart PDF)'}
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  </>
                )}

                <View style={[styles.compactRow, { marginTop: 8 }]}>
                  <SekundoButton
                    testID="sched-pdf-confirm-download-btn"
                    size="sm"
                    variant="primary"
                    icon="download"
                    label={generatingPdf ? 'Gerando PDF...' : 'Baixar Smart PDF Agora'}
                    disabled={generatingPdf}
                    onPress={activeTab === 'schedule' ? handlePrintFullEventPdf : handleDownloadS13PDF}
                  />
                  <SekundoButton
                    size="sm"
                    variant="secondary"
                    icon="printer"
                    label="Console Completo (/pdf-forms)"
                    onPress={() => {
                      setShowPdfOptionsModal(false);
                      router.push(`/pdf-forms${eventId ? `?id=${encodeURIComponent(eventId)}` : ''}` as any);
                    }}
                  />
                  <SekundoButton
                    size="sm"
                    variant="secondary"
                    icon="studio"
                    label="Abrir no Estúdio mm"
                    onPress={() => {
                      setShowPdfOptionsModal(false);
                      router.push(
                        `/studio?id=${encodeURIComponent(eventId || '')}&preset=${encodeURIComponent(
                          `board:${pdfBoardTemplate}:${pdfPageFormat}:${pdfOrientation}`
                        )}` as any
                      );
                    }}
                  />
                </View>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ================================================================= */}
      {/* MODAL: PARTICIPANT PICKER ("MEU COMPROMISSO")                     */}
      {/* ================================================================= */}
      <Modal visible={showParticipantPicker} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>🎯 Filtrar Meu Compromisso</Text>
              <Pressable onPress={() => setShowParticipantPicker(false)}>
                <Text style={{ color: '#94A3B8', fontSize: 13, fontWeight: '800' }}>✕ Fechar</Text>
              </Pressable>
            </View>
            <TextInput
              value={participantSearch}
              onChangeText={setParticipantSearch}
              placeholder="Buscar nome ou grupo..."
              placeholderTextColor="#64748B"
              style={styles.searchInput}
            />
            <ScrollView style={{ maxHeight: 300 }}>
              <View style={styles.compactRow}>
                <Pressable
                  onPress={() => {
                    setMyParticipantName('');
                    setShowParticipantPicker(false);
                  }}
                  style={styles.microChip}
                >
                  <Text style={styles.microChipText}>Limpar Filtro</Text>
                </Pressable>
                {activeDirectory
                  .filter((p) =>
                    normalizePersonKey(p.name).includes(normalizePersonKey(participantSearch))
                  )
                  .map((p) => (
                    <Pressable
                      key={p.id}
                      onPress={() => {
                        setMyParticipantName(p.name);
                        setShowParticipantPicker(false);
                      }}
                      style={[
                        styles.microChip,
                        myParticipantName === p.name && {
                          backgroundColor: '#D97706',
                          borderColor: '#FDE68A',
                        },
                      ]}
                    >
                      <Text style={styles.microChipText}>
                        {p.name} ({p.groupTag})
                      </Text>
                    </Pressable>
                  ))}
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ================================================================= */}
      {/* MODAL: PASTE CSV OR SCHEDULE TEXT                                 */}
      {/* ================================================================= */}
      <Modal
        visible={showImportModal && importPipeline.state.status === 'idle'}
        transparent
        animationType="fade"
        onRequestClose={() => setShowImportModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>📥 Colar CSV ou Texto de Programação</Text>
              <Pressable onPress={() => setShowImportModal(false)}>
                <Text style={{ color: '#94A3B8', fontSize: 13, fontWeight: '800' }}>✕ Fechar</Text>
              </Pressable>
            </View>
            <TextInput
              value={customScheduleText}
              onChangeText={setCustomScheduleText}
              multiline
              numberOfLines={8}
              placeholder="Cole aqui o conteúdo de um arquivo .csv ou o texto da programação..."
              placeholderTextColor="#64748B"
              style={[styles.searchInput, { minHeight: 160, textAlignVertical: 'top' }]}
            />
            <View style={styles.compactRow}>
              <Pressable
                onPress={handleImportCustomText}
                style={[styles.cadCommandBtn, styles.cadBtnEmerald]}
              >
                <Text style={styles.cadCommandBtnText}>⚡ Compilar e Importar</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <SekundoImportModal
        state={importPipeline.state}
        technicalReport={importPipeline.technicalReport}
        onCancel={importPipeline.cancelImport}
        onResolveWarning={importPipeline.resolveWarningReview}
        onRetry={() => {
          importPipeline.dismiss();
          if (retryModeRef.current === 'text') {
            setShowImportModal(true);
            handleImportCustomText();
          } else {
            handlePickLocalScheduleFile();
          }
        }}
        onDismiss={importPipeline.dismiss}
      />
    </SekundoAppShell>
  );
}

const rawStyles = StyleSheet.create({
  cadViewport: {
    flex: 1,
    height: Platform.OS === 'web' ? ('100dvh' as any) : '100%',
    maxHeight: Platform.OS === 'web' ? ('100dvh' as any) : '100%',
    overflow: 'hidden',
  },
  cadTopRibbon: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderBottomWidth: 1,
    gap: 6,
  },
  brandCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cadRibbonTitle: {
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  cadRibbonTools: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 4,
    maxWidth: '100%',
    flexShrink: 1,
  },
  cadCommandBtn: {
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: 5,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
  },
  cadBtnBlue: {
    backgroundColor: '#1D4ED8',
    borderColor: '#60A5FA',
  },
  cadBtnEmerald: {
    backgroundColor: '#059669',
    borderColor: '#34D399',
  },
  cadBtnPurple: {
    backgroundColor: '#6D28D9',
    borderColor: '#A78BFA',
  },
  cadBtnAmber: {
    backgroundColor: '#F59E0B',
    borderColor: '#FDE68A',
  },
  cadBtnCyan: {
    backgroundColor: '#0284C7',
    borderColor: '#38BDF8',
  },
  cadBtnRose: {
    backgroundColor: '#BE123C',
    borderColor: '#FB7185',
  },
  cadCommandBtnText: {
    color: '#F8FAFC',
    fontSize: 10.5,
    fontWeight: '800',
  },
  cadSubRibbon: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderBottomWidth: 1,
    gap: 5,
  },
  compactRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 5,
  },
  subTabBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 5,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
  },
  subTabBtnText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  microChip: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 5,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
  },
  microChipText: {
    color: '#E2E8F0',
    fontSize: 10,
    fontWeight: '700',
  },
  weekMicroBtn: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 5,
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  weekMicroBtnText: {
    color: '#CBD5E1',
    fontSize: 10,
    fontWeight: '700',
  },
  compactStatusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#064E3B',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#10B981',
  },
  compactStatusText: {
    color: '#A7F3D0',
    fontSize: 11,
    fontWeight: '700',
    flex: 1,
  },
  cadWorkspaceSplit: {
    flex: 1,
    padding: 8,
    gap: 8,
    overflow: 'hidden',
  },
  cadMatrixPanel: {
    borderRadius: 8,
    borderWidth: 1,
    padding: 8,
    overflow: 'hidden',
  },
  sessionCoordStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    paddingBottom: 6,
    marginBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  sessionCoordTitle: {
    fontSize: 12,
    fontWeight: '900',
  },
  coordPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  coordBadge: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 4,
  },
  coordBadgeText: {
    color: '#E2E8F0',
    fontSize: 10,
    fontWeight: '700',
  },
  matrixHintText: {
    color: '#94A3B8',
    fontSize: 10,
    fontWeight: '700',
    marginBottom: 6,
  },
  slotButtonsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  cadSlotButton: {
    width: '48.5%',
    minWidth: 145,
    borderRadius: 6,
    borderWidth: 1,
    borderLeftWidth: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  cadSlotBtnHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cadSlotBtnNumber: {
    color: '#38BDF8',
    fontSize: 10,
    fontWeight: '900',
  },
  cadSlotBtnDuration: {
    color: '#94A3B8',
    fontSize: 9.5,
    fontWeight: '700',
  },
  cadSlotBtnTitle: {
    color: '#F8FAFC',
    fontSize: 11,
    fontWeight: '800',
    marginTop: 1,
  },
  cadSlotBtnAssignee: {
    color: '#CBD5E1',
    fontSize: 10,
    fontWeight: '600',
    marginTop: 1,
  },
  cadInspectorPanel: {
    borderRadius: 8,
    borderWidth: 1,
    padding: 8,
    overflow: 'hidden',
  },
  inspectorContent: {
    flex: 1,
    gap: 7,
  },
  inspectorBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 5,
  },
  inspectorBannerText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '900',
    flex: 1,
  },
  inspectorBannerTime: {
    color: '#F8FAFC',
    fontSize: 10.5,
    fontWeight: '800',
  },
  inspectorSlotTitle: {
    fontSize: 13.5,
    fontWeight: '900',
  },
  capabilityTagRow: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 5,
    borderLeftWidth: 3,
    borderLeftColor: '#38BDF8',
  },
  capabilityTagText: {
    color: '#BAE6FD',
    fontSize: 10,
    fontWeight: '700',
  },
  inspectorAssigneesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  inspectorPersonBox: {
    flex: 1,
    minWidth: 140,
    backgroundColor: '#0B1120',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 6,
    padding: 7,
    gap: 3,
  },
  inspectorRoleLabel: {
    color: '#64748B',
    fontSize: 9,
    fontWeight: '800',
  },
  inspectorPersonName: {
    color: '#F8FAFC',
    fontSize: 12,
    fontWeight: '800',
  },
  inspectorPersonFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  inspectorGroupBadge: {
    color: '#38BDF8',
    fontSize: 10,
    fontWeight: '800',
  },
  miniSwapBtn: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#334155',
  },
  miniSwapBtnText: {
    color: '#E2E8F0',
    fontSize: 9.5,
    fontWeight: '700',
  },
  reassignPickerStrip: {
    backgroundColor: '#111827',
    padding: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#3B82F6',
    gap: 4,
  },
  reassignStripTitle: {
    color: '#93C5FD',
    fontSize: 10,
    fontWeight: '700',
  },
  candidateChip: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#334155',
  },
  candidateChipName: {
    color: '#F8FAFC',
    fontSize: 10.5,
    fontWeight: '800',
  },
  candidateChipMeta: {
    color: '#94A3B8',
    fontSize: 9,
  },
  inspectorActionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  inspectorActionBtn: {
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 5,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
  },
  inspectorActionBtnText: {
    color: '#F8FAFC',
    fontSize: 10.5,
    fontWeight: '800',
  },
  inlineRehearsalBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#064E3B',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 5,
  },
  inlineRehearsalLabel: {
    color: '#A7F3D0',
    fontSize: 11,
    fontWeight: '900',
    flex: 1,
  },
  cyclesCompactGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  cycleCompactCard: {
    width: '48%',
    backgroundColor: '#0B1120',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 5,
    padding: 6,
  },
  cycleCompactYear: {
    color: '#FFB800',
    fontSize: 9.5,
    fontWeight: '800',
  },
  cycleCompactWho: {
    color: '#F8FAFC',
    fontSize: 11,
    fontWeight: '700',
  },
  cycleCompactDates: {
    color: '#94A3B8',
    fontSize: 9.5,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.85)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 12,
  },
  modalCard: {
    width: '100%',
    maxWidth: 640,
    backgroundColor: '#0F172A',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 12,
    gap: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalTitle: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '900',
  },
  waPreviewScroll: {
    maxHeight: 240,
    backgroundColor: '#090D16',
    borderRadius: 6,
    padding: 8,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  waBubbleText: {
    color: '#E2E8F0',
    fontSize: 11.5,
    fontFamily: Platform.OS === 'web' ? 'monospace' : undefined,
  },
  searchInput: {
    backgroundColor: '#090D16',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 6,
    color: '#F8FAFC',
    fontSize: 12,
  },
  inlinePhoneBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    marginTop: 5,
    paddingTop: 5,
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
  },
  inlinePhoneBadge: {
    color: '#6EE7B7',
    fontSize: 10.5,
    fontWeight: '700',
  },
  quickWaSendPill: {
    backgroundColor: '#059669',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 5,
  },
  quickWaSendPillText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  inlinePhoneInput: {
    flex: 1,
    minWidth: 130,
    backgroundColor: '#090D16',
    borderWidth: 1,
    borderColor: '#1E3A2F',
    borderRadius: 5,
    paddingHorizontal: 7,
    paddingVertical: 3,
    color: '#6EE7B7',
    fontSize: 11,
    fontWeight: '700',
  },
  quickSavePhoneBtn: {
    backgroundColor: '#1D4ED8',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 5,
  },
  quickSavePhoneBtnText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '800',
  },
  sherlockConfigBox: {
    backgroundColor: '#0B1120',
    borderWidth: 1,
    borderColor: '#1E3A8A',
    borderRadius: 8,
    padding: 9,
    gap: 7,
  },
  sherlockMiniLbl: {
    color: '#93C5FD',
    fontSize: 9.5,
    fontWeight: '800',
    marginBottom: 3,
  },
  sherlockStatsBar: {
    backgroundColor: '#064E3B',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: '#10B981',
  },
  sherlockStatsText: {
    color: '#A7F3D0',
    fontSize: 11,
    fontWeight: '700',
  },
  sherlockListScroll: {
    maxHeight: 340,
  },
  sherlockRowCard: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: '#0B1120',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 8,
    padding: 9,
  },
  sherlockRowName: {
    color: '#F8FAFC',
    fontSize: 12.5,
    fontWeight: '800',
  },
  sherlockRowGroup: {
    color: '#38BDF8',
    fontSize: 10,
    fontWeight: '700',
    backgroundColor: '#1E293B',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  sherlockRowParts: {
    color: '#94A3B8',
    fontSize: 10.5,
    lineHeight: 14,
  },
  sherlockSendBtn: {
    backgroundColor: '#059669',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  sherlockSendBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  sherlockCopyMiniBtn: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#334155',
  },
  sherlockCopyMiniText: {
    color: '#CBD5E1',
    fontSize: 10,
    fontWeight: '700',
  },
});
