import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { createServer } from 'vite'

const ORIGENS = [
  { exame: 'enem', origem: 'enem_oficial' },
  { exame: 'senai', origem: 'senai_oficial' },
  { exame: 'etec', origem: 'etec_oficial' },
]

/**
 * Compila os 3 shards estáticos de busca (`public/questoes/busca-{enem,senai,etec}.json`)
 * exclusivamente a partir dos artefatos versionados em `public/questoes/`.
 */
export async function compilarShardsBusca({ root, server }) {
  const publicDir = path.join(root, 'public')
  const questoesDir = path.join(publicDir, 'questoes')
  const indicePath = path.join(questoesDir, 'indice.json')

  if (!existsSync(indicePath)) {
    throw new Error(`06_compilar_busca: ${indicePath} não existe`)
  }

  const normalizadorMod = await server.ssrLoadModule('/src/study/questoes/normalizadorBusca.ts')
  const { gerarSnippetEnunciado, normalizarTextoParaBusca } = normalizadorMod

  const indice = JSON.parse(readFileSync(indicePath, 'utf8'))
  const entradaPorId = new Map()
  const chunkUrlsUnicas = new Set()

  for (const entrada of indice.entradas) {
    entradaPorId.set(entrada.id, entrada)
    chunkUrlsUnicas.add(entrada.chunkUrl)
  }

  const itemPorId = new Map()
  for (const chunkUrl of [...chunkUrlsUnicas].sort()) {
    const absChunk = path.join(publicDir, chunkUrl.replace(/^\/+/, ''))
    if (!existsSync(absChunk)) {
      throw new Error(`06_compilar_busca: chunk ausente em disco: ${absChunk}`)
    }
    const pacote = JSON.parse(readFileSync(absChunk, 'utf8'))
    for (const item of pacote.itens ?? []) {
      itemPorId.set(item.id, item)
    }
  }

  const geradoEm = new Date().toISOString()
  const resumo = []

  for (const cfg of ORIGENS) {
    const entradasExame = indice.entradas.filter((e) => e.origem === cfg.origem)
    const porProva = new Map()

    for (const ent of entradasExame) {
      const lista = porProva.get(ent.provaCodigo)
      if (lista) lista.push(ent)
      else porProva.set(ent.provaCodigo, [ent])
    }

    const registros = []
    const anosSet = new Set()
    const provasSet = new Set()

    for (const [provaCodigo, lista] of porProva.entries()) {
      const ordenadas = [...lista].sort((a, b) => a.questao - b.questao || a.id.localeCompare(b.id))
      const totalNaProva = ordenadas.length
      provasSet.add(provaCodigo)

      ordenadas.forEach((ent, idx) => {
        const item = itemPorId.get(ent.id)
        if (!item) {
          throw new Error(`06_compilar_busca: item ${ent.id} ausente no chunk ${ent.chunkUrl}`)
        }
        anosSet.add(ent.ano)

        const enunciado = String(item.enunciadoMarkdown ?? '')
        const textoAlternativas = Array.isArray(item.alternativas)
          ? item.alternativas.map((a) => `${a.letra} ${a.rotulo ?? ''}`).join(' ')
          : ''

        registros.push({
          id: ent.id,
          origem: cfg.origem,
          exame: cfg.exame,
          provaCodigo: ent.provaCodigo,
          ano: ent.ano,
          questao: ent.questao,
          ordemNaProva: idx + 1,
          totalNaProva,
          grau: ent.grau,
          temaId: ent.temaId,
          temFigura: Boolean(ent.temFigura),
          chunkUrl: ent.chunkUrl,
          citacaoCurta:
            item.referenciaOficial?.citacaoCurta ??
            `${cfg.exame.toUpperCase()} ${ent.provaCodigo} · Q.${ent.questao}`,
          snippet: gerarSnippetEnunciado(enunciado, 175),
          textoEnunciadoNorm: normalizarTextoParaBusca(enunciado),
          textoAlternativasNorm: normalizarTextoParaBusca(textoAlternativas),
        })
      })
    }

    registros.sort(
      (a, b) =>
        b.ano - a.ano ||
        b.provaCodigo.localeCompare(a.provaCodigo) ||
        a.questao - b.questao ||
        a.id.localeCompare(b.id),
    )

    const payload = {
      versao: 1,
      exame: cfg.exame,
      origem: cfg.origem,
      geradoEm,
      totalQuestoes: registros.length,
      provasDisponiveis: [...provasSet].sort((a, b) => b.localeCompare(a)),
      anosDisponiveis: [...anosSet].sort((a, b) => b - a),
      registros,
    }

    const jsonStr = JSON.stringify(payload)
    const destino = path.join(questoesDir, `busca-${cfg.exame}.json`)
    writeFileSync(destino, jsonStr, 'utf8')

    const rawBytes = Buffer.byteLength(jsonStr, 'utf8')
    const gzBytes = gzipSync(jsonStr).byteLength
    resumo.push({
      exame: cfg.exame,
      count: registros.length,
      rawKb: (rawBytes / 1024).toFixed(1),
      gzKb: (gzBytes / 1024).toFixed(1),
    })
  }

  console.log(
    `compilador-busca: ${resumo
      .map((r) => `${r.exame.toUpperCase()}=${r.count} (${r.rawKb} KB / ${r.gzKb} KB gz)`)
      .join(' | ')}`,
  )
  return resumo
}

const esteArquivo = path.resolve(fileURLToPath(import.meta.url))
const argv1 = process.argv[1] ? path.resolve(process.argv[1]) : ''

if (argv1 === esteArquivo) {
  const root = path.resolve(path.dirname(esteArquivo), '../..')
  const server = await createServer({
    root,
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'error',
  })
  try {
    await compilarShardsBusca({ root, server })
  } finally {
    await server.close()
  }
}
