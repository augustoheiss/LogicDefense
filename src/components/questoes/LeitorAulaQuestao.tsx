import React from 'react'
import { Link } from 'react-router-dom'
import {
  obterApostilaSugeridaParaTema,
  type AulaQuestaoCompilada,
} from '../../study/aulas/contratosAulas'
import { RenderizadorMarkdownEstudo } from '../../study/markdown/renderizadorEstudo'
import './LeitorAulaQuestao.css'

export interface LeitorAulaQuestaoProps {
  readonly aula: AulaQuestaoCompilada | null
  readonly carregando: boolean
  readonly erro: boolean
  readonly referenciaCurta: string
  readonly temaId: string
  readonly temaTitulo: string
  readonly resolvida: boolean
  readonly solucaoLiberadaManualmente: boolean
  readonly temAnterior: boolean
  readonly temProxima: boolean
  readonly emModoLadoALado?: boolean
  readonly onLiberarSolucaoManual: () => void
  readonly onTentarNovamente: () => void
  readonly onVoltarQuestao: () => void
  readonly onVerOutrasDoAssunto: (temaId: string) => void
  readonly onAnterior: () => void
  readonly onProxima: () => void
}

export const LeitorAulaQuestao: React.FC<LeitorAulaQuestaoProps> = ({
  aula,
  carregando,
  erro,
  referenciaCurta,
  temaId,
  temaTitulo,
  resolvida,
  solucaoLiberadaManualmente,
  temAnterior,
  temProxima,
  emModoLadoALado = false,
  onLiberarSolucaoManual,
  onTentarNovamente,
  onVoltarQuestao,
  onVerOutrasDoAssunto,
  onAnterior,
  onProxima,
}) => {
  const podeVerSolucao = resolvida || solucaoLiberadaManualmente
  const apostilaSugerida = obterApostilaSugeridaParaTema(temaId)

  if (carregando) {
    return (
      <article className="laq-raiz" data-testid="aula-estado-carregando">
        <div className="laq-estado-box">
          <p className="laq-estado-titulo">Carregando aula comentada…</p>
          <p className="laq-estado-desc">
            Preparando a explicação de <strong>{referenciaCurta}</strong> ({temaTitulo}).
          </p>
          {!emModoLadoALado && (
            <button
              type="button"
              className="laq-btn laq-btn--sec"
              onClick={onVoltarQuestao}
            >
              ← Voltar à questão
            </button>
          )}
        </div>
      </article>
    )
  }

  if (erro || !aula) {
    return (
      <article className="laq-raiz" data-testid="aula-estado-erro">
        <div className="laq-estado-box laq-estado-box--erro">
          <p className="laq-estado-titulo">Não foi possível abrir a aula agora</p>
          <p className="laq-estado-desc">
            A questão oficial continua intacta. Você pode tentar carregar novamente ou voltar para continuar a prova.
          </p>
          <div className="laq-estado-acoes">
            <button
              type="button"
              className="laq-btn laq-btn--pri"
              onClick={onTentarNovamente}
            >
              ↻ Tentar novamente
            </button>
            {!emModoLadoALado && (
              <button
                type="button"
                className="laq-btn laq-btn--sec"
                onClick={onVoltarQuestao}
              >
                ← Voltar à questão
              </button>
            )}
            <button
              type="button"
              className="laq-btn laq-btn--sec"
              onClick={() => onVerOutrasDoAssunto(temaId)}
            >
              📚 Ver questões deste assunto
            </button>
          </div>
        </div>
      </article>
    )
  }

  return (
    <article
      className={`laq-raiz${emModoLadoALado ? ' laq-raiz--split' : ''}`}
      data-testid="leitor-aula-questao"
    >
      <header className="laq-cabecalho">
        <div className="laq-meta-linha">
          <span className="laq-pill laq-pill--ref">{referenciaCurta}</span>
          <span className="laq-pill laq-pill--tema">{temaTitulo}</span>
          <span className="laq-pill laq-pill--tempo">⏱️ {aula.duracaoMin} min</span>
          <span
            className={`laq-pill ${podeVerSolucao ? 'laq-pill--ok' : 'laq-pill--protegida'}`}
            data-testid="aula-status-camada"
          >
            {podeVerSolucao ? '✅ Aula completa liberada' : '🛡️ Modo Sem Spoiler'}
          </span>
        </div>

        <h2 className="laq-titulo">🎓 Aula comentada · {referenciaCurta}</h2>
        <p className="laq-objetivo">
          <strong>Objetivo da aula:</strong> {aula.objetivoPt}
        </p>

        <div className="laq-alerta-erro">
          <span className="laq-alerta-rotulo">Erro que mais derruba:</span>{' '}
          <strong>{aula.erroMaisDerrubaPt}</strong>
        </div>
      </header>

      <div className="laq-camada-conceito" data-testid="aula-camada-conceito">
        <section className="laq-secao laq-secao--gancho">
          <h3 className="laq-secao-titulo">🎬 Abertura — o gancho</h3>
          <RenderizadorMarkdownEstudo
            texto={aula.conceito.aberturaMd}
            realcarMarcacoesPalco
            className="laq-prose"
          />
        </section>

        <section className="laq-secao laq-secao--armadilha">
          <h3 className="laq-secao-titulo">🕵️ A armadilha da questão</h3>
          <RenderizadorMarkdownEstudo
            texto={aula.conceito.armadilhaMd}
            realcarMarcacoesPalco
            className="laq-prose"
          />
        </section>

        <section className="laq-secao laq-secao--conceito">
          <h3 className="laq-secao-titulo">💡 O conceito em linguagem de gente</h3>
          <RenderizadorMarkdownEstudo
            texto={aula.conceito.conceitoMd}
            realcarMarcacoesPalco
            className="laq-prose"
          />
        </section>

        <section className="laq-secao laq-secao--vidareal">
          <h3 className="laq-secao-titulo">🌍 Onde isso aparece na vida real</h3>
          <RenderizadorMarkdownEstudo
            texto={aula.conceito.vidaRealMd}
            realcarMarcacoesPalco
            className="laq-prose"
          />
        </section>

        <section className="laq-secao laq-secao--filosofia">
          <h3 className="laq-secao-titulo">
            🦉 Momento filosófico
            {aula.conceito.pensadorTitulo ? ` — ${aula.conceito.pensadorTitulo}` : ''}
          </h3>
          <RenderizadorMarkdownEstudo
            texto={aula.conceito.filosofiaMd}
            realcarMarcacoesPalco
            className="laq-prose"
          />
        </section>
      </div>

      {!podeVerSolucao ? (
        <section className="laq-trava-spoiler" data-testid="aula-trava-spoiler">
          <div className="laq-trava-icone" aria-hidden="true">
            🛡️
          </div>
          <div className="laq-trava-conteudo">
            <h3 className="laq-trava-titulo">
              Hora de testar na questão antes de ver o gabarito
            </h3>
            <p className="laq-trava-desc">
              Você já viu a ideia central e a armadilha sem receber spoiler. A resolução passo a passo,
              a autópsia das alternativas erradas e o gabarito abrem automaticamente ao acertar a questão.
            </p>
            <div className="laq-trava-acoes">
              {!emModoLadoALado && (
                <button
                  type="button"
                  className="laq-btn laq-btn--pri"
                  data-testid="aula-btn-voltar-tentar"
                  onClick={onVoltarQuestao}
                >
                  ← Voltar à questão para tentar responder
                </button>
              )}
              <button
                type="button"
                className="laq-btn laq-btn--sec"
                data-testid="aula-btn-liberar-solucao"
                onClick={onLiberarSolucaoManual}
              >
                🔓 Já tentei — liberar resolução completa e gabarito
              </button>
            </div>
          </div>
        </section>
      ) : (
        <div className="laq-camada-resolucao" data-testid="aula-camada-resolucao">
          <section className="laq-secao laq-secao--resolucao">
            <h3 className="laq-secao-titulo">🧭 Resolução passo a passo</h3>
            <RenderizadorMarkdownEstudo
              texto={aula.resolucao.resolucaoMd}
              realcarMarcacoesPalco
              className="laq-prose"
            />
          </section>

          <section className="laq-secao laq-secao--autopsia">
            <h3 className="laq-secao-titulo">🧟 Autópsia das alternativas erradas</h3>
            <RenderizadorMarkdownEstudo
              texto={aula.resolucao.autopsiaMd}
              realcarMarcacoesPalco
              className="laq-prose"
            />
          </section>

          <section className="laq-secao laq-secao--sinceridade">
            <h3 className="laq-secao-titulo">💬 Sinceridade de professor</h3>
            <RenderizadorMarkdownEstudo
              texto={aula.resolucao.sinceridadeMd}
              realcarMarcacoesPalco
              className="laq-prose"
            />
          </section>

          <section className="laq-secao laq-secao--exercicios">
            <h3 className="laq-secao-titulo">🏋️ Exercício relâmpago</h3>
            <ol className="laq-exercicios-lista">
              {aula.resolucao.exerciciosRelampago.map((ex, idx) => (
                <li key={idx} className="laq-exercicio-item">
                  <div className="laq-exercicio-pergunta">
                    <RenderizadorMarkdownEstudo texto={ex.perguntaMd} className="laq-prose" />
                  </div>
                  {ex.respostaMd && (
                    <details
                      className="laq-exercicio-detalhe"
                      data-testid={`aula-exercicio-detalhe-${idx}`}
                    >
                      <summary className="laq-exercicio-sumario">Ver resposta comentada</summary>
                      <div className="laq-exercicio-resposta">
                        <RenderizadorMarkdownEstudo texto={ex.respostaMd} className="laq-prose" />
                      </div>
                    </details>
                  )}
                </li>
              ))}
            </ol>
          </section>

          <section className="laq-secao laq-secao--recap">
            <h3 className="laq-secao-titulo">✅ Recap em 3 linhas</h3>
            <RenderizadorMarkdownEstudo
              texto={aula.resolucao.recapMd}
              realcarMarcacoesPalco
              className="laq-prose"
            />
          </section>
        </div>
      )}

      <footer className="laq-rodape" data-testid="aula-rodape-continuidade">
        <div className="laq-rodape-grupo">
          {!emModoLadoALado && (
            <button
              type="button"
              className="laq-btn laq-btn--pri"
              data-testid="aula-rodape-voltar-questao"
              onClick={onVoltarQuestao}
            >
              ← Voltar à questão
            </button>
          )}
          <button
            type="button"
            className="laq-btn laq-btn--sec"
            disabled={!temAnterior}
            onClick={onAnterior}
          >
            ◀ Questão anterior
          </button>
          <button
            type="button"
            className="laq-btn laq-btn--sec"
            disabled={!temProxima}
            onClick={onProxima}
          >
            Próxima questão ▶
          </button>
        </div>

        <div className="laq-rodape-grupo">
          <button
            type="button"
            className="laq-btn laq-btn--assunto"
            data-testid="aula-btn-mesmo-assunto"
            onClick={() => onVerOutrasDoAssunto(temaId)}
          >
            📚 Ver outras questões deste assunto
          </button>
          {apostilaSugerida && (
            <Link
              to={`/repositorio/${apostilaSugerida.slug}`}
              className="laq-btn laq-btn--apostila"
              data-testid="aula-link-apostila"
            >
              📖 Ler apostila teórica: {apostilaSugerida.titulo}
            </Link>
          )}
        </div>
      </footer>
    </article>
  )
}
