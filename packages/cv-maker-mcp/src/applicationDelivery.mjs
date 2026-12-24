/**
 * applicationDelivery.mjs — Empacotador de Candidatura (HITL) + Career CRM Local-First
 *
 * Prepara pacotes completos por vaga (CV.pdf, CoverLetter, screening_answers.json,
 * audit_report.json, handoff_url.txt, rascunho de e-mail RFC-2822 .eml e plano
 * HITL para Browser Co-Pilot com parada obrigatória antes do botão Enviar e CAPTCHAs).
 */

import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { auditResumeATS } from './atsEngine.mjs'
import { applyJobOverlay, loadYamlObject } from './vaultOverlay.mjs'
import { createEditorHandoffLink, renderYamlToPdfRemote } from './pdfRenderer.mjs'

function slugify(str) {
  return String(str || 'vaga')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50) || 'vaga'
}

function buildScreeningAnswers(cv) {
  const b = cv.basics || {}
  const profiles = Array.isArray(b.profiles) ? b.profiles : []
  const findProfile = (net) =>
    profiles.find((p) => String(p?.network || '').toLowerCase().includes(net))?.url || ''

  const work = Array.isArray(cv.work) ? cv.work : []
  const years = work
    .map((w) => Number(String(w?.startDate || '').slice(0, 4)))
    .filter((y) => y >= 1970 && y <= 2100)
  const minYear = years.length ? Math.min(...years) : null
  const estimatedYears = minYear ? Math.max(1, new Date().getFullYear() - minYear) : null

  const topSkills = (Array.isArray(cv.skills) ? cv.skills : [])
    .flatMap((s) => (Array.isArray(s?.keywords) ? s.keywords : []))
    .slice(0, 12)

  return {
    full_name: b.name || '',
    headline: b.label || '',
    email: b.email || '',
    phone: b.phone || '',
    city: b.location?.city || '',
    country: b.location?.countryCode || '',
    website: b.url || '',
    linkedin: findProfile('linkedin'),
    github: findProfile('github'),
    estimated_years_experience: estimatedYears,
    elevator_pitch: b.summary || '',
    top_skills: topSkills,
  }
}

function buildEmailDraftEml({ toEmail, candidateName, candidateEmail, subject, coverLetterText, pdfFilename }) {
  const lines = [
    `From: ${candidateName} <${candidateEmail || 'candidato@example.com'}>`,
    `To: ${toEmail || 'recrutamento@empresa-alvo.com'}`,
    `Subject: ${subject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    `X-CV-Maker-Attachment-Hint: ${pdfFilename}`,
    '',
    coverLetterText || `Olá,\n\nSegue em anexo meu currículo atualizado (${pdfFilename}) para a posição.\n\nAtenciosamente,\n${candidateName}`,
  ]
  return lines.join('\r\n')
}

export async function prepareApplicationPack({
  masterYaml,
  overlayYaml = '',
  jobDescription = '',
  company = 'Empresa',
  role = 'Posicao',
  jobUrl = '',
  recruiterEmail = '',
  layout = 'linear',
  theme = 'executive',
  pageFormat = 'a4',
  outDir = './applications',
  renderPdf = true,
  apiUrl = '',
  apiKey = '',
}) {
  let finalYaml = masterYaml
  let tailoredData = loadYamlObject(masterYaml, 'master_yaml')
  let factGate = { factGatePassed: true, unverifiedClaims: [], warnings: [], diffSummary: null }

  if (overlayYaml && overlayYaml.trim()) {
    const applied = applyJobOverlay(masterYaml, overlayYaml, { strictFactGate: true })
    if (applied.strictBlocked) {
      return {
        ok: false,
        blockedByFactGate: true,
        unverifiedClaims: applied.unverifiedClaims,
        warnings: applied.warnings,
      }
    }
    finalYaml = applied.tailoredYaml
    tailoredData = applied.tailoredData
    factGate = applied
  }

  const atsReport = auditResumeATS(tailoredData, jobDescription)
  const datePrefix = new Date().toISOString().slice(0, 10)
  const folderName = `${datePrefix}_${slugify(company)}_${slugify(role)}`
  const packDir = path.resolve(outDir, folderName)
  await fs.mkdir(packDir, { recursive: true })

  const candidateSlug = slugify(tailoredData.basics?.name || 'candidato')
  const pdfFilename = `CV_${candidateSlug}_${slugify(company)}.pdf`
  const pdfPath = path.join(packDir, pdfFilename)

  // Salva YAML, Overlay e Handoff Link
  await fs.writeFile(path.join(packDir, 'cv.yaml'), finalYaml, 'utf-8')
  if (overlayYaml) {
    await fs.writeFile(path.join(packDir, 'overlay.yaml'), overlayYaml, 'utf-8')
  }

  const handoffUrl = createEditorHandoffLink({ yaml: finalYaml, layout, theme, jd: jobDescription })
  await fs.writeFile(path.join(packDir, 'handoff_url.txt'), handoffUrl + '\n', 'utf-8')

  // Carta de apresentação em TXT + Rascunho .eml
  let coverLetterText = ''
  if (tailoredData.coverLetter) {
    const cl = tailoredData.coverLetter
    coverLetterText = [
      cl.subject ? `Assunto: ${cl.subject}` : '',
      cl.salutation || '',
      ...(Array.isArray(cl.paragraphs) ? cl.paragraphs : cl.body ? [cl.body] : []),
      cl.closing || 'Atenciosamente,',
      cl.signature || tailoredData.basics?.name || '',
    ].filter(Boolean).join('\n\n')
    await fs.writeFile(path.join(packDir, `CoverLetter_${candidateSlug}_${slugify(company)}.txt`), coverLetterText, 'utf-8')
  }

  const emlContent = buildEmailDraftEml({
    toEmail: recruiterEmail,
    candidateName: tailoredData.basics?.name || 'Candidato',
    candidateEmail: tailoredData.basics?.email || '',
    subject: tailoredData.coverLetter?.subject || `Candidatura: ${role} — ${tailoredData.basics?.name || ''}`,
    coverLetterText,
    pdfFilename,
  })
  await fs.writeFile(path.join(packDir, 'email_draft.eml'), emlContent, 'utf-8')

  const screeningAnswers = buildScreeningAnswers(tailoredData)
  await fs.writeFile(path.join(packDir, 'screening_answers.json'), JSON.stringify(screeningAnswers, null, 2), 'utf-8')

  // Renderização PDF vetorial (se habilitada)
  let pdfResult = null
  let pdfSha256 = null
  if (renderPdf) {
    try {
      const rendered = await renderYamlToPdfRemote({
        yaml: finalYaml,
        layout,
        theme,
        viewMode: tailoredData.coverLetter ? 'both' : 'cv',
        pageFormat,
        autoFitSinglePage: true,
        jobDescription,
        filename: pdfFilename,
        outputPath: pdfPath,
        apiUrl,
        apiKey,
      })
      pdfSha256 = crypto.createHash('sha256').update(rendered.buffer).digest('hex')
      pdfResult = {
        ok: true,
        path: rendered.outputPath,
        bytes: rendered.bytes,
        engine: rendered.renderEngine,
        renderMs: rendered.renderMs,
        sha256: pdfSha256,
      }
    } catch (err) {
      pdfResult = { ok: false, error: err?.message || String(err) }
    }
  }

  // Plano HITL para Browser Co-Pilot (ética anti-spam e anti-banimento)
  const hitlPlan = {
    mode: 'HUMAN_IN_THE_LOOP',
    company,
    role,
    job_url: jobUrl || null,
    resume_pdf_path: pdfResult?.ok ? pdfPath : null,
    screening_answers: screeningAnswers,
    guardrails: [
      'NEVER bypass CAPTCHA, reCAPTCHA, Cloudflare Turnstile or anti-bot gates.',
      'PAUSE before clicking the final Submit/Enviar Candidatura button for human review.',
      'Verify company name matches cover letter and screening answers before submit.',
    ],
  }
  await fs.writeFile(path.join(packDir, 'hitl_browser_plan.json'), JSON.stringify(hitlPlan, null, 2), 'utf-8')

  const auditSummary = {
    generatedAt: new Date().toISOString(),
    company,
    role,
    layout,
    theme,
    pageFormat,
    atsScore: atsReport.overallScore,
    atsGrade: atsReport.grade,
    matchedKeywords: atsReport.keywordAnalysis.matchedKeywords,
    missingKeywords: atsReport.keywordAnalysis.missingKeywords,
    factGatePassed: factGate.factGatePassed,
    warnings: factGate.warnings,
    pdf: pdfResult,
    handoffUrl,
  }
  await fs.writeFile(path.join(packDir, 'audit_report.json'), JSON.stringify(auditSummary, null, 2), 'utf-8')

  return {
    ok: true,
    packDir,
    files: {
      yaml: path.join(packDir, 'cv.yaml'),
      pdf: pdfResult?.ok ? pdfPath : null,
      emailDraft: path.join(packDir, 'email_draft.eml'),
      screeningAnswers: path.join(packDir, 'screening_answers.json'),
      hitlPlan: path.join(packDir, 'hitl_browser_plan.json'),
      auditReport: path.join(packDir, 'audit_report.json'),
    },
    atsScore: atsReport.overallScore,
    atsGrade: atsReport.grade,
    factGatePassed: factGate.factGatePassed,
    handoffUrl,
    pdf: pdfResult,
  }
}

/**
 * Career CRM Local-First (JSONL ledger): rastreia candidaturas e mede taxa de conversão por layout/versão.
 */
export async function trackApplication({ action = 'list', crmPath = './applications/applications-crm.jsonl', record = null }) {
  const resolved = path.resolve(crmPath)
  await fs.mkdir(path.dirname(resolved), { recursive: true })

  let entries = []
  try {
    const raw = await fs.readFile(resolved, 'utf-8')
    entries = raw
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => JSON.parse(l))
  } catch {
    entries = []
  }

  if (action === 'upsert') {
    if (!record || !record.company || !record.role) {
      throw new Error('record.company e record.role são obrigatórios para upsert no Career CRM.')
    }
    const id = record.id || `${slugify(record.company)}__${slugify(record.role)}`
    const now = new Date().toISOString()
    const idx = entries.findIndex((e) => e.id === id)
    const merged = {
      id,
      company: record.company,
      role: record.role,
      status: record.status || 'ready_to_review',
      atsScore: record.atsScore ?? null,
      layout: record.layout || 'linear',
      theme: record.theme || 'executive',
      channel: record.channel || 'hitl_browser',
      jobUrl: record.jobUrl || '',
      packDir: record.packDir || '',
      notes: record.notes || '',
      createdAt: idx >= 0 ? entries[idx].createdAt : now,
      updatedAt: now,
    }
    if (idx >= 0) entries[idx] = { ...entries[idx], ...merged }
    else entries.push(merged)
    await fs.writeFile(resolved, entries.map((e) => JSON.stringify(e)).join('\n') + '\n', 'utf-8')
    return { ok: true, crmPath: resolved, record: merged, total: entries.length }
  }

  if (action === 'metrics') {
    const byStatus = {}
    const byLayout = {}
    for (const e of entries) {
      byStatus[e.status] = (byStatus[e.status] || 0) + 1
      const l = e.layout || 'unknown'
      if (!byLayout[l]) byLayout[l] = { total: 0, interviews: 0, avgAts: 0, atsSum: 0, atsCount: 0 }
      byLayout[l].total++
      if (['interview', 'offer'].includes(e.status)) byLayout[l].interviews++
      if (typeof e.atsScore === 'number') {
        byLayout[l].atsSum += e.atsScore
        byLayout[l].atsCount++
      }
    }
    for (const l of Object.keys(byLayout)) {
      const m = byLayout[l]
      m.interviewRatePct = m.total ? Number(((m.interviews / m.total) * 100).toFixed(1)) : 0
      m.avgAts = m.atsCount ? Number((m.atsSum / m.atsCount).toFixed(1)) : null
      delete m.atsSum
      delete m.atsCount
    }
    return { ok: true, crmPath: resolved, totalApplications: entries.length, byStatus, byLayout }
  }

  return { ok: true, crmPath: resolved, total: entries.length, entries }
}
