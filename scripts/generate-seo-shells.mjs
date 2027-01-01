// ──────────────────────────────────────────────────────────────────────────────
// scripts/generate-seo-shells.mjs
// Pós-processador Full-Text SSG (Site Inteiro + 57 Provas ENEM/SENAI/ETEC),
// Espelhos Markdown (/md/** do site inteiro + 1.452 questões), Sitemap Index
// (1.553 URLs canônicas), llms.txt, llms-full.txt e knowledge-catalog.json
// ──────────────────────────────────────────────────────────────────────────────
import fs from 'fs'
import path from 'path'
import {
  SITE_ORIGIN,
  SITE_NAME,
  loadAllRoutesMeta,
  extractDiaryEntriesFull,
  extractYoutubeVideosFromContentTs,
  extractSobreMarkdown,
  extractHomeMarkdown,
  extractLegalPageMarkdown,
  getMarkdownMirrorPath,
  getCanonicalUrl,
  getAbsoluteOgImageUrl,
  buildRouteJsonLd,
} from './seo-routes-loader.mjs'

const rootDir = process.cwd()
const distDir = path.join(rootDir, 'dist')
const publicDir = path.join(rootDir, 'public')

const EXAMS_INFO = {
  enem: {
    label: 'ENEM',
    fullTitle: 'ENEM Matemática (INEP)',
    ogImagePath: '/og/repositorio-enem.png',
    iconPath: '/icons/icon-repositorio-enem.png',
    accentColor: '#38bdf8',
  },
  senai: {
    label: 'SENAI',
    fullTitle: 'SENAI CGE Matemática',
    ogImagePath: '/og/repositorio-senai.png',
    iconPath: '/icons/icon-repositorio-senai.png',
    accentColor: '#f59e0b',
  },
  etec: {
    label: 'ETEC',
    fullTitle: 'ETEC Vestibulinho Matemática (CPS)',
    ogImagePath: '/og/repositorio-etec.png',
    iconPath: '/icons/icon-repositorio-etec.png',
    accentColor: '#10b981',
  },
}

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * Converte Markdown simples em HTML semântico seguro (100% escapado, zero XSS)
 * para que crawlers sem JS e agentes de IA leiam o conteúdo integral no 1º GET HTTP.
 */
function markdownToSemanticHtml(md = '') {
  if (!md || !md.trim()) return ''
  const lines = md.replace(/\r\n/g, '\n').split('\n')
  const out = []
  let inList = false
  let paraBuf = []

  const flushPara = () => {
    if (paraBuf.length === 0) return
    const text = paraBuf.join(' ').trim()
    if (text) out.push(`<p>${escapeHtml(text)}</p>`)
    paraBuf = []
  }

  const flushList = () => {
    if (inList) {
      out.push('</ul>')
      inList = false
    }
  }

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) {
      flushPara()
      flushList()
      continue
    }
    if (line.startsWith('![')) {
      flushPara()
      flushList()
      const altM = line.match(/^!\[([^\]]*)\]/)
      if (altM && altM[1]) {
        out.push(`<p><em>[Figura: ${escapeHtml(altM[1])}]</em></p>`)
      }
      continue
    }
    if (line.startsWith('### ')) {
      flushPara()
      flushList()
      out.push(`<h3>${escapeHtml(line.slice(4))}</h3>`)
    } else if (line.startsWith('## ')) {
      flushPara()
      flushList()
      out.push(`<h2>${escapeHtml(line.slice(3))}</h2>`)
    } else if (line.startsWith('# ')) {
      flushPara()
      flushList()
      out.push(`<h2>${escapeHtml(line.slice(2))}</h2>`)
    } else if (line.startsWith('> ')) {
      flushPara()
      flushList()
      out.push(`<blockquote>${escapeHtml(line.slice(2))}</blockquote>`)
    } else if (/^[-*•]\s+/.test(line) || /^\d+\.\s+/.test(line)) {
      flushPara()
      if (!inList) {
        out.push('<ul>')
        inList = true
      }
      out.push(`<li>${escapeHtml(line.replace(/^([-*•]|\d+\.)\s+/, ''))}</li>`)
    } else {
      flushList()
      paraBuf.push(line)
    }
  }
  flushPara()
  flushList()
  return out.join('\n')
}

function loadJsonSafe(filePath) {
  if (!fs.existsSync(filePath)) return null
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'))
  } catch {
    return null
  }
}

function loadExamSearchSummary(exame) {
  return loadJsonSafe(path.join(publicDir, 'questoes', `busca-${exame}.json`))
}

/**
 * Carrega todas as provas e questões oficiais de ENEM, SENAI e ETEC
 * (enriquecendo cada questão com enunciado completo, alternativas, gabarito, dicas e resolução).
 */
function loadAllExamsFullData() {
  const exams = {}
  let totalQuestions = 0
  let totalProvas = 0

  for (const exame of ['enem', 'senai', 'etec']) {
    const summary = loadExamSearchSummary(exame)
    const provasCodes = Array.isArray(summary?.provasDisponiveis) ? summary.provasDisponiveis : []
    const provas = []

    for (const provaCode of provasCodes) {
      const code = String(provaCode)
      const qData = loadJsonSafe(path.join(publicDir, 'questoes', exame, `${code}.json`))
      const aData = loadJsonSafe(path.join(publicDir, 'aulas', exame, `${code}.json`))
      const rawItens = Array.isArray(qData?.itens)
        ? qData.itens
        : Array.isArray(qData?.questoes)
          ? qData.questoes
          : []
      const aulasMap = aData && typeof aData.itens === 'object' && aData.itens ? aData.itens : {}

      const items = rawItens.map((q) => {
        const id = String(q.id || '')
        const ref = q.referenciaOficial || {}
        const alts = Array.isArray(q.alternativas) ? q.alternativas : []
        const correctAlt = alts.find((a) => a && a.correta === true)
        const gabarito = q.gabarito || (correctAlt ? `${correctAlt.letra}) ${correctAlt.rotulo || correctAlt.texto || ''}`.trim() : '')
        const aula = aulasMap[id] || null
        const conceito = aula && typeof aula.conceito === 'object' && aula.conceito ? aula.conceito : {}
        const resolucao = aula && typeof aula.resolucao === 'object' && aula.resolucao ? aula.resolucao : {}
        return {
          id,
          exame,
          prova: code,
          ano: ref.ano || Number(code.slice(0, 4)) || null,
          questao: ref.questao ?? null,
          citacaoCurta: ref.citacaoCurta || `${exame.toUpperCase()} ${code} · ${id}`,
          temaTituloPt: q.temaTituloPt || '',
          enunciado: q.enunciadoMarkdown || q.enunciado || '',
          alternativas: alts.map((a) => ({
            letra: a?.letra || '',
            texto: a?.rotulo || a?.texto || '',
            correta: Boolean(a?.correta),
          })),
          gabarito,
          dicas: Array.isArray(q.dicas) ? q.dicas : [],
          solucaoCurta: q.posAcerto?.solucaoCompletaPt || '',
          dicaVidaReal: q.posAcerto?.dicaVidaRealPt || '',
          aula: aula
            ? {
                duracaoMin: aula.duracaoMin || 15,
                objetivoPt: aula.objetivoPt || '',
                erroMaisDerrubaPt: aula.erroMaisDerrubaPt || '',
                aberturaMd: conceito.aberturaMd || '',
                armadilhaMd: conceito.armadilhaMd || '',
                conceitoMd: conceito.conceitoMd || '',
                vidaRealMd: conceito.vidaRealMd || '',
                filosofiaMd: conceito.filosofiaMd || '',
                pensadorTitulo: conceito.pensadorTitulo || '',
                resolucaoMd: resolucao.resolucaoMd || '',
                autopsiaMd: resolucao.autopsiaMd || '',
                sinceridadeMd: resolucao.sinceridadeMd || '',
                exerciciosRelampago: Array.isArray(resolucao.exerciciosRelampago)
                  ? resolucao.exerciciosRelampago
                  : [],
                recapMd: resolucao.recapMd || '',
              }
            : null,
          canonicalUrl: `${SITE_ORIGIN}/repositorio/${exame}/${encodeURIComponent(code)}/${encodeURIComponent(id)}`,
          aulaUrl: `${SITE_ORIGIN}/repositorio/${exame}/${encodeURIComponent(code)}/${encodeURIComponent(id)}/aula`,
          markdownUrl: `${SITE_ORIGIN}/md/questoes/${exame}/${encodeURIComponent(code)}/${encodeURIComponent(id)}.md`,
          semSpoilerMarkdownUrl: `${SITE_ORIGIN}/md/questoes/${exame}/${encodeURIComponent(code)}/${encodeURIComponent(id)}/sem-spoiler.md`,
          aulaMarkdownUrl: `${SITE_ORIGIN}/md/questoes/${exame}/${encodeURIComponent(code)}/${encodeURIComponent(id)}/aula.md`,
        }
      })

      provas.push({
        exame,
        prova: code,
        totalQuestoes: items.length,
        canonicalUrl: `${SITE_ORIGIN}/repositorio/${exame}/${encodeURIComponent(code)}`,
        markdownUrl: `${SITE_ORIGIN}/md/questoes/${exame}/${encodeURIComponent(code)}.md`,
        items,
      })
      totalQuestions += items.length
      totalProvas++
    }

    exams[exame] = {
      exame,
      info: EXAMS_INFO[exame],
      totalProvas: provas.length,
      totalQuestoes: provas.reduce((acc, p) => acc + p.totalQuestoes, 0),
      provas,
    }
  }

  return { exams, totalQuestions, totalProvas }
}

function buildExamRepositorySemanticSection(exame, examBundle) {
  if (!examBundle || !Array.isArray(examBundle.provas)) return ''

  const provaBlocks = examBundle.provas
    .map((p) => {
      const qLinks = p.items
        .map((q) => {
          const href = `/repositorio/${exame}/${encodeURIComponent(p.prova)}/${encodeURIComponent(q.id)}`
          const snip = q.enunciado.replace(/\s+/g, ' ').slice(0, 150)
          return `<li><a href="${escapeHtml(href)}"><strong>${escapeHtml(q.citacaoCurta)}</strong></a> (${escapeHtml(q.temaTituloPt || 'Matemática')}): ${escapeHtml(snip)}…</li>`
        })
        .join('')
      return `<section>
        <h3><a href="/repositorio/${escapeHtml(exame)}/${encodeURIComponent(p.prova)}">${escapeHtml(exame.toUpperCase())} ${escapeHtml(p.prova)} (${p.totalQuestoes} questões)</a> · <a href="/md/questoes/${escapeHtml(exame)}/${encodeURIComponent(p.prova)}.md">Markdown (.md)</a></h3>
        <ul>${qLinks}</ul>
      </section>`
    })
    .join('\n')

  return `<section data-exam-catalog="${escapeHtml(exame)}">
    <h2>Catálogo Completo ${escapeHtml(exame.toUpperCase())} (${examBundle.totalQuestoes} questões oficiais em ${examBundle.totalProvas} provas com dicas e resolução)</h2>
    <p>Espelho Markdown do índice: <a href="/md/questoes/${escapeHtml(exame)}/index.md">/md/questoes/${escapeHtml(exame)}/index.md</a> · API para Agentes de IA: <code>GET ${SITE_ORIGIN}/api/v1/knowledge/search?exam=${escapeHtml(exame)}&amp;q=termo</code></p>
    ${provaBlocks}
  </section>`
}

function buildProvaEditionMarkdown(provaObj) {
  const label = EXAMS_INFO[provaObj.exame]?.fullTitle || provaObj.exame.toUpperCase()
  const lines = [
    `# ${label} — Edição ${provaObj.prova} (${provaObj.totalQuestoes} Questões + Aulas Humoradas Completas)`,
    '',
    `> URL Canônica: ${provaObj.canonicalUrl}`,
    `> Índice do Exame: ${SITE_ORIGIN}/md/questoes/${provaObj.exame}/index.md`,
    `> API Busca (inclui busca dentro das aulas!): \`GET ${SITE_ORIGIN}/api/v1/knowledge/search?exam=${provaObj.exame}&q=termo\``,
    `> Cada questão possui versão **Completa** (\`.md\`) e versão **Sem Spoiler** (\`/sem-spoiler.md\`).`,
    '',
    '## Sumário Rápido das Questões & Aulas',
    ...provaObj.items.map(
      (q) =>
        `- [${q.citacaoCurta}](${q.canonicalUrl}) ([Aula Web](${q.aulaUrl}) · [.md Completo](${q.markdownUrl}) · [.md Sem Spoiler](${q.semSpoilerMarkdownUrl})) — ${q.temaTituloPt || 'Matemática'}`
    ),
    '',
    '---',
    '',
  ]

  for (const q of provaObj.items) {
    const a = q.aula
    lines.push(`## ${q.citacaoCurta} {#${q.id}}`)
    lines.push(`- **ID:** \`${q.id}\``)
    if (q.temaTituloPt) lines.push(`- **Tema:** ${q.temaTituloPt}`)
    if (a?.duracaoMin) lines.push(`- **Duração estimada da aula:** ${a.duracaoMin} min`)
    lines.push(`- **Página interativa:** ${q.canonicalUrl} · **Abrir direto na Aula:** ${q.aulaUrl}`)
    lines.push(`- **Markdown Individual (Completo):** ${q.markdownUrl}`)
    lines.push(`- **Markdown Individual (Sem Spoiler):** ${q.semSpoilerMarkdownUrl}`)
    lines.push('')

    lines.push('### Parte 1 — Enunciado & Alternativas', '')
    if (q.enunciado) {
      lines.push(q.enunciado.trim(), '')
    }
    if (q.alternativas.length > 0) {
      for (const alt of q.alternativas) {
        lines.push(`- **${alt.letra})** ${alt.texto}`)
      }
      lines.push('')
    }

    lines.push('### Parte 2 — 🎓 Aula Comentada (Modo Sem Spoiler)', '')
    if (a?.objetivoPt) lines.push(`**Objetivo da aula:** ${a.objetivoPt}`, '')
    if (a?.erroMaisDerrubaPt) lines.push(`**Erro que mais derruba:** ${a.erroMaisDerrubaPt}`, '')
    if (a?.aberturaMd) lines.push('#### 🎬 Abertura — o gancho', '', a.aberturaMd.trim(), '')
    if (a?.armadilhaMd) lines.push('#### 🕵️ A armadilha da questão', '', a.armadilhaMd.trim(), '')
    if (a?.conceitoMd) lines.push('#### 💡 O conceito em linguagem de gente', '', a.conceitoMd.trim(), '')
    if (a?.vidaRealMd) lines.push('#### 🌍 Onde isso aparece na vida real', '', a.vidaRealMd.trim(), '')
    if (a?.filosofiaMd) {
      const philTitle = a.pensadorTitulo ? ` — ${a.pensadorTitulo}` : ''
      lines.push(`#### 🦉 Momento filosófico${philTitle}`, '', a.filosofiaMd.trim(), '')
    }
    if (q.dicas.length > 0) {
      lines.push('#### Dicas Progressivas (Sem Spoiler)', '')
      for (const d of q.dicas) {
        lines.push(`- **Nível ${d.nivel ?? ''} (${d.titulo || 'Dica'}):** ${d.textoPt || ''}`)
      }
      lines.push('')
    }

    lines.push('### Parte 3 — 🔓 Resolução Completa & Gabarito (Com Spoiler)', '')
    if (q.gabarito) {
      lines.push(`**Gabarito Oficial:** ${q.gabarito}`, '')
    }
    if (a?.resolucaoMd) {
      lines.push('#### 🧭 Resolução passo a passo', '', a.resolucaoMd.trim(), '')
    } else if (q.solucaoCurta) {
      lines.push('#### 🧭 Resolução Comentada', '', q.solucaoCurta.trim(), '')
    }
    if (a?.autopsiaMd) {
      lines.push('#### 🧟 Autópsia das alternativas erradas', '', a.autopsiaMd.trim(), '')
    }
    if (a?.sinceridadeMd) {
      lines.push('#### 💬 Sinceridade de professor', '', a.sinceridadeMd.trim(), '')
    }
    if (a?.exerciciosRelampago && a.exerciciosRelampago.length > 0) {
      lines.push('#### 🏋️ Exercícios relâmpago', '')
      a.exerciciosRelampago.forEach((exItem, idx) => {
        if (!exItem) return
        lines.push(`${idx + 1}. ${exItem.perguntaMd || ''}`)
        if (exItem.respostaMd) {
          lines.push(`   - **Resposta:** ${exItem.respostaMd}`)
        }
      })
      lines.push('')
    }
    if (a?.recapMd) {
      lines.push('#### 📌 Resumo rápido', '', a.recapMd.trim(), '')
    }
    lines.push('---', '')
  }

  return lines.join('\n').trim() + '\n'
}

function buildHeadTagsBlock(meta, customMdMirrorPath = null) {
  const canonicalUrl = getCanonicalUrl(meta)
  const ogImageUrl = getAbsoluteOgImageUrl(meta)
  const jsonLd = JSON.stringify(buildRouteJsonLd(meta), null, 2)
  const mdMirror = customMdMirrorPath || getMarkdownMirrorPath(meta.path)

  return `<!-- __HEISSLAB_SEO_HEAD_START__ -->
  <link rel="icon" type="image/png" href="${escapeHtml(meta.iconPath)}" />
  <link rel="apple-touch-icon" href="${escapeHtml(meta.iconPath)}" />
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
  <link rel="alternate" type="text/markdown" href="${SITE_ORIGIN}${escapeHtml(mdMirror)}" title="${escapeHtml(meta.title)} (Markdown)" />
  <link rel="alternate" type="text/markdown" href="${SITE_ORIGIN}/llms.txt" title="Heiss-Lab LLMs Index" />

  <title>${escapeHtml(meta.title)}</title>
  <meta name="description" content="${escapeHtml(meta.description)}" />
  <meta name="keywords" content="${escapeHtml(meta.keywords)}" />
  <meta name="author" content="Augusto Heiss" />
  <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" />

  <!-- Open Graph / Facebook / WhatsApp / LinkedIn / Discord / Telegram -->
  <meta property="og:type" content="${escapeHtml(meta.ogType)}" />
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
  <meta property="og:site_name" content="${escapeHtml(SITE_NAME)}" />
  <meta property="og:locale" content="pt_BR" />
  <meta property="og:title" content="${escapeHtml(meta.title)}" />
  <meta property="og:description" content="${escapeHtml(meta.description)}" />
  <meta property="og:image" content="${escapeHtml(ogImageUrl)}" />
  <meta property="og:image:secure_url" content="${escapeHtml(ogImageUrl)}" />
  <meta property="og:image:type" content="image/png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="${escapeHtml(meta.title)}" />

  <!-- Twitter / X -->
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(meta.title)}" />
  <meta name="twitter:description" content="${escapeHtml(meta.description)}" />
  <meta name="twitter:image" content="${escapeHtml(ogImageUrl)}" />

  <!-- Structured Data: Schema.org JSON-LD -->
  <script id="route-schema-jsonld" type="application/ld+json">
${jsonLd}
  </script>
  <!-- __HEISSLAB_SEO_HEAD_END__ -->`
}

function buildPageMarkdownMap({ staticRoutes, lessonRoutes, diaryEntries, videos, examsData }) {
  const homeMd = extractHomeMarkdown(rootDir)
  const sobreMd = extractSobreMarkdown(rootDir)
  const privacidadeMd = extractLegalPageMarkdown(
    rootDir,
    'PrivacyPolicy.tsx',
    'Política de Privacidade e Soberania de Dados · Heiss-Lab',
    '/privacidade'
  )
  const termosMd = extractLegalPageMarkdown(
    rootDir,
    'TermsOfUse.tsx',
    'Termos de Uso e Licença Creative Commons · Heiss-Lab',
    '/termos'
  )

  const games = staticRoutes.filter((r) => r.path.startsWith('/jogos/'))
  const tools = staticRoutes.filter((r) => r.path.startsWith('/laboratorio/') && r.includeInSitemap)

  const jogosHubMd = [
    '# Jogos de Matemática e Raciocínio Lógico no Navegador · Heiss-Lab',
    '',
    `> URL: ${SITE_ORIGIN}/jogos · 6 jogos cognitivos gratuitos no navegador (Zero Game Over)`,
    '',
    ...games.map(
      (g) => `## ${g.title.split('|')[0].trim()}
- URL: ${SITE_ORIGIN}${g.path}
- Markdown: ${SITE_ORIGIN}/md/jogos/${g.path.replace('/jogos/', '')}.md
- Resumo: ${g.description}
${(g.highlights || []).map((h) => `- ${h}`).join('\n')}
`
    ),
  ].join('\n').trim()

  const labHubMd = [
    '# Laboratório de IA & Ferramentas Soberanas Local-First · Heiss-Lab',
    '',
    `> URL: ${SITE_ORIGIN}/laboratorio · Ferramentas SaaS gratuitas (Local-First / BYOK) + ${videos.length} vídeos educativos em co-criação com IA`,
    '',
    '## Ferramentas SaaS do Ecossistema Heiss-Lab',
    '',
    ...tools.map(
      (t) => `### ${t.title.split('|')[0].trim()}
- URL: ${SITE_ORIGIN}${t.path}
- Markdown: ${SITE_ORIGIN}/md/laboratorio/${t.path.replace('/laboratorio/', '')}.md
- Descrição: ${t.description}
${(t.highlights || []).map((h) => `- ${h}`).join('\n')}
`
    ),
    `## Acervo de ${videos.length} Vídeos de Matemática, Filosofia e IA`,
    '',
    ...videos.map((v) => `- **${v.title}** (${v.tag}) — ${v.description} ([YouTube](${v.url}))`),
    '',
  ].join('\n').trim()

  const diarioHubMd = [
    '# Diário de Bordo · Notas entre a Bancada, a Sala e o Código',
    '',
    `> URL: ${SITE_ORIGIN}/diario · Ensaios de Augusto Heiss sobre IA, limites humanos, integridade, neurociência e engenharia.`,
    '',
    ...diaryEntries.map(
      (d) => `## ${d.edition} — ${d.title} (${d.date})
- URL: ${SITE_ORIGIN}/diario/${d.slug}
- Markdown integral: ${SITE_ORIGIN}/md/diario/${d.slug}.md
- Leitura: ${d.readingMinutes} min · Eixos: ${(d.axes || []).join(', ')}
- Resumo: ${d.subtitle}
`
    ),
  ].join('\n').trim()

  const repoHubMd = [
    '# Repositório Didático Aberto · 18 Aulas em LaTeX/PDF & 1.452 Questões Comentadas',
    '',
    `> URL: ${SITE_ORIGIN}/repositorio · Licença Creative Commons CC BY-NC-SA 4.0`,
    '',
    '## Bancos Oficiais de Questões Comentadas (ENEM, SENAI e ETEC)',
    `- **ENEM Matemática (${examsData.exams.enem.totalQuestoes} questões · ${examsData.exams.enem.totalProvas} provas):** ${SITE_ORIGIN}/repositorio/enem ([Markdown](${SITE_ORIGIN}/md/questoes/enem/index.md))`,
    `- **SENAI CGE Matemática (${examsData.exams.senai.totalQuestoes} questões · ${examsData.exams.senai.totalProvas} provas):** ${SITE_ORIGIN}/repositorio/senai ([Markdown](${SITE_ORIGIN}/md/questoes/senai/index.md))`,
    `- **ETEC Vestibulinho Matemática (${examsData.exams.etec.totalQuestoes} questões · ${examsData.exams.etec.totalProvas} provas):** ${SITE_ORIGIN}/repositorio/etec ([Markdown](${SITE_ORIGIN}/md/questoes/etec/index.md))`,
    '',
    `## ${lessonRoutes.length} Apostilas e Aulas em LaTeX/PDF`,
    '',
    ...lessonRoutes.map(
      (l) => `- **${l.lessonMeta.title}** (${l.lessonMeta.subject} · ${l.lessonMeta.grade}) — ${l.lessonMeta.description} · [Web](${SITE_ORIGIN}${l.path}) · [Markdown](${SITE_ORIGIN}/md/repositorio/${l.lessonMeta.slug}.md)`
    ),
    '',
  ].join('\n').trim()

  return {
    '/': homeMd,
    '/sobre': sobreMd,
    '/privacidade': privacidadeMd,
    '/termos': termosMd,
    '/jogos': jogosHubMd,
    '/laboratorio': labHubMd,
    '/diario': diarioHubMd,
    '/repositorio': repoHubMd,
  }
}

function buildSemanticPrerenderHtml(meta, allRoutes, diaryBySlug, pageMdByPath, examsData) {
  const headline = meta.title.split('|')[0].trim()
  const highlightsList = (meta.highlights || [])
    .map((h) => `<li>${escapeHtml(h)}</li>`)
    .join('')
  const mdMirror = getMarkdownMirrorPath(meta.path)

  let richBodySection = ''

  // 1. Full-Text SSG para artigos do Diário de Bordo
  if (meta.path.startsWith('/diario/')) {
    const slug = meta.path.replace('/diario/', '')
    const entry = diaryBySlug.get(slug)
    if (entry && entry.body) {
      richBodySection = `<section data-fulltext="diary">
        <p><strong>${escapeHtml(entry.edition)}</strong> · Publicado em ${escapeHtml(entry.date)} · Leitura: ${entry.readingMinutes} min</p>
        <p>${escapeHtml(entry.subtitle)}</p>
        ${markdownToSemanticHtml(entry.body)}
        <footer><p><em>${escapeHtml(entry.disclosure)}</em></p><p><a href="/md/diario/${escapeHtml(slug)}.md">Versão Markdown pura (.md)</a></p></footer>
      </section>`
    }
  }

  // 2. Full-Text SSG para todas as 18 aulas do Repositório Didático
  if (!richBodySection && meta.lessonMeta && meta.lessonMeta.richContent) {
    richBodySection = `<section data-fulltext="lesson">
      <h2>Conteúdo Integral da Aula</h2>
      ${markdownToSemanticHtml(meta.lessonMeta.richContent)}
      ${meta.lessonMeta.pdfPath ? `<p><a href="${escapeHtml(meta.lessonMeta.pdfPath)}">Baixar Apostila Oficial em PDF</a></p>` : ''}
      <p><a href="/md/repositorio/${escapeHtml(meta.lessonMeta.slug)}.md">Versão Markdown pura (.md)</a></p>
    </section>`
  }

  // 3. Full-Text SSG do catálogo de 1.452 questões nos repositórios ENEM / SENAI / ETEC
  if (
    !richBodySection &&
    (meta.path === '/repositorio/enem' || meta.path === '/repositorio/senai' || meta.path === '/repositorio/etec')
  ) {
    const exame = meta.path.split('/').pop()
    richBodySection = buildExamRepositorySemanticSection(exame, examsData.exams[exame])
  }

  // 4. Full-Text SSG para Home, Sobre, Laboratório, Jogos Hub, Diário Hub, Repositório Hub, Privacidade e Termos
  if (!richBodySection && pageMdByPath[meta.path]) {
    richBodySection = `<section data-fulltext="page">
      ${markdownToSemanticHtml(pageMdByPath[meta.path])}
      <p><a href="${escapeHtml(mdMirror)}">Versão Markdown pura (.md) para Agentes de IA</a></p>
    </section>`
  }

  // 5. Fallback enriquecido para Ferramentas individuais e Jogos individuais
  if (!richBodySection && (meta.path.startsWith('/laboratorio/') || meta.path.startsWith('/jogos/') || meta.path === '/cv-maker')) {
    richBodySection = `<section data-fulltext="product">
      <h2>Sobre ${escapeHtml(headline)}</h2>
      <p>${escapeHtml(meta.cardSubtitle || meta.description)}</p>
      <p><a href="${escapeHtml(mdMirror)}">Versão Markdown pura (.md) para Agentes de IA</a></p>
    </section>`
  }

  // Links internos estratégicos para Googlebot Wave 1 e crawlers sem JS
  const navLinks = allRoutes
    .filter((r) => r.includeInSitemap && r.path !== meta.path)
    .map((r) => {
      const shortTitle = r.title.split('·')[0].split('|')[0].trim()
      return `<li><a href="${escapeHtml(r.path)}">${escapeHtml(shortTitle)}</a></li>`
    })
    .join('')

  return `<article data-seo-prerender="true" style="max-width:920px;margin:0 auto;padding:40px 20px;color:#f8fafc;font-family:system-ui,-apple-system,sans-serif">
    <header>
      <p style="color:${escapeHtml(meta.accentColor)};font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase">${escapeHtml(meta.badge)}</p>
      <h1 style="font-size:32px;font-weight:800;margin:8px 0 12px">${escapeHtml(headline)}</h1>
      <p style="font-size:18px;color:#cbd5e1;line-height:1.5;margin-bottom:16px">${escapeHtml(meta.description)}</p>
    </header>
    <section>
      <h2 style="font-size:18px;margin-bottom:8px">Destaques</h2>
      <ul style="line-height:1.7;color:#94a3b8">${highlightsList}</ul>
    </section>
    ${richBodySection}
    <nav aria-label="Navegação Direta do Portal Heiss-Lab" style="margin-top:28px;border-top:1px solid rgba(255,255,255,0.1);padding-top:16px">
      <h2 style="font-size:15px;margin-bottom:8px">Índice do Portal Heiss-Lab</h2>
      <ul style="display:flex;flex-wrap:wrap;gap:10px;list-style:none;padding:0;font-size:13px">${navLinks}</ul>
    </nav>
  </article>`
}

function buildProvaEditionHtmlShell(baseHtml, headRegex, provaObj) {
  const info = EXAMS_INFO[provaObj.exame]
  const pathUrl = `/repositorio/${provaObj.exame}/${provaObj.prova}`
  const mdPath = `/md/questoes/${provaObj.exame}/${provaObj.prova}.md`
  const meta = {
    path: pathUrl,
    title: `${info.label} ${provaObj.prova} Matemática (${provaObj.totalQuestoes} Questões Comentadas) | Heiss-Lab`,
    description: `Todas as ${provaObj.totalQuestoes} questões oficiais de Matemática da prova ${info.fullTitle} ${provaObj.prova} com enunciado completo, alternativas, gabarito oficial, 3 dicas e resolução comentada em LaTeX.`,
    keywords: `${info.label} ${provaObj.prova}, prova ${info.label} ${provaObj.prova} matemática, questões comentadas ${info.label} ${provaObj.prova}, gabarito ${info.label} ${provaObj.prova}, Heiss Lab`,
    badge: `PROVA OFICIAL · ${info.label} ${provaObj.prova}`,
    cardSubtitle: `${provaObj.totalQuestoes} questões de Matemática com enunciado, gabarito e resolução`,
    accentColor: info.accentColor,
    iconPath: info.iconPath,
    ogImagePath: info.ogImagePath,
    ogType: 'article',
    schemaType: 'CollectionPage',
    includeInSitemap: true,
    highlights: [
      `${provaObj.totalQuestoes} questões oficiais de ${info.fullTitle} (${provaObj.prova})`,
      'Enunciados completos, alternativas, gabarito oficial e resolução comentada',
      'Disponível em HTML interativo, Markdown (.md) e Knowledge API para IAs',
    ],
  }

  const headBlock = buildHeadTagsBlock(meta, mdPath)
  const itemsHtml = provaObj.items
    .map((q) => {
      const altsHtml = q.alternativas
        .map((a) => `<li><strong>${escapeHtml(a.letra)})</strong> ${escapeHtml(a.texto)}</li>`)
        .join('')
      const aulaSnippet = q.aula
        ? `<section>
            <h3>🎓 Aula Comentada (${q.aula.duracaoMin} min${q.aula.pensadorTitulo ? ` · ${escapeHtml(q.aula.pensadorTitulo)}` : ''})</h3>
            ${q.aula.objetivoPt ? `<p><strong>Objetivo:</strong> ${escapeHtml(q.aula.objetivoPt)}</p>` : ''}
            ${q.aula.erroMaisDerrubaPt ? `<p><strong>Erro que mais derruba:</strong> ${escapeHtml(q.aula.erroMaisDerrubaPt)}</p>` : ''}
            ${q.aula.aberturaMd ? markdownToSemanticHtml(q.aula.aberturaMd.slice(0, 600)) : ''}
          </section>`
        : ''
      return `<article id="${escapeHtml(q.id)}" style="margin:24px 0;padding:18px;border:1px solid rgba(255,255,255,0.1);border-radius:10px">
        <h2><a href="/repositorio/${escapeHtml(provaObj.exame)}/${encodeURIComponent(provaObj.prova)}/${encodeURIComponent(q.id)}">${escapeHtml(q.citacaoCurta)}</a></h2>
        ${q.temaTituloPt ? `<p><strong>Tema:</strong> ${escapeHtml(q.temaTituloPt)}</p>` : ''}
        ${markdownToSemanticHtml(q.enunciado)}
        ${altsHtml ? `<ul>${altsHtml}</ul>` : ''}
        ${aulaSnippet}
        ${q.gabarito ? `<p><strong>Gabarito Oficial:</strong> ${escapeHtml(q.gabarito)}</p>` : ''}
        <p><a href="/repositorio/${escapeHtml(provaObj.exame)}/${encodeURIComponent(provaObj.prova)}/${encodeURIComponent(q.id)}">Abrir questão + aula completa</a> · <a href="/repositorio/${escapeHtml(provaObj.exame)}/${encodeURIComponent(provaObj.prova)}/${encodeURIComponent(q.id)}/aula">Ir direto para a Aula</a> · <a href="/md/questoes/${escapeHtml(provaObj.exame)}/${encodeURIComponent(provaObj.prova)}/${encodeURIComponent(q.id)}.md">Markdown Completo (.md)</a> · <a href="/md/questoes/${escapeHtml(provaObj.exame)}/${encodeURIComponent(provaObj.prova)}/${encodeURIComponent(q.id)}/sem-spoiler.md">Markdown Sem Spoiler (.md)</a></p>
      </article>`
    })
    .join('\n')

  const body = `<article data-seo-prerender="true" data-fulltext="exam-edition" style="max-width:920px;margin:0 auto;padding:40px 20px;color:#f8fafc;font-family:system-ui,-apple-system,sans-serif">
    <header>
      <p style="color:${escapeHtml(info.accentColor)};font-size:12px;font-weight:700;text-transform:uppercase">${escapeHtml(meta.badge)}</p>
      <h1>${escapeHtml(meta.title.split('|')[0].trim())}</h1>
      <p>${escapeHtml(meta.description)}</p>
      <p><a href="/repositorio/${escapeHtml(provaObj.exame)}">← Voltar ao repositório ${escapeHtml(info.label)}</a> · <a href="${escapeHtml(mdPath)}">Baixar prova inteira em Markdown (.md)</a></p>
    </header>
    ${itemsHtml}
  </article>`

  return baseHtml
    .replace(headRegex, headBlock)
    .replace('<div id="root"></div>', `<div id="root">${body}</div>`)
}

function injectIntoExpoHtml(htmlContent, meta) {
  let updated = htmlContent
  updated = updated.replace(/<html\s+lang="en"/i, '<html lang="pt-BR"')
  updated = updated.replace(/<title[^>]*>[\s\S]*?<\/title>/gi, '')
  updated = updated.replace(/<link\s+rel="icon"[^>]*>/gi, '')
  updated = updated.replace(
    /<!-- __HEISSLAB_SEO_HEAD_START__ -->[\s\S]*?<!-- __HEISSLAB_SEO_HEAD_END__ -->/g,
    ''
  )

  const headBlock = buildHeadTagsBlock(meta)
  const charsetRegex = /<meta\s+charSet="utf-8"\s*\/?>/i
  if (charsetRegex.test(updated)) {
    updated = updated.replace(charsetRegex, (match) => `${match}\n${headBlock}`)
  } else {
    updated = updated.replace(/<\/head>/i, `${headBlock}\n</head>`)
  }
  return updated
}

function buildUrlSetXml(entries, today) {
  const urls = entries
    .map(
      (e) => `  <url>
    <loc>${escapeHtml(e.loc)}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${e.changefreq}</changefreq>
    <priority>${Number(e.priority).toFixed(1)}</priority>
  </url>`
    )
    .join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`
}

function buildSitemapIndexXml(sitemapUrls, today) {
  const items = sitemapUrls
    .map(
      (loc) => `  <sitemap>
    <loc>${escapeHtml(loc)}</loc>
    <lastmod>${today}</lastmod>
  </sitemap>`
    )
    .join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${items}
</sitemapindex>
`
}

function buildLlmsTxt(staticRoutes, lessonRoutes, diaryEntries, examsData) {
  const games = staticRoutes.filter((r) => r.path.startsWith('/jogos/'))
  const tools = staticRoutes.filter((r) => r.path.startsWith('/laboratorio/') && r.includeInSitemap)

  return `# Heiss-Lab · Matemática Soberana, Jogos Cognitivos & Ferramentas Local-First

> Portal educacional aberto e laboratório de Inteligência Artificial criado pelo Prof. Augusto Heiss (${SITE_ORIGIN}). Reúne 6 jogos matemáticos interativos no navegador (incluindo Logic Ascension 3D & PvP Guerra da Ascensão), 4 ferramentas SaaS soberanas (Local-First), Diário de Bordo, 18 apostilas didáticas em LaTeX/PDF, 40 vídeos educativos e ${examsData.totalQuestions} questões oficiais comentadas (ENEM 2009–2026, SENAI CGE e ETEC).

## Busca Instantânea para Agentes de IA (0 Tokens · Markdown, API & A2A v1.0)
- **Índice Markdown Mestre do Site Inteiro:** [${SITE_ORIGIN}/md/index.md](${SITE_ORIGIN}/md/index.md)
- **Versão Integral em Arquivo Único:** [${SITE_ORIGIN}/llms-full.txt](${SITE_ORIGIN}/llms-full.txt)
- **Índice de Todas as ${examsData.totalQuestions} Questões (.md):** [${SITE_ORIGIN}/md/questoes/index.md](${SITE_ORIGIN}/md/questoes/index.md)
- **API Pública de Busca no Acervo (JSON ou Markdown):** \`GET ${SITE_ORIGIN}/api/v1/knowledge/search?q=<termo>&format=markdown\` (pesquisa Home, Sobre, Ferramentas, Vídeos, Diário, 18 Aulas, 6 Jogos e ${examsData.totalQuestions} Questões ENEM/SENAI/ETEC em < 15ms)
- **Leitura Integral de Qualquer Item:** \`GET ${SITE_ORIGIN}/api/v1/knowledge/item/{pagina|diario|aula|questao|jogo|ferramenta|video}/{slug_ou_id}?format=markdown\`
- **Catálogo Estruturado:** \`GET ${SITE_ORIGIN}/api/v1/knowledge/catalog\`
- **Sitemap Index (1.550+ URLs Canônicas para Google & Crawlers):** [${SITE_ORIGIN}/sitemap-index.xml](${SITE_ORIGIN}/sitemap-index.xml)
- **Agent Card A2A v1.0:** [${SITE_ORIGIN}/.well-known/agent-card.json](${SITE_ORIGIN}/.well-known/agent-card.json)
- **Endpoint A2A v1.0 JSON-RPC:** \`POST https://api.heisslab.com.br/a2a/jsonrpc\` (skills públicas determinísticas: \`heisslab.knowledge.search\`, \`heisslab.knowledge.read\`, \`sekundo.capabilities\`, \`sekundo.finance.summary\`, \`sekundo.ritual.propose\`)
- **OpenAPI 3.1 Unificado:** [${SITE_ORIGIN}/api/v1/openapi.json](${SITE_ORIGIN}/api/v1/openapi.json)
- **MCP Servers:** \`npx -y @heisslab/sekundo-mcp\` e \`npx -y @heisslab/cv-maker-mcp\`

## Páginas Principais do Site (HTML + Espelho Markdown \`.md\`)
- [Página Inicial (Home)](${SITE_ORIGIN}/) ([Markdown](${SITE_ORIGIN}/md/index.md)): Manifesto, Diagnóstico, Hack Japonês, Vieses dos Números e ecossistema completo.
- [Sobre o Heiss-Lab](${SITE_ORIGIN}/sobre) ([Markdown](${SITE_ORIGIN}/md/sobre.md)): Manifesto pedagógico e arquitetural do Prof. Augusto Heiss.
- [Menu de Jogos Cognitivos](${SITE_ORIGIN}/jogos) ([Markdown](${SITE_ORIGIN}/md/jogos/index.md)): Suíte de 6 jogos matemáticos gratuitos no navegador.
- [Laboratório de IA & Ferramentas](${SITE_ORIGIN}/laboratorio) ([Markdown](${SITE_ORIGIN}/md/laboratorio/index.md)): Ferramentas SaaS Local-First e 40 vídeos de pesquisa.
- [Diário de Bordo](${SITE_ORIGIN}/diario) ([Markdown](${SITE_ORIGIN}/md/diario/index.md)): Ensaios de Augusto Heiss sobre IA, neurociência, integridade e engenharia.
- [Repositório Didático Aberto](${SITE_ORIGIN}/repositorio) ([Markdown](${SITE_ORIGIN}/md/repositorio/index.md)): 18 apostilas em LaTeX/PDF e ${examsData.totalQuestions} questões comentadas.
- [Política de Privacidade](${SITE_ORIGIN}/privacidade) ([Markdown](${SITE_ORIGIN}/md/privacidade.md)) · [Termos de Uso](${SITE_ORIGIN}/termos) ([Markdown](${SITE_ORIGIN}/md/termos.md))

## Banco Oficial de Questões & 1.452 Aulas Humoradas Completas (${examsData.totalProvas} Provas · Sem Spoiler & Com Spoiler)
- [ENEM Matemática (${examsData.exams.enem.totalQuestoes} Questões & Aulas · ${examsData.exams.enem.totalProvas} Provas 2009–2026)](${SITE_ORIGIN}/repositorio/enem) ([Índice Markdown](${SITE_ORIGIN}/md/questoes/enem/index.md) · [Sitemap](${SITE_ORIGIN}/sitemap-questoes-enem.xml))
- [SENAI CGE Matemática (${examsData.exams.senai.totalQuestoes} Questões & Aulas · ${examsData.exams.senai.totalProvas} Provas 2012–2023)](${SITE_ORIGIN}/repositorio/senai) ([Índice Markdown](${SITE_ORIGIN}/md/questoes/senai/index.md) · [Sitemap](${SITE_ORIGIN}/sitemap-questoes-senai.xml))
- [ETEC Vestibulinho Matemática (${examsData.exams.etec.totalQuestoes} Questões & Aulas · ${examsData.exams.etec.totalProvas} Provas 2016–2023)](${SITE_ORIGIN}/repositorio/etec) ([Índice Markdown](${SITE_ORIGIN}/md/questoes/etec/index.md) · [Sitemap](${SITE_ORIGIN}/sitemap-questoes-etec.xml))
- **Caderno inteiro por prova (com todas as 13 seções das aulas humoradas):** \`${SITE_ORIGIN}/md/questoes/{enem|senai|etec}/{prova}.md\` (ex.: \`/md/questoes/enem/2023.md\`)
- **Questão + Aula Completa (Sem Spoiler + Com Spoiler):**
  - Web (Google & Humanos): \`${SITE_ORIGIN}/repositorio/{enem|senai|etec}/{prova}/{id}\` (ou \`.../aula\` para abrir direto na Aula)
  - Markdown Completo: \`${SITE_ORIGIN}/md/questoes/{enem|senai|etec}/{prova}/{id}.md\`
  - Markdown **Estritamente Sem Spoiler** (ideal para Agentes Tutores ensinarem sem entregar o gabarito!): \`${SITE_ORIGIN}/md/questoes/{enem|senai|etec}/{prova}/{id}/sem-spoiler.md\`
  - API com controle de spoiler: \`GET ${SITE_ORIGIN}/api/v1/knowledge/item/questao/{id}?format=markdown&mode=sem-spoiler|completo\` (e skill A2A \`heisslab.knowledge.read\`)

## Diário de Bordo (Texto Integral em HTML e Markdown \`.md\`)
${diaryEntries.map((d) => `- [${d.edition} · ${d.title} (${d.date})](${SITE_ORIGIN}/diario/${d.slug}) ([Markdown](${SITE_ORIGIN}/md/diario/${d.slug}.md)): ${d.subtitle}`).join('\n')}

## Jogos Educativos no Navegador
${games.map((g) => `- [${g.title.split('|')[0].trim()}](${SITE_ORIGIN}${g.path}) ([Markdown](${SITE_ORIGIN}/md/jogos/${g.path.replace('/jogos/', '')}.md)): ${g.description}`).join('\n')}

## Ferramentas SaaS do Laboratório
${tools.map((t) => `- [${t.title.split('|')[0].trim()}](${SITE_ORIGIN}${t.path}) ([Markdown](${SITE_ORIGIN}/md/laboratorio/${t.path.replace('/laboratorio/', '')}.md)): ${t.description}`).join('\n')}

## Apostilas e Aulas do Repositório Didático (LaTeX & PDF + Markdown \`.md\`)
${lessonRoutes.map((l) => `- [${l.title.split('|')[0].trim()}](${SITE_ORIGIN}${l.path}) ([Markdown](${SITE_ORIGIN}/md/repositorio/${l.lessonMeta.slug}.md)): ${l.description}`).join('\n')}
`
}

function buildLlmsFullTxt(staticRoutes, lessonRoutes, diaryEntries, pageMdByPath, videos, examsData) {
  const games = staticRoutes.filter((r) => r.path.startsWith('/jogos/'))
  const tools = staticRoutes.filter((r) => r.path.startsWith('/laboratorio/') && r.includeInSitemap)

  const diaryBlocks = diaryEntries
    .map(
      (d) => `### ${d.edition} — ${d.title} (${d.date})
- URL: ${SITE_ORIGIN}/diario/${d.slug}
- Markdown: ${SITE_ORIGIN}/md/diario/${d.slug}.md
- Eixos: ${(d.axes || []).join(', ')}

${d.body}
`
    )
    .join('\n---\n\n')

  const lessonBlocks = lessonRoutes
    .map((l) => {
      const lm = l.lessonMeta
      const excerpt = (lm.richContent || '').slice(0, 1400).trim()
      return `### ${lm.title}
- URL: ${SITE_ORIGIN}/repositorio/${lm.slug}
- Markdown integral: ${SITE_ORIGIN}/md/repositorio/${lm.slug}.md
- PDF: ${lm.pdfPath ? `${SITE_ORIGIN}${lm.pdfPath}` : 'Leitura web'}
- Público: ${lm.grade} · Disciplina: ${lm.subject}
- Descrição: ${lm.description}

${excerpt}${lm.richContent && lm.richContent.length > 1400 ? '\n...(leia o texto integral em ' + SITE_ORIGIN + '/md/repositorio/' + lm.slug + '.md)' : ''}
`
    })
    .join('\n---\n\n')

  const provasListBlocks = ['enem', 'senai', 'etec']
    .map((ex) => {
      const b = examsData.exams[ex]
      return `### ${b.info.fullTitle} (${b.totalQuestoes} questões em ${b.totalProvas} provas)
- Índice Web: ${SITE_ORIGIN}/repositorio/${ex}
- Índice Markdown: ${SITE_ORIGIN}/md/questoes/${ex}/index.md
- Sitemap de todas as questões: ${SITE_ORIGIN}/sitemap-questoes-${ex}.xml
- Provas completas em Markdown:
${b.provas.map((p) => `  - **${b.info.label} ${p.prova}** (${p.totalQuestoes} questões): [Web](${p.canonicalUrl}) · [Markdown completo](${p.markdownUrl})`).join('\n')}`
    })
    .join('\n\n')

  return `# Heiss-Lab · Documentação Completa do Site Inteiro para Agentes de IA (llms-full.txt)

> Versão integral otimizada para ingestão direta por LLMs, agentes autônomos e buscadores semânticos.
> Busca instantânea em todo o portal + todas as ${examsData.totalQuestions} questões: \`GET ${SITE_ORIGIN}/api/v1/knowledge/search?q=<termo>&format=markdown\`
> Protocolo A2A v1.0: \`${SITE_ORIGIN}/.well-known/agent-card.json\` · \`POST https://api.heisslab.com.br/a2a/jsonrpc\`

## 1. Página Inicial (Home)
${pageMdByPath['/']}

---

## 2. Sobre o Heiss-Lab (Manifesto Completo)
${pageMdByPath['/sobre']}

---

## 3. Jogos Cognitivos (6 Jogos Gratuitos no Navegador)
${games
  .map(
    (g) => `### ${g.title}
- URL: ${SITE_ORIGIN}${g.path}
- Markdown: ${SITE_ORIGIN}/md/jogos/${g.path.replace('/jogos/', '')}.md
- Resumo: ${g.description}
- Destaques:
${(g.highlights || []).map((h) => `  - ${h}`).join('\n')}`
  )
  .join('\n\n')}

---

## 4. Ferramentas SaaS Local-First & APIs (${videos.length} Vídeos no Laboratório)
${tools
  .map(
    (t) => `### ${t.title}
- URL: ${SITE_ORIGIN}${t.path}
- Markdown: ${SITE_ORIGIN}/md/laboratorio/${t.path.replace('/laboratorio/', '')}.md
- Resumo: ${t.description}
- Destaques:
${(t.highlights || []).map((h) => `  - ${h}`).join('\n')}`
  )
  .join('\n\n')}

---

## 5. Diário de Bordo — Textos Integrais
${diaryBlocks}

---

## 6. Repositório Didático — 18 Apostilas & Aulas em LaTeX/PDF
${lessonBlocks}

---

## 7. Banco Oficial de ${examsData.totalQuestions} Questões Comentadas (ENEM, SENAI e ETEC — ${examsData.totalProvas} Provas Completas em Markdown)
${provasListBlocks}
`
}

function writeMirrorsAndCatalog({ staticRoutes, lessonRoutes, diaryEntries, pageMdByPath, videos, examsData }) {
  const pageRouteIds = [
    { path: '/', id: 'home', title: 'Página Inicial — Heiss-Lab & Logic Defense' },
    { path: '/sobre', id: 'sobre', title: 'Sobre o Heiss-Lab · Manifesto da Matemática Soberana' },
    { path: '/jogos', id: 'jogos-hub', title: 'Jogos de Matemática e Raciocínio Lógico no Navegador' },
    { path: '/laboratorio', id: 'laboratorio-hub', title: 'Laboratório de IA & Ferramentas Soberanas Local-First' },
    { path: '/diario', id: 'diario-hub', title: 'Diário de Bordo · Notas entre a Bancada, a Sala e o Código' },
    { path: '/repositorio', id: 'repositorio-hub', title: 'Repositório Didático Aberto · Aulas, PDFs e Questões' },
    { path: '/privacidade', id: 'privacidade', title: 'Política de Privacidade e Soberania de Dados (LGPD)' },
    { path: '/termos', id: 'termos', title: 'Termos de Uso e Licença Creative Commons CC BY-NC-SA 4.0' },
  ]

  const metaByPath = new Map(staticRoutes.map((r) => [r.path, r]))

  const catalog = {
    version: 2,
    generatedAt: new Date().toISOString(),
    origin: SITE_ORIGIN,
    paginas: pageRouteIds.map((p) => {
      const m = metaByPath.get(p.path)
      return {
        id: p.id,
        slug: p.id,
        path: p.path,
        title: m ? m.title.split('|')[0].trim() : p.title,
        description: m ? m.description : '',
        keywords: m ? m.keywords : '',
        highlights: m ? m.highlights || [] : [],
        url: p.path === '/' ? `${SITE_ORIGIN}/` : `${SITE_ORIGIN}${p.path}`,
        markdownUrl: `${SITE_ORIGIN}${getMarkdownMirrorPath(p.path)}`,
        body: pageMdByPath[p.path] || '',
      }
    }),
    diario: diaryEntries.map((d) => ({
      id: d.slug,
      slug: d.slug,
      edition: d.edition,
      date: d.date,
      title: d.title,
      subtitle: d.subtitle,
      axes: d.axes,
      readingMinutes: d.readingMinutes,
      url: `${SITE_ORIGIN}/diario/${d.slug}`,
      markdownUrl: `${SITE_ORIGIN}/md/diario/${d.slug}.md`,
      body: d.body,
    })),
    aulas: lessonRoutes.map((l) => ({
      id: l.lessonMeta.slug,
      slug: l.lessonMeta.slug,
      title: l.lessonMeta.title,
      subject: l.lessonMeta.subject,
      grade: l.lessonMeta.grade,
      pages: l.lessonMeta.pages,
      description: l.lessonMeta.description,
      pdfUrl: l.lessonMeta.pdfPath ? `${SITE_ORIGIN}${l.lessonMeta.pdfPath}` : null,
      url: `${SITE_ORIGIN}/repositorio/${l.lessonMeta.slug}`,
      markdownUrl: `${SITE_ORIGIN}/md/repositorio/${l.lessonMeta.slug}.md`,
      body: l.lessonMeta.richContent || l.lessonMeta.description,
    })),
    jogos: staticRoutes
      .filter((r) => r.path.startsWith('/jogos/'))
      .map((g) => ({
        id: g.path.replace('/jogos/', ''),
        slug: g.path.replace('/jogos/', ''),
        title: g.title.split('|')[0].trim(),
        description: g.description,
        highlights: g.highlights || [],
        keywords: g.keywords,
        url: `${SITE_ORIGIN}${g.path}`,
        markdownUrl: `${SITE_ORIGIN}/md/jogos/${g.path.replace('/jogos/', '')}.md`,
      })),
    ferramentas: staticRoutes
      .filter((r) => r.path.startsWith('/laboratorio/') && r.includeInSitemap)
      .map((t) => {
        const slug = t.path.replace('/laboratorio/', '')
        return {
          id: slug,
          slug,
          title: t.title.split('|')[0].trim(),
          description: t.description,
          highlights: t.highlights || [],
          keywords: t.keywords,
          url: `${SITE_ORIGIN}${t.path}`,
          markdownUrl: `${SITE_ORIGIN}/md/laboratorio/${slug}.md`,
        }
      }),
    videos: videos.map((v) => ({
      id: v.id,
      slug: v.id,
      title: v.title,
      description: v.description,
      tag: v.tag,
      youtubeId: v.youtubeId,
      url: `${SITE_ORIGIN}/repositorio?v=${v.id}`,
      youtubeUrl: v.url,
    })),
    provas: ['enem', 'senai', 'etec'].flatMap((ex) =>
      examsData.exams[ex].provas.map((p) => ({
        id: `${ex}-${p.prova}`,
        exam: ex,
        prova: p.prova,
        totalQuestoes: p.totalQuestoes,
        title: `${EXAMS_INFO[ex].label} ${p.prova} (${p.totalQuestoes} questões)`,
        url: p.canonicalUrl,
        markdownUrl: p.markdownUrl,
      }))
    ),
  }

  // Pré-computa todos os arquivos Markdown em memória para escrever atomicamente em public/md e dist/md
  const mdFiles = new Map()
  mdFiles.set('index.md', pageMdByPath['/'] + '\n')
  mdFiles.set('sobre.md', pageMdByPath['/sobre'] + '\n')
  mdFiles.set('privacidade.md', pageMdByPath['/privacidade'] + '\n')
  mdFiles.set('termos.md', pageMdByPath['/termos'] + '\n')
  mdFiles.set('diario/index.md', pageMdByPath['/diario'] + '\n')
  mdFiles.set('jogos/index.md', pageMdByPath['/jogos'] + '\n')
  mdFiles.set('laboratorio/index.md', pageMdByPath['/laboratorio'] + '\n')
  mdFiles.set('ferramentas/index.md', pageMdByPath['/laboratorio'] + '\n')
  mdFiles.set('repositorio/index.md', pageMdByPath['/repositorio'] + '\n')

  for (const d of catalog.diario) {
    mdFiles.set(
      `diario/${d.slug}.md`,
      `# ${d.title}\n\n> ${d.edition} · ${d.date} · URL: ${d.url}\n>\n> ${d.subtitle}\n\n${d.body}\n`
    )
  }

  for (const a of catalog.aulas) {
    mdFiles.set(
      `repositorio/${a.slug}.md`,
      `# ${a.title}\n\n> Disciplina: ${a.subject} · Público: ${a.grade} · URL: ${a.url}${a.pdfUrl ? ` · PDF: ${a.pdfUrl}` : ''}\n>\n> ${a.description}\n\n${a.body}\n`
    )
  }

  for (const g of catalog.jogos) {
    mdFiles.set(
      `jogos/${g.slug}.md`,
      `# ${g.title}\n\n> URL: ${g.url}\n\n${g.description}\n\n## Destaques\n${g.highlights.map((h) => `- ${h}`).join('\n')}\n`
    )
  }

  for (const t of catalog.ferramentas) {
    const toolMd = `# ${t.title}\n\n> URL: ${t.url} · Categoria: Ferramenta SaaS Local-First / Agent-Native\n\n${t.description}\n\n## Recursos Principais\n${t.highlights.map((h) => `- ${h}`).join('\n')}\n`
    mdFiles.set(`laboratorio/${t.slug}.md`, toolMd)
    mdFiles.set(`ferramentas/${t.slug}.md`, toolMd)
  }

  // Índices e cadernos integrais das 1.452 questões (57 provas)
  const questoesRootLines = [
    `# Banco Oficial de Questões de Matemática Comentadas — Heiss-Lab (${examsData.totalQuestions} Questões em ${examsData.totalProvas} Provas)`,
    '',
    `> Busca instantânea via API: \`GET ${SITE_ORIGIN}/api/v1/knowledge/search?type=questao&q=<termo>&format=markdown\``,
    `> Busca via A2A v1.0: \`POST https://api.heisslab.com.br/a2a/jsonrpc\` (skill \`heisslab.knowledge.search\`)`,
    '',
  ]

  for (const ex of ['enem', 'senai', 'etec']) {
    const bundle = examsData.exams[ex]
    questoesRootLines.push(
      `## ${bundle.info.fullTitle} (${bundle.totalQuestoes} questões · ${bundle.totalProvas} provas)`,
      `- Página interativa: ${SITE_ORIGIN}/repositorio/${ex}`,
      `- Índice Markdown do exame: ${SITE_ORIGIN}/md/questoes/${ex}/index.md`,
      `- Sitemap completo: ${SITE_ORIGIN}/sitemap-questoes-${ex}.xml`,
      ''
    )

    const examIndexLines = [
      `# ${bundle.info.fullTitle} — Índice Completo (${bundle.totalQuestoes} Questões em ${bundle.totalProvas} Provas)`,
      '',
      `> Repositório interativo: ${SITE_ORIGIN}/repositorio/${ex}`,
      `> API de busca: \`GET ${SITE_ORIGIN}/api/v1/knowledge/search?exam=${ex}&q=<termo>&format=markdown\``,
      '',
    ]

    for (const p of bundle.provas) {
      mdFiles.set(`questoes/${ex}/${p.prova}.md`, buildProvaEditionMarkdown(p))
      examIndexLines.push(
        `## ${bundle.info.label} ${p.prova} (${p.totalQuestoes} questões)`,
        `- [Abrir prova no site](${p.canonicalUrl}) · [Ler prova inteira em Markdown (.md)](${p.markdownUrl})`,
        ...p.items.map(
          (q) => `  - [${q.citacaoCurta}](${q.canonicalUrl}) ([.md](${q.markdownUrl})): ${q.enunciado.replace(/\s+/g, ' ').slice(0, 120)}…`
        ),
        ''
      )
    }
    mdFiles.set(`questoes/${ex}/index.md`, examIndexLines.join('\n').trim() + '\n')
  }
  mdFiles.set('questoes/index.md', questoesRootLines.join('\n').trim() + '\n')

  for (const base of [publicDir, distDir]) {
    for (const [relPath, content] of mdFiles.entries()) {
      const fullPath = path.join(base, 'md', relPath)
      fs.mkdirSync(path.dirname(fullPath), { recursive: true })
      fs.writeFileSync(fullPath, content, 'utf-8')
    }
    fs.writeFileSync(path.join(base, 'knowledge-catalog.json'), JSON.stringify(catalog), 'utf-8')
  }

  return { catalog, mdCount: mdFiles.size }
}

function main() {
  if (!fs.existsSync(distDir)) {
    throw new Error(`[SEO Shells] Diretório dist/ não encontrado em ${distDir}. Execute vite build antes.`)
  }

  const baseIndexPath = path.join(distDir, 'index.html')
  if (!fs.existsSync(baseIndexPath)) {
    throw new Error(`[SEO Shells] Arquivo base dist/index.html não encontrado.`)
  }

  const baseHtml = fs.readFileSync(baseIndexPath, 'utf-8')
  const headRegex = /<!-- __HEISSLAB_SEO_HEAD_START__ -->[\s\S]*?<!-- __HEISSLAB_SEO_HEAD_END__ -->/
  if (!headRegex.test(baseHtml)) {
    throw new Error(
      `[SEO Shells] Marcadores __HEISSLAB_SEO_HEAD_START__ / END não encontrados em dist/index.html.`
    )
  }

  const { staticRoutes, lessonRoutes, allRoutes } = loadAllRoutesMeta(rootDir)
  const diaryEntries = extractDiaryEntriesFull(rootDir)
  const videos = extractYoutubeVideosFromContentTs(rootDir)
  const examsData = loadAllExamsFullData()
  const diaryBySlug = new Map(diaryEntries.map((d) => [d.slug, d]))
  const pageMdByPath = buildPageMarkdownMap({
    staticRoutes,
    lessonRoutes,
    diaryEntries,
    videos,
    examsData,
  })

  let generatedShells = 0
  let generatedProvaShells = 0
  let patchedExpoFiles = 0

  // 1. Rotas principais do portal (45 rotas — Full-Text SSG em todas!)
  for (const meta of allRoutes) {
    if (meta.path === '/laboratorio/sekundo') {
      const subAppRel = meta.path.replace(/^\//, '')
      for (const baseFolder of [distDir, publicDir]) {
        const subAppFolder = path.join(baseFolder, subAppRel)
        const indexPath = path.join(subAppFolder, 'index.html')
        let rawExpo = null
        try {
          rawExpo = fs.readFileSync(indexPath, 'utf-8')
        } catch (err) {
          if (err && err.code === 'ENOENT') continue
          throw err
        }
        const enriched = injectIntoExpoHtml(rawExpo, meta)
        fs.writeFileSync(indexPath, enriched, 'utf-8')
        patchedExpoFiles++
      }
      const siblingHtmlPath = path.join(distDir, `${subAppRel}.html`)
      const subAppIndexPath = path.join(distDir, subAppRel, 'index.html')
      if (fs.existsSync(subAppIndexPath)) {
        fs.copyFileSync(subAppIndexPath, siblingHtmlPath)
        continue
      }
    }

    const headBlock = buildHeadTagsBlock(meta)
    const prerenderBody = buildSemanticPrerenderHtml(meta, allRoutes, diaryBySlug, pageMdByPath, examsData)

    const routeHtml = baseHtml
      .replace(headRegex, headBlock)
      .replace('<div id="root"></div>', `<div id="root">${prerenderBody}</div>`)

    if (meta.path === '/') {
      fs.writeFileSync(baseIndexPath, routeHtml, 'utf-8')
      generatedShells++
    } else {
      const cleanRel = meta.path.replace(/^\//, '')
      const routeDir = path.join(distDir, cleanRel)
      fs.mkdirSync(routeDir, { recursive: true })
      fs.writeFileSync(path.join(routeDir, 'index.html'), routeHtml, 'utf-8')
      fs.writeFileSync(path.join(distDir, `${cleanRel}.html`), routeHtml, 'utf-8')
      generatedShells++
    }
  }

  // 2. Shells Full-Text SSG para TODAS as 57 provas oficiais (/repositorio/{exame}/{prova})
  for (const ex of ['enem', 'senai', 'etec']) {
    for (const provaObj of examsData.exams[ex].provas) {
      const html = buildProvaEditionHtmlShell(baseHtml, headRegex, provaObj)
      const rel = path.join('repositorio', ex, provaObj.prova)
      const dir = path.join(distDir, rel)
      fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf-8')
      fs.writeFileSync(path.join(distDir, `${rel}.html`), html, 'utf-8')
      generatedProvaShells++
    }
  }

  // 3. Sitemaps completos (sitemap.xml + sitemap-questoes-{enem,senai,etec}.xml + sitemap-index.xml)
  const today = new Date().toISOString().split('T')[0]
  const portalSitemapEntries = [
    ...allRoutes
      .filter((r) => r.includeInSitemap)
      .map((r) => ({ loc: getCanonicalUrl(r), changefreq: r.changefreq, priority: r.sitemapPriority })),
    ...['enem', 'senai', 'etec'].flatMap((ex) =>
      examsData.exams[ex].provas.map((p) => ({
        loc: p.canonicalUrl,
        changefreq: 'monthly',
        priority: 0.8,
      }))
    ),
  ]
  const sitemapPortalXml = buildUrlSetXml(portalSitemapEntries, today)

  const examSitemapFiles = {}
  for (const ex of ['enem', 'senai', 'etec']) {
    const qEntries = examsData.exams[ex].provas.flatMap((p) =>
      p.items.map((q) => ({
        loc: q.canonicalUrl,
        changefreq: 'yearly',
        priority: 0.7,
      }))
    )
    examSitemapFiles[`sitemap-questoes-${ex}.xml`] = buildUrlSetXml(qEntries, today)
  }

  const sitemapIndexXml = buildSitemapIndexXml(
    [
      `${SITE_ORIGIN}/sitemap.xml`,
      `${SITE_ORIGIN}/sitemap-questoes-enem.xml`,
      `${SITE_ORIGIN}/sitemap-questoes-senai.xml`,
      `${SITE_ORIGIN}/sitemap-questoes-etec.xml`,
    ],
    today
  )

  for (const base of [publicDir, distDir]) {
    fs.writeFileSync(path.join(base, 'sitemap.xml'), sitemapPortalXml, 'utf-8')
    fs.writeFileSync(path.join(base, 'sitemap-index.xml'), sitemapIndexXml, 'utf-8')
    for (const [fname, xml] of Object.entries(examSitemapFiles)) {
      fs.writeFileSync(path.join(base, fname), xml, 'utf-8')
    }
  }

  // 4. Gera llms.txt & llms-full.txt para motores de IA (public/ e dist/)
  const llmsTxt = buildLlmsTxt(staticRoutes, lessonRoutes, diaryEntries, examsData)
  const llmsFullTxt = buildLlmsFullTxt(staticRoutes, lessonRoutes, diaryEntries, pageMdByPath, videos, examsData)
  for (const base of [publicDir, distDir]) {
    fs.writeFileSync(path.join(base, 'llms.txt'), llmsTxt, 'utf-8')
    fs.writeFileSync(path.join(base, 'llms-full.txt'), llmsFullTxt, 'utf-8')
  }

  // 5. Gera espelhos Markdown (/md/**) do site inteiro + 57 provas (1.452 questões) + knowledge-catalog.json
  const { catalog, mdCount } = writeMirrorsAndCatalog({
    staticRoutes,
    lessonRoutes,
    diaryEntries,
    pageMdByPath,
    videos,
    examsData,
  })

  const totalSitemapUrls = portalSitemapEntries.length + examsData.totalQuestions
  console.log(
    `✅ [SEO Shells Full-Text] ${generatedShells} rotas portal + ${generatedProvaShells} provas SSG, ${mdCount} espelhos /md/** (Site inteiro + ${examsData.totalQuestions} questões), ${diaryEntries.length} Diários, ${catalog.aulas.length} aulas, ${videos.length} vídeos, ${patchedExpoFiles} Expo, sitemap-index (${totalSitemapUrls} URLs), llms.txt, llms-full.txt e knowledge-catalog.json atualizados!`
  )
}

main()
