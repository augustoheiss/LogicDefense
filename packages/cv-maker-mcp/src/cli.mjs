#!/usr/bin/env node
/**
 * cli.mjs — CLI Universal do CV Maker 3.0 (`npx @heisslab/cv-maker`)
 *
 * Comandos:
 *   validate <cv.yaml>
 *   ats <cv.yaml> [--jd vaga.txt] [--min-score 75] [--json]
 *   overlay --master master.yaml --overlay job.overlay.yaml [--out tailored.yaml] [--no-strict]
 *   render <cv.yaml> [--layout linear] [--theme executive] [--format a4] [--out cv.pdf] [--api-url ...]
 *   pack --master master.yaml [--overlay job.overlay.yaml] --company X --role Y [--jd vaga.txt] [--out-dir ./applications] [--no-pdf]
 *   link <cv.yaml> [--layout linear] [--theme executive]
 *   track --action <upsert|list|metrics> [--crm ./applications/applications-crm.jsonl] [--company X --role Y --status applied]
 *   mcp   (inicia servidor MCP JSON-RPC 2.0 sobre stdio)
 */

import fs from 'node:fs/promises'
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
import { startMcpStdioServer } from './mcpServer.mjs'

function parseArgs(argv) {
  const positional = []
  const flags = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a.startsWith('--')) {
      const key = a.slice(2)
      const next = argv[i + 1]
      if (!next || next.startsWith('--')) {
        flags[key] = true
      } else {
        flags[key] = next
        i++
      }
    } else {
      positional.push(a)
    }
  }
  return { positional, flags }
}

async function readIfFile(pathOrText) {
  if (!pathOrText) return ''
  try {
    return await fs.readFile(pathOrText, 'utf-8')
  } catch {
    return pathOrText
  }
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2)
  const { positional, flags } = parseArgs(rest)

  if (!cmd || cmd === '--help' || cmd === '-h' || cmd === 'help') {
    console.log(`CV Maker 4.0 CLI (@heisslab/cv-maker-mcp v4.0.0)

Uso:
  cv-maker validate <cv.yaml>
  cv-maker ats <cv.yaml> [--jd vaga.txt] [--min-score 75] [--json]
  cv-maker overlay --master <master.yaml> --overlay <overlay.yaml> [--out <out.yaml>]
  cv-maker render <cv.yaml> --out <cv.pdf> [--layout jakes_tech] [--theme slate_ink] [--format a4] [--api-url ...]
  cv-maker inspect <arquivo.pdf> [--out-yaml extracted.yaml] [--png-dir ./preview] [--api-url ...]
  cv-maker visual-audit <arquivo.pdf> [--name "Nome"] [--target-pages 1] [--png-dir ./preview] [--api-url ...]
  cv-maker patch <cv.yaml|smart.pdf> --ops '<json-array>' [--out patched.pdf] [--strict] [--api-url ...]
  cv-maker compare <cv.yaml> [--presets jakes_tech,harvard_classic,swiss_editorial,executive_board] [--out-png contact.png] [--api-url ...]
  cv-maker doc <documento.yaml> --preset <executive_brief|tech_rfc|commercial_proposal> --out <doc.pdf> [--theme slate_ink] [--api-url ...]
  cv-maker pack --master <master.yaml> [--overlay <job.yaml>] --company <Nome> --role <Cargo> [--jd <vaga.txt>] [--out-dir ./applications] [--no-pdf]
  cv-maker link <cv.yaml> [--layout jakes_tech] [--theme slate_ink]
  cv-maker track --action <list|upsert|metrics> [--crm ./applications/applications-crm.jsonl]
  cv-maker mcp`)
    return
  }

  if (cmd === 'mcp') {
    startMcpStdioServer()
    return
  }

  if (cmd === 'validate') {
    const raw = await fs.readFile(positional[0], 'utf-8')
    const obj = loadYamlObject(raw, positional[0])
    console.log(JSON.stringify({ valid: true, name: obj.basics?.name || null, workCount: obj.work?.length || 0 }, null, 2))
    return
  }

  if (cmd === 'ats') {
    const raw = await fs.readFile(positional[0], 'utf-8')
    const obj = loadYamlObject(raw, positional[0])
    const jd = flags.jd ? await readIfFile(flags.jd) : ''
    const report = auditResumeATS(obj, jd)
    if (flags.json) {
      console.log(JSON.stringify(report, null, 2))
    } else {
      console.log(`ATS Score: ${report.overallScore}/100 (Grade ${report.grade}) em ${report.latencyMs}ms`)
      console.log(`Matched (${report.keywordAnalysis.matchedKeywords.length}): ${report.keywordAnalysis.matchedKeywords.join(', ')}`)
      console.log(`Missing (${report.keywordAnalysis.missingKeywords.length}): ${report.keywordAnalysis.missingKeywords.join(', ')}`)
    }
    const minScore = Number(flags['min-score'] || 0)
    if (minScore > 0 && report.overallScore < minScore) {
      process.exitCode = 2
    }
    return
  }

  if (cmd === 'overlay') {
    const masterYaml = await fs.readFile(flags.master, 'utf-8')
    const overlayYaml = await fs.readFile(flags.overlay, 'utf-8')
    const res = applyJobOverlay(masterYaml, overlayYaml, { strictFactGate: !flags['no-strict'] })
    if (res.strictBlocked) {
      console.error(JSON.stringify({ ok: false, blockedByFactGate: true, unverifiedClaims: res.unverifiedClaims }, null, 2))
      process.exitCode = 1
      return
    }
    if (flags.out) {
      await fs.writeFile(flags.out, res.tailoredYaml, 'utf-8')
    }
    console.log(JSON.stringify({ ok: true, factGatePassed: res.factGatePassed, warnings: res.warnings, diffSummary: res.diffSummary, out: flags.out || null }, null, 2))
    return
  }

  if (cmd === 'render') {
    const raw = await fs.readFile(positional[0], 'utf-8')
    const jd = flags.jd ? await readIfFile(flags.jd) : ''
    const res = await renderYamlToPdfRemote({
      yaml: raw,
      layout: flags.layout || 'jakes_tech',
      theme: flags.theme || 'slate_ink',
      viewMode: flags['view-mode'] || 'cv',
      pageFormat: flags.format || 'a4',
      autoFitSinglePage: !flags['no-auto-fit'],
      jobDescription: jd,
      outputPath: flags.out || 'curriculo.pdf',
      apiUrl: flags['api-url'] || '',
    })
    const { buffer: _omit, ...meta } = res
    console.log(JSON.stringify(meta, null, 2))
    return
  }

  if (cmd === 'inspect') {
    const res = await inspectPdfRemote({
      pdfPath: positional[0],
      jobDescription: flags.jd ? await readIfFile(flags.jd) : '',
      pngOutDir: flags['png-dir'] || '',
      apiUrl: flags['api-url'] || '',
    })
    if (flags['out-yaml'] && res.yaml) {
      await fs.writeFile(flags['out-yaml'], res.yaml, 'utf-8')
    }
    console.log(JSON.stringify(res, null, 2))
    return
  }

  if (cmd === 'visual-audit') {
    const res = await visualAuditPdfRemote({
      pdfPath: positional[0],
      expectedName: flags.name || '',
      targetPages: flags['target-pages'] ? Number(flags['target-pages']) : undefined,
      pngOutDir: flags['png-dir'] || '',
      apiUrl: flags['api-url'] || '',
    })
    console.log(JSON.stringify(res, null, 2))
    return
  }

  if (cmd === 'patch') {
    const targetPath = positional[0]
    const isPdf = targetPath.toLowerCase().endsWith('.pdf')
    const ops = JSON.parse(flags.ops || '[]')
    const res = await patchResumeRemote({
      yaml: isPdf ? '' : await fs.readFile(targetPath, 'utf-8'),
      pdfPath: isPdf ? targetPath : '',
      ops,
      strictFactGate: Boolean(flags.strict),
      returnPdf: Boolean(flags.out && flags.out.toLowerCase().endsWith('.pdf')),
      outputPath: flags.out && flags.out.toLowerCase().endsWith('.pdf') ? flags.out : '',
      layout: flags.layout || undefined,
      theme: flags.theme || undefined,
      apiUrl: flags['api-url'] || '',
    })
    if (flags.out && !flags.out.toLowerCase().endsWith('.pdf') && res.updatedYaml) {
      await fs.writeFile(flags.out, res.updatedYaml, 'utf-8')
    }
    console.log(JSON.stringify(res, null, 2))
    return
  }

  if (cmd === 'compare') {
    const raw = await fs.readFile(positional[0], 'utf-8')
    const presets = flags.presets ? String(flags.presets).split(',').map((s) => s.trim()).filter(Boolean) : undefined
    const res = await comparePresetsRemote({
      yaml: raw,
      presets,
      theme: flags.theme || 'slate_ink',
      pageFormat: flags.format || 'a4',
      jobDescription: flags.jd ? await readIfFile(flags.jd) : '',
      contactSheetOutPath: flags['out-png'] || '',
      apiUrl: flags['api-url'] || '',
    })
    console.log(JSON.stringify(res, null, 2))
    return
  }

  if (cmd === 'doc') {
    const raw = await fs.readFile(positional[0], 'utf-8')
    const res = await compileUniversalDocumentRemote({
      yaml: raw,
      preset: flags.preset || 'executive_brief',
      theme: flags.theme || 'slate_ink',
      pageFormat: flags.format || 'a4',
      outputPath: flags.out || 'documento.pdf',
      apiUrl: flags['api-url'] || '',
    })
    console.log(JSON.stringify(res, null, 2))
    return
  }

  if (cmd === 'pack') {
    const masterYaml = await fs.readFile(flags.master, 'utf-8')
    const overlayYaml = flags.overlay ? await fs.readFile(flags.overlay, 'utf-8') : ''
    const jd = flags.jd ? await readIfFile(flags.jd) : ''
    const res = await prepareApplicationPack({
      masterYaml,
      overlayYaml,
      jobDescription: jd,
      company: flags.company || 'Empresa',
      role: flags.role || 'Posicao',
      jobUrl: flags['job-url'] || '',
      recruiterEmail: flags['recruiter-email'] || '',
      layout: flags.layout || 'linear',
      theme: flags.theme || 'executive',
      pageFormat: flags.format || 'a4',
      outDir: flags['out-dir'] || './applications',
      renderPdf: !flags['no-pdf'],
      apiUrl: flags['api-url'] || '',
    })
    console.log(JSON.stringify(res, null, 2))
    if (!res.ok) process.exitCode = 1
    return
  }

  if (cmd === 'link') {
    const raw = await fs.readFile(positional[0], 'utf-8')
    const url = createEditorHandoffLink({
      yaml: raw,
      layout: flags.layout || 'linear',
      theme: flags.theme || 'executive',
    })
    console.log(url)
    return
  }

  if (cmd === 'track') {
    const res = await trackApplication({
      action: flags.action || 'list',
      crmPath: flags.crm || './applications/applications-crm.jsonl',
      record: flags.action === 'upsert'
        ? {
            company: flags.company,
            role: flags.role,
            status: flags.status || 'ready_to_review',
            atsScore: flags['ats-score'] ? Number(flags['ats-score']) : null,
            layout: flags.layout || 'linear',
            theme: flags.theme || 'executive',
          }
        : null,
    })
    console.log(JSON.stringify(res, null, 2))
    return
  }

  console.error(`Comando desconhecido: ${cmd}`)
  process.exitCode = 1
}

main().catch((err) => {
  console.error(err?.message || String(err))
  process.exitCode = 1
})
