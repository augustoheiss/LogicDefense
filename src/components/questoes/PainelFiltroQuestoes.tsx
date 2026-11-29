import React, { useEffect, useState } from 'react'
import { tituloDoTema } from '../../games/LogicBattle/ilha/estudo/contratosEstudo'
import type { EstadoEstudoLocal } from '../../study/progresso/repositorioEstudo'
import {
  METADADOS_EXAME,
  SLUGS_EXAMES,
  type FacetasDisponiveis,
  type FiltroQuestoes,
  type FiltroStatusEstudo,
  type OrdenacaoBusca,
  type RegistroBuscaQuestao,
  type ResultadoBuscaQuestao,
  type SlugExame,
  type TrechoDestaque,
} from '../../study/questoes/contratosBusca'
import './PainelFiltroQuestoes.css'

export function renderizarSnippetComDestaque(
  snippet: string,
  trechos: readonly TrechoDestaque[],
): React.ReactNode {
  if (!trechos || trechos.length === 0) return snippet
  const partes: React.ReactNode[] = []
  let cursor = 0
  for (let i = 0; i < trechos.length; i++) {
    const seg = trechos[i]
    if (seg.inicio > cursor) {
      partes.push(snippet.slice(cursor, seg.inicio))
    }
    partes.push(
      <mark key={`${seg.inicio}-${seg.fim}-${i}`} className="pfq-mark">
        {snippet.slice(seg.inicio, seg.fim)}
      </mark>,
    )
    cursor = Math.max(cursor, seg.fim)
  }
  if (cursor < snippet.length) {
    partes.push(snippet.slice(cursor))
  }
  return <>{partes}</>
}

export interface PainelFiltroQuestoesProps {
  readonly variante: 'portal' | 'jogo'
  readonly exameFixo?: SlugExame
  readonly filtro: FiltroQuestoes
  readonly onChangeFiltro: (proximo: FiltroQuestoes) => void
  readonly onLimparFiltros: () => void
  readonly facetas: FacetasDisponiveis
  readonly totalGeral: number
  readonly totalFiltrado: number
  readonly buscaTextualIndisponivel?: boolean
  readonly carregando?: boolean
  readonly resultadosCompactos?: readonly ResultadoBuscaQuestao[]
  readonly limiteCompactosInicial?: number
  readonly itemAtivoId?: string | null
  readonly onSelecionarItem?: (reg: RegistroBuscaQuestao) => void
  readonly renderSeloItem?: (reg: RegistroBuscaQuestao) => React.ReactNode
  readonly estadoEstudo?: EstadoEstudoLocal | null
  readonly abertoMobile?: boolean
  readonly onFecharMobile?: () => void
}

const GRAUS_OFICIAIS: readonly (5 | 6 | 7)[] = [5, 6, 7]

const ROTULO_GRAU_CURTO: Record<5 | 6 | 7, string> = {
  5: 'Grau 5 · Base',
  6: 'Grau 6 · Médio+',
  7: 'Grau 7 · Hard+',
}

export const PainelFiltroQuestoes: React.FC<PainelFiltroQuestoesProps> = ({
  variante,
  exameFixo,
  filtro,
  onChangeFiltro,
  onLimparFiltros,
  facetas,
  totalGeral,
  totalFiltrado,
  buscaTextualIndisponivel = false,
  carregando = false,
  resultadosCompactos,
  limiteCompactosInicial = 40,
  itemAtivoId = null,
  onSelecionarItem,
  renderSeloItem,
  estadoEstudo = null,
  abertoMobile = false,
  onFecharMobile,
}) => {
  const [limiteVisivel, setLimiteVisivel] = useState(limiteCompactosInicial)

  useEffect(() => {
    setLimiteVisivel(limiteCompactosInicial)
  }, [resultadosCompactos, limiteCompactosInicial])

  const placeholderBusca = exameFixo
    ? METADADOS_EXAME[exameFixo].exemploBuscaPlaceholder
    : 'Ex.: "pergunta 2 de enem de 2023", etec 2022-2, caixa d\'água...'

  const alternarExame = (slug: SlugExame) => {
    const atual = filtro.exames
    const existe = atual.includes(slug)
    const proximo = existe ? atual.filter((e) => e !== slug) : [...atual, slug]
    onChangeFiltro({
      ...filtro,
      exames: proximo,
      provaCodigo: null,
      ano: null,
    })
  }

  const alternarGrau = (grau: 5 | 6 | 7) => {
    const existe = filtro.graus.includes(grau)
    const proximo = existe ? filtro.graus.filter((g) => g !== grau) : [...filtro.graus, grau]
    onChangeFiltro({ ...filtro, graus: proximo })
  }

  const itensVisiveis = resultadosCompactos
    ? resultadosCompactos.slice(0, limiteVisivel)
    : []

  const corpo = (
    <aside
      className={`pfq pfq--${variante}${abertoMobile ? ' pfq--aberto-mobile' : ''}`}
      aria-label="Filtro de questões oficiais"
      data-testid="painel-filtro-questoes"
    >
      <div className="pfq-topo">
        <div className="pfq-titulo-wrap">
          <strong className="pfq-titulo">Filtrar questões</strong>
          <span className="pfq-contagem" data-testid="filtro-contagem">
            {carregando ? 'Carregando…' : `${totalFiltrado} de ${totalGeral}`}
          </span>
        </div>
        <div className="pfq-topo-acoes">
          <button
            type="button"
            className="pfq-btn-limpar"
            data-testid="filtro-limpar-btn"
            onClick={onLimparFiltros}
          >
            Limpar
          </button>
          {onFecharMobile && (
            <button
              type="button"
              className="pfq-btn-fechar-mobile"
              data-testid="filtro-fechar-mobile"
              aria-label="Fechar painel de filtros"
              onClick={onFecharMobile}
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {!exameFixo && (
        <div className="pfq-grupo">
          <span className="pfq-rotulo">Provas</span>
          <div className="pfq-chips" role="group" aria-label="Selecionar provas">
            <button
              type="button"
              className="pfq-chip"
              data-testid="filtro-exame-todas"
              aria-pressed={filtro.exames.length === 0}
              onClick={() =>
                onChangeFiltro({ ...filtro, exames: [], provaCodigo: null, ano: null })
              }
            >
              Todas
            </button>
            {SLUGS_EXAMES.map((slug) => (
              <button
                key={slug}
                type="button"
                className="pfq-chip"
                data-testid={`filtro-exame-${slug}`}
                aria-pressed={filtro.exames.includes(slug)}
                onClick={() => alternarExame(slug)}
              >
                {METADADOS_EXAME[slug].sigla}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="pfq-grupo">
        <label className="pfq-rotulo" htmlFor={`pfq-busca-${variante}`}>
          Palavras, frase ou referência
        </label>
        <div className="pfq-busca-box">
          <input
            id={`pfq-busca-${variante}`}
            type="search"
            className="pfq-input"
            data-testid="filtro-busca-input"
            placeholder={placeholderBusca}
            value={filtro.consulta}
            onChange={(e) => onChangeFiltro({ ...filtro, consulta: e.target.value })}
          />
          {filtro.consulta && (
            <button
              type="button"
              className="pfq-busca-limpar"
              aria-label="Limpar busca"
              onClick={() => onChangeFiltro({ ...filtro, consulta: '' })}
            >
              ×
            </button>
          )}
        </div>
        {buscaTextualIndisponivel && (
          <p className="pfq-aviso-offline" data-testid="filtro-aviso-offline">
            Busca por texto indisponível offline; filtros por prova, ano, número e tema seguem ativos.
          </p>
        )}
      </div>

      <div className="pfq-grade-2col">
        <div className="pfq-grupo">
          <label className="pfq-rotulo" htmlFor={`pfq-prova-${variante}`}>
            Edição / Ano
          </label>
          <select
            id={`pfq-prova-${variante}`}
            className="pfq-select"
            data-testid="filtro-prova-select"
            value={filtro.provaCodigo ?? ''}
            onChange={(e) =>
              onChangeFiltro({
                ...filtro,
                provaCodigo: e.target.value || null,
                ano: null,
              })
            }
          >
            <option value="">Todas ({facetas.provasCodigo.length})</option>
            {facetas.provasCodigo.map((p) => (
              <option key={p.valor} value={p.valor}>
                {p.valor} ({p.quantidade})
              </option>
            ))}
          </select>
        </div>

        <div className="pfq-grupo">
          <label className="pfq-rotulo" htmlFor={`pfq-numero-${variante}`}>
            Nº questão
          </label>
          <input
            id={`pfq-numero-${variante}`}
            type="number"
            min={1}
            max={180}
            inputMode="numeric"
            className="pfq-input"
            data-testid="filtro-numero-input"
            placeholder="Ex.: 2 ou 136"
            value={filtro.numeroQuestao ?? ''}
            onChange={(e) => {
              const raw = e.target.value.trim()
              if (!raw) {
                onChangeFiltro({ ...filtro, numeroQuestao: null })
                return
              }
              const n = Number(raw)
              if (Number.isInteger(n) && n >= 1 && n <= 180) {
                onChangeFiltro({ ...filtro, numeroQuestao: n })
              }
            }}
          />
        </div>
      </div>

      <div className="pfq-grupo">
        <label className="pfq-rotulo" htmlFor={`pfq-tema-${variante}`}>
          Tema de Matemática
        </label>
        <select
          id={`pfq-tema-${variante}`}
          className="pfq-select"
          data-testid="filtro-tema-select"
          value={filtro.temaId ?? ''}
          onChange={(e) => onChangeFiltro({ ...filtro, temaId: e.target.value || null })}
        >
          <option value="">Todos os temas</option>
          {facetas.temas.map((t) => (
            <option key={t.valor} value={t.valor}>
              {tituloDoTema(t.valor)} ({t.quantidade})
            </option>
          ))}
        </select>
      </div>

      <div className="pfq-grupo">
        <span className="pfq-rotulo">Dificuldade</span>
        <div className="pfq-chips" role="group" aria-label="Filtrar por grau">
          {GRAUS_OFICIAIS.map((grau) => (
            <button
              key={grau}
              type="button"
              className="pfq-chip"
              data-testid={`filtro-grau-${grau}`}
              aria-pressed={filtro.graus.includes(grau)}
              onClick={() => alternarGrau(grau)}
            >
              {ROTULO_GRAU_CURTO[grau]}
            </button>
          ))}
        </div>
      </div>

      <div className="pfq-grade-2col">
        <div className="pfq-grupo">
          <label className="pfq-rotulo" htmlFor={`pfq-status-${variante}`}>
            Progresso local
          </label>
          <select
            id={`pfq-status-${variante}`}
            className="pfq-select"
            data-testid="filtro-status-select"
            value={filtro.statusEstudo}
            onChange={(e) =>
              onChangeFiltro({
                ...filtro,
                statusEstudo: e.target.value as FiltroStatusEstudo,
              })
            }
          >
            <option value="todas">Todas</option>
            <option value="nao_resolvidas">Não resolvidas</option>
            <option value="resolvidas">Já resolvidas</option>
            <option value="dominadas">Dominadas</option>
            <option value="revisao_pendente">Para revisar</option>
          </select>
        </div>

        <div className="pfq-grupo">
          <label className="pfq-rotulo" htmlFor={`pfq-ordem-${variante}`}>
            Ordenar por
          </label>
          <select
            id={`pfq-ordem-${variante}`}
            className="pfq-select"
            data-testid="filtro-ordenacao-select"
            value={filtro.ordenacao}
            onChange={(e) =>
              onChangeFiltro({
                ...filtro,
                ordenacao: e.target.value as OrdenacaoBusca,
              })
            }
          >
            <option value="relevancia">Mais relevantes</option>
            <option value="ano_desc">Ano (mais recente)</option>
            <option value="ano_asc">Ano (mais antigo)</option>
            <option value="grau_asc">Grau (5 → 7)</option>
            <option value="grau_desc">Grau (7 → 5)</option>
            <option value="numero_asc">Número crescente</option>
          </select>
        </div>
      </div>

      <label className="pfq-checkbox">
        <input
          type="checkbox"
          data-testid="filtro-apenas-figura"
          checked={filtro.apenasComFigura}
          onChange={(e) => onChangeFiltro({ ...filtro, apenasComFigura: e.target.checked })}
        />
        <span>Somente com figura/gráfico ({facetas.totalComFigura})</span>
      </label>

      {resultadosCompactos && onSelecionarItem && (
        <div className="pfq-lista-compacta-wrap" data-testid="filtro-lista-compacta">
          {resultadosCompactos.length === 0 ? (
            <p className="pfq-vazio">
              Nenhuma questão encontrada com esses filtros. Tente remover um termo ou trocar a prova.
            </p>
          ) : (
            <ul className="pfq-lista-compacta">
              {itensVisiveis.map((res) => {
                const reg = res.registro
                const ativo = itemAtivoId === reg.id
                const hist = estadoEstudo?.historicoItens[reg.id]
                const seloExtra = renderSeloItem?.(reg)
                return (
                  <li key={reg.id}>
                    <button
                      type="button"
                      className={`pfq-item-btn${ativo ? ' ativo' : ''}`}
                      data-testid={`filtro-item-${reg.id}`}
                      aria-current={ativo ? 'true' : undefined}
                      onClick={() => {
                        onSelecionarItem(reg)
                        onFecharMobile?.()
                      }}
                    >
                      <span className="pfq-item-cabeca">
                        <span className="pfq-item-ref">
                          {METADADOS_EXAME[reg.exame].sigla} {reg.provaCodigo} · Q.{reg.questao}
                          {reg.questao !== reg.ordemNaProva ? ` (${reg.ordemNaProva}ª)` : ''}
                        </span>
                        <span className="pfq-item-badges">
                          {hist?.dominada ? (
                            <span className="pfq-badge-ok" title="Dominada">★</span>
                          ) : hist && hist.vezesResolvida > 0 ? (
                            <span className="pfq-badge-ok" title="Resolvida">✓</span>
                          ) : null}
                          {seloExtra}
                        </span>
                      </span>
                      <span className="pfq-item-snip">
                        {renderizarSnippetComDestaque(reg.snippet, res.trechosDestaque)}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}

          {resultadosCompactos.length > itensVisiveis.length && (
            <button
              type="button"
              className="pfq-btn-ver-mais"
              data-testid="filtro-ver-mais-btn"
              onClick={() => setLimiteVisivel((v) => v + limiteCompactosInicial)}
            >
              Ver mais ({resultadosCompactos.length - itensVisiveis.length} restantes)
            </button>
          )}
        </div>
      )}
    </aside>
  )

  if (abertoMobile && onFecharMobile) {
    return (
      <div className="pfq-drawer-wrap">
        <div
          className="pfq-drawer-backdrop"
          aria-hidden="true"
          onClick={onFecharMobile}
        />
        {corpo}
      </div>
    )
  }

  return corpo
}
