/**
 * pdfRenderer.mjs — Cliente One-Shot YAML → PDF + Deep-Link Handoff
 */

import fs from 'node:fs/promises'
import path from 'node:path'

const DEFAULT_API_URLS = [
  process.env.CV_MAKER_API_URL,
  'https://heisslab.com.br',
  'https://heiss-cv-engine.onrender.com',
].filter(Boolean)

/**
 * Gera link clicável #import=<base64url-json> para abrir o currículo tailored
 * diretamente no estúdio visual CV Maker (handoff Agente → Humano).
 */
export function createEditorHandoffLink({ yaml, layout = 'linear', theme = 'executive', jd = '', baseUrl = 'https://heisslab.com.br/cv-maker' }) {
  const payload = { yaml, layout, theme, ...(jd ? { jd } : {}) }
  const b64url = Buffer.from(JSON.stringify(payload), 'utf-8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')
  return `${baseUrl.replace(/\/$/, '')}#import=${b64url}`
}

/**
 * Chama POST /api/v1/cv/pdf (One-Shot YAML → PDF Vetorial Tagged) com failover automático.
 */
export async function renderYamlToPdfRemote({
  yaml,
  layout = 'jakes_tech',
  theme = 'slate_ink',
  viewMode = 'cv',
  pageFormat = 'a4',
  autoFitSinglePage = true,
  targetPages = undefined,
  backgroundPattern = 'none',
  designTokens = undefined,
  embedSource = true,
  jobDescription = '',
  filename = 'curriculo.pdf',
  outputPath = '',
  apiUrl = '',
  apiKey = process.env.CV_MAKER_API_KEY || '',
}) {
  const candidates = apiUrl ? [apiUrl.replace(/\/$/, '')] : DEFAULT_API_URLS.map((u) => u.replace(/\/$/, ''))
  let lastError = new Error('Nenhum servidor CV Maker PDF disponível.')

  for (const base of candidates) {
    try {
      const headers = { 'Content-Type': 'application/json' }
      if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`

      const res = await fetch(`${base}/api/v1/cv/pdf`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          yaml,
          layout,
          theme,
          view_mode: viewMode,
          page_format: pageFormat,
          auto_fit_single_page: autoFitSinglePage,
          target_pages: targetPages,
          background_pattern: backgroundPattern,
          design_tokens: designTokens,
          embed_source: embedSource,
          job_description: jobDescription || undefined,
          filename,
        }),
      })

      if (res.ok && (res.headers.get('content-type') || '').includes('application/pdf')) {
        const buffer = Buffer.from(await res.arrayBuffer())
        if (outputPath) {
          await fs.mkdir(path.dirname(path.resolve(outputPath)), { recursive: true })
          await fs.writeFile(outputPath, buffer)
        }
        return {
          ok: true,
          endpoint: `${base}/api/v1/cv/pdf`,
          outputPath: outputPath ? path.resolve(outputPath) : null,
          bytes: buffer.length,
          isPdfMagic: buffer.subarray(0, 5).toString('ascii') === '%PDF-',
          renderEngine: res.headers.get('x-cv-render-engine') || 'unknown',
          atsScore: Number(res.headers.get('x-cv-ats-score') || 0),
          visualScore: Number(res.headers.get('x-cv-visual-score') || 100),
          type3Fonts: Number(res.headers.get('x-cv-type3-fonts') || 0),
          smartEmbedded: res.headers.get('x-cv-smart-embedded') === 'true',
          fitScale: Number(res.headers.get('x-cv-fit-scale') || 1),
          pageCount: Number(res.headers.get('x-cv-page-count') || 1),
          fontsLoaded: Number(res.headers.get('x-cv-fonts-loaded') || 0),
          renderMs: Number(res.headers.get('x-cv-render-ms') || 0),
          buffer,
        }
      }

      const errText = await res.text().catch(() => '')
      lastError = new Error(`HTTP ${res.status} em ${base}/api/v1/cv/pdf: ${errText.slice(0, 200)}`)
      if (res.status === 422 || res.status === 429) throw lastError
    } catch (err) {
      lastError = err
      if (String(err?.message || '').includes('HTTP 422') || String(err?.message || '').includes('HTTP 429')) {
        throw err
      }
    }
  }

  throw lastError
}
