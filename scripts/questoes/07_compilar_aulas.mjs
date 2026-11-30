// ──────────────────────────────────────────────────────────────────────────────
// scripts/questoes/07_compilar_aulas.mjs
// Compila os 1.452 master-plans autorais de `master-plan/` em 57 chunks JSON
// espelho de `public/questoes/` dentro de `public/aulas/` (browser-ready).
//
// Uso: node scripts/questoes/07_compilar_aulas.mjs
// ──────────────────────────────────────────────────────────────────────────────
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const indicePath = path.join(root, 'public', 'questoes', 'indice.json')
const masterPlanDir = path.join(root, 'master-plan')
const outDir = path.join(root, 'public', 'aulas')

const EXAMES_PASTA = {
  enem_oficial: { pastaMp: 'ENEM', slug: 'enem' },
  senai_oficial: { pastaMp: 'SENAI', slug: 'senai' },
  etec_oficial: { pastaMp: 'ETEC', slug: 'etec' },
}

function normalizarMarkdownAula(texto) {
  if (!texto) return ''
  return texto
    .replace(/\r\n/g, '\n')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/https?:\/\/(?:www\.)?heisslab\.com\.br\//gi, '/')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function extrairSecoes(mdText, qid) {
  const texto = mdText.replace(/\r\n/g, '\n')
  const matches = [...texto.matchAll(/^##\s+(\d+)\.\s+(.*)$/gm)]
  const secoes = new Map()
  const titulos = new Map()

  for (let i = 0; i < matches.length; i++) {
    const num = Number(matches[i][1])
    const titulo = matches[i][2].trim()
    const start = matches[i].index + matches[i][0].length
    const end = i + 1 < matches.length ? matches[i + 1].index : texto.length
    secoes.set(num, texto.slice(start, end).trim())
    titulos.set(num, titulo)
  }

  for (let n = 0; n <= 13; n++) {
    if (!secoes.has(n)) {
      throw new Error(`Aula ${qid}: seção ## ${n}. ausente`)
    }
  }
  return { secoes, titulos }
}

function extrairMetadadosSecao0(sec0, qid) {
  const mDur = sec0.match(/\|\s*Dura[çc][ãa]o estimada\s*\|\s*\*\*(\d+)\s*min\*\*/i)
  const duracaoMin = mDur ? Number(mDur[1]) : 15

  const mErro = sec0.match(/\|\s*Erro que mais derruba\s*\|\s*([^|\n]+)\|/i)
  const erroBruto = mErro ? mErro[1].trim() : ''
  const erroMaisDerrubaPt = erroBruto.replace(/\s*\(`[^`]+`\)\s*$/, '').trim()
  if (!erroMaisDerrubaPt) {
    throw new Error(`Aula ${qid}: "Erro que mais derruba" ausente na Seção 0`)
  }

  const mObj = sec0.match(/\*\*Objetivo da aula:\*\*\s*(.+)/i)
  const objetivoPt = mObj ? normalizarMarkdownAula(mObj[1]) : ''
  if (!objetivoPt) {
    throw new Error(`Aula ${qid}: "Objetivo da aula" ausente na Seção 0`)
  }

  return { duracaoMin, erroMaisDerrubaPt, objetivoPt }
}

function limparPrefixoLista(texto) {
  return texto
    .replace(/^\s*(?:\d+\.|[-*•])\s+/, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function limparRespostaTexto(texto) {
  return normalizarMarkdownAula(texto)
    .replace(/^[:\-–—]\s*/, '')
    .trim()
}

function parsearExerciciosRelampago(sec10Raw, qid) {
  const textoLimpo = normalizarMarkdownAula(sec10Raw)
  if (!textoLimpo) {
    throw new Error(`Aula ${qid}: Seção 10 vazia`)
  }

  // Substitui cada <details>...</details> por token único
  const detalhesExtraidos = []
  const marcado = textoLimpo.replace(
    /<details[^>]*>\s*(?:<summary[^>]*>[\s\S]*?<\/summary>)?([\s\S]*?)<\/details>/gi,
    (_full, corpo) => {
      const idx = detalhesExtraidos.length
      detalhesExtraidos.push(limparRespostaTexto(corpo))
      return ` __DET_${idx}__ `
    },
  )

  if (/<details|<\/details>|<summary|<\/summary>/i.test(marcado)) {
    throw new Error(`Aula ${qid}: tag <details>/<summary> malformada na Seção 10`)
  }

  // Divide em itens numerados quando presentes; caso contrário, separa após cada marcador ou mantém bloco único
  let blocosBrutos
  if (/^\s*\d+\.\s+/m.test(marcado)) {
    blocosBrutos = marcado
      .split(/(?=(?:^|\n)\s*\d+\.\s+)/)
      .map((s) => s.trim())
      .filter(Boolean)
  } else if (detalhesExtraidos.length > 1) {
    blocosBrutos = marcado
      .split(/(?<=__DET_\d+__)/)
      .map((s) => s.trim())
      .filter(Boolean)
  } else {
    blocosBrutos = [marcado]
  }

  const exercicios = []
  for (const bloco of blocosBrutos) {
    const detMatches = [...bloco.matchAll(/__DET_(\d+)__/g)]
    if (detMatches.length > 0) {
      const primeiroDet = detMatches[0]
      const pergunta = limparPrefixoLista(bloco.slice(0, primeiroDet.index))
      const restoFora = bloco
        .slice(primeiroDet.index)
        .replace(/__DET_\d+__/g, '')
        .trim()
      const respostas = detMatches.map((m) => detalhesExtraidos[Number(m[1])]).filter(Boolean)
      const resposta = [...respostas, ...(restoFora ? [limparRespostaTexto(restoFora)] : [])]
        .join('\n\n')
        .trim()
      if (pergunta) {
        exercicios.push({ perguntaMd: pergunta, respostaMd: resposta || null })
      } else if (resposta && exercicios.length > 0) {
        const ant = exercicios[exercicios.length - 1]
        exercicios[exercicios.length - 1] = {
          perguntaMd: ant.perguntaMd,
          respostaMd: ant.respostaMd ? `${ant.respostaMd}\n\n${resposta}` : resposta,
        }
      }
      continue
    }

    const mResp = bloco.match(/\*\*Resposta(?:\s+para\s+o\s+professor)?\s*:?\*\*:?\s*([\s\S]*)$/i)
    if (mResp) {
      const pergunta = limparPrefixoLista(bloco.slice(0, mResp.index))
      const resposta = limparRespostaTexto(mResp[1])
      if (pergunta) {
        exercicios.push({ perguntaMd: pergunta, respostaMd: resposta || null })
      }
      continue
    }

    const perguntaSimples = limparPrefixoLista(bloco)
    if (perguntaSimples) {
      exercicios.push({ perguntaMd: perguntaSimples, respostaMd: null })
    }
  }

  if (exercicios.length === 0) {
    throw new Error(`Aula ${qid}: nenhum exercício relâmpago extraído da Seção 10`)
  }
  return exercicios
}

function extrairPensadorTitulo(tituloSec8) {
  if (!tituloSec8) return undefined
  const m = tituloSec8.match(/—\s*(.+)$/)
  if (!m) return undefined
  const limpo = m[1].trim()
  return limpo || undefined
}

function coletarArquivosMasterPlan() {
  const porId = new Map()
  for (const info of Object.values(EXAMES_PASTA)) {
    const dirExame = path.join(masterPlanDir, info.pastaMp)
    if (!existsSync(dirExame)) {
      throw new Error(`Pasta de master-plan ausente: ${dirExame}`)
    }
    for (const temaPasta of readdirSync(dirExame)) {
      const dirTema = path.join(dirExame, temaPasta)
      if (temaPasta.startsWith('_')) continue
      for (const arq of readdirSync(dirTema)) {
        if (!arq.endsWith('.md') || arq.startsWith('_')) continue
        const qid = arq.slice(0, -3)
        if (porId.has(qid)) {
          throw new Error(`ID duplicado em master-plan: ${qid}`)
        }
        porId.set(qid, path.join(dirTema, arq))
      }
    }
  }
  return porId
}

function main() {
  if (!existsSync(indicePath)) {
    throw new Error(`Índice de questões ausente: ${indicePath}`)
  }
  if (!existsSync(masterPlanDir)) {
    throw new Error(`Diretório master-plan ausente: ${masterPlanDir}`)
  }

  const indice = JSON.parse(readFileSync(indicePath, 'utf8'))
  const arquivosMd = coletarArquivosMasterPlan()

  if (arquivosMd.size !== indice.entradas.length) {
    throw new Error(
      `Divergência de cobertura: master-plan tem ${arquivosMd.size} arquivos, indice.json tem ${indice.entradas.length}`,
    )
  }

  // Agrupa por chunk espelho de public/questoes/
  const gruposChunk = new Map()

  for (const entrada of indice.entradas) {
    const mdPath = arquivosMd.get(entrada.id)
    if (!mdPath) {
      throw new Error(`Master-plan ausente para questão ${entrada.id}`)
    }

    const mdRaw = readFileSync(mdPath, 'utf8')
    const { secoes, titulos } = extrairSecoes(mdRaw, entrada.id)
    const { duracaoMin, erroMaisDerrubaPt, objetivoPt } = extrairMetadadosSecao0(
      secoes.get(0),
      entrada.id,
    )
    const pensadorTitulo = extrairPensadorTitulo(titulos.get(8))

    const aula = {
      id: entrada.id,
      temaId: entrada.temaId,
      duracaoMin,
      erroMaisDerrubaPt,
      objetivoPt,
      conceito: {
        aberturaMd: normalizarMarkdownAula(secoes.get(1)),
        armadilhaMd: normalizarMarkdownAula(secoes.get(3)),
        conceitoMd: normalizarMarkdownAula(secoes.get(4)),
        vidaRealMd: normalizarMarkdownAula(secoes.get(7)),
        filosofiaMd: normalizarMarkdownAula(secoes.get(8)),
        ...(pensadorTitulo ? { pensadorTitulo } : {}),
      },
      resolucao: {
        resolucaoMd: normalizarMarkdownAula(secoes.get(5)),
        autopsiaMd: normalizarMarkdownAula(secoes.get(6)),
        sinceridadeMd: normalizarMarkdownAula(secoes.get(9)),
        exerciciosRelampago: parsearExerciciosRelampago(secoes.get(10), entrada.id),
        recapMd: normalizarMarkdownAula(secoes.get(11)),
      },
    }

    // Valida não-vazio dos blocos essenciais
    for (const [campo, valor] of Object.entries(aula.conceito)) {
      if (campo !== 'pensadorTitulo' && !valor) {
        throw new Error(`Aula ${entrada.id}: campo conceito.${campo} vazio`)
      }
    }
    for (const campo of ['resolucaoMd', 'autopsiaMd', 'sinceridadeMd', 'recapMd']) {
      if (!aula.resolucao[campo]) {
        throw new Error(`Aula ${entrada.id}: campo resolucao.${campo} vazio`)
      }
    }

    const exameMeta = EXAMES_PASTA[entrada.origem]
    if (!exameMeta) {
      throw new Error(`Origem desconhecida em ${entrada.id}: ${entrada.origem}`)
    }

    const chunkUrlAula = entrada.chunkUrl.replace(/^\/questoes\//, '/aulas/')
    let grupo = gruposChunk.get(chunkUrlAula)
    if (!grupo) {
      grupo = {
        url: chunkUrlAula,
        exame: exameMeta.slug,
        provaCodigo: entrada.provaCodigo,
        itens: {},
      }
      gruposChunk.set(chunkUrlAula, grupo)
    }
    grupo.itens[entrada.id] = aula
  }

  // Limpa e recria `public/aulas/`
  if (existsSync(outDir)) {
    rmSync(outDir, { recursive: true, force: true })
  }
  mkdirSync(outDir, { recursive: true })

  const manifestoChunks = []
  const totaisPorExame = { enem: 0, senai: 0, etec: 0 }
  let totalCru = 0
  let totalGzip = 0
  let maiorChunk = { url: '', bytesCru: 0, bytesGzip: 0 }

  for (const url of [...gruposChunk.keys()].sort()) {
    const grupo = gruposChunk.get(url)
    const destino = path.join(root, 'public', url.replace(/^\/+/, ''))
    mkdirSync(path.dirname(destino), { recursive: true })

    const payload = {
      versao: 1,
      exame: grupo.exame,
      provaCodigo: grupo.provaCodigo,
      itens: grupo.itens,
    }
    const jsonStr = JSON.stringify(payload)
    writeFileSync(destino, jsonStr, 'utf8')

    const bytesCru = Buffer.byteLength(jsonStr, 'utf8')
    const bytesGzip = gzipSync(jsonStr).byteLength
    const totalItens = Object.keys(grupo.itens).length

    totaisPorExame[grupo.exame] += totalItens
    totalCru += bytesCru
    totalGzip += bytesGzip
    if (bytesCru > maiorChunk.bytesCru) {
      maiorChunk = { url, bytesCru, bytesGzip }
    }

    manifestoChunks.push({
      exame: grupo.exame,
      provaCodigo: grupo.provaCodigo,
      url,
      totalItens,
      bytesCru,
      bytesGzip,
    })
  }

  const manifesto = {
    versao: 1,
    geradoEmIso: new Date().toISOString(),
    totalAulas: indice.entradas.length,
    totalChunks: manifestoChunks.length,
    totaisPorExame,
    chunks: manifestoChunks,
  }
  writeFileSync(path.join(outDir, 'manifesto.json'), JSON.stringify(manifesto, null, 2), 'utf8')

  console.log(
    `[07_compilar_aulas] Compiladas ${manifesto.totalAulas} aulas em ${manifesto.totalChunks} chunks ` +
      `(ENEM=${totaisPorExame.enem}, SENAI=${totaisPorExame.senai}, ETEC=${totaisPorExame.etec}).`,
  )
  console.log(
    `[07_compilar_aulas] Tamanho total: ${(totalCru / (1024 * 1024)).toFixed(2)} MB cru | ` +
      `${(totalGzip / (1024 * 1024)).toFixed(2)} MB gzip | Maior chunk: ${maiorChunk.url} ` +
      `(${(maiorChunk.bytesCru / 1024).toFixed(1)} KB cru / ${(maiorChunk.bytesGzip / 1024).toFixed(1)} KB gzip).`,
  )
}

main()
