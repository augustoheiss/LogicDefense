import React from 'react'
import ReactMarkdown from 'react-markdown'
import rehypeKatex from 'rehype-katex'
import remarkMath from 'remark-math'
import {
  protegerCifraoMoeda,
  protegerMarkdownInline,
} from '../../games/LogicBattle/ilha/estudo/contratosEstudo'

export type AlinhamentoCelula = 'left' | 'center' | 'right'

export type BlocoEnunciado =
  | { readonly tipo: 'markdown'; readonly texto: string }
  | {
      readonly tipo: 'tabela'
      readonly cabecalho: readonly string[]
      readonly alinhamentos: readonly AlinhamentoCelula[]
      readonly linhas: readonly (readonly string[])[]
    }

const RE_SEPARADOR_TABELA = /^\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)+\|?$/

function quebrarLinhaTabela(linha: string): string[] {
  const aparada = linha.trim().replace(/^\|/, '').replace(/\|$/, '')
  return aparada.split('|').map((c) => c.trim())
}

function extrairAlinhamento(celulaSep: string): AlinhamentoCelula {
  const s = celulaSep.trim()
  const esq = s.startsWith(':')
  const dir = s.endsWith(':')
  if (esq && dir) return 'center'
  if (dir) return 'right'
  return 'left'
}

export function dividirBlocosEnunciado(texto: string): BlocoEnunciado[] {
  const linhas = texto.replace(/\r\n/g, '\n').split('\n')
  const blocos: BlocoEnunciado[] = []
  let bufferMd: string[] = []

  const flushMd = () => {
    const joined = bufferMd.join('\n').trim()
    if (joined) blocos.push({ tipo: 'markdown', texto: joined })
    bufferMd = []
  }

  let i = 0
  while (i < linhas.length) {
    const atual = linhas[i].trim()
    const prox = i + 1 < linhas.length ? linhas[i + 1].trim() : ''
    if (atual.includes('|') && RE_SEPARADOR_TABELA.test(prox)) {
      flushMd()
      const cabecalho = quebrarLinhaTabela(atual)
      const alinhamentos = quebrarLinhaTabela(prox).map(extrairAlinhamento)
      const corpo: string[][] = []
      i += 2
      while (i < linhas.length) {
        const l = linhas[i].trim()
        if (!l || !l.includes('|')) break
        corpo.push(quebrarLinhaTabela(l))
        i++
      }
      blocos.push({ tipo: 'tabela', cabecalho, alinhamentos, linhas: corpo })
      continue
    }
    bufferMd.push(linhas[i])
    i++
  }
  flushMd()
  return blocos
}

export const MarkdownInline: React.FC<{ readonly texto: string }> = ({ texto }) => (
  <ReactMarkdown
    remarkPlugins={[remarkMath]}
    rehypePlugins={[rehypeKatex]}
    components={{ p: ({ children }) => <>{children}</> }}
  >
    {protegerMarkdownInline(texto)}
  </ReactMarkdown>
)

const MARCACOES_PALCO_META: Readonly<
  Record<string, { readonly rotulo: string; readonly classe: string }>
> = {
  '@@PALCO:CAMERA@@': { rotulo: '🎬 Olha pra câmera', classe: 'laq-palco--camera' },
  '@@PALCO:PAUSA@@': { rotulo: '🎭 Pausa cômica', classe: 'laq-palco--pausa' },
  '@@PALCO:LOUSA@@': { rotulo: '🖍️ Giz na lousa', classe: 'laq-palco--lousa' },
  '@@PALCO:ATALHO@@': { rotulo: '⚡ Spoiler do atalho', classe: 'laq-palco--atalho' },
}

function substituirMarcacoesPalco(texto: string): string {
  return texto
    .replace(/\[OLHA PRA CÂMERA\]/g, '`@@PALCO:CAMERA@@`')
    .replace(/\[PAUSA CÔMICA\]/g, '`@@PALCO:PAUSA@@`')
    .replace(/\[GIZ NA LOUSA\]/g, '`@@PALCO:LOUSA@@`')
    .replace(/\[SPOILER DO ATALHO\]/g, '`@@PALCO:ATALHO@@`')
}

export interface RenderizadorMarkdownEstudoProps {
  readonly texto: string
  readonly realcarMarcacoesPalco?: boolean
  readonly className?: string
}

export const RenderizadorMarkdownEstudo: React.FC<RenderizadorMarkdownEstudoProps> = ({
  texto,
  realcarMarcacoesPalco = false,
  className,
}) => {
  const blocos = dividirBlocosEnunciado(texto)

  return (
    <div className={className}>
      {blocos.map((bloco, idx) => {
        if (bloco.tipo === 'tabela') {
          return (
            <div key={idx} className="ilha-tabela-wrap">
              <table className="ilha-tabela-enem">
                <thead>
                  <tr>
                    {bloco.cabecalho.map((cel, cIdx) => (
                      <th key={cIdx} style={{ textAlign: bloco.alinhamentos[cIdx] ?? 'left' }}>
                        <MarkdownInline texto={cel} />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {bloco.linhas.map((linha, rIdx) => (
                    <tr key={rIdx}>
                      {linha.map((cel, cIdx) => (
                        <td key={cIdx} style={{ textAlign: bloco.alinhamentos[cIdx] ?? 'left' }}>
                          <MarkdownInline texto={cel} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        }

        const conteudo = realcarMarcacoesPalco
          ? substituirMarcacoesPalco(protegerCifraoMoeda(bloco.texto))
          : protegerCifraoMoeda(bloco.texto)

        return (
          <ReactMarkdown
            key={idx}
            remarkPlugins={[remarkMath]}
            rehypePlugins={[rehypeKatex]}
            components={
              realcarMarcacoesPalco
                ? {
                    code: ({ children, className: codeClassName, ...rest }) => {
                      const raw = typeof children === 'string' ? children.trim() : ''
                      const meta = !codeClassName ? MARCACOES_PALCO_META[raw] : undefined
                      if (meta) {
                        return (
                          <span className={`laq-palco-badge ${meta.classe}`}>
                            {meta.rotulo}
                          </span>
                        )
                      }
                      return (
                        <code className={codeClassName} {...rest}>
                          {children}
                        </code>
                      )
                    },
                  }
                : undefined
            }
          >
            {conteudo}
          </ReactMarkdown>
        )
      })}
    </div>
  )
}
