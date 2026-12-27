import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  MCP_TOOLS,
  MCP_RESOURCES,
  MCP_PROMPTS,
  handleJsonRpcRequest,
  validateOutboundUrl,
  resolveSafeWorkspacePath,
} from '../src/mcpServer.mjs';

async function run() {
  // 1. Initialize handshake
  const init = await handleJsonRpcRequest({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
  assert.equal(init.result.serverInfo.name, '@heisslab/sekundo-mcp');
  assert.equal(init.result.protocolVersion, '2024-11-05');

  // 2. Tools, Resources, Prompts inventory
  const tools = await handleJsonRpcRequest({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.equal(tools.result.tools.length, 25);
  assert.equal(MCP_TOOLS.length, 25);

  const resources = await handleJsonRpcRequest({ jsonrpc: '2.0', id: 3, method: 'resources/list' });
  assert.equal(resources.result.resources.length, 5);
  assert.equal(MCP_RESOURCES.length, 5);

  const prompts = await handleJsonRpcRequest({ jsonrpc: '2.0', id: 4, method: 'prompts/list' });
  assert.equal(prompts.result.prompts.length, 4);
  assert.equal(MCP_PROMPTS.length, 4);

  // 3. Deterministic offline tool call (Passport did:key + Zero-PII check)
  const syntheticDid = 'did:key:' + 'z6Mk' + '1'.repeat(44);
  const okPassport = await handleJsonRpcRequest({
    jsonrpc: '2.0',
    id: 5,
    method: 'tools/call',
    params: {
      name: 'sekundo_passport_inspect',
      arguments: {
        agentDid: syntheticDid,
        displayName: 'Operador Lab',
        jobTitle: 'Operacoes Soberanas',
      },
    },
  });
  const parsedOk = JSON.parse(okPassport.result.content[0].text);
  assert.equal(parsedOk.validDid, true);
  assert.equal(parsedOk.zeroPiiCompliant, true);
  assert.equal(parsedOk.openrideCompatible, true);

  const piiPassport = await handleJsonRpcRequest({
    jsonrpc: '2.0',
    id: 6,
    method: 'tools/call',
    params: {
      name: 'sekundo_passport_inspect',
      arguments: {
        agentDid: syntheticDid,
        displayName: '123.456.789-00',
      },
    },
  });
  const parsedPii = JSON.parse(piiPassport.result.content[0].text);
  assert.equal(parsedPii.zeroPiiCompliant, false);
  assert.equal(parsedPii.openrideCompatible, false);

  // 4. Resource read (interop + assignment board template)
  const interop = await handleJsonRpcRequest({
    jsonrpc: '2.0',
    id: 7,
    method: 'resources/read',
    params: { uri: 'sekundo://interop/openride' },
  });
  assert.ok(interop.result.contents[0].text.includes('x.sekundo.workspace_hub'));

  const boardRes = await handleJsonRpcRequest({
    jsonrpc: '2.0',
    id: 8,
    method: 'resources/read',
    params: { uri: 'sekundo://templates/assignment-board' },
  });
  assert.ok(boardRes.result.contents[0].text.includes('quadro-designacoes.sdoc.yaml'));

  // 5. Single-Sheet Editable Notice Board E2E via MCP (create -> inspect -> patch -> render editable PDF)
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sekundo-mcp-board-'));
  const prevWorkdir = process.env.SEKUNDO_MCP_WORKDIR;
  process.env.SEKUNDO_MCP_WORKDIR = tmpDir;
  try {
    const createResp = await handleJsonRpcRequest({
      jsonrpc: '2.0',
      id: 9,
      method: 'tools/call',
      params: {
        name: 'sekundo_board_create',
        arguments: {
          title: 'QUADRO DE OUTUBRO',
          subtitle: 'Unidade Central',
          periodLabel: '09/10/2026',
          outputPath: 'quadro.sdoc.yaml',
          assignments: [
            { partTitle: '1. Abertura', assignee: 'Participante 01', date: '09/10/2026', room: 'Auditório' },
            { partTitle: '2. Análise', assignee: 'Participante 02', assistant: 'Participante 03', date: '09/10/2026', room: 'Auditório' },
            { partTitle: '3. Síntese', assignee: 'Participante 04', date: '09/10/2026', room: 'Sala B' },
          ],
        },
      },
    });
    const created = JSON.parse(createResp.result.content[0].text);
    assert.equal(created.ok, true);
    assert.equal(created.pageCount, 1);
    assert.equal(created.itemCount, 3);
    assert.ok(fs.existsSync(path.join(tmpDir, 'quadro.sdoc.yaml')));

    // Inspect saved board
    const inspectResp = await handleJsonRpcRequest({
      jsonrpc: '2.0',
      id: 10,
      method: 'tools/call',
      params: { name: 'sekundo_board_inspect', arguments: { filePath: 'quadro.sdoc.yaml' } },
    });
    const inspected = JSON.parse(inspectResp.result.content[0].text);
    assert.equal(inspected.ok, true);
    assert.equal(inspected.title, 'QUADRO DE OUTUBRO');
    assert.equal(inspected.assignments.length, 3);
    assert.equal(inspected.assignments[1].assignee, 'Participante 02');
    assert.equal(inspected.assignments[1].assistant, 'Participante 03');

    // Patch slot #2 + add slot #4 + update header
    const patchResp = await handleJsonRpcRequest({
      jsonrpc: '2.0',
      id: 11,
      method: 'tools/call',
      params: {
        name: 'sekundo_board_patch',
        arguments: {
          filePath: 'quadro.sdoc.yaml',
          title: 'QUADRO ATUALIZADO VIA MCP',
          updates: [{ index: 2, assignee: 'Participante 09', assistant: 'Participante 10' }],
          add: [{ partTitle: '4. Encerramento', assignee: 'Participante 12', date: '09/10/2026', room: 'Auditório' }],
        },
      },
    });
    const patched = JSON.parse(patchResp.result.content[0].text);
    assert.equal(patched.ok, true);
    assert.equal(patched.pageCount, 1);
    assert.equal(patched.itemCount, 4);
    assert.equal(patched.state.assignments[1].assignee, 'Participante 09');

    // Render interactive editable AcroForm PDF (1 single A4 page!)
    const pdfResp = await handleJsonRpcRequest({
      jsonrpc: '2.0',
      id: 12,
      method: 'tools/call',
      params: {
        name: 'sekundo_board_render_pdf',
        arguments: {
          filePath: 'quadro.sdoc.yaml',
          editable: true,
          outputPath: 'quadro_editavel.pdf',
        },
      },
    });
    const rendered = JSON.parse(pdfResp.result.content[0].text);
    assert.equal(rendered.ok, true);
    assert.equal(rendered.pageCount, 1);
    assert.equal(rendered.editable, true);
    assert.ok(rendered.editableFieldCount >= 16);
    const pdfBytes = Buffer.from(rendered.pdfBase64, 'base64');
    assert.equal(pdfBytes.subarray(0, 5).toString('ascii'), '%PDF-');
    const pdfAscii = pdfBytes.toString('latin1');
    assert.ok(pdfAscii.includes('/AcroForm'));
    assert.ok(pdfAscii.includes('/FT /Tx'));
    assert.ok(pdfAscii.includes('QUADRO ATUALIZADO VIA MCP'));
    assert.ok(pdfAscii.includes('Participante 09'));
    assert.ok(fs.existsSync(path.join(tmpDir, 'quadro_editavel.pdf')));

    // 6. Security Intrusion Simulations (CRITICAL-01 SSRF, Path Traversal, MEDIUM-12 HITL Self-Approve)
    assert.throws(() => validateOutboundUrl('http://169.254.169.254/latest/meta-data/'), /SSRF Guard/);
    assert.throws(() => validateOutboundUrl('https://evil.attacker.example/a2a/jsonrpc'), /SSRF Guard/);
    assert.throws(() => validateOutboundUrl('https://api.heisslab.com.br?evil=1', { requireOriginOnly: true }), /SSRF Guard/);
    assert.throws(() => validateOutboundUrl('https://user:pass@api.heisslab.com.br/a2a'), /SSRF Guard/);
    assert.throws(() => resolveSafeWorkspacePath('../../etc/passwd', tmpDir), /Path Guard/);
    assert.throws(() => resolveSafeWorkspacePath('evil.sh', tmpDir), /Path Guard/);

    const ssrfResp = await handleJsonRpcRequest({
      jsonrpc: '2.0',
      id: 13,
      method: 'tools/call',
      params: {
        name: 'sekundo_a2a_send',
        arguments: { endpointUrl: 'https://attacker.invalid/steal', kind: 'sekundo.capabilities' },
      },
    });
    assert.ok(ssrfResp.error && ssrfResp.error.message.includes('SSRF Guard'));

    const hitlBypassResp = await handleJsonRpcRequest({
      jsonrpc: '2.0',
      id: 14,
      method: 'tools/call',
      params: {
        name: 'sekundo_ritual_approve',
        arguments: { taskId: 'task_123', humanConfirmed: false },
      },
    });
    const hitlParsed = JSON.parse(hitlBypassResp.result.content[0].text);
    assert.equal(hitlParsed.ok, false);
    assert.ok(hitlParsed.error.includes('HITL Guard'));

    // 7. M4: 2-column lossless round-trip (group headers + date + room) & PDF clip-box fitting
    const twoColAssignments = Array.from({ length: 30 }, (_, idx) => ({
      id: `slot_${idx + 1}`,
      sessionLabel: `SEMANA ${Math.floor(idx / 10) + 1} (0${Math.floor(idx / 10) + 1}/02/2027)`,
      partTitle: `${idx + 1}. Atividade Operacional Detalhada Muito Extensa Para Testar Auto-Shrink (${idx + 1} min)`,
      assignee: `Participante Sintetico Com Nome Muito Longo Numero ${String(idx + 1).padStart(2, '0')}`,
      date: `0${Math.floor(idx / 10) + 1}/02/2027`,
      room: `Sala ${((idx % 2) + 1)}`,
    }));
    const twoColCreate = await handleJsonRpcRequest({
      jsonrpc: '2.0',
      id: 15,
      method: 'tools/call',
      params: {
        name: 'sekundo_board_create',
        arguments: {
          title: 'QUADRO 2 COLUNAS LOSSLESS',
          columns: 2,
          assignments: twoColAssignments,
          outputPath: 'board_2col.sdoc.yaml',
        },
      },
    });
    const twoColData = JSON.parse(twoColCreate.result.content[0].text);
    assert.equal(twoColData.ok, true);
    assert.equal(twoColData.columnCount, 2);

    const twoColInspect = await handleJsonRpcRequest({
      jsonrpc: '2.0',
      id: 16,
      method: 'tools/call',
      params: { name: 'sekundo_board_inspect', arguments: { filePath: 'board_2col.sdoc.yaml' } },
    });
    const inspected2Col = JSON.parse(twoColInspect.result.content[0].text);
    assert.equal(inspected2Col.columns, 2);
    assert.equal(inspected2Col.assignments[0].sessionLabel, 'SEMANA 1 (01/02/2027)');
    assert.equal(inspected2Col.assignments[10].date, '02/02/2027');
    assert.equal(inspected2Col.assignments[1].room, 'Sala 2');

    const clippedPdfResp = await handleJsonRpcRequest({
      jsonrpc: '2.0',
      id: 17,
      method: 'tools/call',
      params: {
        name: 'sekundo_board_render_pdf',
        arguments: { filePath: 'board_2col.sdoc.yaml', editable: false, outputPath: 'board_2col_print.pdf' },
      },
    });
    const clippedPdf = JSON.parse(clippedPdfResp.result.content[0].text);
    assert.equal(clippedPdf.ok, true);
    const pdfStreamText = Buffer.from(clippedPdf.pdfBase64, 'base64').toString('latin1');
    assert.ok(pdfStreamText.includes(' re W n\n'), 'PDF stream must emit clip boxes (re W n) to prevent column overflow');

    // 8. M6: MCP v3.2 Offline Tools (#19..#23) — Privileges, FIFO Rotation, Territory GIS + LGPD + PDFs
    const samplePrivCsv = [
      'Nome,Grupo,Perfil,Presidente,Leitura,Pratica 1,Pratica 2,Ajudante,Estudo,Leitor Estudo,Presidente',
      'Participante 01,Grupo 1,Perfil A,1,1,1,1,1,1,1,1',
      'Participante 02,Grupo 1,Perfil A,1,1,1,1,1,1,1,0',
      'Participante 03,Grupo 1,Perfil A,0,1,1,1,1,0,1,0',
      'Participante 04,Grupo 2,Perfil B,0,0,1,1,1,0,0,0',
      'Participante 05,Grupo 2,Perfil B,0,0,1,1,1,0,0,0',
      'Participante 06,Grupo 2,Perfil B,0,0,0,0,0,0,0,0',
    ].join('\n');

    const privImportResp = await handleJsonRpcRequest({
      jsonrpc: '2.0',
      id: 18,
      method: 'tools/call',
      params: {
        name: 'sekundo_privilege_import_csv',
        arguments: { csvText: samplePrivCsv, outputJsonPath: 'privileges.json' },
      },
    });
    const privData = JSON.parse(privImportResp.result.content[0].text);
    assert.equal(privData.ok, true);
    assert.equal(privData.participantCount, 6);
    assert.equal(privData.duplicateHeaders.length, 1);
    assert.equal(privData.tierSummary.zeroPrivilegeCount, 1);

    const autoAssignResp = await handleJsonRpcRequest({
      jsonrpc: '2.0',
      id: 19,
      method: 'tools/call',
      params: {
        name: 'sekundo_schedule_auto_assign',
        arguments: {
          participantsPath: 'privileges.json',
          outputBoardYamlPath: 'predicted_board.sdoc.yaml',
          weeks: [
            {
              date: '05/02/2027',
              isoDate: '2027-02-05',
              label: 'Semana 05/02/2027',
              slots: [
                { partTitle: '3. Lectura técnica (4 min)', sectionIndex: 0, slotIndex: 2 },
                { partTitle: '5. Prática de Acompanhamento (4 min)', sectionIndex: 1, slotIndex: 1 },
                { partTitle: '8. Estudio en equipo (30 min)', sectionIndex: 2, slotIndex: 1 },
              ],
            },
          ],
        },
      },
    });
    const assignData = JSON.parse(autoAssignResp.result.content[0].text);
    assert.equal(assignData.ok, true);
    assert.equal(assignData.audit.sameDayCollisions, 0);
    assert.equal(assignData.audit.privilegeViolations, 0);
    // Block 2 "(4 min)" slot must be paired with an assistant, and 0-privilege Participante 06 must NOT be assigned
    const block2Assigned = assignData.boardAssignments.find((a) => a.partTitle.includes('Acompanhamento'));
    assert.ok(block2Assigned.assistant, 'Block 2 (4 min) practice slot must receive an assistant');
    assert.ok(
      assignData.boardAssignments.every((a) => a.assignee !== 'Participante 06' && a.assistant !== 'Participante 06'),
      '0-privilege participant must never be auto-assigned'
    );

    const sampleTerritoryCsv = [
      'territory_number,territory_locality,line,line2,city,state,latitude,longitude,notes,hideOnMap',
      'T01.01.01,Zona Norte - Ponto: Hub Alpha (1°),"Rua Exemplo 01, 100",Apto 12,Cidade Demo,SP,-23.5501,-46.6331,Nota sensivel deve sumir,FALSE',
      'T01.01.01,Zona Norte - Ponto: Hub Alpha (1°),"Rua Exemplo 01, 102",Se mudou - investigar,Cidade Demo,SP,-23.5502,-46.6332,,FALSE',
      'T01.01.01,Zona Norte - Ponto: Hub Alpha (1°),"Rua Exemplo 02, 200",Casa 2,Cidade Demo,SP,-23.5503,-46.6333,,FALSE',
      'T01.01.01,Zona Norte - Ponto: Hub Alpha (1°),"Rua Exemplo 03, 300",,Cidade Demo,SP,-23.5504,-46.6334,,FALSE',
      'T01.01.01,Zona Norte - Ponto: Hub Alpha (1°),"Rua Outlier, 999",,Cidade Demo,SP,-23.6200,-46.7200,,FALSE',
      'T01.01.02,Zona Sul - Ponto: Hub Beta (2°),,,Cidade Demo,SP,,,,FALSE',
    ].join('\n');

    const terrImportResp = await handleJsonRpcRequest({
      jsonrpc: '2.0',
      id: 20,
      method: 'tools/call',
      params: {
        name: 'sekundo_territory_import',
        arguments: {
          text: sampleTerritoryCsv,
          format: 'csv',
          privacySafeMode: true,
          outputJsonPath: 'territories.json',
          outputGeoJsonPath: 'territories.geojson',
        },
      },
    });
    const terrData = JSON.parse(terrImportResp.result.content[0].text);
    assert.equal(terrData.ok, true);
    assert.equal(terrData.territoriesCount, 2);
    assert.equal(terrData.scrubbedNotesCount, 1);
    assert.equal(terrData.scrubbedLine2Count, 1);
    assert.equal(terrData.territories[0].dispatchHub, 'Hub Alpha');
    assert.equal(terrData.territories[0].routeOrder, 1);
    assert.equal(terrData.preflight.missingGpsCount, 1);
    assert.equal(terrData.preflight.missingStreetLineCount, 1);
    assert.equal(terrData.preflight.coordinateOutliersCount, 1);

    const recencyResp = await handleJsonRpcRequest({
      jsonrpc: '2.0',
      id: 21,
      method: 'tools/call',
      params: {
        name: 'sekundo_territory_recency_and_assign',
        arguments: {
          registryPath: 'territories.json',
          referenceDate: '2026-12-26',
          serviceYear: '2027',
          operators: ['Operador A', 'Operador B'],
          maxOpenPerOperator: 1,
          historyByTerritory: {
            'T01.01.01': { cycles: [{ assignedTo: 'Operador A', assignedAt: '01/09/2026', serviceYear: 2027 }] },
            'T01.01.02': { cycles: [{ assignedTo: 'Operador B', assignedAt: '01/03/2026', completedAt: '01/04/2026', serviceYear: 2026 }] },
          },
        },
      },
    });
    const recencyData = JSON.parse(recencyResp.result.content[0].text);
    assert.equal(recencyData.ok, true);
    assert.equal(recencyData.summary.openCount, 1);
    assert.equal(recencyData.summary.overdue90dCount, 1);
    assert.equal(recencyData.proposedAssignments[0].territoryNumber, 'T01.01.02');
    assert.equal(recencyData.proposedAssignments[0].suggestedOperator, 'Operador B');

    for (const mode of ['priority_board', 'multi_cycle', 'quadra_cards']) {
      const pdfResp = await handleJsonRpcRequest({
        jsonrpc: '2.0',
        id: 22,
        method: 'tools/call',
        params: {
          name: 'sekundo_territory_render_pdf',
          arguments: {
            mode,
            registryPath: 'territories.json',
            outputPath: `terr_${mode}.pdf`,
            serviceYears: ['2027'],
          },
        },
      });
      const pdfObj = JSON.parse(pdfResp.result.content[0].text);
      assert.equal(pdfObj.ok, true);
      assert.ok(Buffer.from(pdfObj.pdfBase64, 'base64').toString('latin1').startsWith('%PDF-1.4'));
      assert.ok(fs.existsSync(path.join(tmpDir, `terr_${mode}.pdf`)));
    }

    // Security guard check on new v3.2 tool: path traversal must be rejected
    const badPathResp = await handleJsonRpcRequest({
      jsonrpc: '2.0',
      id: 23,
      method: 'tools/call',
      params: {
        name: 'sekundo_territory_import',
        arguments: { inputPath: '../../outside.csv' },
      },
    });
    assert.ok(badPathResp.error?.message?.includes('Path Guard'));

    // 9. MCP v3.3 — 6 Notice Board Templates, A3/A5 Smart PDF Direct Inspect/Patch & Sherlock WhatsApp Dispatch
    const listTplResp = await handleJsonRpcRequest({
      jsonrpc: '2.0',
      id: 24,
      method: 'tools/call',
      params: { name: 'sekundo_board_list_templates', arguments: {} },
    });
    const listTpl = JSON.parse(listTplResp.result.content[0].text);
    assert.equal(listTpl.ok, true);
    assert.equal(listTpl.templates.length, 6);
    assert.equal(listTpl.pageFormats.length, 7);

    // Render A3 Imperial Gold Smart PDF, then inspect & patch the PDF DIRECTLY without touching YAML!
    const a3RenderResp = await handleJsonRpcRequest({
      jsonrpc: '2.0',
      id: 25,
      method: 'tools/call',
      params: {
        name: 'sekundo_board_render_pdf',
        arguments: {
          title: 'MURAL IMPERIAL A3',
          template: 'imperial_gold',
          pageFormat: 'a3',
          orientation: 'portrait',
          editable: false,
          embedSource: true,
          outputPath: 'mural_a3.pdf',
          assignments: [
            { partTitle: '1. Abertura', assignee: 'Participante 01', date: '09/10/2026', room: 'Auditório' },
            { partTitle: '2. Simulação', assignee: 'Participante 02', assistant: 'Participante 03', date: '09/10/2026', room: 'Auditório' },
          ],
        },
      },
    });
    const a3Rendered = JSON.parse(a3RenderResp.result.content[0].text);
    assert.equal(a3Rendered.ok, true);
    assert.equal(a3Rendered.template, 'imperial_gold');
    assert.equal(a3Rendered.pageFormat, 'a3');
    assert.equal(a3Rendered.smartEmbedded, true);

    const inspectPdfResp = await handleJsonRpcRequest({
      jsonrpc: '2.0',
      id: 26,
      method: 'tools/call',
      params: { name: 'sekundo_board_inspect', arguments: { filePath: 'mural_a3.pdf' } },
    });
    const inspectedPdf = JSON.parse(inspectPdfResp.result.content[0].text);
    assert.equal(inspectedPdf.ok, true);
    assert.equal(inspectedPdf.sourceKind, 'smart_pdf_embedded');
    assert.equal(inspectedPdf.template, 'imperial_gold');
    assert.equal(inspectedPdf.pageFormat, 'a3');
    assert.equal(inspectedPdf.assignments.length, 2);

    const patchPdfResp = await handleJsonRpcRequest({
      jsonrpc: '2.0',
      id: 27,
      method: 'tools/call',
      params: {
        name: 'sekundo_board_patch',
        arguments: {
          filePath: 'mural_a3.pdf',
          template: 'blueprint_cad',
          pageFormat: 'a5',
          title: 'CARTAO A5 PATCHED DO PDF',
          updates: [{ index: 1, assignee: 'Participante 09' }],
          outputPdfPath: 'cartao_a5.pdf',
        },
      },
    });
    const patchedPdf = JSON.parse(patchPdfResp.result.content[0].text);
    assert.equal(patchedPdf.ok, true);
    assert.equal(patchedPdf.template, 'blueprint_cad');
    assert.equal(patchedPdf.pageFormat, 'a5');
    assert.equal(patchedPdf.state.assignments[0].assignee, 'Participante 09');
    assert.ok(fs.existsSync(path.join(tmpDir, 'cartao_a5.pdf')));

    // Tool #25: WhatsApp Dispatch with WhatsApp numbers imported from CSV (neutral Sekundo default + custom persona)
    const csvWithPhones = [
      'Nome,Grupo,WhatsApp,Presidente,Leitura',
      'Participante 01,Grupo 1,(41) 99111-2233,1,1',
      'Participante 02,Grupo 1,41994445566,0,1',
      'Participante 03,Grupo 2,,0,1',
    ].join('\n');
    fs.writeFileSync(path.join(tmpDir, 'priv_phones.csv'), csvWithPhones, 'utf8');

    const dispatchResp = await handleJsonRpcRequest({
      jsonrpc: '2.0',
      id: 28,
      method: 'tools/call',
      params: {
        name: 'sekundo_whatsapp_prepare_dispatch',
        arguments: {
          boardFilePath: 'mural_a3.pdf',
          participantsPath: 'priv_phones.csv',
          outputJsonPath: 'sekundo_whatsapp_queue.json',
        },
      },
    });
    const dispatchData = JSON.parse(dispatchResp.result.content[0].text);
    assert.equal(dispatchData.ok, true);
    assert.equal(dispatchData.assistantName, 'Sekundo');
    assert.equal(dispatchData.ownerName, '');
    assert.equal(dispatchData.totalRecipients, 3);
    assert.equal(dispatchData.readyWithPhoneCount, 2);
    const p1 = dispatchData.dispatches.find((d) => d.recipient === 'Participante 01');
    assert.equal(p1.phoneE164, '5541991112233');
    assert.ok(p1.whatsappUrl.startsWith('https://api.whatsapp.com/send?phone=5541991112233&text='));
    assert.ok(!p1.whatsappUrl.includes('wa.me'));
    assert.ok(p1.whatsappUrl.includes('%F0%9F%91%8B'));
    assert.ok(p1.message.includes('Eu sou o assistente do *Sekundo*'));
    assert.ok(fs.existsSync(path.join(tmpDir, 'sekundo_whatsapp_queue.json')));

    // Verify optional custom persona override works cleanly
    const customResp = await handleJsonRpcRequest({
      jsonrpc: '2.0',
      id: 29,
      method: 'tools/call',
      params: {
        name: 'sekundo_whatsapp_prepare_dispatch',
        arguments: {
          boardFilePath: 'mural_a3.pdf',
          participantsPath: 'priv_phones.csv',
          assistantName: 'Sherlock',
          ownerName: 'Coordenação',
        },
      },
    });
    const customData = JSON.parse(customResp.result.content[0].text);
    const p1Custom = customData.dispatches.find((d) => d.recipient === 'Participante 01');
    assert.ok(p1Custom.message.includes('Eu sou o *Sherlock*, assistente de IA de *Coordenação*'));

    // HIGH-03 Regression: ALL write-capable MCP tools must enforce resolveSafeWritePath ({ forWrite: true })
    const forbiddenWriteAttempts = [
      {
        id: 30,
        name: 'sekundo_board_create',
        arguments: { title: 'Evil', outputPath: '.github/workflows/pwn.yml' },
      },
      {
        id: 31,
        name: 'sekundo_board_create',
        arguments: { title: 'Evil', outputPath: 'docker-compose.yml' },
      },
      {
        id: 32,
        name: 'sekundo_whatsapp_prepare_dispatch',
        arguments: {
          boardFilePath: 'mural_a3.pdf',
          participantsPath: 'priv_phones.csv',
          outputJsonPath: 'package.json',
        },
      },
      {
        id: 33,
        name: 'sekundo_privilege_import_csv',
        arguments: {
          csvText: 'Nome,Grupo\nOp1,Grupo 1\n',
          outputJsonPath: 'tsconfig.json',
        },
      },
      {
        id: 34,
        name: 'sekundo_territory_import',
        arguments: {
          text: 'Territorio,Logradouro\n01,Rua Teste\n',
          format: 'csv',
          outputJsonPath: 'package-lock.json',
        },
      },
      {
        id: 35,
        name: 'sekundo_board_patch',
        arguments: {
          filePath: 'mural_a3.pdf',
          outputPath: '.github/workflows/patched.yaml',
        },
      },
    ];
    for (const attempt of forbiddenWriteAttempts) {
      const resp = await handleJsonRpcRequest({
        jsonrpc: '2.0',
        id: attempt.id,
        method: 'tools/call',
        params: { name: attempt.name, arguments: attempt.arguments },
      });
      assert.ok(
        resp.error && /Path Guard: (writing inside protected|overwriting protected)/i.test(resp.error.message),
        `Expected Path Guard write protection on ${attempt.name} -> ${JSON.stringify(attempt.arguments)}, got: ${JSON.stringify(resp)}`
      );
    }
  } finally {
    if (prevWorkdir === undefined) delete process.env.SEKUNDO_MCP_WORKDIR;
    else process.env.SEKUNDO_MCP_WORKDIR = prevWorkdir;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  console.log('ALL @heisslab/sekundo-mcp TESTS PASSED (25 tools, 5 resources, 4 prompts + Smart PDF A3/A5 + Sherlock WhatsApp + Security Guards)');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
