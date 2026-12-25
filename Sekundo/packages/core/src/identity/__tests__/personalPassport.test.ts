/**
 * Sekundo — Sovereign Personal Passport (`did:key`) & A2A v1.0 AgentCard Unit Tests
 */

import { describe, it, expect } from 'vitest';
import {
  createPersonalPassport,
  deriveDidKeyFromPublicKey,
  extractPublicKeyFromDidKey,
  buildSignedSekundoAgentCard,
  verifyAgentCardSelfSignature,
  assertNoPiiInAgentCardMetadata,
  exportEncryptedPassportBackup,
  importEncryptedPassportBackup,
  DID_KEY_RE,
} from '../personalPassport';

describe('personalPassport — Sovereign did:key & OpenRide-Compatible A2A v1.0 AgentCard', () => {
  it('mints a deterministic Ed25519 did:key, JWK, and self-signed A2A v1.0 AgentCard', async () => {
    const bundle = await createPersonalPassport({
      displayName: 'Augusto Lab',
      jobTitle: 'Operacoes Soberanas e Agentes',
    });

    expect(bundle.passport.agentDid).toMatch(DID_KEY_RE);
    expect(bundle.passport.publicKeyJwk.kty).toBe('OKP');
    expect(bundle.passport.publicKeyJwk.crv).toBe('Ed25519');
    expect(bundle.passport.keyThumbprint.length).toBeGreaterThanOrEqual(32);

    // Round-trip did:key <-> raw Ed25519 public key
    const extractedPub = extractPublicKeyFromDidKey(bundle.passport.agentDid);
    expect(extractedPub).toBe(bundle.passport.verifyPub);
    expect(deriveDidKeyFromPublicKey(extractedPub)).toBe(bundle.passport.agentDid);

    const card = buildSignedSekundoAgentCard(bundle, {
      baseUrl: 'https://sekundo.heisslab.com.br',
      city: 'Curitiba',
      state: 'PR',
    });

    expect(card.protocolVersion).toBe('1.0');
    expect(card.supportedInterfaces[0].protocolBinding).toBe('JSONRPC');
    expect(card.skills.length).toBeGreaterThanOrEqual(5);

    const check = verifyAgentCardSelfSignature(card);
    expect(check.valid).toBe(true);
    expect(check.agentDid).toBe(bundle.passport.agentDid);

    // Tampering with card name must invalidate Ed25519 JWS signature
    const tampered = { ...card, name: 'Impostor Agent' };
    expect(verifyAgentCardSelfSignature(tampered).valid).toBe(false);
  });

  it('blocks PII (CPF, email, BR phone, license plate) from public AgentCard metadata', () => {
    expect(() => assertNoPiiInAgentCardMetadata({ displayName: 'Joao 123.456.789-00' })).toThrow(/CPF/i);
    expect(() => assertNoPiiInAgentCardMetadata({ jobTitle: 'contato@empresa.com' })).toThrow(/Email/i);
    expect(() => assertNoPiiInAgentCardMetadata({ bio: '(41) 99988-7766' })).toThrow(/Phone/i);
    expect(() => assertNoPiiInAgentCardMetadata({ vehicle: 'ABC1D23' })).toThrow(/Plate/i);
  });

  it('round-trips AES-256-GCM encrypted passport backup across devices', async () => {
    const bundle = await createPersonalPassport({ displayName: 'Backup Test' });
    const encrypted = await exportEncryptedPassportBackup(bundle, 'minha-senha-forte-2026');
    expect(encrypted.startsWith('SEKUNDO_PASSPORT_v1:')).toBe(true);
    expect(encrypted).not.toContain(bundle.signSeed);

    const restored = await importEncryptedPassportBackup(encrypted, 'minha-senha-forte-2026');
    expect(restored.passport.agentDid).toBe(bundle.passport.agentDid);
    expect(restored.signSeed).toBe(bundle.signSeed);

    await expect(importEncryptedPassportBackup(encrypted, 'senha-errada')).rejects.toThrow();
  });
});
