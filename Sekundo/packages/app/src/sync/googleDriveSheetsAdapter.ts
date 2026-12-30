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
  assertFolderCompartmentShareAllowed,
  auditFolderPermissionsForInheritanceLeak,
  auditCompartmentFilePermissions,
  assertConfinedDriveQuery,
  computeDriveHostDigest,
  resolveCompartmentIdFromFolderMeta,
  autoShiftSpreadsheetTabsHeaders,
  diagnoseDriveFolderFile,
  SEKUNDO_FOLDER_COMPARTMENTS,
  SEKUNDO_SUBFOLDER_COMPARTMENTS,
  encodeWorkspaceSpaceToSheets,
  decodeSheetsToWorkspaceState,
  mergeFlatEntriesThreeWay,
  mergeParticipantsThreeWay,
  SHEET_TAB_NAMES,
  type EngineId,
  type SekundoSpaceId,
  type SekundoSpaceModule,
  type SekundoFolderCompartmentId,
  type FolderInheritanceAuditResult,
  type DriveSpreadsheetDiagnosis,
  type PrivateDriveRole,
  type EncodedWorkspaceSpreadsheet,
  type DecodedWorkspaceSpreadsheet,
  type FlatSkeletonEntry,
  type ParticipantProfile,
  type MergeConflictRecord,
} from '@sekundo/core';

const DRIVE_BINDINGS_STORAGE_KEY = 'sekundo:drive_space_bindings_v1';
const DRIVE_FILE_BINDINGS_STORAGE_KEY = 'sekundo:drive_file_bindings_v2';
const DRIVE_BASE_SNAPSHOT_PREFIX = 'sekundo:drive_base_snapshot_v1:';

export interface DriveSpaceBinding {
  spaceId: SekundoSpaceId;
  fileId: string;
  title: string;
  webViewLink: string;
  modules: SekundoSpaceModule[];
  /** Optional compartment ID inside the `Sekundo/` folder sandbox */
  compartmentId?: Exclude<SekundoFolderCompartmentId, 'root_private'>;
  /** Parent folder ID inside `Sekundo/` */
  folderId?: string;
  /** Authoritative owner email reported by Google Drive API */
  ownerEmail?: string;
  /** Optional manual engine override chosen by the user for custom schemas */
  forcedEngineId?: EngineId;
  /** Authoritative role reported by Google Drive API (`capabilities.canEdit`) — never user-chosen */
  role?: 'admin' | 'reader';
  /** Authoritative share capability reported by Google Drive API (`capabilities.canShare`) */
  canShare?: boolean;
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
  mimeType: string;
  webViewLink: string;
  headRevisionId?: string;
  modifiedTime?: string;
  canEdit: boolean;
  canShare: boolean;
  ownedByMe: boolean;
  ownerEmail?: string;
  ownerDisplayName?: string;
  parents?: string[];
  properties?: Record<string, string>;
  sizeBytes?: number;
}

export interface DrivePullResult {
  meta: DriveFileRemoteMeta;
  effectiveRole: 'admin' | 'reader';
  decoded: DecodedWorkspaceSpreadsheet;
  tabsByName: Record<string, string[][]>;
  totalVisibleTabCount: number;
  diagnosis: DriveSpreadsheetDiagnosis;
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

function loadRawDriveFileBindingsMap(): Record<string, DriveSpaceBinding> {
  const mapV2 = readStorageJson<Record<string, DriveSpaceBinding>>(DRIVE_FILE_BINDINGS_STORAGE_KEY) || {};
  const merged: Record<string, DriveSpaceBinding> = { ...mapV2 };
  // Migrate any legacy v1 space bindings seamlessly without dropping older entries
  const legacyV1 = loadAllDriveSpaceBindings();
  for (const b of Object.values(legacyV1)) {
    if (b?.fileId && !merged[b.fileId]) {
      merged[b.fileId] = b;
    }
  }
  return merged;
}

/**
 * Returns ALL connected Google Drive spreadsheet bindings simultaneously (multi-file aware!).
 * Supports multiple spreadsheets inside the SAME space (e.g., Escalas + Territórios both in `unit_operations`).
 */
export function loadAllDriveFileBindings(): DriveSpaceBinding[] {
  return Object.values(loadRawDriveFileBindingsMap())
    .filter((b): b is DriveSpaceBinding => Boolean(b?.fileId))
    .sort((a, b) => String(b.lastSyncedAtIso || '').localeCompare(String(a.lastSyncedAtIso || '')));
}

export function loadDriveFileBindingById(fileId: string): DriveSpaceBinding | null {
  if (!fileId) return null;
  return loadRawDriveFileBindingsMap()[fileId] || null;
}

export function loadDriveFileBindingsBySpace(spaceId: SekundoSpaceId): DriveSpaceBinding[] {
  return loadAllDriveFileBindings().filter((b) => b.spaceId === spaceId);
}

export function saveDriveSpaceBinding(binding: DriveSpaceBinding): void {
  if (!binding?.fileId) return;
  if (binding.spaceId === 'personal_finance' || binding.compartmentId === 'private_host') {
    throw new Error('Compartimento Privado nunca pode ser vinculado como espaço compartilhável do Drive.');
  }
  const mapV2 = loadRawDriveFileBindingsMap();
  mapV2[binding.fileId] = binding;
  writeStorageJson(DRIVE_FILE_BINDINGS_STORAGE_KEY, mapV2);

  const allV1 = loadAllDriveSpaceBindings();
  allV1[binding.spaceId] = binding;
  writeStorageJson(DRIVE_BINDINGS_STORAGE_KEY, allV1);
}

export function removeDriveFileBinding(fileId: string): void {
  if (!fileId) return;
  const mapV2 = loadRawDriveFileBindingsMap();
  const removed = mapV2[fileId];
  delete mapV2[fileId];
  writeStorageJson(DRIVE_FILE_BINDINGS_STORAGE_KEY, mapV2);

  const allV1 = loadAllDriveSpaceBindings();
  if (removed && allV1[removed.spaceId]?.fileId === fileId) {
    const replacement = Object.values(mapV2).find((b) => b.spaceId === removed.spaceId);
    if (replacement) allV1[removed.spaceId] = replacement;
    else delete allV1[removed.spaceId];
    writeStorageJson(DRIVE_BINDINGS_STORAGE_KEY, allV1);
  }
}

export function clearDriveSpaceBinding(spaceId: SekundoSpaceId, fileId?: string): void {
  if (fileId) {
    removeDriveFileBinding(fileId);
    return;
  }
  const mapV2 = loadRawDriveFileBindingsMap();
  for (const [fid, b] of Object.entries(mapV2)) {
    if (b?.spaceId === spaceId) delete mapV2[fid];
  }
  writeStorageJson(DRIVE_FILE_BINDINGS_STORAGE_KEY, mapV2);

  const allV1 = loadAllDriveSpaceBindings();
  delete allV1[spaceId];
  writeStorageJson(DRIVE_BINDINGS_STORAGE_KEY, allV1);
}

export interface StoredDriveBaseSnapshot {
  revisionId?: string;
  scheduleRegistry: FlatSkeletonEntry[];
  territoryRegistry: FlatSkeletonEntry[];
  participants: ParticipantProfile[];
}

function saveBaseSnapshot(fileId: string, snap: StoredDriveBaseSnapshot): void {
  // HIGH-01 Fix: Never persist cleartext accessPin inside local Drive snapshots
  const sanitizedParticipants = (snap.participants || []).map((p) => {
    const { accessPin: _strippedPin, ...rest } = p;
    return rest;
  });
  writeStorageJson(`${DRIVE_BASE_SNAPSHOT_PREFIX}${fileId}`, {
    ...snap,
    participants: sanitizedParticipants,
  });
}

export function loadStoredDriveBaseSnapshot(fileId: string): StoredDriveBaseSnapshot | null {
  return readStorageJson<StoredDriveBaseSnapshot>(`${DRIVE_BASE_SNAPSHOT_PREFIX}${fileId}`);
}

function loadBaseSnapshot(fileId: string): StoredDriveBaseSnapshot | null {
  return loadStoredDriveBaseSnapshot(fileId);
}

/**
 * Extracts a clean Google Drive / Sheets fileId from a raw ID, Google Sheets URL,
 * Google Drive URL, or official Sekundo `/drive?fileId=...` URL.
 * SEC-MED-02: Rejects untrusted third-party URLs carrying arbitrary `?id=` parameters.
 */
export function extractDriveFileIdFromInput(raw: string): string {
  const text = String(raw || '').trim();
  if (!text) return '';
  if (/^[A-Za-z0-9_-]{12,100}$/.test(text)) return text;

  if (/^https?:\/\//i.test(text)) {
    try {
      const parsed = new URL(text);
      const host = parsed.hostname.toLowerCase();
      const allowedHosts = new Set([
        'docs.google.com',
        'drive.google.com',
        'sheets.google.com',
        'sekundo.heisslab.com.br',
        'heisslab.com.br',
        'localhost',
        '127.0.0.1',
      ]);
      if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.hostname) {
        allowedHosts.add(window.location.hostname.toLowerCase());
      }
      if (!allowedHosts.has(host)) return '';
      const qId = parsed.searchParams.get('fileId') || parsed.searchParams.get('id') || '';
      if (/^[A-Za-z0-9_-]{12,100}$/.test(qId)) return qId;
      const pathMatch = parsed.pathname.match(/\/(?:d|folders)\/([A-Za-z0-9_-]{12,100})/);
      if (pathMatch) return pathMatch[1];
      return '';
    } catch {
      return '';
    }
  }

  const queryMatch = text.match(/[?&](?:fileId|id)=([A-Za-z0-9_-]{12,100})/i);
  if (queryMatch) return queryMatch[1];
  const pathMatch = text.match(/\/(?:d|folders)\/([A-Za-z0-9_-]{12,100})/);
  if (pathMatch) return pathMatch[1];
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
          ? 'Planilha não encontrada ou ainda não liberada para este app na sua conta. Se você foi convidado pelo Host, clique em "Escolher no Drive (Picker)" uma única vez para autorizar esta planilha no escopo privado drive.file.'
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
  const fields = encodeURIComponent(
    'id,name,mimeType,webViewLink,headRevisionId,modifiedTime,ownedByMe,parents,properties,size,owners(emailAddress,displayName),capabilities(canEdit,canShare)'
  );
  const data = await googleApiJson<any>(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=${fields}&supportsAllDrives=true`,
    accessToken
  );
  const firstOwner = Array.isArray(data.owners) && data.owners.length > 0 ? data.owners[0] : null;
  const parsedSize = data.size !== undefined ? Number(data.size) : undefined;
  return {
    fileId: String(data.id || fileId),
    name: String(data.name || 'Planilha Sekundo'),
    mimeType: String(data.mimeType || 'application/vnd.google-apps.spreadsheet'),
    webViewLink: String(
      data.webViewLink || `https://docs.google.com/spreadsheets/d/${encodeURIComponent(fileId)}/edit`
    ),
    headRevisionId: data.headRevisionId ? String(data.headRevisionId) : undefined,
    modifiedTime: data.modifiedTime ? String(data.modifiedTime) : undefined,
    canEdit: Boolean(data.capabilities?.canEdit),
    canShare: Boolean(data.capabilities?.canShare),
    ownedByMe: Boolean(data.ownedByMe),
    ownerEmail: firstOwner?.emailAddress ? String(firstOwner.emailAddress).trim().toLowerCase() : undefined,
    ownerDisplayName: firstOwner?.displayName ? String(firstOwner.displayName).trim() : undefined,
    parents: Array.isArray(data.parents) ? data.parents.map(String) : undefined,
    properties:
      data.properties && typeof data.properties === 'object' ? (data.properties as Record<string, string>) : undefined,
    sizeBytes: Number.isFinite(parsedSize) ? parsedSize : undefined,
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
    parentFolderId?: string;
    compartmentId?: Exclude<SekundoFolderCompartmentId, 'root_private'>;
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

  // Stamp Sekundo discovery properties (and optionally place inside the chosen `Sekundo/` compartment subfolder)
  try {
    const props: Record<string, string> = {
      sekundo_app: 'sekundo',
      sekundo_schema: '3',
      sekundo_space: encoded.spaceId,
      ...(localStateForBase.compartmentId
        ? { sekundo_compartment: localStateForBase.compartmentId }
        : {}),
    };
    const parentId = extractDriveFileIdFromInput(localStateForBase.parentFolderId || '');
    const addParentsQuery = parentId ? `&addParents=${encodeURIComponent(parentId)}` : '';
    await googleApiJson(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?supportsAllDrives=true${addParentsQuery}`,
      accessToken,
      {
        method: 'PATCH',
        body: JSON.stringify({ properties: props }),
      }
    );
  } catch {
    // Non-critical metadata tagging should not fail spreadsheet creation
  }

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
    compartmentId: localStateForBase.compartmentId,
    folderId: localStateForBase.parentFolderId || remoteMeta.parents?.[0],
    ownerEmail: remoteMeta.ownerEmail || localStateForBase.userEmail,
    role: remoteMeta.canEdit ? 'admin' : 'reader',
    canShare: remoteMeta.canShare,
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
 * Validates that an external Google Drive / Sheets URL uses strict `https:` and an official Google host (MED-02).
 */
export function assertSafeGoogleDriveUrl(rawUrl: string): string {
  const parsed = new URL(String(rawUrl || '').trim());
  const allowedHosts = new Set(['docs.google.com', 'drive.google.com', 'sheets.google.com']);
  if (parsed.protocol !== 'https:' || !allowedHosts.has(parsed.hostname.toLowerCase())) {
    throw new Error('URL externa bloqueada: apenas links HTTPS oficiais do Google Drive/Sheets são permitidos.');
  }
  return parsed.toString();
}

export { assertConfinedDriveQuery };

export interface DriveCompartmentFolderInfo {
  folderId: string;
  name: string;
  compartmentId: SekundoFolderCompartmentId;
  webViewLink: string;
  ownedByMe: boolean;
  ownerEmail?: string;
  ownerDisplayName?: string;
  canEdit: boolean;
  canShare: boolean;
  parentFolderId?: string;
}

export interface DriveSandboxFileReport {
  fileId: string;
  name: string;
  mimeType: string;
  webViewLink: string;
  compartmentId: SekundoFolderCompartmentId;
  folderId: string;
  folderName: string;
  ownedByMe: boolean;
  ownerEmail?: string;
  canEdit: boolean;
  canShare: boolean;
  modifiedTime?: string;
  diagnosis: DriveSpreadsheetDiagnosis;
  pullResult?: DrivePullResult;
}

export interface DriveFolderSandboxDiscoveryResult {
  rootFolder: DriveCompartmentFolderInfo | null;
  compartments: DriveCompartmentFolderInfo[];
  quarantinedCompartments: DriveCompartmentFolderInfo[];
  inheritanceAudits: FolderInheritanceAuditResult[];
  files: DriveSandboxFileReport[];
  scannedAtIso: string;
}

async function listConfinedDriveFiles(
  accessToken: string,
  q: string,
  pageSize = 50
): Promise<any[]> {
  const safeQ = assertConfinedDriveQuery(q);
  const params = new URLSearchParams({
    q: safeQ,
    fields:
      'files(id,name,mimeType,webViewLink,headRevisionId,modifiedTime,ownedByMe,parents,properties,size,owners(emailAddress,displayName),capabilities(canEdit,canShare))',
    includeItemsFromAllDrives: 'true',
    supportsAllDrives: 'true',
    orderBy: 'modifiedTime desc',
    pageSize: String(Math.min(Math.max(1, pageSize), 100)),
  });
  const data = await googleApiJson<{ files?: any[] }>(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken
  );
  return Array.isArray(data.files) ? data.files : [];
}

function mapRawDriveFolderInfo(
  raw: any,
  fallbackCompartmentId?: SekundoFolderCompartmentId
): DriveCompartmentFolderInfo | null {
  if (!raw?.id) return null;
  const resolvedComp =
    resolveCompartmentIdFromFolderMeta({
      folderName: raw.name,
      properties: raw.properties,
    }) || fallbackCompartmentId;
  if (!resolvedComp) return null;
  const firstOwner = Array.isArray(raw.owners) && raw.owners.length > 0 ? raw.owners[0] : null;
  return {
    folderId: String(raw.id),
    name: String(raw.name || SEKUNDO_FOLDER_COMPARTMENTS[resolvedComp].folderName),
    compartmentId: resolvedComp,
    webViewLink: String(
      raw.webViewLink || `https://drive.google.com/drive/folders/${encodeURIComponent(String(raw.id))}`
    ),
    ownedByMe: Boolean(raw.ownedByMe),
    ownerEmail: firstOwner?.emailAddress ? String(firstOwner.emailAddress).trim().toLowerCase() : undefined,
    ownerDisplayName: firstOwner?.displayName ? String(firstOwner.displayName).trim() : undefined,
    canEdit: Boolean(raw.capabilities?.canEdit),
    canShare: Boolean(raw.capabilities?.canShare),
    parentFolderId: Array.isArray(raw.parents) && raw.parents[0] ? String(raw.parents[0]) : undefined,
  };
}

/**
 * Idempotently finds or creates a folder in Google Drive stamped with official Sekundo `properties`.
 */
async function findOrCreateSekundoFolder(
  accessToken: string,
  params: {
    name: string;
    compartmentId: SekundoFolderCompartmentId;
    parentFolderId?: string;
    properties: Record<string, string>;
  }
): Promise<DriveCompartmentFolderInfo> {
  const cleanParent = params.parentFolderId ? extractDriveFileIdFromInput(params.parentFolderId) : '';
  const q = cleanParent
    ? `'${cleanParent.replace(/'/g, '')}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`
    : `mimeType='application/vnd.google-apps.folder' and trashed=false and properties has { key='sekundo_root' and value='true' }`;

  const existingList = await listConfinedDriveFiles(accessToken, q, 50);
  const matched = existingList.find((item) => {
    const cId = resolveCompartmentIdFromFolderMeta({
      folderName: item.name,
      properties: item.properties,
    });
    return cId === params.compartmentId && (cleanParent ? true : Boolean(item.ownedByMe));
  });

  if (matched) {
    // Ensure official properties are stamped when editable
    if (matched.capabilities?.canEdit) {
      try {
        await googleApiJson(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(String(matched.id))}?supportsAllDrives=true`,
          accessToken,
          {
            method: 'PATCH',
            body: JSON.stringify({ properties: params.properties }),
          }
        );
      } catch {
        // non-critical metadata sync
      }
    }
    const mapped = mapRawDriveFolderInfo(matched, params.compartmentId);
    if (mapped) return mapped;
  }

  const created = await googleApiJson<any>(
    'https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink,ownedByMe,parents,properties,owners(emailAddress,displayName),capabilities(canEdit,canShare)&supportsAllDrives=true',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        name: params.name,
        mimeType: 'application/vnd.google-apps.folder',
        ...(cleanParent ? { parents: [cleanParent] } : {}),
        properties: params.properties,
      }),
    }
  );
  const mappedCreated = mapRawDriveFolderInfo(created, params.compartmentId);
  if (!mappedCreated) {
    throw new Error(`Falha ao provisionar pasta "${params.name}" no Google Drive.`);
  }
  return mappedCreated;
}

/**
 * Creates (or idempotently reuses) the complete isolated `Sekundo/` folder hierarchy in the Host's Google Drive:
 * - `Sekundo/` (root_private — strictly unshared!)
 *   - `00_Privado_Host/` (strict_no_share)
 *   - `01_Admins_Governanca/` (admins_only)
 *   - `02_Financeiro_Unidade/` (finance_restricted)
 *   - `03_Equipe_Operacoes/` (team_mixed_rbac — readers + editors)
 *   - `04_Consulta_Publica/` (readonly_audience — readers only)
 * Automatically runs the inheritance-leak auditor on `Sekundo/` and `00_Privado_Host/`.
 */
export async function provisionSekundoFolderHierarchy(
  accessToken: string,
  options: { existingRootFolderId?: string } = {}
): Promise<{
  rootFolder: DriveCompartmentFolderInfo;
  compartments: DriveCompartmentFolderInfo[];
  inheritanceAudits: FolderInheritanceAuditResult[];
}> {
  let rootFolder: DriveCompartmentFolderInfo;
  const existingRootId = extractDriveFileIdFromInput(options.existingRootFolderId || '');

  if (existingRootId) {
    const meta = await getDriveFileRemoteMeta(accessToken, existingRootId);
    if (meta.canEdit) {
      try {
        await googleApiJson(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(existingRootId)}?supportsAllDrives=true`,
          accessToken,
          {
            method: 'PATCH',
            body: JSON.stringify({
              properties: SEKUNDO_FOLDER_COMPARTMENTS.root_private.driveProperties,
            }),
          }
        );
      } catch {
        // non-critical
      }
    }
    rootFolder = {
      folderId: meta.fileId,
      name: meta.name,
      compartmentId: 'root_private',
      webViewLink: meta.webViewLink,
      ownedByMe: meta.ownedByMe,
      ownerEmail: meta.ownerEmail,
      ownerDisplayName: meta.ownerDisplayName,
      canEdit: meta.canEdit,
      canShare: meta.canShare,
    };
  } else {
    rootFolder = await findOrCreateSekundoFolder(accessToken, {
      name: SEKUNDO_FOLDER_COMPARTMENTS.root_private.folderName,
      compartmentId: 'root_private',
      properties: SEKUNDO_FOLDER_COMPARTMENTS.root_private.driveProperties,
    });
  }

  const compartments: DriveCompartmentFolderInfo[] = [];
  for (const def of SEKUNDO_SUBFOLDER_COMPARTMENTS) {
    const sub = await findOrCreateSekundoFolder(accessToken, {
      name: def.folderName,
      compartmentId: def.id,
      parentFolderId: rootFolder.folderId,
      properties: def.driveProperties,
    });
    compartments.push(sub);
  }

  const inheritanceAudits: FolderInheritanceAuditResult[] = [];
  const auditTargets: DriveCompartmentFolderInfo[] = [rootFolder, ...compartments];
  for (const folder of auditTargets) {
    if (!folder.canShare) continue;
    try {
      const permInfo = await listPrivateDrivePermissions(accessToken, folder.folderId);
      inheritanceAudits.push(
        auditFolderPermissionsForInheritanceLeak(folder.compartmentId, permInfo.permissions)
      );
    } catch {
      // skip if permissions cannot be read
    }
  }

  return { rootFolder, compartments, inheritanceAudits };
}

/**
 * Grants strictly private email-based access on a shareable `Sekundo/` compartment subfolder (`01`..`04`).
 * Physically blocks sharing `Sekundo/` root (`root_private`) or `00_Privado_Host/` (`private_host`),
 * and blocks `writer` grants on `04_Consulta_Publica/`.
 */
export async function grantCompartmentFolderPermission(
  accessToken: string,
  folderId: string,
  compartmentId: SekundoFolderCompartmentId,
  emailAddress: string,
  role: PrivateDriveRole,
  options: { sendNotificationEmail?: boolean; emailMessage?: string } = {}
): Promise<DrivePermissionEntry> {
  assertFolderCompartmentShareAllowed(compartmentId, role);
  return await grantPrivateUserPermission(accessToken, folderId, emailAddress, role, options);
}

/**
 * Lists Google Spreadsheets inside a specific Google Drive folder (`folderId`).
 * Confined strictly by `'<folderId>' in parents` (Zero-Scan).
 */
export async function listSpreadsheetsInDriveFolder(
  accessToken: string,
  folderId: string
): Promise<Array<{ fileId: string; name: string; webViewLink: string; headRevisionId?: string; canEdit: boolean }>> {
  const cleanFolder = extractDriveFileIdFromInput(folderId);
  if (!cleanFolder) {
    throw new Error('ID ou link de pasta do Google Drive inválido.');
  }
  const q = `'${cleanFolder.replace(/'/g, '')}' in parents and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false`;
  const files = await listConfinedDriveFiles(accessToken, q, 50);

  return files
    .filter((f) => Boolean(f.id))
    .map((f) => ({
      fileId: String(f.id),
      name: String(f.name || 'Planilha Google'),
      webViewLink:
        f.webViewLink || `https://docs.google.com/spreadsheets/d/${encodeURIComponent(String(f.id))}/edit`,
      headRevisionId: f.headRevisionId,
      canEdit: Boolean(f.capabilities?.canEdit),
    }));
}

/**
 * Pulls a private Google Sheet from Drive, determines live role (`admin` vs `reader`),
 * fetches ALL visible tabs (up to 16) + `_Sekundo_Meta`, auto-classifies every tab across
 * all 10 Sekundo Universal Engines, and runs the full `diagnoseDriveFolderFile` audit.
 */
export async function pullSpaceFromDrive(
  accessToken: string,
  fileId: string,
  options?: {
    skipSaveBaseSnapshot?: boolean;
    forcedEngineId?: EngineId;
    autoShiftHeaders?: boolean;
    compartmentId?: SekundoFolderCompartmentId | null;
    trustedHostEmails?: readonly string[];
    trustedHostDigests?: readonly string[];
    /** HIGH-02 Fix: When true, enforce Trust-On-First-Host quarantine BEFORE downloading spreadsheet cells */
    enforceHostQuarantine?: boolean;
  }
): Promise<DrivePullResult> {
  const meta = await getDriveFileRemoteMeta(accessToken, fileId);
  const resolvedCompartment =
    options?.compartmentId ?? resolveCompartmentIdFromFolderMeta({ properties: meta.properties });

  // SEC-HIGH-01 Fix: Fail-closed pre-fetch quarantine check for third-party shared files is ON BY DEFAULT!
  const shouldEnforceQuarantine = options?.enforceHostQuarantine !== false;
  if (shouldEnforceQuarantine && !meta.ownedByMe) {
    const preDiag = diagnoseDriveFolderFile({
      fileId: meta.fileId,
      name: meta.name,
      mimeType: meta.mimeType,
      compartmentId: resolvedCompartment,
      ownerEmail: meta.ownerEmail,
      ownedByMe: false,
      canEdit: meta.canEdit,
      sizeBytes: meta.sizeBytes,
      trustedHostEmails: options?.trustedHostEmails,
      trustedHostDigests: options?.trustedHostDigests,
    });
    if (preDiag.status === 'quarantined') {
      return {
        meta,
        effectiveRole: 'reader',
        decoded: {
          schemaVersion: 'sekundo-sheets-v1',
          spaceId: 'unit_operations',
          modules: [],
          contentHash: '',
          scheduleRegistry: [],
          territoryRegistry: [],
          participants: [],
          detectedEngines: [],
        },
        tabsByName: {},
        totalVisibleTabCount: 0,
        diagnosis: preDiag,
      };
    }
  }

  const sheetInfo = await googleApiJson<{
    sheets?: Array<{ properties?: { title?: string; hidden?: boolean } }>;
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(fileId)}?fields=sheets.properties(title,hidden)`,
    accessToken
  );

  const allVisibleTitles = (sheetInfo.sheets || [])
    .filter((s) => {
      const title = String(s.properties?.title || '').trim();
      return Boolean(title) && title !== SHEET_TAB_NAMES.META && s.properties?.hidden !== true;
    })
    .map((s) => String(s.properties?.title || '').trim());
  const totalVisibleTabCount = allVisibleTitles.length;

  // Fetch ALL visible tabs + hidden `_Sekundo_Meta` (capped at 16 tabs for bounded memory/latency)
  const titlesToFetch = (sheetInfo.sheets || [])
    .filter((s) => {
      const title = String(s.properties?.title || '').trim();
      if (!title) return false;
      if (title === SHEET_TAB_NAMES.META) return true;
      return s.properties?.hidden !== true;
    })
    .map((s) => String(s.properties?.title || '').trim())
    .slice(0, 16);

  if (titlesToFetch.length === 0) {
    throw new Error('Esta planilha Google não possui abas legíveis.');
  }

  const rangeQuery = titlesToFetch
    .map((t) => `ranges=${encodeURIComponent(`'${t.replace(/'/g, "''")}'!A1:ZZ5000`)}`)
    .join('&');
  const batchData = await googleApiJson<{
    valueRanges?: Array<{ range?: string; values?: string[][] }>;
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(fileId)}/values:batchGet?${rangeQuery}`,
    accessToken
  );

  const rawTabsByName: Record<string, string[][]> = {};
  (batchData.valueRanges || []).forEach((vr, idx) => {
    const title = titlesToFetch[idx];
    if (title) rawTabsByName[title] = Array.isArray(vr.values) ? vr.values : [];
  });

  const tabsByName = options?.autoShiftHeaders
    ? autoShiftSpreadsheetTabsHeaders(rawTabsByName).shiftedTabs
    : rawTabsByName;

  const decoded = decodeSheetsToWorkspaceState(tabsByName, {
    forcedEngineId: options?.forcedEngineId,
  });

  const diagnosis = diagnoseDriveFolderFile({
    fileId: meta.fileId,
    name: meta.name,
    mimeType: meta.mimeType,
    compartmentId: options?.compartmentId ?? resolveCompartmentIdFromFolderMeta({ properties: meta.properties }),
    ownerEmail: meta.ownerEmail,
    ownedByMe: meta.ownedByMe,
    canEdit: meta.canEdit,
    sizeBytes: meta.sizeBytes,
    totalVisibleTabCount,
    trustedHostEmails: options?.trustedHostEmails,
    trustedHostDigests: options?.trustedHostDigests,
    tabsByName,
    decoded,
    forcedEngineId: options?.forcedEngineId,
  });

  // SEC-HIGH-01 & SEC-HIGH-03 Fix:
  // 1. NEVER persist `00_Privado_Host` or `personal_finance` snapshots in localStorage.
  // 2. NEVER persist `participants` (WhatsApp/privileges) in localStorage when user is `reader` (`!meta.canEdit`).
  const isStrictPrivateHost =
    resolvedCompartment === 'private_host' ||
    resolvedCompartment === 'root_private' ||
    decoded.spaceId === 'personal_finance';
  if (!options?.skipSaveBaseSnapshot && !isStrictPrivateHost) {
    saveBaseSnapshot(fileId, {
      revisionId: meta.headRevisionId,
      scheduleRegistry: decoded.scheduleRegistry,
      territoryRegistry: decoded.territoryRegistry,
      participants: meta.canEdit ? decoded.participants : [],
    });
  }

  return {
    meta,
    effectiveRole: meta.canEdit ? 'admin' : 'reader',
    decoded,
    tabsByName,
    totalVisibleTabCount,
    diagnosis,
  };
}

/**
 * Strictly confined Folder Sandbox discovery:
 * 1. Inspects ONLY the Host's pinned/tagged `Sekundo/` root folder and its 5 official compartments (`00..04`),
 *    plus any `properties.sekundo_compartment` subfolders explicitly shared with the signed-in email.
 * 2. Enforces Trust-On-First-Host quarantine before pulling any third-party compartment's files.
 * 3. Inspects EVERY file dropped inside authorized compartments (including malformed/unsupported files)
 *    and returns clear PT-BR diagnostics without ever scanning the rest of the user's personal Drive.
 */
export async function discoverSekundoFolderSandbox(
  accessToken: string,
  options: {
    pinnedRootFolderId?: string;
    trustedHostEmails?: readonly string[];
    trustedHostDigests?: readonly string[];
    manualEngineOverrides?: Record<string, EngineId>;
    maxFilesPerCompartment?: number;
  } = {}
): Promise<DriveFolderSandboxDiscoveryResult> {
  const approvedDigestSet = new Set<string>(
    (options.trustedHostDigests || []).map((d) => String(d || '').trim()).filter(Boolean)
  );
  for (const e of options.trustedHostEmails || []) {
    const d = computeDriveHostDigest(e);
    if (d) approvedDigestSet.add(d);
  }
  const isOwnerApproved = (email?: string): boolean => {
    const d = computeDriveHostDigest(email);
    return Boolean(d && approvedDigestSet.has(d));
  };
  const overrides = options.manualEngineOverrides || {};
  const maxFiles = Math.min(Math.max(1, options.maxFilesPerCompartment || 20), 40);

  let rootFolder: DriveCompartmentFolderInfo | null = null;
  const compartmentMap = new Map<string, DriveCompartmentFolderInfo>();
  const quarantinedCompartments: DriveCompartmentFolderInfo[] = [];
  const inheritanceAudits: FolderInheritanceAuditResult[] = [];

  // 1. Discover Host's pinned or tagged `Sekundo/` root folder
  const pinnedId = extractDriveFileIdFromInput(options.pinnedRootFolderId || '');
  if (pinnedId) {
    try {
      const meta = await getDriveFileRemoteMeta(accessToken, pinnedId);
      rootFolder = {
        folderId: meta.fileId,
        name: meta.name,
        compartmentId: 'root_private',
        webViewLink: meta.webViewLink,
        ownedByMe: meta.ownedByMe,
        ownerEmail: meta.ownerEmail,
        ownerDisplayName: meta.ownerDisplayName,
        canEdit: meta.canEdit,
        canShare: meta.canShare,
      };
    } catch {
      rootFolder = null;
    }
  }
  if (!rootFolder) {
    try {
      const roots = await listConfinedDriveFiles(
        accessToken,
        `mimeType='application/vnd.google-apps.folder' and trashed=false and properties has { key='sekundo_root' and value='true' }`,
        10
      );
      // HIGH-02 Fix: NEVER fall back to a third-party shared folder as the user's own root (blocks quarantine bypass)
      const ownRoot = roots.find((r) => Boolean(r.ownedByMe));
      if (ownRoot) {
        rootFolder = mapRawDriveFolderInfo(ownRoot, 'root_private');
      }
    } catch {
      rootFolder = null;
    }
  }

  // 2. If root exists, list ONLY its direct compartment subfolders + audit root & private inheritance safety
  if (rootFolder) {
    if (rootFolder.canShare) {
      try {
        const rootPerms = await listPrivateDrivePermissions(accessToken, rootFolder.folderId);
        inheritanceAudits.push(
          auditFolderPermissionsForInheritanceLeak('root_private', rootPerms.permissions)
        );
      } catch {
        // ignore if non-owner
      }
    }
    try {
      const subRaw = await listConfinedDriveFiles(
        accessToken,
        `'${rootFolder.folderId.replace(/'/g, '')}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`,
        20
      );
      for (const item of subRaw) {
        const mapped = mapRawDriveFolderInfo(item);
        if (mapped && mapped.compartmentId !== 'root_private') {
          compartmentMap.set(mapped.folderId, mapped);
          if (mapped.canShare) {
            try {
              const perms = await listPrivateDrivePermissions(accessToken, mapped.folderId);
              inheritanceAudits.push(
                auditFolderPermissionsForInheritanceLeak(mapped.compartmentId, perms.permissions)
              );
            } catch {
              // ignore permission read error
            }
          }
        }
      }
    } catch {
      // ignore subfolder read error
    }
  }

  // 3. Discover tagged compartment subfolders explicitly shared with the signed-in email
  try {
    const sharedFolders = await listConfinedDriveFiles(
      accessToken,
      `mimeType='application/vnd.google-apps.folder' and trashed=false and properties has { key='sekundo_app' and value='sekundo' }`,
      40
    );
    for (const item of sharedFolders) {
      const mapped = mapRawDriveFolderInfo(item);
      if (!mapped || mapped.compartmentId === 'root_private') continue;
      if (compartmentMap.has(mapped.folderId)) continue;

      if (!mapped.ownedByMe && (!mapped.ownerEmail || !isOwnerApproved(mapped.ownerEmail))) {
        quarantinedCompartments.push(mapped);
      } else {
        compartmentMap.set(mapped.folderId, mapped);
      }
    }
  } catch {
    // ignore if scope limits shared listing
  }

  // 4. Inspect files ONLY inside authorized compartments (plus root folder if user dropped directly inside a custom folder)
  const files: DriveSandboxFileReport[] = [];
  const seenFileIds = new Set<string>();
  const foldersToScan: DriveCompartmentFolderInfo[] = Array.from(compartmentMap.values());
  if (rootFolder && foldersToScan.length === 0) {
    // User pinned a single flat custom folder (without 00..04 subfolders yet) -> scan that exact folder as unit_operations
    foldersToScan.push({
      ...rootFolder,
      compartmentId: 'unit_operations',
    });
  }

  for (const folder of foldersToScan) {
    let children: any[] = [];
    try {
      children = await listConfinedDriveFiles(
        accessToken,
        `'${folder.folderId.replace(/'/g, '')}' in parents and mimeType != 'application/vnd.google-apps.folder' and trashed=false`,
        maxFiles
      );
    } catch {
      continue;
    }

    for (const child of children) {
      const fid = String(child.id || '');
      if (!fid || seenFileIds.has(fid)) continue;
      seenFileIds.add(fid);

      const name = String(child.name || 'Arquivo sem nome');
      const mimeType = String(child.mimeType || 'application/octet-stream');
      const firstOwner = Array.isArray(child.owners) && child.owners.length > 0 ? child.owners[0] : null;
      const ownerEmail = firstOwner?.emailAddress
        ? String(firstOwner.emailAddress).trim().toLowerCase()
        : folder.ownerEmail;
      const ownedByMe = Boolean(child.ownedByMe);
      const canEdit = Boolean(child.capabilities?.canEdit);
      const canShare = Boolean(child.capabilities?.canShare);
      const webViewLink = String(
        child.webViewLink || `https://docs.google.com/spreadsheets/d/${encodeURIComponent(fid)}/edit`
      );
      const parsedSize = child.size !== undefined ? Number(child.size) : undefined;

      // Trust-On-First-Host quarantine check at file level too (HIGH-02: fail-closed when ownerEmail is missing)
      if (!ownedByMe && (!ownerEmail || !isOwnerApproved(ownerEmail))) {
        const diag = diagnoseDriveFolderFile({
          fileId: fid,
          name,
          mimeType,
          compartmentId: folder.compartmentId,
          ownerEmail,
          ownedByMe: false,
          canEdit,
          trustedHostEmails: options.trustedHostEmails,
          trustedHostDigests: options.trustedHostDigests,
        });
        files.push({
          fileId: fid,
          name,
          mimeType,
          webViewLink,
          compartmentId: folder.compartmentId,
          folderId: folder.folderId,
          folderName: folder.name,
          ownedByMe,
          ownerEmail,
          canEdit,
          canShare,
          modifiedTime: child.modifiedTime ? String(child.modifiedTime) : undefined,
          diagnosis: diag,
        });
        continue;
      }

      // MED-03 Fix: Audit per-file permissions on spreadsheets inside restricted compartments
      if (
        canShare &&
        (folder.compartmentId === 'private_host' ||
          folder.compartmentId === 'admin_governance' ||
          folder.compartmentId === 'unit_finance' ||
          folder.compartmentId === 'public_readonly')
      ) {
        try {
          const filePerms = await listPrivateDrivePermissions(accessToken, fid);
          const fileAudit = auditCompartmentFilePermissions(
            folder.compartmentId,
            name,
            fid,
            filePerms.permissions
          );
          if (!fileAudit.safe) {
            inheritanceAudits.push(fileAudit);
          }
        } catch {
          // ignore if file permissions cannot be read
        }
      }

      if (mimeType !== 'application/vnd.google-apps.spreadsheet') {
        const diag = diagnoseDriveFolderFile({
          fileId: fid,
          name,
          mimeType,
          compartmentId: folder.compartmentId,
          ownerEmail,
          ownedByMe,
          canEdit,
          sizeBytes: Number.isFinite(parsedSize) ? parsedSize : undefined,
          trustedHostEmails: options.trustedHostEmails,
          trustedHostDigests: options.trustedHostDigests,
        });
        files.push({
          fileId: fid,
          name,
          mimeType,
          webViewLink,
          compartmentId: folder.compartmentId,
          folderId: folder.folderId,
          folderName: folder.name,
          ownedByMe,
          ownerEmail,
          canEdit,
          canShare,
          modifiedTime: child.modifiedTime ? String(child.modifiedTime) : undefined,
          diagnosis: diag,
        });
        continue;
      }

      try {
        const pulled = await pullSpaceFromDrive(accessToken, fid, {
          skipSaveBaseSnapshot: true,
          forcedEngineId: overrides[fid],
          compartmentId: folder.compartmentId,
          trustedHostEmails: options.trustedHostEmails,
          trustedHostDigests: options.trustedHostDigests,
        });
        files.push({
          fileId: fid,
          name: pulled.meta.name,
          mimeType: pulled.meta.mimeType,
          webViewLink: pulled.meta.webViewLink,
          compartmentId: folder.compartmentId,
          folderId: folder.folderId,
          folderName: folder.name,
          ownedByMe: pulled.meta.ownedByMe,
          ownerEmail: pulled.meta.ownerEmail || ownerEmail,
          canEdit: pulled.meta.canEdit,
          canShare: pulled.meta.canShare,
          modifiedTime: pulled.meta.modifiedTime,
          diagnosis: pulled.diagnosis,
          pullResult: pulled,
        });
      } catch (err: any) {
        const status = Number(err?.status || 0);
        const diag = diagnoseDriveFolderFile({
          fileId: fid,
          name,
          mimeType,
          compartmentId: folder.compartmentId,
          ownerEmail,
          ownedByMe,
          canEdit,
          trustedHostEmails: options.trustedHostEmails,
          trustedHostDigests: options.trustedHostDigests,
          accessDeniedUnderDriveFileScope: status === 403 || status === 404,
        });
        files.push({
          fileId: fid,
          name,
          mimeType,
          webViewLink,
          compartmentId: folder.compartmentId,
          folderId: folder.folderId,
          folderName: folder.name,
          ownedByMe,
          ownerEmail,
          canEdit,
          canShare,
          modifiedTime: child.modifiedTime ? String(child.modifiedTime) : undefined,
          diagnosis: diag,
        });
      }
    }
  }

  return {
    rootFolder,
    compartments: Array.from(compartmentMap.values()),
    quarantinedCompartments,
    inheritanceAudits,
    files,
    scannedAtIso: new Date().toISOString(),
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
    // CRITICAL BUG FIX: Load pre-sync base snapshot BEFORE pulling remote state
    // (pullSpaceFromDrive must NOT overwrite the base snapshot prior to 3-way merge!)
    const baseSnap = loadBaseSnapshot(binding.fileId);
    const pulled = await pullSpaceFromDrive(accessToken, binding.fileId, {
      skipSaveBaseSnapshot: true,
    });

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
    role: afterMeta.canEdit ? 'admin' : 'reader',
    canShare: afterMeta.canShare,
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

let gapiPickerLoadPromise: Promise<void> | null = null;

function loadGooglePickerApi(): Promise<void> {
  if (Platform.OS !== 'web' || typeof document === 'undefined') {
    return Promise.reject(new Error('Google Picker disponível apenas na versão Web/PWA.'));
  }
  const win = window as any;
  if (win.google?.picker?.PickerBuilder) {
    return Promise.resolve();
  }
  if (gapiPickerLoadPromise) return gapiPickerLoadPromise;

  gapiPickerLoadPromise = new Promise<void>((resolve, reject) => {
    const finishLoadPicker = () => {
      const gapi = (window as any).gapi;
      if (!gapi?.load) {
        gapiPickerLoadPromise = null;
        reject(new Error('SDK do Google Picker (gapi) não inicializou.'));
        return;
      }
      gapi.load('picker', {
        callback: () => resolve(),
        onerror: () => {
          gapiPickerLoadPromise = null;
          reject(new Error('Falha ao carregar o módulo Google Picker.'));
        },
        timeout: 10000,
        ontimeout: () => {
          gapiPickerLoadPromise = null;
          reject(new Error('Tempo esgotado ao carregar o Google Picker.'));
        },
      });
    };

    const existing = document.querySelector('script[src="https://apis.google.com/js/api.js"]');
    if (existing && (window as any).gapi) {
      finishLoadPicker();
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://apis.google.com/js/api.js';
    script.async = true;
    script.defer = true;
    script.onload = finishLoadPicker;
    script.onerror = () => {
      gapiPickerLoadPromise = null;
      reject(new Error('Falha de rede ao carregar apis.google.com/js/api.js.'));
    };
    document.head.appendChild(script);
  });

  return gapiPickerLoadPromise;
}

/**
 * Opens the official Google Drive Picker so an invited guest (Reader or Admin) can select
 * a shared Sekundo spreadsheet once, granting per-file access under `drive.file` without
 * exposing any other personal files in their Google Drive.
 */
export async function openGoogleDriveSpreadsheetPicker(params: {
  accessToken: string;
  apiKey: string;
  appId: string;
}): Promise<{ fileId: string; name: string } | null> {
  const picked = await openGoogleDriveMultiSpreadsheetPicker({ ...params, multiSelect: false });
  return picked.length > 0 ? picked[0] : null;
}

/**
 * Opens Google Picker supporting multi-file selection (`Feature.MULTISELECT_ENABLED`) so users
 * can batch-authorize multiple newly created spreadsheets in a shared Drive folder in 1 click under `drive.file`.
 */
export async function openGoogleDriveMultiSpreadsheetPicker(params: {
  accessToken: string;
  apiKey: string;
  appId: string;
  multiSelect?: boolean;
  parentFolderId?: string;
}): Promise<Array<{ fileId: string; name: string }>> {
  const { accessToken, apiKey, appId, multiSelect = true, parentFolderId } = params;
  if (!apiKey.trim()) {
    throw new Error(
      'Configure a Chave de API pública do Google Picker (gratuita e restrita ao seu domínio) em "Configurar" para usar o seletor de arquivos compartilhados.'
    );
  }
  if (!appId.trim()) {
    throw new Error(
      'Não foi possível identificar o número do projeto Google Cloud a partir do Client ID.'
    );
  }

  await loadGooglePickerApi();

  return await new Promise<Array<{ fileId: string; name: string }>>((resolve, reject) => {
    try {
      const pickerNs = (window as any).google?.picker;
      if (!pickerNs?.PickerBuilder) {
        reject(new Error('Google Picker indisponível neste navegador.'));
        return;
      }

      const sharedView = new pickerNs.DocsView(pickerNs.ViewId.SPREADSHEETS)
        .setOwnedByMe(false)
        .setMode(pickerNs.DocsViewMode.LIST);

      const mySheetsView = new pickerNs.DocsView(pickerNs.ViewId.SPREADSHEETS)
        .setOwnedByMe(true)
        .setMode(pickerNs.DocsViewMode.LIST);
      if (parentFolderId && typeof mySheetsView.setParent === 'function') {
        mySheetsView.setParent(parentFolderId);
      }

      const builder = new pickerNs.PickerBuilder()
        .setLocale('pt-BR')
        .setAppId(appId.trim())
        .setOAuthToken(accessToken)
        .setDeveloperKey(apiKey.trim())
        .addView(sharedView)
        .addView(mySheetsView)
        .setTitle(
          multiSelect
            ? 'Selecione uma ou mais planilhas do Sekundo (Compartilhados comigo ou Pasta Sekundo/)'
            : 'Selecione a planilha privada do Sekundo (Compartilhados comigo ou Pasta Sekundo/)'
        );

      if (multiSelect && pickerNs.Feature?.MULTISELECT_ENABLED) {
        builder.enableFeature(pickerNs.Feature.MULTISELECT_ENABLED);
      }

      const picker = builder
        .setCallback((data: any) => {
          if (data?.action === pickerNs.Action.PICKED) {
            const docs = Array.isArray(data.docs) ? data.docs : [];
            const mapped = docs
              .filter((d: any) => Boolean(d?.id))
              .map((d: any) => ({
                fileId: String(d.id),
                name: String(d.name || 'Planilha Sekundo'),
              }));
            resolve(mapped);
          } else if (data?.action === pickerNs.Action.CANCEL) {
            resolve([]);
          }
        })
        .build();

      picker.setVisible(true);
    } catch (err: any) {
      reject(new Error(err?.message || 'Erro ao abrir o Google Picker.'));
    }
  });
}

/**
 * Opens Google Picker specifically in Folder Selection mode so the Host or Guest can pick
 * their dedicated `Sekundo/` folder (or a shared compartment folder) without scanning the rest of Drive.
 */
export async function openGoogleDriveFolderPicker(params: {
  accessToken: string;
  apiKey: string;
  appId: string;
}): Promise<{ folderId: string; name: string } | null> {
  const { accessToken, apiKey, appId } = params;
  if (!apiKey.trim()) {
    throw new Error(
      'Configure a Chave de API pública do Google Picker em "Configurar" para selecionar uma pasta no Google Drive.'
    );
  }
  if (!appId.trim()) {
    throw new Error('Client ID inválido para extrair o Project Number do Google Picker.');
  }

  await loadGooglePickerApi();

  return await new Promise<{ folderId: string; name: string } | null>((resolve, reject) => {
    try {
      const pickerNs = (window as any).google?.picker;
      if (!pickerNs?.PickerBuilder) {
        reject(new Error('Google Picker indisponível neste navegador.'));
        return;
      }

      const myFoldersView = new pickerNs.DocsView(pickerNs.ViewId.FOLDERS)
        .setIncludeFolders(true)
        .setSelectFolderEnabled(true)
        .setOwnedByMe(true)
        .setMode(pickerNs.DocsViewMode.LIST);

      const sharedFoldersView = new pickerNs.DocsView(pickerNs.ViewId.FOLDERS)
        .setIncludeFolders(true)
        .setSelectFolderEnabled(true)
        .setOwnedByMe(false)
        .setMode(pickerNs.DocsViewMode.LIST);

      const picker = new pickerNs.PickerBuilder()
        .setLocale('pt-BR')
        .setAppId(appId.trim())
        .setOAuthToken(accessToken)
        .setDeveloperKey(apiKey.trim())
        .addView(myFoldersView)
        .addView(sharedFoldersView)
        .setTitle('Selecione SOMENTE a pasta dedicada Sekundo/ (NUNCA o Meu Drive inteiro)')
        .setCallback((data: any) => {
          if (data?.action === pickerNs.Action.PICKED) {
            const doc = Array.isArray(data.docs) ? data.docs[0] : null;
            resolve(
              doc?.id ? { folderId: String(doc.id), name: String(doc.name || 'Sekundo') } : null
            );
          } else if (data?.action === pickerNs.Action.CANCEL) {
            resolve(null);
          }
        })
        .build();

      picker.setVisible(true);
    } catch (err: any) {
      reject(new Error(err?.message || 'Erro ao abrir o seletor de pastas do Google Drive.'));
    }
  });
}
