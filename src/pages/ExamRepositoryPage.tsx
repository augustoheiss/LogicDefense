import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import 'katex/dist/katex.min.css'
import '../styles/questao-oficial.css'
import './ExamRepositoryPage.css'
import {
  PainelFiltroQuestoes,
  renderizarSnippetComDestaque,
} from '../components/questoes/PainelFiltroQuestoes'
import {
  AberturaQuestao,
  dividirBlocosEnunciado,
  MarkdownInline,
} from '../games/LogicBattle/ilha/estudo/AberturaQuestao'
import { carregarQuestaoPorEntrada } from '../games/LogicBattle/ilha/estudo/carregadorAcervo'
import { tituloDoTema, type DesafioUnificado } from '../games/LogicBattle/ilha/estudo/contratosEstudo'
import { classificarFigurasParaApresentacao, figurasEfetivas } from '../games/LogicBattle/ilha/estudo/figurasEnem'
import { PainelDicas } from '../games/LogicBattle/ilha/estudo/PainelDicas'
import { LeitorAulaQuestao } from '../components/questoes/LeitorAulaQuestao'
import { useProgressoEstudo } from '../study/progresso/useProgressoEstudo'
import { carregarAulaPorQuestao } from '../study/aulas/carregadorAulas'
import type { AulaQuestaoCompilada } from '../study/aulas/contratosAulas'
import { carregarShardBusca } from '../study/questoes/carregadorBusca'
import {
  filtroQuestoesPadrao,
  METADADOS_EXAME,
  SLUGS_EXAMES,
  type FiltroQuestoes,
  type FiltroStatusEstudo,
  type OrdenacaoBusca,
  type RegistroBuscaQuestao,
  type SlugExame,
} from '../study/questoes/contratosBusca'
import { calcularFacetasDisponiveis, filtrarERanquearQuestoes } from '../study/questoes/motorBuscaQuestoes'

export interface ExamRepositoryPageProps {
  readonly exame: SlugExame
  readonly abrirAulaInicial?: boolean
}

const PASSO_PAGINACAO = 24
const LIMITE_SELECAO_URL = 25

const STATUS_VALIDOS: readonly FiltroStatusEstudo[] = [
  'todas',
  'nao_resolvidas',
  'resolvidas',
  'dominadas',
  'revisao_pendente',
]

const ORDENS_VALIDAS: readonly OrdenacaoBusca[] = [
  'relevancia',
  'ano_desc',
  'ano_asc',
  'grau_asc',
  'grau_desc',
  'numero_asc',
]

function lerFiltroInicialDaUrl(
  exame: SlugExame,
  params: URLSearchParams,
  routeProva?: string,
  routeItemId?: string,
  abrirAulaInicial?: boolean,
): {
  readonly filtro: FiltroQuestoes
  readonly itemId: string | null
  readonly verAula: boolean
  readonly selecaoIds: readonly string[]
} {
  const base = filtroQuestoesPadrao([exame])
  const anoBruto = params.get('ano')
  const numBruto = params.get('num')
  const grausBruto = params.get('graus')
  const statusBruto = params.get('status') as FiltroStatusEstudo | null
  const ordemBruta = params.get('ordem') as OrdenacaoBusca | null
  const selBruta = params.get('selecao')

  const anoNum = anoBruto && /^\d{4}$/.test(anoBruto) ? Number(anoBruto) : null
  const qNum = numBruto && /^\d{1,3}$/.test(numBruto) ? Number(numBruto) : null
  const graus = grausBruto
    ? (grausBruto
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n): n is 5 | 6 | 7 => n === 5 || n === 6 || n === 7))
    : []

  const selecaoIds = selBruta
    ? [...new Set(selBruta.split(',').map((s) => s.trim()).filter(Boolean))].slice(0, LIMITE_SELECAO_URL)
    : []

  const cleanRouteProva = routeProva ? decodeURIComponent(routeProva).trim() : ''
  const cleanRouteItem = routeItemId ? decodeURIComponent(routeItemId).trim() : ''

  return {
    filtro: {
      ...base,
      consulta: params.get('q') ?? '',
      provaCodigo: params.get('prova') || cleanRouteProva || null,
      ano: anoNum,
      numeroQuestao: qNum && qNum >= 1 && qNum <= 180 ? qNum : null,
      temaId: params.get('tema') || null,
      graus,
      apenasComFigura: params.get('fig') === '1',
      statusEstudo: statusBruto && STATUS_VALIDOS.includes(statusBruto) ? statusBruto : 'todas',
      ordenacao: ordemBruta && ORDENS_VALIDAS.includes(ordemBruta) ? ordemBruta : 'relevancia',
    },
    itemId: params.get('item') || cleanRouteItem || null,
    verAula: Boolean(abrirAulaInicial) || params.get('ver') === 'aula',
    selecaoIds,
  }
}

export const ExamRepositoryPage: React.FC<ExamRepositoryPageProps> = ({
  exame,
  abrirAulaInicial = false,
}) => {
  const navigate = useNavigate()
  const { prova: routeProva, itemId: routeItemId } = useParams<{ prova?: string; itemId?: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const meta = METADADOS_EXAME[exame]
  const { estado: estadoEstudo, registrarEvento } = useProgressoEstudo(`repositorio_${exame}`)

  const estadoInicialRef = useRef(
    lerFiltroInicialDaUrl(exame, searchParams, routeProva, routeItemId, abrirAulaInicial),
  )
  const [filtro, setFiltro] = useState<FiltroQuestoes>(() => estadoInicialRef.current.filtro)
  const [registros, setRegistros] = useState<readonly RegistroBuscaQuestao[]>([])
  const [carregandoShard, setCarregandoShard] = useState(true)
  const [erroShard, setErroShard] = useState(false)
  const [buscaTextualIndisponivel, setBuscaTextualIndisponivel] = useState(false)
  const [prontoParaSyncUrl, setProntoParaSyncUrl] = useState(false)

  const [limiteCards, setLimiteCards] = useState(PASSO_PAGINACAO)
  const [selecionadosIds, setSelecionadosIds] = useState<readonly string[]>(
    () => estadoInicialRef.current.selecaoIds,
  )
  const [emModoListaSelecionada, setEmModoListaSelecionada] = useState(false)
  const [copiadoAviso, setCopiadoAviso] = useState(false)
  const [abertoMobile, setAbertoMobile] = useState(false)

  // Estado da questão aberta no palco (.qof-folha) e da aula associada
  const [itemAtivoId, setItemAtivoId] = useState<string | null>(
    () => estadoInicialRef.current.itemId,
  )
  const [visaoPalco, setVisaoPalco] = useState<'questao' | 'aula'>(() =>
    estadoInicialRef.current.itemId && estadoInicialRef.current.verAula ? 'aula' : 'questao',
  )
  const [ladoALado, setLadoALado] = useState(false)
  const [desafioAtivo, setDesafioAtivo] = useState<DesafioUnificado | null>(null)
  const [carregandoItem, setCarregandoItem] = useState(false)
  const [erroItem, setErroItem] = useState(false)
  const [dicasAbertas, setDicasAbertas] = useState<0 | 1 | 2 | 3>(0)
  const [erradasClicadas, setErradasClicadas] = useState<string[]>([])
  const [diagnosticoAtual, setDiagnosticoAtual] = useState('')
  const [resolvida, setResolvida] = useState(false)

  const [aulaAtiva, setAulaAtiva] = useState<AulaQuestaoCompilada | null>(null)
  const [carregandoAula, setCarregandoAula] = useState(false)
  const [erroAula, setErroAula] = useState(false)
  const [solucaoLiberadaManualmente, setSolucaoLiberadaManualmente] = useState(false)

  const reqShardIdRef = useRef(0)
  const reqItemIdRef = useRef(0)
  const reqAulaIdRef = useRef(0)
  const abertaEmMsRef = useRef(0)

  const registrosPorId = useMemo(() => {
    const map = new Map<string, RegistroBuscaQuestao>()
    for (const r of registros) map.set(r.id, r)
    return map
  }, [registros])

  const garantirAulaCarregada = useCallback(async (reg: RegistroBuscaQuestao) => {
    const reqId = ++reqAulaIdRef.current
    setCarregandoAula(true)
    setErroAula(false)

    try {
      const aula = await carregarAulaPorQuestao({ id: reg.id, chunkUrl: reg.chunkUrl })
      if (reqId !== reqAulaIdRef.current) return
      setAulaAtiva(aula)
      setCarregandoAula(false)
    } catch {
      if (reqId !== reqAulaIdRef.current) return
      setErroAula(true)
      setCarregandoAula(false)
    }
  }, [])

  const abrirQuestaoPorRegistro = useCallback(
    async (reg: RegistroBuscaQuestao, opcoes?: { readonly abrirNaAula?: boolean }) => {
      const reqId = ++reqItemIdRef.current
      const abrirAula = opcoes?.abrirNaAula ?? false
      reqAulaIdRef.current++

      setItemAtivoId(reg.id)
      setVisaoPalco(abrirAula ? 'aula' : 'questao')
      setCarregandoItem(true)
      setErroItem(false)
      setDesafioAtivo(null)
      setDicasAbertas(0)
      setErradasClicadas([])
      setDiagnosticoAtual('')
      setResolvida(false)

      setAulaAtiva(null)
      setCarregandoAula(false)
      setErroAula(false)
      setSolucaoLiberadaManualmente(false)

      if (abrirAula) {
        void garantirAulaCarregada(reg)
      }

      try {
        const desafio = await carregarQuestaoPorEntrada({ id: reg.id, chunkUrl: reg.chunkUrl })
        if (reqId !== reqItemIdRef.current) return
        abertaEmMsRef.current = typeof performance !== 'undefined' ? performance.now() : Date.now()
        setDesafioAtivo(desafio)
        setCarregandoItem(false)
      } catch {
        if (reqId !== reqItemIdRef.current) return
        setErroItem(true)
        setCarregandoItem(false)
      }
    },
    [garantirAulaCarregada],
  )

  useEffect(() => {
    if (!itemAtivoId) return
    if (visaoPalco !== 'aula' && !ladoALado) return
    if (aulaAtiva?.id === itemAtivoId || carregandoAula || erroAula) return
    const reg = registrosPorId.get(itemAtivoId)
    if (reg) {
      void garantirAulaCarregada(reg)
    }
  }, [
    itemAtivoId,
    visaoPalco,
    ladoALado,
    aulaAtiva,
    carregandoAula,
    erroAula,
    registrosPorId,
    garantirAulaCarregada,
  ])

  // Carrega APENAS o shard do exame desta página
  useEffect(() => {
    const reqId = ++reqShardIdRef.current
    const inicial = lerFiltroInicialDaUrl(
      exame,
      new URLSearchParams(window.location.search),
      routeProva,
      routeItemId,
      abrirAulaInicial,
    )
    estadoInicialRef.current = inicial

    setFiltro(inicial.filtro)
    setSelecionadosIds(inicial.selecaoIds)
    setItemAtivoId(inicial.itemId)
    setVisaoPalco(inicial.itemId && inicial.verAula ? 'aula' : 'questao')
    setLadoALado(false)
    setEmModoListaSelecionada(false)
    setDesafioAtivo(null)
    setAulaAtiva(null)
    setErroAula(false)
    setSolucaoLiberadaManualmente(false)
    setCarregandoShard(true)
    setErroShard(false)
    setProntoParaSyncUrl(false)
    setLimiteCards(PASSO_PAGINACAO)

    void carregarShardBusca(exame)
      .then((res) => {
        if (reqId !== reqShardIdRef.current) return
        const lista = res.indice.registros
        setRegistros(lista)
        setBuscaTextualIndisponivel(res.buscaTextualIndisponivel)
        setCarregandoShard(false)

        const porId = new Map(lista.map((r) => [r.id, r]))
        if (inicial.selecaoIds.length > 0) {
          setSelecionadosIds(inicial.selecaoIds.filter((id) => porId.has(id)))
        }
        if (inicial.itemId) {
          const alvo = porId.get(inicial.itemId)
          if (alvo) {
            void abrirQuestaoPorRegistro(alvo, { abrirNaAula: inicial.verAula })
          } else {
            setItemAtivoId(null)
            setVisaoPalco('questao')
          }
        }
        setProntoParaSyncUrl(true)
      })
      .catch(() => {
        if (reqId !== reqShardIdRef.current) return
        setErroShard(true)
        setCarregandoShard(false)
        setProntoParaSyncUrl(true)
      })
  }, [exame, routeProva, routeItemId, abrirAulaInicial, abrirQuestaoPorRegistro])

  // Sincroniza estado atual com URL limpa (preserva rotas canônicas /repositorio/{exame}/{prova}/{item}[/aula])
  useEffect(() => {
    if (!prontoParaSyncUrl) return
    const next = new URLSearchParams()
    if (filtro.consulta.trim()) next.set('q', filtro.consulta.trim())
    if (filtro.provaCodigo && filtro.provaCodigo !== routeProva) next.set('prova', filtro.provaCodigo)
    if (filtro.ano !== null) next.set('ano', String(filtro.ano))
    if (filtro.numeroQuestao !== null) next.set('num', String(filtro.numeroQuestao))
    if (filtro.temaId) next.set('tema', filtro.temaId)
    if (filtro.graus.length > 0) next.set('graus', filtro.graus.join(','))
    if (filtro.apenasComFigura) next.set('fig', '1')
    if (filtro.statusEstudo !== 'todas') next.set('status', filtro.statusEstudo)
    if (filtro.ordenacao !== 'relevancia') next.set('ordem', filtro.ordenacao)
    if (itemAtivoId && itemAtivoId !== routeItemId) next.set('item', itemAtivoId)
    if (itemAtivoId && visaoPalco === 'aula' && !abrirAulaInicial) next.set('ver', 'aula')
    if (selecionadosIds.length > 0) {
      next.set('selecao', selecionadosIds.slice(0, LIMITE_SELECAO_URL).join(','))
    }

    // Se saiu de uma rota canônica de questão/prova ao fechar ou limpar filtros, volta para a raiz do exame
    if (routeItemId && !itemAtivoId) {
      const targetBase = filtro.provaCodigo
        ? `/repositorio/${exame}/${encodeURIComponent(filtro.provaCodigo)}`
        : `/repositorio/${exame}`
      const qs = next.toString()
      navigate(qs ? `${targetBase}?${qs}` : targetBase, { replace: true })
      return
    }
    if (routeProva && !routeItemId && !filtro.provaCodigo) {
      const qs = next.toString()
      navigate(qs ? `/repositorio/${exame}?${qs}` : `/repositorio/${exame}`, { replace: true })
      return
    }

    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true })
    }
  }, [
    exame,
    routeProva,
    routeItemId,
    abrirAulaInicial,
    filtro,
    itemAtivoId,
    visaoPalco,
    selecionadosIds,
    prontoParaSyncUrl,
    searchParams,
    setSearchParams,
    navigate,
  ])

  const facetas = useMemo(() => calcularFacetasDisponiveis(registros), [registros])
  const resultados = useMemo(
    () => filtrarERanquearQuestoes(registros, filtro, { estadoEstudo }),
    [registros, filtro, estadoEstudo],
  )

  useEffect(() => {
    setLimiteCards(PASSO_PAGINACAO)
  }, [filtro])

  const totalResolvidasExame = useMemo(() => {
    let cont = 0
    for (const r of registros) {
      const h = estadoEstudo.historicoItens[r.id]
      if (h && h.vezesResolvida > 0) cont++
    }
    return cont
  }, [registros, estadoEstudo])

  const selecaoSet = useMemo(() => new Set(selecionadosIds), [selecionadosIds])

  const alternarSelecaoItem = (id: string) => {
    setSelecionadosIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    )
  }

  const selecionarVisiveis = () => {
    const novosIds = resultados.slice(0, PASSO_PAGINACAO).map((r) => r.registro.id)
    setSelecionadosIds((prev) => [...new Set([...prev, ...novosIds])])
  }

  const limparFiltros = () => {
    setFiltro(filtroQuestoesPadrao([exame]))
  }

  const fecharPalco = () => {
    reqItemIdRef.current++
    reqAulaIdRef.current++
    setItemAtivoId(null)
    setVisaoPalco('questao')
    setLadoALado(false)
    setDesafioAtivo(null)
    setAulaAtiva(null)
    setCarregandoAula(false)
    setErroAula(false)
    setSolucaoLiberadaManualmente(false)
    setEmModoListaSelecionada(false)
    setErroItem(false)
  }

  const abrirModoAula = () => {
    setLadoALado(false)
    setVisaoPalco('aula')
    if (itemAtivoId && aulaAtiva?.id !== itemAtivoId) {
      const reg = registrosPorId.get(itemAtivoId)
      if (reg) void garantirAulaCarregada(reg)
    }
  }

  const voltarParaQuestao = () => {
    setLadoALado(false)
    setVisaoPalco('questao')
  }

  const alternarLadoALado = () => {
    setLadoALado((prev) => {
      const proximo = !prev
      if (proximo && itemAtivoId && aulaAtiva?.id !== itemAtivoId) {
        const reg = registrosPorId.get(itemAtivoId)
        if (reg) void garantirAulaCarregada(reg)
      }
      if (!proximo) {
        setVisaoPalco('questao')
      }
      return proximo
    })
  }

  const verOutrasDoAssunto = (temaId: string) => {
    setFiltro({
      ...filtroQuestoesPadrao([exame]),
      temaId,
    })
    fecharPalco()
  }

  const filaAtivaIds = useMemo(() => {
    if (emModoListaSelecionada && selecionadosIds.length > 0) {
      return selecionadosIds.filter((id) => registrosPorId.has(id))
    }
    return resultados.map((r) => r.registro.id)
  }, [emModoListaSelecionada, selecionadosIds, registrosPorId, resultados])

  const indiceNaFila = itemAtivoId ? filaAtivaIds.indexOf(itemAtivoId) : -1
  const temAnterior = indiceNaFila > 0
  const temProxima = indiceNaFila >= 0 && indiceNaFila < filaAtivaIds.length - 1

  const irParaIndiceFila = (idx: number) => {
    const alvoId = filaAtivaIds[idx]
    if (!alvoId) return
    const reg = registrosPorId.get(alvoId)
    if (reg) void abrirQuestaoPorRegistro(reg)
  }

  const iniciarListaSelecionada = () => {
    const validos = selecionadosIds.filter((id) => registrosPorId.has(id))
    if (validos.length === 0) return
    const primeiro = registrosPorId.get(validos[0])
    if (!primeiro) return
    setEmModoListaSelecionada(true)
    void abrirQuestaoPorRegistro(primeiro)
  }

  const copiarLinkCompartilhavel = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopiadoAviso(true)
      window.setTimeout(() => setCopiadoAviso(false), 2200)
    } catch {
      setCopiadoAviso(false)
    }
  }

  const urlTreinarNoJogo = useMemo(() => {
    const params = new URLSearchParams()
    params.set('modo', 'personalizado')
    params.set('exame', exame)
    if (selecionadosIds.length > 0) {
      params.set('selecao', selecionadosIds.slice(0, LIMITE_SELECAO_URL).join(','))
    } else {
      if (filtro.consulta.trim()) params.set('q', filtro.consulta.trim())
      if (filtro.provaCodigo) params.set('prova', filtro.provaCodigo)
      if (filtro.ano !== null) params.set('ano', String(filtro.ano))
      if (filtro.numeroQuestao !== null) params.set('num', String(filtro.numeroQuestao))
      if (filtro.temaId) params.set('tema', filtro.temaId)
      if (filtro.graus.length > 0) params.set('graus', filtro.graus.join(','))
      if (filtro.apenasComFigura) params.set('fig', '1')
    }
    return `/jogos/logic-battle?${params.toString()}`
  }, [exame, selecionadosIds, filtro])

  const pedirDica = (nivel: 1 | 2 | 3) => {
    if (!desafioAtivo || resolvida || nivel <= dicasAbertas) return
    const novoNivel = Math.max(dicasAbertas, nivel) as 0 | 1 | 2 | 3
    setDicasAbertas(novoNivel)
    const agoraMs = typeof performance !== 'undefined' ? performance.now() : Date.now()
    void registrarEvento({
      tipo: 'dica_pedida',
      quando: Date.now(),
      itemId: desafioAtivo.id,
      origem: desafioAtivo.origem,
      temaId: desafioAtivo.temaId,
      grau: desafioAtivo.grau,
      nivelDica: nivel,
      tempoDesdeAberturaMs: Math.max(0, Math.round(agoraMs - abertaEmMsRef.current)),
    })
  }

  const responderAlternativa = (altId: string) => {
    if (!desafioAtivo || resolvida) return
    const alt = desafioAtivo.alternativas.find((a) => a.id === altId)
    if (!alt) return
    const agoraMs = typeof performance !== 'undefined' ? performance.now() : Date.now()
    const decorrido = Math.max(0, Math.round(agoraMs - abertaEmMsRef.current))

    if (!alt.correta) {
      if (!erradasClicadas.includes(altId)) {
        setErradasClicadas((prev) => [...prev, altId])
      }
      setDiagnosticoAtual(alt.diagnosticoPt)
      void registrarEvento({
        tipo: 'erro_alternativa',
        quando: Date.now(),
        itemId: desafioAtivo.id,
        origem: desafioAtivo.origem,
        temaId: desafioAtivo.temaId,
        grau: desafioAtivo.grau,
        alternativaId: alt.id,
        tagErro: alt.tagErro,
        tempoDesdeAberturaMs: decorrido,
      })
      return
    }

    const totalErros = erradasClicadas.length
    setResolvida(true)
    setDiagnosticoAtual(alt.diagnosticoPt)
    void registrarEvento({
      tipo: 'acerto',
      quando: Date.now(),
      itemId: desafioAtivo.id,
      assinatura: desafioAtivo.assinatura,
      origem: desafioAtivo.origem,
      temaId: desafioAtivo.temaId,
      grau: desafioAtivo.grau,
      errosNaConta: totalErros,
      maiorDicaUsada: dicasAbertas,
      tempoTotalMs: decorrido,
      fatorBuff: Math.pow(0.5, totalErros),
    })
  }

  const erradasSet = useMemo(() => new Set(erradasClicadas), [erradasClicadas])
  const blocos = useMemo(
    () => (desafioAtivo ? dividirBlocosEnunciado(desafioAtivo.enunciadoMarkdown) : []),
    [desafioAtivo],
  )
  const figurasClassificadas = useMemo(
    () => classificarFigurasParaApresentacao(desafioAtivo ? figurasEfetivas(desafioAtivo) : []),
    [desafioAtivo],
  )

  const cardsVisiveis = resultados.slice(0, limiteCards)

  return (
    <div className="exrep-page" data-testid={`exam-repo-${exame}`}>
      <header className="exrep-hero">
        <div className="exrep-hero-topo">
          <nav className="exrep-tabs" aria-label="Repositórios de provas oficiais">
            <Link to="/repositorio" className="exrep-tab exrep-tab--voltar">
              ← Aulas & Hub
            </Link>
            {SLUGS_EXAMES.map((slug) => (
              <Link
                key={slug}
                to={METADADOS_EXAME[slug].rota}
                className={`exrep-tab${slug === exame ? ' ativa' : ''}`}
                aria-current={slug === exame ? 'page' : undefined}
              >
                {METADADOS_EXAME[slug].sigla}
              </Link>
            ))}
          </nav>
          <span className="exrep-licenca">{meta.licencaCurta}</span>
        </div>

        <h1 className="exrep-titulo">{meta.titulo}</h1>
        <p className="exrep-subtitulo">{meta.subtitulo}</p>

        <div className="exrep-stats">
          <div className="exrep-stat">
            <strong>{registros.length}</strong>
            <span>Questões</span>
          </div>
          <div className="exrep-stat">
            <strong>{facetas.provasCodigo.length}</strong>
            <span>Edições</span>
          </div>
          <div className="exrep-stat">
            <strong>{facetas.totalComFigura}</strong>
            <span>Com figura</span>
          </div>
          <div className="exrep-stat">
            <strong>{totalResolvidasExame}</strong>
            <span>Resolvidas por você</span>
          </div>
        </div>
      </header>

      <div className="exrep-mobile-barra">
        <input
          type="search"
          className="pfq-input"
          data-testid="repo-busca-mobile"
          placeholder={meta.exemploBuscaPlaceholder}
          value={filtro.consulta}
          onChange={(e) => setFiltro((f) => ({ ...f, consulta: e.target.value }))}
        />
        <button
          type="button"
          className="exrep-btn-filtros-mobile"
          data-testid="repo-abrir-filtros-mobile"
          onClick={() => setAbertoMobile(true)}
        >
          🎛️ Filtros ({resultados.length})
        </button>
      </div>

      <div className="exrep-workspace">
        <div className={`exrep-sidebar${abertoMobile ? ' exrep-sidebar--drawer' : ''}`}>
          <PainelFiltroQuestoes
            variante="portal"
            exameFixo={exame}
            filtro={filtro}
            onChangeFiltro={setFiltro}
            onLimparFiltros={limparFiltros}
            facetas={facetas}
            totalGeral={registros.length}
            totalFiltrado={resultados.length}
            buscaTextualIndisponivel={buscaTextualIndisponivel}
            carregando={carregandoShard}
            estadoEstudo={estadoEstudo}
            abertoMobile={abertoMobile}
            onFecharMobile={() => setAbertoMobile(false)}
          />
        </div>

        <main className="exrep-main" id="main-content">
          <div className="exrep-barra-selecao" data-testid="repo-barra-selecao">
            <div className="exrep-barra-info">
              <strong>
                {selecionadosIds.length > 0
                  ? `${selecionadosIds.length} selecionada${selecionadosIds.length > 1 ? 's' : ''}`
                  : `${resultados.length} ${resultados.length === 1 ? 'questão encontrada' : 'questões encontradas'}`}
              </strong>
              <span className="exrep-faixa-hint">{meta.faixaQuestoesPt}</span>
            </div>

            <div className="exrep-barra-acoes">
              {selecionadosIds.length === 0 ? (
                <button
                  type="button"
                  className="exrep-btn exrep-btn--sec"
                  data-testid="repo-selecionar-visiveis"
                  disabled={resultados.length === 0}
                  onClick={selecionarVisiveis}
                >
                  Selecionar até {Math.min(PASSO_PAGINACAO, resultados.length)} visíveis
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="exrep-btn exrep-btn--pri"
                    data-testid="repo-estudar-selecao"
                    onClick={iniciarListaSelecionada}
                  >
                    ▶ Estudar lista ({selecionadosIds.length})
                  </button>
                  <button
                    type="button"
                    className="exrep-btn exrep-btn--sec"
                    onClick={() => {
                      setSelecionadosIds([])
                      setEmModoListaSelecionada(false)
                    }}
                  >
                    Limpar seleção
                  </button>
                </>
              )}

              <button
                type="button"
                className="exrep-btn exrep-btn--sec"
                data-testid="repo-copiar-link"
                onClick={copiarLinkCompartilhavel}
              >
                {copiadoAviso ? '✓ Link copiado!' : '🔗 Copiar link'}
              </button>

              <Link
                to={urlTreinarNoJogo}
                className="exrep-btn exrep-btn--jogo"
                data-testid="repo-treinar-jogo"
              >
                ⚔️ Treinar no Logic Battle
              </Link>
            </div>
          </div>

          {erroShard ? (
            <div className="exrep-estado-box">
              <p>Não foi possível carregar o índice de provas deste exame.</p>
            </div>
          ) : carregandoShard ? (
            <div className="exrep-estado-box">
              <p>Carregando acervo oficial {meta.sigla}…</p>
            </div>
          ) : itemAtivoId ? (
            <section className="exrep-palco-wrap" data-testid="repo-palco-questao">
              <div className="exrep-palco-nav">
                <button
                  type="button"
                  className="exrep-btn exrep-btn--sec"
                  data-testid="repo-voltar-lista"
                  onClick={fecharPalco}
                >
                  ← Voltar à lista
                </button>

                <div className="exrep-modo-grupo" role="group" aria-label="Alternar entre questão e aula">
                  <button
                    type="button"
                    className={`exrep-modo-btn${!ladoALado && visaoPalco === 'questao' ? ' ativo' : ''}`}
                    data-testid="repo-tab-questao"
                    aria-pressed={!ladoALado && visaoPalco === 'questao'}
                    onClick={voltarParaQuestao}
                  >
                    📝 Questão
                  </button>
                  <button
                    type="button"
                    className={`exrep-modo-btn${!ladoALado && visaoPalco === 'aula' ? ' ativo' : ''}`}
                    data-testid="repo-tab-aula"
                    aria-pressed={!ladoALado && visaoPalco === 'aula'}
                    onClick={abrirModoAula}
                  >
                    🎓 Aula
                  </button>
                  <button
                    type="button"
                    className={`exrep-modo-btn exrep-modo-btn--split${ladoALado ? ' ativo' : ''}`}
                    data-testid="repo-btn-lado-a-lado"
                    aria-pressed={ladoALado}
                    onClick={alternarLadoALado}
                  >
                    ◫ Lado a lado
                  </button>
                </div>

                <div className="exrep-palco-pos">
                  {emModoListaSelecionada && (
                    <span className="exrep-selo-lista">Lista selecionada</span>
                  )}
                  {indiceNaFila >= 0 && (
                    <span>
                      Questão {indiceNaFila + 1} de {filaAtivaIds.length}
                    </span>
                  )}
                </div>

                <div className="exrep-palco-setas">
                  <button
                    type="button"
                    className="exrep-btn exrep-btn--sec"
                    data-testid="repo-btn-anterior"
                    disabled={!temAnterior}
                    onClick={() => irParaIndiceFila(indiceNaFila - 1)}
                  >
                    ◀ Anterior
                  </button>
                  <button
                    type="button"
                    className="exrep-btn exrep-btn--sec"
                    data-testid="repo-btn-proxima"
                    disabled={!temProxima}
                    onClick={() => irParaIndiceFila(indiceNaFila + 1)}
                  >
                    Próxima ▶
                  </button>
                </div>
              </div>

              <div className="qof-folha">
                {erroItem ? (
                  <p>Não foi possível carregar os dados completos desta questão.</p>
                ) : carregandoItem || !desafioAtivo ? (
                  <p>Abrindo questão oficial…</p>
                ) : (
                  <div className={`exrep-palco-grid${ladoALado ? ' exrep-palco-grid--split' : ''}`}>
                    <div
                      className="exrep-painel-questao"
                      hidden={!ladoALado && visaoPalco === 'aula'}
                      data-testid="repo-painel-questao"
                    >
                      <AberturaQuestao
                        desafio={desafioAtivo}
                        blocos={blocos}
                        figurasClassificadas={figurasClassificadas}
                        erradasSet={erradasSet}
                        resolvida={resolvida}
                        modo="repositorio"
                        onResponder={responderAlternativa}
                      />

                      {diagnosticoAtual && (
                        <p
                          className={`ilha-diagnostico${resolvida ? ' acerto' : ' erro'}`}
                          data-testid="ilha-conta-diagnostico"
                        >
                          <MarkdownInline texto={diagnosticoAtual} />
                        </p>
                      )}

                      <PainelDicas
                        desafio={desafioAtivo}
                        dicasAbertas={dicasAbertas}
                        resolvida={resolvida}
                        modo="repositorio"
                        rotuloProximaPt={
                          emModoListaSelecionada ? 'Próxima da lista ▶' : 'Próxima questão ▶'
                        }
                        temProximaQuestao={temProxima}
                        onPedirDica={pedirDica}
                        onQuestaoAnterior={
                          temAnterior ? () => irParaIndiceFila(indiceNaFila - 1) : undefined
                        }
                        onProximaQuestao={() => {
                          if (temProxima) irParaIndiceFila(indiceNaFila + 1)
                        }}
                        onAbrirAula={abrirModoAula}
                      />
                    </div>

                    {(ladoALado || visaoPalco === 'aula') && (
                      <div className="exrep-painel-aula" data-testid="repo-painel-aula">
                        <LeitorAulaQuestao
                          aula={aulaAtiva}
                          carregando={carregandoAula}
                          erro={erroAula}
                          referenciaCurta={
                            registrosPorId.get(desafioAtivo.id)?.citacaoCurta ??
                            desafioAtivo.referenciaOficial?.citacaoCurta ??
                            desafioAtivo.id
                          }
                          temaId={desafioAtivo.temaId}
                          temaTitulo={tituloDoTema(desafioAtivo.temaId)}
                          resolvida={resolvida}
                          solucaoLiberadaManualmente={solucaoLiberadaManualmente}
                          temAnterior={temAnterior}
                          temProxima={temProxima}
                          emModoLadoALado={ladoALado}
                          onLiberarSolucaoManual={() => setSolucaoLiberadaManualmente(true)}
                          onTentarNovamente={() => {
                            const reg = registrosPorId.get(desafioAtivo.id)
                            if (reg) void garantirAulaCarregada(reg)
                          }}
                          onVoltarQuestao={voltarParaQuestao}
                          onVerOutrasDoAssunto={verOutrasDoAssunto}
                          onAnterior={() => irParaIndiceFila(indiceNaFila - 1)}
                          onProxima={() => irParaIndiceFila(indiceNaFila + 1)}
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </section>
          ) : resultados.length === 0 ? (
            <div className="exrep-estado-box" data-testid="repo-sem-resultados">
              <p>Nenhuma questão encontrada para esses filtros.</p>
              <button type="button" className="exrep-btn exrep-btn--pri" onClick={limparFiltros}>
                Limpar filtros
              </button>
            </div>
          ) : (
            <>
              <div className="exrep-grid-cards" data-testid="repo-lista-resultados">
                {cardsVisiveis.map((res) => {
                  const reg = res.registro
                  const selecionada = selecaoSet.has(reg.id)
                  const hist = estadoEstudo.historicoItens[reg.id]
                  const regiaoOrdem =
                    reg.questao !== reg.ordemNaProva
                      ? `${reg.ordemNaProva}ª de Mat.`
                      : null

                  return (
                    <article
                      key={reg.id}
                      className={`exrep-card${selecionada ? ' selecionada' : ''}`}
                      data-testid={`repo-card-${reg.id}`}
                    >
                      <div className="exrep-card-topo">
                        <label className="exrep-check-wrap">
                          <input
                            type="checkbox"
                            data-testid={`repo-check-${reg.id}`}
                            checked={selecionada}
                            onChange={() => alternarSelecaoItem(reg.id)}
                          />
                          <span className="exrep-card-ref">
                            {meta.sigla} {reg.provaCodigo} · Q.{reg.questao}
                          </span>
                        </label>

                        <div className="exrep-card-selos">
                          {regiaoOrdem && (
                            <span className="exrep-pill exrep-pill--ordem">{regiaoOrdem}</span>
                          )}
                          <span className="exrep-pill">Grau {reg.grau}</span>
                          {reg.temFigura && <span className="exrep-pill">🖼️ Figura</span>}
                          {hist?.dominada ? (
                            <span className="exrep-pill exrep-pill--ok">★ Dominada</span>
                          ) : hist && hist.vezesResolvida > 0 ? (
                            <span className="exrep-pill exrep-pill--ok">✓ Resolvida</span>
                          ) : null}
                        </div>
                      </div>

                      <div className="exrep-card-tema">{tituloDoTema(reg.temaId)}</div>

                      <p className="exrep-card-snippet">
                        {renderizarSnippetComDestaque(reg.snippet, res.trechosDestaque)}
                      </p>

                      <div className="exrep-card-rodape">
                        <span className="exrep-card-citacao">{reg.citacaoCurta}</span>
                        <div className="exrep-card-acoes">
                          <button
                            type="button"
                            className="exrep-btn exrep-btn--sec"
                            data-testid={`repo-abrir-aula-${reg.id}`}
                            onClick={() => {
                              setEmModoListaSelecionada(false)
                              void abrirQuestaoPorRegistro(reg, { abrirNaAula: true })
                            }}
                          >
                            🎓 Ver aula
                          </button>
                          <button
                            type="button"
                            className="exrep-btn exrep-btn--pri"
                            data-testid={`repo-abrir-${reg.id}`}
                            onClick={() => {
                              setEmModoListaSelecionada(false)
                              void abrirQuestaoPorRegistro(reg)
                            }}
                          >
                            Abrir & Resolver →
                          </button>
                        </div>
                      </div>
                    </article>
                  )
                })}
              </div>

              {resultados.length > cardsVisiveis.length && (
                <div className="exrep-paginacao">
                  <button
                    type="button"
                    className="exrep-btn exrep-btn--sec"
                    data-testid="repo-carregar-mais"
                    onClick={() => setLimiteCards((v) => v + PASSO_PAGINACAO)}
                  >
                    Carregar mais ({resultados.length - cardsVisiveis.length} restantes)
                  </button>
                </div>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  )
}

export default ExamRepositoryPage
