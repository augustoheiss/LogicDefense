#!/usr/bin/env node
/**
 * mcpServer.mjs — Servidor MCP Oficial do CV Maker 3.0 (JSON-RPC 2.0 over stdio)
 *
 * Zero dependências externas de SDK MCP (protocolo MCP 2024-11-05 puro sobre stdin/stdout),
 * compatível nativamente com Antigravity, Claude Desktop, Claude Code, Cursor e Windsurf.
 */

import readline from 'node:readline'
import { auditResumeATS } from './atsEngine.mjs'
import { applyJobOverlay, loadYamlObject } from './vaultOverlay.mjs'
import { createEditorHandoffLink, renderYamlToPdfRemote } from './pdfRenderer.mjs'
import { prepareApplicationPack, trackApplication } from './applicationDelivery.mjs'
import {
  comparePresetsRemote,
  compileUniversalDocumentRemote,
  inspectPdfRemote,
  patchResumeRemote,
  visualAuditPdfRemote,
} from './pdfInspector.mjs'

const SERVER_INFO = {
  name: '@heisslab/cv-maker-mcp',
  version: '4.0.0',
}

const TOOLS = [
  {
    name: 'cv_validate_yaml',
    description: 'Valida a sintaxe e estrutura de um currículo YAML (JSON Resume v1.0.0) em 0 tokens.',
    inputSchema: {
      type: 'object',
      required: ['yaml'],
      properties: {
        yaml: { type: 'string', description: 'Conteúdo YAML do currículo.' },
      },
    },
  },
  {
    name: 'cv_ats_audit',
    description: 'Executa auditoria ATS determinística (<5ms, 0 tokens): score 0-100, keywords matched/missing e fórmula Google/IBM X-Y-Z por bullet.',
    inputSchema: {
      type: 'object',
      required: ['yaml'],
      properties: {
        yaml: { type: 'string', description: 'Conteúdo YAML do currículo.' },
        job_description: { type: 'string', description: 'Texto da Job Description alvo (opcional).' },
      },
    },
  },
  {
    name: 'cv_apply_job_overlay',
    description: 'Aplica um Per-Job Overlay declarativo sobre o Master Career Vault e executa o Anti-Hallucination Fact Gate (bloqueando empresas, datas ou métricas inventadas).',
    inputSchema: {
      type: 'object',
      required: ['master_yaml', 'overlay_yaml'],
      properties: {
        master_yaml: { type: 'string', description: 'YAML completo verificado (Master Career Vault).' },
        overlay_yaml: { type: 'string', description: 'YAML de overlay para a vaga específica.' },
        strict_fact_gate: { type: 'boolean', default: true },
      },
    },
  },
  {
    name: 'cv_render_pdf',
    description: 'Compila YAML diretamente em Smart Hybrid PDF vetorial Tagged (PDF/UA-1, 0 Type3, /EmbeddedFiles lossless) via POST /api/v1/cv/pdf.',
    inputSchema: {
      type: 'object',
      required: ['yaml'],
      properties: {
        yaml: { type: 'string' },
        layout: { type: 'string', default: 'jakes_tech', description: 'Global: harvard_classic, jakes_tech, swiss_editorial, executive_board, modern_duo_ats (+ 10 classicos)' },
        theme: { type: 'string', default: 'slate_ink', description: 'slate_ink, executive, burgundy_ivy, forest_sage, creative, minimalist, white, terminal' },
        view_mode: { type: 'string', enum: ['cv', 'cover_letter', 'both'], default: 'cv' },
        page_format: { type: 'string', enum: ['a4', 'letter', 'a3', 'a5', 'legal'], default: 'a4' },
        auto_fit_single_page: { type: 'boolean', default: true },
        target_pages: { description: '1, 2 ou "auto"' },
        design_tokens: { type: 'object', description: 'Overrides seguros: colorPrimary, colorAccent, fontHeading, fontBody, density, marginMm, fontScale' },
        embed_source: { type: 'boolean', default: true },
        job_description: { type: 'string' },
        output_path: { type: 'string', description: 'Caminho local para gravar o Smart PDF.' },
        api_url: { type: 'string', description: 'URL customizada do servidor CV Maker (opcional).' },
      },
    },
  },
  {
    name: 'cv_inspect_pdf',
    description: 'Extrai YAML + design tokens 100% lossless de um Smart PDF (ou importa um PDF externo Word/Canva para YAML JSON Resume) + auditoria visual e ATS.',
    inputSchema: {
      type: 'object',
      properties: {
        pdf_path: { type: 'string', description: 'Caminho local do arquivo .pdf' },
        pdf_base64: { type: 'string', description: 'Alternativa: PDF em Base64' },
        job_description: { type: 'string' },
        png_out_dir: { type: 'string', description: 'Opcional: salva PNGs de cada pagina nesta pasta para inspecao visual.' },
        api_url: { type: 'string' },
      },
    },
  },
  {
    name: 'cv_visual_audit_pdf',
    description: 'Olhos deterministicos para o agente: mede paginas, preenchimento %, menor fonte pt, margens mm, fontes Type3, ordem de leitura ATS e salva PNGs por pagina.',
    inputSchema: {
      type: 'object',
      properties: {
        pdf_path: { type: 'string' },
        pdf_base64: { type: 'string' },
        expected_name: { type: 'string' },
        target_pages: { type: 'integer' },
        png_out_dir: { type: 'string', description: 'Diretorio onde gravar PNGs das paginas para o agente inspecionar.' },
        dpi: { type: 'integer', default: 120 },
        api_url: { type: 'string' },
      },
    },
  },
  {
    name: 'cv_patch_resume',
    description: 'Aplica edicao cirurgica por ponteiro semantico (/work/[name=\'Empresa\']/highlights/0, /design/colorAccent) em YAML ou Smart PDF com Fact Gate opcional e recompilacao.',
    inputSchema: {
      type: 'object',
      required: ['ops'],
      properties: {
        yaml: { type: 'string' },
        pdf_path: { type: 'string', description: 'Alternativa ao YAML: aplica patch direto em um Smart PDF.' },
        ops: { type: 'array', description: 'Lista de operacoes {op, path, value}' },
        design_tokens: { type: 'object' },
        job_description: { type: 'string' },
        master_vault_yaml: { type: 'string' },
        strict_fact_gate: { type: 'boolean', default: false },
        return_pdf: { type: 'boolean', default: false },
        output_path: { type: 'string' },
        layout: { type: 'string' },
        theme: { type: 'string' },
        api_url: { type: 'string' },
      },
    },
  },
  {
    name: 'cv_compare_presets',
    description: 'Renderiza ate 4 presets editoriais em paralelo/fila, gera Contact Sheet visual 2x2 PNG e devolve ranking comparativo de Visual Score + ATS.',
    inputSchema: {
      type: 'object',
      required: ['yaml'],
      properties: {
        yaml: { type: 'string' },
        presets: { type: 'array', items: { type: 'string' }, default: ['jakes_tech', 'harvard_classic', 'swiss_editorial', 'executive_board'] },
        theme: { type: 'string', default: 'slate_ink' },
        page_format: { type: 'string', default: 'a4' },
        job_description: { type: 'string' },
        contact_sheet_out_path: { type: 'string', description: 'Caminho para gravar o PNG 2x2 comparativo.' },
        api_url: { type: 'string' },
      },
    },
  },
  {
    name: 'doc_compile_pdf',
    description: 'Motor Universal de Documentos PDF para agentes: compila qualquer YAML (Executive Brief, Technical RFC / ADR, Commercial Proposal) em Smart PDF vetorial (0 Type3).',
    inputSchema: {
      type: 'object',
      required: ['yaml'],
      properties: {
        yaml: { type: 'string', description: 'YAML estruturado (title, subtitle, summary, kpis, sections[{title, body, bullets, code, table}]).' },
        preset: { type: 'string', enum: ['executive_brief', 'tech_rfc', 'commercial_proposal'], default: 'executive_brief' },
        theme: { type: 'string', default: 'slate_ink' },
        page_format: { type: 'string', default: 'a4' },
        design_tokens: { type: 'object' },
        output_path: { type: 'string' },
        api_url: { type: 'string' },
      },
    },
  },
  {
    name: 'cv_prepare_application_pack',
    description: 'Gera pasta completa de candidatura por vaga: CV.pdf, CoverLetter.txt, email_draft.eml, screening_answers.json, audit_report.json, handoff_url.txt e hitl_browser_plan.json (com parada ética obrigatória antes de Enviar/CAPTCHA).',
    inputSchema: {
      type: 'object',
      required: ['master_yaml', 'company', 'role'],
      properties: {
        master_yaml: { type: 'string' },
        overlay_yaml: { type: 'string' },
        job_description: { type: 'string' },
        company: { type: 'string' },
        role: { type: 'string' },
        job_url: { type: 'string' },
        recruiter_email: { type: 'string' },
        layout: { type: 'string', default: 'linear' },
        theme: { type: 'string', default: 'executive' },
        page_format: { type: 'string', default: 'a4' },
        out_dir: { type: 'string', default: './applications' },
        render_pdf: { type: 'boolean', default: true },
        api_url: { type: 'string' },
      },
    },
  },
  {
    name: 'cv_create_editor_link',
    description: 'Gera Deep Link clicável (heisslab.com.br/cv-maker#import=...) para handoff visual no navegador.',
    inputSchema: {
      type: 'object',
      required: ['yaml'],
      properties: {
        yaml: { type: 'string' },
        layout: { type: 'string', default: 'linear' },
        theme: { type: 'string', default: 'executive' },
        job_description: { type: 'string' },
      },
    },
  },
  {
    name: 'cv_track_application',
    description: 'Gerencia o Career CRM local-first (upsert, list, metrics de conversão por layout/vaga).',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['upsert', 'list', 'metrics'], default: 'list' },
        crm_path: { type: 'string', default: './applications/applications-crm.jsonl' },
        record: { type: 'object' },
      },
    },
  },
]

const RESOURCES = [
  {
    uri: 'cv://layouts',
    name: 'Catálogo dos 15 Layouts A4 Declarativos (5 Globais + 10 Clássicos)',
    mimeType: 'application/json',
  },
  {
    uri: 'cv://themes',
    name: 'Catálogo dos 8 Temas Visuais & Editoriais',
    mimeType: 'application/json',
  },
  {
    uri: 'cv://documents/presets',
    name: 'Presets Universais de Documentos (Executive Brief, Tech RFC, Commercial Proposal)',
    mimeType: 'application/json',
  },
  {
    uri: 'cv://schemas/overlay',
    name: 'Schema YAML de Per-Job Overlay (Anti-Hallucination)',
    mimeType: 'text/yaml',
  },
]

const PROMPTS = [
  {
    name: 'tailor-for-jd',
    description: 'Instrui o agente a gerar um Per-Job Overlay ético (zero fabricação) a partir do Master Career Vault e da Job Description.',
    arguments: [
      { name: 'company', description: 'Empresa alvo', required: true },
      { name: 'role', description: 'Cargo alvo', required: true },
    ],
  },
  {
    name: 'xyz-bullet-audit',
    description: 'Instrui o agente a reescrever bullets fracos na fórmula Google/IBM X-Y-Z sem inventar métricas.',
    arguments: [],
  },
]

async function handleToolCall(name, args = {}) {
  switch (name) {
    case 'cv_validate_yaml': {
      const obj = loadYamlObject(args.yaml, 'yaml')
      return {
        valid: true,
        candidate: obj.basics?.name || null,
        workCount: Array.isArray(obj.work) ? obj.work.length : 0,
        skillsCount: Array.isArray(obj.skills) ? obj.skills.length : 0,
        hasCoverLetter: Boolean(obj.coverLetter),
        topLevelKeys: Object.keys(obj),
      }
    }
    case 'cv_ats_audit': {
      const obj = loadYamlObject(args.yaml, 'yaml')
      return auditResumeATS(obj, args.job_description || '')
    }
    case 'cv_apply_job_overlay': {
      return applyJobOverlay(args.master_yaml, args.overlay_yaml, {
        strictFactGate: args.strict_fact_gate !== false,
      })
    }
    case 'cv_render_pdf': {
      const res = await renderYamlToPdfRemote({
        yaml: args.yaml,
        layout: args.layout,
        theme: args.theme,
        viewMode: args.view_mode,
        pageFormat: args.page_format,
        autoFitSinglePage: args.auto_fit_single_page !== false,
        targetPages: args.target_pages,
        designTokens: args.design_tokens,
        embedSource: args.embed_source !== false,
        jobDescription: args.job_description,
        outputPath: args.output_path,
        apiUrl: args.api_url,
      })
      const { buffer: _omit, ...meta } = res
      return meta
    }
    case 'cv_inspect_pdf': {
      return await inspectPdfRemote({
        pdfPath: args.pdf_path,
        pdfBase64: args.pdf_base64,
        jobDescription: args.job_description,
        pngOutDir: args.png_out_dir,
        apiUrl: args.api_url,
      })
    }
    case 'cv_visual_audit_pdf': {
      return await visualAuditPdfRemote({
        pdfPath: args.pdf_path,
        pdfBase64: args.pdf_base64,
        expectedName: args.expected_name,
        targetPages: args.target_pages,
        pngOutDir: args.png_out_dir,
        dpi: args.dpi,
        apiUrl: args.api_url,
      })
    }
    case 'cv_patch_resume': {
      return await patchResumeRemote({
        yaml: args.yaml,
        pdfPath: args.pdf_path,
        ops: args.ops,
        designTokens: args.design_tokens,
        jobDescription: args.job_description,
        masterVaultYaml: args.master_vault_yaml,
        strictFactGate: Boolean(args.strict_fact_gate),
        returnPdf: Boolean(args.return_pdf),
        outputPath: args.output_path,
        layout: args.layout,
        theme: args.theme,
        apiUrl: args.api_url,
      })
    }
    case 'cv_compare_presets': {
      return await comparePresetsRemote({
        yaml: args.yaml,
        presets: args.presets,
        theme: args.theme,
        pageFormat: args.page_format,
        jobDescription: args.job_description,
        contactSheetOutPath: args.contact_sheet_out_path,
        apiUrl: args.api_url,
      })
    }
    case 'doc_compile_pdf': {
      return await compileUniversalDocumentRemote({
        yaml: args.yaml,
        preset: args.preset,
        theme: args.theme,
        pageFormat: args.page_format,
        designTokens: args.design_tokens,
        outputPath: args.output_path,
        apiUrl: args.api_url,
      })
    }
    case 'cv_prepare_application_pack': {
      return await prepareApplicationPack({
        masterYaml: args.master_yaml,
        overlayYaml: args.overlay_yaml,
        jobDescription: args.job_description,
        company: args.company,
        role: args.role,
        jobUrl: args.job_url,
        recruiterEmail: args.recruiter_email,
        layout: args.layout,
        theme: args.theme,
        pageFormat: args.page_format,
        outDir: args.out_dir,
        renderPdf: args.render_pdf !== false,
        apiUrl: args.api_url,
      })
    }
    case 'cv_create_editor_link': {
      return {
        url: createEditorHandoffLink({
          yaml: args.yaml,
          layout: args.layout,
          theme: args.theme,
          jd: args.job_description,
        }),
      }
    }
    case 'cv_track_application': {
      return await trackApplication({
        action: args.action,
        crmPath: args.crm_path,
        record: args.record,
      })
    }
    default:
      throw new Error(`Tool desconhecida: ${name}`)
  }
}

function readResource(uri) {
  if (uri === 'cv://layouts') {
    return {
      uri,
      mimeType: 'application/json',
      text: JSON.stringify(
        [
          'harvard_classic',
          'jakes_tech',
          'swiss_editorial',
          'executive_board',
          'modern_duo_ats',
          'modular',
          'linear',
          'sidebar',
          'compact_split',
          'editorial_accent',
          'corporate_timeline',
          'warm_magazine',
          'hero_matrix',
          'dynamic_math',
          'canvas_livre',
        ],
        null,
        2
      ),
    }
  }
  if (uri === 'cv://themes') {
    return {
      uri,
      mimeType: 'application/json',
      text: JSON.stringify(
        ['slate_ink', 'executive', 'burgundy_ivy', 'forest_sage', 'creative', 'minimalist', 'white', 'terminal'],
        null,
        2
      ),
    }
  }
  if (uri === 'cv://documents/presets') {
    return {
      uri,
      mimeType: 'application/json',
      text: JSON.stringify(['executive_brief', 'tech_rfc', 'commercial_proposal'], null, 2),
    }
  }
  if (uri === 'cv://schemas/overlay') {
    return {
      uri,
      mimeType: 'text/yaml',
      text: `target:\n  company: "Empresa Alvo"\n  role: "Cargo Alvo"\n  layout: "linear"\n  theme: "executive"\n  page_format: "a4"\nbasics_override:\n  label: "Título Alinhado à Vaga"\n  summary: "Resumo executivo verdadeiro e focado na vaga."\nwork_selection:\n  - company: "Nome Exato no Master Vault"\n    highlight_indices: [0, 1, 2]\nskills_priority:\n  - "Categoria Mais Relevante"\ncoverLetter:\n  subject: "Candidatura: Cargo — Empresa Alvo"\n  salutation: "Prezada equipe da Empresa Alvo,"\n  paragraphs:\n    - "Parágrafo 1 conectando resultados reais do Vault à vaga."\n  closing: "Atenciosamente,"\n`,
    }
  }
  throw new Error(`Resource não encontrado: ${uri}`)
}

function sendJsonRpc(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n')
}

export async function handleRpcMessage(msg) {
  const { id, method, params } = msg
  if (method === 'notifications/initialized' || id === undefined) return

  try {
    if (method === 'initialize') {
      sendJsonRpc({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: params?.protocolVersion || '2024-11-05',
          serverInfo: SERVER_INFO,
          capabilities: {
            tools: {},
            resources: {},
            prompts: {},
          },
        },
      })
      return
    }

    if (method === 'ping') {
      sendJsonRpc({ jsonrpc: '2.0', id, result: {} })
      return
    }

    if (method === 'tools/list') {
      sendJsonRpc({ jsonrpc: '2.0', id, result: { tools: TOOLS } })
      return
    }

    if (method === 'tools/call') {
      const data = await handleToolCall(params?.name, params?.arguments || {})
      sendJsonRpc({
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
          isError: false,
        },
      })
      return
    }

    if (method === 'resources/list') {
      sendJsonRpc({ jsonrpc: '2.0', id, result: { resources: RESOURCES } })
      return
    }

    if (method === 'resources/read') {
      const res = readResource(params?.uri)
      sendJsonRpc({ jsonrpc: '2.0', id, result: { contents: [res] } })
      return
    }

    if (method === 'prompts/list') {
      sendJsonRpc({ jsonrpc: '2.0', id, result: { prompts: PROMPTS } })
      return
    }

    if (method === 'prompts/get') {
      const pName = params?.name
      const pArgs = params?.arguments || {}
      const text =
        pName === 'tailor-for-jd'
          ? `Crie um Per-Job Overlay YAML para ${pArgs.role || 'a vaga'} na ${pArgs.company || 'empresa alvo'} usando APENAS empresas, datas e métricas reais do Master Career Vault. Em seguida, chame cv_apply_job_overlay (strict_fact_gate=true), cv_ats_audit e cv_prepare_application_pack.`
          : 'Reescreva cada bullet fraco na fórmula Google/IBM X-Y-Z ("Atingiu [X], medido por [Y], fazendo [Z]") usando exclusivamente fatos verificados no Master Career Vault.'
      sendJsonRpc({
        jsonrpc: '2.0',
        id,
        result: {
          description: pName,
          messages: [{ role: 'user', content: { type: 'text', text } }],
        },
      })
      return
    }

    sendJsonRpc({
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    })
  } catch (err) {
    sendJsonRpc({
      jsonrpc: '2.0',
      id,
      error: { code: -32000, message: err?.message || String(err) },
    })
  }
}

export function startMcpStdioServer() {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity })
  rl.on('line', (line) => {
    const trimmed = line.trim()
    if (!trimmed) return
    try {
      const parsed = JSON.parse(trimmed)
      void handleRpcMessage(parsed)
    } catch (err) {
      sendJsonRpc({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: `Parse error: ${err.message}` },
      })
    }
  })
}

// Auto-start when invoked directly as binary
const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'))
if (isMain) {
  startMcpStdioServer()
}
