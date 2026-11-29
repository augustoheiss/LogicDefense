/**
 * Carregador lazy com cache por exame para os 3 shards estáticos (`busca-{enem,senai,etec}.json`),
 * com fallback gracioso para `public/questoes/indice.json` caso falhe o shard em rede offline.
 *
 * Zero dependências Node ou WebGL: seguro para Vite portal + Node SSR test runners.
 */
import {
  carregarIndiceAcervo,
  obterAdaptadorAcervo,
  type LeitorJsonAcervo,
} from '../../games/LogicBattle/ilha/estudo/carregadorAcervo'
import {
  ORIGEM_POR_EXAME,
  SLUGS_EXAMES,
  URL_BUSCA_POR_EXAME,
  type IndiceBuscaExame,
  type RegistroBuscaQuestao,
  type SlugExame,
} from './contratosBusca'

export interface ResultadoCargaShard {
  readonly indice: IndiceBuscaExame
  readonly buscaTextualIndisponivel: boolean
}

export interface ResultadoCargaShards {
  readonly registros: readonly RegistroBuscaQuestao[]
  readonly examesCarregados: readonly SlugExame[]
  readonly buscaTextualIndisponivel: boolean
}

let adaptadorBusca: LeitorJsonAcervo | null = null
const cacheShards = new Map<SlugExame, Promise<ResultadoCargaShard>>()

async function fetchJsonPadrao(urlRelativa: string): Promise<unknown> {
  if (typeof globalThis.fetch !== 'function') {
    throw new Error(`fetch indisponível para carregar ${urlRelativa}`)
  }
  const resp = await globalThis.fetch(urlRelativa)
  if (!resp.ok) {
    throw new Error(`Falha HTTP ${resp.status} ao carregar ${urlRelativa}`)
  }
  return resp.json()
}

function obterLeitorBusca(): LeitorJsonAcervo {
  return adaptadorBusca ?? obterAdaptadorAcervo() ?? fetchJsonPadrao
}

export function configurarAdaptadorBusca(leitor: LeitorJsonAcervo | null): void {
  adaptadorBusca = leitor
  limparCacheBusca()
}

export function obterAdaptadorBusca(): LeitorJsonAcervo | null {
  return adaptadorBusca
}

export function limparCacheBusca(): void {
  cacheShards.clear()
}

async function construirFallbackPorIndice(exame: SlugExame): Promise<IndiceBuscaExame> {
  const origem = ORIGEM_POR_EXAME[exame]
  const indice = await carregarIndiceAcervo()
  const doExame = indice.entradas.filter((e) => e.origem === origem)

  // Agrupa por provaCodigo para preservar numeração ordinal mesmo sem busca-*.json
  const porProva = new Map<string, typeof doExame>()
  for (const e of doExame) {
    const lista = porProva.get(e.provaCodigo)
    if (lista) lista.push(e)
    else porProva.set(e.provaCodigo, [e])
  }

  const registros: RegistroBuscaQuestao[] = []
  const anosSet = new Set<number>()
  const provasSet = new Set<string>()

  for (const [provaCodigo, lista] of porProva.entries()) {
    const ordenada = [...lista].sort((a, b) => a.questao - b.questao || a.id.localeCompare(b.id))
    const totalNaProva = ordenada.length
    provasSet.add(provaCodigo)
    ordenada.forEach((e, idx) => {
      anosSet.add(e.ano)
      registros.push({
        id: e.id,
        origem,
        exame,
        provaCodigo: e.provaCodigo,
        ano: e.ano,
        questao: e.questao,
        ordemNaProva: idx + 1,
        totalNaProva,
        grau: e.grau,
        temaId: e.temaId,
        temFigura: e.temFigura,
        chunkUrl: e.chunkUrl,
        citacaoCurta: `${exame.toUpperCase()} ${e.provaCodigo} · Q.${e.questao}`,
        snippet: 'Prévia textual indisponível no momento — clique para abrir a questão.',
        textoEnunciadoNorm: '',
        textoAlternativasNorm: '',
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

  return {
    versao: 1,
    exame,
    origem,
    geradoEm: indice.geradoEmIso,
    totalQuestoes: registros.length,
    provasDisponiveis: [...provasSet].sort((a, b) => b.localeCompare(a)),
    anosDisponiveis: [...anosSet].sort((a, b) => b - a),
    registros,
  }
}

export async function carregarShardBusca(exame: SlugExame): Promise<ResultadoCargaShard> {
  let emVoo = cacheShards.get(exame)
  if (!emVoo) {
    const url = URL_BUSCA_POR_EXAME[exame]
    emVoo = obterLeitorBusca()(url)
      .then((raw): ResultadoCargaShard => {
        const parsed = raw as IndiceBuscaExame | null
        if (!parsed || parsed.versao !== 1 || parsed.exame !== exame || !Array.isArray(parsed.registros)) {
          throw new Error(`Shard de busca inválido em ${url}`)
        }
        return { indice: parsed, buscaTextualIndisponivel: false }
      })
      .catch(async () => {
        cacheShards.delete(exame)
        const indiceFallback = await construirFallbackPorIndice(exame)
        return { indice: indiceFallback, buscaTextualIndisponivel: true }
      })
    cacheShards.set(exame, emVoo)
  }
  return emVoo
}

export async function carregarShardsBusca(
  exames: readonly SlugExame[] = [],
): Promise<ResultadoCargaShards> {
  const alvos: readonly SlugExame[] =
    exames.length > 0 ? [...new Set(exames)] : SLUGS_EXAMES

  const carregados = await Promise.all(alvos.map((exame) => carregarShardBusca(exame)))
  const registros = carregados.flatMap((res) => res.indice.registros)
  const buscaTextualIndisponivel = carregados.some((res) => res.buscaTextualIndisponivel)

  return {
    registros,
    examesCarregados: alvos,
    buscaTextualIndisponivel,
  }
}
