// ──────────────────────────────────────────────────────────────────────────────
// tests/verify_sekundo_seo_og.mjs — Auditoria Reality Checker do Sekundo Standalone
// Valida dist-sekundo-root/ (https://sekundo.heisslab.com.br/) contra:
//   • Presença de <title>, description, canonical, og:*, twitter:*, icon e JSON-LD
//   • Regra First-Bytes WhatsApp: og:image obrigatoriamente nos primeiros 4096 bytes
//   • Dimensão exata PNG IHDR: 1200x630 para todos os cards OG e 128x128 para ícones
//   • Limite de peso WhatsApp: todos os cards OG < 300 KB (< 250 KB recomendado)
//   • Zero canibalização de <title> ou canonical entre rotas indexáveis
//   • Validade de robots.txt, sitemap.xml (com image:loc), llms.txt, llms-full.txt e s/index.html
// ──────────────────────────────────────────────────────────────────────────────
import fs from 'fs'
import path from 'path'
import {
  SEKUNDO_ORIGIN,
  SEKUNDO_PRIMARY_ROUTES,
  ALL_SEKUNDO_ROUTES,
  getSekundoCanonicalUrl,
  getSekundoAbsoluteOgImage,
} from '../scripts/sekundo-seo-catalog.mjs'

const rootDir = process.cwd()
const sekundoRootDir = path.join(rootDir, 'dist-sekundo-root')
const MAX_OG_IMAGE_OFFSET_BYTES = 4096
const MAX_OG_FILE_BYTES = 300 * 1024

function extractAttr(html, regex) {
  const m = html.match(regex)
  return m ? m[1] : null
}

const HTML_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"' }

function unescapeHtml(str = '') {
  return String(str).replace(/&(amp|lt|gt|quot);/g, (_, key) => HTML_ENTITIES[key])
}

function readPngDimensions(filePath) {
  const buf = fs.readFileSync(filePath)
  const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  if (buf.length < 24 || !buf.subarray(0, 8).equals(pngSig)) {
    return null
  }
  const width = buf.readUInt32BE(16)
  const height = buf.readUInt32BE(20)
  return { width, height, bytes: buf.length }
}

function main() {
  if (!fs.existsSync(sekundoRootDir)) {
    console.error(`❌ [Sekundo Reality Checker] dist-sekundo-root/ não existe em ${sekundoRootDir}. Rode npm run build primeiro.`)
    process.exit(1)
  }

  const errors = []
  const seenTitles = new Map()
  const seenCanonicals = new Map()
  const checkedOgFiles = new Set()
  const checkedIconFiles = new Set()

  console.log(
    `🔍 [Sekundo Reality Checker] Auditando ${ALL_SEKUNDO_ROUTES.length} rotas + s/index.html + robôs em dist-sekundo-root/...`
  )

  for (const meta of ALL_SEKUNDO_ROUTES) {
    const htmlPath = path.join(sekundoRootDir, meta.htmlFile)
    if (!fs.existsSync(htmlPath)) {
      errors.push(`❌ HTML ausente para rota ${meta.path}: ${meta.htmlFile}`)
      continue
    }

    const htmlBuf = fs.readFileSync(htmlPath)
    const html = htmlBuf.toString('utf-8')
    const expectedCanonical = getSekundoCanonicalUrl(meta)
    const expectedOgImage = getSekundoAbsoluteOgImage(meta)

    const actualTitle = unescapeHtml(extractAttr(html, /<title>([\s\S]*?)<\/title>/i) || '')
    const actualDesc = unescapeHtml(
      extractAttr(html, /<meta\s+name="description"\s+content="([^"]+)"/i) || ''
    )
    const actualCanonical = unescapeHtml(
      extractAttr(html, /<link\s+rel="canonical"\s+href="([^"]+)"/i) || ''
    )
    const actualIcon = unescapeHtml(
      extractAttr(html, /<link\s+rel="icon"[^>]*href="([^"]+)"/i) || ''
    )
    const actualOgTitle = unescapeHtml(
      extractAttr(html, /<meta\s+property="og:title"\s+content="([^"]+)"/i) || ''
    )
    const actualOgDesc = unescapeHtml(
      extractAttr(html, /<meta\s+property="og:description"\s+content="([^"]+)"/i) || ''
    )
    const actualOgUrl = unescapeHtml(
      extractAttr(html, /<meta\s+property="og:url"\s+content="([^"]+)"/i) || ''
    )
    const actualOgImage = unescapeHtml(
      extractAttr(html, /<meta\s+property="og:image"\s+content="([^"]+)"/i) || ''
    )
    const actualTwitterCard = unescapeHtml(
      extractAttr(html, /<meta\s+name="twitter:card"\s+content="([^"]+)"/i) || ''
    )

    if (actualTitle !== meta.title) {
      errors.push(`❌ [${meta.path}] <title> divergente: "${actualTitle}" !== "${meta.title}"`)
    }
    if (actualDesc !== meta.description) {
      errors.push(`❌ [${meta.path}] description divergente`)
    }
    if (actualCanonical !== expectedCanonical) {
      errors.push(`❌ [${meta.path}] canonical divergente: "${actualCanonical}" !== "${expectedCanonical}"`)
    }
    if (actualIcon !== meta.iconPath) {
      errors.push(`❌ [${meta.path}] favicon divergente: "${actualIcon}" !== "${meta.iconPath}"`)
    }
    if (actualOgTitle !== meta.title) {
      errors.push(`❌ [${meta.path}] og:title divergente`)
    }
    if (actualOgDesc !== meta.description) {
      errors.push(`❌ [${meta.path}] og:description divergente`)
    }
    if (actualOgUrl !== expectedCanonical) {
      errors.push(`❌ [${meta.path}] og:url divergente: "${actualOgUrl}" !== "${expectedCanonical}"`)
    }
    if (actualOgImage !== expectedOgImage) {
      errors.push(`❌ [${meta.path}] og:image divergente: "${actualOgImage}" !== "${expectedOgImage}"`)
    }
    if (actualTwitterCard !== 'summary_large_image') {
      errors.push(`❌ [${meta.path}] twitter:card não é summary_large_image`)
    }

    // Regra First-Bytes WhatsApp: og:image precisa aparecer antes do byte 4096!
    const ogImgByteOffset = htmlBuf.indexOf(Buffer.from('property="og:image"', 'utf-8'))
    if (ogImgByteOffset < 0 || ogImgByteOffset > MAX_OG_IMAGE_OFFSET_BYTES) {
      errors.push(
        `❌ [${meta.path}] og:image fora da janela WhatsApp First-Bytes (offset=${ogImgByteOffset} > ${MAX_OG_IMAGE_OFFSET_BYTES})`
      )
    }

    // JSON-LD válido
    const jsonLdRaw = extractAttr(
      html,
      /<script\s+id="route-schema-jsonld"\s+type="application\/ld\+json">\s*([\s\S]*?)\s*<\/script>/i
    )
    if (!jsonLdRaw) {
      errors.push(`❌ [${meta.path}] JSON-LD ausente`)
    } else {
      try {
        JSON.parse(jsonLdRaw)
      } catch (e) {
        errors.push(`❌ [${meta.path}] JSON-LD inválido: ${e.message}`)
      }
    }

    // Valida PNG do card OG (1200x630 e < 300 KB)
    if (!checkedOgFiles.has(meta.ogImagePath)) {
      checkedOgFiles.add(meta.ogImagePath)
      const ogDisk = path.join(sekundoRootDir, meta.ogImagePath.replace(/^\//, ''))
      if (!fs.existsSync(ogDisk)) {
        errors.push(`❌ Card OG ausente em dist-sekundo-root: ${meta.ogImagePath}`)
      } else {
        const dim = readPngDimensions(ogDisk)
        if (!dim || dim.width !== 1200 || dim.height !== 630) {
          errors.push(
            `❌ Card OG ${meta.ogImagePath} com dimensão inválida: ${dim ? `${dim.width}x${dim.height}` : 'não-PNG'} (esperado 1200x630)`
          )
        } else if (dim.bytes > MAX_OG_FILE_BYTES) {
          errors.push(
            `❌ Card OG ${meta.ogImagePath} excede limite WhatsApp (${(dim.bytes / 1024).toFixed(1)} KB > 300 KB)`
          )
        }
      }
    }

    // Valida PNG do ícone da rota (128x128)
    if (!checkedIconFiles.has(meta.iconPath)) {
      checkedIconFiles.add(meta.iconPath)
      const iconDisk = path.join(sekundoRootDir, meta.iconPath.replace(/^\//, ''))
      if (!fs.existsSync(iconDisk)) {
        errors.push(`❌ Ícone de rota ausente em dist-sekundo-root: ${meta.iconPath}`)
      } else {
        const dim = readPngDimensions(iconDisk)
        if (!dim || dim.width !== 128 || dim.height !== 128) {
          errors.push(
            `❌ Ícone ${meta.iconPath} com dimensão inválida: ${dim ? `${dim.width}x${dim.height}` : 'não-PNG'} (esperado 128x128)`
          )
        }
      }
    }

    // Anti-canibalização em rotas indexáveis
    if (meta.includeInSitemap) {
      if (seenTitles.has(actualTitle)) {
        errors.push(`❌ Canibalização de <title> entre ${meta.path} e ${seenTitles.get(actualTitle)}`)
      }
      seenTitles.set(actualTitle, meta.path)

      if (seenCanonicals.has(actualCanonical)) {
        errors.push(
          `❌ Canibalização de canonical entre ${meta.path} e ${seenCanonicals.get(actualCanonical)}`
        )
      }
      seenCanonicals.set(actualCanonical, meta.path)
    }
  }

  // Valida s/index.html para links curtos /s/:id
  const shortShellPath = path.join(sekundoRootDir, 's', 'index.html')
  if (!fs.existsSync(shortShellPath)) {
    errors.push('❌ dist-sekundo-root/s/index.html não encontrado para /s/:id')
  } else {
    const shortBuf = fs.readFileSync(shortShellPath)
    const shortHtml = shortBuf.toString('utf-8')
    if (!shortHtml.includes(`${SEKUNDO_ORIGIN}/og/sekundo-shared-scope.png`)) {
      errors.push('❌ s/index.html não aponta para /og/sekundo-shared-scope.png')
    }
    const offset = shortBuf.indexOf(Buffer.from('property="og:image"', 'utf-8'))
    if (offset < 0 || offset > MAX_OG_IMAGE_OFFSET_BYTES) {
      errors.push(`❌ s/index.html og:image fora da janela First-Bytes (offset=${offset})`)
    }
  }

  // Valida robots.txt
  const robotsPath = path.join(sekundoRootDir, 'robots.txt')
  if (!fs.existsSync(robotsPath)) {
    errors.push('❌ dist-sekundo-root/robots.txt não encontrado')
  } else {
    const robots = fs.readFileSync(robotsPath, 'utf-8')
    for (const token of ['WhatsApp', 'Googlebot', 'OAI-SearchBot', `Sitemap: ${SEKUNDO_ORIGIN}/sitemap.xml`]) {
      if (!robots.includes(token)) {
        errors.push(`❌ robots.txt sem diretiva obrigatória: ${token}`)
      }
    }
  }

  // Valida sitemap.xml + image:loc
  const sitemapPath = path.join(sekundoRootDir, 'sitemap.xml')
  if (!fs.existsSync(sitemapPath)) {
    errors.push('❌ dist-sekundo-root/sitemap.xml não encontrado')
  } else {
    const sitemap = fs.readFileSync(sitemapPath, 'utf-8')
    if (!sitemap.includes('xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"')) {
      errors.push('❌ sitemap.xml sem namespace xmlns:image')
    }
    for (const meta of SEKUNDO_PRIMARY_ROUTES.filter((r) => r.includeInSitemap)) {
      const loc = `<loc>${getSekundoCanonicalUrl(meta)}</loc>`
      const img = `<image:loc>${getSekundoAbsoluteOgImage(meta)}</image:loc>`
      if (!sitemap.includes(loc)) {
        errors.push(`❌ Rota ausente no sitemap.xml: ${loc}`)
      }
      if (!sitemap.includes(img)) {
        errors.push(`❌ Imagem OG ausente no sitemap.xml: ${img}`)
      }
    }
  }

  // Valida llms.txt e llms-full.txt
  for (const [name, minBytes] of [
    ['llms.txt', 1000],
    ['llms-full.txt', 2500],
  ]) {
    const p = path.join(sekundoRootDir, name)
    if (!fs.existsSync(p) || fs.statSync(p).size < minBytes) {
      errors.push(`❌ dist-sekundo-root/${name} ausente ou incompleto`)
    }
  }

  if (errors.length > 0) {
    console.error(`\n🚨 [Sekundo Reality Checker] FALHA NA AUDITORIA (${errors.length} erros):`)
    errors.forEach((e) => console.error('  ', e))
    process.exit(1)
  }

  console.log('✅ [Sekundo Reality Checker] 100% APROVADO:')
  console.log(`   • ${ALL_SEKUNDO_ROUTES.length} rotas + s/index.html com og:image nos primeiros < 4 KB (WhatsApp First-Bytes).`)
  console.log(`   • ${checkedOgFiles.size} cards PNG 1200x630 (todos < 300 KB) e ${checkedIconFiles.size} ícones PNG 128x128 validados via header IHDR.`)
  console.log(`   • Zero canibalização entre ${seenCanonicals.size} rotas canônicas.`)
  console.log('   • robots.txt, sitemap.xml (com xmlns:image), llms.txt e llms-full.txt 100% válidos.')
}

main()
