// ──────────────────────────────────────────────────────────────────────────────
// scripts/generate-sekundo-seo.mjs
// Pós-processador SSG determinístico para o Sekundo Standalone
// (`dist-sekundo-root/` -> https://sekundo.heisslab.com.br/) e para as sub-rotas
// do mirror em `public/laboratorio/sekundo/` e `dist/laboratorio/sekundo/`.
//
// Garantias críticas:
// 1. Injeta Open Graph / Twitter / Title / Favicon IMEDIATAMENTE após
//    `<meta charSet="utf-8"/>` (nos primeiros ~1.5 KB do HTML, ANTES dos 55 KB
//    de CSS inline do Expo) para compatibilidade 100% com o parser do WhatsApp.
// 2. Materializa `s/index.html` para links curtos `/s/:id` com card dedicado.
// 3. Gera `robots.txt`, `sitemap.xml` (com `xmlns:image`), `llms.txt` e
//    `llms-full.txt` na raiz de `dist-sekundo-root/`.
// 4. Preserva `laboratorio/sekundo/index.html` para manter compatibilidade total
//    com `tests/verify_seo_og_shells.mjs` no portal heisslab.com.br.
// ──────────────────────────────────────────────────────────────────────────────
import fs from 'fs'
import path from 'path'
import {
  SEKUNDO_ORIGIN,
  PORTAL_ORIGIN,
  SEKUNDO_SITE_NAME,
  SEKUNDO_PRIMARY_ROUTES,
  ALL_SEKUNDO_ROUTES,
  getSekundoCanonicalUrl,
  getSekundoAbsoluteOgImage,
  buildSekundoRouteJsonLd,
} from './sekundo-seo-catalog.mjs'

const rootDir = process.cwd()
const sekundoRootDir = path.join(rootDir, 'dist-sekundo-root')
const sekundoSubpathDirs = [
  path.join(rootDir, 'public', 'laboratorio', 'sekundo'),
  path.join(rootDir, 'dist', 'laboratorio', 'sekundo'),
]

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * Monta o bloco SEO prioritário que entra imediatamente após `<meta charSet="utf-8"/>`.
 * Note a ordem: title -> description -> og:* -> twitter:* -> canonical/icons -> JSON-LD.
 * Isso garante `og:image` nos primeiros ~1.2 KB do arquivo HTML (< 4 KB WhatsApp rule).
 */
function buildSekundoHeadBlock(meta, { iconPrefix = '' } = {}) {
  const canonicalUrl = getSekundoCanonicalUrl(meta)
  const ogImageUrl = getSekundoAbsoluteOgImage(meta)
  const routeIconHref = `${iconPrefix}${meta.iconPath}`
  const appleIconHref = `${iconPrefix}/icons/icon-192.png`
  const jsonLd = JSON.stringify(buildSekundoRouteJsonLd(meta))

  return `<!-- __SEKUNDO_SEO_HEAD_START__ -->
<title>${escapeHtml(meta.title)}</title>
<meta name="description" content="${escapeHtml(meta.description)}"/>
${meta.keywords ? `<meta name="keywords" content="${escapeHtml(meta.keywords)}"/>\n` : ''}<meta name="author" content="Augusto Heiss"/>
<meta name="robots" content="${escapeHtml(meta.robots)}"/>
<link rel="canonical" href="${escapeHtml(canonicalUrl)}"/>
<link rel="icon" type="image/png" href="${escapeHtml(routeIconHref)}"/>
<link rel="shortcut icon" type="image/png" href="${escapeHtml(routeIconHref)}"/>
<link rel="apple-touch-icon" href="${escapeHtml(appleIconHref)}"/>
<meta property="og:type" content="website"/>
<meta property="og:site_name" content="${escapeHtml(SEKUNDO_SITE_NAME)}"/>
<meta property="og:locale" content="pt_BR"/>
<meta property="og:url" content="${escapeHtml(canonicalUrl)}"/>
<meta property="og:title" content="${escapeHtml(meta.title)}"/>
<meta property="og:description" content="${escapeHtml(meta.description)}"/>
<meta property="og:image" content="${escapeHtml(ogImageUrl)}"/>
<meta property="og:image:secure_url" content="${escapeHtml(ogImageUrl)}"/>
<meta property="og:image:type" content="image/png"/>
<meta property="og:image:width" content="1200"/>
<meta property="og:image:height" content="630"/>
<meta property="og:image:alt" content="${escapeHtml(meta.title)}"/>
<meta name="twitter:card" content="summary_large_image"/>
<meta name="twitter:title" content="${escapeHtml(meta.title)}"/>
<meta name="twitter:description" content="${escapeHtml(meta.description)}"/>
<meta name="twitter:image" content="${escapeHtml(ogImageUrl)}"/>
<script id="route-schema-jsonld" type="application/ld+json">${jsonLd}</script>
<!-- __SEKUNDO_SEO_HEAD_END__ -->`
}

function injectSekundoHeadFirstBytes(htmlContent, meta, options = {}) {
  let updated = htmlContent

  // Garante lang="pt-BR"
  updated = updated.replace(/<html(\s+)lang="en"/i, '<html$1lang="pt-BR"')

  // Remove blocos anteriores (idempotência) e tags duplicadas emitidas pelo Expo/portal
  updated = updated.replace(
    /<!-- __SEKUNDO_SEO_HEAD_START__ -->[\s\S]*?<!-- __SEKUNDO_SEO_HEAD_END__ -->\s*/g,
    ''
  )
  updated = updated.replace(
    /<!-- __HEISSLAB_SEO_HEAD_START__ -->[\s\S]*?<!-- __HEISSLAB_SEO_HEAD_END__ -->\s*/g,
    ''
  )
  updated = updated.replace(/<title[^>]*>[\s\S]*?<\/title>/gi, '')
  updated = updated.replace(/<link\s+rel="(?:icon|shortcut icon|apple-touch-icon|canonical)"[^>]*\/?>/gi, '')

  const headBlock = buildSekundoHeadBlock(meta, options)

  // Insere IMEDIATAMENTE após <meta charSet="utf-8"/> (antes do CSS de ~55 KB do Expo!)
  const charsetRegex = /<meta\s+charSet="utf-8"\s*\/?>/i
  if (charsetRegex.test(updated)) {
    updated = updated.replace(charsetRegex, (match) => `${match}\n${headBlock}`)
  } else if (/<head[^>]*>/i.test(updated)) {
    updated = updated.replace(/<head[^>]*>/i, (match) => `${match}\n${headBlock}`)
  } else {
    updated = `${headBlock}\n${updated}`
  }

  return updated
}

function buildSekundoRobotsTxt() {
  return `# Sekundo Sovereign PWA — Robots & AI/Agent Discovery Policy
# Origin: ${SEKUNDO_ORIGIN}

User-agent: *
Allow: /
Disallow: /api/
Disallow: /signal/
Disallow: /webhooks/
Disallow: /s/
Disallow: /view
Disallow: /coin/login
Disallow: /coin/register
Disallow: /coin/api-test

# Social Preview Crawlers (explicit full access to HTML + OG images + route icons)
User-agent: WhatsApp
Allow: /

User-agent: facebookexternalhit
Allow: /

User-agent: Facebot
Allow: /

User-agent: LinkedInBot
Allow: /

User-agent: Twitterbot
Allow: /

User-agent: TelegramBot
Allow: /

User-agent: Discordbot
Allow: /

User-agent: Slackbot
Allow: /

# Search & AI Answer Engines
User-agent: Googlebot
Allow: /

User-agent: Bingbot
Allow: /

User-agent: GPTBot
Allow: /

User-agent: OAI-SearchBot
Allow: /

User-agent: ChatGPT-User
Allow: /

User-agent: ClaudeBot
Allow: /

User-agent: PerplexityBot
Allow: /

User-agent: Google-Extended
Allow: /

User-agent: Applebot-Extended
Allow: /

Sitemap: ${SEKUNDO_ORIGIN}/sitemap.xml
`
}

function buildSekundoSitemapXml() {
  const today = new Date().toISOString().split('T')[0]
  const indexable = SEKUNDO_PRIMARY_ROUTES.filter((r) => r.includeInSitemap)

  const urls = indexable
    .map((r) => {
      const loc = getSekundoCanonicalUrl(r)
      const imgLoc = getSekundoAbsoluteOgImage(r)
      return `  <url>
    <loc>${escapeHtml(loc)}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${r.changefreq}</changefreq>
    <priority>${r.sitemapPriority.toFixed(2)}</priority>
    <image:image>
      <image:loc>${escapeHtml(imgLoc)}</image:loc>
      <image:title>${escapeHtml(r.title)}</image:title>
    </image:image>
  </url>`
    })
    .join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urls}
</urlset>
`
}

function buildSekundoLlmsTxt() {
  const indexable = SEKUNDO_PRIMARY_ROUTES.filter((r) => r.includeInSitemap)
  const routeLines = indexable
    .map((r) => `- [${r.title}](${getSekundoCanonicalUrl(r)}): ${r.description}`)
    .join('\n')

  return `# Sekundo — Workspace Soberano Local-First & Agent-Native OS

> Aplicativo Web PWA gratuito e Local-First desenvolvido no ecossistema Heiss-Lab (${SEKUNDO_ORIGIN}). Combina 10 engines determinísticas (Finanças Coin-Engine, Mapas CAD 2D/GIS, Gestão de Territórios, Escalas & WhatsApp, Estúdio Documental YAML-PDF, Comando de Incidentes ICS, Mesa de Corte Régie e Torneios Suíços) com interoperabilidade nativa para agentes de IA via protocolo A2A v1.0, MCP e Passaporte criptográfico did:key.

## Arquitetura & Privacidade
- **100% Local-First**: os dados do usuário residem no dispositivo (IndexedDB) com funcionamento offline completo.
- **Zero-Knowledge & Soberania**: sincronização opcional via Google Drive privado do próprio usuário (\`/share\`, \`/drive\`) ou P2P WebRTC criptografado ponta a ponta (\`/p2p-sync\`).
- **90/10 Determinístico & BYOK-Only**: operações de rotina consomem 0 tokens de LLM; recursos de IA utilizam exclusivamente a chave do próprio usuário (BYOK) ou conexão via agentes externos.

## Descoberta para Agentes de IA (A2A v1.0, MCP & OpenAPI)
- [Agent Card A2A v1.0](${SEKUNDO_ORIGIN}/.well-known/agent-card.json): Descoberta oficial de capacidades, endpoints JSON-RPC 2.0, extensões OpenRide RFC-0002 e esquema de segurança.
- [Agent Card Alias A2A v0.3](${SEKUNDO_ORIGIN}/.well-known/agent.json): Alias de compatibilidade apontando para o mesmo Agent Card oficial.
- [A2A Health & Skills](${SEKUNDO_ORIGIN}/a2a/health): Verificação de prontidão do gateway A2A.
- \`POST ${SEKUNDO_ORIGIN}/a2a/jsonrpc\`: Endpoint JSON-RPC 2.0 suportando \`message/send\`, \`tasks/get\` e \`tasks/cancel\` (ações: \`sekundo.capabilities\`, \`sekundo.openride.bridge_spec\`, \`sekundo.finance.summary\`, \`sekundo.finance.context\`, \`sekundo.ritual.propose\`, \`sekundo.ritual.approve\`).
- [OpenAPI 3.1](${SEKUNDO_ORIGIN}/api/v1/openapi.json): Especificação REST unificada (Coin-Engine Finance API e Compilador PDF).
- **MCP Server**: \`npx -y @heisslab/sekundo-mcp\` (23 ferramentas determinísticas para Claude, Antigravity, Cursor e clientes MCP).
- [Documentação Completa para LLMs (llms-full.txt)](${SEKUNDO_ORIGIN}/llms-full.txt): Especificação técnica detalhada de todas as engines, formatos e contratos A2A.
- [Ecossistema Heiss-Lab](${PORTAL_ORIGIN}/llms.txt): Portal educacional, jogos cognitivos e CV Maker 4.0.

## Engines e Rotas Canônicas do Sekundo
${routeLines}
`
}

function buildSekundoLlmsFullTxt() {
  const indexable = SEKUNDO_PRIMARY_ROUTES.filter((r) => r.includeInSitemap)
  const sections = indexable
    .map(
      (r) => `### ${r.title}
- URL: ${getSekundoCanonicalUrl(r)}
- Categoria: ${r.badge} (${r.schemaCategory})
- Preview Open Graph: ${getSekundoAbsoluteOgImage(r)}
- Descrição: ${r.description}
- Destaques:
${(r.highlights || []).map((h) => `  - ${h}`).join('\n')}`
    )
    .join('\n\n')

  return `# Sekundo — Especificação Técnica Completa para Agentes & Motores de IA

> Origem canônica: ${SEKUNDO_ORIGIN}
> Autor & Organização: Augusto Heiss · Heiss-Lab (${PORTAL_ORIGIN})
> Modelo de Distribuição: PWA Web instalável, 100% gratuito, sem paywall, Local-First e BYOK-Only.

## 1. Filosofia Arquitetural (90/10 Determinístico)
O Sekundo executa 90% da inteligência operacional por meio de algoritmos matemáticos determinísticos no cliente (0 tokens de LLM, latência < 10 ms, 100% auditável e offline), reservando modelos de linguagem para orquestração externa via **A2A v1.0**, **MCP** ou chave própria (**BYOK**).

- **Persistência Local**: IndexedDB + motor **HLC CRDT** (Hybrid Logical Clock) para convergência sem perda de dados entre múltiplos dispositivos.
- **Privacidade & LGPD**: Zero PII em logs de servidor; relay WebRTC Zero-Knowledge (\`/signal/*\`); armazenamento em nuvem opcional direto na planilha Google Drive privada do usuário.
- **Governança HITL (Human-in-the-Loop)**: Ações de escrita propostas por agentes entram em estado \`INPUT_REQUIRED\` até confirmação explícita do humano no Cockpit Hoje ou Agent Hub.

## 2. Contratos de Interoperabilidade para Agentes (A2A v1.0, OpenRide & MCP)
- **Discovery A2A v1.0**: \`GET ${SEKUNDO_ORIGIN}/.well-known/agent-card.json\`
- **Discovery A2A v0.3 Alias**: \`GET ${SEKUNDO_ORIGIN}/.well-known/agent.json\`
- **Gateway JSON-RPC 2.0**: \`POST ${SEKUNDO_ORIGIN}/a2a/jsonrpc\`
  - Métodos suportados: \`message/send\`, \`tasks/get\`, \`tasks/cancel\`
  - Ações determinísticas (\`Part.data\` JSON):
    - \`sekundo.capabilities\`: contrato legível por máquina das engines e ferramentas MCP.
    - \`sekundo.openride.bridge_spec\`: especificação de interoperabilidade OpenRide RFC-0002 (\`did:key\`, roles \`x.sekundo.*\`, ponte financeira \`/api/v1/finance\`).
    - \`sekundo.finance.summary\`: resumo financeiro em tempo real (requer header \`X-Spreadsheet-Key\`).
    - \`sekundo.finance.context\`: contexto DRE em Markdown (requer header \`X-Spreadsheet-Key\`).
    - \`sekundo.ritual.propose\`: cria tarefa HITL em \`INPUT_REQUIRED\`.
    - \`sekundo.ritual.approve\`: aprova tarefa HITL para \`COMPLETED\`.
- **Servidor MCP**: \`npx -y @heisslab/sekundo-mcp\` (transporte \`stdio\`, 23 ferramentas, 5 recursos e 4 prompts).
- **OpenAPI 3.1**: \`GET ${SEKUNDO_ORIGIN}/api/v1/openapi.json\`
- **Passaporte Criptográfico**: Identidade descentralizada \`did:key\` (Ed25519) gerenciável em \`${SEKUNDO_ORIGIN}/agent-hub\`.

## 3. Formatos Abertos Suportados
- **Documentos**: \`.sdoc.yaml\` (YAML estruturado) ⇄ PDF vetorial (A4/Letter, AcroForm, Fichas 4-Up).
- **Dados Tabulares**: \`.csv\`, \`.xlsx\`, Google Sheets privado (via OAuth do próprio usuário).
- **Geoespacial / Cartografia**: \`.kml\`, \`.kmz\`, \`.geojson\`, polígonos CAD 2D locais.
- **Sincronização**: WebRTC DataChannel E2EE + pacotes JSON cifrados localmente.

## 4. Catálogo Completo de Engines e Rotas Canônicas

${sections}
`
}

function readFileIfExists(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf-8')
  } catch (err) {
    if (err && err.code === 'ENOENT') return null
    throw err
  }
}

function processSekundoDirectory(targetDir, { isRootStandalone }) {
  if (!fs.existsSync(targetDir)) return { enrichedCount: 0, skipped: true }

  const iconPrefix = isRootStandalone ? '' : '/laboratorio/sekundo'
  let enrichedCount = 0

  for (const meta of ALL_SEKUNDO_ROUTES) {
    // No mirror /laboratorio/sekundo, preserva index.html para não conflitar com
    // generate-seo-shells.mjs e tests/verify_seo_og_shells.mjs do portal heisslab.com.br
    if (!isRootStandalone && meta.path === '/') {
      continue
    }

    const htmlPath = path.join(targetDir, meta.htmlFile)
    const rawHtml = readFileIfExists(htmlPath)
    if (rawHtml === null) {
      continue
    }

    const enriched = injectSekundoHeadFirstBytes(rawHtml, meta, { iconPrefix })
    fs.writeFileSync(htmlPath, enriched, 'utf-8')
    enrichedCount++
  }

  // Materializa s/index.html para links curtos /s/<qualquer-id>
  const sharedMeta = SEKUNDO_PRIMARY_ROUTES.find((r) => r.path === '/s/[id]')
  if (sharedMeta) {
    const sDir = path.join(targetDir, 's')
    const baseSharedHtml =
      readFileIfExists(path.join(sDir, '[id].html')) ??
      readFileIfExists(path.join(targetDir, 'index.html'))
    if (baseSharedHtml !== null) {
      fs.mkdirSync(sDir, { recursive: true })
      const enrichedShared = injectSekundoHeadFirstBytes(baseSharedHtml, sharedMeta, {
        iconPrefix,
      })
      fs.writeFileSync(path.join(sDir, 'index.html'), enrichedShared, 'utf-8')
      enrichedCount++
    }
  }

  // Arquivos de descoberta de robôs, busca e agentes na raiz do domínio standalone
  if (isRootStandalone) {
    fs.writeFileSync(path.join(targetDir, 'robots.txt'), buildSekundoRobotsTxt(), 'utf-8')
    fs.writeFileSync(path.join(targetDir, 'sitemap.xml'), buildSekundoSitemapXml(), 'utf-8')
    fs.writeFileSync(path.join(targetDir, 'llms.txt'), buildSekundoLlmsTxt(), 'utf-8')
    fs.writeFileSync(path.join(targetDir, 'llms-full.txt'), buildSekundoLlmsFullTxt(), 'utf-8')
  }

  return { enrichedCount, skipped: false }
}

function main() {
  let rootResult = { enrichedCount: 0, skipped: true }
  if (fs.existsSync(sekundoRootDir)) {
    rootResult = processSekundoDirectory(sekundoRootDir, { isRootStandalone: true })
    console.log(
      `✅ [Sekundo SEO] dist-sekundo-root/: ${rootResult.enrichedCount} HTMLs enriquecidos (first-bytes OG + JSON-LD + ícones) + robots.txt, sitemap.xml, llms.txt e llms-full.txt gravados!`
    )
  } else {
    console.warn(
      `⚠️ [Sekundo SEO] dist-sekundo-root/ não encontrado (${sekundoRootDir}); pulando raiz standalone.`
    )
  }

  let subpathTotal = 0
  for (const subDir of sekundoSubpathDirs) {
    const res = processSekundoDirectory(subDir, { isRootStandalone: false })
    if (!res.skipped) {
      subpathTotal += res.enrichedCount
    }
  }
  if (subpathTotal > 0) {
    console.log(
      `✅ [Sekundo SEO] Sub-rotas /laboratorio/sekundo/*: ${subpathTotal} arquivos HTML enriquecidos com cards e ícones próprios (index.html preservado para o portal).`
    )
  }
}

main()
