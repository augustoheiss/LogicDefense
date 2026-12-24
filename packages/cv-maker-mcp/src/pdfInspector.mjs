/**
 * pdfInspector.mjs — Clientes v4 para Smart Hybrid PDF, Visual Quality Linter,
 * Patch Cirurgico Semantico, Contact Sheet A/B e Motor Universal de Documentos.
 */

import fs from 'node:fs/promises'
import path from 'node:path'

const DEFAULT_API_URLS = [
  process.env.CV_MAKER_API_URL,
  'https://heisslab.com.br',
  'https://heiss-cv-engine.onrender.com',
].filter(Boolean)

function resolveCandidates(apiUrl) {
  return apiUrl ? [apiUrl.replace(/\/$/, '')] : DEFAULT_API_URLS.map((u) => u.replace(/\/$/, ''))
}

async function postJsonWithFailover(endpointPath, body, { apiUrl = '', apiKey = process.env.CV_MAKER_API_KEY || '' } = {}) {
  const candidates = resolveCandidates(apiUrl)
  let lastError = new Error(`Nenhum servidor disponível para ${endpointPath}.`)
  for (const base of candidates) {
    try {
      const headers = { 'Content-Type': 'application/json' }
      if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`
      const res = await fetch(`${base}${endpointPath}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      })
      if (res.ok) {
        const ct = res.headers.get('content-type') || ''
        if (ct.includes('application/pdf')) {
          return { ok: true, isPdf: true, headers: res.headers, buffer: Buffer.from(await res.arrayBuffer()), endpoint: `${base}${endpointPath}` }
        }
        return { ok: true, isPdf: false, headers: res.headers, data: await res.json(), endpoint: `${base}${endpointPath}` }
      }
      const txt = await res.text().catch(() => '')
      lastError = new Error(`HTTP ${res.status} em ${base}${endpointPath}: ${txt.slice(0, 240)}`)
      if (res.status === 400 || res.status === 413 || res.status === 422 || res.status === 429) throw lastError
    } catch (err) {
      lastError = err
      if (/HTTP (400|413|422|429)/.test(String(err?.message || ''))) throw err
    }
  }
  throw lastError
}

async function savePngsIfRequested(pngsBase64, outDir, prefix = 'page') {
  if (!outDir || !Array.isArray(pngsBase64) || pngsBase64.length === 0) return []
  const resolvedDir = path.resolve(outDir)
  await fs.mkdir(resolvedDir, { recursive: true })
  const saved = []
  for (let i = 0; i < pngsBase64.length; i++) {
    const filePath = path.join(resolvedDir, `${prefix}_p${i + 1}.png`)
    await fs.writeFile(filePath, Buffer.from(pngsBase64[i], 'base64'))
    saved.push(filePath)
  }
  return saved
}

export async function inspectPdfRemote({
  pdfPath = '',
  pdfBase64 = '',
  jobDescription = '',
  includePngs = false,
  pngOutDir = '',
  apiUrl = '',
}) {
  const b64 = pdfBase64 || (await fs.readFile(pdfPath)).toString('base64')
  const res = await postJsonWithFailover(
    '/api/v1/cv/pdf/inspect',
    {
      pdf_base64: b64,
      job_description: jobDescription || undefined,
      include_pngs: includePngs || Boolean(pngOutDir),
    },
    { apiUrl }
  )
  const data = res.data
  if (pngOutDir && data.visualAudit?.pagesPngBase64) {
    const saved = await savePngsIfRequested(data.visualAudit.pagesPngBase64, pngOutDir, 'inspect')
    data.visualAudit.savedPngPaths = saved
    delete data.visualAudit.pagesPngBase64
  }
  return data
}

export async function visualAuditPdfRemote({
  pdfPath = '',
  pdfBase64 = '',
  expectedName = '',
  targetPages = undefined,
  includePngs = true,
  dpi = 120,
  pngOutDir = '',
  apiUrl = '',
}) {
  const b64 = pdfBase64 || (await fs.readFile(pdfPath)).toString('base64')
  const res = await postJsonWithFailover(
    '/api/v1/cv/pdf/audit-visual',
    {
      pdf_base64: b64,
      expected_name: expectedName || undefined,
      target_pages: targetPages || undefined,
      include_pngs: includePngs || Boolean(pngOutDir),
      dpi,
    },
    { apiUrl }
  )
  const data = res.data
  if (pngOutDir && data.pagesPngBase64) {
    const saved = await savePngsIfRequested(data.pagesPngBase64, pngOutDir, 'audit')
    data.savedPngPaths = saved
    delete data.pagesPngBase64
  }
  return data
}

export async function patchResumeRemote({
  yaml = '',
  pdfPath = '',
  pdfBase64 = '',
  ops = [],
  designTokens = undefined,
  jobDescription = '',
  masterVaultYaml = '',
  strictFactGate = false,
  returnPdf = false,
  outputPath = '',
  layout = undefined,
  theme = undefined,
  pageFormat = 'a4',
  apiUrl = '',
}) {
  const resolvedPdfB64 = !yaml && (pdfBase64 || pdfPath) ? (pdfBase64 || (await fs.readFile(pdfPath)).toString('base64')) : undefined
  const res = await postJsonWithFailover(
    '/api/v1/cv/patch',
    {
      yaml: yaml || undefined,
      pdf_base64: resolvedPdfB64,
      ops,
      design_tokens: designTokens,
      job_description: jobDescription || undefined,
      master_vault_yaml: masterVaultYaml || undefined,
      strict_fact_gate: strictFactGate,
      return_pdf: returnPdf || Boolean(outputPath),
      layout,
      theme,
      page_format: pageFormat,
    },
    { apiUrl }
  )
  const data = res.data
  if (outputPath && data.pdfBase64) {
    const resolved = path.resolve(outputPath)
    await fs.mkdir(path.dirname(resolved), { recursive: true })
    await fs.writeFile(resolved, Buffer.from(data.pdfBase64, 'base64'))
    data.savedPdfPath = resolved
    delete data.pdfBase64
  }
  return data
}

export async function comparePresetsRemote({
  yaml,
  presets = ['jakes_tech', 'harvard_classic', 'swiss_editorial', 'executive_board'],
  theme = 'slate_ink',
  pageFormat = 'a4',
  jobDescription = '',
  contactSheetOutPath = '',
  apiUrl = '',
}) {
  const res = await postJsonWithFailover(
    '/api/v1/cv/pdf/compare',
    {
      yaml,
      presets: presets.slice(0, 4),
      theme,
      page_format: pageFormat,
      job_description: jobDescription || undefined,
      include_contact_sheet_png: true,
    },
    { apiUrl }
  )
  const data = res.data
  if (contactSheetOutPath && data.contactSheetPngBase64) {
    const resolved = path.resolve(contactSheetOutPath)
    await fs.mkdir(path.dirname(resolved), { recursive: true })
    await fs.writeFile(resolved, Buffer.from(data.contactSheetPngBase64, 'base64'))
    data.contactSheetPath = resolved
    delete data.contactSheetPngBase64
  }
  return data
}

export async function compileUniversalDocumentRemote({
  yaml,
  preset = 'executive_brief',
  theme = 'slate_ink',
  pageFormat = 'a4',
  designTokens = undefined,
  embedSource = true,
  outputPath = '',
  filename = 'documento.pdf',
  apiUrl = '',
}) {
  const res = await postJsonWithFailover(
    '/api/v1/documents/pdf',
    {
      yaml,
      preset,
      theme,
      page_format: pageFormat,
      design_tokens: designTokens,
      embed_source: embedSource,
      return_format: 'pdf',
      filename,
    },
    { apiUrl }
  )
  if (outputPath && res.buffer) {
    const resolved = path.resolve(outputPath)
    await fs.mkdir(path.dirname(resolved), { recursive: true })
    await fs.writeFile(resolved, res.buffer)
  }
  return {
    ok: true,
    endpoint: res.endpoint,
    outputPath: outputPath ? path.resolve(outputPath) : null,
    bytes: res.buffer.length,
    renderEngine: res.headers.get('x-cv-render-engine') || 'unknown',
    pageCount: Number(res.headers.get('x-cv-page-count') || 1),
    visualScore: Number(res.headers.get('x-cv-visual-score') || 100),
    type3Fonts: Number(res.headers.get('x-cv-type3-fonts') || 0),
    smartEmbedded: res.headers.get('x-cv-smart-embedded') === 'true',
    renderMs: Number(res.headers.get('x-cv-render-ms') || 0),
  }
}
