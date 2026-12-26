/**
 * Sekundo — Token Generator
 *
 * Generates shareable encrypted tokens for the Hybrid Data Transport
 * Architecture. Handles the Horizon Window packaging and URL construction.
 */

import type { EventState, RolloverSnapshot } from '../events/types';
import type { FlatRegistry } from '../skeleton/types';
import type { ParticipantProfile } from '../roster/participantDirectory';
import type { ActivityLogEntry } from '../audit/activityLogEngine';
import {
  computePinVerifierHash,
  computePinVerifierHashAsync,
  isPbkdf2PinVerifier,
} from '../auth/privilegeAccessGuard';
import { encryptForURL, decryptFromURL } from './symmetric';

// ---------------------------------------------------------------------------
// Horizon Window
// ---------------------------------------------------------------------------

/** Maximum number of weeks of history included in the Horizon Window. */
const HORIZON_WEEKS = 2;

export interface GenerateTokenOptions {
  /** Privilege Matrix roster embedded in the encrypted payload for zero-trust registration verification */
  privilegeRoster?: ParticipantProfile[];
  /** Ephemeral simultaneous collaboration room ID */
  roomId?: string;
  /** Ed25519 verification public key (base64url) enforcing signed admin mutations in live collab rooms (C-03) */
  verifyPub?: string;
  /** Initial immutable activity log trail */
  activityLog?: ActivityLogEntry[];
  /** Access mode for the link: `'read'` strips all PIN verifiers from transport payloads */
  mode?: 'read' | 'edit';
}

/**
 * Strips plaintext `accessPin` from every participant profile before transport/serialization.
 * When `stripVerifiers: true` (read-only viewer links), strips `pinVerifierHash` as well so
 * no offline PIN cracking material is exposed to read-only viewers.
 */
export function sanitizePrivilegeRosterForTransport(
  roster: ParticipantProfile[] | undefined,
  opts?: { stripVerifiers?: boolean }
): ParticipantProfile[] | undefined {
  if (!roster) return undefined;
  return roster.map((p) => {
    const { accessPin, pinVerifierHash, ...rest } = p;
    if (opts?.stripVerifiers) {
      return { ...rest };
    }
    const hash =
      pinVerifierHash ||
      (accessPin ? computePinVerifierHash(accessPin, rest.id) : undefined);
    return hash ? { ...rest, pinVerifierHash: hash } : { ...rest };
  });
}

/**
 * Async Phase 2 transport sanitizer:
 * - For `mode === 'read'`: strips BOTH `accessPin` AND `pinVerifierHash` completely.
 * - For `mode === 'edit'` (or default interactive links): upgrades plaintext `accessPin`
 *   to salted PBKDF2-HMAC-SHA256 (`pvh2$...`) so zero fast-hash verifiers leave the device.
 */
export async function sanitizePrivilegeRosterForTransportAsync(
  roster: ParticipantProfile[] | undefined,
  opts?: { mode?: 'read' | 'edit' }
): Promise<ParticipantProfile[] | undefined> {
  if (!roster) return undefined;
  const isReadOnly = opts?.mode === 'read';
  const out: ParticipantProfile[] = [];
  for (const p of roster) {
    const { accessPin, pinVerifierHash, ...rest } = p;
    if (isReadOnly) {
      out.push({ ...rest });
      continue;
    }
    if (pinVerifierHash && isPbkdf2PinVerifier(pinVerifierHash)) {
      out.push({ ...rest, pinVerifierHash });
      continue;
    }
    if (accessPin && globalThis.crypto?.subtle) {
      const strongHash = await computePinVerifierHashAsync(accessPin, rest.id);
      out.push({ ...rest, pinVerifierHash: strongHash });
      continue;
    }
    const fallback =
      pinVerifierHash ||
      (accessPin ? computePinVerifierHash(accessPin, rest.id) : undefined);
    out.push(fallback ? { ...rest, pinVerifierHash: fallback } : { ...rest });
  }
  return out;
}

/**
 * The payload packaged into the shareable link.
 * Contains only what the viewer needs for the immediate context.
 */
export interface HorizonPayload {
  /** Event container ID */
  eventId?: string;
  /** Event configuration. */
  eventName: string;
  eventFrequency: string;

  /** Current active skeleton. */
  skeleton: FlatRegistry;

  /** Recent archive snapshots (last N weeks/periods). */
  recentHistory: RolloverSnapshot[];

  /** Privilege Matrix roster for Identity Gate & `👑 Selo Admin` RBAC enforcement */
  privilegeRoster?: ParticipantProfile[];

  /** Simultaneous collaboration room ID */
  roomId?: string;

  /** Ed25519 public key enforcing cryptographic admin signatures on room mutations (C-03) */
  verifyPub?: string;

  /** Initial activity log entries */
  activityLog?: ActivityLogEntry[];

  /** Timestamp when this token was generated. */
  generatedAt: string;

  /** Version tag for forward compatibility. */
  version: number;
}

/**
 * Build the Horizon Window payload from event state.
 *
 * @param state - The full event state from localStorage.
 * @param currentSkeleton - The current active flat skeleton registry.
 * @param options - Optional privilege roster, roomId, and activity log.
 * @returns The packaged payload ready for encryption.
 */
export function buildHorizonPayload(
  state: EventState,
  currentSkeleton: FlatRegistry,
  options?: GenerateTokenOptions
): HorizonPayload {
  // Take only the most recent N snapshots
  const recentHistory = state.archive.slice(-HORIZON_WEEKS);

  // Redact plaintext accessPin (and strip verifiers completely for read-only viewer links)
  const sanitizedRoster = sanitizePrivilegeRosterForTransport(options?.privilegeRoster, {
    stripVerifiers: options?.mode === 'read',
  });

  return {
    eventId: state.config.id,
    eventName: state.config.name,
    eventFrequency: state.config.frequency,
    skeleton: currentSkeleton,
    recentHistory,
    privilegeRoster: sanitizedRoster,
    roomId: options?.roomId,
    ...(options?.verifyPub ? { verifyPub: options.verifyPub } : {}),
    activityLog: options?.activityLog,
    generatedAt: new Date().toISOString(),
    version: sanitizedRoster ? 2 : 1,
  };
}

// ---------------------------------------------------------------------------
// Token Generation
// ---------------------------------------------------------------------------

/**
 * Generate an encrypted shareable token from event state.
 *
 * @param state - The full event state.
 * @param skeleton - Current active skeleton.
 * @param passphrase - Admin-chosen passphrase (shared out-of-band).
 * @param options - Optional privilege roster, roomId, and activity log.
 * @returns URL-safe Base64 token string.
 */
export async function generateToken(
  state: EventState,
  skeleton: FlatRegistry,
  passphrase: string,
  options?: GenerateTokenOptions
): Promise<string> {
  const sanitizedRoster = options?.privilegeRoster
    ? await sanitizePrivilegeRosterForTransportAsync(options.privilegeRoster, {
        mode: options.mode,
      })
    : undefined;
  const payload = buildHorizonPayload(state, skeleton, {
    ...options,
    privilegeRoster: sanitizedRoster,
  });
  return encryptForURL(payload, passphrase);
}

/**
 * Decode and decrypt a shareable token back to a HorizonPayload.
 *
 * @param token - The URL-safe Base64 token string.
 * @param passphrase - The passphrase shared by the admin.
 * @returns The decrypted HorizonPayload.
 * @throws {Error} If the passphrase is wrong or the token is corrupted.
 */
export async function decodeToken(
  token: string,
  passphrase: string
): Promise<HorizonPayload> {
  const data = await decryptFromURL(token, passphrase);
  return data as HorizonPayload;
}

// ---------------------------------------------------------------------------
// URL Construction
// ---------------------------------------------------------------------------

/**
 * Build a complete shareable URL with the encrypted token in the fragment.
 * The fragment (`#`) ensures the payload never touches the server.
 *
 * @param baseUrl - The app's base URL (e.g., "https://sekundo.app").
 * @param token - The encrypted token from generateToken().
 * @returns Full URL string.
 *
 * @example
 * buildShareURL("https://sekundo.app", token)
 * // → "https://sekundo.app/#/view?data=aBcDeFgH..."
 */
export function buildShareURL(baseUrl: string, token: string, roomId?: string): string {
  // Strip trailing slash
  let base = baseUrl.replace(/\/+$/, '');
  if (/^https?:\/\/(www\.)?heisslab\.com\.br$/i.test(base)) {
    base = `${base}/laboratorio/sekundo`;
  }
  const roomQuery = roomId ? `&room=${encodeURIComponent(roomId)}` : '';
  return `${base}/#/view?data=${token}${roomQuery}`;
}

/**
 * Extract the encrypted token from a shareable URL.
 * Supports `#/view?data=...`, `#data=...`, and `?data=...` query strings.
 *
 * @param url - The full URL string.
 * @returns The token string, or null if not found.
 */
export function extractTokenFromURL(url: string): string | null {
  try {
    const trimmed = (url || '').trim();
    if (!trimmed) return null;

    if (trimmed.includes('#')) {
      const hashPart = trimmed.split('#')[1] || '';
      const cleanHash = hashPart.replace(/^\/?view\??/, '');
      const hashParams = new URLSearchParams(cleanHash);
      const fromHash = hashParams.get('data');
      if (fromHash) return fromHash;
    }

    if (trimmed.includes('?')) {
      const queryPart = trimmed.split('#')[0].split('?')[1] || '';
      const queryParams = new URLSearchParams(queryPart);
      const fromQuery = queryParams.get('data');
      if (fromQuery) return fromQuery;
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Extract the collaborative room ID (`room`) from a shareable URL.
 * Supports `#/view?data=...&room=...` and `?room=...` query strings.
 *
 * @param url - The full URL string.
 * @returns The room ID string, or null if not found.
 */
export function extractRoomFromURL(url: string): string | null {
  try {
    const trimmed = (url || '').trim();
    if (!trimmed) return null;

    if (trimmed.includes('#')) {
      const hashPart = trimmed.split('#')[1] || '';
      const cleanHash = hashPart.replace(/^\/?view\??/, '');
      const hashParams = new URLSearchParams(cleanHash);
      const fromHash = hashParams.get('room');
      if (fromHash) return fromHash;
    }

    if (trimmed.includes('?')) {
      const queryPart = trimmed.split('#')[0].split('?')[1] || '';
      const queryParams = new URLSearchParams(queryPart);
      const fromQuery = queryParams.get('room');
      if (fromQuery) return fromQuery;
    }

    return null;
  } catch {
    return null;
  }
}
