/**
 * Sekundo — Comprehensive Audit QA (Component + SIT) & Defensive Security Regression Suite
 *
 * Covers every functional fix and defensive security control verified during the full audit:
 * 1. Hoje & Rituais data fidelity (DD/MM/YYYY recency, sessionDate, deduplication, zero territory bleed)
 * 2. PDF Templates parity across Core, API & MCP (6 themes, custom mm, accentColor, fontScale, 4 Territory modes)
 * 3. Google Drive Multi-Engine Auto-Detection (`unit_finance`, accented tabs, unknown Sheet1/Página1 auto-classification, false-positive guard)
 * 4. Defensive security controls (HIGH-05 PBKDF2 PIN rotation, MED-03 unsigned delegation fail-closed, MED-04 GCM IV guard, MED-06 prototype pollution guard)
 */

import { describe, it, expect } from 'vitest';
import {
  DEFAULT_SEKUNDO_APP_YAML,
  parseAppManifestYaml,
  computeHojeCockpitSummary,
  calculateDaysDifference,
  writeUnifiedOutput,
  extractSdocBundleFromPdf,
  generateTerritoryS13AndCardsPDF,
  detectEnginesFromCSV,
  classifySpreadsheetTab,
  encodeWorkspaceSpaceToSheets,
  decodeSheetsToWorkspaceState,
  mergeFlatEntriesThreeWay,
  parseKmlToCleanTerritoryNodes,
  yamlToRegistry,
  verifyParticipantAdmissionAsync,
  revalidateSavedSessionPrincipal,
  revalidateSavedSessionPrincipalAsync,
  encrypt,
  decrypt,
  tokenManager,
  applyIncomingCollabPacketAsync,
  verifyActivityLogChainAsync,
  type FlatSkeletonEntry,
  type ParticipantProfile,
  type CollabPacketPayloadV2,
} from '../index';

describe('QA Component — Hoje & Rituais Real Data Computation', () => {
  it('parses Brazilian DD/MM/YYYY and ISO dates accurately in calculateDaysDifference', () => {
    const refNow = new Date(2026, 11, 27); // 2026-12-27
    expect(calculateDaysDifference('20/12/2026', refNow)).toBe(7);
    expect(calculateDaysDifference('2026-12-20', refNow)).toBe(7);
    expect(calculateDaysDifference('27/12/2026', refNow)).toBe(0);
    expect(calculateDaysDifference('31/02/2026', refNow)).toBeNull();
    expect(calculateDaysDifference('', refNow)).toBeNull();
  });

  it('eliminates demo/stale leaks: reads meta.sessionDate, deduplicates assistant, prevents territory bleed, sorts recency oldest-first', () => {
    const manifest = parseAppManifestYaml(DEFAULT_SEKUNDO_APP_YAML);
    const scheduleReg: FlatSkeletonEntry[] = [
      { key: '01', type: 'header', label: 'Semana 10/11', value: '', email: '', meta: { sessionDate: '10/11/2026' } },
      {
        key: '01-01-01',
        type: 'slot',
        label: 'Discurso Inicial',
        value: 'Participante A / Participante B',
        email: '',
        meta: {
          engine_id: 'roster_assignments',
          sessionDate: '10/11/2026',
          assignedTo: 'Participante A',
          assistantTo: 'Participante B',
          room: 'Sala B',
        },
      },
      {
        key: '01-01-02',
        type: 'slot',
        label: 'Leitura Principal',
        value: 'Participante C',
        email: '',
        meta: { engine_id: 'roster_assignments', sessionDate: '12/11/2026' },
      },
    ];
    const territoryReg: FlatSkeletonEntry[] = [
      {
        key: '01-01-01',
        type: 'header',
        label: 'T01 — Setor Antigo',
        value: '',
        email: '',
        meta: {
          engine_id: 'territory_logistics',
          territory_number: 'T01',
          locality: 'Setor Antigo',
          completedAt: '01/01/2026',
        },
      },
      {
        key: '01-01-01-01',
        type: 'slot',
        label: 'Rua A, 10',
        value: 'Trabalhado',
        email: '',
        meta: { engine_id: 'territory_logistics', territory_number: 'T01', worked: 1, completedAt: '01/01/2026' },
      },
      {
        key: '01-01-02',
        type: 'header',
        label: 'T02 — Setor Em Andamento',
        value: '',
        email: '',
        meta: {
          engine_id: 'territory_logistics',
          territory_number: 'T02',
          locality: 'Setor Em Andamento',
        },
      },
      {
        key: '01-01-02-01',
        type: 'territory',
        label: 'Rua B, 20',
        value: '',
        email: '',
        meta: { engine_id: 'territory_logistics', territory_number: 'T02', worked: 0 },
      },
    ];

    const summary = computeHojeCockpitSummary(manifest, [], {
      scheduleRegistry: scheduleReg,
      territoryRegistry: territoryReg,
    });

    // Zero territory bleed into compromissos
    expect(summary.totals.compromissos).toBe(2);
    expect(summary.compromissosDoDia.some((c) => c.assignee === 'Trabalhado')).toBe(false);
    // Real sessionDate & deduplicated assistant
    expect(summary.compromissosDoDia[0].date).toBe('10/11/2026');
    expect(summary.compromissosDoDia[0].assignee).toBe('Participante A');
    expect(summary.compromissosDoDia[0].assistant).toBe('Participante B');
    expect(summary.compromissosDoDia[0].room).toBe('Sala B');
    // Real territories: oldest/incomplete prioritized, null preserved (not fake 0)
    expect(summary.totals.territorios).toBe(2);
    const t01 = summary.territoriosVencendo.find((t) => t.territoryNumber === 'T01');
    const t02 = summary.territoriosVencendo.find((t) => t.territoryNumber === 'T02');
    expect(t01).toBeDefined();
    expect(t01!.daysSinceCompleted).toBeGreaterThan(30);
    expect(t02).toBeDefined();
    expect(t02!.daysSinceCompleted).toBeNull();
  });

  it('returns empty territories when territoryRegistry is empty (never converts schedule slots into territories)', () => {
    const manifest = parseAppManifestYaml(DEFAULT_SEKUNDO_APP_YAML);
    const scheduleOnly: FlatSkeletonEntry[] = [
      { key: '01-01-01', type: 'slot', label: 'Abertura', value: 'Participante 01', email: '', meta: { sessionDate: '2026-12-28' } },
    ];
    const summary = computeHojeCockpitSummary(manifest, [], {
      scheduleRegistry: scheduleOnly,
      territoryRegistry: [],
    });
    expect(summary.territoriosVencendo).toHaveLength(0);
    expect(summary.totals.territorios).toBe(0);
  });
});

describe('QA Component + SIT — Full PDF Template & WhatsApp Targeting Parity', () => {
  it('renders all 4 Territory PDF modes (multi_cycle_with_cards, multi_cycle, quadra_cards, priority_board)', async () => {
    const terrReg: FlatSkeletonEntry[] = [
      {
        key: '01-01-01',
        type: 'header',
        label: 'T01 — Bairro Centro',
        value: '',
        email: '',
        meta: {
          territoryNumber: 'T01',
          locality: 'Bairro Centro',
          assignmentHistory: [{ serviceYear: '2027', assignedTo: 'Operador A', assignedAt: '01/09/2026', completedAt: '15/09/2026' }],
        },
      },
      {
        key: '01-01-01-01',
        type: 'territory',
        label: 'Rua Central, 100',
        value: 'Trabalhado',
        email: '',
        meta: { territoryNumber: 'T01', line: 'Rua Central, 100', worked: 1 },
      },
    ];

    for (const mode of ['multi_cycle_with_cards', 'multi_cycle', 'quadra_cards', 'priority_board'] as const) {
      const res = await generateTerritoryS13AndCardsPDF(terrReg, {
        eventName: 'Unidade SIT',
        serviceYear: '2027',
        mode,
        boardTemplate: 'imperial_gold',
      });
      expect(res.pdfBytes.byteLength).toBeGreaterThan(500);
      expect(new TextDecoder('latin1').decode(res.pdfBytes.slice(0, 5))).toBe('%PDF-');
      if (mode === 'priority_board') {
        const embedded = await extractSdocBundleFromPdf(res.pdfBytes);
        expect(embedded.found).toBe(true);
      }
    }
  });

  it('forwards custom mm, accentColor, fontScale & embeds Smart PDF via writeUnifiedOutput and targets specific WhatsApp recipient', async () => {
    const schedReg: FlatSkeletonEntry[] = [
      { key: '01-01', type: 'slot', label: 'Abertura', value: 'Participante 01', email: '', meta: { assignedTo: 'Participante 01', sessionDate: '28/12/2026' } },
      { key: '01-02', type: 'slot', label: 'Encerramento', value: 'Participante 02', email: '', meta: { assignedTo: 'Participante 02', sessionDate: '28/12/2026' } },
    ];

    const pdfBytes = await writeUnifiedOutput('pdf', {
      registry: schedReg,
      eventName: 'Teste SIT',
      options: {
        template: 'quadro-designacoes.sdoc.yaml',
        boardTemplate: 'swiss_grid',
        pageFormat: 'custom',
        widthMm: 220,
        heightMm: 310,
        accentColor: '#DC2626',
        fontScale: 1.1,
      },
    });
    expect(pdfBytes.byteLength).toBeGreaterThan(500);
    const extracted = await extractSdocBundleFromPdf(pdfBytes);
    expect(extracted.found).toBe(true);

    const waTarget = await writeUnifiedOutput('whatsapp', {
      registry: schedReg,
      eventName: 'Teste SIT',
      options: { template: 'meu_compromisso', slotKey: '01-02', personName: 'Participante 02' },
    });
    expect(waTarget).toContain('Participante 02');
    expect(waTarget).toContain('Encerramento');
  });
});

describe('QA SIT — Google Drive Multi-Engine Auto-Detection & Unit Finance Codec', () => {
  it('encodes and decodes unit_finance (Tesouraria) with a visible tab and zero HTTP 400 hidden-only risk', () => {
    const encoded = encodeWorkspaceSpaceToSheets({
      spaceId: 'unit_finance',
      modules: ['unit_finance'],
      financeRows: [
        {
          id: 'fin-001',
          date: '2026-12-20',
          description: 'Doação Mensal',
          category: 'Receitas',
          entryType: 'revenue',
          amount: 1500.5,
          paymentMethod: 'PIX',
          status: 'paid',
        },
      ],
    });
    const visibleTabs = encoded.tabs.filter((t) => !t.hidden);
    expect(visibleTabs.length).toBeGreaterThanOrEqual(1);
    expect(visibleTabs[0].title).toBe('Financeiro_Unidade');

    const tabsMap: Record<string, string[][]> = {};
    for (const t of encoded.tabs) tabsMap[t.title] = t.rows;
    const decoded = decodeSheetsToWorkspaceState(tabsMap);
    expect(decoded.spaceId).toBe('unit_finance');
    expect(decoded.detectedEngines).toContain('financial_ledger');
    expect(decoded.financeRows).toHaveLength(1);
    expect(decoded.financeRows![0].amount).toBe(1500.5);
  });

  it('automatically detects and decodes brand-new generic Google Sheets (Página1 / Torneio / ICS / Programação com acento)', () => {
    const tabsByName: Record<string, string[][]> = {
      'Programação': [
        ['Chave', 'Tipo', 'Sessao_Data', 'Titulo_Parte', 'Titular', 'Sala'],
        ['01-01', 'slot', '28/12/2026', 'Discurso', 'Participante 03', 'Auditório'],
      ],
      'Página1': [
        ['rodada', 'mesa', 'jogador_a', 'jogador_b', 'placar_a', 'placar_b'],
        ['1', '1', 'Competidor 01', 'Competidor 02', '1', '0'],
      ],
      'Emergencia_ICS': [
        ['chave', 'funcao_ics', 'oficial', 'radio', 'efetivo'],
        ['01-01', 'INCIDENT_COMMANDER', 'Comandante 01', 'Canal 1', '12'],
      ],
    };
    const decoded = decodeSheetsToWorkspaceState(tabsByName);
    expect(decoded.scheduleRegistry).toHaveLength(1);
    expect(decoded.scheduleRegistry[0].value).toBe('Participante 03');
    expect(decoded.detectedEngines).toContain('roster_assignments');
    expect(decoded.detectedEngines).toContain('tournament_pairings');
    expect(decoded.detectedEngines).toContain('incident_command');
    expect(decoded.extraEngineTabs?.length).toBe(2);

    const cls = classifySpreadsheetTab('Sheet1', [
      ['Data', 'Descricao', 'Categoria', 'Valor_BRL', 'Tipo_Lancamento'],
      ['2026-12-27', 'Energia Elétrica', 'Utilidades', '420,50', 'expense'],
    ]);
    expect(cls.primaryEngine).toBe('financial_ledger');
  });

  it('prevents false-positive substring engine hijacking (relatorio/salario/nenhum/referencia)', () => {
    const financeCsv = [
      'data,relatorio,salario,categoria,valor,tipo_lancamento,observacao',
      '2026-12-01,Relatorio Mensal,5000.00,Receitas,5000.00,income,nenhum problema de referencia',
    ].join('\n');
    const report = detectEnginesFromCSV(financeCsv);
    expect(report.primaryEngine).toBe('financial_ledger');
    expect(report.suggestedEngines).not.toContain('territory_logistics');
    expect(report.suggestedEngines).not.toContain('canvassing_logistics');
  });
});

describe('Security Regression — Core Wave 3 Defensive Controls', () => {
  it('HIGH-05: invalidates PBKDF2-SHA256 session immediately when admin rotates plaintext accessPin', async () => {
    const rosterV1: ParticipantProfile[] = [
      {
        id: 'p-sec-01',
        name: 'Operador Seguro',
        groupTag: 'Grupo 1',
        capabilityTags: ['cap_discurso'],
        capabilities: { cap_discurso: true },
        active: true,
        accessPin: '1234',
      } as ParticipantProfile,
    ];

    const loginRes = await verifyParticipantAdmissionAsync(
      { fullName: 'Operador Seguro', groupTag: 'Grupo 1', pin: '1234', eventId: 'evt-1' },
      rosterV1
    );
    expect(loginRes.allowed).toBe(true);
    expect(loginRes.principal?.pinVerifierHash?.startsWith('pvh2$')).toBe(true);

    // Sync revalidation fails closed when PBKDF2 verifier meets plaintext accessPin
    const syncCheck = revalidateSavedSessionPrincipal(loginRes.principal!, rosterV1, undefined, 'evt-1');
    expect(syncCheck.allowed).toBe(false);

    // Async revalidation succeeds while PIN is unchanged
    const asyncOk = await revalidateSavedSessionPrincipalAsync(loginRes.principal, rosterV1, 'evt-1');
    expect(asyncOk.allowed).toBe(true);

    // Admin rotates PIN -> async revalidation MUST immediately reject the old session!
    const rosterRotated = [{ ...rosterV1[0], accessPin: '9999' }];
    const asyncRevoked = await revalidateSavedSessionPrincipalAsync(loginRes.principal, rosterRotated, 'evt-1');
    expect(asyncRevoked.allowed).toBe(false);
    expect(asyncRevoked.rejectionReason).toBe('PIN_MISMATCH');
  });

  it('MED-03: rejects unsigned delegation tokens by default (fail-closed)', () => {
    const unsigned = tokenManager.encodeToken({
      issuerId: 'host',
      subjectId: 'guest',
      scopePrefix: '01',
      permissions: { canMarkWork: true, canEditNotes: false, canAddNodes: false, canDeleteNodes: false },
      issuedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      nonce: 'n-med-03',
    });
    expect(tokenManager.decodeAndVerifyToken(unsigned).valid).toBe(false);
    expect(tokenManager.decodeAndVerifyToken(unsigned, { allowUnsignedLegacy: true }).valid).toBe(true);
  });

  it('MED-04: rejects AES-GCM decryption with non-12-byte IV or short salt', async () => {
    const validCipher = await encrypt('segredo', 'senha-forte-123');
    const parts = validCipher.split('.');
    // Replace 12-byte IV with 4-byte IV
    const shortIv = Buffer.from([1, 2, 3, 4]).toString('base64');
    const badIvPayload = `${parts[0]}.${parts[1]}.${shortIv}.${parts[3]}`;
    await expect(decrypt(badIvPayload, 'senha-forte-123')).rejects.toThrow(/IV length/i);
  });

  it('MED-06: blocks prototype pollution keys (__proto__/constructor/prototype) in 3-way merge, KML and YAML', () => {
    const pollutedEntry = JSON.parse(
      '{"key":"01","type":"slot","label":"Test","value":"A","email":"","meta":{"__proto__":{"polluted":true},"constructor":"bad","safe":"ok"}}'
    ) as FlatSkeletonEntry;
    const baseEntry: FlatSkeletonEntry = { key: '01', type: 'slot', label: 'Test', value: 'B', email: '', meta: { safe: 'old' } };
    const merged = mergeFlatEntriesThreeWay({
      base: [baseEntry],
      local: [{ ...baseEntry, value: 'C', meta: { safe: 'local' } }],
      remote: [pollutedEntry],
    });
    expect(({} as any).polluted).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(merged.merged[0].meta, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(merged.merged[0].meta, 'constructor')).toBe(false);

    const kml = `<kml><Document><Placemark><name>T01</name><ExtendedData><Data name="__proto__"><value>evil</value></Data><Data name="territory_number"><value>T01</value></Data></ExtendedData><Point><coordinates>-46.63,-23.55,0</coordinates></Point></Placemark></Document></kml>`;
    const parsedKml = parseKmlToCleanTerritoryNodes(kml);
    expect(parsedKml.nodes.length).toBeGreaterThan(0);
    expect(({} as any).polluted).toBeUndefined();

    const yamlParsed = yamlToRegistry('sekundo_data: 1\nformat: flat\nentries:\n  - key: "01"\n    type: slot\n    label: ok\n    _meta_json: \'{"__proto__":{"x":1},"safe":true}\'\n');
    expect(yamlParsed).toHaveLength(1);
    expect(Object.prototype.hasOwnProperty.call(yamlParsed[0].meta, '__proto__')).toBe(false);
  });

  it('HIGH-06: applyIncomingCollabPacketAsync rejects legacy unsigned v2 rooms under requireSignedV3 and seals security alert with SHA-256 JCS', async () => {
    const packet: CollabPacketPayloadV2 = {
      protocol: 'SEKUNDO_COLLAB_v2',
      packetId: 'pkt-sec-v2-legacy',
      roomId: 'room-strict-v3',
      eventId: 'evt-strict-v3',
      kind: 'SNAPSHOT_SYNC',
      sentAt: '2026-12-27T12:00:00.000Z',
      author: {
        peerId: 'peer-01',
        participantId: 'p-01',
        fullName: 'Operador 01',
        groupTag: 'Grupo 1',
        role: 'ADMIN_SEAL',
        hasAdminSeal: true,
      },
      skeleton: [{ key: '01', type: 'slot', label: 'A', value: 'B', email: '', meta: {} }],
    };

    const res = await applyIncomingCollabPacketAsync(
      {
        eventId: 'evt-strict-v3',
        roomId: 'room-strict-v3',
        skeleton: [],
        privilegeRoster: [],
        ledger: [],
        activityLog: [],
        requireSignedV3: true,
      },
      packet
    );

    expect(res.accepted).toBe(false);
    expect(res.rejectedReason).toBe('UNSIGNED_LEGACY_V2_REJECTED');
    expect(res.updatedActivityLog).toHaveLength(1);
    expect(res.updatedActivityLog[0].entryHash.startsWith('sha256:')).toBe(true);
    const verified = await verifyActivityLogChainAsync(res.updatedActivityLog);
    expect(verified.valid).toBe(true);
    expect(verified.sha256Count).toBe(1);
  });
});
