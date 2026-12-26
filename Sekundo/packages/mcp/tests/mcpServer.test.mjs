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
  assert.equal(tools.result.tools.length, 18);
  assert.equal(MCP_TOOLS.length, 18);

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
  } finally {
    if (prevWorkdir === undefined) delete process.env.SEKUNDO_MCP_WORKDIR;
    else process.env.SEKUNDO_MCP_WORKDIR = prevWorkdir;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  console.log('ALL @heisslab/sekundo-mcp TESTS PASSED (18 tools, 5 resources, 4 prompts + Board PDF + Security Guards)');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
