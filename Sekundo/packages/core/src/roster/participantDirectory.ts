/**
 * Sekundo — Agnostic Participant & Operational Group Directory
 *
 * Provides phonetic/diacritic normalization and fuzzy matching to link
 * schedule assignees and territory holders to their operational groups
 * (e.g., "Grupo 1", "Grupo 2", "Grupo 3") and capability tags without
 * hardcoding domain-specific rules into the engine.
 *
 * Skills: agency-backend-architect, agency-universal-document-compiler
 */

import type { FlatSkeletonEntry } from '../skeleton/types';
import { stringSimilarity } from '../pdf/templateMatcher';

export type ParticipantCategory = 'perfil_a' | 'perfil_b';

export type ParticipantRoleTier =
  | 'coordenador_senior'
  | 'assistente_tecnico'
  | 'operador_base';

export type ParticipantStatusFlag =
  | 'integral_regular'
  | 'integral_continuo'
  | 'capacitador'
  | 'em_qualificacao'
  | 'externo_convidado'
  | 'recem_designado';

export interface ParticipantProfile {
  id: string;
  name: string;
  groupTag: string;           // e.g. "Grupo 1", "Grupo 2", "Grupo 3"
  capabilityTags: string[];   // Generic capability/qualification tags
  phone?: string;
  email?: string;
  // Clean-Room Privilege Matrix & Fair-Rotation extensions
  profileCategory?: ParticipantCategory;
  roleTier?: ParticipantRoleTier;
  statusFlags?: ParticipantStatusFlag[];
  capabilities?: Record<string, boolean>;
  lastAssignedIsoDate?: string;
  assignmentCount?: number;
  lastPartnerId?: string;
  active?: boolean;
  preserveExplicitCapabilities?: boolean;
  /** Governance Admin Seal: Only participants with `hasAdminSeal === true` can edit or export shared spreadsheets */
  hasAdminSeal?: boolean;
  /** Registration PIN / Access Code confirmed once on first entry into a shared link */
  accessPin?: string;
  /** Deterministic FNV-1a 64-bit hex PIN verifier hash used in shared payloads so raw accessPin is never exposed */
  pinVerifierHash?: string;
}

/**
 * Normalizes a person's name into a canonical ASCII comparison key.
 * Automatically resolves diacritic variations such as "Operação" vs "Operacao"
 * and "Coordenação" vs "Coordenacao".
 */
export function normalizePersonKey(rawName?: string): string {
  if (!rawName || typeof rawName !== 'string') return '';
  return rawName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[.,/#!$%^&*;:{}=\-_`~()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts significant name tokens (ignoring 1-letter middle initials and prepositions)
 * for resilient matching when users search by first + last name.
 */
function extractSignificantTokens(normalizedKey: string): string[] {
  const stopWords = new Set(['de', 'da', 'do', 'dos', 'das', 'd', 'e']);
  return normalizedKey
    .split(' ')
    .filter((t) => t.length > 1 && !stopWords.has(t));
}

/**
 * Finds a participant profile by full name, abbreviated name, or fuzzy similarity.
 */
export function findParticipantProfile(
  queryName: string | undefined,
  directory: ParticipantProfile[]
): ParticipantProfile | undefined {
  const normQuery = normalizePersonKey(queryName);
  if (!normQuery || directory.length === 0) return undefined;

  // 1. Exact normalized match
  const exact = directory.find((p) => normalizePersonKey(p.name) === normQuery);
  if (exact) return exact;

  // 2. Significant token subset match (e.g. "Participante 01" -> "Participante 01")
  const queryTokens = extractSignificantTokens(normQuery);
  if (queryTokens.length >= 2) {
    const tokenMatch = directory.find((p) => {
      const candidateTokens = extractSignificantTokens(normalizePersonKey(p.name));
      return queryTokens.every((qt) =>
        candidateTokens.some((ct) => ct === qt || ct.startsWith(qt))
      );
    });
    if (tokenMatch) return tokenMatch;
  }

  // 3. Fuzzy Levenshtein similarity fallback (>= 0.82)
  let bestCandidate: ParticipantProfile | undefined;
  let bestScore = 0;
  for (const p of directory) {
    const score = stringSimilarity(normQuery, normalizePersonKey(p.name));
    if (score >= 0.82 && score > bestScore) {
      bestScore = score;
      bestCandidate = p;
    }
  }

  return bestCandidate;
}

/**
 * Enriches a FlatSkeletonEntry array with operational group tags and capability tags
 * resolved from the provided ParticipantProfile directory.
 */
export function enrichRegistryWithDirectory(
  flatRegistry: FlatSkeletonEntry[],
  directory: ParticipantProfile[]
): FlatSkeletonEntry[] {
  if (!directory || directory.length === 0) return flatRegistry;

  return flatRegistry.map((entry) => {
    const meta = { ...(entry.meta || {}) } as Record<string, any>;
    const primaryName = (meta.assignedTo as string) || entry.value || '';
    const assistantName = (meta.assistantTo as string) || '';

    const primaryProfile = findParticipantProfile(primaryName, directory);
    const assistantProfile = findParticipantProfile(assistantName, directory);

    if (primaryProfile) {
      meta.groupTag = primaryProfile.groupTag;
      meta.capabilityTags = primaryProfile.capabilityTags;
    }

    if (assistantProfile) {
      meta.assistantGroupTag = assistantProfile.groupTag;
    }

    return {
      ...entry,
      meta,
    };
  });
}

/**
 * Lists all unique operational group tags present in a participant directory.
 */
export function listOperationalGroups(directory: ParticipantProfile[]): string[] {
  const set = new Set<string>();
  for (const p of directory) {
    if (p.groupTag) set.add(p.groupTag);
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}


/**
 * Normalizes a WhatsApp phone number to E.164 digits-only format suitable for `https://wa.me/<digits>`.
 * - Ignores short numeric strings (< 8 digits, e.g., 4-6 digit access PINs) returning `""`.
 * - Automatically prefixes `defaultCountryCode` (default `"55"` for Brazil) when a local
 *   10- or 11-digit DDD+number is provided without country code.
 */
export function normalizeWhatsAppPhone(
  rawPhone?: string,
  defaultCountryCode: string = '55'
): string {
  if (!rawPhone || typeof rawPhone !== 'string') return '';
  const trimmed = rawPhone.trim();
  if (!trimmed || trimmed.includes('@')) return '';
  let digits = trimmed.replace(/\D/g, '');
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  if (digits.length < 8 || digits.length > 15) return '';
  const cc = defaultCountryCode.replace(/\D/g, '') || '55';
  if ((digits.length === 10 || digits.length === 11) && !digits.startsWith(cc)) {
    return `${cc}${digits}`;
  }
  return digits;
}

/**
 * Formats an E.164 or local WhatsApp number into a human-friendly display string
 * (e.g. `"+55 (41) 99999-8888"`).
 */
export function formatWhatsAppPhoneDisplay(
  rawPhone?: string,
  defaultCountryCode: string = '55'
): string {
  const e164 = normalizeWhatsAppPhone(rawPhone, defaultCountryCode);
  if (!e164) return '';
  if (e164.startsWith('55') && e164.length === 13) {
    return `+55 (${e164.slice(2, 4)}) ${e164.slice(4, 9)}-${e164.slice(9)}`;
  }
  if (e164.startsWith('55') && e164.length === 12) {
    return `+55 (${e164.slice(2, 4)}) ${e164.slice(4, 8)}-${e164.slice(8)}`;
  }
  return `+${e164}`;
}

/**
 * Resolves a participant's normalized E.164 WhatsApp phone number by fuzzy name lookup.
 */
export function resolveParticipantPhone(
  personName: string | undefined,
  directory: ParticipantProfile[],
  defaultCountryCode: string = '55'
): string {
  const prof = findParticipantProfile(personName, directory);
  return normalizeWhatsAppPhone(prof?.phone, defaultCountryCode);
}

/**
 * Immutably updates a participant's WhatsApp phone in a directory (matching by id or normalized name).
 */
export function updateParticipantPhoneInDirectory(
  directory: ParticipantProfile[],
  targetIdOrName: string,
  rawPhone: string,
  defaultCountryCode: string = '55'
): ParticipantProfile[] {
  const normPhone = normalizeWhatsAppPhone(rawPhone, defaultCountryCode);
  const normTarget = normalizePersonKey(targetIdOrName);
  return directory.map((p) => {
    const matchById = p.id === targetIdOrName;
    const matchByName = normTarget.length > 0 && normalizePersonKey(p.name) === normTarget;
    if (!matchById && !matchByName) return p;
    return {
      ...p,
      phone: normPhone || (rawPhone.trim() ? rawPhone.trim() : undefined),
    };
  });
}
