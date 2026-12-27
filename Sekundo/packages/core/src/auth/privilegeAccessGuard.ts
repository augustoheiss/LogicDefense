/**
 * Sekundo — Roster-Backed Zero-Trust Admission Gate & RBAC Hierarchy (`👑 Selo Admin`)
 *
 * Implements:
 * 1. First-Time Registration Confirmation Gate (`verifyParticipantAdmission`):
 *    - Validates Full Name (`fullName`), Operational Group (`groupTag`), and Individual PIN (`pin`)
 *      against the event's Privilege Matrix (`ParticipantProfile[]`).
 *    - Enforces the Privilege Eligibility Invariant: if a person's name is NOT in the Privilege List
 *      OR has ZERO active privileges (`activeCapabilityCount === 0`), they are strictly blocked
 *      from viewing any spreadsheet (`UNAUTHORIZED`).
 * 2. Two-Tier Authorized Spreadsheet Hierarchy:
 *    - `ADMIN_SEAL` (`👑 Selo Admin` active in Privilege List): Full permission to view all sheets,
 *      edit cells/nodes simultaneously, export spreadsheets (CSV Geral, Granular CSV, PDF, YAML),
 *      and manage the Privilege Matrix & Activity Log.
 *    - `VIEWER` (Registered in Privilege List with >= 1 active privilege, but WITHOUT `👑 Selo Admin`):
 *      Can consult/view any spreadsheet in real time, but is strictly forbidden from editing any
 *      information or exporting any spreadsheet.
 * 3. Persistent Trusted Device Session with Explicit Logout & Quick PIN Lock:
 *    - Once confirmed on first access, the session is persisted on the device so the user does not
 *      have to re-enter Name + Group + PIN on every visit.
 *    - Supports explicit `logoutSession` (clearing identity so another user on the same device must
 *      confirm registration) and `lockSessionWithPin` / `unlockSessionWithPin` for shared device safety.
 *
 * Skills: agency-software-architect, agency-code-reviewer
 */

import {
  type ParticipantProfile,
  normalizePersonKey,
} from '../roster/participantDirectory';

export type SpreadsheetAccessRole = 'ADMIN_SEAL' | 'VIEWER' | 'UNAUTHORIZED';

export type SpreadsheetPermissionAction =
  | 'VIEW_SPREADSHEET'
  | 'EDIT_SPREADSHEET'
  | 'ADD_OR_DELETE_NODE'
  | 'EXPORT_SPREADSHEET'
  | 'MANAGE_PRIVILEGES'
  | 'VIEW_FULL_AUDIT_LOG'
  | 'EXPORT_AUDIT_LOG';

export type AdmissionRejectionReason =
  | 'EMPTY_FIELDS'
  | 'NOT_IN_PRIVILEGE_LIST'
  | 'INACTIVE_PARTICIPANT'
  | 'ZERO_ACTIVE_PRIVILEGES'
  | 'GROUP_MISMATCH'
  | 'PIN_MISMATCH';

export interface CollaborativeGovernancePolicy {
  requireAtLeastOneActivePrivilege: boolean;
  requireGroupMatch: boolean;
  requirePinMatch: boolean;
  rolePermissions: Record<SpreadsheetAccessRole, SpreadsheetPermissionAction[]>;
}

/**
 * Declarative Metadata Policy (Anti-Dodo Code: Abstractions in Code, Details in Metadata)
 */
export const COLLAB_GOVERNANCE_POLICY: CollaborativeGovernancePolicy = {
  requireAtLeastOneActivePrivilege: true,
  requireGroupMatch: true,
  requirePinMatch: true,
  rolePermissions: {
    ADMIN_SEAL: [
      'VIEW_SPREADSHEET',
      'EDIT_SPREADSHEET',
      'ADD_OR_DELETE_NODE',
      'EXPORT_SPREADSHEET',
      'MANAGE_PRIVILEGES',
      'VIEW_FULL_AUDIT_LOG',
      'EXPORT_AUDIT_LOG',
    ],
    VIEWER: ['VIEW_SPREADSHEET'],
    UNAUTHORIZED: [],
  },
};

export interface SpreadsheetPermissionsSummary {
  canViewSpreadsheet: boolean;
  canEditSpreadsheet: boolean;
  canMutateStructure: boolean;
  canExportSpreadsheet: boolean;
  canManagePrivileges: boolean;
  canViewFullAuditLog: boolean;
}

export interface AuthenticatedSessionPrincipal {
  sessionId: string;
  eventId: string;
  participantId: string;
  fullName: string;
  groupTag: string;
  role: SpreadsheetAccessRole;
  hasAdminSeal: boolean;
  activePrivilegeCount: number;
  activePrivilegeKeys: string[];
  confirmedAt: string;
  lastActiveAt: string;
  /** True when the user clicked "🔒 Bloquear Tela" on a shared device; requires only PIN to unlock */
  isPinLocked?: boolean;
  /** Masked or hashed PIN verifier for quick unlock without storing raw secrets in network packets */
  pinVerifierHash: string;
  permissions: SpreadsheetPermissionsSummary;
}

export interface AdmissionVerificationInput {
  fullName: string;
  groupTag: string;
  pin: string;
  eventId?: string;
}

export interface AdmissionVerificationResult {
  allowed: boolean;
  role: SpreadsheetAccessRole;
  principal?: AuthenticatedSessionPrincipal;
  rejectionReason?: AdmissionRejectionReason;
  errorMessage?: string;
  matchedParticipant?: ParticipantProfile;
}

/**
 * Versioned PBKDF2-HMAC-SHA256 PIN verifier prefix (`pvh2$<iterations>$<saltHex>$<hashHex>`).
 */
export const PBKDF2_PIN_PREFIX = 'pvh2$';
export const PBKDF2_PIN_ITERATIONS = 100_000;
const MIN_PBKDF2_PIN_ITERATIONS = 10_000;
const MAX_PBKDF2_PIN_ITERATIONS = 1_000_000;

function constantTimeEqualStrings(a: string, b: string): boolean {
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array | null {
  if (!/^[0-9a-f]+$/i.test(hex) || hex.length % 2 !== 0) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function isPbkdf2PinVerifier(verifier: string | undefined | null): boolean {
  return typeof verifier === 'string' && verifier.startsWith(PBKDF2_PIN_PREFIX);
}

/**
 * Lightweight legacy synchronous hash for client-side PIN verification (FNV-1a 64-bit hex).
 * Kept for backwards compatibility with legacy sync callers; new flows should prefer
 * `computePinVerifierHashAsync` (salted PBKDF2-HMAC-SHA256).
 */
export function computePinVerifierHash(rawPin: string, participantId: string = ''): string {
  const clean = `${normalizePersonKey(participantId)}::${(rawPin || '').trim()}`;
  let h1 = 0xdeadbeef ^ clean.length;
  let h2 = 0x41c6ce57 ^ clean.length;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `pvh_${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

/**
 * Cryptographically strong per-participant salted PBKDF2-HMAC-SHA256 PIN verifier.
 * Output format: `pvh2$<iterations>$<16-byte-salt-hex>$<32-byte-hash-hex>`.
 */
export async function computePinVerifierHashAsync(
  rawPin: string,
  participantId: string = '',
  opts?: { saltHex?: string; iterations?: number }
): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle || typeof globalThis.crypto?.getRandomValues !== 'function') {
    throw new Error('WebCrypto SubtleCrypto unavailable: cannot compute PBKDF2-HMAC-SHA256 PIN verifier.');
  }
  const iterations = Math.trunc(opts?.iterations ?? PBKDF2_PIN_ITERATIONS);
  if (
    !Number.isFinite(iterations) ||
    iterations < MIN_PBKDF2_PIN_ITERATIONS ||
    iterations > MAX_PBKDF2_PIN_ITERATIONS
  ) {
    throw new Error(`Invalid PBKDF2 iteration count: ${iterations}`);
  }
  let saltBytes: Uint8Array;
  if (opts?.saltHex) {
    const parsed = hexToBytes(opts.saltHex);
    if (!parsed || parsed.length < 16) {
      throw new Error('Invalid PBKDF2 salt hex (minimum 16 bytes required).');
    }
    saltBytes = parsed;
  } else {
    const freshSalt = new Uint8Array(16);
    globalThis.crypto.getRandomValues(freshSalt);
    saltBytes = freshSalt;
  }
  const inputStr = `${normalizePersonKey(participantId)}::${(rawPin || '').trim()}`;
  const keyMaterial = await subtle.importKey(
    'raw',
    new TextEncoder().encode(inputStr),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const derived = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: saltBytes as unknown as BufferSource,
      iterations,
    },
    keyMaterial,
    256
  );
  return `${PBKDF2_PIN_PREFIX}${iterations}$${bytesToHex(saltBytes)}$${bytesToHex(new Uint8Array(derived))}`;
}

/**
 * Verifies a candidate PIN against either a Phase 2 PBKDF2-HMAC-SHA256 verifier (`pvh2$...`)
 * or a legacy FNV-1a verifier (`pvh_...`) in constant time.
 */
export async function verifyPinVerifierAsync(
  rawPin: string,
  participantId: string,
  storedVerifier: string
): Promise<boolean> {
  const cleanStored = (storedVerifier || '').trim();
  if (!cleanStored) return false;
  if (cleanStored.startsWith(PBKDF2_PIN_PREFIX)) {
    const parts = cleanStored.split('$');
    if (parts.length !== 4 || parts[0] !== 'pvh2') return false;
    const iterations = Number(parts[1]);
    const saltHex = parts[2];
    const expectedHex = parts[3];
    if (
      !Number.isInteger(iterations) ||
      iterations < MIN_PBKDF2_PIN_ITERATIONS ||
      iterations > MAX_PBKDF2_PIN_ITERATIONS ||
      !/^[0-9a-f]{32,}$/i.test(saltHex) ||
      !/^[0-9a-f]{64}$/i.test(expectedHex)
    ) {
      return false;
    }
    const computed = await computePinVerifierHashAsync(rawPin, participantId, {
      saltHex,
      iterations,
    });
    return constantTimeEqualStrings(computed, cleanStored);
  }
  const legacyCandidate = computePinVerifierHash(rawPin, participantId);
  return constantTimeEqualStrings(legacyCandidate, cleanStored);
}

/**
 * Counts how many active privileges (`true` flags in `capabilities`) a participant holds.
 */
export function getActivePrivilegeKeys(profile?: ParticipantProfile | null): string[] {
  if (!profile) return [];
  const activeKeys: string[] = [];
  if (profile.capabilities && typeof profile.capabilities === 'object') {
    for (const [key, enabled] of Object.entries(profile.capabilities)) {
      if (enabled === true && key !== 'cap_selo_admin' && key !== 'selo_admin') {
        activeKeys.push(key);
      }
    }
  }
  if (activeKeys.length === 0 && Array.isArray(profile.capabilityTags)) {
    for (const tag of profile.capabilityTags) {
      const clean = (tag || '').trim();
      if (clean && !/^(selo_admin|admin|👑)$/i.test(clean)) {
        activeKeys.push(clean);
      }
    }
  }
  return activeKeys;
}

/**
 * Checks whether a participant holds at least one active privilege in the Privilege Matrix.
 */
export function hasActivePrivileges(profile?: ParticipantProfile | null): boolean {
  if (!profile || profile.active === false) return false;
  return getActivePrivilegeKeys(profile).length > 0 || hasAdminSealPrivilege(profile);
}

/**
 * Checks whether a participant has been granted the `👑 Selo Admin` in the Privilege Matrix.
 */
export function hasAdminSealPrivilege(profile?: ParticipantProfile | null): boolean {
  if (!profile || profile.active === false) return false;
  if (profile.hasAdminSeal === true) return true;
  if (profile.capabilities?.cap_selo_admin === true || profile.capabilities?.selo_admin === true) {
    return true;
  }
  if (
    Array.isArray(profile.capabilityTags) &&
    profile.capabilityTags.some((t) => /^(selo_admin|cap_selo_admin|👑\s*selo\s*admin)$/i.test(t.trim()))
  ) {
    return true;
  }
  return false;
}

/**
 * Builds the boolean permission flags for a given `SpreadsheetAccessRole`.
 */
export function buildPermissionsForRole(
  role: SpreadsheetAccessRole,
  policy: CollaborativeGovernancePolicy = COLLAB_GOVERNANCE_POLICY
): SpreadsheetPermissionsSummary {
  const allowedSet = new Set<SpreadsheetPermissionAction>(policy.rolePermissions[role] || []);
  return {
    canViewSpreadsheet: allowedSet.has('VIEW_SPREADSHEET'),
    canEditSpreadsheet: allowedSet.has('EDIT_SPREADSHEET'),
    canMutateStructure: allowedSet.has('ADD_OR_DELETE_NODE'),
    canExportSpreadsheet: allowedSet.has('EXPORT_SPREADSHEET'),
    canManagePrivileges: allowedSet.has('MANAGE_PRIVILEGES'),
    canViewFullAuditLog: allowedSet.has('VIEW_FULL_AUDIT_LOG'),
  };
}

/**
 * Evaluates whether a session principal has authority to perform a specific spreadsheet action.
 */
export function canPerformSpreadsheetAction(
  principal: AuthenticatedSessionPrincipal | null | undefined,
  action: SpreadsheetPermissionAction,
  policy: CollaborativeGovernancePolicy = COLLAB_GOVERNANCE_POLICY
): boolean {
  if (!principal || principal.isPinLocked) return false;
  const allowedList = policy.rolePermissions[principal.role] || [];
  return allowedList.includes(action);
}

/**
 * Verifies a user's First-Time Registration Confirmation (Full Name + Group + PIN)
 * against the event's Privilege Matrix (`ParticipantProfile[]`).
 *
 * Preconditions:
 *   - `roster` is a valid array of `ParticipantProfile`.
 * Postconditions:
 *   - Returns `allowed: true` ONLY if the person is found in `roster`, is active,
 *     matches Group & PIN, and holds >= 1 active privilege.
 *   - Grants `role: 'ADMIN_SEAL'` ONLY if `hasAdminSealPrivilege(matched)` is true.
 */
export function verifyParticipantAdmission(
  input: AdmissionVerificationInput,
  roster: ParticipantProfile[],
  policy: CollaborativeGovernancePolicy = COLLAB_GOVERNANCE_POLICY
): AdmissionVerificationResult {
  const rawName = (input.fullName || '').trim();
  const rawGroup = (input.groupTag || '').trim();
  const rawPin = (input.pin || '').trim();

  if (!rawName || (policy.requireGroupMatch && !rawGroup) || (policy.requirePinMatch && !rawPin)) {
    return {
      allowed: false,
      role: 'UNAUTHORIZED',
      rejectionReason: 'EMPTY_FIELDS',
      errorMessage:
        'Preencha Nome Completo, Grupo e PIN de cadastro para confirmar sua identidade.',
    };
  }

  const normInputName = normalizePersonKey(rawName);
  // Strict normalized full-name match against Privilege Roster
  const matched = (roster || []).find((p) => normalizePersonKey(p.name) === normInputName);

  if (!matched) {
    return {
      allowed: false,
      role: 'UNAUTHORIZED',
      rejectionReason: 'NOT_IN_PRIVILEGE_LIST',
      errorMessage:
        'Acesso bloqueado: seu nome não consta na Lista de Privilégios desta planilha.',
    };
  }

  if (matched.active === false) {
    return {
      allowed: false,
      role: 'UNAUTHORIZED',
      rejectionReason: 'INACTIVE_PARTICIPANT',
      matchedParticipant: matched,
      errorMessage:
        'Acesso bloqueado: este cadastro encontra-se inativo na Lista de Privilégios.',
    };
  }

  const activePrivKeys = getActivePrivilegeKeys(matched);
  const isAdmin = hasAdminSealPrivilege(matched);

  if (policy.requireAtLeastOneActivePrivilege && activePrivKeys.length === 0 && !isAdmin) {
    return {
      allowed: false,
      role: 'UNAUTHORIZED',
      rejectionReason: 'ZERO_ACTIVE_PRIVILEGES',
      matchedParticipant: matched,
      errorMessage:
        'Acesso bloqueado: seu nome está cadastrado, mas não possui nenhum privilégio ativo na Lista de Privilégios para visualizar a planilha.',
    };
  }

  if (policy.requireGroupMatch) {
    const normInputGroup = normalizePersonKey(rawGroup);
    const normExpectedGroup = normalizePersonKey(matched.groupTag || '');
    if (normExpectedGroup && normInputGroup !== normExpectedGroup) {
      return {
        allowed: false,
        role: 'UNAUTHORIZED',
        rejectionReason: 'GROUP_MISMATCH',
        matchedParticipant: matched,
        errorMessage:
          'Confirmação incorreta: o Grupo Operacional informado não corresponde ao seu cadastro na Lista de Privilégios.',
      };
    }
  }

  if (policy.requirePinMatch) {
    // CRITICAL-02 Fix: Prefer cryptographic/verifier hash when present so synthetic fallback PINs
    // can never bypass a redacted profile's real PIN verifier.
    const expectedPin = (matched.accessPin || '').trim();
    if (matched.pinVerifierHash) {
      if (isPbkdf2PinVerifier(matched.pinVerifierHash)) {
        return {
          allowed: false,
          role: 'UNAUTHORIZED',
          rejectionReason: 'PIN_MISMATCH',
          matchedParticipant: matched,
          errorMessage:
            'Este perfil utiliza verificador PBKDF2-SHA256; utilize a verificação assíncrona.',
        };
      }
      const candidateHash = computePinVerifierHash(rawPin, matched.id);
      if (!constantTimeEqualStrings(candidateHash, matched.pinVerifierHash)) {
        return {
          allowed: false,
          role: 'UNAUTHORIZED',
          rejectionReason: 'PIN_MISMATCH',
          matchedParticipant: matched,
          errorMessage:
            'PIN de cadastro inválido. Verifique o PIN com o Administrador da planilha.',
        };
      }
    } else if (expectedPin) {
      if (!constantTimeEqualStrings(rawPin, expectedPin)) {
        return {
          allowed: false,
          role: 'UNAUTHORIZED',
          rejectionReason: 'PIN_MISMATCH',
          matchedParticipant: matched,
          errorMessage:
            'PIN de cadastro inválido. Verifique o PIN com o Administrador da planilha.',
        };
      }
    } else {
      // H-02: Fail-closed when requirePinMatch is active but profile has no configured PIN or hash
      return {
        allowed: false,
        role: 'UNAUTHORIZED',
        rejectionReason: 'PIN_MISMATCH',
        matchedParticipant: matched,
        errorMessage:
          'Este perfil não possui PIN configurado. Solicite ao Administrador que defina um PIN antes de acessar.',
      };
    }
  }

  const role: SpreadsheetAccessRole = isAdmin ? 'ADMIN_SEAL' : 'VIEWER';
  const nowIso = new Date().toISOString();
  let csprngSuffix: string;
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    csprngSuffix = globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  } else if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const rnd = new Uint8Array(6);
    globalThis.crypto.getRandomValues(rnd);
    csprngSuffix = Array.from(rnd, (b) => b.toString(16).padStart(2, '0')).join('');
  } else {
    throw new Error('CSPRNG unavailable: cannot mint secure session identifier.');
  }
  const principal: AuthenticatedSessionPrincipal = {
    sessionId: `sess_${Date.now()}_${csprngSuffix}`,
    eventId: input.eventId || 'global',
    participantId: matched.id,
    fullName: matched.name,
    groupTag: matched.groupTag || rawGroup,
    role,
    hasAdminSeal: isAdmin,
    activePrivilegeCount: activePrivKeys.length + (isAdmin ? 1 : 0),
    activePrivilegeKeys: activePrivKeys,
    confirmedAt: nowIso,
    lastActiveAt: nowIso,
    isPinLocked: false,
    pinVerifierHash:
      matched.pinVerifierHash || computePinVerifierHash(rawPin || matched.accessPin || '', matched.id),
    permissions: buildPermissionsForRole(role, policy),
  };

  return {
    allowed: true,
    role,
    principal,
    matchedParticipant: matched,
  };
}

/**
 * Re-validates a previously saved device session against the latest Privilege Roster
 * (e.g., if an Admin revoked someone's privileges or granted/revoked their `👑 Selo Admin`
 * while they were already registered on the device).
 */
export function revalidateSavedSessionPrincipal(
  savedPrincipal: AuthenticatedSessionPrincipal,
  roster: ParticipantProfile[],
  policy: CollaborativeGovernancePolicy = COLLAB_GOVERNANCE_POLICY,
  expectedEventId?: string
): AdmissionVerificationResult {
  if (!Array.isArray(roster) || roster.length === 0) {
    return {
      allowed: false,
      role: 'UNAUTHORIZED',
      rejectionReason: 'NOT_IN_PRIVILEGE_LIST',
      errorMessage: 'Lista de Privilégios indisponível para revalidar esta sessão.',
    };
  }

  if (expectedEventId && savedPrincipal.eventId && savedPrincipal.eventId !== expectedEventId) {
    return {
      allowed: false,
      role: 'UNAUTHORIZED',
      rejectionReason: 'NOT_IN_PRIVILEGE_LIST',
      errorMessage: 'Sessão pertence a outro evento e não pode ser reutilizada aqui.',
    };
  }

  const matched =
    roster.find((p) => p.id === savedPrincipal.participantId) ||
    roster.find((p) => normalizePersonKey(p.name) === normalizePersonKey(savedPrincipal.fullName));

  if (!matched) {
    return {
      allowed: false,
      role: 'UNAUTHORIZED',
      rejectionReason: 'NOT_IN_PRIVILEGE_LIST',
      errorMessage: 'Seu cadastro foi removido da Lista de Privilégios.',
    };
  }

  if (matched.active === false) {
    return {
      allowed: false,
      role: 'UNAUTHORIZED',
      rejectionReason: 'INACTIVE_PARTICIPANT',
      matchedParticipant: matched,
      errorMessage: 'Seu cadastro foi desativado na Lista de Privilégios.',
    };
  }

  // HIGH-02 / HIGH-05 Fix: Invalidate saved sessions immediately if the participant's PIN was rotated
  if (policy.requirePinMatch) {
    if (matched.pinVerifierHash && savedPrincipal.pinVerifierHash) {
      if (!constantTimeEqualStrings(matched.pinVerifierHash, savedPrincipal.pinVerifierHash)) {
        return {
          allowed: false,
          role: 'UNAUTHORIZED',
          rejectionReason: 'PIN_MISMATCH',
          matchedParticipant: matched,
          errorMessage: 'Seu PIN foi alterado pelo Administrador. Faça login novamente.',
        };
      }
    } else if (matched.accessPin && savedPrincipal.pinVerifierHash) {
      if (isPbkdf2PinVerifier(savedPrincipal.pinVerifierHash)) {
        // Fail closed in sync revalidation: PBKDF2 verifiers require async verification against rotated plaintext PINs
        return {
          allowed: false,
          role: 'UNAUTHORIZED',
          rejectionReason: 'PIN_MISMATCH',
          matchedParticipant: matched,
          errorMessage: 'Sessão requer revalidação assíncrona de PIN. Faça login novamente.',
        };
      }
      const legacyHash = computePinVerifierHash(matched.accessPin, matched.id);
      if (!constantTimeEqualStrings(legacyHash, savedPrincipal.pinVerifierHash)) {
        return {
          allowed: false,
          role: 'UNAUTHORIZED',
          rejectionReason: 'PIN_MISMATCH',
          matchedParticipant: matched,
          errorMessage: 'Seu PIN foi alterado pelo Administrador. Faça login novamente.',
        };
      }
    }
  }

  const activePrivKeys = getActivePrivilegeKeys(matched);
  const isAdmin = hasAdminSealPrivilege(matched);

  if (policy.requireAtLeastOneActivePrivilege && activePrivKeys.length === 0 && !isAdmin) {
    return {
      allowed: false,
      role: 'UNAUTHORIZED',
      rejectionReason: 'ZERO_ACTIVE_PRIVILEGES',
      matchedParticipant: matched,
      errorMessage: 'Você não possui mais privilégios ativos para visualizar esta planilha.',
    };
  }

  const role: SpreadsheetAccessRole = isAdmin ? 'ADMIN_SEAL' : 'VIEWER';
  const refreshedPrincipal: AuthenticatedSessionPrincipal = {
    ...savedPrincipal,
    participantId: matched.id,
    fullName: matched.name,
    groupTag: matched.groupTag || savedPrincipal.groupTag,
    role,
    hasAdminSeal: isAdmin,
    activePrivilegeCount: activePrivKeys.length + (isAdmin ? 1 : 0),
    activePrivilegeKeys: activePrivKeys,
    lastActiveAt: new Date().toISOString(),
    permissions: buildPermissionsForRole(role, policy),
  };

  return {
    allowed: true,
    role,
    principal: refreshedPrincipal,
    matchedParticipant: matched,
  };
}

/**
 * Async session revalidation supporting PBKDF2-SHA256 (`pvh2$`) session verifiers
 * against rotated plaintext `accessPin` entries as well as stored `pinVerifierHash`.
 */
export async function revalidateSavedSessionPrincipalAsync(
  savedPrincipal: AuthenticatedSessionPrincipal | null | undefined,
  roster: ParticipantProfile[],
  expectedEventId?: string,
  policy: CollaborativeGovernancePolicy = COLLAB_GOVERNANCE_POLICY
): Promise<AdmissionVerificationResult> {
  if (!savedPrincipal) {
    return {
      allowed: false,
      role: 'UNAUTHORIZED',
      rejectionReason: 'NOT_IN_PRIVILEGE_LIST',
      errorMessage: 'Nenhuma sessão ativa encontrada.',
    };
  }

  if (expectedEventId && savedPrincipal.eventId && savedPrincipal.eventId !== expectedEventId) {
    return {
      allowed: false,
      role: 'UNAUTHORIZED',
      rejectionReason: 'NOT_IN_PRIVILEGE_LIST',
      errorMessage: 'Sessão pertence a outro evento.',
    };
  }

  const matched =
    roster.find((p) => p.id === savedPrincipal.participantId) ||
    roster.find((p) => normalizePersonKey(p.name) === normalizePersonKey(savedPrincipal.fullName));

  if (!matched) {
    return {
      allowed: false,
      role: 'UNAUTHORIZED',
      rejectionReason: 'NOT_IN_PRIVILEGE_LIST',
      errorMessage: 'Seu cadastro foi removido da Lista de Privilégios.',
    };
  }

  if (matched.active === false) {
    return {
      allowed: false,
      role: 'UNAUTHORIZED',
      rejectionReason: 'INACTIVE_PARTICIPANT',
      matchedParticipant: matched,
      errorMessage: 'Seu cadastro foi desativado na Lista de Privilégios.',
    };
  }

  if (policy.requirePinMatch) {
    if (matched.pinVerifierHash && savedPrincipal.pinVerifierHash) {
      if (!constantTimeEqualStrings(matched.pinVerifierHash, savedPrincipal.pinVerifierHash)) {
        return {
          allowed: false,
          role: 'UNAUTHORIZED',
          rejectionReason: 'PIN_MISMATCH',
          matchedParticipant: matched,
          errorMessage: 'Seu PIN foi alterado pelo Administrador. Faça login novamente.',
        };
      }
    } else if (matched.accessPin && savedPrincipal.pinVerifierHash) {
      const ok = await verifyPinVerifierAsync(
        matched.accessPin,
        matched.id,
        savedPrincipal.pinVerifierHash
      );
      if (!ok) {
        return {
          allowed: false,
          role: 'UNAUTHORIZED',
          rejectionReason: 'PIN_MISMATCH',
          matchedParticipant: matched,
          errorMessage: 'Seu PIN foi alterado pelo Administrador. Faça login novamente.',
        };
      }
    }
  }

  const activePrivKeys = getActivePrivilegeKeys(matched);
  const isAdmin = hasAdminSealPrivilege(matched);

  if (policy.requireAtLeastOneActivePrivilege && activePrivKeys.length === 0 && !isAdmin) {
    return {
      allowed: false,
      role: 'UNAUTHORIZED',
      rejectionReason: 'ZERO_ACTIVE_PRIVILEGES',
      matchedParticipant: matched,
      errorMessage: 'Você não possui mais privilégios ativos para visualizar esta planilha.',
    };
  }

  const role: SpreadsheetAccessRole = isAdmin ? 'ADMIN_SEAL' : 'VIEWER';
  return {
    allowed: true,
    role,
    principal: {
      ...savedPrincipal,
      participantId: matched.id,
      fullName: matched.name,
      groupTag: matched.groupTag || savedPrincipal.groupTag,
      role,
      hasAdminSeal: isAdmin,
      activePrivilegeCount: activePrivKeys.length + (isAdmin ? 1 : 0),
      activePrivilegeKeys: activePrivKeys,
      lastActiveAt: new Date().toISOString(),
      permissions: buildPermissionsForRole(role, policy),
    },
    matchedParticipant: matched,
  };
}

/**
 * Locks an active device session with the user's PIN (so if someone else picks up the same
 * phone/computer, they cannot view or edit without entering the PIN or clicking Logout).
 */
export function lockSessionWithPin(
  principal: AuthenticatedSessionPrincipal
): AuthenticatedSessionPrincipal {
  return {
    ...principal,
    isPinLocked: true,
    lastActiveAt: new Date().toISOString(),
  };
}

/**
 * Async zero-trust admission verification supporting salted PBKDF2-HMAC-SHA256 (`pvh2$...`)
 * as well as legacy `pvh_...` verifiers and plaintext `accessPin` profiles.
 * Emits a salted PBKDF2-HMAC-SHA256 `pinVerifierHash` on the authenticated principal whenever
 * the profile does not already carry one.
 */
export async function verifyParticipantAdmissionAsync(
  input: AdmissionVerificationInput,
  roster: ParticipantProfile[],
  policy: CollaborativeGovernancePolicy = COLLAB_GOVERNANCE_POLICY
): Promise<AdmissionVerificationResult> {
  const rawName = (input.fullName || '').trim();
  const rawGroup = (input.groupTag || '').trim();
  const rawPin = (input.pin || '').trim();

  if (!rawName || (policy.requireGroupMatch && !rawGroup) || (policy.requirePinMatch && !rawPin)) {
    return {
      allowed: false,
      role: 'UNAUTHORIZED',
      rejectionReason: 'EMPTY_FIELDS',
      errorMessage:
        'Preencha Nome Completo, Grupo e PIN de cadastro para confirmar sua identidade.',
    };
  }

  const normInputName = normalizePersonKey(rawName);
  const matched = (roster || []).find((p) => normalizePersonKey(p.name) === normInputName);

  if (!matched) {
    return {
      allowed: false,
      role: 'UNAUTHORIZED',
      rejectionReason: 'NOT_IN_PRIVILEGE_LIST',
      errorMessage:
        'Acesso bloqueado: seu nome não consta na Lista de Privilégios desta planilha.',
    };
  }

  if (matched.active === false) {
    return {
      allowed: false,
      role: 'UNAUTHORIZED',
      rejectionReason: 'INACTIVE_PARTICIPANT',
      matchedParticipant: matched,
      errorMessage:
        'Acesso bloqueado: este cadastro encontra-se inativo na Lista de Privilégios.',
    };
  }

  const activePrivKeys = getActivePrivilegeKeys(matched);
  const isAdmin = hasAdminSealPrivilege(matched);

  if (policy.requireAtLeastOneActivePrivilege && activePrivKeys.length === 0 && !isAdmin) {
    return {
      allowed: false,
      role: 'UNAUTHORIZED',
      rejectionReason: 'ZERO_ACTIVE_PRIVILEGES',
      matchedParticipant: matched,
      errorMessage:
        'Acesso bloqueado: seu nome está cadastrado, mas não possui nenhum privilégio ativo na Lista de Privilégios para visualizar a planilha.',
    };
  }

  if (policy.requireGroupMatch) {
    const normInputGroup = normalizePersonKey(rawGroup);
    const normExpectedGroup = normalizePersonKey(matched.groupTag || '');
    if (normExpectedGroup && normInputGroup !== normExpectedGroup) {
      return {
        allowed: false,
        role: 'UNAUTHORIZED',
        rejectionReason: 'GROUP_MISMATCH',
        matchedParticipant: matched,
        errorMessage:
          'Confirmação incorreta: o Grupo Operacional informado não corresponde ao seu cadastro na Lista de Privilégios.',
      };
    }
  }

  if (policy.requirePinMatch) {
    const expectedPin = (matched.accessPin || '').trim();
    if (matched.pinVerifierHash) {
      const ok = await verifyPinVerifierAsync(rawPin, matched.id, matched.pinVerifierHash);
      if (!ok) {
        return {
          allowed: false,
          role: 'UNAUTHORIZED',
          rejectionReason: 'PIN_MISMATCH',
          matchedParticipant: matched,
          errorMessage:
            'PIN de cadastro inválido. Verifique o PIN com o Administrador da planilha.',
        };
      }
    } else if (expectedPin) {
      if (!constantTimeEqualStrings(rawPin, expectedPin)) {
        return {
          allowed: false,
          role: 'UNAUTHORIZED',
          rejectionReason: 'PIN_MISMATCH',
          matchedParticipant: matched,
          errorMessage:
            'PIN de cadastro inválido. Verifique o PIN com o Administrador da planilha.',
        };
      }
    } else {
      return {
        allowed: false,
        role: 'UNAUTHORIZED',
        rejectionReason: 'PIN_MISMATCH',
        matchedParticipant: matched,
        errorMessage:
          'Este perfil não possui PIN configurado. Solicite ao Administrador que defina um PIN antes de acessar.',
      };
    }
  }

  const role: SpreadsheetAccessRole = isAdmin ? 'ADMIN_SEAL' : 'VIEWER';
  const nowIso = new Date().toISOString();
  let csprngSuffix: string;
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    csprngSuffix = globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  } else if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const rnd = new Uint8Array(6);
    globalThis.crypto.getRandomValues(rnd);
    csprngSuffix = Array.from(rnd, (b) => b.toString(16).padStart(2, '0')).join('');
  } else {
    throw new Error('CSPRNG unavailable: cannot mint secure session identifier.');
  }

  let sessionVerifier: string;
  if (matched.pinVerifierHash) {
    sessionVerifier = matched.pinVerifierHash;
  } else {
    const pinForHash = rawPin || matched.accessPin || '';
    sessionVerifier =
      globalThis.crypto?.subtle && pinForHash
        ? await computePinVerifierHashAsync(pinForHash, matched.id)
        : computePinVerifierHash(pinForHash, matched.id);
  }

  const principal: AuthenticatedSessionPrincipal = {
    sessionId: `sess_${Date.now()}_${csprngSuffix}`,
    eventId: input.eventId || 'global',
    participantId: matched.id,
    fullName: matched.name,
    groupTag: matched.groupTag || rawGroup,
    role,
    hasAdminSeal: isAdmin,
    activePrivilegeCount: activePrivKeys.length + (isAdmin ? 1 : 0),
    activePrivilegeKeys: activePrivKeys,
    confirmedAt: nowIso,
    lastActiveAt: nowIso,
    isPinLocked: false,
    pinVerifierHash: sessionVerifier,
    permissions: buildPermissionsForRole(role, policy),
  };

  return {
    allowed: true,
    role,
    principal,
    matchedParticipant: matched,
  };
}

/**
 * Unlocks a PIN-locked session on the same device using only the user's PIN (sync legacy verifier).
 */
export function unlockSessionWithPin(
  principal: AuthenticatedSessionPrincipal,
  candidatePin: string
): { unlocked: boolean; principal: AuthenticatedSessionPrincipal; errorMessage?: string } {
  const expected = principal.pinVerifierHash || '';
  if (!expected || isPbkdf2PinVerifier(expected)) {
    return {
      unlocked: false,
      principal,
      errorMessage:
        'PIN incorreto ou sessão PBKDF2-SHA256 (utilize desbloqueio assíncrono).',
    };
  }
  const candidateHash = computePinVerifierHash(candidatePin, principal.participantId);
  if (!constantTimeEqualStrings(candidateHash, expected)) {
    return {
      unlocked: false,
      principal,
      errorMessage: 'PIN incorreto. Digite o PIN do seu cadastro ou clique em "Sair (Logout)" para entrar com outra pessoa.',
    };
  }
  return {
    unlocked: true,
    principal: {
      ...principal,
      isPinLocked: false,
      lastActiveAt: new Date().toISOString(),
    },
  };
}

/**
 * Async unlock supporting both salted PBKDF2-HMAC-SHA256 (`pvh2$...`) and legacy (`pvh_...`) verifiers.
 */
export async function unlockSessionWithPinAsync(
  principal: AuthenticatedSessionPrincipal,
  candidatePin: string
): Promise<{ unlocked: boolean; principal: AuthenticatedSessionPrincipal; errorMessage?: string }> {
  const expected = principal.pinVerifierHash || '';
  if (!expected) {
    return {
      unlocked: false,
      principal,
      errorMessage: 'Sessão sem verificador de PIN configurado.',
    };
  }
  const ok = await verifyPinVerifierAsync(candidatePin, principal.participantId, expected);
  if (!ok) {
    return {
      unlocked: false,
      principal,
      errorMessage: 'PIN incorreto. Digite o PIN do seu cadastro ou clique em "Sair (Logout)" para entrar com outra pessoa.',
    };
  }
  return {
    unlocked: true,
    principal: {
      ...principal,
      isPinLocked: false,
      lastActiveAt: new Date().toISOString(),
    },
  };
}
