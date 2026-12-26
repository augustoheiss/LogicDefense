// ──────────────────────────────────────────────────────────────────────────────
// scripts/generate-sekundo-og-assets.mjs
// Gera os 23 cartões Open Graph 1200x630 (Sekundo/packages/app/public/og/*.png)
// e os 23 ícones dedicados 128x128 (Sekundo/packages/app/public/icons/routes/*.png)
// no padrão visual Sekundo Sovereign v3 (Obsidian Studio + SVG geométrico nítido).
//
// Os PNGs otimizados (< 250 KB para compatibilidade garantida com WhatsApp) são
// versionados em Sekundo/packages/app/public/ para que o build Docker/CI copie
// os arquivos sem depender de Chromium headless dentro do container.
// Use `--force` para regenerar todos os assets localmente.
// ──────────────────────────────────────────────────────────────────────────────
import fs from 'fs'
import path from 'path'
import {
  SEKUNDO_PRIMARY_ROUTES,
  ROUTE_SVG_ICONS,
} from './sekundo-seo-catalog.mjs'

const rootDir = process.cwd()
const sekundoPublicDir = path.join(rootDir, 'Sekundo', 'packages', 'app', 'public')
const sekundoOgDir = path.join(sekundoPublicDir, 'og')
const sekundoRouteIconsDir = path.join(sekundoPublicDir, 'icons', 'routes')
const forceRegen = process.argv.includes('--force')
const MAX_WHATSAPP_BYTES = 250 * 1024 // 250 KB (limite seguro abaixo dos 300 KB do WhatsApp)

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function getSvgForSlug(slug) {
  return ROUTE_SVG_ICONS[slug] || ROUTE_SVG_ICONS.home
}

function buildSekundoCardHtml(meta, brandIconDataUri) {
  const headline = meta.headline || meta.title.split('·')[0].trim()
  const displayUrl =
    meta.path === '/'
      ? 'sekundo.heisslab.com.br'
      : meta.path === '/s/[id]'
        ? 'sekundo.heisslab.com.br/s/...'
        : `sekundo.heisslab.com.br${meta.path}`

  const svgMarkup = getSvgForSlug(meta.slug)
  const headlineSize =
    headline.length > 36 ? '42px' : headline.length > 26 ? '48px' : '54px'

  const bulletsHtml = (meta.highlights || [])
    .slice(0, 3)
    .map(
      (item) => `
      <div class="bullet">
        <span class="bullet-dot" style="background:${meta.accentColor};box-shadow:0 0 12px ${meta.accentColor}cc"></span>
        <span>${escapeHtml(item)}</span>
      </div>`
    )
    .join('')

  const rightShowcaseHtml =
    meta.useBrandIconShowcase && brandIconDataUri
      ? `<div class="emblem-card emblem-brand">
           <div class="corner tl"></div><div class="corner tr"></div>
           <div class="corner bl"></div><div class="corner br"></div>
           <div class="hero-brand-frame">
             <img class="hero-brand-img" src="${brandIconDataUri}" alt="Sekundo" />
           </div>
           <div class="micro-tag">${escapeHtml(meta.microTag || 'SEKUNDO v3')}</div>
         </div>`
      : `<div class="emblem-card">
           <div class="corner tl"></div><div class="corner tr"></div>
           <div class="corner bl"></div><div class="corner br"></div>
           <div class="emblem-ring">
             <div class="emblem-svg">${svgMarkup}</div>
           </div>
           <div class="micro-tag">${escapeHtml(meta.microTag || 'SEKUNDO ENGINE')}</div>
         </div>`

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1200px;
    height: 630px;
    overflow: hidden;
    background: #090D16;
    font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Inter, Roboto, Helvetica, Arial, sans-serif;
    color: #F8FAFC;
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 44px 54px;
  }
  .bg-grid {
    position: absolute;
    inset: 0;
    background-image:
      linear-gradient(to right, rgba(255,255,255,0.032) 1px, transparent 1px),
      linear-gradient(to bottom, rgba(255,255,255,0.032) 1px, transparent 1px);
    background-size: 40px 40px;
    z-index: 0;
  }
  .glow-1 {
    position: absolute;
    width: 460px;
    height: 460px;
    border-radius: 50%;
    background: radial-gradient(circle, ${meta.accentColor}2e 0%, transparent 66%);
    top: -150px;
    right: -80px;
    z-index: 0;
  }
  .glow-2 {
    position: absolute;
    width: 380px;
    height: 380px;
    border-radius: 50%;
    background: radial-gradient(circle, ${meta.secondaryColor}22 0%, transparent 66%);
    bottom: -150px;
    left: -90px;
    z-index: 0;
  }
  .frame {
    position: absolute;
    inset: 16px;
    border-radius: 26px;
    border: 1.5px solid ${meta.accentColor}4d;
    pointer-events: none;
    z-index: 1;
  }
  .top-accent-line {
    position: absolute;
    top: 16px;
    left: 64px;
    right: 64px;
    height: 3px;
    border-radius: 999px;
    background: linear-gradient(90deg, ${meta.accentColor}, ${meta.secondaryColor}, transparent 85%);
    z-index: 2;
  }
  .top-bar {
    position: relative;
    z-index: 3;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    padding: 8px 18px;
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.92);
    border: 1.5px solid ${meta.accentColor}88;
    color: ${meta.accentColor};
    font-size: 14px;
    font-weight: 800;
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }
  .badge-svg {
    width: 18px;
    height: 18px;
    color: ${meta.accentColor};
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .badge-svg svg { width: 18px; height: 18px; }
  .brand {
    display: flex;
    align-items: center;
    gap: 12px;
    background: rgba(15, 23, 42, 0.88);
    border: 1px solid rgba(255,255,255,0.14);
    padding: 7px 18px 7px 10px;
    border-radius: 999px;
  }
  .brand-thumb {
    width: 34px;
    height: 34px;
    border-radius: 9px;
    overflow: hidden;
    border: 1px solid rgba(245, 158, 11, 0.55);
    background: #090D16;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .brand-thumb img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    transform: scale(1.24);
  }
  .brand-word {
    font-size: 16px;
    font-weight: 900;
    letter-spacing: 0.12em;
    color: #F8FAFC;
  }
  .brand-sep {
    color: rgba(148,163,184,0.45);
    font-weight: 400;
  }
  .brand-sub {
    font-size: 13px;
    font-weight: 600;
    color: #94A3B8;
    letter-spacing: 0.04em;
  }
  .main {
    position: relative;
    z-index: 3;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 44px;
    margin: auto 0;
  }
  .content-col {
    flex: 1;
    max-width: 785px;
  }
  .headline {
    font-size: ${headlineSize};
    font-weight: 900;
    line-height: 1.1;
    letter-spacing: -0.03em;
    color: #FFFFFF;
    margin-bottom: 16px;
    text-wrap: balance;
  }
  .subtitle {
    font-size: 21px;
    font-weight: 500;
    line-height: 1.38;
    color: #CBD5E1;
    margin-bottom: 24px;
  }
  .bullets {
    display: flex;
    flex-direction: column;
    gap: 11px;
  }
  .bullet {
    display: flex;
    align-items: center;
    gap: 12px;
    font-size: 17px;
    font-weight: 600;
    color: #E2E8F0;
  }
  .bullet-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex-shrink: 0;
  }
  .emblem-card {
    position: relative;
    width: 266px;
    height: 266px;
    border-radius: 36px;
    background: #101727;
    border: 1.5px solid ${meta.accentColor}77;
    box-shadow: 0 18px 44px rgba(0,0,0,0.48);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 18px;
    flex-shrink: 0;
  }
  .emblem-brand {
    padding: 18px;
    gap: 14px;
  }
  .hero-brand-frame {
    width: 168px;
    height: 168px;
    border-radius: 34px;
    overflow: hidden;
    border: 2px solid rgba(245, 158, 11, 0.7);
    background: #090D16;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .hero-brand-img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    transform: scale(1.24);
  }
  .emblem-ring {
    width: 148px;
    height: 148px;
    border-radius: 32px;
    background: linear-gradient(145deg, ${meta.accentColor}22 0%, ${meta.secondaryColor}18 100%);
    border: 1.5px solid ${meta.accentColor}66;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .emblem-svg {
    width: 86px;
    height: 86px;
    color: ${meta.accentColor};
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .emblem-svg svg {
    width: 86px;
    height: 86px;
    filter: drop-shadow(0 6px 16px ${meta.accentColor}55);
  }
  .micro-tag {
    font-family: Consolas, 'Cascadia Code', 'Courier New', monospace;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.1em;
    color: #CBD5E1;
    background: rgba(9, 13, 22, 0.85);
    border: 1px solid rgba(255,255,255,0.12);
    padding: 5px 12px;
    border-radius: 999px;
    text-transform: uppercase;
  }
  .corner {
    position: absolute;
    width: 14px;
    height: 14px;
    border-color: ${meta.accentColor}99;
    border-style: solid;
    border-width: 0;
  }
  .corner.tl { top: 14px; left: 14px; border-top-width: 2px; border-left-width: 2px; border-top-left-radius: 6px; }
  .corner.tr { top: 14px; right: 14px; border-top-width: 2px; border-right-width: 2px; border-top-right-radius: 6px; }
  .corner.bl { bottom: 14px; left: 14px; border-bottom-width: 2px; border-left-width: 2px; border-bottom-left-radius: 6px; }
  .corner.br { bottom: 14px; right: 14px; border-bottom-width: 2px; border-right-width: 2px; border-bottom-right-radius: 6px; }
  .footer {
    position: relative;
    z-index: 3;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-top: 16px;
    border-top: 1px solid rgba(255,255,255,0.09);
  }
  .url-pill {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    font-family: Consolas, 'Cascadia Code', 'Courier New', monospace;
    font-size: 17px;
    font-weight: 700;
    color: ${meta.accentColor};
    background: rgba(15, 23, 42, 0.92);
    border: 1px solid ${meta.accentColor}55;
    padding: 7px 16px;
    border-radius: 10px;
  }
  .url-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #10B981;
  }
  .meta-foot {
    font-size: 15px;
    font-weight: 600;
    color: #94A3B8;
    letter-spacing: 0.01em;
  }
</style>
</head>
<body>
  <div class="bg-grid"></div>
  <div class="glow-1"></div>
  <div class="glow-2"></div>
  <div class="frame"></div>
  <div class="top-accent-line"></div>

  <div class="top-bar">
    <div class="badge">
      <span class="badge-svg">${svgMarkup}</span>
      <span>${escapeHtml(meta.badge)}</span>
    </div>
    <div class="brand">
      ${brandIconDataUri ? `<span class="brand-thumb"><img src="${brandIconDataUri}" alt="Sekundo" /></span>` : ''}
      <span class="brand-word">SEKUNDO</span>
      <span class="brand-sep">·</span>
      <span class="brand-sub">HEISS-LAB</span>
    </div>
  </div>

  <div class="main">
    <div class="content-col">
      <h1 class="headline">${escapeHtml(headline)}</h1>
      <p class="subtitle">${escapeHtml(meta.cardSubtitle)}</p>
      <div class="bullets">
        ${bulletsHtml}
      </div>
    </div>
    ${rightShowcaseHtml}
  </div>

  <div class="footer">
    <div class="url-pill">
      <span class="url-dot"></span>
      <span>${escapeHtml(displayUrl)}</span>
    </div>
    <div class="meta-foot">100% Local-First · A2A v1.0 &amp; MCP · Gratuito</div>
  </div>
</body>
</html>`
}

function buildSekundoRouteIconHtml(meta, brandIconDataUri) {
  if (meta.useBrandIconShowcase && brandIconDataUri) {
    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 128px;
    height: 128px;
    background: transparent;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .tile {
    width: 122px;
    height: 122px;
    border-radius: 30px;
    overflow: hidden;
    border: 3px solid #F59E0B;
    background: #090D16;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .tile img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    transform: scale(1.24);
  }
</style>
</head>
<body>
  <div class="tile"><img src="${brandIconDataUri}" alt="Sekundo" /></div>
</body>
</html>`
  }

  const svgMarkup = getSvgForSlug(meta.slug)
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 128px;
    height: 128px;
    background: transparent;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .tile {
    position: relative;
    width: 120px;
    height: 120px;
    border-radius: 30px;
    background: linear-gradient(145deg, #0B1120 0%, #16213A 100%);
    border: 4px solid ${meta.accentColor};
    box-shadow: inset 0 0 24px ${meta.secondaryColor}44;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .icon {
    width: 64px;
    height: 64px;
    color: #F8FAFC;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .icon svg {
    width: 64px;
    height: 64px;
    stroke: ${meta.accentColor};
    stroke-width: 2;
  }
  .brand-dot {
    position: absolute;
    top: 12px;
    right: 12px;
    width: 11px;
    height: 11px;
    border-radius: 50%;
    background: #F59E0B;
    border: 2px solid #0B1120;
  }
</style>
</head>
<body>
  <div class="tile">
    <div class="brand-dot"></div>
    <div class="icon">${svgMarkup}</div>
  </div>
</body>
</html>`
}

async function launchBrowser() {
  const { chromium } = await import('playwright')
  for (const opts of [
    { headless: true, channel: 'chrome' },
    { headless: true, channel: 'msedge' },
    { headless: true },
  ]) {
    try {
      return await chromium.launch(opts)
    } catch {
      // tenta próximo canal disponível
    }
  }
  throw new Error('Nenhum navegador Chromium/Chrome/Edge encontrado pelo Playwright.')
}

async function main() {
  fs.mkdirSync(sekundoOgDir, { recursive: true })
  fs.mkdirSync(sekundoRouteIconsDir, { recursive: true })

  const missingCards = []
  const missingIcons = []

  for (const meta of SEKUNDO_PRIMARY_ROUTES) {
    const ogTarget = path.join(sekundoPublicDir, meta.ogImagePath.replace(/^\//, ''))
    if (forceRegen || !fs.existsSync(ogTarget) || fs.statSync(ogTarget).size < 2000) {
      missingCards.push({ meta, targetFile: ogTarget })
    }
    const iconTarget = path.join(sekundoPublicDir, meta.iconPath.replace(/^\//, ''))
    if (forceRegen || !fs.existsSync(iconTarget) || fs.statSync(iconTarget).size < 300) {
      missingIcons.push({ meta, targetFile: iconTarget })
    }
  }

  if (missingCards.length === 0 && missingIcons.length === 0) {
    console.log(
      `✅ [Sekundo OG Assets] Todos os ${SEKUNDO_PRIMARY_ROUTES.length} cards (1200x630) e ${SEKUNDO_PRIMARY_ROUTES.length} ícones (128x128) já estão prontos em Sekundo/packages/app/public/.`
    )
    return
  }

  console.log(
    `🎨 [Sekundo OG Assets] Gerando ${missingCards.length} cards Open Graph (1200x630) e ${missingIcons.length} ícones (128x128)...`
  )

  // Usa icon-192.png (nítido e leve) para o selo Sekundo, mantendo os PNGs muito abaixo de 250 KB para WhatsApp
  let brandIconDataUri = ''
  const iconCandidates = [
    path.join(sekundoPublicDir, 'icons', 'icon-192.png'),
    path.join(sekundoPublicDir, 'assets', 'images', 'app-icon.png'),
  ]
  for (const candidate of iconCandidates) {
    if (fs.existsSync(candidate)) {
      const b64 = fs.readFileSync(candidate).toString('base64')
      brandIconDataUri = `data:image/png;base64,${b64}`
      break
    }
  }

  const browser = await launchBrowser()
  try {
    if (missingCards.length > 0) {
      const cardPage = await browser.newPage({
        viewport: { width: 1200, height: 630 },
        deviceScaleFactor: 1,
      })
      for (const { meta, targetFile } of missingCards) {
        fs.mkdirSync(path.dirname(targetFile), { recursive: true })
        await cardPage.setContent(buildSekundoCardHtml(meta, brandIconDataUri), {
          waitUntil: 'load',
        })
        await cardPage.screenshot({ path: targetFile, type: 'png' })
        const sizeBytes = fs.statSync(targetFile).size
        const kb = (sizeBytes / 1024).toFixed(1)
        if (sizeBytes > MAX_WHATSAPP_BYTES) {
          throw new Error(
            `Card ${path.basename(targetFile)} excedeu limite WhatsApp (${kb} KB > 250 KB)`
          )
        }
        console.log(`   🖼️  ${path.basename(targetFile)} (${kb} KB)`)
      }
      await cardPage.close()
    }

    if (missingIcons.length > 0) {
      const iconPage = await browser.newPage({
        viewport: { width: 128, height: 128 },
        deviceScaleFactor: 1,
      })
      for (const { meta, targetFile } of missingIcons) {
        fs.mkdirSync(path.dirname(targetFile), { recursive: true })
        await iconPage.setContent(buildSekundoRouteIconHtml(meta, brandIconDataUri), {
          waitUntil: 'load',
        })
        await iconPage.screenshot({ path: targetFile, type: 'png', omitBackground: true })
      }
      await iconPage.close()
    }
  } finally {
    await browser.close()
  }

  console.log(
    `✅ [Sekundo OG Assets] ${missingCards.length} cards (1200x630, todos < 250 KB) e ${missingIcons.length} ícones (128x128) gerados com sucesso!`
  )
}

main().catch((err) => {
  console.error('❌ [Sekundo OG Assets] Falha ao gerar assets:', err)
  process.exit(1)
})
