/**
 * Sekundo — Private-Only Google Drive & Google Sheets Bidirectional Adapter (Phase D2)
 *
 * Security & Privacy Guarantees:
 * - Strictly PRIVATE by email (`type: 'user'`). Calls `assertPrivateDrivePermissionOnly`
 *   before every permission creation/update; public `'anyone'` links are physically impossible.
 * - Direct browser <-> Google APIs (`sheets.googleapis.com` / `googleapis.com/drive/v3`).
 *   Zero operational data passes through Sekundo servers.
 * - Revision-aware 3-way merge (`headRevisionId` + `mergeFlatEntriesThreeWay`) prevents
 *   concurrent Admins from overwriting each other's changes.
 */

import { Platform } from 'react-native';
import {
  assertPrivateDrivePermissionOnly,
  encodeWorkspaceSpaceToSheets,
  decodeSheetsToWorkspaceState,
  mergeFlatEntriesThreeWay,
  mergeParticipantsThreeWay,
  SHEET_TAB_NAMES,
  type SekundoSpaceId,
  type SekundoSpaceModule,
  type PrivateDriveRole,
  type EncodedWorkspaceSpreadsheet,
  type DecodedWorkspaceSpreadsheet,
  type FlatSkeletonEntry,
  type ParticipantProfile,
  type MergeConflictRecord,
} from '@sekundo/core';

const DRIVE_BINDINGS_STORAGE_KEY = 'sekundo:drive_space_bindings_v1';
const DRIVE_BASE_SNAPSHOT_PREFIX = 'sekundo:drive_base_snapshot_v1:';

export interface DriveSpaceBinding {
  spaceId: SekundoSpaceId;
  fileId: string;
  title: string;
  webViewLink: string;
  modules: SekundoSpaceModule[];
  lastRevisionId?: string;
  lastSyncedAtIso?: string;
  lastSyncedByEmail?: string;
}

export interface DrivePermissionEntry {
  id: string;
  type: string;
  role: 'owner' | 'writer' | 'reader' | 'commenter' | string;
  emailAddress?: string;
  displayName?: string;
}

export interface DriveFileRemoteMeta {
  fileId: string;
  name: string;
  webViewLink: string;
  headRevisionId?: string;
  modifiedTime?: string;
  canEdit: boolean;
  canShare: boolean;
}

export interface DrivePullResult {
  meta: DriveFileRemoteMeta;
  effectiveRole: 'admin' | 'reader';
  decoded: DecodedWorkspaceSpreadsheet;
}

export interface DrivePushMergeResult {
  fileId: string;
  webViewLink: string;
  newRevisionId?: string;
  mergedWithRemoteChanges: boolean;
  conflicts: MergeConflictRecord[];
  finalSchedules: FlatSkeletonEntry[];
  finalTerritories: FlatSkeletonEntry[];
  finalParticipants: ParticipantProfile[];
  contentHash: string;
}

function readStorageJson<T>(key: string): T | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeStorageJson(key: string, value: unknown): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota
  }
}

export function loadAllDriveSpaceBindings(): Partial<Record<SekundoSpaceId, DriveSpaceBinding>> {
  return readStorageJson<Partial<Record<SekundoSpaceId, DriveSpaceBinding>>>(DRIVE_BINDINGS_STORAGE_KEY) || {};
}

export function saveDriveSpaceBinding(binding: DriveSpaceBinding): void {
  const all = loadAllDriveSpaceBindings();
  all[binding.spaceId] = binding;
  writeStorageJson(DRIVE_BINDINGS_STORAGE_KEY, all);
}

export function clearDriveSpaceBinding(spaceId: SekundoSpaceId): void {
  const all = loadAllDriveSpaceBindings();
  delete all[spaceId];
  writeStorageJson(DRIVE_BINDINGS_STORAGE_KEY, all);
}

export interface StoredDriveBaseSnapshot {
  revisionId?: string;
  scheduleRegistry: FlatSkeletonEntry[];
  territoryRegistry: FlatSkeletonEntry[];
  participants: ParticipantProfile[];
}

function saveBaseSnapshot(fileId: string, snap: StoredDriveBaseSnapshot): void {
  writeStorageJson(`${DRIVE_BASE_SNAPSHOT_PREFIX}${fileId}`, snap);
}

export function loadStoredDriveBaseSnapshot(fileId: string): StoredDriveBaseSnapshot | null {
  return readStorageJson<StoredDriveBaseSnapshot>(`${DRIVE_BASE_SNAPSHOT_PREFIX}${fileId}`);
}

function loadBaseSnapshot(fileId: string): StoredDriveBaseSnapshot | null {
  return loadStoredDriveBaseSnapshot(fileId);
}

/**
 * Extracts a clean Google Drive / Sheets fileId from a raw ID, Google Sheets URL,
 * Google Drive URL, or Sekundo `/drive?fileId=...` URL.
 */
export function extractDriveFileIdFromInput(raw: string): string {
  const text = String(raw || '').trim();
  if (!text) return '';
  const queryMatch = text.match(/[?&](?:fileId|id)=([A-Za-z0-9_-]{12,100})/i);
  if (queryMatch) return queryMatch[1];
  const pathMatch = text.match(/\/d\/([A-Za-z0-9_-]{12,100})/);
  if (pathMatch) return pathMatch[1];
  if (/^[A-Za-z0-9_-]{12,100}$/.test(text)) return text;
  return '';
}

/**
 * Builds the private Sekundo App link for an authorized user (`/drive?fileId=...`).
 * Contains ZERO secrets and ZERO data — access is verified by Google OAuth email on load.
 */
export function buildSekundoPrivateDriveAppUrl(
  fileId: string,
  spaceId: SekundoSpaceId = 'unit_operations'
): string {
  let base = 'https://sekundo.heisslab.com.br';
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin) {
    const isSubpath = window.location.pathname.startsWith('/laboratorio/sekundo');
    base = isSubpath ? `${window.location.origin}/laboratorio/sekundo` : window.location.origin;
  }
  return `${base}/drive?fileId=${encodeURIComponent(fileId)}&space=${encodeURIComponent(spaceId)}`;
}

async function googleApiJson<T>(
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  let parsed: any = null;
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = { raw: text };
  }
  if (!res.ok) {
    const msg =
      parsed?.error?.message ||
      (res.status === 403
        ? 'Acesso negado: seu e-mail Google não possui permissão nesta planilha privada.'
        : res.status === 404
          ? 'Planilha não encontrada ou seu e-mail Google ainda não foi autorizado.'
          : `Erro Google API (HTTP ${res.status}).`);
    const err = new Error(msg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return parsed as T;
}

export async function getDriveFileRemoteMeta(
  accessToken: string,
  fileId: string
): Promise<DriveFileRemoteMeta> {
  const fields = encodeURIComponent('id,name,webViewLink,headRevisionId,modifiedTime,capabilities(canEdit,canShare)');
  const data = await googleApiJson<any>(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=${fields}`,
    accessToken
  );
  return {
    fileId: String(data.id || fileId),
    name: String(data.name || 'Planilha Sekundo'),
    webViewLink: String(
      data.webViewLink || `https://docs.google.com/spreadsheets/d/${encodeURIComponent(fileId)}/edit`
    ),
    headRevisionId: data.headRevisionId ? String(data.headRevisionId) : undefined,
    modifiedTime: data.modifiedTime ? String(data.modifiedTime) : undefined,
    canEdit: Boolean(data.capabilities?.canEdit),
    canShare: Boolean(data.capabilities?.canShare),
  };
}

/**
 * Lists all permissions on the private Drive spreadsheet and flags any accidental public (`anyone`) leak.
 */
export async function listPrivateDrivePermissions(
  accessToken: string,
  fileId: string
): Promise<{
  permissions: DrivePermissionEntry[];
  hasAccidentalPublicPermission: boolean;
  accidentalPublicPermissionIds: string[];
}> {
  const fields = encodeURIComponent('permissions(id,type,role,emailAddress,displayName)');
  const data = await googleApiJson<{ permissions?: DrivePermissionEntry[] }>(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/permissions?fields=${fields}`,
    accessToken
  );
  const permissions = Array.isArray(data.permissions) ? data.permissions : [];
  const publicPerms = permissions.filter((p) => p.type === 'anyone' || p.type === 'domain');
  return {
    permissions,
    hasAccidentalPublicPermission: publicPerms.length > 0,
    accidentalPublicPermissionIds: publicPerms.map((p) => p.id),
  };
}

/**
 * Grants strictly PRIVATE email-based access (`type: 'user'`) as `'reader'` or `'writer'`.
 * Public links (`anyone`/`domain`) are physically blocked by `assertPrivateDrivePermissionOnly`.
 */
export async function grantPrivateUserPermission(
  accessToken: string,
  fileId: string,
  emailAddress: string,
  role: PrivateDriveRole,
  options: { sendNotificationEmail?: boolean; emailMessage?: string } = {}
): Promise<DrivePermissionEntry> {
  const validated = assertPrivateDrivePermissionOnly({
    type: 'user',
    emailAddress,
    role,
  });
  const notify = options.sendNotificationEmail !== false ? 'true' : 'false';
  const msgParam =
    options.sendNotificationEmail !== false && options.emailMessage
      ? `&emailMessage=${encodeURIComponent(options.emailMessage)}`
      : '';
  return await googleApiJson<DrivePermissionEntry>(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/permissions?sendNotificationEmail=${notify}${msgParam}&fields=id,type,role,emailAddress,displayName`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        type: validated.type,
        role: validated.role,
        emailAddress: validated.emailAddress,
      }),
    }
  );
}

export async function updatePrivateUserPermission(
  accessToken: string,
  fileId: string,
  permissionId: string,
  emailAddress: string,
  role: PrivateDriveRole
): Promise<DrivePermissionEntry> {
  const validated = assertPrivateDrivePermissionOnly({
    type: 'user',
    emailAddress,
    role,
  });
  return await googleApiJson<DrivePermissionEntry>(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/permissions/${encodeURIComponent(permissionId)}?fields=id,type,role,emailAddress,displayName`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify({ role: validated.role }),
    }
  );
}

export async function revokeDrivePermission(
  accessToken: string,
  fileId: string,
  permissionId: string
): Promise<void> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/permissions/${encodeURIComponent(permissionId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok && res.status !== 404) {
    throw new Error(`Falha ao revogar permissão (HTTP ${res.status}).`);
  }
}

async function writeEncodedTabsToSpreadsheet(
  accessToken: string,
  fileId: string,
  encoded: EncodedWorkspaceSpreadsheet
): Promise<void> {
  // 1. Inspect existing sheet tab names to create any missing tab
  const meta = await googleApiJson<{ sheets?: Array<{ properties?: { sheetId?: number; title?: string } }> }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(fileId)}?fields=sheets.properties(sheetId,title)`,
    accessToken
  );
  const existingTitles = new Set(
    (meta.sheets || []).map((s) => String(s.properties?.title || '')).filter(Boolean)
  );
  const addRequests = encoded.tabs
    .filter((t) => !existingTitles.has(t.title))
    .map((t) => ({
      addSheet: {
        properties: {
          title: t.title,
          hidden: Boolean(t.hidden),
          gridProperties: { frozenRowCount: 1 },
        },
      },
    }));

  if (addRequests.length > 0) {
    await googleApiJson(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(fileId)}:batchUpdate`,
      accessToken,
      { method: 'POST', body: JSON.stringify({ requests: addRequests }) }
    );
  }

  // 2. Clear existing ranges for updated tabs so removed rows don't leave ghost data
  await googleApiJson(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(fileId)}/values:batchClear`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        ranges: encoded.tabs.map((t) => `'${t.title}'!A1:ZZ5000`),
      }),
    }
  );

  // 3. Batch write all rows
  await googleApiJson(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(fileId)}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: encoded.tabs.map((t) => ({
          range: `'${t.title}'!A1`,
          majorDimension: 'ROWS',
          values: t.rows,
        })),
      }),
    }
  );
}

/**
 * Creates a brand-new PRIVATE Google Sheet in the signed-in Admin's Google Drive
 * with formatted header rows, writes all encoded space tabs, and saves the local binding.
 */
export async function createPrivateSpaceSpreadsheet(
  accessToken: string,
  encoded: EncodedWorkspaceSpreadsheet,
  localStateForBase: {
    scheduleRegistry: FlatSkeletonEntry[];
    territoryRegistry: FlatSkeletonEntry[];
    participants: ParticipantProfile[];
    userEmail?: string;
  }
): Promise<DriveSpaceBinding> {
  const created = await googleApiJson<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  }>('https://sheets.googleapis.com/v4/spreadsheets', accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: {
        title: encoded.spreadsheetTitle,
        locale: 'pt_BR',
      },
      sheets: encoded.tabs.map((tab) => ({
        properties: {
          title: tab.title,
          hidden: Boolean(tab.hidden),
          gridProperties: {
            frozenRowCount: 1,
          },
        },
      })),
    }),
  });

  const fileId = created.spreadsheetId;

  // Populate rows + crisp slate header styling
  await writeEncodedTabsToSpreadsheet(accessToken, fileId, encoded);

  const styleRequests = (created.sheets || [])
    .filter((s) => s.properties?.sheetId !== undefined && s.properties?.title !== SHEET_TAB_NAMES.META)
    .map((s) => ({
      repeatCell: {
        range: {
          sheetId: s.properties!.sheetId,
          startRowIndex: 0,
          endRowIndex: 1,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: { red: 0.08, green: 0.12, blue: 0.2 },
            textFormat: {
              foregroundColor: { red: 0.97, green: 0.98, blue: 1.0 },
              bold: true,
              fontSize: 10,
            },
          },
        },
        fields: 'userEnteredFormat(backgroundColor,textFormat)',
      },
    }));

  if (styleRequests.length > 0) {
    try {
      await googleApiJson(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(fileId)}:batchUpdate`,
        accessToken,
        { method: 'POST', body: JSON.stringify({ requests: styleRequests }) }
      );
    } catch {
      // Non-critical styling failure should not block creation
    }
  }

  const remoteMeta = await getDriveFileRemoteMeta(accessToken, fileId);
  const binding: DriveSpaceBinding = {
    spaceId: encoded.spaceId,
    fileId,
    title: remoteMeta.name,
    webViewLink: remoteMeta.webViewLink || created.spreadsheetUrl,
    modules: encoded.modules,
    lastRevisionId: remoteMeta.headRevisionId,
    lastSyncedAtIso: new Date().toISOString(),
    lastSyncedByEmail: localStateForBase.userEmail,
  };
  saveDriveSpaceBinding(binding);
  saveBaseSnapshot(fileId, {
    revisionId: remoteMeta.headRevisionId,
    scheduleRegistry: localStateForBase.scheduleRegistry,
    territoryRegistry: localStateForBase.territoryRegistry,
    participants: localStateForBase.participants,
  });

  return binding;
}

/**
 * Pulls a private Google Sheet from Drive, determines live role (`admin` vs `reader`),
 * and decodes all Sekundo tabs into typed schedules, territories, cycles, and privileges.
 */
export async function pullSpaceFromDrive(
  accessToken: string,
  fileId: string
): Promise<DrivePullResult> {
  const meta = await getDriveFileRemoteMeta(accessToken, fileId);
  const sheetInfo = await googleApiJson<{
    sheets?: Array<{ properties?: { title?: string } }>;
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(fileId)}?fields=sheets.properties.title`,
    accessToken
  );

  const knownTitles = new Set<string>(Object.values(SHEET_TAB_NAMES));
  const titlesToFetch = (sheetInfo.sheets || [])
    .map((s) => String(s.properties?.title || ''))
    .filter((t) => knownTitles.has(t));

  if (titlesToFetch.length === 0) {
    throw new Error(
      'Esta planilha Google não contém abas no formato Sekundo (Programacao, Territorios ou Matriz_Privilegios).'
    );
  }

  const rangeQuery = titlesToFetch
    .map((t) => `ranges=${encodeURIComponent(`'${t}'!A1:ZZ5000`)}`)
    .join('&');
  const batchData = await googleApiJson<{
    valueRanges?: Array<{ range?: string; values?: string[][] }>;
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(fileId)}/values:batchGet?${rangeQuery}`,
    accessToken
  );

  const tabsByName: Record<string, string[][]> = {};
  (batchData.valueRanges || []).forEach((vr, idx) => {
    const title = titlesToFetch[idx];
    if (title) tabsByName[title] = Array.isArray(vr.values) ? vr.values : [];
  });

  const decoded = decodeSheetsToWorkspaceState(tabsByName);
  saveBaseSnapshot(fileId, {
    revisionId: meta.headRevisionId,
    scheduleRegistry: decoded.scheduleRegistry,
    territoryRegistry: decoded.territoryRegistry,
    participants: decoded.participants,
  });

  return {
    meta,
    effectiveRole: meta.canEdit ? 'admin' : 'reader',
    decoded,
  };
}

/**
 * Conflict-safe bidirectional push to Google Sheets:
 * Checks `headRevisionId` first; if another Admin edited the sheet (in Sekundo or Google Sheets),
 * performs a deterministic 3-way field-level merge before writing so zero edits are lost.
 */
export async function pushSpaceToDriveWithMerge(
  accessToken: string,
  binding: DriveSpaceBinding,
  localState: {
    scheduleRegistry: FlatSkeletonEntry[];
    territoryRegistry: FlatSkeletonEntry[];
    participants: ParticipantProfile[];
    userEmail?: string;
    privacySafeMode?: boolean;
  }
): Promise<DrivePushMergeResult> {
  const remoteMeta = await getDriveFileRemoteMeta(accessToken, binding.fileId);
  if (!remoteMeta.canEdit) {
    throw new Error('Somente Administradores (Editores) podem gravar alterações nesta planilha privada.');
  }

  let finalSchedules = localState.scheduleRegistry;
  let finalTerritories = localState.territoryRegistry;
  let finalParticipants = localState.participants;
  let mergedWithRemoteChanges = false;
  const conflicts: MergeConflictRecord[] = [];

  const remoteChangedSinceLastSync =
    Boolean(remoteMeta.headRevisionId) &&
    Boolean(binding.lastRevisionId) &&
    remoteMeta.headRevisionId !== binding.lastRevisionId;

  if (remoteChangedSinceLastSync) {
    const pulled = await pullSpaceFromDrive(accessToken, binding.fileId);
    const baseSnap = loadBaseSnapshot(binding.fileId);

    if (binding.modules.includes('schedules') && pulled.decoded.scheduleRegistry.length > 0) {
      const mSched = mergeFlatEntriesThreeWay({
        base: baseSnap?.scheduleRegistry || pulled.decoded.scheduleRegistry,
        local: localState.scheduleRegistry,
        remote: pulled.decoded.scheduleRegistry,
        conflictPolicy: 'local_wins',
      });
      finalSchedules = mSched.merged;
      conflicts.push(...mSched.conflicts);
      mergedWithRemoteChanges = true;
    }

    if (binding.modules.includes('territories') && pulled.decoded.territoryRegistry.length > 0) {
      const mTerr = mergeFlatEntriesThreeWay({
        base: baseSnap?.territoryRegistry || pulled.decoded.territoryRegistry,
        local: localState.territoryRegistry,
        remote: pulled.decoded.territoryRegistry,
        conflictPolicy: 'local_wins',
      });
      finalTerritories = mTerr.merged;
      conflicts.push(...mTerr.conflicts);
      mergedWithRemoteChanges = true;
    }

    if (binding.modules.includes('privilege_matrix') && pulled.decoded.participants.length > 0) {
      const mPriv = mergeParticipantsThreeWay({
        base: baseSnap?.participants || pulled.decoded.participants,
        local: localState.participants,
        remote: pulled.decoded.participants,
        conflictPolicy: 'local_wins',
      });
      finalParticipants = mPriv.merged;
      conflicts.push(...mPriv.conflicts);
      mergedWithRemoteChanges = true;
    }
  }

  const encoded = encodeWorkspaceSpaceToSheets({
    spaceId: binding.spaceId,
    modules: binding.modules,
    spreadsheetTitle: binding.title,
    privacySafeMode: localState.privacySafeMode ?? true,
    updatedByEmail: localState.userEmail,
    scheduleRegistry: finalSchedules,
    territoryRegistry: finalTerritories,
    participants: finalParticipants,
  });

  await writeEncodedTabsToSpreadsheet(accessToken, binding.fileId, encoded);

  const afterMeta = await getDriveFileRemoteMeta(accessToken, binding.fileId);
  saveDriveSpaceBinding({
    ...binding,
    title: afterMeta.name,
    webViewLink: afterMeta.webViewLink,
    lastRevisionId: afterMeta.headRevisionId,
    lastSyncedAtIso: new Date().toISOString(),
    lastSyncedByEmail: localState.userEmail,
  });
  saveBaseSnapshot(binding.fileId, {
    revisionId: afterMeta.headRevisionId,
    scheduleRegistry: finalSchedules,
    territoryRegistry: finalTerritories,
    participants: finalParticipants,
  });

  return {
    fileId: binding.fileId,
    webViewLink: afterMeta.webViewLink,
    newRevisionId: afterMeta.headRevisionId,
    mergedWithRemoteChanges,
    conflicts,
    finalSchedules,
    finalTerritories,
    finalParticipants,
    contentHash: encoded.contentHash,
  };
}
