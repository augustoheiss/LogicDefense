/**
 * Sekundo — Isolated Google Drive Workspace Store (`driveWorkspaceStore.ts`)
 *
 * Strictly separates:
 *   1. Local-Only PC Bases (`event.config.driveSync === undefined`)
 *      -> Never auto-shared, never overwritten by Drive pulls, never pushed to Drive.
 *   2. Google Drive-Linked Bases (`event.config.driveSync !== undefined`, ID `drive_<space>_<fileId>`)
 *      -> Each connected Google Sheet lives as its OWN dedicated Event/Base in Sekundo,
 *         with isolated skeleton + isolated participant directory, and syncs ONLY with its
 *         bound private Google Spreadsheet on explicit user action (`Sincronizar` / `Puxar`).
 */

import { Platform } from 'react-native';
import {
  DEFAULT_PRIVILEGE_MATRIX_PARTICIPANTS,
  SEKUNDO_WORKSPACE_SPACES,
  assertSpaceShareAllowed,
  computeDriveHostDigest,
  buildCombinedMultiEngineSkeleton,
  selectEnginePartitionNodes,
  ensureParticipantPrivilegeMatrix,
  getActiveEngines,
  type EventState,
  type EventDriveSyncLink,
  type EngineId,
  type FlatSkeletonEntry,
  type ParticipantProfile,
  type SekundoSpaceId,
  type SekundoSpaceModule,
} from '@sekundo/core';
import * as localStore from '../storage/localStorage';
import {
  loadSavedPrivilegeParticipants,
  savePrivilegeParticipants,
} from '../storage/omniStorageBridge';
import {
  getConfiguredGoogleClientId,
  ensureFreshGoogleDriveSession,
  registerGoogleDriveAccountResetListener,
  clearAllDriveWebLocalCachesSync,
} from './googleDriveAuth';
import {
  loadAllDriveSpaceBindings,
  loadAllDriveFileBindings,
  loadDriveFileBindingById,
  loadStoredDriveBaseSnapshot,
  saveDriveSpaceBinding,
  pullSpaceFromDrive,
  pushSpaceToDriveWithMerge,
  type DriveSpaceBinding,
} from './googleDriveSheetsAdapter';

const DRIVE_EVENT_PARTICIPANTS_PREFIX = 'sekundo:drive_event_participants_v1:';
const APPROVED_HOST_DIGESTS_PREFIX = 'sekundo:drive_host_digests_v2:';
const PINNED_ROOT_FOLDER_PREFIX = 'sekundo:drive_pinned_root_v1:';
const MANUAL_ENGINE_OVERRIDES_PREFIX = 'sekundo:drive_manual_engines_v1:';
const FOLDER_DIAGNOSTICS_SUMMARY_KEY = 'sekundo:drive_folder_diag_summary_v1';
const LAST_ACTIVE_EVENT_ID_KEY = 'sekundo:last_active_event_id_v1';

const SEED_EVENT_IDS = new Set([
  'seed-programacao',
  'seed-programacao-reuniao',
  'seed-territorios-padrao',
  'global',
]);

/**
 * Remembers the user's most recently opened real workspace Event ID so sidebar
 * navigation (Estúdio PDF, Estrutura Árvore, Escalas, Territórios, Hoje) never
 * falls back to Demo/seed bases when switching from global screens like /share.
 */
export function rememberLastActiveEventId(eventId?: string | null): void {
  const clean = String(eventId || '').trim();
  if (!clean || SEED_EVENT_IDS.has(clean)) return;
  if (clean.startsWith('drive_admin_governance_')) return;
  writeWebLs(LAST_ACTIVE_EVENT_ID_KEY, clean);
}

/**
 * Reads the last remembered active Event ID, falling back to the connected
 * `unit_operations` Google Drive binding if present.
 */
export function loadLastActiveEventId(): string {
  const remembered = (readWebLs(LAST_ACTIVE_EVENT_ID_KEY) || '').trim();
  if (
    remembered &&
    !SEED_EVENT_IDS.has(remembered) &&
    !remembered.startsWith('drive_admin_governance_')
  ) {
    return remembered;
  }
  const allFileBindings = loadAllDriveFileBindings();
  const unitBinding = allFileBindings.find((b) => b.spaceId === 'unit_operations');
  if (unitBinding?.fileId) {
    return buildDriveEventId('unit_operations', unitBinding.fileId);
  }
  const firstBinding = allFileBindings.find(
    (b) => b?.fileId && b.spaceId !== 'admin_governance'
  );
  if (firstBinding?.fileId) {
    return buildDriveEventId(firstBinding.spaceId || 'unit_operations', firstBinding.fileId);
  }
  return '';
}

/**
 * Returns ALL active Google Drive operational bases (e.g., when the user loaded both
 * a Schedules spreadsheet AND a Territories spreadsheet simultaneously).
 */
export function getActiveDriveOperationalEvents(events: EventState[]): EventState[] {
  return (events || []).filter(
    (e) =>
      isDriveLinkedEvent(e) &&
      e.config.driveSync?.spaceId !== 'admin_governance' &&
      e.config.driveSync?.compartmentId !== 'private_host'
  );
}

function eventSupportsEngine(event: EventState, targetEngine: EngineId): boolean {
  const engines = getActiveEngines(event.config);
  if (engines.includes(targetEngine)) return true;
  const mods = event.config.driveSync?.modules || [];
  if (targetEngine === 'roster_assignments' && mods.includes('schedules')) return true;
  if (
    targetEngine === 'territory_logistics' &&
    (mods.includes('territories') || mods.includes('territory_cycles'))
  ) {
    return true;
  }
  if (
    targetEngine === 'financial_ledger' &&
    (mods.includes('unit_finance') || event.config.driveSync?.spaceId === 'unit_finance')
  ) {
    return true;
  }
  return false;
}

/**
 * Multi-Spreadsheet Engine-Aware Resolver:
 * When the user has MULTIPLE Drive spreadsheets loaded simultaneously (e.g. Sheet A = Escalas,
 * Sheet B = Territórios), resolves the exact base that holds `targetEngine` data instead of
 * blindly locking onto `events[0]`!
 */
export function resolvePreferredEventForEngine(
  paramId: string | undefined | null,
  events: EventState[],
  targetEngine: EngineId
): EventState | null {
  if (!events || events.length === 0) return null;
  const isAdminGov = (e: EventState) => e.config.driveSync?.spaceId === 'admin_governance';

  const cleanParam = String(paramId || '').trim();
  if (cleanParam && !SEED_EVENT_IDS.has(cleanParam)) {
    const exact = events.find((e) => e.config.id === cleanParam);
    if (exact && !isAdminGov(exact)) return exact;
  }

  // 1. Prefer a Drive `unit_operations` (or matching space) base that actually contains `targetEngine`!
  const driveOpsMatchingEngine = events.find(
    (e) =>
      isDriveLinkedEvent(e) &&
      !isAdminGov(e) &&
      eventSupportsEngine(e, targetEngine)
  );
  if (driveOpsMatchingEngine) return driveOpsMatchingEngine;

  // 2. If remembered event supports this engine, use it
  const remembered = loadLastActiveEventId();
  if (remembered) {
    const fromRem = events.find((e) => e.config.id === remembered);
    if (fromRem && !isAdminGov(fromRem) && eventSupportsEngine(fromRem, targetEngine)) {
      return fromRem;
    }
  }

  // 3. Non-seed local events supporting this engine (most recent first)
  const localMatching = events.filter(
    (e) => !SEED_EVENT_IDS.has(e.config.id) && !isAdminGov(e) && eventSupportsEngine(e, targetEngine)
  );
  if (localMatching.length > 0) {
    return [...localMatching].sort((a, b) =>
      String(b.config.updatedAt || '').localeCompare(String(a.config.updatedAt || ''))
    )[0];
  }

  // 4. Fallback to general preferred workspace event
  return resolvePreferredWorkspaceEvent(paramId, events, { excludeAdminGovernance: true });
}

/**
 * Deterministically picks the best real workspace event when a screen opens
 * with or without an `?id=` URL parameter:
 *  1. Exact `paramId` when found in `events` (and not a synthetic seed ID)
 *  2. Last remembered real event ID when found in `events`
 *  3. Connected `unit_operations` Google Drive base
 *  4. Any non-admin Google Drive base
 *  5. First non-seed local event with real data / last updated
 */
export function resolvePreferredWorkspaceEvent(
  paramId: string | undefined | null,
  events: EventState[],
  options?: { excludeAdminGovernance?: boolean }
): EventState | null {
  if (!events || events.length === 0) return null;
  const excludeAdmin = Boolean(options?.excludeAdminGovernance);
  const isAdminGov = (e: EventState) => e.config.driveSync?.spaceId === 'admin_governance';

  const cleanParam = String(paramId || '').trim();
  if (cleanParam && !SEED_EVENT_IDS.has(cleanParam)) {
    const exact = events.find((e) => e.config.id === cleanParam);
    if (exact && (!excludeAdmin || !isAdminGov(exact))) return exact;
  }

  const remembered = loadLastActiveEventId();
  if (remembered) {
    const fromRemembered = events.find((e) => e.config.id === remembered);
    if (fromRemembered && (!excludeAdmin || !isAdminGov(fromRemembered))) {
      return fromRemembered;
    }
  }

  const driveUnit = events.find((e) => e.config.driveSync?.spaceId === 'unit_operations');
  if (driveUnit) return driveUnit;

  const anyDriveOps = events.find((e) => isDriveLinkedEvent(e) && !isAdminGov(e));
  if (anyDriveOps) return anyDriveOps;

  const nonSeed = events.filter(
    (e) => !SEED_EVENT_IDS.has(e.config.id) && (!excludeAdmin || !isAdminGov(e))
  );
  if (nonSeed.length > 0) {
    // Prefer the most recently updated real event rather than stale events[0]
    return [...nonSeed].sort((a, b) =>
      String(b.config.updatedAt || '').localeCompare(String(a.config.updatedAt || ''))
    )[0];
  }

  return events[0] || null;
}

/**
 * Deterministic short scope hash for partitioning Drive trust/folder state per Google account
 * on shared computers without storing raw email keys in localStorage key names.
 */
export function hashDriveAccountScope(accountEmail?: string | null): string {
  const norm = String(accountEmail || 'anonymous').trim().toLowerCase();
  let h = 0x811c9dc5;
  for (let i = 0; i < norm.length; i++) {
    h ^= norm.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `acct_${(h >>> 0).toString(16).padStart(8, '0')}`;
}

export interface ApprovedHostDigestRecord {
  /** One-way anonymous 64-bit digest (`hd_<16-hex>`) — zero cleartext email stored in localStorage */
  hostDigest: string;
  /** Non-PII short tag derived strictly from the digest (e.g. "Anfitrião #a1b2c3d4") */
  shortTag: string;
  approvedAtIso: string;
}

export interface PinnedSekundoRootFolder {
  folderId: string;
  name: string;
  webViewLink?: string;
  pinnedAtIso: string;
}

export interface CachedFolderDiagnosticsSummary {
  accountScope: string;
  rootFolderName?: string;
  totalFiles: number;
  okCount: number;
  warningCount: number;
  errorCount: number;
  quarantinedCount: number;
  hasInheritanceLeak: boolean;
  inheritanceLeakMessage?: string;
  topProblemMessage?: string;
  scannedAtIso: string;
}

/**
 * Loads approved host digests for the active Google account (strictly anonymous digests, zero cleartext PII).
 */
export function loadApprovedHostDigests(accountEmail?: string | null): ApprovedHostDigestRecord[] {
  const raw = readWebLs(`${APPROVED_HOST_DIGESTS_PREFIX}${hashDriveAccountScope(accountEmail)}`);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ApprovedHostDigestRecord =>
        Boolean(item && typeof item.hostDigest === 'string' && item.hostDigest.startsWith('hd_'))
    );
  } catch {
    return [];
  }
}

export function approveHostByEmail(
  accountEmail: string | null | undefined,
  ownerEmail: string
): ApprovedHostDigestRecord[] {
  const digest = computeDriveHostDigest(ownerEmail);
  if (!digest) return loadApprovedHostDigests(accountEmail);
  const existing = loadApprovedHostDigests(accountEmail);
  if (existing.some((r) => r.hostDigest === digest)) {
    return existing;
  }
  const shortTag = `Anfitrião #${digest.slice(3, 11)}`;
  const next: ApprovedHostDigestRecord[] = [
    ...existing,
    {
      hostDigest: digest,
      shortTag,
      approvedAtIso: new Date().toISOString(),
    },
  ];
  writeWebLs(
    `${APPROVED_HOST_DIGESTS_PREFIX}${hashDriveAccountScope(accountEmail)}`,
    JSON.stringify(next)
  );
  return next;
}

export function revokeApprovedHostDigest(
  accountEmail: string | null | undefined,
  digestOrEmail: string
): ApprovedHostDigestRecord[] {
  const targetDigest = digestOrEmail.startsWith('hd_')
    ? digestOrEmail
    : computeDriveHostDigest(digestOrEmail);
  const next = loadApprovedHostDigests(accountEmail).filter((r) => r.hostDigest !== targetDigest);
  writeWebLs(
    `${APPROVED_HOST_DIGESTS_PREFIX}${hashDriveAccountScope(accountEmail)}`,
    JSON.stringify(next)
  );
  return next;
}

export function loadPinnedSekundoRootFolder(
  accountEmail?: string | null
): PinnedSekundoRootFolder | null {
  const raw = readWebLs(`${PINNED_ROOT_FOLDER_PREFIX}${hashDriveAccountScope(accountEmail)}`);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as PinnedSekundoRootFolder;
    return parsed?.folderId ? parsed : null;
  } catch {
    return null;
  }
}

export function savePinnedSekundoRootFolder(
  accountEmail: string | null | undefined,
  folder: PinnedSekundoRootFolder | null
): void {
  const key = `${PINNED_ROOT_FOLDER_PREFIX}${hashDriveAccountScope(accountEmail)}`;
  if (!folder) {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.removeItem(key);
      } catch {
        // ignore
      }
    }
    return;
  }
  writeWebLs(key, JSON.stringify(folder));
}

export function loadManualEngineOverrides(
  accountEmail?: string | null
): Record<string, EngineId> {
  const raw = readWebLs(`${MANUAL_ENGINE_OVERRIDES_PREFIX}${hashDriveAccountScope(accountEmail)}`);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, EngineId>) : {};
  } catch {
    return {};
  }
}

export function saveManualEngineOverride(
  accountEmail: string | null | undefined,
  fileId: string,
  engineId: EngineId | null
): Record<string, EngineId> {
  const current = { ...loadManualEngineOverrides(accountEmail) };
  if (engineId) current[fileId] = engineId;
  else delete current[fileId];
  writeWebLs(
    `${MANUAL_ENGINE_OVERRIDES_PREFIX}${hashDriveAccountScope(accountEmail)}`,
    JSON.stringify(current)
  );
  return current;
}

export function loadCachedFolderDiagnosticsSummary(
  accountEmail?: string | null
): CachedFolderDiagnosticsSummary | null {
  const raw = readWebLs(FOLDER_DIAGNOSTICS_SUMMARY_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as CachedFolderDiagnosticsSummary;
    if (!parsed?.accountScope) return null;
    // HIGH-01 Fix: Never show another Google account's diagnostics summary (or any summary when signed out)
    if (accountEmail !== undefined) {
      if (!accountEmail) return null;
      if (parsed.accountScope !== hashDriveAccountScope(accountEmail)) return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Purges ALL cached Google Drive events, skeletons, bindings, snapshots, participants,
 * and folder diagnostics from both localStorage and IndexedDB on sign-out or account switch (HIGH-01).
 * Strictly preserves Local-Only PC bases (`!isDriveEventId(id)`).
 */
export async function purgeAllCachedDriveWorkspaces(): Promise<void> {
  clearAllDriveWebLocalCachesSync();
  try {
    const allIds = await localStore.getEventIds();
    const driveIds = allIds.filter((id) => isDriveEventId(id));
    for (const id of driveIds) {
      await localStore.deleteEvent(id).catch(() => undefined);
      const driveScopedKeys = [
        `${DRIVE_EVENT_PARTICIPANTS_PREFIX}${id}`,
        `sekundo_roster_swaps_${id}`,
        `sekundo_ros_${id}`,
        `sekundo_tournament_${id}`,
        `sekundo_ics_${id}`,
        `sekundo_files_${id}`,
        `sekundo_sdoc_tpl_studio_${id}`,
        `sekundo:activity_log_v1:${id}`,
        `sekundo:ledger_v1:${id}`,
      ];
      for (const k of driveScopedKeys) {
        await localStore.storage.removeItem(k).catch(() => undefined);
      }
    }
  } catch {
    // non-fatal during storage teardown
  }
}

registerGoogleDriveAccountResetListener(() => purgeAllCachedDriveWorkspaces());

export function saveCachedFolderDiagnosticsSummary(
  summary: CachedFolderDiagnosticsSummary | null
): void {
  if (!summary) {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.removeItem(FOLDER_DIAGNOSTICS_SUMMARY_KEY);
      } catch {
        // ignore
      }
    }
    return;
  }
  writeWebLs(FOLDER_DIAGNOSTICS_SUMMARY_KEY, JSON.stringify(summary));
}

export function buildDriveEventId(spaceId: SekundoSpaceId, fileId: string): string {
  return `drive_${spaceId}_${fileId}`;
}

/**
 * Infers exact `SekundoSpaceModule[]` from the decoded spreadsheet content whenever
 * `_Sekundo_Meta` is absent so a schedule-only sheet is never mislabeled as holding
 * territories (and vice versa) when multiple Drive spreadsheets are loaded simultaneously.
 */
export function inferModulesFromDecodedSpreadsheet(
  spaceId: SekundoSpaceId,
  decoded: {
    modules?: SekundoSpaceModule[];
    scheduleRegistry?: unknown[];
    territoryRegistry?: unknown[];
    participants?: unknown[];
    financeRows?: unknown[];
  }
): SekundoSpaceModule[] {
  if (Array.isArray(decoded.modules) && decoded.modules.length > 0) {
    return [...decoded.modules];
  }
  if (spaceId === 'unit_finance') {
    return ['unit_finance'];
  }
  if (spaceId === 'admin_governance') {
    const adminMods: SekundoSpaceModule[] = [];
    if ((decoded.participants?.length || 0) > 0) adminMods.push('privilege_matrix');
    if ((decoded.scheduleRegistry?.length || 0) > 0) adminMods.push('schedules');
    if ((decoded.territoryRegistry?.length || 0) > 0) adminMods.push('territories');
    return adminMods.length > 0 ? adminMods : ['privilege_matrix'];
  }
  const opsMods: SekundoSpaceModule[] = [];
  if ((decoded.scheduleRegistry?.length || 0) > 0) opsMods.push('schedules');
  if ((decoded.territoryRegistry?.length || 0) > 0) {
    opsMods.push('territories', 'territory_cycles');
  }
  return opsMods.length > 0 ? opsMods : ['schedules'];
}

export function isDriveLinkedEvent(event?: EventState | null): boolean {
  return Boolean(event?.config?.driveSync?.fileId);
}

export function isDriveEventId(eventId?: string | null): boolean {
  return Boolean(eventId && eventId.startsWith('drive_'));
}

export function getSpaceBadgeLabel(spaceId?: string | null): string {
  if (spaceId === 'admin_governance') return 'Admins';
  if (spaceId === 'unit_finance') return 'Tesouraria';
  return 'Unidade';
}

function readWebLs(key: string): string | null {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  return null;
}

function writeWebLs(key: string, value: string): void {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // IndexedDB fallback in localStore handles quota overflow
    }
  }
}

export async function loadEventScopedParticipants(
  eventId: string
): Promise<ParticipantProfile[] | null> {
  if (!eventId) return null;
  const key = `${DRIVE_EVENT_PARTICIPANTS_PREFIX}${eventId}`;
  try {
    const raw = readWebLs(key) ?? (await localStore.storage.getItem(key));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ParticipantProfile[];
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    return parsed.map((p, idx) =>
      ensureParticipantPrivilegeMatrix(p, idx, { preserveExplicitCapabilities: true })
    );
  } catch {
    return null;
  }
}

export async function saveEventScopedParticipants(
  eventId: string,
  participants: ParticipantProfile[]
): Promise<void> {
  if (!eventId) return;
  // HIGH-01 Fix: Never store cleartext accessPin inside Drive-scoped participant caches
  const normalized = participants.map((p, idx) => {
    const ensured = ensureParticipantPrivilegeMatrix(p, idx, { preserveExplicitCapabilities: true });
    if (isDriveEventId(eventId)) {
      const { accessPin: _strippedPin, ...safeProfile } = ensured;
      return safeProfile;
    }
    return ensured;
  });
  const key = `${DRIVE_EVENT_PARTICIPANTS_PREFIX}${eventId}`;
  const serialized = JSON.stringify(normalized);
  writeWebLs(key, serialized);
  await localStore.storage.setItem(key, serialized);
}

/**
 * Resolves the participant privilege directory for a specific Event/Base:
 * - For Google Drive-linked bases: reads ONLY Drive-scoped participants (from this base or
 *   the connected `admin_governance` Drive spreadsheet), NEVER mixing with local-only PC bases.
 * - For Local-Only PC bases: reads ONLY local PC storage (`sekundo:privilege_directory_v1`).
 */
export async function resolveParticipantsForEvent(
  eventId: string | undefined,
  events: EventState[] = []
): Promise<ParticipantProfile[]> {
  const matched = eventId ? events.find((e) => e.config.id === eventId) : undefined;
  const isDrive = isDriveLinkedEvent(matched) || isDriveEventId(eventId);

  if (isDrive && eventId) {
    const own = await loadEventScopedParticipants(eventId);
    if (own && own.length > 0) return own;

    const spaceId =
      matched?.config.driveSync?.spaceId ||
      (eventId.startsWith('drive_admin_governance_')
        ? 'admin_governance'
        : eventId.startsWith('drive_unit_finance_')
          ? 'unit_finance'
          : 'unit_operations');

    // Unit Operations Drive base seamlessly uses the linked Admins Drive Privilege Matrix when present
    if (spaceId === 'unit_operations') {
      const adminBinding = loadAllDriveSpaceBindings().admin_governance;
      if (adminBinding?.fileId) {
        const adminEventId = buildDriveEventId('admin_governance', adminBinding.fileId);
        const fromAdminEvent = await loadEventScopedParticipants(adminEventId);
        if (fromAdminEvent && fromAdminEvent.length > 0) return fromAdminEvent;
        const fromAdminSnap = loadStoredDriveBaseSnapshot(adminBinding.fileId)?.participants;
        if (fromAdminSnap && fromAdminSnap.length > 0) {
          return fromAdminSnap.map((p, idx) =>
            ensureParticipantPrivilegeMatrix(p, idx, { preserveExplicitCapabilities: true })
          );
        }
      }
    }

    const fileId = matched?.config.driveSync?.fileId;
    if (fileId) {
      const fromOwnSnap = loadStoredDriveBaseSnapshot(fileId)?.participants;
      if (fromOwnSnap && fromOwnSnap.length > 0) {
        return fromOwnSnap.map((p, idx) =>
          ensureParticipantPrivilegeMatrix(p, idx, { preserveExplicitCapabilities: true })
        );
      }
    }

    return DEFAULT_PRIVILEGE_MATRIX_PARTICIPANTS.map((p, idx) =>
      ensureParticipantPrivilegeMatrix(p, idx)
    );
  }

  return await loadSavedPrivilegeParticipants();
}

/**
 * Persists participant privilege updates strictly within the active base's boundary:
 * - Drive-linked base -> writes to Drive-scoped participant storage (never mutates local-only PC bases).
 * - Local-only PC base -> writes ONLY to local PC storage (never mutates Drive-linked bases).
 */
export async function saveParticipantsForEvent(
  eventId: string | undefined,
  events: EventState[],
  updated: ParticipantProfile[]
): Promise<void> {
  const matched = eventId ? events.find((e) => e.config.id === eventId) : undefined;
  const isDrive = isDriveLinkedEvent(matched) || isDriveEventId(eventId);

  if (isDrive && eventId) {
    await saveEventScopedParticipants(eventId, updated);
    const spaceId = matched?.config.driveSync?.spaceId;
    if (spaceId === 'unit_operations') {
      const adminBinding = loadAllDriveSpaceBindings().admin_governance;
      if (adminBinding?.fileId) {
        const adminEventId = buildDriveEventId('admin_governance', adminBinding.fileId);
        await saveEventScopedParticipants(adminEventId, updated);
      }
    }
    return;
  }

  await savePrivilegeParticipants(updated);
}

export interface UpsertDriveEventResult {
  eventId: string;
  eventState: EventState;
  scheduleCount: number;
  territoryCount: number;
  participantCount: number;
  skeletonCount: number;
}

/**
 * Creates or updates a dedicated Google Drive-linked Event/Base inside Sekundo.
 * Strictly isolated from local-only PC bases (`sekundo_event_<uuid>`).
 */
export async function upsertDriveLinkedEventFromDecoded(params: {
  binding: DriveSpaceBinding;
  role?: 'admin' | 'reader';
  scheduleRegistry: FlatSkeletonEntry[];
  territoryRegistry: FlatSkeletonEntry[];
  participants: ParticipantProfile[];
  detectedEngines?: EngineId[];
  extraEngineEntries?: FlatSkeletonEntry[];
}): Promise<UpsertDriveEventResult> {
  const {
    binding,
    role = 'reader',
    scheduleRegistry,
    territoryRegistry,
    participants,
    detectedEngines = [],
    extraEngineEntries = [],
  } = params;
  assertSpaceShareAllowed(binding.spaceId, binding.modules);
  if (binding.spaceId === 'personal_finance' || binding.compartmentId === 'private_host') {
    throw new Error('Finanças Pessoais e arquivos de 00_Privado_Host nunca podem ser vinculados como espaço compartilhável do Google Drive.');
  }
  const shareableSpaceId: EventDriveSyncLink['spaceId'] = binding.spaceId;
  const driveEventId = buildDriveEventId(shareableSpaceId, binding.fileId);
  const existing = await localStore.loadEventState(driveEventId);
  const nowIso = new Date().toISOString();

  const enginesSet = new Set<EngineId>();
  for (const eng of detectedEngines) {
    if (eng) enginesSet.add(eng);
  }
  if (
    scheduleRegistry.length > 0 ||
    binding.modules.includes('schedules') ||
    binding.modules.includes('privilege_matrix')
  ) {
    enginesSet.add('roster_assignments');
  }
  if (
    territoryRegistry.length > 0 ||
    binding.modules.includes('territories') ||
    binding.modules.includes('territory_cycles')
  ) {
    enginesSet.add('territory_logistics');
  }
  if (binding.spaceId === 'unit_finance' || binding.modules.includes('unit_finance')) {
    enginesSet.add('financial_ledger');
  }
  const engines = enginesSet.size > 0 ? Array.from(enginesSet) : (['generic_wbs'] as EngineId[]);

  const driveSync: EventDriveSyncLink = {
    fileId: binding.fileId,
    spaceId: shareableSpaceId,
    ...(binding.compartmentId ? { compartmentId: binding.compartmentId } : {}),
    ...(binding.folderId ? { folderId: binding.folderId } : {}),
    ...(binding.ownerEmail ? { ownerEmail: binding.ownerEmail } : {}),
    ...(binding.forcedEngineId ? { forcedEngineId: binding.forcedEngineId } : {}),
    title: binding.title,
    webViewLink: binding.webViewLink,
    modules: [...binding.modules],
    role,
    lastRevisionId: binding.lastRevisionId,
    lastSyncedAtIso: binding.lastSyncedAtIso || nowIso,
  };

  const eventState: EventState = {
    config: {
      id: driveEventId,
      name: binding.title,
      frequency: 'weekly',
      startDate: existing?.config.startDate || nowIso.slice(0, 10),
      skeletonRoots: ['01', '02', '03'],
      autoRollover: false,
      createdAt: existing?.config.createdAt || nowIso,
      updatedAt: nowIso,
      engineId: engines[0],
      activeEngines: engines,
      driveSync,
    },
    lifecycle: 'active',
    archive: existing?.archive || [],
  };

  await localStore.saveEventState(driveEventId, eventState);

  const baseSkeleton =
    scheduleRegistry.length > 0 || territoryRegistry.length > 0
      ? buildCombinedMultiEngineSkeleton({
          scheduleRegistry,
          territoryRegistry,
        })
      : [];
  const combinedSkeleton =
    extraEngineEntries.length > 0 ? [...baseSkeleton, ...extraEngineEntries] : baseSkeleton;

  await localStore.saveSkeleton(driveEventId, combinedSkeleton);

  if (participants.length > 0) {
    await saveEventScopedParticipants(driveEventId, participants);
  }

  return {
    eventId: driveEventId,
    eventState,
    scheduleCount: scheduleRegistry.length,
    territoryCount: territoryRegistry.length,
    participantCount: participants.length,
    skeletonCount: combinedSkeleton.length,
  };
}

/**
 * Ensures ALL Google Drive spreadsheets already connected (`sekundo:drive_file_bindings_v2`
 * + legacy `sekundo:drive_space_bindings_v1` + snapshots) automatically materialize simultaneously
 * as dedicated Google Drive bases inside `sekundo_events_list`.
 * Never touches local-only PC bases.
 */
export async function hydrateMissingDriveEventsFromStoredSnapshots(): Promise<number> {
  const allBindings = loadAllDriveFileBindings();
  let hydratedCount = 0;

  for (const binding of allBindings) {
    if (!binding?.fileId) continue;
    if (binding.spaceId === 'personal_finance' || binding.compartmentId === 'private_host') continue;
    const spaceId = (binding.spaceId || 'unit_operations') as SekundoSpaceId;
    const driveEventId = buildDriveEventId(spaceId, binding.fileId);
    const snap = loadStoredDriveBaseSnapshot(binding.fileId);
    const existingState = await localStore.loadEventState(driveEventId);
    const existingSkeleton = existingState ? (await localStore.loadSkeleton(driveEventId)) || [] : [];
    const existingPrivs = existingState ? await loadEventScopedParticipants(driveEventId) : null;

    const allowsSchedules =
      spaceId !== 'admin_governance' &&
      (binding.modules.includes('schedules') || binding.modules.length === 0);
    const allowsTerritories =
      spaceId !== 'admin_governance' &&
      (binding.modules.includes('territories') || binding.modules.includes('territory_cycles'));
    const allowsPrivileges =
      spaceId === 'admin_governance' || binding.modules.includes('privilege_matrix');

    const snapSched = allowsSchedules ? snap?.scheduleRegistry || [] : [];
    const snapTerr = allowsTerritories ? snap?.territoryRegistry || [] : [];
    const snapPrivs =
      allowsPrivileges && binding.role === 'admin' ? snap?.participants || [] : [];

    const snapHasSkeleton = snapSched.length > 0 || snapTerr.length > 0;
    const snapHasPrivs = snapPrivs.length > 0;

    const needsHydration =
      !existingState ||
      !existingState.config.driveSync ||
      (existingSkeleton.length === 0 && snapHasSkeleton) ||
      (spaceId === 'admin_governance' && existingSkeleton.length > 0) ||
      ((!existingPrivs || existingPrivs.length === 0) && snapHasPrivs);

    if (needsHydration) {
      // MED-07 Fix: Least-privilege hydration role (prefer binding.role, fallback to 'reader', NEVER escalate to 'admin')
      const safeRole: 'admin' | 'reader' =
        existingState?.config.driveSync?.role || binding.role || 'reader';
      await upsertDriveLinkedEventFromDecoded({
        binding: { ...binding, spaceId },
        role: safeRole,
        scheduleRegistry:
          allowsSchedules && existingSkeleton.length > 0
            ? selectEnginePartitionNodes(existingSkeleton, 'roster_assignments')
            : snapSched,
        territoryRegistry:
          allowsTerritories && existingSkeleton.length > 0
            ? selectEnginePartitionNodes(existingSkeleton, 'territory_logistics')
            : snapTerr,
        participants:
          safeRole === 'admin' && allowsPrivileges && existingPrivs && existingPrivs.length > 0
            ? existingPrivs
            : safeRole === 'admin'
              ? snapPrivs
              : [],
      });
      hydratedCount++;
    }
  }

  return hydratedCount;
}

export interface DriveEventSyncExecutionResult {
  eventId: string;
  title: string;
  spaceId: SekundoSpaceId;
  mergedWithRemoteChanges: boolean;
  scheduleRegistry: FlatSkeletonEntry[];
  territoryRegistry: FlatSkeletonEntry[];
  participants: ParticipantProfile[];
  message: string;
}

/**
 * Executes an explicit bidirectional sync (`push` with 3-way merge OR `pull`)
 * strictly for ONE Google Drive-linked Event/Base.
 *
 * Security invariant: refuses to run on any Local-Only PC Event (`!event.config.driveSync`).
 */
export async function syncDriveLinkedEvent(params: {
  event: EventState;
  mode: 'push' | 'pull';
  forceAccountPicker?: boolean;
}): Promise<DriveEventSyncExecutionResult> {
  const { event, mode, forceAccountPicker = false } = params;
  const driveSync = event?.config?.driveSync;
  if (!driveSync?.fileId) {
    throw new Error(
      'Esta base é 100% local (só no seu PC) e não está vinculada ao Google Drive.'
    );
  }

  const clientId = getConfiguredGoogleClientId();
  if (!clientId) {
    throw new Error(
      'Configure seu Google Client ID na aba Google Drive antes de sincronizar.'
    );
  }
  const session = await ensureFreshGoogleDriveSession({
    clientIdOverride: clientId,
    forceSelectAccount: forceAccountPicker,
  });

  // Exact fileId lookup prevents revision collisions when multiple Drive sheets share the same spaceId
  const storedBinding = loadDriveFileBindingById(driveSync.fileId) || undefined;
  const spaceDef = SEKUNDO_WORKSPACE_SPACES[driveSync.spaceId];
  const effectiveBinding: DriveSpaceBinding = {
    spaceId: driveSync.spaceId,
    fileId: driveSync.fileId,
    title: storedBinding?.title || driveSync.title || event.config.name,
    webViewLink: storedBinding?.webViewLink || driveSync.webViewLink,
    modules: (
      (storedBinding?.modules && storedBinding.modules.length > 0
        ? storedBinding.modules
        : driveSync.modules.length > 0
          ? driveSync.modules
          : [...spaceDef.defaultModules]) as SekundoSpaceModule[]
    ),
    compartmentId: storedBinding?.compartmentId || driveSync.compartmentId,
    folderId: storedBinding?.folderId || driveSync.folderId,
    ownerEmail: storedBinding?.ownerEmail || driveSync.ownerEmail,
    role: storedBinding?.role || driveSync.role,
    lastRevisionId: storedBinding?.lastRevisionId || driveSync.lastRevisionId,
    lastSyncedAtIso: storedBinding?.lastSyncedAtIso || driveSync.lastSyncedAtIso,
    lastSyncedByEmail: session.email,
  };

  if (mode === 'pull') {
    const approvedDigests = loadApprovedHostDigests(session.email).map((h) => h.hostDigest);
    const pulled = await pullSpaceFromDrive(session.accessToken, effectiveBinding.fileId, {
      trustedHostDigests: approvedDigests,
      enforceHostQuarantine: true,
    });
    if (pulled.diagnosis.status === 'quarantined') {
      throw new Error(
        `🔒 Quarentena Anti-Phishing: ${pulled.diagnosis.summaryPtBr} Aprove este anfitrião em /drive antes de sincronizar.`
      );
    }
    const updatedBinding: DriveSpaceBinding = {
      ...effectiveBinding,
      title: pulled.meta.name,
      webViewLink: pulled.meta.webViewLink,
      modules: pulled.decoded.modules.length > 0 ? pulled.decoded.modules : effectiveBinding.modules,
      role: pulled.effectiveRole,
      canShare: pulled.meta.canShare,
      lastRevisionId: pulled.meta.headRevisionId,
      lastSyncedAtIso: new Date().toISOString(),
      lastSyncedByEmail: session.email,
    };
    saveDriveSpaceBinding(updatedBinding);
    const safeParticipants =
      pulled.effectiveRole === 'admin' ? pulled.decoded.participants : [];
    const extraEngineEntries = (pulled.decoded.extraEngineTabs || []).flatMap((t) => t.entries);
    await upsertDriveLinkedEventFromDecoded({
      binding: updatedBinding,
      role: pulled.effectiveRole,
      scheduleRegistry: pulled.decoded.scheduleRegistry,
      territoryRegistry: pulled.decoded.territoryRegistry,
      participants: safeParticipants,
      detectedEngines: pulled.decoded.detectedEngines,
      extraEngineEntries,
    });
    return {
      eventId: event.config.id,
      title: updatedBinding.title,
      spaceId: updatedBinding.spaceId,
      mergedWithRemoteChanges: false,
      scheduleRegistry: pulled.decoded.scheduleRegistry,
      territoryRegistry: pulled.decoded.territoryRegistry,
      participants: safeParticipants,
      message: `Planilha "${updatedBinding.title}" puxada do Google Drive (${pulled.decoded.scheduleRegistry.length} programação · ${pulled.decoded.territoryRegistry.length} territórios · ${safeParticipants.length} privilégios).`,
    };
  }

  // mode === 'push': reads ONLY this Drive-linked event's isolated data
  const rawSkeleton = (await localStore.loadSkeleton(event.config.id)) || [];
  const scheduleRegistry = selectEnginePartitionNodes(rawSkeleton, 'roster_assignments');
  const territoryRegistry = selectEnginePartitionNodes(rawSkeleton, 'territory_logistics');
  const participants = await resolveParticipantsForEvent(event.config.id, [event]);

  const res = await pushSpaceToDriveWithMerge(session.accessToken, effectiveBinding, {
    scheduleRegistry,
    territoryRegistry,
    participants,
    userEmail: session.email,
    privacySafeMode: true,
  });

  const refreshedBinding = loadDriveFileBindingById(effectiveBinding.fileId) || {
    ...effectiveBinding,
    lastRevisionId: res.newRevisionId,
    lastSyncedAtIso: new Date().toISOString(),
  };

  await upsertDriveLinkedEventFromDecoded({
    binding: refreshedBinding,
    role: 'admin',
    scheduleRegistry: effectiveBinding.modules.includes('schedules')
      ? res.finalSchedules
      : scheduleRegistry,
    territoryRegistry: effectiveBinding.modules.includes('territories')
      ? res.finalTerritories
      : territoryRegistry,
    participants: effectiveBinding.modules.includes('privilege_matrix')
      ? res.finalParticipants
      : participants,
  });

  return {
    eventId: event.config.id,
    title: refreshedBinding.title,
    spaceId: refreshedBinding.spaceId,
    mergedWithRemoteChanges: res.mergedWithRemoteChanges,
    scheduleRegistry: res.finalSchedules,
    territoryRegistry: res.finalTerritories,
    participants: res.finalParticipants,
    message: res.mergedWithRemoteChanges
      ? `Sincronizado "${refreshedBinding.title}" com Merge 3-Vias (alterações da planilha mescladas sem perda!).`
      : `Planilha "${refreshedBinding.title}" sincronizada no Google Drive!`,
  };
}
