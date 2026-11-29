/**
 * Suíte unitária da Fase B1 (Normalização LaTeX, Parser Natural, Carregador de Shards, Fallback e Motor de Busca).
 * Executada sobre os shards reais compilados de `public/questoes/busca-{enem,senai,etec}.json`.
 */
import {
  configurarAdaptadorAcervo,
  limparCacheAcervo,
  obterAdaptadorAcervo,
} from '../../games/LogicBattle/ilha/estudo/carregadorAcervo'
import {
  aplicarEventoNoEstado,
  estadoEstudoVazio,
} from '../../games/LogicBattle/ilha/estudo/repositorioEstudo'
import {
  carregarShardBusca,
  carregarShardsBusca,
  configurarAdaptadorBusca,
  limparCacheBusca,
  obterAdaptadorBusca,
} from './carregadorBusca'
import { filtroQuestoesPadrao } from './contratosBusca'
import { calcularFacetasDisponiveis, filtrarERanquearQuestoes } from './motorBuscaQuestoes'
import {
  extrairTrechosDestaque,
  gerarSnippetEnunciado,
  limparLatexParaTextoLegivel,
  normalizarTextoParaBusca,
} from './normalizadorBusca'
import { interpretarConsultaNatural } from './parserConsultaNatural'

function assert(condicao: unknown, mensagem: string): asserts condicao {
  if (!condicao) throw new Error(`buscaQuestoes.test: ${mensagem}`)
}

export async function run(): Promise<void> {
  // T1 — Normalização LaTeX, acentos, decimais, moeda e idempotência
  const sujo = 'A área é $1{,}5\\,\\text{m}^2$ por R\\$ 200{,}00 com \\frac{3}{4} e $4.8$ min ($9^{\\text{os}}$)'
  const norm1 = normalizarTextoParaBusca(sujo)
  const norm2 = normalizarTextoParaBusca(norm1)
  assert(norm1 === norm2, `normalizarTextoParaBusca deve ser idempotente: "${norm1}" !== "${norm2}"`)
  assert(norm1.includes('area'), `esperava "area" em "${norm1}"`)
  assert(norm1.includes('1,5'), `esperava "1,5" em "${norm1}"`)
  assert(norm1.includes('m2'), `esperava "m2" em "${norm1}"`)
  assert(norm1.includes('200,00'), `esperava "200,00" em "${norm1}"`)
  assert(norm1.includes('3/4'), `esperava "3/4" em "${norm1}"`)
  assert(norm1.includes('4,8'), `esperava "4.8" unificado para "4,8" em "${norm1}"`)
  assert(norm1.includes('9os'), `esperava "9os" em "${norm1}"`)
  assert(!norm1.includes('text') && !norm1.includes('frac'), `restou comando LaTeX cru em "${norm1}"`)

  const legivel = limparLatexParaTextoLegivel(sujo)
  assert(!legivel.includes('\\frac') && !legivel.includes('{,}'), `legível sujo: "${legivel}"`)
  const snipCurto = gerarSnippetEnunciado('A luminância de um objeto é', 175)
  assert(snipCurto === 'A luminância de um objeto é', `snippet curto alterado: "${snipCurto}"`)

  // T7 — Parser natural: números contextuais NÃO sequestram numeroQuestaoDetectado
  const parsed500 = interpretarConsultaNatural('500 litros')
  assert(parsed500.numeroQuestaoDetectado === null, '500 litros não pode virar número de questão')
  assert(
    parsed500.tokensTexto.join(' ') === '500 litros',
    `tokens de "500 litros" inesperados: ${JSON.stringify(parsed500.tokensTexto)}`,
  )

  const parsed30g = interpretarConsultaNatural('triângulo 30 graus')
  assert(parsed30g.numeroQuestaoDetectado === null, 'triângulo 30 graus não pode virar número de questão')
  assert(parsed30g.tokensTexto.includes('30') && parsed30g.tokensTexto.includes('triangulo'), 'faltou token em 30 graus')

  const parsedEnem30g = interpretarConsultaNatural('enem 2023 30 graus')
  assert(parsedEnem30g.numeroQuestaoDetectado === null, '"enem 2023 30 graus" não pode virar Q30')

  // Carrega os 3 shards reais via adaptador já configurado pelo runner
  limparCacheBusca()
  const carga = await carregarShardsBusca()
  assert(!carga.buscaTextualIndisponivel, 'shards reais não deveriam sinalizar indisponibilidade')
  assert(carga.registros.length === 1452, `esperava 1452 registros nos 3 shards, vieram ${carga.registros.length}`)

  const baseFiltro = filtroQuestoesPadrao()

  // T2 — Referência ordinal ENEM ("pergunta 2 de enem de 2023" -> Q137, 2ª de Matemática)
  const rOrdEnem = filtrarERanquearQuestoes(carga.registros, {
    ...baseFiltro,
    consulta: 'pergunta 2 de enem de 2023',
  })
  assert(rOrdEnem.length >= 1, 'pergunta 2 de enem de 2023 deveria retornar resultado')
  assert(
    rOrdEnem[0].registro.id === 'enem_2023_d2_c5_q137' &&
      rOrdEnem[0].registro.questao === 137 &&
      rOrdEnem[0].registro.ordemNaProva === 2 &&
      rOrdEnem[0].motivoMatch === 'referencia_ordinal',
    `esperava enem_2023_d2_c5_q137 ordinal, veio ${JSON.stringify(rOrdEnem[0])}`,
  )

  // T3 — Referência oficial ENEM ("enem 2023 q136" e "136 2023")
  const rQ136a = filtrarERanquearQuestoes(carga.registros, { ...baseFiltro, consulta: 'enem 2023 q136' })
  assert(
    rQ136a[0]?.registro.id === 'enem_2023_d2_c5_q136' && rQ136a[0].motivoMatch === 'referencia_exata',
    `enem 2023 q136 falhou: ${rQ136a[0]?.registro.id}`,
  )
  const rQ136b = filtrarERanquearQuestoes(carga.registros, { ...baseFiltro, consulta: '136 2023' })
  assert(
    rQ136b[0]?.registro.id === 'enem_2023_d2_c5_q136',
    `136 2023 deveria priorizar enem_2023_d2_c5_q136, veio ${rQ136b[0]?.registro.id}`,
  )

  // T4 — Referência ordinal SENAI ("questão 2 senai 2023" -> Q22) e CGE 2215
  const rSenaiOrd = filtrarERanquearQuestoes(carga.registros, {
    ...baseFiltro,
    consulta: 'questão 2 senai 2023',
  })
  assert(
    rSenaiOrd[0]?.registro.id === 'senai_2023_2215_q22' &&
      rSenaiOrd[0].registro.questao === 22 &&
      rSenaiOrd[0].registro.ordemNaProva === 2,
    `questão 2 senai 2023 falhou: ${rSenaiOrd[0]?.registro.id}`,
  )
  const rCge = filtrarERanquearQuestoes(carga.registros, { ...baseFiltro, consulta: 'cge 2215' })
  assert(rCge.length === 20, `cge 2215 deveria retornar 20 questões, retornou ${rCge.length}`)

  // T5 — Referência por edição ETEC ("etec 2022-2" -> exatamente 8 questões)
  const rEtec = filtrarERanquearQuestoes(carga.registros, { ...baseFiltro, consulta: 'etec 2022-2' })
  assert(rEtec.length === 8, `etec 2022-2 deveria retornar 8 questões, retornou ${rEtec.length}`)

  // T6 — Busca por frase/palavra real em cada um dos 3 exames + validação de destaque <mark>
  const rFraseEnem = filtrarERanquearQuestoes(carga.registros, {
    ...baseFiltro,
    exames: ['enem'],
    consulta: 'mastro de uma bandeira',
  })
  assert(
    rFraseEnem.slice(0, 3).some((r) => r.registro.id === 'enem_2023_d2_c5_q137'),
    'frase "mastro de uma bandeira" não encontrou Q137 no Top 3',
  )
  assert(rFraseEnem[0].trechosDestaque.length > 0, 'esperava trechosDestaque no snippet do ENEM')
  for (const seg of rFraseEnem[0].trechosDestaque) {
    assert(
      seg.inicio >= 0 && seg.fim > seg.inicio && seg.fim <= rFraseEnem[0].registro.snippet.length,
      `trechoDestaque fora dos limites: ${JSON.stringify(seg)}`,
    )
  }

  const rFraseSenai = filtrarERanquearQuestoes(carga.registros, {
    ...baseFiltro,
    exames: ['senai'],
    consulta: '"cinema interativo"',
  })
  assert(
    rFraseSenai.slice(0, 3).some((r) => r.registro.id === 'senai_2023_2215_q21'),
    'frase exata "cinema interativo" não encontrou senai_2023_2215_q21',
  )

  const rFraseEtec = filtrarERanquearQuestoes(carga.registros, {
    ...baseFiltro,
    exames: ['etec'],
    consulta: 'adubacao da area kg/ha',
  })
  assert(
    rFraseEtec.slice(0, 3).some((r) => r.registro.id === 'etec_2022_2_q04'),
    'busca "adubacao da area kg/ha" não encontrou etec_2022_2_q04',
  )

  // Teste adicional de extrairTrechosDestaque com acentuação preservada
  const trechosAcento = extrairTrechosDestaque('A adubação da área cultivada.', ['adubacao', 'area'])
  assert(trechosAcento.length === 2, `esperava 2 trechos destacados com acento, veio ${trechosAcento.length}`)

  // Filtros combinados: statusEstudo, apenasComFigura, graus e facetas
  let estado = estadoEstudoVazio()
  estado = aplicarEventoNoEstado(estado, {
    tipo: 'acerto',
    quando: 1_000_000,
    itemId: 'etec_2022_2_q04',
    assinatura: 'etec_2022_2_q04',
    origem: 'etec_oficial',
    temaId: 'enem_razoes_escalas',
    grau: 6,
    errosNaConta: 0,
    maiorDicaUsada: 0,
    tempoTotalMs: 12_000,
    fatorBuff: 1,
  })
  const regsEtec = carga.registros.filter((r) => r.exame === 'etec')
  const rDominadas = filtrarERanquearQuestoes(
    regsEtec,
    { ...baseFiltro, exames: ['etec'], statusEstudo: 'dominadas' },
    { estadoEstudo: estado, agoraMs: 1_000_500 },
  )
  assert(
    rDominadas.length === 1 && rDominadas[0].registro.id === 'etec_2022_2_q04',
    `filtro dominadas falhou: ${rDominadas.length}`,
  )
  const facetasEtec = calcularFacetasDisponiveis(regsEtec)
  assert(facetasEtec.totalComFigura === 38, `facetas ETEC figuras esperava 38, veio ${facetasEtec.totalComFigura}`)
  const rComFigG6 = filtrarERanquearQuestoes(regsEtec, {
    ...baseFiltro,
    exames: ['etec'],
    apenasComFigura: true,
    graus: [6],
  })
  assert(rComFigG6.every((r) => r.registro.temFigura && r.registro.grau === 6), 'filtro figura+grau violado')

  // T10 — Imutabilidade + Performance (< 50 ms margem CI, alvo < 15 ms média)
  const snapshotIds = carga.registros.map((r) => r.id)
  const queriesBench = [
    'pergunta 2 de enem de 2023',
    'triangulo retangulo',
    'caixa agua',
    'porcentagem desconto',
    'senai 2018-2152',
    'etec 2022-2',
    'probabilidade',
    'funcao exponencial',
    'media aritmetica',
    'escala mapa',
  ]
  const t0 = performance.now()
  for (let rep = 0; rep < 5; rep++) {
    for (const q of queriesBench) {
      filtrarERanquearQuestoes(carga.registros, { ...baseFiltro, consulta: q })
    }
  }
  const dtTotalMs = performance.now() - t0
  const mediaMs = dtTotalMs / 50
  assert(mediaMs < 50, `latência média alta demais em 50 queries: ${mediaMs.toFixed(2)} ms`)
  const depoisIds = carga.registros.map((r) => r.id)
  assert(
    snapshotIds.length === depoisIds.length && snapshotIds.every((id, idx) => id === depoisIds[idx]),
    'array registros foi mutado durante a busca',
  )

  // T8 — Fallback offline (falha em /questoes/busca-etec.json com indice.json disponível)
  const origAcervo = obterAdaptadorAcervo()
  const origBusca = obterAdaptadorBusca()
  try {
    configurarAdaptadorAcervo(origAcervo)
    limparCacheAcervo()
    configurarAdaptadorBusca(async (urlRelativa) => {
      if (urlRelativa === '/questoes/busca-etec.json') {
        throw new Error('HTTP 500 simulado para ETEC')
      }
      if (!origAcervo) throw new Error('adaptador base ausente')
      return origAcervo(urlRelativa)
    })
    const fallbackEtec = await carregarShardBusca('etec')
    assert(fallbackEtec.buscaTextualIndisponivel === true, 'esperava buscaTextualIndisponivel=true no fallback')
    assert(fallbackEtec.indice.totalQuestoes === 115, `fallback ETEC esperava 115, veio ${fallbackEtec.indice.totalQuestoes}`)
    const rFallbackEtec = filtrarERanquearQuestoes(fallbackEtec.indice.registros, {
      ...baseFiltro,
      exames: ['etec'],
      provaCodigo: '2022-2',
    })
    assert(rFallbackEtec.length === 8, `fallback ETEC 2022-2 esperava 8, veio ${rFallbackEtec.length}`)
  } finally {
    configurarAdaptadorAcervo(origAcervo)
    configurarAdaptadorBusca(origBusca)
    limparCacheBusca()
  }

  console.log(`busca-questoes: ok (1452 registros, media 50 queries=${mediaMs.toFixed(2)} ms)`)
}
