#!/usr/bin/env node
/**
 * @heisslab/sekundo-mcp — Official Zero-Dependency MCP Server for Sekundo & OpenRide Bridge
 * =========================================================================================
 * Protocol: Model Context Protocol (MCP 2024-11-05) over stdio JSON-RPC 2.0
 *
 * Exposes 14 deterministic (0 LLM tokens) tools, 4 resources, and 3 prompts connecting:
 *  - Sekundo A2A v1.0 Gateway (`/.well-known/agent-card.json` + `/a2a/jsonrpc`)
 *  - Coin-Engine Financial Ledger (`/api/v1/public/*` via `X-Spreadsheet-Key`)
 *  - OpenRide Federated Directory & Driver Wallet (`/api/directory/discover`, `/api/v1/finance/*`)
 *  - Heiss-Lab Universal PDF Studio (`/api/v1/documents/pdf`)
 *  - Zero-Knowledge Capability Relay status (`/signal/share/blob/{id}`)
 *
 * Environment variables (all optional; BYOK & Zero-Custody):
 *  - SEKUNDO_API_URL          (default: https://api.heisslab.com.br)
 *  - SEKUNDO_SPREADSHEET_KEY  (optional `am_sheet_live_...` header)
 *  - SEKUNDO_A2A_TOKEN        (optional `skp_...` or OpenRide `orp_...` Bearer token)
 *  - OPENRIDE_API_URL         (default: https://openride.network)
 *  - OPENRIDE_FINANCE_KEY     (optional `orfk_...` OpenRide wallet finance key)
 */

import readline from 'node:readline';

export const SERVER_INFO = {
  name: '@heisslab/sekundo-mcp',
  version: '3.0.0',
};

export const PROTOCOL_VERSION = '2024-11-05';

const DEFAULT_SEKUNDO_API = (process.env.SEKUNDO_API_URL || 'https://api.heisslab.com.br').replace(/\/+$/, '');
const DEFAULT_OPENRIDE_API = (process.env.OPENRIDE_API_URL || 'https://openride.network').replace(/\/+$/, '');

export const MCP_TOOLS = [
  {
    name: 'sekundo_agent_card_discover',
    description: 'Fetches the A2A v1.0 AgentCard (`/.well-known/agent-card.json`) from Sekundo, Heiss-Lab, or OpenRide.',
    inputSchema: {
      type: 'object',
      properties: {
        baseUrl: { type: 'string', description: 'Target base URL (default: https://api.heisslab.com.br)' },
      },
    },
  },
  {
    name: 'sekundo_a2a_send',
    description: 'Dispatches an A2A v1.0 JSON-RPC `message/send` structured action to Sekundo or any OpenRide A2A endpoint.',
    inputSchema: {
      type: 'object',
      required: ['kind'],
      properties: {
        endpointUrl: { type: 'string', description: 'JSON-RPC URL (default: https://api.heisslab.com.br/a2a/jsonrpc)' },
        kind: { type: 'string', description: 'Action kind (e.g. sekundo.capabilities, sekundo.finance.summary, sekundo.ritual.propose)' },
        payload: { type: 'object', description: 'Additional action parameters merged with kind' },
        spreadsheetKey: { type: 'string', description: 'Optional X-Spreadsheet-Key override' },
        bearerToken: { type: 'string', description: 'Optional Bearer token (skp_* or orp_*)' },
      },
    },
  },
  {
    name: 'sekundo_ritual_propose',
    description: 'Proposes a governed HITL ritual mutation on Sekundo A2A, entering TaskState INPUT_REQUIRED until explicit human sign-off.',
    inputSchema: {
      type: 'object',
      required: ['ritualId', 'summary'],
      properties: {
        ritualId: { type: 'string', description: 'Ritual identifier from sekundo.app.yaml' },
        summary: { type: 'string', description: 'Human-readable summary of proposed changes' },
        operations: { type: 'array', items: { type: 'object' }, description: 'Planned HLC/ledger operations' },
        bearerToken: { type: 'string' },
      },
    },
  },
  {
    name: 'sekundo_ritual_approve',
    description: 'Approves a pending INPUT_REQUIRED HITL ritual task after explicit human confirmation.',
    inputSchema: {
      type: 'object',
      required: ['taskId'],
      properties: {
        taskId: { type: 'string', description: 'A2A task ID returned by sekundo_ritual_propose' },
        bearerToken: { type: 'string' },
      },
    },
  },
  {
    name: 'sekundo_passport_inspect',
    description: 'Validates a Sovereign Personal Passport `did:key` format and verifies its OpenRide RFC-0002 compatibility (Zero-PII check).',
    inputSchema: {
      type: 'object',
      required: ['agentDid'],
      properties: {
        agentDid: { type: 'string', description: 'W3C did:key:z... identifier' },
        displayName: { type: 'string' },
        jobTitle: { type: 'string' },
      },
    },
  },
  {
    name: 'sekundo_finance_agent_prompt',
    description: 'Fetches the canonical Coin-Engine executive agent prompt and 8 financial skills manifest (0 tokens).',
    inputSchema: {
      type: 'object',
      properties: {
        profile: { type: 'string', enum: ['native', 'cfo', 'operational', 'goals', 'dev'], default: 'native' },
      },
    },
  },
  {
    name: 'sekundo_finance_context',
    description: 'Fetches deterministic Markdown DRE & financial health analysis context from Coin-Engine (0 LLM tokens).',
    inputSchema: {
      type: 'object',
      properties: {
        spreadsheetKey: { type: 'string' },
        asOfDate: { type: 'string', description: 'YYYY-MM-DD reference date' },
      },
    },
  },
  {
    name: 'sekundo_finance_summary',
    description: 'Fetches numeric KPIs (gross revenue, expenses, net balance) from Coin-Engine spreadsheet API.',
    inputSchema: {
      type: 'object',
      properties: {
        spreadsheetKey: { type: 'string' },
      },
    },
  },
  {
    name: 'sekundo_finance_transactions',
    description: 'Lists ledger transactions from Coin-Engine spreadsheet API.',
    inputSchema: {
      type: 'object',
      properties: {
        spreadsheetKey: { type: 'string' },
        limit: { type: 'number', default: 50 },
      },
    },
  },
  {
    name: 'sekundo_finance_batch_sync',
    description: 'Appends or merges financial transactions idempotently (by externalId) into Coin-Engine.',
    inputSchema: {
      type: 'object',
      required: ['transactions'],
      properties: {
        spreadsheetKey: { type: 'string' },
        mode: { type: 'string', enum: ['merge', 'replace'], default: 'merge' },
        transactions: { type: 'array', items: { type: 'object' } },
      },
    },
  },
  {
    name: 'sekundo_finance_export',
    description: 'Exports Coin-Engine ledger in lossless CSV format (CWE-1236 formula-neutralized).',
    inputSchema: {
      type: 'object',
      properties: {
        spreadsheetKey: { type: 'string' },
      },
    },
  },
  {
    name: 'sekundo_openride_discover',
    description: 'Queries OpenRide Federated Directory (`/api/directory/discover`) by serviceRole (e.g. mobility.* or x.sekundo.*), city, state, or H3 cell (Zero-PII).',
    inputSchema: {
      type: 'object',
      properties: {
        openrideUrl: { type: 'string', description: 'Default: https://openride.network' },
        role: { type: 'string', description: 'Service role filter (e.g. mobility.passenger.private, x.sekundo.territory_ops)' },
        city: { type: 'string' },
        state: { type: 'string' },
        verifiedOnly: { type: 'boolean', default: true },
        onlineOnly: { type: 'boolean', default: false },
      },
    },
  },
  {
    name: 'sekundo_openride_finance_sync',
    description: 'Reads driver wallet summary or lossless `sekundo_omni` export from OpenRide `/api/v1/finance/*` using an `orfk_...` key.',
    inputSchema: {
      type: 'object',
      properties: {
        openrideUrl: { type: 'string', description: 'Default: https://openride.network' },
        financeKey: { type: 'string', description: 'OpenRide finance key (`orfk_...`), defaults to env OPENRIDE_FINANCE_KEY' },
        action: { type: 'string', enum: ['summary', 'export_sekundo_omni'], default: 'summary' },
      },
    },
  },
  {
    name: 'sekundo_doc_compile',
    description: 'Compiles structured YAML into a publication-grade Smart Vector PDF (0 Type3) via Heiss-Lab Universal Document Compiler.',
    inputSchema: {
      type: 'object',
      required: ['yamlContent'],
      properties: {
        yamlContent: { type: 'string', description: 'Structured YAML document payload' },
        preset: { type: 'string', enum: ['executive_brief', 'tech_rfc', 'commercial_proposal'], default: 'executive_brief' },
      },
    },
  },
];

export const MCP_RESOURCES = [
  {
    uri: 'sekundo://agent-card',
    name: 'Sekundo A2A v1.0 AgentCard',
    description: 'Canonical A2A v1.0 discovery contract for Sekundo + OpenRide interop.',
    mimeType: 'application/json',
  },
  {
    uri: 'sekundo://openapi',
    name: 'Unified OpenAPI 3.1 Specification',
    description: 'Live OpenAPI 3.1 schema URL for Coin-Engine, CV Maker, and Universal Document Studio.',
    mimeType: 'application/json',
  },
  {
    uri: 'sekundo://interop/openride',
    name: 'OpenRide <-> Sekundo Interoperability Map',
    description: 'Maps did:key identity, RFC-0002 x.sekundo.* roles, orfk_* wallet sync, and orp_* passenger A2A tokens.',
    mimeType: 'application/json',
  },
  {
    uri: 'sekundo://protocols',
    name: 'Sekundo Zero-Knowledge & HITL Protocols',
    description: 'Summary of Capability URLs v3, HLC CRDT sync, and HITL confirmar:true governance.',
    mimeType: 'application/json',
  },
];

export const MCP_PROMPTS = [
  {
    name: 'briefing-diario',
    description: 'Executa briefing determinístico do dia (Finanças + Territórios + Agenda + Propostas HITL).',
    arguments: [{ name: 'asOfDate', description: 'Data de referência YYYY-MM-DD', required: false }],
  },
  {
    name: 'fechamento-cfo',
    description: 'Audita DRE, taxa de sobrevivência e despesas do mês atual usando dados 100% determinísticos.',
    arguments: [{ name: 'asOfDate', description: 'Data de corte YYYY-MM-DD', required: false }],
  },
  {
    name: 'openride-sync-plan',
    description: 'Planeja sincronização da carteira OpenRide (`orfk_*`) para o livro-razão Coin-Engine do Sekundo (`sekundo_omni`).',
    arguments: [],
  },
];

function stripTrailingSlashes(value) {
  let end = value.length;
  while (end > 0 && value.charCodeAt(end - 1) === 47) {
    end -= 1;
  }
  return value.slice(0, end);
}

const DID_KEY_RE = /^did:key:z[1-9A-HJ-NP-Za-km-z]{40,64}$/;
const PII_RE = /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b|\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/;

async function fetchJsonSafe(url, options = {}) {
  const res = await fetch(url, options);
  const text = await res.text();
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = { raw: text };
  }
  return { ok: res.ok, status: res.status, data: parsed };
}

export async function executeTool(name, args = {}) {
  const sheetKey = (args.spreadsheetKey || process.env.SEKUNDO_SPREADSHEET_KEY || '').trim();
  const bearer = (args.bearerToken || process.env.SEKUNDO_A2A_TOKEN || '').trim();

  switch (name) {
    case 'sekundo_passport_inspect': {
      const did = String(args.agentDid || '').trim();
      const validDid = DID_KEY_RE.test(did);
      const textToScan = `${args.displayName || ''} ${args.jobTitle || ''}`;
      const piiDetected = PII_RE.test(textToScan);
      return {
        validDid,
        didMethod: validDid ? 'did:key (Ed25519 0xed01)' : 'invalid',
        zeroPiiCompliant: !piiDetected,
        openrideCompatible: validDid && !piiDetected,
        suggestedServiceRoles: ['x.sekundo.workspace_hub', 'x.sekundo.finance_copilot'],
      };
    }

    case 'sekundo_agent_card_discover': {
      const base = stripTrailingSlashes(String(args.baseUrl || DEFAULT_SEKUNDO_API));
      return await fetchJsonSafe(`${base}/.well-known/agent-card.json`);
    }

    case 'sekundo_a2a_send': {
      const endpoint = String(args.endpointUrl || `${DEFAULT_SEKUNDO_API}/a2a/jsonrpc`);
      const headers = { 'Content-Type': 'application/json' };
      if (sheetKey) headers['X-Spreadsheet-Key'] = sheetKey;
      if (bearer) headers['Authorization'] = bearer.startsWith('Bearer ') ? bearer : `Bearer ${bearer}`;
      const body = {
        jsonrpc: '2.0',
        id: `mcp_${Date.now()}`,
        method: 'message/send',
        params: {
          message: {
            role: 'user',
            parts: [{ kind: 'data', data: { ...(args.payload || {}), kind: args.kind } }],
          },
        },
      };
      return await fetchJsonSafe(endpoint, { method: 'POST', headers, body: JSON.stringify(body) });
    }

    case 'sekundo_ritual_propose':
      return await executeTool('sekundo_a2a_send', {
        kind: 'sekundo.ritual.propose',
        bearerToken: bearer,
        payload: {
          ritualId: args.ritualId,
          summary: args.summary,
          operations: args.operations || [],
        },
      });

    case 'sekundo_ritual_approve':
      return await executeTool('sekundo_a2a_send', {
        kind: 'sekundo.ritual.approve',
        bearerToken: bearer,
        payload: { taskId: args.taskId },
      });

    case 'sekundo_finance_agent_prompt': {
      const profile = encodeURIComponent(String(args.profile || 'native'));
      return await fetchJsonSafe(`${DEFAULT_SEKUNDO_API}/api/v1/public/agent-prompt?profile=${profile}&format=json`);
    }

    case 'sekundo_finance_context': {
      if (!sheetKey) return { ok: false, error: 'Missing spreadsheetKey (or SEKUNDO_SPREADSHEET_KEY env).' };
      const qs = args.asOfDate ? `?as_of_date=${encodeURIComponent(String(args.asOfDate))}` : '';
      return await fetchJsonSafe(`${DEFAULT_SEKUNDO_API}/api/v1/public/analysis-context${qs}`, {
        headers: { 'X-Spreadsheet-Key': sheetKey },
      });
    }

    case 'sekundo_finance_summary': {
      if (!sheetKey) return { ok: false, error: 'Missing spreadsheetKey (or SEKUNDO_SPREADSHEET_KEY env).' };
      return await fetchJsonSafe(`${DEFAULT_SEKUNDO_API}/api/v1/public/summary`, {
        headers: { 'X-Spreadsheet-Key': sheetKey },
      });
    }

    case 'sekundo_finance_transactions': {
      if (!sheetKey) return { ok: false, error: 'Missing spreadsheetKey (or SEKUNDO_SPREADSHEET_KEY env).' };
      return await fetchJsonSafe(`${DEFAULT_SEKUNDO_API}/api/v1/public/transactions`, {
        headers: { 'X-Spreadsheet-Key': sheetKey },
      });
    }

    case 'sekundo_finance_batch_sync': {
      if (!sheetKey) return { ok: false, error: 'Missing spreadsheetKey (or SEKUNDO_SPREADSHEET_KEY env).' };
      return await fetchJsonSafe(`${DEFAULT_SEKUNDO_API}/api/v1/public/spreadsheet/append`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Spreadsheet-Key': sheetKey },
        body: JSON.stringify({ mode: args.mode || 'merge', transactions: args.transactions || [] }),
      });
    }

    case 'sekundo_finance_export': {
      if (!sheetKey) return { ok: false, error: 'Missing spreadsheetKey (or SEKUNDO_SPREADSHEET_KEY env).' };
      return await fetchJsonSafe(`${DEFAULT_SEKUNDO_API}/api/v1/public/spreadsheet/export?download=false`, {
        headers: { 'X-Spreadsheet-Key': sheetKey },
      });
    }

    case 'sekundo_openride_discover': {
      const orBase = stripTrailingSlashes(String(args.openrideUrl || DEFAULT_OPENRIDE_API));
      const u = new URL(`${orBase}/api/directory/discover`);
      if (args.role) u.searchParams.set('role', String(args.role));
      if (args.city) u.searchParams.set('city', String(args.city));
      if (args.state) u.searchParams.set('state', String(args.state));
      if (args.verifiedOnly !== undefined) u.searchParams.set('verifiedOnly', String(Boolean(args.verifiedOnly)));
      if (args.onlineOnly !== undefined) u.searchParams.set('onlineOnly', String(Boolean(args.onlineOnly)));
      return await fetchJsonSafe(u.toString());
    }

    case 'sekundo_openride_finance_sync': {
      const orBase = stripTrailingSlashes(String(args.openrideUrl || DEFAULT_OPENRIDE_API));
      const fKey = String(args.financeKey || process.env.OPENRIDE_FINANCE_KEY || '').trim();
      if (!fKey) return { ok: false, error: 'Missing financeKey (orfk_...) or OPENRIDE_FINANCE_KEY env.' };
      const path =
        args.action === 'export_sekundo_omni'
          ? '/api/v1/finance/export?format=sekundo_omni'
          : '/api/v1/finance/summary';
      return await fetchJsonSafe(`${orBase}${path}`, {
        headers: { 'X-OpenRide-Finance-Key': fKey, 'X-Spreadsheet-Key': fKey },
      });
    }

    case 'sekundo_doc_compile': {
      const res = await fetch(`${DEFAULT_SEKUNDO_API}/api/v1/documents/pdf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          yaml_content: String(args.yamlContent || ''),
          preset: String(args.preset || 'executive_brief'),
        }),
      });
      if (!res.ok) {
        return { ok: false, status: res.status, error: await res.text() };
      }
      const buf = Buffer.from(await res.arrayBuffer());
      return {
        ok: true,
        status: res.status,
        mimeType: 'application/pdf',
        bytes: buf.length,
        pdfBase64Preview: buf.subarray(0, 48).toString('base64'),
      };
    }

    default:
      throw new Error(`Unknown MCP tool: ${name}`);
  }
}

export function readResource(uri) {
  switch (uri) {
    case 'sekundo://agent-card':
      return {
        uri,
        mimeType: 'application/json',
        text: JSON.stringify({
          wellKnownUrl: `${DEFAULT_SEKUNDO_API}/.well-known/agent-card.json`,
          jsonRpcUrl: `${DEFAULT_SEKUNDO_API}/a2a/jsonrpc`,
          protocolVersion: '1.0',
        }, null, 2),
      };
    case 'sekundo://openapi':
      return {
        uri,
        mimeType: 'application/json',
        text: JSON.stringify({ openapiUrl: `${DEFAULT_SEKUNDO_API}/api/v1/openapi.json` }, null, 2),
      };
    case 'sekundo://interop/openride':
      return {
        uri,
        mimeType: 'application/json',
        text: JSON.stringify({
          identity: 'did:key Ed25519 (0xed01) + openride-card+jws (RFC 8785 JCS)',
          serviceRoles: ['x.sekundo.workspace_hub', 'x.sekundo.finance_copilot', 'x.sekundo.territory_ops', 'x.sekundo.schedule_ops', 'x.sekundo.doc_studio'],
          financeFormats: ['sekundo_omni', 'moeda_v3'],
          openrideEndpoints: {
            directory: `${DEFAULT_OPENRIDE_API}/api/directory/discover`,
            finance: `${DEFAULT_OPENRIDE_API}/api/v1/finance/summary`,
          },
        }, null, 2),
      };
    case 'sekundo://protocols':
      return {
        uri,
        mimeType: 'application/json',
        text: JSON.stringify({
          capabilityLinks: 'SEKUNDO_CAP_v3 (#r AES-256-GCM + #w Ed25519 + X-Sekundo-Write-Token)',
          collabRelay: 'SEKUNDO_COLLAB_v2 (Ed25519 signed + HLC CRDT)',
          hitlGovernance: 'sekundo.app.yaml (confirmar: true -> A2A TaskState INPUT_REQUIRED)',
        }, null, 2),
      };
    default:
      throw new Error(`Unknown MCP resource URI: ${uri}`);
  }
}

export async function handleJsonRpcRequest(msg) {
  const id = msg?.id ?? null;
  const method = msg?.method;
  const params = msg?.params || {};

  try {
    if (method === 'initialize') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: { tools: {}, resources: {}, prompts: {} },
          serverInfo: SERVER_INFO,
        },
      };
    }
    if (method === 'notifications/initialized' || method === 'ping') {
      return id === null ? null : { jsonrpc: '2.0', id, result: {} };
    }
    if (method === 'tools/list') {
      return { jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } };
    }
    if (method === 'tools/call') {
      const output = await executeTool(params.name, params.arguments || {});
      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(output, null, 2) }],
        },
      };
    }
    if (method === 'resources/list') {
      return { jsonrpc: '2.0', id, result: { resources: MCP_RESOURCES } };
    }
    if (method === 'resources/read') {
      return { jsonrpc: '2.0', id, result: { contents: [readResource(params.uri)] } };
    }
    if (method === 'prompts/list') {
      return { jsonrpc: '2.0', id, result: { prompts: MCP_PROMPTS } };
    }
    if (method === 'prompts/get') {
      const prompt = MCP_PROMPTS.find((p) => p.name === params.name);
      if (!prompt) throw new Error(`Unknown prompt: ${params.name}`);
      return {
        jsonrpc: '2.0',
        id,
        result: {
          description: prompt.description,
          messages: [
            {
              role: 'user',
              content: {
                type: 'text',
                text: `Execute the deterministic 0-token Sekundo workflow '${prompt.name}' using MCP tools (never fabricate financial or schedule values; propose mutations via sekundo_ritual_propose for HITL confirmation).`,
              },
            },
          ],
        },
      };
    }
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    };
  } catch (err) {
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32603, message: err instanceof Error ? err.message : String(err) },
    };
  }
}

// Start stdio transport when executed directly
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'))) {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on('line', async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const req = JSON.parse(trimmed);
      const resp = await handleJsonRpcRequest(req);
      if (resp !== null) {
        process.stdout.write(JSON.stringify(resp) + '\n');
      }
    } catch {
      process.stdout.write(
        JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }) + '\n'
      );
    }
  });
}
