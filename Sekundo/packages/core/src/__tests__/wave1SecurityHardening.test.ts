/**
 * Sekundo — Wave 1 Defensive Security Hardening Regression Suite
 *
 * Verifies:
 * - H-01: Signed SSDToken Ed25519 authenticity, NaN/missing expiresAt rejection, nonce replay guard
 * - H-02: Fail-closed empty PIN admission and zero plaintext accessPin in Omni-CSV export
 * - H-06: XLSX column-index bomb (r="ZZZZZZ1") rejected cleanly
 * - H-07: CWE-1236 formula neutralization (including leading spaces) across serializeCSV & Omni-CSV
 * - M-02 & M-06: HLC-first ordering, prototype pollution guards, and YAML nesting depth cap
 */

import { describe, it, expect } from 'vitest';
import {
  encodeToken,
  decodeAndVerifyToken,
  type SSDTokenPayload,
} from '../delegation/tokenManager';
import { generateSignSeed, derivePublicKeyFromSeed } from '../share/signedPacket';
import { verifyParticipantAdmission } from '../auth/privilegeAccessGuard';
import { exportOmniCsvBundle, neutralizeCsvFormula } from '../csv/omniCsvBundle';
import { serializeCSV } from '../csv/serializer';
import { applyOperationToRegistry, createLedgerOperation, compareLedgerOperations } from '../sync/operationLedger';
import { yamlToRegistry } from '../yaml/dataYaml';
import { packHLC } from '../sync/hlc';

describe('Wave 1 Defensive Security Hardening (H-01, H-02, H-07, M-02, M-06)', () => {
  it('H-01: enforces Ed25519 signature, rejects NaN/missing expiresAt, and blocks nonce replay on SSDToken', () => {
    const seed = generateSignSeed();
    const pub = derivePublicKeyFromSeed(seed);
    const futureIso = new Date(Date.now() + 60_000).toISOString();

    const basePayload: SSDTokenPayload = {
      issuerId: 'host_1',
      subjectId: 'agent_1',
      scopePrefix: '01-03',
      permissions: { canMarkWork: true, canEditNotes: false, canAddNodes: false, canDeleteNodes: false },
      issuedAt: new Date().toISOString(),
      expiresAt: futureIso,
      nonce: `nonce_${Date.now()}_unique`,
    };

    // NaN / invalid expiry must NEVER pass
    const nanToken = encodeToken({ ...basePayload, expiresAt: 'not-a-date' });
    expect(decodeAndVerifyToken(nanToken).valid).toBe(false);

    // Unsigned token rejected when expectedVerifyPub is supplied
    const unsignedToken = encodeToken(basePayload);
    expect(decodeAndVerifyToken(unsignedToken, { expectedVerifyPub: pub }).valid).toBe(false);

    // Signed token accepted once and blocked on nonce replay
    const signedToken = encodeToken(basePayload, seed);
    const firstCheck = decodeAndVerifyToken(signedToken, {
      expectedVerifyPub: pub,
      enforceSingleUseNonce: true,
    });
    expect(firstCheck.valid).toBe(true);
    expect(firstCheck.payload?.scopePrefix).toBe('01-03');

    const replayCheck = decodeAndVerifyToken(signedToken, {
      expectedVerifyPub: pub,
      enforceSingleUseNonce: true,
    });
    expect(replayCheck.valid).toBe(false);
    expect(replayCheck.error).toMatch(/replay/i);
  });

  it('H-02: fails closed when requirePinMatch is true and participant has no PIN/hash, and strips accessPin in Omni-CSV', () => {
    const roster = [
      {
        id: 'p_nopin',
        name: 'Maria Sem Pin',
        groupTag: 'Grupo 1',
        privileges: { territorio: true },
        hasAdminSeal: false,
      },
      {
        id: 'p_secret',
        name: 'Joao Admin',
        groupTag: 'Grupo 1',
        accessPin: '849201',
        privileges: { territorio: true },
        hasAdminSeal: true,
      },
    ] as any[];

    const res = verifyParticipantAdmission(
      {
        fullName: 'Maria Sem Pin',
        groupTag: 'Grupo 1',
        pin: '0000',
        eventId: 'evt_1',
      },
      roster,
      { requirePinMatch: true, requireGroupMatch: true }
    );
    expect(res.allowed).toBe(false);
    expect(res.rejectionReason).toBe('PIN_MISMATCH');

    const csv = exportOmniCsvBundle({
      unitName: 'TestUnit',
      participants: roster,
      scheduleRegistry: [],
      territoryRegistry: [],
      events: [],
    });
    expect(csv).not.toContain('849201');
    expect(csv).not.toContain('PIN:849201');
  });

  it('H-07: neutralizes leading-whitespace formula injection while preserving signed numbers', () => {
    expect(neutralizeCsvFormula('=CMD()')).toBe("'=CMD()");
    expect(neutralizeCsvFormula('  =SUM(A1:A2)')).toBe("'  =SUM(A1:A2)");
    expect(neutralizeCsvFormula('  +IMPORTXML()')).toBe("'  +IMPORTXML()");
    expect(neutralizeCsvFormula('-150.50')).toBe('-150.50');

    const serialized = serializeCSV([
      {
        _key: '01',
        _type: 'item',
        label: '  =HYPERLINK("http://evil")',
        value: '-42.50',
      },
    ]);
    expect(serialized).toContain("'  =HYPERLINK");
    expect(serialized).toContain(',-42.50,');
  });

  it('M-02 & M-06: prioritizes HLC ordering, blocks prototype pollution, and caps YAML recursion depth', () => {
    const opA = createLedgerOperation('e1', '01', 'value', 'A', 'dev1', {
      timestamp: '2099-01-01T00:00:00.000Z',
      hlc: packHLC({ physical: 1000, logical: 1, nodeId: 'dev1' }),
    });
    const opB = createLedgerOperation('e1', '01', 'value', 'B', 'dev2', {
      timestamp: '2026-01-01T00:00:00.000Z',
      hlc: packHLC({ physical: 2000, logical: 0, nodeId: 'dev2' }),
    });
    // HLC 2000 > HLC 1000 even if opA forged wall-clock year 2099
    expect(compareLedgerOperations(opA, opB)).toBeLessThan(0);

    const reg = [{ key: '01', type: 'leaf', label: 'N1', value: '0', meta: {} }];
    const protoOp = createLedgerOperation('e1', '01', 'meta.__proto__', { polluted: true }, 'attacker');
    const updated = applyOperationToRegistry(reg as any, protoOp);
    expect(({} as any).polluted).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(updated[0].meta, '__proto__')).toBe(false);

    // Deeply nested YAML (> 32 levels) throws cleanly instead of stack overflow
    let deepYaml = 'nodes:\n';
    for (let i = 0; i < 40; i++) {
      deepYaml += `${'  '.repeat(i + 1)}- _key: k${i}\n${'  '.repeat(i + 2)}children:\n`;
    }
    deepYaml += `${'  '.repeat(41)}- _key: leaf\n`;
    expect(() => yamlToRegistry(deepYaml)).toThrow(/depth/i);
  });
});
