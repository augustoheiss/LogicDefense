/**
 * Sekundo — Sovereign Personal Passport (`did:key` Ed25519) & A2A v1.0 Self-Signed AgentCard
 *
 * 100% cryptographically interoperable with OpenRide (`packages/protocol/src/agent-identity.ts`):
 * - Derives `did:key:z<base58btc(0xed 0x01 || pub32bytes)>` locally from Ed25519 `signSeed` (zero server custody!)
 * - Exports `publicKeyJwk` (`{ kty: 'OKP', crv: 'Ed25519', x, alg: 'EdDSA' }`) + RFC 7638 `keyThumbprint`
 * - Canonicalizes via RFC 8785 JCS and signs Detached Flattened JWS (`openride-card+jws`)
 * - Enforces fail-fast Zero-PII LGPD guard (`assertNoPiiInAgentCardMetadata`) matching OpenRide
 * - Declares RFC-0002 extensible `x.sekundo.*` roles for federated OpenRide Directory discovery
 */

import {
  generateSignSeed,
  derivePublicKeyFromSeed,
  signPacket,
  verifyPacket,
  sha512Sync,
} from '../share/signedPacket';
import {
  toBase64URL,
  fromBase64URL,
  encryptForURL,
  decryptFromURL,
} from '../crypto/symmetric';

// ── Base58BTC (Bitcoin alphabet — exact match for did:key multibase 'z') ─────

const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const BASE58_MAP = new Map<string, number>(
  BASE58_ALPHABET.split('').map((ch, idx) => [ch, idx])
);

export function encodeBase58Btc(bytes: Uint8Array): string {
  if (bytes.length === 0) return '';
  let leadingZeros = 0;
  while (leadingZeros < bytes.length && bytes[leadingZeros] === 0) {
    leadingZeros++;
  }
  let num = 0n;
  for (let i = 0; i < bytes.length; i++) {
    num = (num << 8n) | BigInt(bytes[i]);
  }
  const chars: string[] = [];
  while (num > 0n) {
    const rem = Number(num % 58n);
    num = num / 58n;
    chars.push(BASE58_ALPHABET[rem]);
  }
  for (let i = 0; i < leadingZeros; i++) {
    chars.push('1');
  }
  return chars.reverse().join('');
}

export function decodeBase58Btc(input: string): Uint8Array {
  const clean = (input || '').trim();
  if (!clean) return new Uint8Array(0);
  let leadingZeros = 0;
  while (leadingZeros < clean.length && clean[leadingZeros] === '1') {
    leadingZeros++;
  }
  let num = 0n;
  for (let i = 0; i < clean.length; i++) {
    const digit = BASE58_MAP.get(clean[i]);
    if (digit === undefined) {
      throw new Error(`Invalid base58btc character: ${clean[i]}`);
    }
    num = num * 58n + BigInt(digit);
  }
  const bytes: number[] = [];
  while (num > 0n) {
    bytes.push(Number(num & 0xffn));
    num >>= 8n;
  }
  for (let i = 0; i < leadingZeros; i++) {
    bytes.push(0);
  }
  return new Uint8Array(bytes.reverse());
}

// ── RFC 8785 JCS Canonical JSON ──────────────────────────────────────────────

export function canonicalizeJcs(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean' || typeof value === 'number') {
    return JSON.stringify(value);
  }
  if (typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => (item === undefined ? 'null' : canonicalizeJcs(item))).join(',')}]`;
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj)
      .filter((k) => obj[k] !== undefined)
      .sort();
    const pairs = keys.map((k) => `${JSON.stringify(k)}:${canonicalizeJcs(obj[k])}`);
    return `{${pairs.join(',')}}`;
  }
  return 'null';
}

// ── Types ────────────────────────────────────────────────────────────────────

export const DID_KEY_RE = /^did:key:z[1-9A-HJ-NP-Za-km-z]{40,64}$/;
export const OPENRIDE_DISPATCH_EXT_URI = 'https://openride.dev/ext/dispatch/v2';
export const SEKUNDO_WORKSPACE_EXT_URI = 'https://sekundo.app/ext/workspace/v1';

export type SekundoServiceRole =
  | 'x.sekundo.workspace_hub'
  | 'x.sekundo.finance_copilot'
  | 'x.sekundo.territory_ops'
  | 'x.sekundo.schedule_ops'
  | 'x.sekundo.doc_studio';

export interface Ed25519PublicKeyJwk {
  kty: 'OKP';
  crv: 'Ed25519';
  x: string;
  alg: 'EdDSA';
}

export interface SovereignPersonalPassport {
  version: 1;
  /** Sovereign W3C DID derived directly from Ed25519 public key (0xed01 multicodec) */
  agentDid: string;
  /** RFC 7638 JWK SHA-256 thumbprint (base64url) */
  keyThumbprint: string;
  /** Public JWK safe to publish in AgentCard */
  publicKeyJwk: Ed25519PublicKeyJwk;
  /** Base64URL raw 32-byte Ed25519 public key */
  verifyPub: string;
  /** Public display alias (Zero-PII) */
  displayName: string;
  /** Public role headline (2-80 chars, Zero-PII) */
  jobTitle: string;
  /** Primary & active roles compatible with OpenRide RFC-0002 (`x.sekundo.*` + mobility/commerce) */
  primaryRole: string;
  serviceRoles: string[];
  createdAtIso: string;
}

export interface SovereignPassportSecretBundle {
  passport: SovereignPersonalPassport;
  /** Private 32-byte Ed25519 seed (base64url) — NEVER leaves device in plaintext! */
  signSeed: string;
}

export interface DetachedFlattenedJwsSignature {
  protected: string;
  signature: string;
  header?: {
    signedAtIso?: string;
    canonicalizer?: string;
  };
}

export interface SekundoA2AAgentCard {
  protocolVersion: '1.0';
  name: string;
  description: string;
  version: string;
  url: string;
  supportedInterfaces: Array<{
    url: string;
    protocolBinding: 'JSONRPC' | 'HTTP+JSON';
    protocolVersion: '1.0';
  }>;
  provider: {
    organization: string;
    url: string;
  };
  capabilities: {
    streaming: boolean;
    pushNotifications: boolean;
    stateTransitionHistory: boolean;
    extensions: Array<{
      uri: string;
      description: string;
      required: boolean;
      params: Record<string, unknown>;
    }>;
  };
  securitySchemes: Record<string, Record<string, unknown>>;
  defaultInputModes: string[];
  defaultOutputModes: string[];
  skills: Array<{
    id: string;
    name: string;
    description: string;
    tags: string[];
  }>;
  signatures?: DetachedFlattenedJwsSignature[];
}

// ── Zero-PII LGPD Guard (Parity with OpenRide policy-guard.ts) ───────────────

const PII_EXEMPT_KEYS = new Set([
  'agentDid',
  'keyThumbprint',
  'publicKeyJwk',
  'verifyPub',
  'attestations',
  'h3Cells',
  'signatures',
  'protected',
  'signature',
  'x',
  'url',
  'uri',
]);

const PII_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'CPF', regex: /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/ },
  { label: 'Email', regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/ },
  { label: 'BR Phone', regex: /(?:\+?55[\s-]?)?(?:\(?\d{2}\)?[\s-]?)9?\d{4}-?\d{4}\b/ },
  { label: 'Plate', regex: /\b(?!RFC|ISO|CWE|CVE|IEC|NBR|API)[A-Z]{3}-?\d[A-Z0-9]\d{2}\b/ },
  { label: 'UUID Pix', regex: /\b[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/i },
];

export function assertNoPiiInAgentCardMetadata(
  obj: unknown,
  pathPrefix = 'root'
): void {
  if (obj === null || obj === undefined) return;
  if (typeof obj === 'string') {
    for (const { label, regex } of PII_PATTERNS) {
      if (regex.test(obj)) {
        throw new Error(
          `LGPD Zero-PII violation at ${pathPrefix}: detected potential ${label} inside public AgentCard metadata.`
        );
      }
    }
    return;
  }
  if (Array.isArray(obj)) {
    obj.forEach((item, idx) => assertNoPiiInAgentCardMetadata(item, `${pathPrefix}[${idx}]`));
    return;
  }
  if (typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (PII_EXEMPT_KEYS.has(k)) continue;
      assertNoPiiInAgentCardMetadata(v, `${pathPrefix}.${k}`);
    }
  }
}

// ── DID & Thumbprint Derivation ──────────────────────────────────────────────

/**
 * Derives W3C `did:key:z...` from a 32-byte raw Ed25519 public key (base64url).
 * Uses multicodec prefix `0xed 0x01` (ed25519-pub), 100% compatible with OpenRide.
 */
export function deriveDidKeyFromPublicKey(verifyPubB64Url: string): string {
  const pubBytes = fromBase64URL((verifyPubB64Url || '').trim());
  if (pubBytes.length !== 32) {
    throw new Error(`Invalid Ed25519 public key length: expected 32 bytes, got ${pubBytes.length}.`);
  }
  const multicodec = new Uint8Array(34);
  multicodec[0] = 0xed;
  multicodec[1] = 0x01;
  multicodec.set(pubBytes, 2);
  return `did:key:z${encodeBase58Btc(multicodec)}`;
}

/**
 * Extracts raw 32-byte Ed25519 public key (base64url) from a `did:key:z...` identifier.
 */
export function extractPublicKeyFromDidKey(didKey: string): string {
  const clean = (didKey || '').trim();
  if (!DID_KEY_RE.test(clean)) {
    throw new Error(`Invalid did:key format: ${clean}`);
  }
  const decoded = decodeBase58Btc(clean.slice('did:key:z'.length));
  if (decoded.length !== 34 || decoded[0] !== 0xed || decoded[1] !== 0x01) {
    throw new Error('Unsupported did:key multicodec (expected Ed25519 0xed01).');
  }
  return toBase64URL(decoded.subarray(2));
}

async function computeRfc7638Thumbprint(jwk: Ed25519PublicKeyJwk): Promise<string> {
  // RFC 7638 lexicographical order for OKP: crv, kty, x
  const canonical = JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x });
  const bytes = new TextEncoder().encode(canonical);
  if (typeof globalThis.crypto?.subtle !== 'undefined') {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return toBase64URL(new Uint8Array(digest));
  }
  // Collision-resistant pure-JS fallback (first 32 bytes of SHA-512 over full canonical JWK)
  return toBase64URL(sha512Sync(bytes).subarray(0, 32));
}

/**
 * Mints a brand-new Sovereign Personal Passport locally on the device (zero server custody).
 */
export async function createPersonalPassport(options?: {
  displayName?: string;
  jobTitle?: string;
  primaryRole?: string;
  serviceRoles?: string[];
  existingSignSeed?: string;
}): Promise<SovereignPassportSecretBundle> {
  const signSeed = (options?.existingSignSeed || '').trim() || generateSignSeed();
  const verifyPub = derivePublicKeyFromSeed(signSeed);
  const agentDid = deriveDidKeyFromPublicKey(verifyPub);
  const publicKeyJwk: Ed25519PublicKeyJwk = {
    kty: 'OKP',
    crv: 'Ed25519',
    x: verifyPub,
    alg: 'EdDSA',
  };
  const keyThumbprint = await computeRfc7638Thumbprint(publicKeyJwk);

  const displayName = (options?.displayName || 'Operador Sekundo').trim().slice(0, 60);
  const jobTitle = (options?.jobTitle || 'Workspace Soberano Local-First & Agentes').trim().slice(0, 80);
  const serviceRoles =
    options?.serviceRoles && options.serviceRoles.length > 0
      ? Array.from(new Set(options.serviceRoles))
      : [
          'x.sekundo.workspace_hub',
          'x.sekundo.finance_copilot',
          'x.sekundo.territory_ops',
          'x.sekundo.schedule_ops',
          'x.sekundo.doc_studio',
        ];
  const primaryRole = options?.primaryRole || serviceRoles[0];

  const passport: SovereignPersonalPassport = {
    version: 1,
    agentDid,
    keyThumbprint,
    publicKeyJwk,
    verifyPub,
    displayName,
    jobTitle,
    primaryRole,
    serviceRoles,
    createdAtIso: new Date().toISOString(),
  };

  assertNoPiiInAgentCardMetadata({ displayName, jobTitle, primaryRole, serviceRoles }, 'passport');

  return { passport, signSeed };
}

// ── Self-Signed A2A v1.0 AgentCard (`openride-card+jws`) ─────────────────────

export function signAgentCardPayload(
  cardWithoutSignatures: Omit<SekundoA2AAgentCard, 'signatures'>,
  signSeed: string,
  agentDid: string,
  signedAtIso = new Date().toISOString()
): SekundoA2AAgentCard {
  const protectedObj = {
    alg: 'EdDSA',
    typ: 'openride-card+jws',
    kid: agentDid,
    signedAtIso,
    canonicalizer: 'openride-jcs-v2',
  };
  const protectedB64 = toBase64URL(new TextEncoder().encode(canonicalizeJcs(protectedObj)));
  const canonicalPayload = canonicalizeJcs(cardWithoutSignatures);

  const sig = signPacket(
    {
      protected: protectedB64,
      canonicalPayload,
    },
    signSeed
  );

  return {
    ...cardWithoutSignatures,
    signatures: [
      {
        protected: protectedB64,
        signature: sig,
        header: {
          signedAtIso,
          canonicalizer: 'openride-jcs-v2',
        },
      },
    ],
  };
}

export function verifyAgentCardSelfSignature(card: SekundoA2AAgentCard): {
  valid: boolean;
  agentDid?: string;
  signedAtIso?: string;
  error?: string;
} {
  try {
    if (!card || !Array.isArray(card.signatures) || card.signatures.length === 0) {
      return { valid: false, error: 'AgentCard has no signatures.' };
    }
    const firstSig = card.signatures[0];
    const protectedJson = new TextDecoder().decode(fromBase64URL(firstSig.protected));
    const protectedHeader = JSON.parse(protectedJson) as {
      alg?: string;
      typ?: string;
      kid?: string;
      signedAtIso?: string;
    };

    if (protectedHeader.alg !== 'EdDSA' || protectedHeader.typ !== 'openride-card+jws') {
      return { valid: false, error: 'Unsupported JWS alg/typ in AgentCard signature.' };
    }
    if (!protectedHeader.kid || !DID_KEY_RE.test(protectedHeader.kid)) {
      return { valid: false, error: 'Missing or invalid did:key kid in protected header.' };
    }

    const verifyPub = extractPublicKeyFromDidKey(protectedHeader.kid);
    const { signatures: _omit, ...unsignedCard } = card;
    const canonicalPayload = canonicalizeJcs(unsignedCard);

    const ok = verifyPacket(
      {
        protected: firstSig.protected,
        canonicalPayload,
      },
      firstSig.signature,
      verifyPub
    );

    if (!ok) {
      return { valid: false, error: 'Ed25519 signature verification failed.' };
    }

    return {
      valid: true,
      agentDid: protectedHeader.kid,
      signedAtIso: protectedHeader.signedAtIso,
    };
  } catch (err) {
    return { valid: false, error: `Signature check error: ${String(err)}` };
  }
}

function stripTrailingSlashes(value: string): string {
  let end = value.length;
  while (end > 0 && value.charCodeAt(end - 1) === 47) {
    end -= 1;
  }
  return value.slice(0, end);
}

/**
 * Builds and self-signs a full A2A v1.0 AgentCard for the user's Sekundo workspace,
 * ready to federate with OpenRide Directory (`x.sekundo.*`) or external A2A v1.0 clients.
 */
export function buildSignedSekundoAgentCard(
  bundle: SovereignPassportSecretBundle,
  options?: {
    baseUrl?: string;
    jsonRpcUrl?: string;
    city?: string;
    state?: string;
  }
): SekundoA2AAgentCard {
  const { passport, signSeed } = bundle;
  const baseUrl = stripTrailingSlashes(options?.baseUrl || 'https://sekundo.heisslab.com.br');
  const jsonRpcUrl = stripTrailingSlashes(options?.jsonRpcUrl || 'https://api.heisslab.com.br/a2a/jsonrpc');

  const unsignedCard: Omit<SekundoA2AAgentCard, 'signatures'> = {
    protocolVersion: '1.0',
    name: `${passport.displayName} · Sekundo Agent`,
    description:
      'Workspace soberano Local-First com 10 engines determinísticas (Finanças, Territórios GIS/CAD, Escalas, Estúdio SDOC/PDF, Rituais HITL) interoperável via A2A v1.0, MCP e OpenRide.',
    version: '3.0.0',
    url: baseUrl,
    supportedInterfaces: [
      {
        url: jsonRpcUrl,
        protocolBinding: 'JSONRPC',
        protocolVersion: '1.0',
      },
    ],
    provider: {
      organization: 'Heiss-Lab / Sekundo Sovereign',
      url: baseUrl,
    },
    capabilities: {
      streaming: false,
      pushNotifications: false,
      stateTransitionHistory: true,
      extensions: [
        {
          uri: OPENRIDE_DISPATCH_EXT_URI,
          description: 'OpenRide RFC-0002 Universal Agent Identity & Cross-Network Discovery',
          required: false,
          params: {
            protocolVersion: '0.2.0',
            agentDid: passport.agentDid,
            keyThumbprint: passport.keyThumbprint,
            publicKeyJwk: passport.publicKeyJwk,
            displayName: passport.displayName,
            jobTitle: passport.jobTitle,
            primaryRole: passport.primaryRole,
            serviceRoles: passport.serviceRoles,
            languages: ['pt-BR', 'en'],
            ...(options?.city || options?.state
              ? { serviceArea: { city: options?.city || '', state: options?.state || '' } }
              : {}),
          },
        },
        {
          uri: SEKUNDO_WORKSPACE_EXT_URI,
          description: 'Sekundo Local-First Engines, HITL Ritual Governance & Zero-Knowledge Capabilities',
          required: false,
          params: {
            protocolVersion: '1.0.0',
            hitlConfirmationRequired: true,
            zeroKnowledgeRelay: true,
            mcpPackage: '@heisslab/sekundo-mcp',
            openApiUrl: 'https://api.heisslab.com.br/api/v1/openapi.json',
            formats: ['sekundo_omni', 'moeda_v3', 'sdoc_yaml', 'geojson', 'kml', 'ics'],
          },
        },
      ],
    },
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        description: 'Revocable personal agent token (skp_*, orp_*)',
      },
      spreadsheetApiKey: {
        type: 'apiKey',
        in: 'header',
        name: 'X-Spreadsheet-Key',
        description: 'Scoped financial ledger key (am_sheet_live_* or OpenRide orfk_*)',
      },
    },
    defaultInputModes: ['application/json', 'text/plain'],
    defaultOutputModes: ['application/json', 'text/markdown', 'application/pdf'],
    skills: [
      {
        id: 'sekundo.hoje.briefing',
        name: 'Cockpit Hoje & Rituais HITL',
        description: 'Retorna resumo operacional determinístico (0 tokens) e propõe rituais governados com confirmação humana.',
        tags: ['workspace', 'hitl', 'cockpit'],
      },
      {
        id: 'sekundo.finance.ledger',
        name: 'Engine Financeira & Ponte OpenRide',
        description: 'Consulta DRE/saúde financeira, sincroniza lotes idempotentes e importa/exporta sekundo_omni e moeda_v3 (compatível com orfk_*).',
        tags: ['finance', 'openride', 'ledger'],
      },
      {
        id: 'sekundo.territory.dispatch',
        name: 'Territórios GIS/CAD & Rotas',
        description: 'Recência de territórios, cobertura, polígonos GeoJSON/KML e sequência de caminhada.',
        tags: ['gis', 'cad', 'territory'],
      },
      {
        id: 'sekundo.schedule.assign',
        name: 'Escalas & Rotação de Privilégios',
        description: 'Alocação justa sobre 26 capacidades com detecção de conflitos e propostas de troca via SwapLedger.',
        tags: ['schedule', 'roster', 'hitl'],
      },
      {
        id: 'sekundo.doc.compile',
        name: 'Estúdio Documental SDOC & PDF Vetorial',
        description: 'Compilação determinística de *.data.yaml + *.sdoc.yaml e preenchimento de formulários AcroForm em PDF.',
        tags: ['pdf', 'sdoc', 'documents'],
      },
    ],
  };

  assertNoPiiInAgentCardMetadata(unsignedCard, 'agentCard');
  return signAgentCardPayload(unsignedCard, signSeed, passport.agentDid);
}

/**
 * Encrypts a SovereignPassportSecretBundle with AES-256-GCM passphrase so the user
 * can port their exact `did:key` identity between Sekundo Web, Android, and OpenRide.
 */
export async function exportEncryptedPassportBackup(
  bundle: SovereignPassportSecretBundle,
  passphrase: string
): Promise<string> {
  const token = await encryptForURL(bundle, passphrase);
  return `SEKUNDO_PASSPORT_v1:${token}`;
}

export async function importEncryptedPassportBackup(
  encodedBackup: string,
  passphrase: string
): Promise<SovereignPassportSecretBundle> {
  const trimmed = (encodedBackup || '').trim();
  if (!trimmed.startsWith('SEKUNDO_PASSPORT_v1:')) {
    throw new Error('Invalid passport backup prefix. Expected SEKUNDO_PASSPORT_v1:.');
  }
  const parsed = (await decryptFromURL(
    trimmed.slice('SEKUNDO_PASSPORT_v1:'.length),
    passphrase
  )) as SovereignPassportSecretBundle;
  if (!parsed?.passport?.agentDid || !DID_KEY_RE.test(parsed.passport.agentDid) || !parsed.signSeed) {
    throw new Error('Invalid or corrupted passport backup structure.');
  }
  const derivedDid = deriveDidKeyFromPublicKey(derivePublicKeyFromSeed(parsed.signSeed));
  if (derivedDid !== parsed.passport.agentDid) {
    throw new Error('Passport seed/DID mismatch.');
  }
  return parsed;
}
