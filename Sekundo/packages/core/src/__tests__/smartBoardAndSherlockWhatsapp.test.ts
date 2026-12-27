import { describe, it, expect } from 'vitest';
import {
  BOARD_TEMPLATE_LIST,
  BOARD_PAGE_FORMAT_OPTIONS,
  buildProgramacaoReuniaoRegistry,
  extractAssignmentBoardItemsFromRegistry,
  generateAssignmentBoardPdf,
  extractSdocBundleFromPdf,
  inspectAssignmentBoardPdf,
  patchAssignmentBoardState,
  DEFAULT_PRIVILEGE_MATRIX_PARTICIPANTS,
  DEFAULT_WHATSAPP_ASSISTANT_CONFIG,
  normalizeWhatsAppPhone,
  formatWhatsAppPhoneDisplay,
  updateParticipantPhoneInDirectory,
  extractStructuredSessions,
  buildWeeklyWhatsAppDispatchQueue,
  formatSherlockBatchJson,
  formatIndividualCommitmentWhatsApp,
  exportOmniCsvBundle,
  importOmniCsvBundle,
  encodeWorkspaceSpaceToSheets,
  decodeSheetsToWorkspaceState,
  mergeParticipantsThreeWay,
  SHEET_TAB_NAMES,
  type BoardTemplateId,
  type PageFormatId,
} from '../index';

describe('Multi-Template & Multi-Sheet Smart Hybrid Notice Board PDF Engine', () => {
  const registry = buildProgramacaoReuniaoRegistry();
  const week1Items = extractAssignmentBoardItemsFromRegistry(registry, { sessionKey: '01' });

  it('exposes all 6 editorial templates and 7 standard physical page formats (A3/A4/A5/Letter/Legal/Tabloid/Executive)', () => {
    expect(BOARD_TEMPLATE_LIST.map((t) => t.id)).toEqual([
      'editorial_slate',
      'swiss_grid',
      'imperial_gold',
      'botanical_sage',
      'blueprint_cad',
      'high_contrast_mural',
    ]);
    expect(BOARD_PAGE_FORMAT_OPTIONS.map((f) => f.id)).toEqual([
      'a4',
      'a3',
      'a5',
      'letter',
      'legal',
      'tabloid',
      'executive',
    ]);
  });

  it('renders every template across A3, A4, A5, and Custom sizes with Smart Hybrid PDF lossless /EmbeddedFiles', async () => {
    const matrix: Array<[BoardTemplateId, PageFormatId, 'portrait' | 'landscape', 'auto' | 1 | 2 | 3]> = [
      ['editorial_slate', 'a4', 'portrait', 1],
      ['swiss_grid', 'a3', 'portrait', 2],
      ['imperial_gold', 'letter', 'portrait', 1],
      ['botanical_sage', 'a5', 'portrait', 1],
      ['blueprint_cad', 'a3', 'landscape', 3],
      ['high_contrast_mural', 'a5', 'landscape', 1],
    ];

    for (const [template, pageFormat, orientation, columns] of matrix) {
      const res = await generateAssignmentBoardPdf(week1Items, {
        title: `QUADRO ${template.toUpperCase()}`,
        template,
        pageFormat,
        orientation,
        columns,
        editableAcroForm: template === 'imperial_gold',
        embedSource: true,
      });
      expect(res.pageCount).toBe(1);
      expect(res.template).toBe(template);
      expect(res.pageFormat).toBe(pageFormat);
      expect(res.smartEmbedded).toBe(true);
      expect(res.renderedItemCount).toBe(week1Items.length);

      // Verify lossless Smart PDF extraction directly from binary PDF
      const extracted = await extractSdocBundleFromPdf(res.pdfBytes);
      expect(extracted.found).toBe(true);
      expect(extracted.sdocYaml).toContain('sdoc: 1');
      expect(extracted.manifest?.template).toBe(template);

      const inspected = await inspectAssignmentBoardPdf(res.pdfBytes);
      expect(inspected).not.toBeNull();
      expect(inspected?.sourceKind).toBe('smart_pdf_embedded');
      expect(inspected?.template).toBe(template);
      expect(inspected?.pageFormat).toBe(pageFormat);
      expect(inspected?.assignments.length).toBe(week1Items.length);
    }
  });

  it('supports lossless PDF -> Inspect -> Patch (restyle + resize A4 to A3) -> Re-render without recreating from scratch', async () => {
    const initial = await generateAssignmentBoardPdf(week1Items, {
      title: 'QUADRO ORIGINAL A4',
      template: 'editorial_slate',
      pageFormat: 'a4',
      editableAcroForm: false,
    });

    const inspected = await inspectAssignmentBoardPdf(initial.pdfBytes);
    expect(inspected).not.toBeNull();

    const patched = patchAssignmentBoardState(inspected!, {
      title: 'QUADRO REESTILIZADO EM A3',
      template: 'blueprint_cad',
      pageFormat: 'a3',
      orientation: 'landscape',
      updates: [{ index: 1, assignee: 'Participante 20' }],
    });

    const rerendered = await generateAssignmentBoardPdf(patched.assignments, {
      ...patched.config,
      editableAcroForm: true,
    });
    expect(rerendered.pageFormat).toBe('a3');
    expect(rerendered.pageWidthMm).toBe(420);
    expect(rerendered.pageHeightMm).toBe(297);
    expect(rerendered.template).toBe('blueprint_cad');

    const reinspected = await inspectAssignmentBoardPdf(rerendered.pdfBytes);
    expect(reinspected?.title).toBe('QUADRO REESTILIZADO EM A3');
    expect(reinspected?.template).toBe('blueprint_cad');
    expect(reinspected?.assignments[0].assignee).toBe('Participante 20');
  });
});

describe('Automated Participant WhatsApp Numbers & Sherlock Direct Dispatch', () => {
  it('normalizes Brazilian & international WhatsApp numbers while ignoring short PINs', () => {
    expect(normalizeWhatsAppPhone('(41) 99988-7766')).toBe('5541999887766');
    expect(normalizeWhatsAppPhone('+55 11 98765-4321')).toBe('5511987654321');
    expect(normalizeWhatsAppPhone('1234')).toBe(''); // PIN must never be treated as phone
    expect(formatWhatsAppPhoneDisplay('41999887766')).toBe('+55 (41) 99988-7766');
  });

  it('persists participant WhatsApp numbers losslessly through Omni-CSV, Google Sheets Codec, and 3-Way Merge', () => {
    const dirWithPhones = updateParticipantPhoneInDirectory(
      DEFAULT_PRIVILEGE_MATRIX_PARTICIPANTS,
      'Participante 12',
      '(41) 99123-4567'
    );
    const dirWithTwo = updateParticipantPhoneInDirectory(
      dirWithPhones,
      'Participante 01',
      '41998765432'
    );

    // 1. Omni-CSV Roundtrip
    const csv = exportOmniCsvBundle(
      { unitName: 'Unidade Demo', participants: dirWithTwo },
      { onlySheets: ['participant_privilege'] }
    );
    expect(csv).toContain('5541991234567');
    const imported = importOmniCsvBundle(csv);
    const p12Csv = imported.participants.find((p) => p.name === 'Participante 12');
    const p01Csv = imported.participants.find((p) => p.name === 'Participante 01');
    expect(p12Csv?.phone).toBe('5541991234567');
    expect(p01Csv?.phone).toBe('5541998765432');

    // 2. Google Sheets Codec (`Matriz_Privilegios` WhatsApp column)
    const encoded = encodeWorkspaceSpaceToSheets({
      spaceId: 'admin_governance',
      modules: ['privilege_matrix'],
      participants: dirWithTwo,
    });
    const privTab = encoded.tabs.find((t) => t.title === SHEET_TAB_NAMES.PRIVILEGES)!;
    expect(privTab.rows[0]).toContain('WhatsApp');
    const tabsMap: Record<string, string[][]> = {};
    for (const t of encoded.tabs) tabsMap[t.title] = t.rows;
    const decoded = decodeSheetsToWorkspaceState(tabsMap);
    expect(decoded.participants.find((p) => p.name === 'Participante 12')?.phone).toBe('5541991234567');

    // 3. 3-Way Merge preserves remote WhatsApp edit while keeping local capability edit
    const base = [DEFAULT_PRIVILEGE_MATRIX_PARTICIPANTS[0]];
    const local = [
      {
        ...DEFAULT_PRIVILEGE_MATRIX_PARTICIPANTS[0],
        capabilities: { ...DEFAULT_PRIVILEGE_MATRIX_PARTICIPANTS[0].capabilities, cap_leitura_tecnica: true },
      },
    ];
    const remote = [
      {
        ...DEFAULT_PRIVILEGE_MATRIX_PARTICIPANTS[0],
        phone: '5541990001122',
      },
    ];
    const merged = mergeParticipantsThreeWay({ base, local, remote });
    expect(merged.conflicts).toHaveLength(0);
    expect(merged.merged[0].phone).toBe('5541990001122');
    expect(merged.merged[0].capabilities?.cap_leitura_tecnica).toBe(true);
  });

  it('builds a consolidated neutral Sekundo weekly dispatch queue with direct wa.me links and optional custom persona', () => {
    const registry = buildProgramacaoReuniaoRegistry();
    const sessions = extractStructuredSessions(registry);
    const week1 = sessions[0];

    let dir = updateParticipantPhoneInDirectory(
      DEFAULT_PRIVILEGE_MATRIX_PARTICIPANTS,
      'Participante 12',
      '(41) 99123-4567'
    );
    dir = updateParticipantPhoneInDirectory(dir, 'Participante 13', '11988887777');

    // 1. Neutral out-of-the-box Sekundo assistant default (zero hardcoded personal names)
    const queue = buildWeeklyWhatsAppDispatchQueue(week1, dir, DEFAULT_WHATSAPP_ASSISTANT_CONFIG);
    expect(queue.length).toBeGreaterThan(5);

    const p12 = queue.find((q) => q.recipientName === 'Participante 12')!;
    expect(p12).toBeDefined();
    expect(p12.hasValidPhone).toBe(true);
    expect(p12.phoneE164).toBe('5541991234567');
    expect(p12.assignments.length).toBeGreaterThanOrEqual(2); // Consolidated Chair + Part 8!
    expect(p12.message).toContain('Eu sou o assistente do *Sekundo*');
    expect(p12.message).toContain('Você tem designação nesta semana!');
    expect(p12.whatsappUrl.startsWith('https://api.whatsapp.com/send?phone=5541991234567&text=')).toBe(true);
    expect(p12.whatsappUrl).not.toContain('wa.me');
    // UTF-8 4-byte emoji (👋 = %F0%9F%91%8B) must be preserved intact (never corrupted to %EF%BF%BD)
    expect(p12.whatsappUrl).toContain('%F0%9F%91%8B');
    expect(p12.whatsappUrl).not.toContain('%EF%BF%BD');

    // Individual card uses neutral Sekundo greeting by default
    const slot4 = week1.sections[1].slots[0];
    const indivMsg = formatIndividualCommitmentWhatsApp(
      slot4,
      week1,
      'primary',
      DEFAULT_WHATSAPP_ASSISTANT_CONFIG
    );
    expect(indivMsg).toContain('Eu sou o assistente do *Sekundo*');

    // 2. Optional user-customized persona (e.g. local bot + organizer configured in UI settings)
    const customMsg = formatIndividualCommitmentWhatsApp(slot4, week1, 'primary', {
      enabled: true,
      assistantName: 'Sherlock',
      ownerName: 'Coordenação',
    });
    expect(customMsg).toContain('Eu sou o *Sherlock*, assistente de IA de *Coordenação*');

    // Batch JSON payload for automated WhatsApp dispatch
    const batch = JSON.parse(formatSherlockBatchJson(queue, week1, DEFAULT_WHATSAPP_ASSISTANT_CONFIG));
    expect(batch.schema).toBe('sekundo-whatsapp-dispatch-v1');
    expect(batch.assistantName).toBe('Sekundo');
    expect(batch.ownerName).toBe('');
    expect(batch.readyWithPhoneCount).toBe(2);
  });
});
