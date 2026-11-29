import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const PORT = 5195
const BASE_URL = `http://127.0.0.1:${PORT}`

const CURVA_CUSTOM = [
  { bonus: 512, cred: 6, mad: 16, our: 8, selo: '+512' },
  { bonus: 256, cred: 5, mad: 14, our: 7, selo: '+256 (2ª)' },
  { bonus: 128, cred: 4, mad: 12, our: 6, selo: '+128 (3ª)' },
  { bonus: 64, cred: 3, mad: 10, our: 5, selo: '+64 (4ª)' },
  { bonus: 32, cred: 2, mad: 8, our: 4, selo: '+32 (5ª)' },
  { bonus: 16, cred: 2, mad: 6, our: 3, selo: '+16 (6ª)' },
  { bonus: 8, cred: 1, mad: 4, our: 2, selo: '+8 (7ª)' },
  { bonus: 4, cred: 1, mad: 2, our: 1, selo: '+4 (mín.)' },
  { bonus: 4, cred: 1, mad: 2, our: 1, selo: '+4 (mín.)' },
]

function assert(condicao, mensagem) {
  if (!condicao) {
    throw new Error(`E2E B5 falhou: ${mensagem}`)
  }
}

async function esperarServidor(url, timeoutMs = 30000) {
  const limite = Date.now() + timeoutMs
  while (Date.now() < limite) {
    try {
      const resp = await fetch(url)
      if (resp.status === 200) return
    } catch {
      // Aguarda Vite preview inicializar
    }
    await new Promise((r) => setTimeout(r, 300))
  }
  throw new Error(`Vite preview não respondeu em ${url} dentro de ${timeoutMs}ms`)
}

function registrarErrosPagina(page, rotulo, errosConsole, errosPagina) {
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errosConsole.push(`[${rotulo}] ${msg.text()}`)
    }
  })
  page.on('pageerror', (err) => {
    errosPagina.push(`[${rotulo}] ${err.message}`)
  })
}

async function assertSemOverflow(page, rotulo) {
  const metricas = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    overflowPx: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
  }))
  assert(
    metricas.overflowPx === 0,
    `Overflow horizontal detectado em ${rotulo}: ${JSON.stringify(metricas)}`,
  )
}

async function esperarTexto(locator, trechoEsperado, timeout = 15000) {
  await locator.waitFor({ state: 'visible', timeout })
  const inicio = Date.now()
  while (Date.now() - inicio < timeout) {
    const txt = (await locator.textContent()) ?? ''
    if (txt.includes(trechoEsperado)) return txt
    await new Promise((r) => setTimeout(r, 80))
  }
  const finalTxt = (await locator.textContent()) ?? ''
  throw new Error(`Timeout esperando "${trechoEsperado}"; texto atual: "${finalTxt}"`)
}

async function esperarEventosIdb(page, itemId, superficiesNecessarias, timeoutMs = 10000) {
  await page.waitForFunction(
    async ({ alvoItem, sups }) => {
      try {
        const db = await new Promise((resolve, reject) => {
          const req = indexedDB.open('ld_ilha_estudo_v2', 1)
          req.onsuccess = () => resolve(req.result)
          req.onerror = () => reject(req.error)
        })
        if (!db.objectStoreNames.contains('eventos')) {
          db.close()
          return false
        }
        const eventos = await new Promise((resolve, reject) => {
          const tx = db.transaction(['eventos'], 'readonly')
          const req = tx.objectStore('eventos').getAll()
          req.onsuccess = () => resolve(req.result)
          req.onerror = () => reject(req.error)
        })
        db.close()
        const encontrados = new Set(
          eventos
            .filter((ev) => ev && ev.itemId === alvoItem && ev.tipo === 'acerto')
            .map((ev) => ev.superficie),
        )
        return sups.every((s) => encontrados.has(s))
      } catch {
        return false
      }
    },
    { alvoItem: itemId, sups: superficiesNecessarias },
    { timeout: timeoutMs },
  )
}

async function run() {
  const __dirname = path.dirname(fileURLToPath(import.meta.url))
  const repoRoot = path.resolve(__dirname, '..')
  const viteBin = path.join(repoRoot, 'node_modules', 'vite', 'bin', 'vite.js')
  const evidDir = path.join(repoRoot, 'src', 'games', 'LogicBattle', 'master-plan', 'evidencias', 'b5')
  fs.mkdirSync(evidDir, { recursive: true })

  const serverProc = spawn(
    process.execPath,
    [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
    {
      cwd: repoRoot,
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  )

  const errosConsole = []
  const errosPagina = []
  let browser = null

  try {
    await esperarServidor(`${BASE_URL}/`)
    browser = await chromium.launch({ headless: true })

    // Contexto Desktop principal compartilhado (Cenários 1, 2 e 4 — persiste ld_ilha_estudo_v2)
    const ctxDesktop = await browser.newContext({ viewport: { width: 1280, height: 960 } })
    const pageDesktop = await ctxDesktop.newPage()
    registrarErrosPagina(pageDesktop, 'desktop', errosConsole, errosPagina)

    // ─── Cenário 1: /repositorio (Desktop 1280×960 + Mobile 390×844) ─────────────────────────
    await pageDesktop.goto(`${BASE_URL}/repositorio`, { waitUntil: 'networkidle', timeout: 45000 })
    const cardEnem = pageDesktop.getByTestId('repo-card-enem')
    const cardSenai = pageDesktop.getByTestId('repo-card-senai')
    const cardEtec = pageDesktop.getByTestId('repo-card-etec')
    await cardEnem.waitFor({ state: 'visible' })
    await cardSenai.waitFor({ state: 'visible' })
    await cardEtec.waitFor({ state: 'visible' })

    assert(((await cardEnem.textContent()) ?? '').includes('803'), 'Card ENEM deve exibir 803 questões')
    assert(((await cardSenai.textContent()) ?? '').includes('534'), 'Card SENAI deve exibir 534 questões')
    assert(((await cardEtec.textContent()) ?? '').includes('115'), 'Card ETEC deve exibir 115 questões')

    const textoHub = await pageDesktop.locator('.repo-hero').textContent()
    assert(textoHub?.includes('1.452'), 'Hub deve exibir 1.452 Questões Oficiais')
    assert(textoHub?.includes('18'), 'Hub deve preservar as 18 aulas existentes')

    await assertSemOverflow(pageDesktop, 'hub_repositorio_desktop')
    await pageDesktop.screenshot({ path: path.join(evidDir, 'b5_hub_repositorio_desktop.png') })

    // Verifica dropdown Repositório no cabeçalho
    const itemRepoNav = pageDesktop.locator('.navbar__item-dropdown').filter({ hasText: 'Repositório' })
    await itemRepoNav.hover()
    await pageDesktop.locator('.navbar__dropdown-menu a[href="/repositorio/enem"]').waitFor({ state: 'visible' })
    assert(
      (await pageDesktop.locator('.navbar__dropdown-menu a[href="/repositorio/senai"]').count()) >= 1 &&
        (await pageDesktop.locator('.navbar__dropdown-menu a[href="/repositorio/etec"]').count()) >= 1,
      'Dropdown de Repositório deve listar ENEM, SENAI e ETEC',
    )

    const ctxMobileHub = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const pageMobileHub = await ctxMobileHub.newPage()
    registrarErrosPagina(pageMobileHub, 'hub_mobile', errosConsole, errosPagina)
    await pageMobileHub.goto(`${BASE_URL}/repositorio`, { waitUntil: 'networkidle', timeout: 45000 })
    await pageMobileHub.getByTestId('repo-card-enem').waitFor({ state: 'visible' })
    await assertSemOverflow(pageMobileHub, 'hub_repositorio_mobile')
    await ctxMobileHub.close()

    // ─── Cenário 2: /repositorio/enem (Isolamento, Referência Natural, KaTeX, Figura/Lightbox, Lista) ─
    const reqUrlsEnem = []
    const ouvinteEnem = (req) => reqUrlsEnem.push(req.url())
    pageDesktop.on('request', ouvinteEnem)

    await pageDesktop.goto(`${BASE_URL}/repositorio/enem`, { waitUntil: 'networkidle', timeout: 45000 })
    await pageDesktop.getByTestId('repo-lista-resultados').locator('article').first().waitFor({ state: 'visible' })
    pageDesktop.off('request', ouvinteEnem)

    assert(reqUrlsEnem.some((u) => u.includes('/questoes/busca-enem.json')), 'ENEM deve carregar busca-enem.json')
    assert(
      !reqUrlsEnem.some((u) => u.includes('busca-senai.json') || u.includes('busca-etec.json')),
      'ENEM não pode baixar shards de SENAI/ETEC',
    )
    assert(
      !reqUrlsEnem.some((u) => /LogicBattlePage|rapier/i.test(u)),
      'ENEM não pode carregar chunks de LogicBattle/Rapier',
    )

    // Referência natural "pergunta 2 de enem de 2023" -> Q137
    await pageDesktop.getByTestId('filtro-busca-input').fill('pergunta 2 de enem de 2023')
    await pageDesktop.waitForFunction(
      () => {
        const el = document.querySelector('[data-testid="repo-lista-resultados"] article')
        return el?.getAttribute('data-testid') === 'repo-card-enem_2023_d2_c5_q137'
      },
      null,
      { timeout: 10000 },
    )
    const textoQ137Card = await pageDesktop.getByTestId('repo-card-enem_2023_d2_c5_q137').textContent()
    assert(
      textoQ137Card?.includes('Q.137') && textoQ137Card?.includes('2ª de Mat.'),
      `Card Q137 deve mostrar número oficial e ordinal ("2ª de Mat."): ${textoQ137Card}`,
    )

    await pageDesktop.getByTestId('repo-abrir-enem_2023_d2_c5_q137').click()
    await pageDesktop.getByTestId('repo-palco-questao').waitFor({ state: 'visible' })
    await pageDesktop.getByTestId('ilha-conta-enunciado').waitFor({ state: 'visible' })
    assert((await pageDesktop.locator('.katex-error').count()) === 0, 'KaTeX sem erros de renderização em Q137')

    await pageDesktop.getByTestId('ilha-dica-btn-1').click()
    await pageDesktop.getByTestId('ilha-dica-texto-1').waitFor({ state: 'visible' })

    await pageDesktop.getByTestId('ilha-alt-C').click()
    await esperarTexto(pageDesktop.getByTestId('ilha-pos-acerto'), 'Resolução completa liberada')
    await esperarEventosIdb(pageDesktop, 'enem_2023_d2_c5_q137', ['repositorio_enem'])
    await pageDesktop.screenshot({ path: path.join(evidDir, 'b5_enem_q137_resolvida_desktop.png') })

    // Busca por frase em questão com figura WebP + highlight <mark> + Lightbox 1,5x
    await pageDesktop.getByTestId('repo-voltar-lista').click()
    await pageDesktop.getByTestId('filtro-limpar-btn').click()
    await pageDesktop.getByTestId('filtro-busca-input').fill('comprimento de escala de um violão')
    const cardFig = pageDesktop.getByTestId('repo-card-enem_2026_d2_c5_q136')
    await cardFig.waitFor({ state: 'visible' })
    assert((await cardFig.locator('mark.pfq-mark').count()) >= 1, 'Snippet deve destacar termo buscado com <mark>')

    await pageDesktop.getByTestId('repo-abrir-enem_2026_d2_c5_q136').click()
    await pageDesktop.getByTestId('ilha-figuras-oficiais').locator('img').first().waitFor({ state: 'visible' })
    await pageDesktop.waitForFunction(
      () => {
        const img = document.querySelector('[data-testid="ilha-figuras-oficiais"] img')
        return Boolean(img && img.complete && img.naturalWidth > 0)
      },
      null,
      { timeout: 10000 },
    )

    await pageDesktop.locator('.ilha-passe-partout-btn').first().click()
    await pageDesktop.getByTestId('ilha-lightbox').waitFor({ state: 'visible' })
    await pageDesktop.getByTestId('ilha-lightbox-zoom-15').click()
    assert(
      (await pageDesktop.getByTestId('ilha-lightbox-zoom-15').getAttribute('aria-pressed')) === 'true',
      'Botão 1,5× do lightbox deve ficar ativo',
    )
    const naturalLightbox = await pageDesktop.evaluate(() => {
      const img = document.querySelector('[data-testid="ilha-lightbox"] img')
      return img ? img.naturalWidth : 0
    })
    assert(naturalLightbox > 0, 'Imagem do lightbox deve estar carregada com naturalWidth > 0')
    await pageDesktop.screenshot({ path: path.join(evidDir, 'b5_enem_figura_lightbox_desktop.png') })

    await pageDesktop.getByTestId('ilha-lightbox-fechar').click()
    await pageDesktop.getByTestId('ilha-lightbox').waitFor({ state: 'detached' })

    // Seleção de 3 questões -> Lista 1/3 -> 2/3 -> 3/3 + sync URL
    await pageDesktop.getByTestId('repo-voltar-lista').click()
    await pageDesktop.getByTestId('filtro-limpar-btn').click()
    await pageDesktop.waitForFunction(
      () => document.querySelectorAll('[data-testid="repo-lista-resultados"] article').length >= 3,
      null,
      { timeout: 10000 },
    )
    const checksEnem = pageDesktop.locator('[data-testid^="repo-check-"]')
    await checksEnem.nth(0).check()
    await checksEnem.nth(1).check()
    await checksEnem.nth(2).check()
    await pageDesktop.waitForFunction(() => window.location.search.includes('selecao='), null, { timeout: 5000 })

    await pageDesktop.getByTestId('repo-estudar-selecao').click()
    await esperarTexto(pageDesktop.getByTestId('repo-palco-questao'), 'Questão 1 de 3')
    await pageDesktop.getByTestId('repo-btn-proxima').click()
    await esperarTexto(pageDesktop.getByTestId('repo-palco-questao'), 'Questão 2 de 3')
    await pageDesktop.getByTestId('repo-btn-proxima').click()
    await esperarTexto(pageDesktop.getByTestId('repo-palco-questao'), 'Questão 3 de 3')
    assert(pageDesktop.url().includes('item='), 'URL deve refletir parâmetro item= da questão aberta')
    await assertSemOverflow(pageDesktop, 'enem_desktop')

    // ─── Cenário 3: SENAI & ETEC (Cold loads, Bridge para o jogo, Mobile 390×844) ──────────────
    const ctxSenai = await browser.newContext({ viewport: { width: 1280, height: 960 } })
    const pageSenai = await ctxSenai.newPage()
    registrarErrosPagina(pageSenai, 'senai_desktop', errosConsole, errosPagina)
    const reqUrlsSenai = []
    pageSenai.on('request', (req) => reqUrlsSenai.push(req.url()))

    await pageSenai.goto(`${BASE_URL}/repositorio/senai`, { waitUntil: 'networkidle', timeout: 45000 })
    await pageSenai.getByTestId('repo-lista-resultados').locator('article').first().waitFor({ state: 'visible' })
    assert(reqUrlsSenai.some((u) => u.includes('/questoes/busca-senai.json')), 'SENAI deve baixar busca-senai.json')
    assert(
      !reqUrlsSenai.some((u) => u.includes('busca-enem.json') || u.includes('busca-etec.json')),
      'SENAI não pode baixar shards de ENEM/ETEC no cold load',
    )

    await pageSenai.getByTestId('filtro-prova-select').selectOption('2023-2215')
    await pageSenai.getByTestId('repo-abrir-senai_2023_2215_q22').click()
    await pageSenai.getByTestId('ilha-alt-E').click()
    await esperarTexto(pageSenai.getByTestId('ilha-pos-acerto'), 'Resolução completa liberada')
    await pageSenai.screenshot({ path: path.join(evidDir, 'b5_senai_desktop.png') })

    // Ponte Portal -> LogicBattle com lista selecionada de 2 questões do SENAI
    await pageSenai.getByTestId('repo-voltar-lista').click()
    const checksSenai = pageSenai.locator('[data-testid^="repo-check-"]')
    await checksSenai.nth(0).check()
    await checksSenai.nth(1).check()
    await pageSenai.waitForFunction(
      () => document.querySelector('[data-testid="repo-treinar-jogo"]')?.getAttribute('href')?.includes('selecao='),
      null,
      { timeout: 5000 },
    )
    await pageSenai.getByTestId('repo-treinar-jogo').click()
    await pageSenai.waitForURL(/\/jogos\/logic-battle\?.*modo=personalizado/, { timeout: 30000 })
    await pageSenai.getByTestId('ilha-modal-conta').waitFor({ state: 'visible', timeout: 30000 })
    assert(
      (await pageSenai.getByTestId('ilha-tier-personalizado').getAttribute('aria-pressed')) === 'true',
      'Ponte portal->jogo deve abrir ModalConta já em Modo Personalizado',
    )
    await esperarTexto(pageSenai.getByTestId('ilha-filtro-lista-portal'), 'Lista do Repositório (2)')
    await pageSenai.getByTestId('ilha-conta-enunciado').waitFor({ state: 'visible', timeout: 20000 })
    await pageSenai.screenshot({ path: path.join(evidDir, 'b5_jogo_ponte_portal_desktop.png') })
    await ctxSenai.close()

    // Cold load ETEC Desktop
    const ctxEtec = await browser.newContext({ viewport: { width: 1280, height: 960 } })
    const pageEtec = await ctxEtec.newPage()
    registrarErrosPagina(pageEtec, 'etec_desktop', errosConsole, errosPagina)
    const reqUrlsEtec = []
    pageEtec.on('request', (req) => reqUrlsEtec.push(req.url()))

    await pageEtec.goto(`${BASE_URL}/repositorio/etec`, { waitUntil: 'networkidle', timeout: 45000 })
    await pageEtec.getByTestId('repo-lista-resultados').locator('article').first().waitFor({ state: 'visible' })
    assert(reqUrlsEtec.some((u) => u.includes('/questoes/busca-etec.json')), 'ETEC deve baixar busca-etec.json')
    assert(
      !reqUrlsEtec.some((u) => u.includes('busca-enem.json') || u.includes('busca-senai.json')),
      'ETEC não pode baixar shards de ENEM/SENAI no cold load',
    )

    await pageEtec.getByTestId('filtro-prova-select').selectOption('2022-2')
    await pageEtec.waitForFunction(
      () => document.querySelectorAll('[data-testid="repo-lista-resultados"] article').length === 8,
      null,
      { timeout: 10000 },
    )
    await pageEtec.screenshot({ path: path.join(evidDir, 'b5_etec_desktop.png') })
    await pageEtec.getByTestId('repo-abrir-etec_2022_2_q01').click()
    await pageEtec.getByTestId('ilha-alt-D').click()
    await esperarTexto(pageEtec.getByTestId('ilha-pos-acerto'), 'Resolução completa liberada')
    await assertSemOverflow(pageEtec, 'etec_desktop')
    await ctxEtec.close()

    // Cold load ETEC Mobile 390×844
    const ctxMobileEtec = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const pageMobileEtec = await ctxMobileEtec.newPage()
    registrarErrosPagina(pageMobileEtec, 'etec_mobile', errosConsole, errosPagina)
    await pageMobileEtec.goto(`${BASE_URL}/repositorio/etec`, { waitUntil: 'networkidle', timeout: 45000 })
    await pageMobileEtec.getByTestId('repo-lista-resultados').locator('article').first().waitFor({ state: 'visible' })
    await assertSemOverflow(pageMobileEtec, 'etec_mobile_lista')
    await pageMobileEtec.getByTestId('repo-abrir-filtros-mobile').click()
    await pageMobileEtec.getByTestId('painel-filtro-questoes').waitFor({ state: 'visible' })
    await assertSemOverflow(pageMobileEtec, 'etec_mobile_drawer')
    await pageMobileEtec.screenshot({ path: path.join(evidDir, 'b5_etec_mobile.png') })
    await pageMobileEtec.getByTestId('filtro-fechar-mobile').click()
    await ctxMobileEtec.close()

    // ─── Cenário 4: /jogos/logic-battle (🎯 Personalizado, Decaimento +512->+4, Sync & Mobile) ──
    await pageDesktop.goto(`${BASE_URL}/jogos/logic-battle?seed=42`, { waitUntil: 'domcontentloaded', timeout: 45000 })
    await pageDesktop.getByTestId('ilha-btn-conta').waitFor({ state: 'visible', timeout: 30000 })
    await pageDesktop.getByTestId('ilha-btn-conta').click()
    await pageDesktop.getByTestId('ilha-modal-conta').waitFor({ state: 'visible' })

    await pageDesktop.getByTestId('ilha-tier-personalizado').click()
    await pageDesktop.getByTestId('painel-filtro-questoes').waitFor({ state: 'visible' })
    await pageDesktop.getByTestId('filtro-exame-enem').click()
    await pageDesktop.getByTestId('filtro-busca-input').fill('pergunta 2 de enem de 2023')

    const itemQ137Rail = pageDesktop.getByTestId('filtro-item-enem_2023_d2_c5_q137')
    await itemQ137Rail.waitFor({ state: 'visible', timeout: 15000 })
    await itemQ137Rail.locator('.pfq-badge-ok').waitFor({ state: 'visible', timeout: 5000 })

    await itemQ137Rail.click()
    await esperarTexto(pageDesktop.getByTestId('ilha-enem-ref'), 'ENEM 2023')
    assert(
      ((await pageDesktop.getByTestId('ilha-enem-ref').textContent()) ?? '').includes('Q.137'),
      'Questão ativa deve ser ENEM 2023 Q.137',
    )
    await esperarTexto(pageDesktop.getByTestId('ilha-badge-custom-valor'), '+512')

    // Recolher e reabrir rail lateral no desktop
    const toggleRail = pageDesktop.getByTestId('ilha-filtro-toggle')
    await toggleRail.click()
    await esperarTexto(toggleRail, 'Mostrar filtro')
    await toggleRail.click()
    await esperarTexto(toggleRail, 'Ocultar filtro')
    await assertSemOverflow(pageDesktop, 'jogo_personalizado_desktop')
    await pageDesktop.screenshot({ path: path.join(evidDir, 'b5_jogo_personalizado_desktop.png') })

    // Curva completa +512 -> /2 -> +4 fixo (9 resoluções na mesma partida)
    for (let i = 0; i < CURVA_CUSTOM.length; i += 1) {
      const degrau = CURVA_CUSTOM[i]
      if (i > 0) {
        await itemQ137Rail.click()
        await pageDesktop.getByTestId('ilha-pos-acerto').waitFor({ state: 'detached', timeout: 10000 })
      }
      await esperarTexto(pageDesktop.getByTestId('ilha-badge-custom-valor'), degrau.selo)
      const btnC = pageDesktop.getByTestId('ilha-alt-C')
      await pageDesktop.waitForFunction(
        () => {
          const btn = document.querySelector('[data-testid="ilha-alt-C"]')
          return Boolean(btn && !btn.hasAttribute('disabled'))
        },
        null,
        { timeout: 10000 },
      )
      await btnC.click()
      const ganhoEl = pageDesktop.getByTestId('ilha-pos-acerto-ganho')
      const ganhoTxt = await esperarTexto(ganhoEl, `+${degrau.bonus} de vida`)
      const rotLicenca = degrau.cred === 1 ? 'licença' : 'licenças'
      assert(
        ganhoTxt.includes(`${degrau.cred} ${rotLicenca}`) &&
          ganhoTxt.includes(`+${degrau.mad} madeira`) &&
          ganhoTxt.includes(`+${degrau.our} ouro`),
        `Degrau i=${i} inesperado: "${ganhoTxt}"`,
      )
    }

    // Confirma eventos das 2 superfícies no mesmo IndexedDB
    await esperarEventosIdb(pageDesktop, 'enem_2023_d2_c5_q137', ['repositorio_enem', 'logic_battle'])

    // Fechar modal (Jogo (Q)) e reabrir mantendo filtro personalizado
    await pageDesktop.getByTestId('ilha-conta-minimizar').click()
    await pageDesktop.getByTestId('ilha-modal-conta').waitFor({ state: 'detached' })
    await pageDesktop.getByTestId('ilha-btn-conta').click()
    await pageDesktop.getByTestId('ilha-modal-conta').waitFor({ state: 'visible' })
    assert(
      (await pageDesktop.getByTestId('ilha-tier-personalizado').getAttribute('aria-pressed')) === 'true',
      'Ao reabrir modal, Modo Personalizado deve continuar selecionado',
    )
    assert(
      (await pageDesktop.getByTestId('filtro-busca-input').inputValue()) === 'pergunta 2 de enem de 2023',
      'Ao reabrir modal, filtro textual deve permanecer preservado',
    )
    await ctxDesktop.close()

    // Mobile 390×844 no LogicBattle: Drawer + seleção de questão ETEC
    const ctxMobileJogo = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const pageMobileJogo = await ctxMobileJogo.newPage()
    registrarErrosPagina(pageMobileJogo, 'jogo_mobile', errosConsole, errosPagina)
    await pageMobileJogo.goto(`${BASE_URL}/jogos/logic-battle?seed=42`, {
      waitUntil: 'domcontentloaded',
      timeout: 45000,
    })
    await pageMobileJogo.getByTestId('ilha-btn-conta').waitFor({ state: 'visible', timeout: 30000 })
    await assertSemOverflow(pageMobileJogo, 'jogo_mobile_hud')

    await pageMobileJogo.getByTestId('ilha-btn-conta').click()
    await pageMobileJogo.getByTestId('ilha-modal-conta').waitFor({ state: 'visible' })
    await pageMobileJogo.getByTestId('ilha-tier-personalizado').click()
    await pageMobileJogo.getByTestId('ilha-filtro-abrir-mobile').waitFor({ state: 'visible', timeout: 15000 })
    await assertSemOverflow(pageMobileJogo, 'jogo_mobile_personalizado')

    await pageMobileJogo.getByTestId('ilha-filtro-abrir-mobile').click()
    await pageMobileJogo.getByTestId('painel-filtro-questoes').waitFor({ state: 'visible' })
    await assertSemOverflow(pageMobileJogo, 'jogo_mobile_drawer')
    await pageMobileJogo.screenshot({ path: path.join(evidDir, 'b5_jogo_drawer_mobile.png') })

    await pageMobileJogo.getByTestId('filtro-busca-input').fill('etec 2022-2')
    const itemEtecMobile = pageMobileJogo.getByTestId('filtro-item-etec_2022_2_q01')
    await itemEtecMobile.waitFor({ state: 'visible', timeout: 15000 })
    await itemEtecMobile.click()
    await esperarTexto(pageMobileJogo.getByTestId('ilha-enem-ref'), 'ETEC')
    await esperarTexto(pageMobileJogo.getByTestId('ilha-badge-custom-valor'), '+512')
    await assertSemOverflow(pageMobileJogo, 'jogo_personalizado_mobile')
    await pageMobileJogo.screenshot({ path: path.join(evidDir, 'b5_jogo_personalizado_mobile.png') })
    await ctxMobileJogo.close()

    assert(errosConsole.length === 0, `Erros no console detectados:\n${errosConsole.join('\n')}`)
    assert(errosPagina.length === 0, `Exceções de página detectadas:\n${errosPagina.join('\n')}`)

    console.log(
      `e2e-b5: ok (4 cenarios desktop+mobile, curva +512->+4 [9x], ponte portal->jogo, idb multi-superficie, 0 erros)`,
    )
  } finally {
    if (browser) {
      await browser.close().catch(() => {})
    }
    if (serverProc && serverProc.exitCode === null) {
      serverProc.kill('SIGTERM')
      await new Promise((r) => setTimeout(r, 800))
      if (serverProc.exitCode === null && process.platform === 'win32' && serverProc.pid) {
        spawnSync('taskkill', ['/F', '/T', '/PID', String(serverProc.pid)], {
          stdio: 'ignore',
          windowsHide: true,
        })
      }
    }
  }
}

run().catch((err) => {
  console.error(err)
  process.exit(1)
})
