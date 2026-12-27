/**
 * Sekundo — Scoped Sub-Tree Delegation Token (SSDT) Engine
 *
 * Implements Capability-Based Access Control (CBAC) with prefix attenuation:
 * - Scope prefix matching over PathKeys: e.g. "01-03" covers "01-03-01"
 * - Monotonic capability attenuation: child tokens can never exceed parent scope
 * - H-01 Hardening: Ed25519 signature support (`signSeed` / `verifyPub`), strict finite
 *   expiration validation (blocks `NaN` expiry bypass), and nonce replay detection.
 */

import { parse, normalizeKey } from '../skeleton/pathKey';
import { toBase64URL, fromBase64URL } from '../crypto/symmetric';
import { signPacket, verifyPacket, derivePublicKeyFromSeed } from '../share/signedPacket';

export interface DelegationPermissions {
  canMarkWork: boolean;
  canEditNotes: boolean;
  canAddNodes: boolean;
  canDeleteNodes: boolean;
}

export interface SSDTokenPayload {
  /** Identifier of the issuer (host) */
  issuerId: string;
  /** Subject / delegatee identifier (e.g. volunteer name or key) */
  subjectId: string;
  /** Hierarchical prefix constraint (e.g. "01-03" or "01-03-01") */
  scopePrefix: string;
  /** Bounded operational capabilities */
  permissions: DelegationPermissions;
  /** ISO timestamp when minted */
  issuedAt: string;
  /** ISO timestamp when authority expires */
  expiresAt: string;
  /** Nonce for replay protection */
  nonce: string;
  /** Optional Ed25519 signature (H-01) */
  sig?: string;
  /** Optional Ed25519 public key (base64url) of issuer (H-01) */
  verifyPub?: string;
}

const MAX_SEEN_NONCES = 10_000;
const _seenNonces = new Map<string, number>();

function pruneSeenNonces(nowMs: number): void {
  for (const [nonce, expMs] of _seenNonces.entries()) {
    if (nowMs >= expMs) {
      _seenNonces.delete(nonce);
    }
  }
  while (_seenNonces.size >= MAX_SEEN_NONCES) {
    const oldestKey = _seenNonces.keys().next().value;
    if (oldestKey === undefined) break;
    _seenNonces.delete(oldestKey);
  }
}

/**
 * Checks whether a target PathKey falls strictly within a delegated scope prefix.
 */
export function isPathInScope(targetKey: string, scopePrefix: string): boolean {
  try {
    const targetParsed = parse(normalizeKey(targetKey));
    const scopeParsed = parse(normalizeKey(scopePrefix));

    if (targetParsed.length < scopeParsed.length) {
      return false;
    }

    for (let i = 0; i < scopeParsed.length; i++) {
      if (targetParsed[i] !== scopeParsed[i]) {
        return false;
      }
    }

    return true;
  } catch {
    return false;
  }
}

/**
 * Validates monotonic attenuation: ensures a new child scope is equal to or
 * deeper than the parent scope (a delegate cannot grant what they do not possess).
 */
export function canAttenuateScope(parentScope: string, childScope: string): boolean {
  return isPathInScope(childScope, parentScope);
}

/**
 * Encodes an SSDToken payload into a compact, URL-safe Base64 string.
 * When `signSeed` (Ed25519 32-byte base64url seed) is provided, cryptographically
 * signs the payload so recipients cannot widen `scopePrefix`, `permissions`, or `expiresAt` (H-01).
 */
export function encodeToken(payload: SSDTokenPayload, signSeed?: string): string {
  let finalPayload: SSDTokenPayload = payload;
  if (signSeed && signSeed.trim()) {
    const verifyPub = derivePublicKeyFromSeed(signSeed.trim());
    const unsigned: SSDTokenPayload = { ...payload, verifyPub };
    const sig = signPacket(unsigned as unknown as Record<string, unknown>, signSeed.trim());
    finalPayload = { ...unsigned, sig };
  }
  const jsonStr = JSON.stringify(finalPayload);
  const encoder = new TextEncoder();
  const bytes = encoder.encode(jsonStr);
  return toBase64URL(bytes);
}

export interface DecodeVerifyTokenOptions {
  /** Expected Ed25519 issuer public key (base64url). When set, unsigned or forged tokens are rejected (H-01). */
  expectedVerifyPub?: string;
  /** When true, rejects a token whose nonce was already consumed before expiry. */
  enforceSingleUseNonce?: boolean;
  /** Explicitly opt into accepting unsigned legacy tokens (default false: fail closed). */
  allowUnsignedLegacy?: boolean;
}

/**
 * Decodes and verifies an SSDToken payload.
 * Strictly validates finite `expiresAt` (blocking `NaN` bypass) and Ed25519 signature when configured.
 */
export function decodeAndVerifyToken(
  tokenString: string,
  options?: DecodeVerifyTokenOptions
): {
  valid: boolean;
  payload?: SSDTokenPayload;
  error?: string;
} {
  try {
    const bytes = fromBase64URL(tokenString);
    const decoder = new TextDecoder();
    const jsonStr = decoder.decode(bytes);
    const payload: SSDTokenPayload = JSON.parse(jsonStr);

    if (!payload || typeof payload !== 'object' || typeof payload.scopePrefix !== 'string') {
      return { valid: false, error: 'Malformed SSDToken payload.' };
    }

    // H-01: Strictly validate finite expiration timestamp (blocks NaN/missing expiresAt bypass)
    const now = Date.now();
    const expiry = typeof payload.expiresAt === 'string' ? Date.parse(payload.expiresAt) : NaN;
    if (!Number.isFinite(expiry)) {
      return {
        valid: false,
        error: 'Invalid or missing expiresAt timestamp.',
      };
    }
    if (now >= expiry) {
      return {
        valid: false,
        error: `Token expired at ${payload.expiresAt}.`,
      };
    }

    // H-01: Verify Ed25519 signature when expectedVerifyPub is supplied OR token carries a signature
    const expectedPub = (options?.expectedVerifyPub || '').trim();
    if (expectedPub) {
      const hasValidSig =
        typeof payload.sig === 'string' &&
        payload.sig.length > 0 &&
        (!payload.verifyPub || payload.verifyPub === expectedPub) &&
        verifyPacket(payload as unknown as Record<string, unknown>, payload.sig, expectedPub);
      if (!hasValidSig) {
        return {
          valid: false,
          error: 'Invalid or missing Ed25519 token signature.',
        };
      }
    } else if (payload.sig && payload.verifyPub) {
      const ok = verifyPacket(
        payload as unknown as Record<string, unknown>,
        payload.sig,
        payload.verifyPub
      );
      if (!ok) {
        return {
          valid: false,
          error: 'Corrupted or tampered Ed25519 token signature.',
        };
      }
    } else if (!options?.allowUnsignedLegacy) {
      return {
        valid: false,
        error: 'Unsigned delegation token rejected (Ed25519 signature required).',
      };
    }

    // Optional single-use nonce replay protection
    if (options?.enforceSingleUseNonce) {
      const nonce = (payload.nonce || '').trim();
      if (!nonce) {
        return { valid: false, error: 'Missing nonce on single-use token.' };
      }
      pruneSeenNonces(now);
      if (_seenNonces.has(nonce)) {
        return { valid: false, error: 'Token nonce replay detected.' };
      }
      _seenNonces.set(nonce, expiry);
    }

    return {
      valid: true,
      payload,
    };
  } catch (err) {
    return {
      valid: false,
      error: `Invalid token payload format: ${String(err)}`,
    };
  }
}
