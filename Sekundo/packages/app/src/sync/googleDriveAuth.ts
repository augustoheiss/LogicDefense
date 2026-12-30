/**
 * Sekundo — Zero-Backend Google Identity Services (GIS) OAuth Client (Phase D2 + Persistent Encrypted Vault)
 *
 * Security invariants ("Blindagem Total da Árvore Sekundo"):
 * - STRICT `drive.file` ONLY scope (`https://www.googleapis.com/auth/drive.file openid email profile`)
 *   with `include_granted_scopes: false`: Google's OWN servers physically block Sekundo (and any
 *   hypothetical attacker who compromised Sekundo) from listing, reading, or modifying ANY other
 *   folder or personal file in the user's Google Drive outside files created by Sekundo or explicitly
 *   authorized by the user via Google Picker.
 * - `drive.readonly` is PERMANENTLY DISABLED to guarantee zero blast-radius over personal Drive folders.
 * - Session persists across F5 refreshes, browser restarts, and computer reboots using an
 *   origin-bound (AAD) AES-256-GCM encrypted envelope in IndexedDB sealed by a non-extractable
 *   WebCrypto `CryptoKey` (`extractable: false`).
 * - Logout performs cryptographic erasure (deletes BOTH envelope AND CryptoKey) plus full Drive cache wipe.
 */

import { Platform } from 'react-native';

export const GOOGLE_DRIVE_MINIMAL_SCOPE =
  'https://www.googleapis.com/auth/drive.file openid email profile';

/**
 * SEC-CRIT-01 Hardening: `drive.readonly` is permanently retired and aliased to `GOOGLE_DRIVE_MINIMAL_SCOPE`
 * (`drive.file` ONLY) so Sekundo NEVER requests read access to the user's entire Google Drive.
 */
export const GOOGLE_DRIVE_READONLY_DISCOVERY_SCOPE = GOOGLE_DRIVE_MINIMAL_SCOPE;

export type GoogleDriveDiscoveryMode = 'folder_sandbox_casa_free' | 'folder_sandbox_readonly';

const LOCAL_CLIENT_ID_STORAGE_KEY = 'sekundo:google_oauth_client_id_v1';
const LOCAL_DISCOVERY_MODE_STORAGE_KEY = 'sekundo:google_drive_discovery_mode_v1';
const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';

export interface GoogleDriveSession {
  accessToken: string;
  expiresAtMs: number;
  email: string;
  name: string;
  picture?: string;
  discoveryMode: GoogleDriveDiscoveryMode;
  grantedReadonlyDiscovery: boolean;
}

export interface RememberedGoogleAccount {
  email: string;
  name: string;
  picture?: string;
  discoveryMode: GoogleDriveDiscoveryMode;
  grantedReadonlyDiscovery: boolean;
  lastActiveAtMs: number;
}

// ---------------------------------------------------------------------------
// Encrypted IndexedDB Vault (non-extractable AES-256-GCM CryptoKey)
// Survives F5, tab close, browser restart & PC reboot with ZERO cleartext PII/tokens
// ---------------------------------------------------------------------------
const AUTH_VAULT_DB_NAME = 'sekundo_google_session_vault_v1';
const AUTH_VAULT_DB_VERSION = 1;
const AUTH_VAULT_STORE_KEYS = 'keys';
const AUTH_VAULT_STORE_ENVELOPES = 'envelopes';
const AUTH_VAULT_KEY_ID = 'device_aes_gcm_key_v1';
const AUTH_VAULT_ENVELOPE_ID = 'active_session_v1';

interface EncryptedVaultRecord {
  id: string;
  iv: Uint8Array;
  ciphertext: ArrayBuffer;
  savedAtMs: number;
}

interface VaultSessionPayload {
  session: GoogleDriveSession;
  savedAtMs: number;
}

function canUseEncryptedVault(): boolean {
  return (
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    typeof window.indexedDB !== 'undefined' &&
    Boolean(globalThis.crypto?.subtle)
  );
}

function openAuthVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(AUTH_VAULT_DB_NAME, AUTH_VAULT_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(AUTH_VAULT_STORE_KEYS)) {
        db.createObjectStore(AUTH_VAULT_STORE_KEYS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(AUTH_VAULT_STORE_ENVELOPES)) {
        db.createObjectStore(AUTH_VAULT_STORE_ENVELOPES, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB vault unavailable'));
  });
}

async function getOrCreateDeviceVaultKey(db: IDBDatabase): Promise<CryptoKey> {
  const existing = await new Promise<CryptoKey | null>((resolve) => {
    const tx = db.transaction(AUTH_VAULT_STORE_KEYS, 'readonly');
    const req = tx.objectStore(AUTH_VAULT_STORE_KEYS).get(AUTH_VAULT_KEY_ID);
    req.onsuccess = () => resolve((req.result?.key as CryptoKey) || null);
    req.onerror = () => resolve(null);
  });
  if (existing) return existing;

  const freshKey = await globalThis.crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false, // non-extractable device key!
    ['encrypt', 'decrypt']
  );

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(AUTH_VAULT_STORE_KEYS, 'readwrite');
    tx.objectStore(AUTH_VAULT_STORE_KEYS).put({ id: AUTH_VAULT_KEY_ID, key: freshKey });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  return freshKey;
}

function getVaultOriginAad(): Uint8Array<ArrayBuffer> {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'sekundo-vault-v1';
  const raw = new TextEncoder().encode(`sekundo:vault:v1:${origin}`);
  const out = new Uint8Array(new ArrayBuffer(raw.byteLength));
  out.set(raw);
  return out;
}

async function persistEncryptedGoogleSession(session: GoogleDriveSession): Promise<void> {
  if (!canUseEncryptedVault()) return;
  try {
    const db = await openAuthVaultDb();
    try {
      const key = await getOrCreateDeviceVaultKey(db);
      const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
      const nowMs = Date.now();
      const boundedSession: GoogleDriveSession = {
        ...session,
        discoveryMode: 'folder_sandbox_casa_free',
        grantedReadonlyDiscovery: false,
        expiresAtMs: Math.min(session.expiresAtMs, nowMs + 3600_000),
      };
      const payload: VaultSessionPayload = { session: boundedSession, savedAtMs: nowMs };
      const encoded = new TextEncoder().encode(JSON.stringify(payload));
      const ciphertext = await globalThis.crypto.subtle.encrypt(
        { name: 'AES-GCM', iv, additionalData: getVaultOriginAad() },
        key,
        encoded
      );
      const record: EncryptedVaultRecord = {
        id: AUTH_VAULT_ENVELOPE_ID,
        iv,
        ciphertext,
        savedAtMs: nowMs,
      };
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(AUTH_VAULT_STORE_ENVELOPES, 'readwrite');
        tx.objectStore(AUTH_VAULT_STORE_ENVELOPES).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  } catch {
    // Non-fatal if browser blocks IndexedDB in strict private mode
  }
}

async function readEncryptedGoogleSession(): Promise<VaultSessionPayload | null> {
  if (!canUseEncryptedVault()) return null;
  try {
    const db = await openAuthVaultDb();
    try {
      const key = await new Promise<CryptoKey | null>((resolve) => {
        const tx = db.transaction(AUTH_VAULT_STORE_KEYS, 'readonly');
        const req = tx.objectStore(AUTH_VAULT_STORE_KEYS).get(AUTH_VAULT_KEY_ID);
        req.onsuccess = () => resolve((req.result?.key as CryptoKey) || null);
        req.onerror = () => resolve(null);
      });
      if (!key) return null;

      const record = await new Promise<EncryptedVaultRecord | null>((resolve) => {
        const tx = db.transaction(AUTH_VAULT_STORE_ENVELOPES, 'readonly');
        const req = tx.objectStore(AUTH_VAULT_STORE_ENVELOPES).get(AUTH_VAULT_ENVELOPE_ID);
        req.onsuccess = () => resolve((req.result as EncryptedVaultRecord) || null);
        req.onerror = () => resolve(null);
      });
      if (!record?.iv || !record?.ciphertext) return null;

      const rawIv =
        record.iv instanceof Uint8Array ? record.iv : new Uint8Array(record.iv as ArrayBuffer);
      const ivBytes = new Uint8Array(rawIv.byteLength);
      ivBytes.set(rawIv);
      let plainBuf: ArrayBuffer;
      try {
        plainBuf = await globalThis.crypto.subtle.decrypt(
          { name: 'AES-GCM', iv: ivBytes, additionalData: getVaultOriginAad() },
          key,
          record.ciphertext
        );
      } catch {
        // Legacy pre-AAD vault entry fallback -> force clean re-encryption or discard if invalid
        plainBuf = await globalThis.crypto.subtle.decrypt(
          { name: 'AES-GCM', iv: ivBytes },
          key,
          record.ciphertext
        );
      }
      const jsonText = new TextDecoder().decode(plainBuf);
      const parsed = JSON.parse(jsonText) as VaultSessionPayload;
      if (!parsed?.session?.email) return null;
      // SEC-CRIT-01: Never restore any legacy session that carried broad `drive.readonly`
      if (parsed.session.grantedReadonlyDiscovery) {
        return {
          savedAtMs: parsed.savedAtMs,
          session: {
            ...parsed.session,
            accessToken: '',
            expiresAtMs: 0,
            discoveryMode: 'folder_sandbox_casa_free',
            grantedReadonlyDiscovery: false,
          },
        };
      }
      const maxValidExpiry = (parsed.savedAtMs || Date.now()) + 3600_000;
      parsed.session.expiresAtMs = Math.min(parsed.session.expiresAtMs, maxValidExpiry);
      return parsed;
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

async function clearEncryptedGoogleSession(): Promise<void> {
  if (!canUseEncryptedVault()) return;
  try {
    const db = await openAuthVaultDb();
    try {
      // Cryptographic erasure: destroy BOTH the encrypted envelope AND the device CryptoKey!
      await new Promise<void>((resolve) => {
        const tx = db.transaction(
          [AUTH_VAULT_STORE_ENVELOPES, AUTH_VAULT_STORE_KEYS],
          'readwrite'
        );
        tx.objectStore(AUTH_VAULT_STORE_ENVELOPES).delete(AUTH_VAULT_ENVELOPE_ID);
        tx.objectStore(AUTH_VAULT_STORE_KEYS).delete(AUTH_VAULT_KEY_ID);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } finally {
      db.close();
    }
  } catch {
    // ignore cleanup error
  }
}

function emitGoogleSessionChanged(): void {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent('sekundo:google_session_changed'));
    } catch {
      // ignore
    }
  }
}

let rememberedAccount: RememberedGoogleAccount | null = null;
let restoreVaultPromise: Promise<{
  session: GoogleDriveSession | null;
  remembered: RememberedGoogleAccount | null;
}> | null = null;

type DriveAccountResetListener = () => void | Promise<void>;
const accountResetListeners = new Set<DriveAccountResetListener>();

/**
 * Registers an async cleanup callback invoked whenever the user signs out of Google Drive
 * or switches to a different Google account (HIGH-01: prevents cross-account cache leakage).
 */
export function registerGoogleDriveAccountResetListener(
  listener: DriveAccountResetListener
): () => void {
  accountResetListeners.add(listener);
  return () => {
    accountResetListeners.delete(listener);
  };
}

/**
 * Synchronously purges ALL Google Drive spreadsheet caches, bindings, metadata, and
 * Drive-linked engine keys from Web localStorage without touching Local-Only PC bases (HIGH-01 + SEC-HIGH-03).
 */
export function clearAllDriveWebLocalCachesSync(): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.localStorage) return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k) continue;
      if (
        k === 'sekundo:drive_space_bindings_v1' ||
        k === 'sekundo:drive_file_bindings_v2' ||
        k === 'sekundo:drive_folder_diag_summary_v1' ||
        k === LOCAL_DISCOVERY_MODE_STORAGE_KEY ||
        k.startsWith('sekundo:drive_base_snapshot_v1:') ||
        k.startsWith('sekundo:drive_event_participants_v1:') ||
        k.startsWith('sekundo:drive_pinned_root_v1:') ||
        k.startsWith('sekundo:drive_host_digests_v2:') ||
        k.startsWith('sekundo:drive_manual_engines_v1:') ||
        k.startsWith('sekundo:cap_blob:') ||
        k.startsWith('sekundo_event_drive_') ||
        k.startsWith('sekundo_skeleton_drive_') ||
        k.startsWith('sekundo_roster_swaps_drive_') ||
        k.startsWith('sekundo_ros_drive_') ||
        k.startsWith('sekundo_tournament_drive_') ||
        k.startsWith('sekundo_ics_drive_') ||
        k.startsWith('sekundo_files_drive_') ||
        k.startsWith('sekundo_sdoc_tpl_studio_drive_') ||
        k.startsWith('sekundo:activity_log_v1:drive_') ||
        k.startsWith('sekundo:ledger_v1:drive_')
      ) {
        keysToRemove.push(k);
      } else if (k === 'sekundo:last_active_event_id_v1') {
        const val = String(window.localStorage.getItem(k) || '');
        if (val.startsWith('drive_')) {
          keysToRemove.push(k);
        }
      }
    }
    for (const k of keysToRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // ignore storage errors
  }
}

function triggerDriveAccountResetCleanup(): void {
  clearAllDriveWebLocalCachesSync();
  for (const listener of accountResetListeners) {
    try {
      void listener();
    } catch {
      // ignore listener errors
    }
  }
}

export function getRememberedGoogleAccount(): RememberedGoogleAccount | null {
  return rememberedAccount;
}

/**
 * SEC-CRIT-01: Strictly locked to `folder_sandbox_casa_free` (`drive.file` ONLY).
 * Removes any legacy `folder_sandbox_readonly` preference so Sekundo never requests
 * whole-Drive `drive.readonly` access.
 */
export function getConfiguredDriveDiscoveryMode(): GoogleDriveDiscoveryMode {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
    try {
      const saved = String(window.localStorage.getItem(LOCAL_DISCOVERY_MODE_STORAGE_KEY) || '').trim();
      if (saved && saved !== 'folder_sandbox_casa_free') {
        window.localStorage.removeItem(LOCAL_DISCOVERY_MODE_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }
  return 'folder_sandbox_casa_free';
}

export function saveLocalDriveDiscoveryMode(_mode: GoogleDriveDiscoveryMode): void {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(LOCAL_DISCOVERY_MODE_STORAGE_KEY, 'folder_sandbox_casa_free');
    } catch {
      // ignore storage quota
    }
  }
}

// Strictly in-RAM OAuth session & optional Picker API key (zero localStorage persistence of keys/tokens)
let activeRamSession: GoogleDriveSession | null = null;
let activeRamPickerApiKey = '';
let gisLoadPromise: Promise<void> | null = null;

export function getConfiguredGoogleClientId(): string {
  const envId = String(process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID || '').trim();
  if (envId) return envId;
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
    try {
      return String(window.localStorage.getItem(LOCAL_CLIENT_ID_STORAGE_KEY) || '').trim();
    } catch {
      return '';
    }
  }
  return '';
}

export function saveLocalGoogleClientId(clientId: string): void {
  const clean = String(clientId || '').trim();
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
    try {
      if (clean) window.localStorage.setItem(LOCAL_CLIENT_ID_STORAGE_KEY, clean);
      else window.localStorage.removeItem(LOCAL_CLIENT_ID_STORAGE_KEY);
    } catch {
      // ignore storage quota
    }
  }
}

/**
 * Optional Google Picker API Key (kept strictly in RAM or build-time env — never written to localStorage).
 * Enables 1-click Google Picker so invited guests can authorize shared spreadsheets under `drive.file`.
 */
export function getConfiguredGooglePickerApiKey(): string {
  const envKey = String(process.env.EXPO_PUBLIC_GOOGLE_PICKER_API_KEY || '').trim();
  if (envKey) return envKey;
  return activeRamPickerApiKey;
}

export function saveLocalGooglePickerApiKey(apiKey: string): void {
  activeRamPickerApiKey = String(apiKey || '').trim();
}

/**
 * Extracts the numeric Google Cloud Project Number (`appId` required by Google Picker under `drive.file`)
 * directly from the OAuth Web Client ID prefix (`<PROJECT_NUMBER>-<hash>.apps.googleusercontent.com`).
 */
export function extractGoogleCloudProjectNumberFromClientId(clientId: string): string {
  const clean = String(clientId || '').trim();
  const dashIdx = clean.indexOf('-');
  if (dashIdx <= 0) return '';
  const prefix = clean.slice(0, dashIdx);
  return /^\d{6,20}$/.test(prefix) ? prefix : '';
}

export function getActiveGoogleDriveSession(): GoogleDriveSession | null {
  if (!activeRamSession) return null;
  if (Date.now() >= activeRamSession.expiresAtMs - 30_000) {
    activeRamSession = null;
    return null;
  }
  return activeRamSession;
}

export function signOutGoogleDriveSession(): void {
  const token = activeRamSession?.accessToken;
  activeRamSession = null;
  rememberedAccount = null;
  restoreVaultPromise = null;
  void clearEncryptedGoogleSession();
  // HIGH-01 Fix: Wipe all cached Drive bindings, snapshots, participants & drive_* events on logout
  triggerDriveAccountResetCleanup();
  emitGoogleSessionChanged();
  if (Platform.OS === 'web' && typeof window !== 'undefined' && token) {
    const g = (window as any).google;
    try {
      g?.accounts?.oauth2?.revoke?.(token, () => {});
    } catch {
      // ignore revoke error
    }
  }
}

/**
 * Restores the encrypted Google session from IndexedDB after F5, tab reopen, or PC reboot.
 * - If the OAuth access token is still valid (< ~1h since last auth/renewal), restores `session` immediately.
 * - If the token expired after a long reboot/gap, restores `remembered` account identity so the UI
 *   keeps the user recognized and renews cleanly with `prompt: ''` + `hint: email`.
 */
export async function restorePersistedGoogleDriveSession(): Promise<{
  session: GoogleDriveSession | null;
  remembered: RememberedGoogleAccount | null;
}> {
  const existing = getActiveGoogleDriveSession();
  if (existing) {
    return { session: existing, remembered: rememberedAccount };
  }
  if (restoreVaultPromise) return restoreVaultPromise;

  restoreVaultPromise = (async () => {
    const payload = await readEncryptedGoogleSession();
    if (!payload?.session) {
      return { session: null, remembered: rememberedAccount };
    }
    const stored = payload.session;
    rememberedAccount = {
      email: stored.email,
      name: stored.name,
      picture: stored.picture,
      discoveryMode: stored.discoveryMode,
      grantedReadonlyDiscovery: stored.grantedReadonlyDiscovery,
      lastActiveAtMs: payload.savedAtMs || Date.now(),
    };

    if (stored.accessToken && Date.now() < stored.expiresAtMs - 30_000) {
      activeRamSession = stored;
      emitGoogleSessionChanged();
      return { session: stored, remembered: rememberedAccount };
    }
    return { session: null, remembered: rememberedAccount };
  })().finally(() => {
    restoreVaultPromise = null;
  });

  return restoreVaultPromise;
}

/**
 * Ensures a fresh, valid Google Drive session:
 * 1. Returns active RAM session if still valid.
 * 2. Restores encrypted IndexedDB session (survives F5 / restart).
 * 3. If the 1-hour access token expired (e.g. after PC shutdown/next day), silently renews
 *    using GIS `prompt: ''` + `hint: rememberedAccount.email` without forcing re-consent!
 */
export async function ensureFreshGoogleDriveSession(options: {
  clientIdOverride?: string;
  discoveryModeOverride?: GoogleDriveDiscoveryMode;
  forceSelectAccount?: boolean;
} = {}): Promise<GoogleDriveSession> {
  if (!options.forceSelectAccount) {
    const restored = await restorePersistedGoogleDriveSession();
    if (
      restored.session &&
      (options.discoveryModeOverride !== 'folder_sandbox_readonly' ||
        restored.session.grantedReadonlyDiscovery)
    ) {
      return restored.session;
    }
  }
  return await signInWithGoogleDrive({
    clientIdOverride: options.clientIdOverride,
    forceSelectAccount: options.forceSelectAccount,
    discoveryModeOverride: options.discoveryModeOverride || rememberedAccount?.discoveryMode,
    loginHint: !options.forceSelectAccount ? rememberedAccount?.email : undefined,
    preferSilentRenewal: !options.forceSelectAccount && Boolean(rememberedAccount?.email),
  });
}

function loadGoogleIdentityScript(): Promise<void> {
  if (Platform.OS !== 'web' || typeof document === 'undefined') {
    return Promise.reject(
      new Error('Login Google Drive integrado está disponível na versão Web/PWA do Sekundo.')
    );
  }
  if ((window as any).google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector(`script[src="${GIS_SCRIPT_URL}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => reject(new Error('Não foi possível carregar o SDK oficial do Google Identity Services.')),
        { once: true }
      );
      return;
    }
    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisLoadPromise = null;
      reject(new Error('Falha de rede ao carregar o SDK oficial do Google (accounts.google.com).'));
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

async function fetchGoogleUserProfile(
  accessToken: string
): Promise<{ email: string; name: string; picture?: string }> {
  const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    return { email: '', name: 'Conta Google' };
  }
  const data = (await res.json()) as Record<string, any>;
  return {
    email: String(data.email || '').trim().toLowerCase(),
    name: String(data.name || data.email || 'Conta Google').trim(),
    picture: typeof data.picture === 'string' ? data.picture : undefined,
  };
}

/**
 * Triggers interactive Google OAuth 2.0 login (mandatory email identity) with `drive.file` scope.
 */
export async function signInWithGoogleDrive(options: {
  clientIdOverride?: string;
  forceSelectAccount?: boolean;
  discoveryModeOverride?: GoogleDriveDiscoveryMode;
  loginHint?: string;
  preferSilentRenewal?: boolean;
} = {}): Promise<GoogleDriveSession> {
  const targetMode: GoogleDriveDiscoveryMode =
    options.discoveryModeOverride || getConfiguredDriveDiscoveryMode();

  if (!options.forceSelectAccount) {
    const restored = await restorePersistedGoogleDriveSession();
    if (
      restored.session &&
      (targetMode === 'folder_sandbox_casa_free' || restored.session.grantedReadonlyDiscovery)
    ) {
      return restored.session;
    }
  }

  const clientId = String(options.clientIdOverride || getConfiguredGoogleClientId()).trim();
  if (!clientId || !clientId.endsWith('.apps.googleusercontent.com')) {
    throw new Error(
      'Configure primeiro o Google OAuth Client ID (terminado em .apps.googleusercontent.com) no painel de configuração.'
    );
  }

  await loadGoogleIdentityScript();
  // SEC-CRIT-01: ALWAYS request strictly `drive.file openid email profile` — NEVER `drive.readonly` or full `drive`!
  const requestedScope = GOOGLE_DRIVE_MINIMAL_SCOPE;
  const effectiveHint =
    !options.forceSelectAccount
      ? String(options.loginHint || rememberedAccount?.email || '').trim().toLowerCase()
      : '';

  const tokenResp = await new Promise<{
    access_token: string;
    expires_in?: number;
    grantedReadonlyDiscovery: boolean;
  }>(
    (resolve, reject) => {
      const oauth2 = (window as any).google?.accounts?.oauth2;
      if (!oauth2?.initTokenClient) {
        reject(new Error('Google Identity Services não inicializou corretamente neste navegador.'));
        return;
      }
      const tokenClient = oauth2.initTokenClient({
        client_id: clientId,
        scope: requestedScope,
        // SEC-CRIT-01: `include_granted_scopes: false` prevents Google from silently re-attaching
        // previously granted broad scopes (`drive.readonly` / `drive`) onto new tokens!
        include_granted_scopes: false,
        ...(effectiveHint ? { hint: effectiveHint } : {}),
        callback: (resp: any) => {
          if (resp?.error) {
            reject(
              new Error(
                resp.error === 'access_denied'
                  ? 'Permissão negada pelo usuário no login Google.'
                  : `Erro OAuth Google: ${resp.error_description || resp.error}`
              )
            );
            return;
          }
          if (!resp?.access_token) {
            reject(new Error('Google não retornou token de acesso válido.'));
            return;
          }
          const grantedScopeStr = String(resp?.scope || '');
          const hasDriveFile =
            typeof oauth2.hasGrantedAllScopes === 'function'
              ? Boolean(
                  oauth2.hasGrantedAllScopes(resp, 'https://www.googleapis.com/auth/drive.file')
                )
              : grantedScopeStr.includes('https://www.googleapis.com/auth/drive.file');
          if (!hasDriveFile) {
            reject(
              new Error(
                'Marque a caixinha de permissão mínima (drive.file) do Google Drive antes de clicar em Continuar.'
              )
            );
            return;
          }
          resolve({
            access_token: String(resp.access_token),
            expires_in: Math.min(Number(resp.expires_in || 3500), 3600),
            grantedReadonlyDiscovery: false,
          });
        },
        error_callback: (err: any) => {
          reject(
            new Error(
              err?.type === 'popup_closed'
                ? 'Janela de login Google fechada antes de concluir.'
                : `Falha no popup de autenticação Google (${err?.type || 'desconhecido'}).`
            )
          );
        },
      });
      const promptValue = options.forceSelectAccount
        ? 'select_account consent'
        : options.preferSilentRenewal && effectiveHint
          ? ''
          : effectiveHint
            ? ''
            : 'consent';
      tokenClient.requestAccessToken({
        prompt: promptValue,
        ...(effectiveHint ? { hint: effectiveHint } : {}),
      });
    }
  );

  const previousEmail = (activeRamSession?.email || rememberedAccount?.email || '').trim().toLowerCase();
  const profile = await fetchGoogleUserProfile(tokenResp.access_token);
  const session: GoogleDriveSession = {
    accessToken: tokenResp.access_token,
    expiresAtMs: Date.now() + Math.max(300, Math.min(tokenResp.expires_in || 3500, 3600)) * 1000,
    email: profile.email || effectiveHint,
    name: profile.name,
    picture: profile.picture,
    discoveryMode: 'folder_sandbox_casa_free',
    grantedReadonlyDiscovery: false,
  };
  // HIGH-01 Fix: Switching Google accounts on a shared browser wipes previous account's Drive caches
  if (previousEmail && session.email && previousEmail !== session.email) {
    triggerDriveAccountResetCleanup();
  }
  activeRamSession = session;
  rememberedAccount = {
    email: session.email,
    name: session.name,
    picture: session.picture,
    discoveryMode: session.discoveryMode,
    grantedReadonlyDiscovery: session.grantedReadonlyDiscovery,
    lastActiveAtMs: Date.now(),
  };
  await persistEncryptedGoogleSession(session);
  emitGoogleSessionChanged();
  return session;
}
