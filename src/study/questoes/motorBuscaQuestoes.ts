/**
 * Motor puro de filtragem facetada, busca textual/estrutural e ranqueamento das questões oficiais.
 *
 * Garantias:
 *  - ZERO mutação do array de entrada `registros`.
 *  - Execução sub-15ms sobre todos os 1.452 registros sem bibliotecas externas.
 *  - Numeração dual (`questao` oficial + `ordemNaProva`) para atender consultas naturais
 *    como "pergunta 2 de enem de 2023" -> ENEM 2023 Q137 (2ª de Matemática).
 */
import { TITULO_TEMA_ESTUDO } from '../../games/LogicBattle/ilha/estudo/contratosEstudo'
import type { EstadoEstudoLocal } from '../../games/LogicBattle/ilha/estudo/repositorioEstudo'
import {
  type ContagemFacetas,
  type FacetasDisponiveis,
  type FiltroQuestoes,
  type FiltroStatusEstudo,
  type MotivoMatchBusca,
  type OrdenacaoBusca,
  type RegistroBuscaQuestao,
  type ResultadoBuscaQuestao,
} from './contratosBusca'
import { extrairTrechosDestaque, normalizarTextoParaBusca } from './normalizadorBusca'
import { interpretarConsultaNatural } from './parserConsultaNatural'

const STOPWORDS_FRASE = new Set([
  'a',
  'as',
  'caderno',
  'da',
  'das',
  'de',
  'do',
  'dos',
  'e',
  'edicao',
  'em',
  'enem',
  'etec',
  'matematica',
  'na',
  'nas',
  'no',
  'nos',
  'o',
  'os',
  'pergunta',
  'por',
  'prova',
  'q',
  'questao',
  'senai',
])

const cacheMetaNorm = new Map<string, string>()

function obterTextoMetaNorm(reg: RegistroBuscaQuestao): string {
  const chave = `${reg.id}::${reg.temaId}`
  let val = cacheMetaNorm.get(chave)
  if (val === undefined) {
    const temaPt = TITULO_TEMA_ESTUDO[reg.temaId] ?? ''
    val = normalizarTextoParaBusca(`${temaPt} ${reg.citacaoCurta} ${reg.provaCodigo} ${reg.exame}`)
    cacheMetaNorm.set(chave, val)
  }
  return val
}

function contemBordaPalavra(textoNorm: string, token: string): boolean {
  if (!textoNorm || !token) return false
  let idx = textoNorm.indexOf(token)
  while (idx !== -1) {
    const antesOk = idx === 0 || textoNorm[idx - 1] === ' '
    if (antesOk) return true
    idx = textoNorm.indexOf(token, idx + 1)
  }
  return false
}

function atendeStatusEstudo(
  itemId: string,
  status: FiltroStatusEstudo,
  estadoEstudo: EstadoEstudoLocal | null | undefined,
  agoraMs: number,
): boolean {
  if (status === 'todas' || !estadoEstudo) return true
  const regItem = estadoEstudo.historicoItens[itemId]
  switch (status) {
    case 'nao_resolvidas':
      return !regItem || regItem.vezesResolvida === 0
    case 'resolvidas':
      return Boolean(regItem && regItem.vezesResolvida > 0)
    case 'dominadas':
      return Boolean(regItem && regItem.dominada)
    case 'revisao_pendente':
      return Boolean(regItem && regItem.proximaRevisaoEmMs <= agoraMs)
  }
}

function compararRegistrosOrdenacao(
  a: RegistroBuscaQuestao,
  b: RegistroBuscaQuestao,
  ordenacao: OrdenacaoBusca,
): number {
  switch (ordenacao) {
    case 'ano_asc':
      return (
        a.ano - b.ano ||
        a.provaCodigo.localeCompare(b.provaCodigo) ||
        a.questao - b.questao ||
        a.id.localeCompare(b.id)
      )
    case 'grau_asc':
      return (
        a.grau - b.grau ||
        b.ano - a.ano ||
        a.questao - b.questao ||
        a.id.localeCompare(b.id)
      )
    case 'grau_desc':
      return (
        b.grau - a.grau ||
        b.ano - a.ano ||
        a.questao - b.questao ||
        a.id.localeCompare(b.id)
      )
    case 'numero_asc':
      return (
        a.questao - b.questao ||
        b.ano - a.ano ||
        b.provaCodigo.localeCompare(a.provaCodigo) ||
        a.id.localeCompare(b.id)
      )
    case 'ano_desc':
    case 'relevancia':
    default:
      return (
        b.ano - a.ano ||
        b.provaCodigo.localeCompare(a.provaCodigo) ||
        a.questao - b.questao ||
        a.id.localeCompare(b.id)
      )
  }
}

export function filtrarERanquearQuestoes(
  registros: readonly RegistroBuscaQuestao[],
  filtro: FiltroQuestoes,
  opcoes?: {
    readonly estadoEstudo?: EstadoEstudoLocal | null
    readonly agoraMs?: number
  },
): ResultadoBuscaQuestao[] {
  const agoraMs = opcoes?.agoraMs ?? Date.now()
  const parsed = interpretarConsultaNatural(filtro.consulta)

  const examesPermitidos = filtro.exames.length > 0 ? new Set(filtro.exames) : null
  const grausPermitidos = filtro.graus.length > 0 ? new Set(filtro.graus) : null

  const provaAlvo = filtro.provaCodigo ?? parsed.provaCodigoDetectado
  const anoAlvo = filtro.ano ?? parsed.anoDetectado
  const numeroAlvo = filtro.numeroQuestao ?? parsed.numeroQuestaoDetectado
  const cgeAlvo = parsed.codigoCgeDetectado

  // Se o filtro explícito restringe exames e a consulta citou OUTRO exame, respeita o escopo e zera.
  if (examesPermitidos && parsed.exameDetectado && !examesPermitidos.has(parsed.exameDetectado)) {
    return []
  }

  // Verifica se há texto corrido original sem pistas estruturais para detectar frase natural completa
  const tokensConsultaLimpa = normalizarTextoParaBusca(parsed.textoOriginal)
    .split(' ')
    .filter((t) => t && !STOPWORDS_FRASE.has(t))
  const fraseCorridaUsuario =
    parsed.frasesExatas.length === 0 &&
    parsed.tokensTexto.length >= 2 &&
    tokensConsultaLimpa.length === parsed.tokensTexto.length
      ? parsed.tokensTexto.join(' ')
      : null

  const temTermosTextuais = parsed.frasesExatas.length > 0 || parsed.tokensTexto.length > 0
  const termosDestaque = [...parsed.frasesExatas, ...parsed.tokensTexto]

  const resultados: ResultadoBuscaQuestao[] = []

  for (let i = 0; i < registros.length; i++) {
    const reg = registros[i]

    if (examesPermitidos && !examesPermitidos.has(reg.exame)) continue
    if (parsed.exameDetectado && reg.exame !== parsed.exameDetectado) continue
    if (provaAlvo && reg.provaCodigo !== provaAlvo) continue
    if (cgeAlvo && !reg.provaCodigo.endsWith(`-${cgeAlvo}`) && reg.provaCodigo !== cgeAlvo) continue
    if (anoAlvo !== null && reg.ano !== anoAlvo) continue
    if (filtro.temaId && reg.temaId !== filtro.temaId) continue
    if (grausPermitidos && !grausPermitidos.has(reg.grau)) continue
    if (filtro.apenasComFigura && !reg.temFigura) continue
    if (!atendeStatusEstudo(reg.id, filtro.statusEstudo, opcoes?.estadoEstudo, agoraMs)) continue

    let pontuacao = 0
    let motivoMatch: MotivoMatchBusca = 'filtro_estrutural'

    // Filtro por número oficial OU posição ordinal na prova
    if (numeroAlvo !== null) {
      const bateOficial = reg.questao === numeroAlvo
      const bateOrdinal = reg.ordemNaProva === numeroAlvo
      if (!bateOficial && !bateOrdinal) continue
      if (bateOficial) {
        pontuacao += 1000
        motivoMatch = 'referencia_exata'
      } else {
        pontuacao += 850
        motivoMatch = 'referencia_ordinal'
      }
    }

    // Matching textual (frases exatas + todos os tokens AND)
    if (temTermosTextuais) {
      const enunc = reg.textoEnunciadoNorm
      const alts = reg.textoAlternativasNorm
      const meta = obterTextoMetaNorm(reg)

      let frasesOk = true
      let fraseNoEnunciado = false
      for (const frase of parsed.frasesExatas) {
        if (enunc.includes(frase)) {
          fraseNoEnunciado = true
          pontuacao += 300
        } else if (alts.includes(frase) || meta.includes(frase)) {
          pontuacao += 120
        } else {
          frasesOk = false
          break
        }
      }
      if (!frasesOk) continue

      let tokensOk = true
      let todosNoEnunciado = parsed.tokensTexto.length > 0
      let complementoEmAltOuMeta = false
      let bonusBorda = 0

      for (const tok of parsed.tokensTexto) {
        const emEnunc = enunc.includes(tok)
        if (emEnunc) {
          if (contemBordaPalavra(enunc, tok)) bonusBorda += 20
          continue
        }
        todosNoEnunciado = false
        if (alts.includes(tok) || meta.includes(tok)) {
          complementoEmAltOuMeta = true
        } else {
          tokensOk = false
          break
        }
      }
      if (!tokensOk) continue

      if (fraseCorridaUsuario && enunc.includes(fraseCorridaUsuario)) {
        fraseNoEnunciado = true
        pontuacao += 300
      }

      if (todosNoEnunciado) {
        pontuacao += 120 + bonusBorda
        if (motivoMatch === 'filtro_estrutural') {
          motivoMatch = fraseNoEnunciado ? 'frase_exata_enunciado' : 'palavras_enunciado'
        }
      } else if (complementoEmAltOuMeta) {
        pontuacao += 40 + bonusBorda
        if (motivoMatch === 'filtro_estrutural') {
          motivoMatch = fraseNoEnunciado ? 'frase_exata_enunciado' : 'palavras_alternativas'
        }
      } else if (fraseNoEnunciado && motivoMatch === 'filtro_estrutural') {
        motivoMatch = 'frase_exata_enunciado'
      }
    }

    const trechosDestaque = temTermosTextuais
      ? extrairTrechosDestaque(reg.snippet, termosDestaque)
      : []

    resultados.push({
      registro: reg,
      pontuacao,
      motivoMatch,
      trechosDestaque,
    })
  }

  resultados.sort((a, b) => {
    if (filtro.ordenacao === 'relevancia' && a.pontuacao !== b.pontuacao) {
      return b.pontuacao - a.pontuacao
    }
    return compararRegistrosOrdenacao(a.registro, b.registro, filtro.ordenacao)
  })

  return resultados
}

/**
 * Calcula contagens de anos, provas, temas, graus e figuras sobre um conjunto de registros.
 */
export function calcularFacetasDisponiveis(
  registros: readonly RegistroBuscaQuestao[],
): FacetasDisponiveis {
  const porAno = new Map<number, number>()
  const porProva = new Map<string, number>()
  const porTema = new Map<string, number>()
  const porGrau = new Map<5 | 6 | 7, number>()
  let totalComFigura = 0

  for (const reg of registros) {
    porAno.set(reg.ano, (porAno.get(reg.ano) ?? 0) + 1)
    porProva.set(reg.provaCodigo, (porProva.get(reg.provaCodigo) ?? 0) + 1)
    porTema.set(reg.temaId, (porTema.get(reg.temaId) ?? 0) + 1)
    porGrau.set(reg.grau, (porGrau.get(reg.grau) ?? 0) + 1)
    if (reg.temFigura) totalComFigura++
  }

  const anos: ContagemFacetas<number>[] = [...porAno.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([valor, quantidade]) => ({ valor, quantidade }))

  const provasCodigo: ContagemFacetas<string>[] = [...porProva.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([valor, quantidade]) => ({ valor, quantidade }))

  const temas: ContagemFacetas<string>[] = [...porTema.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([valor, quantidade]) => ({ valor, quantidade }))

  const graus: ContagemFacetas<5 | 6 | 7>[] = ([5, 6, 7] as const)
    .filter((g) => porGrau.has(g))
    .map((valor) => ({ valor, quantidade: porGrau.get(valor) ?? 0 }))

  return {
    anos,
    provasCodigo,
    temas,
    graus,
    totalComFigura,
  }
}
