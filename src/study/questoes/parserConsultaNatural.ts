/**
 * Parser híbrido de consulta natural em português para o acervo de provas (ENEM, SENAI, ETEC).
 *
 * Exemplos suportados:
 *  - "pergunta 2 de enem de 2023"  -> exame='enem', ano=2023, numeroQuestao=2 (Q137 via ordemNaProva)
 *  - "enem 2023 q136" / "136 2023" -> ano=2023, numeroQuestao=136
 *  - "questão 2 senai 2023"        -> exame='senai', ano=2023, numeroQuestao=2 (Q22)
 *  - "etec 2022-2"                 -> exame='etec', provaCodigo='2022-2', ano=2022
 *  - "cge 2215"                    -> exame='senai', codigoCge='2215'
 *  - "\"caixa d'agua\"" / "500 litros" -> busca puramente textual (número contextual NÃO vira questão!)
 */
import type { ConsultaInterpretada, SlugExame } from './contratosBusca'
import { normalizarTextoParaBusca } from './normalizadorBusca'

const STOPWORDS_CONSULTA = new Set([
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
  'matematica',
  'na',
  'nas',
  'no',
  'nos',
  'o',
  'os',
  'para',
  'por',
  'prova',
])

const RE_EXAME = /\b(enem|senai|etec)\b/
const RE_PROVA_CODIGO = /\b(20\d{2})-(\d{1,4}|ppl)\b/
const RE_CGE = /\bcge\s*[-#:]?\s*(\d{4})\b/
const RE_NUMERO_EXPLICITO =
  /\b(?:q\.?\s*|questao\s*(?:n\.?|numero|no)?\s*|pergunta\s*(?:n\.?|numero|no)?\s*|item\s*(?:n\.?|numero|no)?\s*|n[ºo°]\.?\s*)(\d{1,3})\b/
const RE_ANO = /\b(2009|201\d|202\d)\b/

export function interpretarConsultaNatural(consultaBruta: string): ConsultaInterpretada {
  const textoOriginal = consultaBruta ?? ''
  if (!textoOriginal.trim()) {
    return {
      textoOriginal,
      exameDetectado: null,
      provaCodigoDetectado: null,
      codigoCgeDetectado: null,
      anoDetectado: null,
      numeroQuestaoDetectado: null,
      frasesExatas: [],
      tokensTexto: [],
    }
  }

  // 1. Extrai frases exatas entre aspas ("..." ou “...”) antes de detectar tokens estruturais
  const frasesExatas: string[] = []
  const semAspas = textoOriginal.replace(/["“”]([^"“”]+)["“”]/g, (_, trecho: string) => {
    const normFrase = normalizarTextoParaBusca(trecho)
    if (normFrase) frasesExatas.push(normFrase)
    return ' '
  })

  // Normaliza acentos/LaTeX mantendo espaços limpos para parsing estrutural previsível
  let restante = semAspas
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[º°]/g, 'º')
    .replace(/\s+/g, ' ')
    .trim()

  // 2. Exame explícito (`enem`, `senai`, `etec`)
  let exameDetectado: SlugExame | null = null
  const mExame = restante.match(RE_EXAME)
  if (mExame) {
    exameDetectado = mExame[1] as SlugExame
    restante = restante.replace(RE_EXAME, ' ')
  }

  // 3. Código de edição completo (`2022-2`, `2023-2215`, `2020-ppl`)
  let provaCodigoDetectado: string | null = null
  let anoDetectado: number | null = null
  const mProva = restante.match(RE_PROVA_CODIGO)
  if (mProva) {
    provaCodigoDetectado = `${mProva[1]}-${mProva[2]}`
    anoDetectado = Number(mProva[1])
    restante = restante.replace(RE_PROVA_CODIGO, ' ')
  }

  // 4. Código CGE SENAI (`cge 2215`)
  let codigoCgeDetectado: string | null = null
  const mCge = restante.match(RE_CGE)
  if (mCge) {
    codigoCgeDetectado = mCge[1]
    exameDetectado ??= 'senai'
    restante = restante.replace(RE_CGE, ' ')
  }

  // 5. Número explícito de questão (`q136`, `questao 2`, `pergunta 2`, `nº 15`)
  let numeroQuestaoDetectado: number | null = null
  const mNumExp = restante.match(RE_NUMERO_EXPLICITO)
  if (mNumExp) {
    const n = Number(mNumExp[1])
    if (n >= 1 && n <= 180) {
      numeroQuestaoDetectado = n
      restante = restante.replace(RE_NUMERO_EXPLICITO, ' ')
    }
  }

  // 6. Ano isolado (`2009`..`2029`)
  if (anoDetectado === null) {
    const mAno = restante.match(RE_ANO)
    if (mAno) {
      anoDetectado = Number(mAno[1])
      restante = restante.replace(RE_ANO, ' ')
    }
  }

  // 7. Tokens textuais restantes
  const normRestante = normalizarTextoParaBusca(restante)
  let tokensTexto = normRestante ? normRestante.split(' ').filter(Boolean) : []

  const temPistaEstrutural = Boolean(
    exameDetectado !== null ||
      provaCodigoDetectado !== null ||
      codigoCgeDetectado !== null ||
      anoDetectado !== null ||
      numeroQuestaoDetectado !== null,
  )

  if (temPistaEstrutural) {
    tokensTexto = tokensTexto.filter((tok) => !STOPWORDS_CONSULTA.has(tok))
  }

  // Número solto pós-extração estrutural: SOMENTE vira número de questão se NÃO houver
  // outras palavras de conteúdo junto (ex.: "enem 2023 136" ou "136 2023" sim; "500 litros" ou "enem 2023 30 graus" NÃO).
  if (
    numeroQuestaoDetectado === null &&
    (exameDetectado !== null || anoDetectado !== null || provaCodigoDetectado !== null || codigoCgeDetectado !== null) &&
    tokensTexto.length === 1 &&
    /^\d{1,3}$/.test(tokensTexto[0])
  ) {
    const candidato = Number(tokensTexto[0])
    if (candidato >= 1 && candidato <= 180) {
      numeroQuestaoDetectado = candidato
      tokensTexto = []
    }
  }

  // Evita descartar um único dígito útil quando buscado explicitamente ou com outro termo
  tokensTexto = tokensTexto.filter((tok) => tok.length >= 2 || /^\d$/.test(tok))

  return {
    textoOriginal,
    exameDetectado,
    provaCodigoDetectado,
    codigoCgeDetectado,
    anoDetectado,
    numeroQuestaoDetectado,
    frasesExatas,
    tokensTexto,
  }
}
