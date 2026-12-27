#!/usr/bin/env node
/**
 * @heisslab/sekundo-mcp — Official Zero-Dependency MCP Server for Sekundo & OpenRide Bridge
 * =========================================================================================
 * Protocol: Model Context Protocol (MCP 2024-11-05) over stdio JSON-RPC 2.0
 *
 * Exposes 18 deterministic (0 LLM tokens) tools, 5 resources, and 4 prompts connecting:
 *  - Sekundo Single-Sheet Editable Notice Board PDF & `.sdoc.yaml` Engine (100% offline/local!)
 *  - Sekundo A2A v1.0 Gateway (`/.well-known/agent-card.json` + `/a2a/jsonrpc`)
 *  - Coin-Engine Financial Ledger (`/api/v1/public/*` via `X-Spreadsheet-Key`)
 *  - OpenRide Federated Directory & Driver Wallet (`/api/directory/discover`, `/api/v1/finance/*`)
 *  - Heiss-Lab Universal PDF Studio (`/api/v1/documents/pdf`)
 *
 * Security Hardening:
 *  - Strict HTTPS origin allowlist + anti-SSRF IP/scheme/query-fragment guard (`validateOutboundUrl`)
 *  - Ambient `process.env.*` secrets are NEVER sent to any origin other than the default configured origin
 *  - `redirect: 'error'`, 10s HTTP timeout, 2 MB response cap, 1 MB stdio JSON-RPC line cap
 *  - Workspace file path sandbox (`resolveSafeWorkspacePath`) preventing path traversal & symlink escape
 *  - HITL separation of duty on `sekundo_ritual_approve` (requires explicit `humanConfirmed: true`)
 */

import readline from 'node:readline';
import fs from 'node:fs';
import path from 'node:path';
import {
  BOARD_TEMPLATES,
  BOARD_PAGE_FORMATS,
  buildBoardSdocYaml,
  inspectBoardSdocYaml,
  extractBoardFromPdfBuffer,
  patchBoardState,
  renderBoardToPdfBuffer,
} from './boardPdfEngine.mjs';
import {
  importPrivilegeMatrixCsv,
  autoAssignScheduleOffline,
  prepareWhatsAppDispatchOffline,
} from './privilegeRotationMcp.mjs';
import {
  importTerritoriesOffline,
  computeTerritoryRecencyAndAssignOffline,
  renderTerritoryPdfOffline,
} from './territoryMcpEngine.mjs';

export const SERVER_INFO = {
  name: '@heisslab/sekundo-mcp',
  version: '3.3.0',
};

export const PROTOCOL_VERSION = '2024-11-05';

const DEFAULT_SEKUNDO_API = (process.env.SEKUNDO_API_URL || 'https://api.heisslab.com.br').replace(/\/+$/, '');
const DEFAULT_OPENRIDE_API = (process.env.OPENRIDE_API_URL || 'https://openride.network').replace(/\/+$/, '');

const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const MAX_STDIN_LINE_BYTES = 1 * 1024 * 1024;
const HTTP_TIMEOUT_MS = 10_000;
const ALLOWED_BOARD_EXTENSIONS = new Set(['.yaml', '.yml', '.json', '.pdf', '.csv', '.xlsx', '.kml', '.geojson']);

export const MCP_TOOLS = [
  {
    name: 'sekundo_agent_card_discover',
    description: 'Fetches the A2A v1.0 AgentCard (`/.well-known/agent-card.json`) from Sekundo, Heiss-Lab, or OpenRide (strict HTTPS allowlist).',
    inputSchema: {
      type: 'object',
      properties: {
        baseUrl: { type: 'string', description: 'Target allowlisted HTTPS base URL (default: https://api.heisslab.com.br)' },
      },
    },
  },
  {
    name: 'sekundo_a2a_send',
    description: 'Dispatches an A2A v1.0 JSON-RPC `message/send` structured action to Sekundo or an allowlisted OpenRide A2A endpoint.',
    inputSchema: {
      type: 'object',
      required: ['kind'],
      properties: {
        endpointUrl: { type: 'string', description: 'Allowlisted HTTPS JSON-RPC URL (default: https://api.heisslab.com.br/a2a/jsonrpc)' },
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
    description: 'Approves a pending INPUT_REQUIRED HITL ritual task ONLY after explicit human confirmation (`humanConfirmed: true` + separate human approval token).',
    inputSchema: {
      type: 'object',
      required: ['taskId', 'humanConfirmed'],
      properties: {
        taskId: { type: 'string', description: 'A2A task ID returned by sekundo_ritual_propose' },
        humanConfirmed: { type: 'boolean', description: 'Must be true after explicit out-of-band human sign-off' },
        approvalToken: { type: 'string', description: 'Human approval Bearer token (or env SEKUNDO_A2A_APPROVAL_TOKEN)' },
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
    description: 'Queries OpenRide Federated Directory (`/api/directory/discover`) by serviceRole, city, state, or H3 cell (Zero-PII).',
    inputSchema: {
      type: 'object',
      properties: {
        openrideUrl: { type: 'string', description: 'Allowlisted HTTPS URL (default: https://openride.network)' },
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
        openrideUrl: { type: 'string', description: 'Allowlisted HTTPS URL (default: https://openride.network)' },
        financeKey: { type: 'string', description: 'OpenRide finance key (`orfk_...`), defaults to env OPENRIDE_FINANCE_KEY (default origin only)' },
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
  {
    name: 'sekundo_board_create',
    description: 'Creates a single-sheet Notice Board ("Quadro de Anúncios / Designações") `.sdoc.yaml` across 6 editorial templates and any sheet size (A3, A4, A5, Letter, Legal, Tabloid, Custom), 100% offline, 0 tokens.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Board header title (default: QUADRO DE DESIGNACOES)' },
        subtitle: { type: 'string', description: 'Unit or subtitle line' },
        periodLabel: { type: 'string', description: 'Period or date range badge' },
        footerNote: { type: 'string', description: 'Footer notice line' },
        template: {
          type: 'string',
          enum: ['editorial_slate', 'swiss_grid', 'imperial_gold', 'botanical_sage', 'blueprint_cad', 'high_contrast_mural'],
          default: 'editorial_slate',
          description: 'Visual editorial template for the Notice Board',
        },
        pageFormat: {
          type: 'string',
          enum: ['a4', 'a3', 'a5', 'letter', 'legal', 'tabloid', 'executive', 'custom'],
          default: 'a4',
          description: 'Physical paper sheet size (A3 mural, A4 standard, A5 pocket, Letter, Legal, Tabloid, Custom)',
        },
        widthMm: { type: 'number', description: 'Custom width in mm (when pageFormat="custom")' },
        heightMm: { type: 'number', description: 'Custom height in mm (when pageFormat="custom")' },
        orientation: { type: 'string', enum: ['portrait', 'landscape'], default: 'portrait' },
        columns: { description: 'Column layout: "auto", 1, 2, or 3 (3 supported on A3/Tabloid)', default: 'auto' },
        accentColor: { type: 'string', description: 'Optional #RRGGBB accent color override' },
        fontScale: { type: 'number', description: 'Optional typography scale multiplier (0.75..1.35)' },
        assignments: {
          type: 'array',
          description: 'List of assignments to lay out on the single sheet',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              sessionLabel: { type: 'string' },
              sectionLabel: { type: 'string' },
              partTitle: { type: 'string' },
              assignee: { type: 'string' },
              assistant: { type: 'string' },
              date: { type: 'string' },
              room: { type: 'string' },
            },
          },
        },
        outputPath: { type: 'string', description: 'Optional relative `.sdoc.yaml` path inside the safe MCP workdir' },
      },
    },
  },
  {
    name: 'sekundo_board_inspect',
    description: 'Reads a Notice Board `.sdoc.yaml` OR a Smart Hybrid `.pdf` (via embedded lossless `/EmbeddedFiles` source!) and lists all editable headers, template, sheet format, and assignment slots without ever recreating from scratch.',
    inputSchema: {
      type: 'object',
      properties: {
        sdocYaml: { type: 'string', description: 'Inline `.sdoc.yaml` content' },
        pdfBase64: { type: 'string', description: 'Base64-encoded Sekundo Smart PDF to inspect losslessly' },
        filePath: { type: 'string', description: 'Relative `.sdoc.yaml` or `.pdf` path inside the safe MCP workdir' },
      },
    },
  },
  {
    name: 'sekundo_board_patch',
    description: 'Deterministically edits an existing Notice Board `.sdoc.yaml` OR Smart `.pdf` (switch template, change sheet size A4->A3/A5, update headers, reassign/edit/add/remove slots) while keeping 1-sheet layout.',
    inputSchema: {
      type: 'object',
      properties: {
        sdocYaml: { type: 'string', description: 'Inline `.sdoc.yaml` content' },
        pdfBase64: { type: 'string', description: 'Base64-encoded Sekundo Smart PDF to extract & patch directly' },
        filePath: { type: 'string', description: 'Relative `.sdoc.yaml` or `.pdf` path inside the safe MCP workdir' },
        outputPath: { type: 'string', description: 'Optional output `.sdoc.yaml` path' },
        outputPdfPath: { type: 'string', description: 'Optional `.pdf` path to also re-render immediately after patching' },
        editable: { type: 'boolean', default: true, description: 'When outputPdfPath is set, whether to include interactive AcroForm fields' },
        title: { type: 'string' },
        subtitle: { type: 'string' },
        periodLabel: { type: 'string' },
        footerNote: { type: 'string' },
        template: { type: 'string', enum: ['editorial_slate', 'swiss_grid', 'imperial_gold', 'botanical_sage', 'blueprint_cad', 'high_contrast_mural'] },
        pageFormat: { type: 'string', enum: ['a4', 'a3', 'a5', 'letter', 'legal', 'tabloid', 'executive', 'custom'] },
        widthMm: { type: 'number' },
        heightMm: { type: 'number' },
        orientation: { type: 'string', enum: ['portrait', 'landscape'] },
        columns: { description: '"auto", 1, 2, or 3' },
        accentColor: { type: 'string' },
        fontScale: { type: 'number' },
        updates: { type: 'array', items: { type: 'object' }, description: 'Slot patches by `index` (1-based) or `id`' },
        add: { type: 'array', items: { type: 'object' }, description: 'New assignment rows to append' },
        removeIndices: { type: 'array', items: { type: 'number' }, description: '1-based indices to remove' },
        removeIds: { type: 'array', items: { type: 'string' }, description: 'Slot IDs to remove' },
      },
    },
  },
  {
    name: 'sekundo_board_render_pdf',
    description: 'Compiles a single-sheet Notice Board (`.sdoc.yaml`, existing Smart `.pdf`, or assignments array) directly offline into a 1-page Smart Hybrid PDF (A3/A4/A5/Letter/Legal/Tabloid/Custom, 6 editorial templates, embedded lossless YAML + optional interactive AcroForm).',
    inputSchema: {
      type: 'object',
      properties: {
        sdocYaml: { type: 'string', description: 'Inline `.sdoc.yaml` content' },
        pdfBase64: { type: 'string', description: 'Base64-encoded Sekundo Smart PDF to re-render with updated template/sheet' },
        filePath: { type: 'string', description: 'Relative `.sdoc.yaml` or `.pdf` path inside the safe MCP workdir' },
        title: { type: 'string' },
        subtitle: { type: 'string' },
        periodLabel: { type: 'string' },
        footerNote: { type: 'string' },
        template: { type: 'string', enum: ['editorial_slate', 'swiss_grid', 'imperial_gold', 'botanical_sage', 'blueprint_cad', 'high_contrast_mural'] },
        pageFormat: { type: 'string', enum: ['a4', 'a3', 'a5', 'letter', 'legal', 'tabloid', 'executive', 'custom'] },
        widthMm: { type: 'number' },
        heightMm: { type: 'number' },
        orientation: { type: 'string', enum: ['portrait', 'landscape'] },
        columns: { description: '"auto", 1, 2, or 3' },
        accentColor: { type: 'string' },
        fontScale: { type: 'number' },
        assignments: { type: 'array', items: { type: 'object' } },
        editable: { type: 'boolean', default: true, description: 'When true, emits native interactive AcroForm fields in the PDF' },
        embedSource: { type: 'boolean', default: true, description: 'When true, embeds lossless sekundo-source.sdoc.yaml + sekundo-board.json in /EmbeddedFiles' },
        outputPath: { type: 'string', description: 'Optional relative `.pdf` path inside the safe MCP workdir to save the file' },
      },
    },
  },
  // -------------------------------------------------------------------------
  // MCP v3.2 — Offline Privilege, Rotation & Territory GIS/PDF Tools (#19..#23)
  // -------------------------------------------------------------------------
  {
    name: 'sekundo_privilege_import_csv',
    description:
      'Imports a Privilege Matrix CSV 100% offline with index-aware duplicate header disambiguation and strict explicit capability preservation (zero fabricated defaults).',
    inputSchema: {
      type: 'object',
      properties: {
        csvText: { type: 'string', description: 'Inline CSV content of the privilege matrix' },
        csvPath: { type: 'string', description: 'Safe workspace-relative `.csv` path to import' },
        preserveExplicitCapabilities: { type: 'boolean', default: true },
        outputJsonPath: { type: 'string', description: 'Optional workspace-relative `.json` path to save normalized participants' },
      },
    },
  },
  {
    name: 'sekundo_schedule_auto_assign',
    description:
      'Runs deterministic FIFO + Most-Constrained-First schedule auto-assignment 100% offline with zero same-day collisions, strict privilege checks, and optional `.sdoc.yaml` board export.',
    inputSchema: {
      type: 'object',
      properties: {
        participants: { type: 'array', items: { type: 'object' } },
        participantsPath: { type: 'string', description: 'Optional workspace-relative `.json` path produced by sekundo_privilege_import_csv' },
        weeks: { type: 'array', items: { type: 'object' } },
        history: { type: 'array', items: { type: 'object' } },
        rules: { type: 'object' },
        outputBoardYamlPath: { type: 'string', description: 'Optional workspace-relative `.yaml` path to save the generated Notice Board `.sdoc.yaml`' },
      },
    },
  },
  {
    name: 'sekundo_territory_import',
    description:
      'Imports territories and addresses (.xlsx, .csv, .geojson, .json) 100% offline with LGPD privacySafeMode=true default (scrubs notes & observational line2), dispatch_hub extraction, and GIS quality preflight.',
    inputSchema: {
      type: 'object',
      properties: {
        inputPath: { type: 'string', description: 'Safe workspace-relative path (.xlsx, .csv, .geojson, .json)' },
        text: { type: 'string', description: 'Inline CSV/GeoJSON/JSON text (alternative to inputPath)' },
        format: { type: 'string', enum: ['xlsx', 'csv', 'geojson', 'json'] },
        privacySafeMode: { type: 'boolean', default: true },
        outputJsonPath: { type: 'string', description: 'Optional workspace-relative `.json` path to save normalized territories + addresses' },
        outputGeoJsonPath: { type: 'string', description: 'Optional workspace-relative `.geojson` path to save LGPD-safe GeoJSON' },
      },
    },
  },
  {
    name: 'sekundo_territory_recency_and_assign',
    description:
      'Audits territory recency 100% offline (overdue >60d/>90d, never worked in service year, available oldest-first) and proposes balanced assignments respecting maxOpenPerOperator.',
    inputSchema: {
      type: 'object',
      properties: {
        registryPath: { type: 'string', description: 'Optional workspace-relative `.json` path produced by sekundo_territory_import' },
        territories: { type: 'array', items: { type: 'object' } },
        historyByTerritory: { type: 'object' },
        referenceDate: { type: 'string', description: 'ISO YYYY-MM-DD or DD/MM/YYYY reference date' },
        serviceYear: { type: 'string' },
        operators: { type: 'array', items: { description: 'Operator name string or { name }' } },
        maxOpenPerOperator: { type: 'number', default: 2 },
        topN: { type: 'number', default: 15 },
      },
    },
  },
  {
    name: 'sekundo_territory_render_pdf',
    description:
      'Renders Territory PDFs 100% offline (`priority_board`, `multi_cycle`, or `quadra_cards`) with metric text fitting, deduplicated headers, and full multi-page street pagination.',
    inputSchema: {
      type: 'object',
      required: ['mode'],
      properties: {
        mode: { type: 'string', enum: ['priority_board', 'multi_cycle', 'quadra_cards'], default: 'priority_board' },
        registryPath: { type: 'string', description: 'Optional workspace-relative `.json` path produced by sekundo_territory_import' },
        territories: { type: 'array', items: { type: 'object' } },
        addresses: { type: 'array', items: { type: 'object' } },
        historyByTerritory: { type: 'object' },
        serviceYears: { type: 'array', items: { type: 'string' } },
        referenceDate: { type: 'string' },
        operators: { type: 'array' },
        title: { type: 'string' },
        subtitle: { type: 'string' },
        editable: { type: 'boolean', default: false },
        outputPath: { type: 'string', description: 'Optional workspace-relative `.pdf` path to save the rendered PDF' },
      },
    },
  },
  // -------------------------------------------------------------------------
  // MCP v3.3 — Notice Board Templates Catalog & Sherlock WhatsApp Dispatch (#24..#25)
  // -------------------------------------------------------------------------
  {
    name: 'sekundo_board_list_templates',
    description:
      'Lists all 6 editorial Notice Board templates (editorial_slate, swiss_grid, imperial_gold, botanical_sage, blueprint_cad, high_contrast_mural) and all supported physical paper formats (A3, A4, A5, Letter, Legal, Tabloid, Executive, Custom).',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'sekundo_whatsapp_prepare_dispatch',
    description:
      'Matches weekly schedule assignments against saved participant WhatsApp numbers (from CSV/JSON or inline) and generates consolidated WhatsApp messages (neutral Sekundo assistant default, customizable persona) + direct `wa.me/55...` URLs ready for automated dispatch (100% offline, 0 tokens).',
    inputSchema: {
      type: 'object',
      properties: {
        assignments: { type: 'array', items: { type: 'object' }, description: 'Assignments array (or load from boardFilePath / sdocYaml)' },
        boardFilePath: { type: 'string', description: 'Optional workspace-relative `.sdoc.yaml` or Smart `.pdf` to extract assignments from' },
        sdocYaml: { type: 'string', description: 'Optional inline `.sdoc.yaml` to extract assignments from' },
        participants: { type: 'array', items: { type: 'object' }, description: 'Participants with `name` and `phone`' },
        participantsPath: { type: 'string', description: 'Optional workspace-relative `.json` or `.csv` privilege matrix with WhatsApp numbers' },
        assistantName: { type: 'string', default: 'Sekundo', description: 'Assistant display name (defaults to neutral "Sekundo")' },
        ownerName: { type: 'string', default: '', description: 'Optional organizer/responsible name (empty by default)' },
        introTemplate: { type: 'string', description: 'Optional custom intro template using {{recipient}}, {{assistantName}}, {{ownerName}}, {{date}}' },
        closingNote: { type: 'string' },
        unitName: { type: 'string' },
        sessionLabel: { type: 'string' },
        defaultCountryCode: { type: 'string', default: '55' },
        outputJsonPath: { type: 'string', description: 'Optional workspace-relative `.json` path to save the dispatch batch' },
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
  {
    uri: 'sekundo://templates/assignment-board',
    name: 'Single-Sheet A4 Notice Board Template (.sdoc.yaml)',
    description: 'Canonical 1-page A4 editable Notice Board template shared by Sekundo App (/pdf-forms, /studio) and MCP.',
    mimeType: 'text/yaml',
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
  {
    name: 'montar-quadro-designacoes',
    description: 'Cria, edita e renderiza o Quadro de Designações em 1 única folha A4 editável (SDOC YAML + PDF AcroForm).',
    arguments: [{ name: 'periodLabel', description: 'Período ou semana do quadro', required: false }],
  },
];

const DID_KEY_RE = /^did:key:z[1-9A-HJ-NP-Za-km-z]{40,64}$/;
const PII_RE = /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b|\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/;

// ---------------------------------------------------------------------------
// Security Controls: Anti-SSRF URL Allowlist + Ambient Secret Pinning + File Sandbox
// ---------------------------------------------------------------------------

function isPrivateOrRestrictedHost(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    return true;
  }
  // IPv4 literal checks (loopback, RFC1918, link-local/metadata, 0.0.0.0)
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  // IPv6 loopback / link-local / unique-local / IPv4-mapped
  if (
    host === '::1' ||
    host === '::' ||
    host.startsWith('fc') ||
    host.startsWith('fd') ||
    host.startsWith('fe80') ||
    host.startsWith('::ffff:')
  ) {
    return true;
  }
  return false;
}

function getAllowedOrigins() {
  const allowed = new Set();
  for (const base of [DEFAULT_SEKUNDO_API, DEFAULT_OPENRIDE_API]) {
    try {
      allowed.add(new URL(base).origin);
    } catch {
      // ignore invalid env
    }
  }
  const extra = (process.env.SEKUNDO_MCP_ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  for (const raw of extra) {
    try {
      const u = new URL(raw);
      if (u.protocol === 'https:' && !isPrivateOrRestrictedHost(u.hostname)) {
        allowed.add(u.origin);
      }
    } catch {
      // ignore malformed entry
    }
  }
  return allowed;
}

/**
 * Validates any outbound URL before `fetch()` to block SSRF, scheme smuggling,
 * embedded credentials, query/fragment injection on base URLs, and arbitrary origins.
 */
export function validateOutboundUrl(rawUrl, options = {}) {
  const { requireOriginOnly = false } = options;
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    throw new Error('SSRF Guard: invalid URL format.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('SSRF Guard: URL credentials are forbidden.');
  }

  const allowedOrigins = getAllowedOrigins();
  if (!allowedOrigins.has(parsed.origin)) {
    throw new Error(`SSRF Guard: origin "${parsed.origin}" is not in the allowlist.`);
  }

  const defaultSekundoOrigin = new URL(DEFAULT_SEKUNDO_API).origin;
  const defaultOpenrideOrigin = new URL(DEFAULT_OPENRIDE_API).origin;
  const isExplicitDefaultOrigin =
    parsed.origin === defaultSekundoOrigin || parsed.origin === defaultOpenrideOrigin;

  if (parsed.protocol !== 'https:' && !isExplicitDefaultOrigin) {
    throw new Error('SSRF Guard: only https:// origins are permitted.');
  }
  if (!isExplicitDefaultOrigin && isPrivateOrRestrictedHost(parsed.hostname)) {
    throw new Error('SSRF Guard: private, loopback, or metadata hosts are blocked.');
  }
  if (requireOriginOnly && (parsed.search || parsed.hash)) {
    throw new Error('SSRF Guard: base URL must not contain query parameters or fragments.');
  }

  return parsed;
}

function canAttachAmbientSecret(targetUrl, defaultBaseUrl) {
  try {
    return new URL(targetUrl).origin === new URL(defaultBaseUrl).origin;
  } catch {
    return false;
  }
}

/**
 * Sandboxes relative workspace file paths for local Notice Board YAML/PDF operations,
 * rejecting absolute paths outside workdir, null bytes, `..` traversal, symlink escapes,
 * and disallowed file extensions.
 */
const PROTECTED_WORKSPACE_SEGMENTS = new Set(['.git', '.github', '.vscode', 'node_modules']);
const PROTECTED_WORKSPACE_FILES = new Set([
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'docker-compose.yml',
  'docker-compose.yaml',
]);
const MAX_WORKSPACE_READ_BYTES = 10 * 1024 * 1024; // 10 MB hard cap for local workspace tool reads

function readBoundedWorkspaceFile(rawPath, encoding = 'utf8', maxBytes = MAX_WORKSPACE_READ_BYTES) {
  const safePath = resolveSafeWorkspacePath(rawPath);
  const fd = fs.openSync(safePath, fs.constants.O_RDONLY);
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile()) {
      throw new Error('Path Guard: target path is not a regular file.');
    }
    if (stat.size > maxBytes) {
      throw new Error(`Path Guard: file exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB).`);
    }
    const buf = Buffer.alloc(stat.size);
    let offset = 0;
    while (offset < stat.size) {
      const bytesRead = fs.readSync(fd, buf, offset, stat.size - offset, offset);
      if (bytesRead <= 0) break;
      offset += bytesRead;
    }
    const slice = buf.subarray(0, offset);
    return { safePath, data: encoding ? slice.toString(encoding) : slice };
  } finally {
    fs.closeSync(fd);
  }
}

export function resolveSafeWorkspacePath(rawPath, workdirOverride, { forWrite = false } = {}) {
  const input = String(rawPath || '').trim();
  if (!input || input.includes('\0')) {
    throw new Error('Path Guard: invalid or empty file path.');
  }
  const baseDir = path.resolve(workdirOverride || process.env.SEKUNDO_MCP_WORKDIR || process.cwd());
  const realBase = fs.existsSync(baseDir) ? fs.realpathSync(baseDir) : baseDir;
  const resolved = path.resolve(realBase, input);

  const rel = path.relative(realBase, resolved);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error('Path Guard: path traversal outside workspace directory is forbidden.');
  }

  if (forWrite) {
    const segments = rel.split(path.sep).map((s) => s.toLowerCase());
    if (segments.some((s) => PROTECTED_WORKSPACE_SEGMENTS.has(s))) {
      throw new Error('Path Guard: writing inside protected system/VCS directories (.git/.github/node_modules) is forbidden.');
    }
    const baseName = path.basename(resolved).toLowerCase();
    if (PROTECTED_WORKSPACE_FILES.has(baseName)) {
      throw new Error(`Path Guard: overwriting protected manifest "${baseName}" is forbidden.`);
    }
  }

  const ext = path.extname(resolved).toLowerCase();
  if (!ALLOWED_BOARD_EXTENSIONS.has(ext)) {
    throw new Error(`Path Guard: disallowed file extension "${ext || '(none)'}". Allowed: .yaml, .yml, .json, .pdf, .csv, .xlsx, .kml, .geojson.`);
  }

  // Check symlink escape on existing target or nearest existing parent directory
  let checkPath = resolved;
  while (!fs.existsSync(checkPath)) {
    const parent = path.dirname(checkPath);
    if (parent === checkPath) break;
    checkPath = parent;
  }
  if (fs.existsSync(checkPath)) {
    const realTarget = fs.realpathSync(checkPath);
    const relReal = path.relative(realBase, realTarget);
    if (relReal.startsWith('..') || path.isAbsolute(relReal)) {
      throw new Error('Path Guard: symlink escape outside workspace directory is forbidden.');
    }
  }

  return resolved;
}

/**
 * Mandatory write-path wrapper enforcing `{ forWrite: true }` across every MCP write sink (HIGH-03),
 * preventing accidental omission of protected VCS/manifest checks (`.git/`, `.github/`, `package.json`, etc.).
 */
export function resolveSafeWritePath(rawPath, workdirOverride) {
  return resolveSafeWorkspacePath(rawPath, workdirOverride, { forWrite: true });
}

async function readBoundedResponseBytes(res, maxBytes = MAX_RESPONSE_BYTES) {
  const reader = res.body?.getReader?.();
  if (!reader) {
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > maxBytes) throw new Error(`Response exceeded ${maxBytes} byte safety cap.`);
    return buf;
  }
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      try { await reader.cancel(); } catch { /* ignore */ }
      throw new Error(`Response exceeded ${maxBytes} byte safety cap.`);
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks, total);
}

async function fetchJsonSafe(url, options = {}) {
  const validated = validateOutboundUrl(url);
  const res = await fetch(validated.toString(), {
    ...options,
    redirect: 'error',
    signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
  });
  const buf = await readBoundedResponseBytes(res);
  const text = buf.toString('utf8');
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = { raw: text };
  }
  return { ok: res.ok, status: res.status, data: parsed };
}

function loadBoardSource(args) {
  if (args.sdocYaml && typeof args.sdocYaml === 'string') {
    return { yamlText: args.sdocYaml, inspectedState: null, resolvedPath: null, isPdf: false };
  }
  if (args.pdfBase64 && typeof args.pdfBase64 === 'string') {
    const pdfBuf = Buffer.from(args.pdfBase64, 'base64');
    if (pdfBuf.length > MAX_RESPONSE_BYTES) {
      throw new Error('Smart PDF payload exceeds 2 MB safety limit.');
    }
    const extracted = extractBoardFromPdfBuffer(pdfBuf);
    if (!extracted) {
      throw new Error('Could not find embedded Sekundo Smart PDF source in provided pdfBase64.');
    }
    return {
      yamlText: extracted.sdocYaml || null,
      inspectedState: extracted,
      resolvedPath: null,
      isPdf: true,
    };
  }
  if (args.filePath && typeof args.filePath === 'string') {
    const safePath = resolveSafeWorkspacePath(args.filePath);
    let fd;
    try {
      fd = fs.openSync(safePath, fs.constants.O_RDONLY);
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        throw new Error(`Board file not found: ${args.filePath}`);
      }
      throw err;
    }
    try {
      const stat = fs.fstatSync(fd);
      if (!stat.isFile()) {
        throw new Error(`Path Guard: target is not a regular file: ${args.filePath}`);
      }
      if (stat.size > MAX_RESPONSE_BYTES) {
        throw new Error('Board file exceeds 2 MB safety limit.');
      }
      if (path.extname(safePath).toLowerCase() === '.pdf') {
        const pdfBuf = fs.readFileSync(fd);
        const extracted = extractBoardFromPdfBuffer(pdfBuf);
        if (!extracted) {
          throw new Error(`PDF "${args.filePath}" does not contain an embedded Sekundo Smart PDF source.`);
        }
        return {
          yamlText: extracted.sdocYaml || null,
          inspectedState: extracted,
          resolvedPath: safePath,
          isPdf: true,
        };
      }
      return { yamlText: fs.readFileSync(fd, 'utf8'), inspectedState: null, resolvedPath: safePath, isPdf: false };
    } finally {
      fs.closeSync(fd);
    }
  }
  return { yamlText: null, inspectedState: null, resolvedPath: null, isPdf: false };
}

export async function executeTool(name, args = {}) {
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
      const base = validateOutboundUrl(args.baseUrl || DEFAULT_SEKUNDO_API, { requireOriginOnly: true });
      return await fetchJsonSafe(`${base.origin}/.well-known/agent-card.json`);
    }

    case 'sekundo_a2a_send': {
      const endpointUrl = String(args.endpointUrl || `${DEFAULT_SEKUNDO_API}/a2a/jsonrpc`);
      const validated = validateOutboundUrl(endpointUrl);
      const allowAmbient = canAttachAmbientSecret(validated.toString(), DEFAULT_SEKUNDO_API);
      const sheetKey = (args.spreadsheetKey || (allowAmbient ? process.env.SEKUNDO_SPREADSHEET_KEY : '') || '').trim();
      const bearer = (args.bearerToken || (allowAmbient ? process.env.SEKUNDO_A2A_TOKEN : '') || '').trim();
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
      return await fetchJsonSafe(validated.toString(), { method: 'POST', headers, body: JSON.stringify(body) });
    }

    case 'sekundo_ritual_propose':
      return await executeTool('sekundo_a2a_send', {
        kind: 'sekundo.ritual.propose',
        bearerToken: args.bearerToken,
        payload: {
          ritualId: args.ritualId,
          summary: args.summary,
          operations: args.operations || [],
        },
      });

    case 'sekundo_ritual_approve': {
      // HITL separation of duty (HIGH-04 / MEDIUM-12): require explicit per-call human approvalToken;
      // NEVER fall back to an ambient env token that an autonomous LLM could self-invoke.
      if (args.humanConfirmed !== true) {
        return {
          ok: false,
          error: 'HITL Guard: explicit humanConfirmed: true is required before approving a governed ritual.',
        };
      }
      const approvalToken = String(args.approvalToken || '').trim();
      const proposeToken = String(process.env.SEKUNDO_A2A_TOKEN || '').trim();
      if (!approvalToken) {
        return {
          ok: false,
          error: 'HITL Guard: explicit out-of-band human approvalToken argument is required; ambient tokens cannot self-approve.',
        };
      }
      if (proposeToken && approvalToken === proposeToken) {
        return {
          ok: false,
          error: 'HITL Guard: approvalToken must be distinct from the agent proposal bearer token.',
        };
      }
      return await executeTool('sekundo_a2a_send', {
        kind: 'sekundo.ritual.approve',
        bearerToken: approvalToken,
        payload: { taskId: args.taskId, humanConfirmed: true },
      });
    }

    case 'sekundo_finance_agent_prompt': {
      const profile = encodeURIComponent(String(args.profile || 'native'));
      return await fetchJsonSafe(`${DEFAULT_SEKUNDO_API}/api/v1/public/agent-prompt?profile=${profile}&format=json`);
    }

    case 'sekundo_finance_context': {
      const sheetKey = (args.spreadsheetKey || process.env.SEKUNDO_SPREADSHEET_KEY || '').trim();
      if (!sheetKey) return { ok: false, error: 'Missing spreadsheetKey (or SEKUNDO_SPREADSHEET_KEY env).' };
      const qs = args.asOfDate ? `?as_of_date=${encodeURIComponent(String(args.asOfDate))}` : '';
      return await fetchJsonSafe(`${DEFAULT_SEKUNDO_API}/api/v1/public/analysis-context${qs}`, {
        headers: { 'X-Spreadsheet-Key': sheetKey },
      });
    }

    case 'sekundo_finance_summary': {
      const sheetKey = (args.spreadsheetKey || process.env.SEKUNDO_SPREADSHEET_KEY || '').trim();
      if (!sheetKey) return { ok: false, error: 'Missing spreadsheetKey (or SEKUNDO_SPREADSHEET_KEY env).' };
      return await fetchJsonSafe(`${DEFAULT_SEKUNDO_API}/api/v1/public/summary`, {
        headers: { 'X-Spreadsheet-Key': sheetKey },
      });
    }

    case 'sekundo_finance_transactions': {
      const sheetKey = (args.spreadsheetKey || process.env.SEKUNDO_SPREADSHEET_KEY || '').trim();
      if (!sheetKey) return { ok: false, error: 'Missing spreadsheetKey (or SEKUNDO_SPREADSHEET_KEY env).' };
      const limit = Math.max(1, Math.min(500, Number(args.limit) || 50));
      return await fetchJsonSafe(`${DEFAULT_SEKUNDO_API}/api/v1/public/transactions?limit=${limit}`, {
        headers: { 'X-Spreadsheet-Key': sheetKey },
      });
    }

    case 'sekundo_finance_batch_sync': {
      const sheetKey = (args.spreadsheetKey || process.env.SEKUNDO_SPREADSHEET_KEY || '').trim();
      if (!sheetKey) return { ok: false, error: 'Missing spreadsheetKey (or SEKUNDO_SPREADSHEET_KEY env).' };
      return await fetchJsonSafe(`${DEFAULT_SEKUNDO_API}/api/v1/public/spreadsheet/append`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Spreadsheet-Key': sheetKey },
        body: JSON.stringify({ mode: args.mode || 'merge', transactions: args.transactions || [] }),
      });
    }

    case 'sekundo_finance_export': {
      const sheetKey = (args.spreadsheetKey || process.env.SEKUNDO_SPREADSHEET_KEY || '').trim();
      if (!sheetKey) return { ok: false, error: 'Missing spreadsheetKey (or SEKUNDO_SPREADSHEET_KEY env).' };
      return await fetchJsonSafe(`${DEFAULT_SEKUNDO_API}/api/v1/public/spreadsheet/export?download=false`, {
        headers: { 'X-Spreadsheet-Key': sheetKey },
      });
    }

    case 'sekundo_openride_discover': {
      const orBase = validateOutboundUrl(args.openrideUrl || DEFAULT_OPENRIDE_API, { requireOriginOnly: true });
      const u = new URL(`${orBase.origin}/api/directory/discover`);
      if (args.role) u.searchParams.set('role', String(args.role));
      if (args.city) u.searchParams.set('city', String(args.city));
      if (args.state) u.searchParams.set('state', String(args.state));
      if (args.verifiedOnly !== undefined) u.searchParams.set('verifiedOnly', String(Boolean(args.verifiedOnly)));
      if (args.onlineOnly !== undefined) u.searchParams.set('onlineOnly', String(Boolean(args.onlineOnly)));
      return await fetchJsonSafe(u.toString());
    }

    case 'sekundo_openride_finance_sync': {
      const orBase = validateOutboundUrl(args.openrideUrl || DEFAULT_OPENRIDE_API, { requireOriginOnly: true });
      const allowAmbient = canAttachAmbientSecret(orBase.origin, DEFAULT_OPENRIDE_API);
      const fKey = String(args.financeKey || (allowAmbient ? process.env.OPENRIDE_FINANCE_KEY : '') || '').trim();
      if (!fKey) return { ok: false, error: 'Missing financeKey (orfk_...) or OPENRIDE_FINANCE_KEY env (ambient key only sent to default OpenRide origin).' };
      const reqPath =
        args.action === 'export_sekundo_omni'
          ? '/api/v1/finance/export?format=sekundo_omni'
          : '/api/v1/finance/summary';
      return await fetchJsonSafe(`${orBase.origin}${reqPath}`, {
        headers: { 'X-OpenRide-Finance-Key': fKey, 'X-Spreadsheet-Key': fKey },
      });
    }

    case 'sekundo_doc_compile': {
      const validated = validateOutboundUrl(`${DEFAULT_SEKUNDO_API}/api/v1/documents/pdf`);
      const res = await fetch(validated.toString(), {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          yaml_content: String(args.yamlContent || ''),
          preset: String(args.preset || 'executive_brief'),
        }),
      });
      const buf = await readBoundedResponseBytes(res);
      if (!res.ok) {
        return { ok: false, status: res.status, error: buf.toString('utf8') };
      }
      return {
        ok: true,
        status: res.status,
        mimeType: 'application/pdf',
        bytes: buf.length,
        pdfBase64Preview: buf.subarray(0, 48).toString('base64'),
      };
    }

    // -----------------------------------------------------------------------
    // Single-Sheet Multi-Template Smart Notice Board Tools (100% Offline, 0 Tokens)
    // -----------------------------------------------------------------------
    case 'sekundo_board_list_templates': {
      return {
        ok: true,
        templates: Object.values(BOARD_TEMPLATES).map((t) => ({
          id: t.id,
          name: t.name,
          tagline: t.tagline,
          idealFormats: t.idealFormats,
          accent: t.accent,
          headerBg: t.headerBg,
          pageBg: t.pageBg,
        })),
        pageFormats: Object.values(BOARD_PAGE_FORMATS),
        supportsCustomDimensionsMm: true,
        supportsSmartHybridPdf: true,
        embeddedAttachments: ['sekundo-source.sdoc.yaml', 'sekundo-board.json'],
      };
    }

    case 'sekundo_board_create': {
      const { sdocYaml, state, geom } = buildBoardSdocYaml(args);
      let savedPath = null;
      if (args.outputPath) {
        savedPath = resolveSafeWritePath(args.outputPath);
        fs.mkdirSync(path.dirname(savedPath), { recursive: true });
        fs.writeFileSync(savedPath, sdocYaml, 'utf8');
      }
      return {
        ok: true,
        pageCount: 1,
        template: state.template,
        pageFormat: geom.pageFormat,
        pageWidthMm: geom.pageW,
        pageHeightMm: geom.pageH,
        orientation: state.orientation,
        columnCount: geom.colCount,
        itemCount: state.assignments.length,
        renderedItems: geom.renderedItems,
        editableFieldCount: geom.fields.length,
        savedPath,
        state,
        sdocYaml,
      };
    }

    case 'sekundo_board_inspect': {
      const { yamlText, inspectedState, resolvedPath } = loadBoardSource(args);
      if (!inspectedState && !yamlText) {
        return { ok: false, error: 'Provide sdocYaml, pdfBase64, or a safe workspace filePath (.sdoc.yaml or .pdf).' };
      }
      const inspected = inspectedState || inspectBoardSdocYaml(yamlText);
      return {
        ok: true,
        filePath: resolvedPath,
        ...inspected,
      };
    }

    case 'sekundo_board_patch': {
      const { yamlText, inspectedState, resolvedPath, isPdf } = loadBoardSource(args);
      if (!inspectedState && !yamlText) {
        return { ok: false, error: 'Provide sdocYaml, pdfBase64, or a safe workspace filePath (.sdoc.yaml or .pdf) to patch.' };
      }
      const current = inspectedState || inspectBoardSdocYaml(yamlText);
      const { sdocYaml, state, geom } = patchBoardState(current, args);
      let savedPath = null;
      const targetOut = args.outputPath || (!isPdf && resolvedPath ? args.filePath : null);
      if (targetOut) {
        savedPath = resolveSafeWritePath(targetOut);
        fs.mkdirSync(path.dirname(savedPath), { recursive: true });
        fs.writeFileSync(savedPath, sdocYaml, 'utf8');
      }
      let savedPdfPath = null;
      let pdfBase64 = undefined;
      if (args.outputPdfPath || (isPdf && !args.outputPath && resolvedPath)) {
        const pdfTarget = args.outputPdfPath || args.filePath;
        savedPdfPath = resolveSafeWritePath(pdfTarget);
        if (path.extname(savedPdfPath).toLowerCase() !== '.pdf') {
          throw new Error('Path Guard: outputPdfPath must end with .pdf.');
        }
        const rendered = renderBoardToPdfBuffer(state, {
          editable: args.editable !== false,
          embedSource: true,
        });
        fs.mkdirSync(path.dirname(savedPdfPath), { recursive: true });
        fs.writeFileSync(savedPdfPath, rendered.pdfBuffer);
        pdfBase64 = rendered.pdfBuffer.toString('base64');
      }
      return {
        ok: true,
        pageCount: 1,
        template: state.template,
        pageFormat: geom.pageFormat,
        pageWidthMm: geom.pageW,
        pageHeightMm: geom.pageH,
        orientation: state.orientation,
        columnCount: geom.colCount,
        itemCount: state.assignments.length,
        renderedItems: geom.renderedItems,
        editableFieldCount: geom.fields.length,
        savedPath,
        savedPdfPath,
        ...(pdfBase64 ? { pdfBase64 } : {}),
        state,
        sdocYaml,
      };
    }

    case 'sekundo_board_render_pdf': {
      let boardInput = args;
      if (args.sdocYaml || args.filePath || args.pdfBase64) {
        const { yamlText, inspectedState } = loadBoardSource(args);
        const extracted = inspectedState || (yamlText ? inspectBoardSdocYaml(yamlText) : null);
        if (extracted) {
          boardInput = { ...extracted, ...args };
        }
      }
      const editable = args.editable !== false;
      const embedSource = args.embedSource !== false;
      const rendered = renderBoardToPdfBuffer(boardInput, { editable, embedSource });
      let savedPath = null;
      if (args.outputPath) {
        savedPath = resolveSafeWritePath(args.outputPath);
        if (path.extname(savedPath).toLowerCase() !== '.pdf') {
          throw new Error('Path Guard: outputPath for sekundo_board_render_pdf must end with .pdf.');
        }
        fs.mkdirSync(path.dirname(savedPath), { recursive: true });
        fs.writeFileSync(savedPath, rendered.pdfBuffer);
      }
      return {
        ok: true,
        mimeType: 'application/pdf',
        pageCount: rendered.pageCount,
        template: rendered.template,
        pageFormat: rendered.pageFormat,
        pageWidthMm: rendered.pageWidthMm,
        pageHeightMm: rendered.pageHeightMm,
        editable: rendered.editable,
        smartEmbedded: rendered.smartEmbedded,
        editableFieldCount: rendered.fieldCount,
        columnCount: rendered.columnCount,
        renderedItems: rendered.renderedItems,
        bytes: rendered.pdfBuffer.length,
        savedPath,
        pdfBase64: rendered.pdfBuffer.toString('base64'),
      };
    }

    case 'sekundo_whatsapp_prepare_dispatch': {
      let assignments = Array.isArray(args.assignments) ? args.assignments : [];
      let periodLabel = args.sessionLabel || '';
      if (assignments.length === 0 && (args.boardFilePath || args.sdocYaml)) {
        const { yamlText, inspectedState } = loadBoardSource({
          filePath: args.boardFilePath,
          sdocYaml: args.sdocYaml,
        });
        const extracted = inspectedState || (yamlText ? inspectBoardSdocYaml(yamlText) : null);
        if (extracted) {
          assignments = extracted.assignments || [];
          if (!periodLabel && extracted.periodLabel) periodLabel = extracted.periodLabel;
        }
      }
      let participants = Array.isArray(args.participants) ? args.participants : [];
      if (participants.length === 0 && args.participantsPath) {
        const { safePath: pPath, data: rawText } = readBoundedWorkspaceFile(args.participantsPath, 'utf8');
        const ext = path.extname(pPath).toLowerCase();
        if (ext === '.csv') {
          participants = importPrivilegeMatrixCsv(rawText).participants;
        } else {
          const parsed = JSON.parse(rawText);
          participants = Array.isArray(parsed)
            ? parsed
            : Array.isArray(parsed?.participants)
            ? parsed.participants
            : [];
        }
      }
      const dispatch = prepareWhatsAppDispatchOffline({
        assignments,
        participants,
        assistantName: args.assistantName,
        ownerName: args.ownerName,
        introTemplate: args.introTemplate,
        closingNote: args.closingNote,
        unitName: args.unitName,
        sessionLabel: periodLabel || undefined,
        defaultCountryCode: args.defaultCountryCode,
      });
      let savedJsonPath = null;
      if (args.outputJsonPath) {
        savedJsonPath = resolveSafeWritePath(args.outputJsonPath);
        if (path.extname(savedJsonPath).toLowerCase() !== '.json') {
          throw new Error('Path Guard: outputJsonPath must end with .json.');
        }
        fs.mkdirSync(path.dirname(savedJsonPath), { recursive: true });
        fs.writeFileSync(savedJsonPath, JSON.stringify(dispatch, null, 2), 'utf8');
      }
      return { ok: true, savedJsonPath, ...dispatch };
    }

    // -----------------------------------------------------------------------
    // MCP v3.2 Offline Privilege, Rotation & Territory GIS/PDF Tools (#19..#23)
    // -----------------------------------------------------------------------
    case 'sekundo_privilege_import_csv': {
      let csvText = typeof args.csvText === 'string' ? args.csvText : '';
      let sourcePath = null;
      if (!csvText && args.csvPath) {
        const readRes = readBoundedWorkspaceFile(args.csvPath, 'utf8');
        sourcePath = readRes.safePath;
        csvText = readRes.data;
      }
      if (!csvText.trim()) {
        return { ok: false, error: 'Provide either csvText or a safe workspace csvPath.' };
      }
      const imported = importPrivilegeMatrixCsv(csvText, {
        preserveExplicitCapabilities: args.preserveExplicitCapabilities !== false,
      });
      let savedJsonPath = null;
      if (args.outputJsonPath) {
        savedJsonPath = resolveSafeWritePath(args.outputJsonPath);
        if (path.extname(savedJsonPath).toLowerCase() !== '.json') {
          throw new Error('Path Guard: outputJsonPath must end with .json.');
        }
        fs.mkdirSync(path.dirname(savedJsonPath), { recursive: true });
        fs.writeFileSync(savedJsonPath, JSON.stringify(imported, null, 2), 'utf8');
      }
      return { ok: true, sourcePath, savedJsonPath, ...imported };
    }

    case 'sekundo_schedule_auto_assign': {
      let participants = Array.isArray(args.participants) ? args.participants : [];
      if (participants.length === 0 && args.participantsPath) {
        const { data: rawStr } = readBoundedWorkspaceFile(args.participantsPath, 'utf8');
        const raw = JSON.parse(rawStr);
        participants = Array.isArray(raw) ? raw : Array.isArray(raw?.participants) ? raw.participants : [];
      }
      const result = autoAssignScheduleOffline({
        participants,
        weeks: args.weeks,
        history: args.history,
        rules: args.rules,
      });
      let savedBoardYamlPath = null;
      let boardSdocYaml = null;
      if (args.outputBoardYamlPath) {
        savedBoardYamlPath = resolveSafeWritePath(args.outputBoardYamlPath);
        const built = buildBoardSdocYaml({
          title: args.title || 'QUADRO DE DESIGNACOES',
          subtitle: args.subtitle || 'Escala Prevista — Sekundo MCP v3.2',
          assignments: result.boardAssignments,
        });
        boardSdocYaml = built.sdocYaml;
        fs.mkdirSync(path.dirname(savedBoardYamlPath), { recursive: true });
        fs.writeFileSync(savedBoardYamlPath, boardSdocYaml, 'utf8');
      }
      return { ok: true, savedBoardYamlPath, ...result };
    }

    case 'sekundo_territory_import': {
      let buffer = null;
      let text = typeof args.text === 'string' ? args.text : '';
      let sourcePath = null;
      let fileName = args.fileName || '';
      if (args.inputPath) {
        const isXlsx = path.extname(String(args.inputPath)).toLowerCase() === '.xlsx';
        const readRes = readBoundedWorkspaceFile(args.inputPath, isXlsx ? null : 'utf8');
        sourcePath = readRes.safePath;
        fileName = path.basename(sourcePath);
        if (isXlsx) {
          buffer = readRes.data;
        } else {
          text = readRes.data;
        }
      }
      if (!buffer && !text.trim()) {
        return { ok: false, error: 'Provide either text or a safe workspace inputPath.' };
      }
      const imported = importTerritoriesOffline({
        buffer,
        text,
        format: args.format,
        fileName,
        privacySafeMode: args.privacySafeMode !== false,
      });
      let savedJsonPath = null;
      if (args.outputJsonPath) {
        savedJsonPath = resolveSafeWritePath(args.outputJsonPath);
        if (path.extname(savedJsonPath).toLowerCase() !== '.json') {
          throw new Error('Path Guard: outputJsonPath must end with .json.');
        }
        fs.mkdirSync(path.dirname(savedJsonPath), { recursive: true });
        fs.writeFileSync(
          savedJsonPath,
          JSON.stringify(
            {
              territories: imported.territories,
              addresses: imported.addresses,
              preflight: imported.preflight,
            },
            null,
            2
          ),
          'utf8'
        );
      }
      let savedGeoJsonPath = null;
      if (args.outputGeoJsonPath) {
        savedGeoJsonPath = resolveSafeWritePath(args.outputGeoJsonPath);
        if (!['.geojson', '.json'].includes(path.extname(savedGeoJsonPath).toLowerCase())) {
          throw new Error('Path Guard: outputGeoJsonPath must end with .geojson or .json.');
        }
        fs.mkdirSync(path.dirname(savedGeoJsonPath), { recursive: true });
        fs.writeFileSync(savedGeoJsonPath, JSON.stringify(imported.geojson, null, 2), 'utf8');
      }
      return {
        ok: true,
        sourcePath,
        savedJsonPath,
        savedGeoJsonPath,
        format: imported.format,
        privacySafeMode: imported.privacySafeMode,
        territoriesCount: imported.territoriesCount,
        addressesCount: imported.addressesCount,
        georeferencedCount: imported.georeferencedCount,
        scrubbedNotesCount: imported.scrubbedNotesCount,
        scrubbedLine2Count: imported.scrubbedLine2Count,
        preflight: imported.preflight,
        territories: imported.territories,
        addresses: imported.addresses,
      };
    }

    case 'sekundo_territory_recency_and_assign': {
      let territories = Array.isArray(args.territories) ? args.territories : [];
      if (territories.length === 0 && args.registryPath) {
        const { data: rawStr } = readBoundedWorkspaceFile(args.registryPath, 'utf8');
        const parsed = JSON.parse(rawStr);
        territories = Array.isArray(parsed?.territories) ? parsed.territories : [];
      }
      const report = computeTerritoryRecencyAndAssignOffline({
        territories,
        historyByTerritory: args.historyByTerritory || {},
        referenceDate: args.referenceDate,
        serviceYear: args.serviceYear,
        operators: args.operators || [],
        maxOpenPerOperator: args.maxOpenPerOperator,
        topN: args.topN,
      });
      return { ok: true, ...report };
    }

    case 'sekundo_territory_render_pdf': {
      let territories = Array.isArray(args.territories) ? args.territories : [];
      let addresses = Array.isArray(args.addresses) ? args.addresses : [];
      if (args.registryPath && (territories.length === 0 || addresses.length === 0)) {
        const { data: rawStr } = readBoundedWorkspaceFile(args.registryPath, 'utf8');
        const parsed = JSON.parse(rawStr);
        if (territories.length === 0 && Array.isArray(parsed?.territories)) territories = parsed.territories;
        if (addresses.length === 0 && Array.isArray(parsed?.addresses)) addresses = parsed.addresses;
      }
      const rendered = renderTerritoryPdfOffline({
        mode: args.mode || 'priority_board',
        territories,
        addresses,
        historyByTerritory: args.historyByTerritory || {},
        serviceYears: args.serviceYears,
        referenceDate: args.referenceDate,
        operators: args.operators,
        title: args.title,
        subtitle: args.subtitle,
        editable: args.editable === true,
        orientation: args.orientation,
      });
      let savedPath = null;
      if (args.outputPath) {
        savedPath = resolveSafeWritePath(args.outputPath);
        if (path.extname(savedPath).toLowerCase() !== '.pdf') {
          throw new Error('Path Guard: outputPath for sekundo_territory_render_pdf must end with .pdf.');
        }
        fs.mkdirSync(path.dirname(savedPath), { recursive: true });
        fs.writeFileSync(savedPath, rendered.pdfBuffer);
      }
      return {
        ok: true,
        mimeType: 'application/pdf',
        mode: rendered.mode,
        pageCount: rendered.pageCount,
        editable: Boolean(rendered.editable),
        bytes: rendered.pdfBuffer.length,
        savedPath,
        pdfBase64: rendered.pdfBuffer.toString('base64'),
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
          assignmentBoardPdf: 'quadro-designacoes.sdoc.yaml (1-page A4 editable via App, AcroForm & MCP)',
        }, null, 2),
      };
    case 'sekundo://templates/assignment-board':
      return {
        uri,
        mimeType: 'text/yaml',
        text: buildBoardSdocYaml({}).sdocYaml,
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

// Start stdio transport when executed directly (LOW-02: bounded chunk buffering before newline)
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'))) {
  let pendingChunks = [];
  let pendingBytes = 0;
  let discardingOversized = false;

  const processLine = async (line) => {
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
  };

  process.stdin.on('data', (chunk) => {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, 'utf8');
    let start = 0;
    while (start < buf.length) {
      const nlIdx = buf.indexOf(0x0a, start);
      const slice = nlIdx === -1 ? buf.subarray(start) : buf.subarray(start, nlIdx);
      if (!discardingOversized) {
        pendingBytes += slice.length;
        if (pendingBytes > MAX_STDIN_LINE_BYTES) {
          discardingOversized = true;
          pendingChunks = [];
          pendingBytes = 0;
          process.stdout.write(
            JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Request line exceeds 1 MB limit' } }) + '\n'
          );
        } else if (slice.length > 0) {
          pendingChunks.push(slice);
        }
      }
      if (nlIdx !== -1) {
        if (!discardingOversized) {
          const fullLine = Buffer.concat(pendingChunks).toString('utf8');
          pendingChunks = [];
          pendingBytes = 0;
          void processLine(fullLine);
        } else {
          discardingOversized = false;
        }
        start = nlIdx + 1;
      } else {
        break;
      }
    }
  });
}
