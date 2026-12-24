/**
 * atsEngine.mjs — Motor ATS Determinístico (< 1ms, 0 Tokens LLM)
 * Espelho canônico de `src/tools/cv-maker/engine/AtsEngine.ts` para MCP Server e CLI.
 */

const STOPWORDS = new Set([
  'de', 'a', 'o', 'as', 'os', 'em', 'um', 'uma', 'para', 'com', 'nao', 'no', 'se', 'na', 'por',
  'mais', 'dos', 'como', 'mas', 'foi', 'ao', 'das', 'tem', 'seu', 'sua', 'ou', 'ser', 'quando',
  'muito', 'nos', 'ja', 'esta', 'eu', 'tambem', 'so', 'pelo', 'pela', 'ate', 'isso', 'entre',
  'depois', 'sem', 'mesmo', 'aos', 'ter', 'seus', 'nas', 'esse', 'estao', 'voce', 'essa', 'suas',
  'meu', 'minha', 'pelos', 'sobre', 'durante', 'responsavel', 'atuando', 'trabalhando', 'atraves',
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'was', 'were', 'have', 'has', 'had',
  'will', 'can', 'all', 'any', 'not', 'only', 'our', 'your', 'their', 'into', 'about', 'using',
  'responsible', 'working', 'experience', 'including', 'role', 'team',
])

const ACTION_VERBS = new Set([
  'arquitetou', 'arquitetei', 'desenvolveu', 'desenvolvi', 'liderou', 'liderei',
  'implementou', 'implementei', 'otimizou', 'otimizei', 'reduziu', 'reduzi',
  'aumentou', 'aumentei', 'automatizou', 'automatizei', 'migrou', 'migrei',
  'entregou', 'entreguei', 'projetou', 'projetei', 'gerenciou', 'gerenciei',
  'coordenou', 'coordenei', 'construiu', 'construi', 'estruturou', 'estruturei',
  'escalou', 'escalei', 'padronizou', 'padronizei', 'reestruturou', 'reestruturei',
  'acelerou', 'acelerei', 'consolidou', 'consolidei', 'orquestrou', 'orquestrei',
  'solucionou', 'solucionei', 'transformou', 'transformei', 'conduziu', 'conduzi',
  'eliminou', 'eliminei', 'mitigou', 'mitiguei', 'implantou', 'implantei',
  'publicou', 'publiquei', 'mentorou', 'mentorei', 'treinou', 'treinei',
  'auditou', 'auditei', 'desenhou', 'desenhei', 'refatorou', 'refatorei',
  'configurou', 'configurei', 'unificou', 'unifiquei', 'criou', 'criei', 'lancou', 'lancei',
  'architected', 'developed', 'led', 'implemented', 'optimized', 'reduced', 'increased',
  'automated', 'migrated', 'delivered', 'designed', 'managed', 'coordinated', 'built',
  'structured', 'scaled', 'standardized', 'restructured', 'accelerated', 'consolidated',
  'orchestrated', 'solved', 'transformed', 'spearheaded', 'expanded', 'modernized',
  'eliminated', 'mitigated', 'exceeded', 'deployed', 'published', 'trained', 'mentored',
  'audited', 'refactored', 'configured', 'engineered', 'authored', 'established', 'unified',
])

const CANONICAL_TECH = [
  'react', 'next.js', 'vue', 'vue.js', 'angular', 'typescript', 'javascript', 'html5', 'css3',
  'tailwind css', 'tailwind', 'vite', 'redux', 'zustand', 'graphql', 'rest api', 'websocket',
  'playwright', 'cypress', 'jest', 'node.js', 'python', 'fastapi', 'django', 'flask', 'java',
  'spring boot', 'go', 'golang', 'c#', '.net', 'ruby', 'php', 'laravel', 'rust', 'elixir',
  'microservices', 'grpc', 'kafka', 'rabbitmq', 'redis', 'celery', 'aws', 'azure', 'google cloud',
  'gcp', 'docker', 'kubernetes', 'terraform', 'ansible', 'ci/cd', 'github actions', 'helm',
  'prometheus', 'grafana', 'linux', 'nginx', 'cloudflare', 'serverless', 'postgresql', 'postgres',
  'mysql', 'mongodb', 'elasticsearch', 'sqlite', 'supabase', 'firebase', 'prisma', 'sqlalchemy',
  'machine learning', 'deep learning', 'pytorch', 'tensorflow', 'pandas', 'numpy', 'llm', 'rag',
  'langchain', 'openai', 'gemini', 'nlp', 'apache spark', 'airflow', 'dbt', 'snowflake', 'bigquery',
  'oauth2', 'oidc', 'jwt', 'zero trust', 'owasp', 'lgpd', 'gdpr', 'clean architecture', 'ddd', 'tdd',
  'scrum', 'kanban', 'agile', 'devsecops', 'system design',
]

const METRIC_PATTERNS = [
  /\b\d+(?:[.,]\d+)?\s*%/i,
  /(?:R\$|\$|€|£)\s*\d+(?:[.,]\d+)?(?:\s*(?:k|m|mil|milhoes|mi|bilhoes|b))?/i,
  /\b\d+(?:[.,]\d+)?\s*(?:usuarios|clientes|microsservicos|servicos|devs|membros|engenheiros|projetos|deploys|endpoints|requisicoes|rps|tps|transacoes|qps|ms|segundos|minutos|horas|dias|meses|anos|gb|tb|mb|x|vezes)\b/i,
  /\b\d+(?:[.,]\d+)?\s*(?:k|m|mi)\b/i,
  /\b(?:dobrou|triplicou|quadruplicou|reduziu pela metade|zerou)\b/i,
  /\b\d{2,}\b/,
]

export function normalizeText(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function matchesWholeTerm(normText, term) {
  const nt = normalizeText(term).trim()
  if (!nt) return false
  const re = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(nt)}(?:$|[^a-z0-9])`, 'i')
  return re.test(normText)
}

export function tokenizeText(text) {
  return normalizeText(text)
    .replace(/[^a-z0-9+#./\s-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^[-.,;/]+|[.,;:/-]+$/g, ''))
    .filter((t) => t.length > 1)
}

export function auditResumeATS(cv, jobDescription = '') {
  const t0 = performance.now()
  if (!cv || typeof cv !== 'object') {
    throw new Error('Currículo inválido para auditoria ATS.')
  }

  const parts = []
  const basics = cv.basics || {}
  for (const k of ['name', 'label', 'summary']) {
    if (basics[k]) parts.push(String(basics[k]))
  }
  if (Array.isArray(basics.customBadges)) parts.push(basics.customBadges.join(' '))

  const work = Array.isArray(cv.work) ? cv.work : []
  for (const w of work) {
    if (!w || typeof w !== 'object') continue
    for (const k of ['name', 'company', 'position', 'summary']) {
      if (w[k]) parts.push(String(w[k]))
    }
    if (Array.isArray(w.highlights)) parts.push(w.highlights.join(' '))
  }

  const skills = Array.isArray(cv.skills) ? cv.skills : []
  for (const s of skills) {
    if (!s || typeof s !== 'object') continue
    if (s.name) parts.push(String(s.name))
    if (Array.isArray(s.keywords)) parts.push(s.keywords.join(' '))
  }

  for (const sec of ['projects', 'education', 'certificates']) {
    const arr = Array.isArray(cv[sec]) ? cv[sec] : []
    for (const item of arr) {
      if (!item || typeof item !== 'object') continue
      for (const v of Object.values(item)) {
        if (typeof v === 'string') parts.push(v)
        else if (Array.isArray(v)) parts.push(v.join(' '))
      }
    }
  }

  const fullText = parts.join(' ')
  const normCv = normalizeText(fullText)
  const cvTokenSet = new Set(tokenizeText(fullText).filter((t) => !STOPWORDS.has(t) && t.length > 2))
  const preloadedTechFound = CANONICAL_TECH.filter((tech) => matchesWholeTerm(normCv, tech))

  // 1. Keywords (40%)
  let matchedKeywords = []
  let missingKeywords = []
  let allJdKeywords = []
  let keywordsScore = 0

  if (!jobDescription || jobDescription.trim().length < 20) {
    matchedKeywords = preloadedTechFound.slice(0, 15)
    keywordsScore = Math.min(100, Math.round((preloadedTechFound.length / 12) * 100))
  } else {
    const jdTokens = tokenizeText(jobDescription).filter((t) => !STOPWORDS.has(t) && t.length > 2)
    const freq = new Map()
    for (const t of jdTokens) freq.set(t, (freq.get(t) || 0) + 1)
    const seen = new Set()
    const candidates = []
    for (const t of jdTokens) {
      if (seen.has(t)) continue
      seen.add(t)
      const isTech = CANONICAL_TECH.some((k) => k === t || matchesWholeTerm(k, t))
      if (isTech || (freq.get(t) || 0) >= 2 || t.length >= 4) candidates.push(t)
    }
    allJdKeywords = candidates.slice(0, 30)
    for (const kw of allJdKeywords) {
      if (matchesWholeTerm(normCv, kw) || cvTokenSet.has(kw)) matchedKeywords.push(kw)
      else missingKeywords.push(kw)
    }
    keywordsScore = allJdKeywords.length > 0 ? Math.min(100, Math.round((matchedKeywords.length / allJdKeywords.length) * 100)) : 100
  }

  // 2. X-Y-Z Bullets (30%)
  const bulletAnalyses = []
  let bulletSum = 0
  work.forEach((w, wi) => {
    if (!w || !Array.isArray(w.highlights)) return
    const company = w.company || w.name || 'Empresa'
    w.highlights.forEach((b, bi) => {
      const bStr = String(b).trim()
      const normB = normalizeText(bStr)
      const firstWord = (normB.match(/^\s*(?:[-•*]\s*)?([a-z]+)\b/) || [])[1] || ''
      const hasActionVerb = ACTION_VERBS.has(firstWord)
      let metricFound
      for (const mp of METRIC_PATTERNS) {
        const m = normB.match(mp)
        if (m) {
          metricFound = m[0].trim()
          break
        }
      }
      let toolFound = CANONICAL_TECH.find((t) => matchesWholeTerm(normB, t))
      if (!toolFound) {
        const acr = bStr.match(/\b[A-Z]{2,}\b/)
        if (acr) toolFound = acr[0]
      }
      const score = Math.min(100, 20 + (hasActionVerb ? 35 : 0) + (metricFound ? 35 : 0) + (toolFound ? 10 : 0))
      bulletSum += score
      bulletAnalyses.push({
        workIndex: wi,
        bulletIndex: bi,
        company,
        bullet: bStr,
        analysis: {
          status: score >= 80 ? 'excellent' : score >= 50 ? 'partial' : 'weak',
          score,
          hasActionVerb,
          actionVerbFound: hasActionVerb ? firstWord : undefined,
          hasMetric: Boolean(metricFound),
          metricFound,
          hasToolOrContext: Boolean(toolFound),
          toolFound,
        },
      })
    })
  })
  const xyzScore = bulletAnalyses.length > 0 ? Math.round(bulletSum / bulletAnalyses.length) : 50

  // 3. Structure (15%)
  const structurePassed = []
  const structureIssues = []
  if (basics.name && String(basics.name).trim().length > 2) structurePassed.push('Nome identificado')
  else structureIssues.push('Nome ausente')
  if (basics.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(basics.email).trim())) structurePassed.push('E-mail válido')
  else structureIssues.push('E-mail ausente/inválido')
  if (basics.phone && String(basics.phone).trim().length >= 8) structurePassed.push('Telefone presente')
  else structureIssues.push('Telefone ausente')
  if (basics.summary && String(basics.summary).trim().length >= 50) structurePassed.push('Resumo executivo presente')
  else structureIssues.push('Resumo curto/ausente')
  if (work.length > 0) structurePassed.push(`${work.length} experiência(s) registrada(s)`)
  else structureIssues.push('Experiência ausente')
  if (skills.length > 0) structurePassed.push('Skills catalogadas')
  else structureIssues.push('Skills ausentes')
  if (Array.isArray(cv.education) && cv.education.length > 0) structurePassed.push('Formação presente')
  else structureIssues.push('Formação ausente')
  const structureScore = Math.round((structurePassed.length / (structurePassed.length + structureIssues.length)) * 100)

  // 4. Density (15%)
  const totalWords = fullText.trim().split(/\s+/).filter(Boolean).length
  const pageEstimate = totalWords <= 550 ? 1 : totalWords <= 1100 ? 2 : 3
  let densityScore = 100
  let verdict = 'ideal'
  if (totalWords < 200) { densityScore = 45; verdict = 'too_short' }
  else if (totalWords < 320) { densityScore = 75; verdict = 'too_short' }
  else if (totalWords > 1200) { densityScore = 65; verdict = 'too_long' }

  const overallScore = Math.round(keywordsScore * 0.4 + xyzScore * 0.3 + structureScore * 0.15 + densityScore * 0.15)
  const grade = overallScore >= 90 ? 'A+' : overallScore >= 80 ? 'A' : overallScore >= 68 ? 'B' : overallScore >= 50 ? 'C' : 'D'

  return {
    overallScore,
    grade,
    latencyMs: Number((performance.now() - t0).toFixed(3)),
    pillars: { keywordsScore, xyzScore, structureScore, densityScore },
    keywordAnalysis: {
      matchedKeywords,
      missingKeywords,
      matchPercentage: keywordsScore,
      allJdKeywords,
      preloadedTechFound,
    },
    bulletAnalyses,
    structurePassed,
    structureIssues,
    densityStats: { totalWords, totalBullets: bulletAnalyses.length, pageEstimate, verdict },
  }
}
