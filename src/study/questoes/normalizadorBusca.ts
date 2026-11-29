/**
 * Funções puras de limpeza de Markdown/LaTeX e normalização de texto para busca offline.
 *
 * Invariantes:
 *  - Zero dependências externas (Node-safe e Browser-safe).
 *  - `normalizarTextoParaBusca` é pura e estritamente idempotente: `f(f(x)) === f(x)`.
 *  - `limparLatexParaTextoLegivel` nunca retorna comandos LaTeX crus como `\frac`, `\text{` ou `{,}`.
 */
import type { TrechoDestaque } from './contratosBusca'

const SENTINELA_RS = '__BRL_RS__'
const SENTINELA_USS = '__USD_USS__'

const RE_SEPARADOR_TABELA = /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)+\|?\s*$/

/**
 * Converte Markdown + LaTeX de questões oficiais em prosa legível em português,
 * preservando símbolos humanos (R$, US$, %, °, frações `a/b`, decimais `1,5`).
 */
export function limparLatexParaTextoLegivel(markdown: string): string {
  if (!markdown) return ''

  // Remove linhas separadoras de tabela (`| :---: |`) mantendo conteúdo das células
  const semSeparadoresTabela = markdown
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((linha) => !RE_SEPARADOR_TABELA.test(linha))
    .join('\n')

  let s = semSeparadoresTabela
    // Protege símbolos monetários escapados ou crus antes de remover delimitadores `$`
    .replace(/R\\\$/g, SENTINELA_RS)
    .replace(/US\\\$/g, SENTINELA_USS)
    .replace(/\bR\$(?=\s*[\d_])/g, SENTINELA_RS)
    .replace(/\bUS\$(?=\s*[\d_])/g, SENTINELA_USS)
    // Remove imagens/links Markdown mantendo texto humano
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, ' $1 ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, ' $1 ')
    // Autolinks Markdown de URL (<http://...>) -> preserva apenas domínio ou limpa colchetes
    .replace(/<(https?:\/\/[^>\s]+)>/gi, ' $1 ')
    // Ambientes LaTeX (`\begin{array}{r}`, `\begin{cases}`, etc.) e quebras `\\[6pt]`
    .replace(/\\begin\{[^}]+\}(?:\{[^{}]*\})?/g, ' ')
    .replace(/\\end\{[^}]+\}/g, ' ')
    .replace(/\\\\(?:\[[^\]]*\])?/g, ' ')
    // Decimal LaTeX `{,}` -> `,` e separador fino `1\,200` -> `1200`
    .replace(/\{,\}/g, ',')
    .replace(/(\d)\\[,;:!]+(?=\d)/g, '$1')
    .replace(/(\d)\\\s+(?=\d)/g, '$1')

  // Desembrulha frações simples/aninhadas em até 4 passadas
  for (let i = 0; i < 4; i++) {
    const prox = s.replace(/\\(?:d?frac)\{([^{}]*)\}\{([^{}]*)\}/g, '$1/$2')
    if (prox === s) break
    s = prox
  }

  // Desembrulha macros de texto e anotação (`\text{...}`, `\mathrm{...}`, `\overline{...}`, etc.)
  const RE_MACRO_TEXTO =
    /\\(?:text|textbf|textit|textrm|mathrm|mathbf|mathit|mathsf|mathtt|mathbb|mathcal|operatorname|overline|underline|hat|bar|vec|tilde|sqrt)\{([^{}]*)\}/g
  for (let i = 0; i < 4; i++) {
    const prox = s.replace(RE_MACRO_TEXTO, (_, conteudo: string) => `${conteudo}`)
    if (prox === s) break
    s = prox
  }

  s = s
    .replace(/\^?\\circ\b/g, '°')
    .replace(/\\%/g, '%')
    .replace(/\\&/g, '&')
    .replace(/\\(?:times|cdot)\b/g, '×')
    .replace(/\\(?:leq?)\b/g, '<=')
    .replace(/\\(?:geq?)\b/g, '>=')
    .replace(/\\neq\b/g, '!=')
    .replace(/\\approx\b/g, '≈')
    .replace(/\\pi\b/g, 'pi')
    .replace(/\\Delta\b/g, 'delta')
    .replace(/\\(alpha|beta|gamma|theta|varphi|phi|omega|sigma|lambda|mu)\b/gi, '$1')
    .replace(/\\(?:left|right|quad|qquad|hline|vdots|cdots|dots|ldots|ell|in|subset|cup|cap|mid|cos|sin|sen|tan|tg|log)\b/g, (m) => {
      const cmd = m.slice(1)
      return cmd === 'cos' || cmd === 'sin' || cmd === 'sen' || cmd === 'tan' || cmd === 'tg' || cmd === 'log'
        ? ` ${cmd} `
        : ' '
    })
    // Expoentes comuns como `m^2`, `10^3`, `9^{os}` -> `m2`, `10^3` / `9os`
    .replace(/(\w)\^\{([^{}]+)\}/g, '$1$2')
    .replace(/(\w)\^([A-Za-z0-9])/g, '$1$2')
    // Remove demais comandos LaTeX residuais `\comando` e delimitadores
    .replace(/\\[a-zA-Z]+/g, ' ')
    .replace(/\\[,;:! ]/g, ' ')
    .replace(/\$\$/g, ' ')
    .replace(/\$/g, ' ')
    .replace(/[{}^]/g, '')
    // Markdown inline / cabeçalhos / tabelas
    .replace(/[*_`|]+/g, ' ')
    .replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/^\s*>\s+/gm, '')
    .split(SENTINELA_RS)
    .join('R$ ')
    .split(SENTINELA_USS)
    .join('US$ ')
    .replace(/\s+([,.;:!?%°])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()

  return s
}

/**
 * Gera trecho curto limpo para exibição nos cards de resultado e destaque `<mark>`.
 */
export function gerarSnippetEnunciado(enunciadoMarkdown: string, maxChars = 175): string {
  const limpo = limparLatexParaTextoLegivel(enunciadoMarkdown)
    .replace(/<\/?(?:script|style|iframe|object|embed|div|span|p|br|img|a)\b[^>]*>/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  if (!limpo) return 'Questão oficial com apoio visual.'
  if (limpo.length <= maxChars) return limpo

  const recorte = limpo.slice(0, maxChars)
  const ultimoEspaco = recorte.lastIndexOf(' ')
  const base = ultimoEspaco >= Math.floor(maxChars * 0.55) ? recorte.slice(0, ultimoEspaco) : recorte
  return `${base.replace(/[,.;:!?-]+$/, '').trim()}…`
}

/**
 * Normaliza qualquer string (Markdown/LaTeX cru ou consulta livre do usuário) para matching offline:
 * NFD + remoção de diacríticos + minúsculas + decimal unificado (`1.5` e `1,5` -> `1,5`).
 */
export function normalizarTextoParaBusca(texto: string): string {
  if (!texto) return ''
  const legivel = limparLatexParaTextoLegivel(texto)
  const semAcento = legivel
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

  return semAcento
    .replace(/(\d)\.(\d)/g, '$1,$2')
    .replace(/\br\$/g, ' brltoken ')
    .replace(/\bus\$/g, ' usdtoken ')
    .replace(/[^a-z0-9,/%+\-]+/g, ' ')
    .replace(/\bbrltoken\b/g, 'r$')
    .replace(/\busdtoken\b/g, 'us$')
    .replace(/(?:^|\s)[,%+\-]+(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Normaliza uma string preservando um mapa de índices para a string original,
 * permitindo destacar trechos exatos no `snippet` acentuado via `<mark>`.
 */
export function normalizarSemAcentoComMapa(textoOriginal: string): {
  readonly norm: string
  readonly mapaOriginal: readonly number[]
} {
  let norm = ''
  const mapaOriginal: number[] = []

  for (let i = 0; i < textoOriginal.length; i++) {
    const chOrig = textoOriginal[i]
    const chNorm = chOrig.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    for (let k = 0; k < chNorm.length; k++) {
      let c = chNorm[k]
      if (
        c === '.' &&
        i > 0 &&
        i + 1 < textoOriginal.length &&
        /\d/.test(textoOriginal[i - 1]) &&
        /\d/.test(textoOriginal[i + 1])
      ) {
        c = ','
      }
      norm += c
      mapaOriginal.push(i)
    }
  }

  return { norm, mapaOriginal }
}

/**
 * Localiza e mescla intervalos `{ inicio, fim }` de destaque dentro do `snippet` legível.
 */
export function extrairTrechosDestaque(
  snippet: string,
  termosNormalizados: readonly string[],
): TrechoDestaque[] {
  if (!snippet || termosNormalizados.length === 0) return []

  const termosValidos = [...new Set(termosNormalizados.map((t) => t.trim()).filter((t) => t.length >= 2))]
  if (termosValidos.length === 0) return []

  const { norm, mapaOriginal } = normalizarSemAcentoComMapa(snippet)
  const intervalos: TrechoDestaque[] = []

  for (const termo of termosValidos) {
    let pos = 0
    while (pos < norm.length) {
      const idx = norm.indexOf(termo, pos)
      if (idx === -1) break
      const fimNorm = idx + termo.length - 1
      const origIni = mapaOriginal[idx]
      const origFimBase = mapaOriginal[fimNorm]
      if (origIni !== undefined && origFimBase !== undefined) {
        let origFim = origFimBase + 1
        while (origFim < snippet.length && /[\u0300-\u036f]/.test(snippet[origFim])) {
          origFim++
        }
        intervalos.push({ inicio: origIni, fim: Math.min(snippet.length, origFim) })
      }
      pos = idx + termo.length
    }
  }

  if (intervalos.length === 0) return []

  intervalos.sort((a, b) => a.inicio - b.inicio || a.fim - b.fim)
  const mesclados: TrechoDestaque[] = [intervalos[0]]
  for (let i = 1; i < intervalos.length; i++) {
    const atual = intervalos[i]
    const ultimo = mesclados[mesclados.length - 1]
    if (atual.inicio <= ultimo.fim) {
      mesclados[mesclados.length - 1] = {
        inicio: ultimo.inicio,
        fim: Math.max(ultimo.fim, atual.fim),
      }
    } else {
      mesclados.push(atual)
    }
  }

  return mesclados
}
