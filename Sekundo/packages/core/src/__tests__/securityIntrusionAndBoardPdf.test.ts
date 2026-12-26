import { describe, it, expect } from 'vitest';
import {
  buildProgramacaoReuniaoRegistry,
  extractAssignmentBoardItemsFromRegistry,
  buildAssignmentBoardSdocYaml,
  generateAssignmentBoardPdf,
  renderSdocWithEditableAcroForm,
  inspectPDFForm,
  fillAcroForm,
  writeUnifiedOutput,
  compileSdocToPdf,
  S89_4UP_SDOC_YAML,
  DEFAULT_PRIVILEGE_MATRIX_PARTICIPANTS,
  ensureParticipantPrivilegeMatrix,
  sanitizePrivilegeRosterForTransport,
  sanitizePrivilegeRosterForTransportAsync,
  verifyParticipantAdmission,
  verifyParticipantAdmissionAsync,
  revalidateSavedSessionPrincipal,
  computePinVerifierHash,
  computePinVerifierHashAsync,
  verifyPinVerifierAsync,
  isPbkdf2PinVerifier,
  lockSessionWithPin,
  unlockSessionWithPinAsync,
  appendActivityLogEntry,
  appendActivityLogEntryAsync,
  verifyActivityLogChainAsync,
  canonicalizeJcs,
  serializeJcsCanonicalEntry,
  computeAuditHashSha256,
  exportOmniCsvBundle,
  applyIncomingCollabPacket,
  receiveHLC,
  MAX_HLC_FUTURE_DRIFT_MS,
  applyOperationToRegistry,
  buildXlsxBytesFromGrid,
  parseXlsxBytesToGrid,
  extractZipEntries,
  autoGenerateSdocFromRegistry,
  parseSdocYaml,
  solveLayout,
  SdocLimitError,
  SdocCstMutator,
  reconcileDocFieldOps,
  createSetFieldValueOp,
  createHLC,
  type CollabPacketPayloadV2,
} from '../index';

describe('QA Component + SIT — Single-Sheet Editable Notice Board PDF (Quadro de Designações)', () => {
  it('compiles ALL 9 weeks (~90 assignments) onto 1 single A4 page in Portrait and Landscape', async () => {
    const registry = buildProgramacaoReuniaoRegistry();
    const items = extractAssignmentBoardItemsFromRegistry(registry);
    expect(items.length).toBeGreaterThan(70);

    const portrait = await generateAssignmentBoardPdf(items, {
      title: 'QUADRO GERAL DE DESIGNACOES',
      orientation: 'portrait',
      editableAcroForm: false,
    });
    expect(portrait.pageCount).toBe(1);
    expect(portrait.columnCount).toBe(2);
    expect(portrait.renderedItemCount).toBe(items.length);
    expect(new TextDecoder('ascii').decode(portrait.pdfBytes.subarray(0, 5))).toBe('%PDF-');

    const landscape = await generateAssignmentBoardPdf(items.slice(0, 20), {
      title: 'QUADRO SEMANAL',
      orientation: 'landscape',
      editableAcroForm: false,
    });
    expect(landscape.pageCount).toBe(1);
    expect(landscape.renderedItemCount).toBe(20);
  });

  it('generates a native editable AcroForm 1-page Notice Board PDF that can be inspected and re-edited', async () => {
    const registry = buildProgramacaoReuniaoRegistry();
    const week1Items = extractAssignmentBoardItemsFromRegistry(registry, { sessionKey: '01' });
    expect(week1Items.length).toBeGreaterThanOrEqual(8);

    const editable = await generateAssignmentBoardPdf(week1Items, {
      title: 'QUADRO SEMANA 01',
      editableAcroForm: true,
    });
    expect(editable.pageCount).toBe(1);
    expect(editable.editableAcroForm).toBe(true);
    expect(editable.editableFieldCount).toBeGreaterThanOrEqual(week1Items.length * 2 + 4);

    const fields = await inspectPDFForm(editable.pdfBytes);
    const fieldNames = fields.map((f) => f.fieldName);
    expect(fieldNames).toContain('board_title');
    expect(fieldNames).toContain('board_period');
    expect(fieldNames).toContain('slot_1_assignee');
    expect(fields.every((f) => f.page === 1)).toBe(true);

    // Edit inside the generated PDF using AcroForm filler
    const edited = await fillAcroForm(
      editable.pdfBytes,
      {
        board_title: 'QUADRO EDITADO VIA ACROFORM',
        slot_1_assignee: 'Participante 15',
      },
      { flatten: false }
    );
    expect(edited.filledFieldCount).toBe(2);
    const reInspected = await inspectPDFForm(edited.pdfBytes);
    const titleField = reInspected.find((f) => f.fieldName === 'board_title');
    const slot1Field = reInspected.find((f) => f.fieldName === 'slot_1_assignee');
    expect(titleField?.defaultValue).toBe('QUADRO EDITADO VIA ACROFORM');
    expect(slot1Field?.defaultValue).toBe('Participante 15');
  });

  it('renders Studio .sdoc.yaml overrides into editable AcroForm PDF and works via writeUnifiedOutput', async () => {
    const registry = buildProgramacaoReuniaoRegistry();
    const sdocYaml = buildAssignmentBoardSdocYaml(
      extractAssignmentBoardItemsFromRegistry(registry, { sessionKey: '01' }),
      { title: 'QUADRO STUDIO', includeEditableFields: true }
    );

    const rendered = await renderSdocWithEditableAcroForm(sdocYaml, registry, {
      board_title: 'TITULO ALTERADO NO STUDIO',
    });
    expect(rendered.pageCount).toBe(1);
    expect(rendered.fieldCount).toBeGreaterThan(10);
    const fields = await inspectPDFForm(rendered.pdfBytes);
    expect(fields.find((f) => f.fieldName === 'board_title')?.defaultValue).toBe(
      'TITULO ALTERADO NO STUDIO'
    );

    const unifiedBytes = (await writeUnifiedOutput('pdf', {
      registry,
      eventName: 'Unidade Demo',
      options: { template: 'quadro-designacoes' },
    })) as Uint8Array;
    expect(new TextDecoder('ascii').decode(unifiedBytes.subarray(0, 5))).toBe('%PDF-');
  });

  it('excludes session headers from 4-Up slips and resolves sessionDate cleanly', async () => {
    const registry = buildProgramacaoReuniaoRegistry();
    const { displayList } = await compileSdocToPdf(S89_4UP_SDOC_YAML, registry);
    const allCardTexts = displayList.pages
      .flatMap((p) => p.ops)
      .filter((op) => op.kind === 'text')
      .flatMap((op) => (op.kind === 'text' ? op.lines : []));

    // Must not render the session header ("9 de outubro de 2026 | MÓDULO 40, 41") as an activity card
    expect(allCardTexts.some((t) => t.includes('MÓDULO 40, 41'))).toBe(false);
    // Must resolve sessionDate ("09/10/2026") instead of "—"
    expect(allCardTexts.some((t) => t.includes('09/10/2026'))).toBe(true);
  });
});

describe('Security Intrusion Simulations — Core Defensive Shield (Wave 2)', () => {
  it('ATK-01 (CRITICAL-02): blocks predictable default PIN 1001 bypass on transport-sanitized shared links', () => {
    const admin = ensureParticipantPrivilegeMatrix(
      {
        ...DEFAULT_PRIVILEGE_MATRIX_PARTICIPANTS[0],
        hasAdminSeal: true,
        accessPin: '9876',
      },
      0
    );
    // Simulate share.tsx sanitizing roster for URL transport
    const sanitizedRoster = sanitizePrivilegeRosterForTransport([admin]);
    expect(sanitizedRoster[0].accessPin).toBeUndefined();
    expect(sanitizedRoster[0].pinVerifierHash).toBeTruthy();

    // Simulate view.tsx hydrating roster with ensureParticipantPrivilegeMatrix
    const hydratedRoster = sanitizedRoster.map((p, idx) => ensureParticipantPrivilegeMatrix(p, idx));
    expect(hydratedRoster[0].accessPin).toBeUndefined();

    // Attacker tries predictable default PIN "1001" -> MUST BE REJECTED!
    const attack = verifyParticipantAdmission(
      {
        fullName: admin.name,
        groupTag: admin.groupTag,
        pin: '1001',
        eventId: 'evt-shared-01',
      },
      hydratedRoster
    );
    expect(attack.allowed).toBe(false);
    expect(attack.rejectionReason).toBe('PIN_MISMATCH');

    // Legitimate Admin enters real PIN "9876" -> ALLOWED!
    const legit = verifyParticipantAdmission(
      {
        fullName: admin.name,
        groupTag: admin.groupTag,
        pin: '9876',
        eventId: 'evt-shared-01',
      },
      hydratedRoster
    );
    expect(legit.allowed).toBe(true);
    expect(legit.role).toBe('ADMIN_SEAL');
  });

  it('ATK-02 (HIGH-02): blocks empty-roster fail-open, cross-event session reuse, and post-PIN-rotation session reuse', () => {
    const admin = ensureParticipantPrivilegeMatrix(
      { ...DEFAULT_PRIVILEGE_MATRIX_PARTICIPANTS[0], hasAdminSeal: true, accessPin: '4321' },
      0
    );
    const login = verifyParticipantAdmission(
      { fullName: admin.name, groupTag: admin.groupTag, pin: '4321', eventId: 'evt-A' },
      [admin]
    );
    expect(login.allowed).toBe(true);
    const principal = login.principal!;

    // 1. Empty roster must fail-closed
    expect(revalidateSavedSessionPrincipal(principal, []).allowed).toBe(false);
    // 2. Cross-event replay (evt-A session used on evt-B) must fail
    expect(revalidateSavedSessionPrincipal(principal, [admin], undefined, 'evt-B').allowed).toBe(false);
    // 3. PIN rotation must immediately invalidate prior session
    const rotatedAdmin = {
      ...admin,
      accessPin: '8888',
      pinVerifierHash: computePinVerifierHash('8888', admin.id),
    };
    const afterRotation = revalidateSavedSessionPrincipal(principal, [rotatedAdmin], undefined, 'evt-A');
    expect(afterRotation.allowed).toBe(false);
    expect(afterRotation.rejectionReason).toBe('PIN_MISMATCH');
  });

  it('ATK-03 (HIGH-01): Omni-CSV export strips both accessPin and pinVerifierHash from _meta_json', () => {
    const admin = {
      ...ensureParticipantPrivilegeMatrix(DEFAULT_PRIVILEGE_MATRIX_PARTICIPANTS[0], 0),
      accessPin: '7744',
      pinVerifierHash: computePinVerifierHash('7744', DEFAULT_PRIVILEGE_MATRIX_PARTICIPANTS[0].id),
    };
    const csv = exportOmniCsvBundle({
      unitName: 'Unidade Teste',
      participants: [admin],
      includeSheets: ['participant_privilege'],
    });
    expect(csv).not.toContain('7744');
    expect(csv).not.toContain('pinVerifierHash');
    expect(csv).not.toContain(admin.pinVerifierHash);
  });

  it('ATK-04 (HIGH-03): collab room rejects packets with missing/empty eventId or roomId (fail-closed)', () => {
    const admin = ensureParticipantPrivilegeMatrix(
      { ...DEFAULT_PRIVILEGE_MATRIX_PARTICIPANTS[0], hasAdminSeal: true },
      0
    );
    const badPacket: CollabPacketPayloadV2 = {
      protocol: 'SEKUNDO_COLLAB_v2',
      packetId: 'pkt-spoof-1',
      kind: 'DELTA_MUTATION',
      eventId: '', // attacker omits eventId
      roomId: 'room-1',
      sentAt: new Date().toISOString(),
      author: {
        participantId: admin.id,
        fullName: admin.name,
        groupTag: admin.groupTag,
        role: 'ADMIN_SEAL',
        hasAdminSeal: true,
      },
      operations: [],
    };
    const res = applyIncomingCollabPacket(
      {
        eventId: 'evt-real',
        roomId: 'room-1',
        skeleton: [],
        privilegeRoster: [admin],
        ledger: [],
        activityLog: [],
      },
      badPacket
    );
    expect(res.accepted).toBe(false);
    expect(res.rejectedReason).toBe('EVENT_ID_MISMATCH');
  });

  it('ATK-05 (HIGH-08): clamps far-future HLC clock poisoning and sanitizes __node_upsert__ keys', () => {
    const now = 1_760_000_000_000;
    const local = createHLC('node-a', now);
    const poisonedRemote = { physical: now + 365 * 24 * 3600 * 1000, logical: 999, nodeId: 'evil' };
    const merged = receiveHLC(local, poisonedRemote, 'node-a', now);
    expect(merged.physical).toBeLessThanOrEqual(now + MAX_HLC_FUTURE_DRIFT_MS);

    const updated = applyOperationToRegistry([], {
      opId: 'op-1',
      eventId: 'evt-1',
      nodeKey: '01-01',
      field: '__node_upsert__',
      newValue: {
        key: '99-HIJACKED',
        type: 'slot',
        label: 'Test',
        value: 'OK',
        email: '',
        meta: {
          safe: 1,
          hasAdminSeal: true,
          pinVerifierHash: 'stolen',
          ['__proto__']: { polluted: true },
        },
      },
      timestamp: new Date(now).toISOString(),
      authorId: 'peer',
      authorName: 'Peer',
      hlc: `${now}:00001:peer`,
    });
    expect(updated).toHaveLength(1);
    expect(updated[0].key).toBe('01-01');
    expect((updated[0].meta as any).hasAdminSeal).toBeUndefined();
    expect((updated[0].meta as any).pinVerifierHash).toBeUndefined();
    expect(({} as any).polluted).toBeUndefined();
  });

  it('ATK-06 (MEDIUM-06/07): neutralizes whitespace-prefixed XLSX formulas and blocks >128-entry ZIP bombs', () => {
    const grid = [
      ['name', 'formula1', 'formula2', 'formula3'],
      ['ok', " =CMD|' /C calc'!A0", '\t+SUM(1,2)', '\r@HYPERLINK("http://x")'],
    ];
    const xlsxBytes = buildXlsxBytesFromGrid(grid, 'Sheet1');
    const parsed = parseXlsxBytesToGrid(xlsxBytes);
    expect(parsed[1][1].startsWith("'")).toBe(true);
    expect(parsed[1][2].startsWith("'")).toBe(true);
    expect(parsed[1][3].startsWith("'")).toBe(true);

    // Synthesize EOCD claiming 200 entries (> MAX_ZIP_ENTRIES=128)
    const fakeZip = new Uint8Array(22);
    fakeZip[0] = 0x50; fakeZip[1] = 0x4b; fakeZip[2] = 0x05; fakeZip[3] = 0x06;
    fakeZip[10] = 200; fakeZip[11] = 0; // totalEntries = 200
    expect(() => extractZipEntries(fakeZip)).toThrow(/ZIP security limit/);
  });

  it('ATK-07 (MEDIUM-10/11): blocks YAML injection, SDOC table memory bomb, and docOps prototype pollution', () => {
    const evilName = 'Titulo"\nrepeat:\n  over: "all"\n  per_page: 99999\n#';
    const generated = autoGenerateSdocFromRegistry([], evilName);
    const parsed = parseSdocYaml(generated);
    expect(parsed.doc).not.toBeNull();
    expect(parsed.doc?.name).toBe(evilName);

    // Table bomb (200x200 = 80,000 ops > MAX_SDOC_PRIMITIVES=20,000) must reject BEFORE loop
    const cols = Array.from({ length: 200 }, () => 1).join(', ');
    const rows = Array.from({ length: 200 }, () => 1).join(', ');
    const bombYaml = `sdoc: 1\nname: Bomb\npage:\n  format: a4\nlayers:\n  - id: l1\n    items:\n      - { id: t1, type: table, x: 0, y: 0, cols: [${cols}], rows: [${rows}] }\n`;
    const parsedBomb = parseSdocYaml(bombYaml);
    expect(() => solveLayout(parsedBomb.doc!)).toThrow(SdocLimitError);

    // docOps & CST Mutator prototype pollution guard
    const hlc = createHLC('node-1');
    const opProto = createSetFieldValueOp('rec_1', '__proto__', 'polluted', hlc);
    const opCtor = createSetFieldValueOp('rec_1', 'constructor', 'polluted', hlc);
    const rec = reconcileDocFieldOps({ form: 1, records: [{ id: 'rec_1', values: {} }] }, [opProto, opCtor]);
    expect(Object.prototype.hasOwnProperty.call(rec.doc.records[0].values, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(rec.doc.records[0].values, 'constructor')).toBe(false);
    const cstOrig = 'sdoc: 1\nname: Safe\n';
    expect(SdocCstMutator.setInPlace(cstOrig, ['__proto__', 'polluted'], true)).toBe(cstOrig);
  });

  it('ATK-08 (Phase 2 — PBKDF2-HMAC-SHA256 PIN & Viewer Verifier Stripping): salts per-participant PINs and strips verifiers on read-only links', async () => {
    const h1 = await computePinVerifierHashAsync('4829', 'p-01', { iterations: 10_000 });
    const h2 = await computePinVerifierHashAsync('4829', 'p-02', { iterations: 10_000 });
    const h1Again = await computePinVerifierHashAsync('4829', 'p-01', { iterations: 10_000 });
    expect(isPbkdf2PinVerifier(h1)).toBe(true);
    expect(h1).not.toBe(h2);
    expect(h1).not.toBe(h1Again); // random 16-byte salt per call

    expect(await verifyPinVerifierAsync('4829', 'p-01', h1)).toBe(true);
    expect(await verifyPinVerifierAsync('0000', 'p-01', h1)).toBe(false);
    // Rejects iteration-count downgrade attack (< 10_000)
    const downgraded = h1.replace(/^pvh2\$\d+\$/, 'pvh2$50$');
    expect(await verifyPinVerifierAsync('4829', 'p-01', downgraded)).toBe(false);

    const profileWithPbkdf2 = {
      ...DEFAULT_PRIVILEGE_MATRIX_PARTICIPANTS[0],
      id: 'p-01',
      accessPin: undefined,
      pinVerifierHash: h1,
      hasAdminSeal: true,
    };
    const admissionOk = await verifyParticipantAdmissionAsync(
      {
        fullName: profileWithPbkdf2.name,
        groupTag: profileWithPbkdf2.groupTag,
        pin: '4829',
        eventId: 'evt-p2',
      },
      [profileWithPbkdf2]
    );
    expect(admissionOk.allowed).toBe(true);
    expect(admissionOk.principal?.pinVerifierHash).toBe(h1);

    const locked = lockSessionWithPin(admissionOk.principal!);
    const wrongUnlock = await unlockSessionWithPinAsync(locked, '9999');
    expect(wrongUnlock.unlocked).toBe(false);
    const rightUnlock = await unlockSessionWithPinAsync(locked, '4829');
    expect(rightUnlock.unlocked).toBe(true);

    // Read-only link strips BOTH accessPin and pinVerifierHash; edit link upgrades to PBKDF2
    const rawRoster = [{ ...DEFAULT_PRIVILEGE_MATRIX_PARTICIPANTS[0], id: 'p-edit', accessPin: '7741', pinVerifierHash: undefined }];
    const readRoster = await sanitizePrivilegeRosterForTransportAsync(rawRoster, { mode: 'read' });
    expect(readRoster?.[0].accessPin).toBeUndefined();
    expect(readRoster?.[0].pinVerifierHash).toBeUndefined();

    const editRoster = await sanitizePrivilegeRosterForTransportAsync(rawRoster, { mode: 'edit' });
    expect(editRoster?.[0].accessPin).toBeUndefined();
    expect(isPbkdf2PinVerifier(editRoster?.[0].pinVerifierHash)).toBe(true);
  });

  it('ATK-09 (Phase 2 — Audit Log SHA-256 + JCS): prevents delimiter collisions and validates mixed/SHA-256 tamper-evident chains', async () => {
    expect(canonicalizeJcs({ b: 2, a: 1, c: undefined })).toBe('{"a":1,"b":2}');

    // Legacy entry followed by SHA-256 JCS entries (seamless transition chain)
    const { updatedLog: log1 } = appendActivityLogEntry([], {
      eventId: 'evt-audit',
      actorId: 'u1',
      actorName: 'Participante 01',
      actorRole: 'ADMIN_SEAL',
      actionType: 'IDENTITY_CONFIRMED',
      summary: 'Entrada legada',
    });
    const { updatedLog: log2 } = await appendActivityLogEntryAsync(log1, {
      eventId: 'evt-audit',
      actorId: 'u1',
      actorName: 'Participante 01',
      actorRole: 'ADMIN_SEAL',
      actionType: 'CELL_EDITED',
      targetSheet: 'escala',
      summary: 'Alterou|campo|critico',
      beforeValue: 'A',
      afterValue: 'B',
    });
    expect(log2[1].entryHash.startsWith('sha256:')).toBe(true);
    const checkValid = await verifyActivityLogChainAsync(log2);
    expect(checkValid.valid).toBe(true);
    expect(checkValid.legacyCount).toBe(1);
    expect(checkValid.sha256Count).toBe(1);

    // Delimiter-collision resistance: moving text across `|` boundaries yields distinct JCS SHA-256 hashes
    const hashA = await computeAuditHashSha256(
      serializeJcsCanonicalEntry({ ...log2[1], targetSheet: 'a|b', summary: 'c' }, log2[1].prevHash)
    );
    const hashB = await computeAuditHashSha256(
      serializeJcsCanonicalEntry({ ...log2[1], targetSheet: 'a', summary: 'b|c' }, log2[1].prevHash)
    );
    expect(hashA).not.toBe(hashB);

    // Tampering 1 character breaks chain verification at exact index
    const tampered = [log2[0], { ...log2[1], afterValue: 'TAMPERED' }];
    const checkTampered = await verifyActivityLogChainAsync(tampered);
    expect(checkTampered.valid).toBe(false);
    expect(checkTampered.brokenAtIndex).toBe(1);
  });
});
