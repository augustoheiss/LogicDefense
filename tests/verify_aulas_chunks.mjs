// ──────────────────────────────────────────────────────────────────────────────
// tests/verify_aulas_chunks.mjs
// Valida cobertura 1:1, integridade estrutural, ausência de HTML cru e respeito
// à Invariante Zero-Spoiler em todos os 57 chunks de `public/aulas/`.
// ──────────────────────────────────────────────────────────────────────────────
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const indicePath = path.join(root, 'public', 'questoes', 'indice.json')
const aulasDir = path.join(root, 'public', 'aulas')
const manifestoPath = path.join(aulasDir, 'manifesto.json')

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`[verify_aulas_chunks] FALHA: ${msg}`)
  }
}

function coletarStringsRecursivo(valor, saida = []) {
  if (typeof valor === 'string') {
    saida.push(valor)
  } else if (Array.isArray(valor)) {
    for (const item of valor) coletarStringsRecursivo(item, saida)
  } else if (valor && typeof valor === 'object') {
    for (const v of Object.values(valor)) coletarStringsRecursivo(v, saida)
  }
  return saida
}

function main() {
  assert(existsSync(indicePath), `Ausente: ${indicePath}`)
  assert(existsSync(manifestoPath), `Ausente: ${manifestoPath}. Execute npm run build:aulas primeiro.`)

  const indice = JSON.parse(readFileSync(indicePath, 'utf8'))
  const manifesto = JSON.parse(readFileSync(manifestoPath, 'utf8'))

  assert(manifesto.versao === 1, `Versão inesperada no manifesto: ${manifesto.versao}`)
  assert(
    manifesto.totalAulas === indice.entradas.length,
    `Manifesto indica ${manifesto.totalAulas} aulas, esperado ${indice.entradas.length}`,
  )
  assert(Array.isArray(manifesto.chunks) && manifesto.chunks.length === 57, `Esperados 57 chunks, encontrados ${manifesto.chunks?.length}`)

  const idsEsperados = new Set(indice.entradas.map((e) => e.id))
  const entradaPorId = new Map(indice.entradas.map((e) => [e.id, e]))
  const idsEncontrados = new Set()

  const htmlProibidoRe = /<\/?(?:details|summary|br)\b/i
  const urlAbsolutaRe = /https?:\/\/(?:www\.)?heisslab\.com\.br\//i
  const gabaritoSpoilerRe = /\|\s*Gabarito oficial\s*\||Resposta:\s*alternativa\s+[A-E]/i

  for (const chunkInfo of manifesto.chunks) {
    const absPath = path.join(root, 'public', chunkInfo.url.replace(/^\/+/, ''))
    assert(existsSync(absPath), `Chunk ausente em disco: ${absPath}`)

    const pacote = JSON.parse(readFileSync(absPath, 'utf8'))
    assert(pacote.versao === 1, `${chunkInfo.url}: versao != 1`)
    assert(pacote.exame === chunkInfo.exame, `${chunkInfo.url}: exame divergente`)
    assert(pacote.provaCodigo === chunkInfo.provaCodigo, `${chunkInfo.url}: provaCodigo divergente`)
    assert(pacote.itens && typeof pacote.itens === 'object', `${chunkInfo.url}: itens ausente`)

    const entradas = Object.entries(pacote.itens)
    assert(entradas.length === chunkInfo.totalItens, `${chunkInfo.url}: contagem de itens divergente`)

    for (const [qid, aula] of entradas) {
      assert(!idsEncontrados.has(qid), `ID duplicado entre chunks: ${qid}`)
      idsEncontrados.add(qid)

      const esperado = entradaPorId.get(qid)
      assert(esperado, `ID órfão em public/aulas: ${qid}`)
      const urlEsperada = esperado.chunkUrl.replace(/^\/questoes\//, '/aulas/')
      assert(chunkInfo.url === urlEsperada, `${qid}: chunkUrl divergente (${chunkInfo.url} vs ${urlEsperada})`)

      assert(aula.id === qid, `${qid}: campo id inconsistente`)
      assert(aula.temaId === esperado.temaId, `${qid}: temaId inconsistente`)
      assert(typeof aula.duracaoMin === 'number' && aula.duracaoMin > 0, `${qid}: duracaoMin inválido`)
      assert(typeof aula.erroMaisDerrubaPt === 'string' && aula.erroMaisDerrubaPt.trim().length > 0, `${qid}: erroMaisDerrubaPt vazio`)
      assert(typeof aula.objetivoPt === 'string' && aula.objetivoPt.trim().length > 0, `${qid}: objetivoPt vazio`)

      for (const k of ['aberturaMd', 'armadilhaMd', 'conceitoMd', 'vidaRealMd', 'filosofiaMd']) {
        const val = aula.conceito?.[k]
        assert(typeof val === 'string' && val.trim().length > 0, `${qid}: conceito.${k} vazio`)
        assert(!gabaritoSpoilerRe.test(val), `${qid}: possível vazamento de gabarito em conceito.${k}`)
      }

      for (const k of ['resolucaoMd', 'autopsiaMd', 'sinceridadeMd', 'recapMd']) {
        const val = aula.resolucao?.[k]
        assert(typeof val === 'string' && val.trim().length > 0, `${qid}: resolucao.${k} vazio`)
      }

      const exs = aula.resolucao?.exerciciosRelampago
      assert(Array.isArray(exs) && exs.length >= 1, `${qid}: exerciciosRelampago vazio`)
      for (const ex of exs) {
        assert(typeof ex.perguntaMd === 'string' && ex.perguntaMd.trim().length > 0, `${qid}: perguntaMd vazia`)
      }

      for (const str of coletarStringsRecursivo(aula)) {
        assert(!htmlProibidoRe.test(str), `${qid}: tag HTML <details>/<summary>/<br> residual encontrada`)
        assert(!urlAbsolutaRe.test(str), `${qid}: URL absoluta heisslab.com.br não normalizada`)
        assert(!/^##\s*(?:2|13)\./m.test(str), `${qid}: seção 2 ou 13 vazada`)
      }
    }
  }

  const faltantes = [...idsEsperados].filter((id) => !idsEncontrados.has(id))
  assert(faltantes.length === 0, `${faltantes.length} questões sem aula compilada: ${faltantes.slice(0, 5).join(', ')}`)

  console.log(
    `[verify_aulas_chunks] APROVADO: ${idsEncontrados.size}/${idsEsperados.size} aulas verificadas em ` +
      `${manifesto.chunks.length} chunks (0 erros estruturais, 0 tags cruas, 0 spoilers na camada conceitual).`,
  )
}

main()
