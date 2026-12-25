import assert from 'node:assert/strict';
import {
  MCP_TOOLS,
  MCP_RESOURCES,
  MCP_PROMPTS,
  handleJsonRpcRequest,
} from '../src/mcpServer.mjs';

async function run() {
  // 1. Initialize handshake
  const init = await handleJsonRpcRequest({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
  assert.equal(init.result.serverInfo.name, '@heisslab/sekundo-mcp');
  assert.equal(init.result.protocolVersion, '2024-11-05');

  // 2. Tools, Resources, Prompts inventory
  const tools = await handleJsonRpcRequest({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.equal(tools.result.tools.length, 14);
  assert.equal(MCP_TOOLS.length, 14);

  const resources = await handleJsonRpcRequest({ jsonrpc: '2.0', id: 3, method: 'resources/list' });
  assert.equal(resources.result.resources.length, 4);
  assert.equal(MCP_RESOURCES.length, 4);

  const prompts = await handleJsonRpcRequest({ jsonrpc: '2.0', id: 4, method: 'prompts/list' });
  assert.equal(prompts.result.prompts.length, 3);
  assert.equal(MCP_PROMPTS.length, 3);

  // 3. Deterministic offline tool call (Passport did:key + Zero-PII check)
  const okPassport = await handleJsonRpcRequest({
    jsonrpc: '2.0',
    id: 5,
    method: 'tools/call',
    params: {
      name: 'sekundo_passport_inspect',
      arguments: {
        agentDid: 'did:key:z6MkpTHR8VNsBxYAAWHut2Geadd9jSwuBV8xRoAnwWsdvktH',
        displayName: 'Augusto Lab',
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
        agentDid: 'did:key:z6MkpTHR8VNsBxYAAWHut2Geadd9jSwuBV8xRoAnwWsdvktH',
        displayName: '123.456.789-00',
      },
    },
  });
  const parsedPii = JSON.parse(piiPassport.result.content[0].text);
  assert.equal(parsedPii.zeroPiiCompliant, false);
  assert.equal(parsedPii.openrideCompatible, false);

  // 4. Resource read
  const interop = await handleJsonRpcRequest({
    jsonrpc: '2.0',
    id: 7,
    method: 'resources/read',
    params: { uri: 'sekundo://interop/openride' },
  });
  assert.ok(interop.result.contents[0].text.includes('x.sekundo.workspace_hub'));

  console.log('ALL @heisslab/sekundo-mcp TESTS PASSED (14 tools, 4 resources, 3 prompts)');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
