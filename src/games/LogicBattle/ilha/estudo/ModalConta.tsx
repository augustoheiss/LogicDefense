import React, { useEffect, useMemo, useRef, useState } from 'react'
import 'katex/dist/katex.min.css'
import { PainelFiltroQuestoes } from '../../../../components/questoes/PainelFiltroQuestoes'
import type {
  FacetasDisponiveis,
  FiltroQuestoes,
  RegistroBuscaQuestao,
  ResultadoBuscaQuestao,
} from '../../../../study/questoes/contratosBusca'
import { fatorDoBuff } from '../buffPorErro'
import {
  calcularRecompensaCustomizada,
  GRAU_PARTIDA,
  PARTIDA,
  type GrauConta,
  type RecompensaCustomizadaPartida,
} from '../partidaPolicies'
import { AberturaQuestao, dividirBlocosEnunciado, MarkdownInline } from './AberturaQuestao'
import type { DesafioUnificado } from './contratosEstudo'
import { classificarFigurasParaApresentacao, figurasEfetivas } from './figurasEnem'
import { PainelDicas } from './PainelDicas'
import type { EstadoEstudoLocal } from './repositorioEstudo'

export { dividirBlocosEnunciado }

export interface ModalContaProps {
  readonly desafio: DesafioUnificado | null
  readonly grauSelecionado: GrauConta
  readonly carregando: boolean
  readonly erroCarregamento?: boolean
  readonly dicasAbertas: 0 | 1 | 2 | 3
  readonly erradasClicadas: readonly string[]
  readonly diagnosticoAtual: string
  readonly ultimoGanhoPt?: string
  readonly erros: number
  readonly resolvida: boolean
  readonly temaTreinoAtivo?: string | null
  readonly modoPersonalizado?: boolean
  readonly onAtivarPersonalizado?: () => void
  readonly filtroCustom?: FiltroQuestoes
  readonly onChangeFiltroCustom?: (proximo: FiltroQuestoes) => void
  readonly onLimparFiltroCustom?: () => void
  readonly facetasCustom?: FacetasDisponiveis
  readonly resultadosCustom?: readonly ResultadoBuscaQuestao[]
  readonly totalGeralCustom?: number
  readonly carregandoBuscaCustom?: boolean
  readonly buscaTextualIndisponivel?: boolean
  readonly estadoEstudo?: EstadoEstudoLocal | null
  readonly contagemResolucoesNaPartida?: ReadonlyMap<string, number>
  readonly recompensaCustomAtiva?: RecompensaCustomizadaPartida | null
  readonly selecaoUrlAtiva?: readonly string[]
  readonly onLimparSelecaoUrl?: () => void
  readonly onSelecionarRegistroCustom?: (reg: RegistroBuscaQuestao) => void
  readonly onSelecionarGrau: (grau: GrauConta) => void
  readonly onResponder: (altId: string) => void
  readonly onPedirDica: (nivel: 1 | 2 | 3) => void
  readonly onProximaQuestao: () => void
  readonly onTentarNovamente?: () => void
  readonly onMinimizarJogo: () => void
  readonly onDesistirETrocar: () => void
  readonly onAbrirCaderno: () => void
  readonly onLimparTemaTreino?: () => void
}

const GRAUS_TODOS: readonly GrauConta[] = [1, 2, 3, 4, 5, 6, 7]
const GRAUS_MOTOR: readonly GrauConta[] = [1, 2, 3, 4]

export const ModalConta: React.FC<ModalContaProps> = ({
  desafio,
  grauSelecionado,
  carregando,
  erroCarregamento,
  dicasAbertas,
  erradasClicadas,
  diagnosticoAtual,
  ultimoGanhoPt,
  erros,
  resolvida,
  temaTreinoAtivo,
  modoPersonalizado = false,
  onAtivarPersonalizado,
  filtroCustom,
  onChangeFiltroCustom,
  onLimparFiltroCustom,
  facetasCustom,
  resultadosCustom,
  totalGeralCustom = 0,
  carregandoBuscaCustom = false,
  buscaTextualIndisponivel = false,
  estadoEstudo = null,
  contagemResolucoesNaPartida,
  recompensaCustomAtiva = null,
  selecaoUrlAtiva,
  onLimparSelecaoUrl,
  onSelecionarRegistroCustom,
  onSelecionarGrau,
  onResponder,
  onPedirDica,
  onProximaQuestao,
  onTentarNovamente,
  onMinimizarJogo,
  onDesistirETrocar,
  onAbrirCaderno,
  onLimparTemaTreino,
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null)
  const [railDesktopAberto, setRailDesktopAberto] = useState(true)
  const [drawerMobileAberto, setDrawerMobileAberto] = useState(false)

  const grausDisponiveis = PARTIDA.enemHabilitado ? GRAUS_TODOS : GRAUS_MOTOR
  const buffPct = Math.round(fatorDoBuff(erros) * 10000) / 100
  const buffTexto = `${String(buffPct).replace('.', ',')}%`
  const erradasSet = useMemo(() => new Set(erradasClicadas), [erradasClicadas])
  const blocos = useMemo(
    () => (desafio ? dividirBlocosEnunciado(desafio.enunciadoMarkdown) : []),
    [desafio],
  )
  const figuras = useMemo(() => (desafio ? figurasEfetivas(desafio) : []), [desafio])
  const enunciadoTemTabela = useMemo(
    () => blocos.some((bloco) => bloco.tipo === 'tabela'),
    [blocos],
  )
  const figurasClassificadas = useMemo(
    () => classificarFigurasParaApresentacao(figuras, { enunciadoTemTabela }),
    [figuras, enunciadoTemTabela],
  )
  const modoPalco = Boolean(desafio && figurasClassificadas.enunciado.length > 0)

  const painelFiltroDisponivel = Boolean(
    modoPersonalizado &&
      filtroCustom &&
      onChangeFiltroCustom &&
      onLimparFiltroCustom &&
      facetasCustom &&
      resultadosCustom &&
      onSelecionarRegistroCustom,
  )

  useEffect(() => {
    cardRef.current?.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    if (!modoPersonalizado) setDrawerMobileAberto(false)
  }, [modoPersonalizado])

  const renderCorpoQuestao = () => (
    <div className="ilha-card-corpo">
      {erroCarregamento ? (
        <div className="ilha-conta-erro">
          <p>Não foi possível carregar a questão agora.</p>
          {onTentarNovamente && (
            <button type="button" className="ilha-pos-acerto-proxima" onClick={onTentarNovamente}>
              Tentar novamente
            </button>
          )}
        </div>
      ) : carregando ? (
        <p className="ilha-conta-carregando">Carregando questão...</p>
      ) : !desafio ? (
        <p className="ilha-conta-carregando">
          {modoPersonalizado
            ? 'Nenhuma questão encontrada para este filtro. Ajuste ou limpe o filtro ao lado.'
            : 'Carregando questão...'}
        </p>
      ) : (
        <>
          <AberturaQuestao
            desafio={desafio}
            blocos={blocos}
            figurasClassificadas={figurasClassificadas}
            erradasSet={erradasSet}
            resolvida={resolvida}
            onResponder={onResponder}
          />

          {diagnosticoAtual && (
            <p
              className={`ilha-diagnostico${resolvida ? ' acerto' : ' erro'}`}
              data-testid="ilha-conta-diagnostico"
            >
              <MarkdownInline texto={diagnosticoAtual} />
              {!resolvida && erros > 0 ? ` · Buff reduzido para ${buffTexto}` : ''}
            </p>
          )}

          <PainelDicas
            desafio={desafio}
            dicasAbertas={dicasAbertas}
            resolvida={resolvida}
            ultimoGanhoPt={ultimoGanhoPt}
            onPedirDica={onPedirDica}
            onProximaQuestao={onProximaQuestao}
            onVoltarJogo={onMinimizarJogo}
          />
        </>
      )}
    </div>
  )

  return (
    <div
      className="ilha-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Desafio Matemático"
      data-testid="ilha-modal-conta"
    >
      <div
        ref={cardRef}
        className={`ilha-card${modoPalco ? ' ilha-card-palco' : ''}${
          painelFiltroDisponivel ? ' ilha-card--com-filtro' : ''
        }`}
        tabIndex={-1}
      >
        <header className="ilha-card-topo">
          <div className="ilha-card-badges">
            <span className="ilha-badge-tempo" data-testid="ilha-badge-tempo-real">
              ⚡ Tempo real (100%)
            </span>
            <span
              className={`ilha-badge-buff${erros > 0 ? ' reduzido' : ''}`}
              data-testid="ilha-badge-buff"
            >
              Buff: {buffTexto}
            </span>
            {modoPersonalizado && recompensaCustomAtiva && (
              <span
                className={`ilha-badge-custom-valor${
                  recompensaCustomAtiva.noPisoMinimo
                    ? ' piso'
                    : recompensaCustomAtiva.repeticoesAnteriores > 0
                      ? ' reduzido'
                      : ''
                }`}
                data-testid="ilha-badge-custom-valor"
                title="1ª vez na partida vale +512; cada repetição cai pela metade até travar em +4"
              >
                🎯 Vale {recompensaCustomAtiva.seloValorPt}
              </span>
            )}
            {!modoPersonalizado && temaTreinoAtivo && (
              <span className="ilha-badge-treino" title="Treino direcionado do seu Caderno de Estudo">
                <span>Foco direcionado</span>
                {onLimparTemaTreino && (
                  <button
                    type="button"
                    className="ilha-badge-treino-limpar"
                    data-testid="ilha-limpar-foco"
                    title="Sair do foco direcionado"
                    aria-label="Sair do foco direcionado"
                    onClick={onLimparTemaTreino}
                  >
                    ×
                  </button>
                )}
              </span>
            )}
          </div>
          <div className="ilha-card-acoes-topo">
            <button
              type="button"
              className="ilha-btn-topo-caderno"
              data-testid="ilha-conta-abrir-caderno"
              onClick={onAbrirCaderno}
            >
              Caderno<span className="ilha-atalho-tecla"> (G)</span>
            </button>
            <button
              type="button"
              className="ilha-btn-topo-jogo"
              data-testid="ilha-conta-minimizar"
              onClick={onMinimizarJogo}
            >
              Jogo<span className="ilha-atalho-tecla"> (Q)</span>
            </button>
          </div>
        </header>

        <div className="ilha-tiers" role="group" aria-label="Escolha o grau de dificuldade">
          {grausDisponiveis.map((item) => {
            const spec = GRAU_PARTIDA[item]
            return (
              <button
                key={item}
                type="button"
                data-testid={`ilha-tier-${item}`}
                aria-pressed={!modoPersonalizado && item === grauSelecionado}
                title={spec.sub}
                onClick={() => onSelecionarGrau(item)}
              >
                {spec.rotulo}
              </button>
            )
          })}
          {PARTIDA.filtroCustomizadoHabilitado && PARTIDA.enemHabilitado && onAtivarPersonalizado && (
            <button
              type="button"
              className="ilha-tier-personalizado"
              data-testid="ilha-tier-personalizado"
              aria-pressed={modoPersonalizado}
              title="Escolha prova (ENEM, SENAI, ETEC), ano, nº ou frase · 1ª vez paga +512 e cai pela metade até +4"
              onClick={onAtivarPersonalizado}
            >
              🎯 Personalizado (+512)
            </button>
          )}
        </div>

        {painelFiltroDisponivel &&
        filtroCustom &&
        onChangeFiltroCustom &&
        onLimparFiltroCustom &&
        facetasCustom &&
        resultadosCustom &&
        onSelecionarRegistroCustom ? (
          <>
            <div className="ilha-filtro-barra-controle">
              <button
                type="button"
                className="ilha-filtro-toggle"
                data-testid="ilha-filtro-toggle"
                onClick={() => setRailDesktopAberto((v) => !v)}
              >
                {railDesktopAberto
                  ? '◀ Ocultar filtro'
                  : `▶ Mostrar filtro (${resultadosCustom.length})`}
              </button>

              <button
                type="button"
                className="ilha-filtro-abrir-mobile"
                data-testid="ilha-filtro-abrir-mobile"
                onClick={() => setDrawerMobileAberto(true)}
              >
                🔍 Filtrar / Escolher ({resultadosCustom.length})
              </button>

              {selecaoUrlAtiva && selecaoUrlAtiva.length > 0 && onLimparSelecaoUrl && (
                <div className="ilha-filtro-lista-portal" data-testid="ilha-filtro-lista-portal">
                  <span>Lista do Repositório ({selecaoUrlAtiva.length})</span>
                  <button type="button" onClick={onLimparSelecaoUrl}>
                    Mostrar todo acervo
                  </button>
                </div>
              )}
            </div>

            <div
              className={`ilha-card-layout-personalizado${
                railDesktopAberto ? ' rail-aberto' : ' rail-recolhido'
              }`}
            >
              <div
                className={`ilha-filtro-rail${
                  drawerMobileAberto ? ' ilha-filtro-rail--drawer-aberto' : ''
                }`}
              >
                <PainelFiltroQuestoes
                  variante="jogo"
                  filtro={filtroCustom}
                  onChangeFiltro={onChangeFiltroCustom}
                  onLimparFiltros={onLimparFiltroCustom}
                  facetas={facetasCustom}
                  totalGeral={totalGeralCustom}
                  totalFiltrado={resultadosCustom.length}
                  buscaTextualIndisponivel={buscaTextualIndisponivel}
                  carregando={carregandoBuscaCustom}
                  resultadosCompactos={resultadosCustom}
                  itemAtivoId={desafio?.id ?? null}
                  onSelecionarItem={onSelecionarRegistroCustom}
                  renderSeloItem={(reg) => {
                    const r = calcularRecompensaCustomizada(reg.id, contagemResolucoesNaPartida)
                    return (
                      <span
                        className={`ilha-selo-item-valor${
                          r.noPisoMinimo ? ' piso' : r.repeticoesAnteriores > 0 ? ' reduzido' : ''
                        }`}
                      >
                        {r.seloValorPt}
                      </span>
                    )
                  }}
                  estadoEstudo={estadoEstudo}
                  abertoMobile={drawerMobileAberto}
                  onFecharMobile={() => setDrawerMobileAberto(false)}
                />
              </div>
              {renderCorpoQuestao()}
            </div>
          </>
        ) : (
          renderCorpoQuestao()
        )}

        <footer className="ilha-card-rodape">
          {!resolvida && (
            <button
              type="button"
              className="ilha-desistir"
              data-testid="ilha-conta-desistir"
              disabled={carregando || !desafio}
              onClick={onDesistirETrocar}
            >
              Desistir e trocar
            </button>
          )}
          <button
            type="button"
            className="ilha-fechar"
            data-testid="ilha-conta-fechar"
            onClick={onMinimizarJogo}
          >
            Voltar ao jogo<span className="ilha-atalho-tecla"> (Q)</span>
          </button>
        </footer>
      </div>
    </div>
  )
}
