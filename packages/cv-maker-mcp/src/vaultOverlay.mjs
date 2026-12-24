/**
 * vaultOverlay.mjs — Master Career Vault + Per-Job Overlay + Anti-Hallucination Fact Gate
 *
 * Em vez de reescrever currículos inteiros para cada vaga (onde datas, empresas e métricas
 * se degradam ou são inventadas), o agente aplica um Overlay declarativo sobre um único
 * `master-career.yaml` verificado e passa por um Diff Gate determinístico de 0 tokens.
 */

import yaml from 'js-yaml'
import { normalizeText } from './atsEngine.mjs'

/**
 * Carrega e valida YAML de currículo/vault/overlay.
 */
export function loadYamlObject(yamlStr, label = 'YAML') {
  if (!yamlStr || typeof yamlStr !== 'string') {
    throw new Error(`${label} vazio ou inválido.`)
  }
  const parsed = yaml.load(yamlStr)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`${label} deve ser um objeto mapeado na raiz.`)
  }
  return parsed
}

export function dumpYamlObject(obj) {
  return yaml.dump(obj, {
    indent: 2,
    lineWidth: 120,
    noRefs: true,
    quotingType: '"',
    forceQuotes: false,
  })
}

/**
 * Extrai todos os números / métricas significativas de um texto (ex: "45%", "120M", "28", "99.99%").
 */
function extractNumericClaims(text) {
  const matches = String(text || '').match(/\b\d+(?:[.,]\d+)?(?:\s*(?:%|k|m|mi|mil|b|ms|s|x))?/gi) || []
  return matches
    .map((m) => m.toLowerCase().replace(/\s+/g, ''))
    .filter((m) => !/^(?:19|20)\d{2}$/.test(m)) // ignora anos (validados separadamente em datas)
}

/**
 * Aplica um Per-Job Overlay declarativo sobre o Master Career Vault.
 *
 * Schema suportado de `overlay`:
 * ```yaml
 * target:
 *   company: "Stripe"
 *   role: "Staff Distributed Systems Engineer"
 *   layout: "linear"
 *   theme: "executive"
 *   page_format: "letter"
 * basics_override:
 *   label: "Staff Distributed Systems Engineer"
 *   summary: "Resumo direcionado à vaga..."
 *   customBadges: ["Distributed Systems", "Go", "Payments"]
 * work_selection:
 *   - company: "Enterprise Tech Solutions"   # seleciona pelo nome da empresa no Vault
 *     max_highlights: 3                      # opcional: limita quantidade
 *     highlight_indices: [0, 1]              # opcional: índices exatos do Vault
 *     highlights_override: [...]             # opcional: reescritas sujeitas ao Anti-Hallucination Gate!
 * skills_priority:
 *   - "Arquitetura & Microsserviços"
 *   - "Cloud & DevOps"
 * projects_selection: ["Universal AI Gateway"]
 * coverLetter:
 *   subject: "..."
 *   salutation: "..."
 *   paragraphs: [...]
 * ```
 */
export function applyJobOverlay(masterYaml, overlayYaml, options = { strictFactGate: true }) {
  const master = loadYamlObject(masterYaml, 'master_yaml')
  const overlay = loadYamlObject(overlayYaml, 'overlay_yaml')

  const tailored = structuredClone(master)

  // 1. Basics override (mantém contatos e identidade do Master)
  if (overlay.basics_override && typeof overlay.basics_override === 'object') {
    tailored.basics = {
      ...(tailored.basics || {}),
      ...overlay.basics_override,
    }
  }

  // 2. Seleção & ordenação de experiências (work_selection)
  if (Array.isArray(overlay.work_selection) && Array.isArray(master.work)) {
    const selectedWork = []
    for (const sel of overlay.work_selection) {
      const targetCompany = normalizeText(typeof sel === 'string' ? sel : sel.company || sel.name || '')
      const found = master.work.find((w) => {
        const wName = normalizeText(w?.name || w?.company || '')
        return wName && (wName === targetCompany || wName.includes(targetCompany) || targetCompany.includes(wName))
      })
      if (!found) {
        selectedWork.push({
          name: typeof sel === 'string' ? sel : sel.company || sel.name || 'UNKNOWN',
          position: sel.position || '',
          startDate: sel.startDate || '',
          highlights: sel.highlights_override || [],
          __unmatchedFromVault: true,
        })
        continue
      }

      const cloned = structuredClone(found)
      if (typeof sel === 'object') {
        if (sel.summary_override) cloned.summary = sel.summary_override
        if (Array.isArray(sel.highlight_indices) && Array.isArray(found.highlights)) {
          cloned.highlights = sel.highlight_indices
            .map((idx) => found.highlights[idx])
            .filter(Boolean)
        } else if (Array.isArray(sel.highlights_override)) {
          cloned.highlights = sel.highlights_override
        } else if (typeof sel.max_highlights === 'number' && Array.isArray(cloned.highlights)) {
          cloned.highlights = cloned.highlights.slice(0, sel.max_highlights)
        }
      }
      selectedWork.push(cloned)
    }
    tailored.work = selectedWork
  }

  // 3. Priorização de grupos de skills
  if (Array.isArray(overlay.skills_priority) && Array.isArray(tailored.skills)) {
    const order = overlay.skills_priority.map((s) => normalizeText(s))
    tailored.skills.sort((a, b) => {
      const ia = order.findIndex((p) => normalizeText(a?.name).includes(p))
      const ib = order.findIndex((p) => normalizeText(b?.name).includes(p))
      const ra = ia === -1 ? 999 : ia
      const rb = ib === -1 ? 999 : ib
      return ra - rb
    })
  }

  // 4. Seleção de projetos
  if (Array.isArray(overlay.projects_selection) && Array.isArray(master.projects)) {
    const wanted = overlay.projects_selection.map((p) => normalizeText(p))
    tailored.projects = master.projects.filter((proj) =>
      wanted.some((w) => normalizeText(proj?.name).includes(w))
    )
  }

  // 5. Injeção de Cover Letter
  if (overlay.coverLetter && typeof overlay.coverLetter === 'object') {
    tailored.coverLetter = overlay.coverLetter
  }

  // 6. Anti-Hallucination Fact Gate (determinístico, 0 tokens!)
  const factGate = verifyNoHallucinations(master, tailored, overlay.target?.company)

  // Limpa flags internas antes de serializar
  if (Array.isArray(tailored.work)) {
    for (const w of tailored.work) delete w.__unmatchedFromVault
  }

  const strict = options?.strictFactGate !== false
  return {
    tailoredYaml: dumpYamlObject(tailored),
    tailoredData: tailored,
    target: overlay.target || {},
    factGatePassed: factGate.passed,
    strictBlocked: strict && !factGate.passed,
    unverifiedClaims: factGate.unverifiedClaims,
    warnings: factGate.warnings,
    diffSummary: {
      masterWorkCount: Array.isArray(master.work) ? master.work.length : 0,
      tailoredWorkCount: Array.isArray(tailored.work) ? tailored.work.length : 0,
      masterProjectCount: Array.isArray(master.projects) ? master.projects.length : 0,
      tailoredProjectCount: Array.isArray(tailored.projects) ? tailored.projects.length : 0,
      hasCoverLetter: Boolean(tailored.coverLetter),
    },
  }
}

/**
 * Anti-Hallucination Fact Gate:
 * Garante que o currículo tailored NÃO introduza empresas, datas, instituições
 * ou métricas numéricas ausentes do Master Career Vault.
 */
export function verifyNoHallucinations(master, tailored, expectedTargetCompany = '') {
  const unverifiedClaims = []
  const warnings = []

  const masterWorkNames = new Set(
    (Array.isArray(master.work) ? master.work : []).map((w) => normalizeText(w?.name || w?.company || '')).filter(Boolean)
  )
  const masterDates = new Set()
  const masterNumbers = new Set()

  const collectMasterFacts = (obj) => {
    if (!obj || typeof obj !== 'object') return
    for (const [k, v] of Object.entries(obj)) {
      if (typeof v === 'string') {
        if (/date|inicio|fim/i.test(k)) masterDates.add(normalizeText(v))
        for (const n of extractNumericClaims(v)) masterNumbers.add(n)
      } else if (Array.isArray(v)) {
        for (const item of v) {
          if (typeof item === 'string') {
            for (const n of extractNumericClaims(item)) masterNumbers.add(n)
          } else {
            collectMasterFacts(item)
          }
        }
      } else if (typeof v === 'object') {
        collectMasterFacts(v)
      }
    }
  }
  collectMasterFacts(master)

  // A. Verifica empresas e datas em work[]
  for (const w of Array.isArray(tailored.work) ? tailored.work : []) {
    if (!w || typeof w !== 'object') continue
    const wName = normalizeText(w.name || w.company || '')
    if (w.__unmatchedFromVault || (wName && !masterWorkNames.has(wName))) {
      unverifiedClaims.push({
        type: 'UNVERIFIED_EMPLOYER',
        value: w.name || w.company,
        message: `Empresa "${w.name || w.company}" não existe no Master Career Vault.`,
      })
    }
    for (const dateKey of ['startDate', 'endDate']) {
      if (w[dateKey]) {
        const dNorm = normalizeText(w[dateKey])
        if (dNorm && !['atual', 'presente', 'current', 'present'].includes(dNorm) && !masterDates.has(dNorm)) {
          unverifiedClaims.push({
            type: 'UNVERIFIED_DATE',
            value: `${w.name}.${dateKey}=${w[dateKey]}`,
            message: `Data "${w[dateKey]}" em "${w.name}" diverge do Master Career Vault.`,
          })
        }
      }
    }
    // B. Verifica números/métricas nos highlights
    for (const h of Array.isArray(w.highlights) ? w.highlights : []) {
      const nums = extractNumericClaims(h)
      for (const n of nums) {
        if (!masterNumbers.has(n)) {
          unverifiedClaims.push({
            type: 'UNVERIFIED_METRIC',
            value: n,
            context: String(h).slice(0, 120),
            message: `Métrica numérica "${n}" não consta no Master Career Vault (possível alucinação).`,
          })
        }
      }
    }
  }

  // C. Verifica instituições em education[]
  const masterInsts = new Set(
    (Array.isArray(master.education) ? master.education : []).map((e) => normalizeText(e?.institution || '')).filter(Boolean)
  )
  for (const e of Array.isArray(tailored.education) ? tailored.education : []) {
    const instNorm = normalizeText(e?.institution || '')
    if (instNorm && !masterInsts.has(instNorm)) {
      unverifiedClaims.push({
        type: 'UNVERIFIED_EDUCATION',
        value: e.institution,
        message: `Instituição "${e.institution}" não existe no Master Career Vault.`,
      })
    }
  }

  // D. Company-Name Consistency Check na Cover Letter
  if (expectedTargetCompany && tailored.coverLetter) {
    const clText = normalizeText(
      [
        tailored.coverLetter.subject,
        tailored.coverLetter.salutation,
        ...(Array.isArray(tailored.coverLetter.paragraphs) ? tailored.coverLetter.paragraphs : []),
        tailored.coverLetter.recipient?.company,
      ].join(' ')
    )
    if (!clText.includes(normalizeText(expectedTargetCompany))) {
      warnings.push(
        `Cover Letter não menciona a empresa-alvo "${expectedTargetCompany}". Revise antes do envio para evitar carta trocada.`
      )
    }
  }

  return {
    passed: unverifiedClaims.length === 0,
    unverifiedClaims,
    warnings,
  }
}
