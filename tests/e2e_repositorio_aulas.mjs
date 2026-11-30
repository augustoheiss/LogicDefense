// ──────────────────────────────────────────────────────────────────────────────
// tests/e2e_repositorio_aulas.mjs
// Valida no navegador (Desktop 1440x900 e Mobile 390x844) a integração das 1.452
// aulas com os repositórios /repositorio/{enem,senai,etec}:
//  1) Ida e volta Zero-Loss (rascunho, alternativa errada e dicas preservados)
//  2) Invariante Zero-Spoiler vs liberação automática pós-acerto
//  3) Tabelas HTML, accordions nativos, KaTeX e 0 tags cruas (<details>/<br>)
//  4) Continuidade na prova (Próxima ▶), filtro por assunto e lado a lado
//  5) Deep-link direto (?item=...&ver=aula) no ETEC e SENAI + Mobile sem overflow
// ──────────────────────────────────────────────────────────────────────────────
import { spawn, spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const PORT = 5196
const BASE_URL = `http://127.0.0.1:${PORT}`

function assert(condicao, mensagem) {
  if (!condicao) {
    throw new Error(`E2E Repositório Aulas falhou: ${mensagem}`)
  }
}

async function esperarServidor(url, timeoutMs = 30000) {
  const limite = Date.now() + timeoutMs
  while (Date.now() < limite) {
    try {
      const resp = await fetch(url)
      if (resp.status === 200) return
    } catch {
      // Aguarda vite preview subir
    }
    await new Promise((r) => setTimeout(r, 250))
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

async function run() {
  const __dirname = path.dirname(fileURLToPath(import.meta.url))
  const repoRoot = path.resolve(__dirname, '..')
  const viteBin = path.join(repoRoot, 'node_modules', 'vite', 'bin', 'vite.js')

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

    // ─── Cenário 1 a 4: Desktop 1440×900 (Zero-Loss, Zero-Spoiler, Tabelas, Continuidade) ──
    const ctxDesktop = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await ctxDesktop.newPage()
    registrarErrosPagina(page, 'desktop', errosConsole, errosPagina)

    // Abre ENEM 2025 Q173 (tem tabela na Sec 5 e 3 accordions na Sec 10; gabarito = E)
    await page.goto(`${BASE_URL}/repositorio/enem?item=enem_2025_d2_c5_q173`, {
      waitUntil: 'networkidle',
      timeout: 45000,
    })
    await page.getByTestId('ilha-conta-enunciado').waitFor({ state: 'visible', timeout: 20000 })

    // Preenche rascunho, erra alternativa A e pede Dica 1
    await page.getByTestId('ilha-btn-rascunho').click()
    const rascunhoInput = page.getByTestId('ilha-rascunho-texto')
    await rascunhoInput.fill('20*20 + 10*40 + 400 = 1200')
    await page.getByTestId('ilha-alt-A').click()
    await page.getByTestId('ilha-conta-diagnostico').waitFor({ state: 'visible' })
    await page.getByTestId('ilha-dica-btn-1').click()
    await page.getByTestId('ilha-dica-texto-1').waitFor({ state: 'visible' })

    // Abre aula em modo Sem Spoiler a partir do painel de dicas
    await page.getByTestId('ilha-btn-ver-aula-sem-spoiler').click()
    await page.getByTestId('leitor-aula-questao').waitFor({ state: 'visible', timeout: 15000 })
    assert(page.url().includes('ver=aula'), `URL deveria incluir ver=aula: ${page.url()}`)

    // Confirma Zero-Spoiler ativo e resolução oculta
    await page.getByTestId('aula-camada-conceito').waitFor({ state: 'visible' })
    await page.getByTestId('aula-trava-spoiler').waitFor({ state: 'visible' })
    assert(
      (await page.getByTestId('aula-camada-resolucao').count()) === 0,
      'Camada de resolução NÃO deve aparecer antes de tentar/acertar',
    )
    const statusSemSpoiler = (await page.getByTestId('aula-status-camada').textContent()) ?? ''
    assert(statusSemSpoiler.includes('Sem Spoiler'), `Status inesperado: ${statusSemSpoiler}`)

    // Testa Lado a lado em desktop >= 1280px e volta ao normal
    await page.getByTestId('repo-btn-lado-a-lado').click()
    await page.getByTestId('repo-painel-questao').waitFor({ state: 'visible' })
    await page.getByTestId('leitor-aula-questao').waitFor({ state: 'visible' })
    await assertSemOverflow(page, 'desktop_lado_a_lado')

    // Volta para a questão e confirma preservação Zero-Loss
    await page.getByTestId('repo-tab-questao').click()
    await page.getByTestId('repo-painel-questao').waitFor({ state: 'visible' })
    assert(!page.url().includes('ver=aula'), `URL não deveria manter ver=aula: ${page.url()}`)
    assert(
      (await page.getByTestId('ilha-rascunho-texto').inputValue()) === '20*20 + 10*40 + 400 = 1200',
      'Rascunho perdeu conteúdo após abrir aula e voltar!',
    )
    assert(
      await page.getByTestId('ilha-alt-A').isDisabled(),
      'Alternativa errada A deveria continuar marcada/desabilitada',
    )
    await page.getByTestId('ilha-dica-texto-1').waitFor({ state: 'visible' })

    // Agora acerta a questão (E) e abre a aula completa pós-acerto
    await page.getByTestId('ilha-alt-E').click()
    await page.getByTestId('ilha-pos-acerto').waitFor({ state: 'visible' })
    await page.getByTestId('ilha-btn-ver-aula-pos-acerto').click()

    await page.getByTestId('aula-camada-resolucao').waitFor({ state: 'visible', timeout: 15000 })
    assert(
      (await page.getByTestId('aula-trava-spoiler').count()) === 0,
      'Trava spoiler não deve aparecer após acertar a questão',
    )

    // Valida tabela renderizada na Seção 5 e accordion na Seção 10 (sem tags cruas)
    const qtdTabelasAula = await page.locator('.laq-secao--resolucao table.ilha-tabela-enem').count()
    assert(qtdTabelasAula >= 1, `Esperada tabela HTML na resolução da Q173, encontradas ${qtdTabelasAula}`)

    const detalheEx = page.getByTestId('aula-exercicio-detalhe-0')
    await detalheEx.waitFor({ state: 'visible' })
    await detalheEx.locator('summary').click()
    assert(
      await detalheEx.evaluate((el) => el.hasAttribute('open')),
      'Accordion do exercício relâmpago deveria abrir ao clicar em summary',
    )

    const textoAula = (await page.getByTestId('leitor-aula-questao').textContent()) ?? ''
    assert(!textoAula.includes('<details'), 'Texto cru <details encontrado na aula')
    assert(!textoAula.includes('<br'), 'Texto cru <br encontrado na aula')

    // Continuidade: botão "Ver outras questões deste assunto"
    await page.getByTestId('aula-btn-mesmo-assunto').click()
    await page.getByTestId('repo-lista-resultados').waitFor({ state: 'visible', timeout: 15000 })
    assert(
      page.url().includes('tema=enem_aritmetica_ciclos'),
      `Filtro por assunto deveria estar na URL: ${page.url()}`,
    )

    // Abre uma questão pela lista e avança para Próxima ▶ garantindo reset para modo Questão
    const primeiroAbrirAula = page.locator('[data-testid^="repo-abrir-aula-"]').first()
    await primeiroAbrirAula.click()
    await page.getByTestId('leitor-aula-questao').waitFor({ state: 'visible', timeout: 15000 })
    const idAnterior = new URL(page.url()).searchParams.get('item')
    await page.getByTestId('repo-btn-proxima').click()
    await page.getByTestId('repo-painel-questao').waitFor({ state: 'visible', timeout: 15000 })
    const urlDepoisProxima = new URL(page.url())
    assert(urlDepoisProxima.searchParams.get('item') !== idAnterior, 'Próxima questão não mudou o item')
    assert(!urlDepoisProxima.searchParams.has('ver'), 'Próxima questão deve abrir sem spoiler em modo questão')

    // Deep-link direto ETEC + SENAI
    await page.goto(`${BASE_URL}/repositorio/etec?item=etec_2016_2_q35&ver=aula`, {
      waitUntil: 'networkidle',
      timeout: 45000,
    })
    await page.getByTestId('leitor-aula-questao').waitFor({ state: 'visible', timeout: 15000 })
    await page.getByTestId('aula-rodape-voltar-questao').click()
    await page.getByTestId('repo-painel-questao').waitFor({ state: 'visible' })
    await page.getByTestId('ilha-conta-enunciado').waitFor({ state: 'visible' })

    await page.goto(`${BASE_URL}/repositorio/senai?item=senai_2012_2051_q21&ver=aula`, {
      waitUntil: 'networkidle',
      timeout: 45000,
    })
    await page.getByTestId('leitor-aula-questao').waitFor({ state: 'visible', timeout: 15000 })
    // Testa desbloqueio manual na aula do SENAI
    await page.getByTestId('aula-btn-liberar-solucao').click()
    await page.getByTestId('aula-camada-resolucao').waitFor({ state: 'visible' })
    await assertSemOverflow(page, 'desktop_senai_aula')
    await ctxDesktop.close()

    // ─── Cenário 5: Mobile 390×844 sem overflow horizontal ───────────────────
    const ctxMobile = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const pageMobile = await ctxMobile.newPage()
    registrarErrosPagina(pageMobile, 'mobile', errosConsole, errosPagina)

    await pageMobile.goto(`${BASE_URL}/repositorio/enem?item=enem_2025_d2_c5_q173&ver=aula`, {
      waitUntil: 'networkidle',
      timeout: 45000,
    })
    await pageMobile.getByTestId('leitor-aula-questao').waitFor({ state: 'visible', timeout: 15000 })
    await assertSemOverflow(pageMobile, 'mobile_aula_sem_spoiler')

    await pageMobile.getByTestId('aula-btn-liberar-solucao').click()
    await pageMobile.getByTestId('aula-camada-resolucao').waitFor({ state: 'visible' })
    await assertSemOverflow(pageMobile, 'mobile_aula_com_tabela')

    await pageMobile.getByTestId('aula-btn-mesmo-assunto').first().waitFor({ state: 'visible' })
    await pageMobile.getByTestId('aula-rodape-voltar-questao').click()
    await pageMobile.getByTestId('repo-painel-questao').waitFor({ state: 'visible' })
    await assertSemOverflow(pageMobile, 'mobile_volta_questao')
    await ctxMobile.close()

    assert(errosConsole.length === 0, `Erros no console detectados:\n${errosConsole.join('\n')}`)
    assert(errosPagina.length === 0, `Exceções de página detectadas:\n${errosPagina.join('\n')}`)

    console.log(
      'e2e_repositorio_aulas: ok (Zero-Loss ida-e-volta, Zero-Spoiler vs pós-acerto, tabela + accordions, ETEC/SENAI/ENEM, desktop + mobile 390px, 0 erros)',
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
