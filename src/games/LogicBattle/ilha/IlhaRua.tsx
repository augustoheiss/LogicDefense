import { Canvas, useFrame, useThree } from '@react-three/fiber'
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Group, InstancedMesh, Mesh, MeshLambertMaterial } from 'three'
import { Object3D, PerspectiveCamera, Vector2, Vector3 } from 'three'
import { getRecentMathSignaturesSnapshot, hydrateSeenMathSignatures, resetSeenMathMemory } from './infiniteMathEngine'
import { corDoChaoBioma, VOXEL_NV5 } from './biomaRecursos'
import { nomeDoBioma } from './visual/biomaVisualCatalog'
import { CenaBiomaVisual } from './visual/CenaBiomaVisual'
import { TOM_DO_JOGO } from './visual/decisaoPosProcessamento'
import { NevoaPintada } from './visual/NevoaPintada'
import { PosProcessamento } from './visual/PosProcessamento'
import {
  aplicarContextLost,
  carregarPresetQualidadeSalvo,
  criarEstadoQualidade,
  definirPresetQualidade,
  passoAutoQualidade,
  salvarPresetQualidade,
  specDeQualidade,
  type EstadoQualidadeGrafica,
  type SpecQualidadeGrafica,
} from './visual/qualidadeGrafica'
import { configVisualNuvem, Y_SOLO_VISUAL } from './visual/suporteFundacao'
import type { PacoteTexturasBlocos } from './visual/texturasPbrProcedural'
import {
  AlvoEdicaoUnificado,
  mensagemMotivoBloco,
  resolverAlvoBlocoMundoPorFace,
  resolverAlvoBlocoNoChao,
  temRecursoParaMaterial,
} from './alvoBlocoUnificado'
import {
  BlocoMaterial,
  blocoMundoParaCentro,
  PASSO_BLOCO_MUNDO,
  PlanoLinhaBlocos,
  SPEC_BLOCO_MATERIAL,
} from './blocosMundo'
import { meiaLarguraNv5 } from './blocosNv5Blueprints'
import { validarAdicionarBlocoObraLivre } from './obraBlocosLivres'
import { IndiceBlocoMundo, IndiceVoxelNv5, ObraArquiteturaMesh } from './ObrasArquiteturaCena'
import {
  calcularRecompensaCustomizada,
  type ClasseHeroi,
  GrauConta,
  limiteHeroisPorNivelNucleo,
  custoUpgradeEra,
  Olhar,
  PARTIDA,
  PecaId,
  type RecompensaCustomizadaPartida,
  SPEC_HEROI,
  SPEC_TROPA_ALIADA,
  SPEC_UPGRADE_ERA,
  type QualidadeGraficaPreset,
  type TipoFormacao,
  type TipoTropaAliada,
  type TipoUpgradeEra,
} from './partidaPolicies'
import type { CampoRelevo } from './relevo/campoRelevo'
import type { ChaoDaMalha } from './relevo/chaoDaMalha'
import { cameraDoImperio, desnivelDoAtor, posicaoDaCamera1p, posicaoDaCamera3p } from './relevo/alturaDoAtor'
import { resolverCamera3pOts } from './relevo/springArm3p'
import { desnivelDoChao } from './relevo/alturaVisual'
import { chaoDaMalha } from './relevo/chaoDaMalha'
import { passoDaMalha } from './relevo/geometriaDoTerreno'
import { irParaMapa } from './relevo/irParaMapa'
import { elevacaoDaLinha, elevacaoDoAnel, inclinarSegmento, segmentosDaPatrulha } from './relevo/segmentosDaPatrulha'
import { raioContraTerreno } from './relevo/raioTerreno'
import { criarRelevoDoMundo, ORCAMENTO_POR_QUADRO_MS, type RelevoDoMundo } from './relevo/relevoNoEstado'
import {
  armasPermitidasParaClasse,
  classePodeUsarArma,
  custoMadeiraRelocacao,
  ehClasseConstrutor,
  tempoRelocacaoObra,
} from './construcaoManual'
import {
  abrirAltar,
  alternarSubsolo,
  alvoDoBotao,
  alvoDoBotaoObra,
  aplicarConta,
  calcularReembolsoVenda,
  cancelarItemFila,
  CELULAS_DO_DISCO,
  celulaColideObraExistente,
  chaoRevelado,
  cobertoAgora,
  comprarUpgradeEra,
  consagrarEstruturaManual,
  construirLinhaBlocos,
  continuarNaRua,
  definirArmaAtiva,
  definirFormacao,
  definirOlhar,
  definirRallyPoint,
  definirSniperAds,
  editarBlocoMundo,
  editarBlocoObra,
  editarBlocoObraLivre,
  encontrarConstrutorOcioso,
  enfileirarHeroi,
  enfileirarTropa,
  escolherConstrutorParaObra,
  evoluir,
  fecharAltar,
  iniciarObra,
  inimigoVisivel,
  listarHerois,
  maiorNivelNucleoNosso,
  mira,
  moverObra,
  obraEmConstrucao,
  ordenar,
  ordenarConstrutorColetar,
  ordenarConstrutorConstruir,
  ordenarConstrutorReparar,
  ordenarHeroi,
  pararUnidades,
  planejarLinhaNoEstado,
  podeConsagrarEm,
  podeEvoluir,
  podeFundarEm,
  podeMoverObraEm,
  podeUsarModoMinecraft,
  podeVenderObra,
  pular,
  registrarErroNoAltar,
  repararObra,
  pontosDoCorpo,
  selecionarAoClicarChaoVazio,
  selecionarAoClicarHeroi,
  selecionarAoClicarUnidade,
  selecionarHeroiAtivo,
  selecionarPorRetanguloEstado,
  venderObra,
  vetorDoOlhar,
  PartidaState,
  postura,
  posturaHeroi,
} from './partidaSim'
import {
  decidirAcaoPonteiro,
  filtrarHitEdicao,
  normalDominanteMundo,
  resolverAlvoEdicaoVoxel,
  VoxelAlvoHit,
} from './verticalidadeVoxel'
import {
  abrirMapa,
  criarAtlas,
  definirPoliticaMinimapas,
  Dono,
  escreverCena,
  estadoCena,
  estadoCorpo,
  fichaEm,
  nucleosVivosNoAtlas,
  resumoAtlas,
  resumoCartograficoAtlas,
  sincronizarCorredorSniper,
  stepAtlas,
  voltarAoCorpo,
} from './atlas'
import { AlvosDistantesCena } from './combate/AlvosDistantesCena'
import { ArmaHeroiCena } from './combate/ArmaHeroiCena'
import {
  desbloquearAudioCombate,
  tocarSomAlertaAtaque,
  tocarSomAmanhecer,
  tocarSomAnoitecer,
  tocarSomTrocaArma,
  tocarSomVarredura,
} from './combate/audioCombate'
import { ativarVarreduraTatica, podeUsarVarredura } from './combate/habilidadesHeroi'
import { BestiarioModal } from './visual/BestiarioModal'
import { estadoDiaNoite, type FaseDiaNoite } from './visual/cicloDiaNoite'
import { CriaturasSelvagensCena } from './visual/CriaturasSelvagensCena'
import { Heroi3DCena } from './visual/Heroi3DCena'
import { spritePorRotulo } from './visual/spritesBestiario'
import { BarrasVidaCena } from './combate/BarrasVidaCena'
import {
  armaValida,
  escalarSensibilidadePorFov,
  FOV_BASE_GRAUS,
  fovEfetivoDaArma,
  ORDEM_ARMAS,
  proximaArma,
  rotuloZoomDaArma,
  SPEC_ARMA,
  type TipoArma,
} from './combate/catalogoArmas'
import { alvosDoCorredorSniper, type AlvoCorredorSniper } from './combate/corredorSniper'
import { DecaisCombateCena } from './combate/DecaisCombateCena'
import type { EventoCombate } from './combate/eventosCombate'
import { FeedCombateHud, type ItemFeedCombate } from './combate/FeedCombateHud'
import type { Raio3D } from './combate/hitboxesAnatomicas'
import { LunetaSniperOverlay } from './combate/LunetaSniperOverlay'
import { ParticulasCombateCena } from './combate/ParticulasCombateCena'
import { ProjeteisCena } from './combate/ProjeteisCena'
import { atirarNoAtlas, avaliarMiraNoAtlas, type ResultadoMiraAtlas } from './combate/tiroNoAtlas'
import { ModalRessurreicao } from './ModalRessurreicao'
import { escolherNucleoRessurreicao, ressuscitarHeroiNoNucleo } from './ressurreicaoHeroi'
import { obterHillshadeDataUrl } from './visual/minimapaRelevo'
import { IconeId, IconeSvg, META_INTENCOES } from './ilhaIcones'
import { armazenamentoDoNavegador, carregarAssinaturas, salvarAssinaturas } from './memoriaDeContas'
import { fatorDoBuff, textoDaContaComErros } from './buffPorErro'
import { carregarCaderno, chaveCurta, registrarTentativa, salvarCaderno, type Caderno } from './cadernoDeEstudo'
import { CadernoEstudoOverlay } from './estudo/CadernoEstudoOverlay'
import { carregarQuestaoPorEntrada } from './estudo/carregadorAcervo'
import type { DesafioUnificado } from './estudo/contratosEstudo'
import { gerarDiagnosticoEstudo } from './estudo/diagnosticoEstudo'
import { ModalConta } from './estudo/ModalConta'
import { selecionarProximoDesafio } from './estudo/orquestradorQuestoes'
import {
  estadoEstudoVazio,
  type EstadoEstudoLocal,
  type EventoEstudo,
  type RepositorioEstudo,
} from './estudo/repositorioEstudo'
import {
  assinarMudancasProgresso,
  obterRepositorioEstudoCompartilhado,
} from './estudo/repositorioIndexedDb'
import { carregarShardsBusca } from '../../../study/questoes/carregadorBusca'
import {
  filtroQuestoesPadrao,
  type FiltroQuestoes,
  type FiltroStatusEstudo,
  type OrdenacaoBusca,
  type RegistroBuscaQuestao,
  type SlugExame,
} from '../../../study/questoes/contratosBusca'
import {
  calcularFacetasDisponiveis,
  filtrarERanquearQuestoes,
} from '../../../study/questoes/motorBuscaQuestoes'
import {
  acaoDeAtalhoEstudo,
  alvoDoTeclado,
  cliqueAbreOPainelDaObra,
  destinoDoToque,
  jogoTomaConfirmar,
  jogoTomaEscape,
  painelValido,
  paraPropagacaoDoPointerdown,
  precoDeEvoluir,
  proximaEntradaPorTeclado,
  teclaDoBotaoFocado,
  type TelaEstudo,
} from './atalhosIlha'

interface ContaAtiva {
  readonly desafio: DesafioUnificado
  readonly dicasAbertas: 0 | 1 | 2 | 3
  readonly erradasClicadas: readonly string[]
  readonly diagnosticoAtual: string
  readonly ultimoGanhoPt?: string
  readonly abertaEmMs: number
  readonly erros: number
  readonly resolvida: boolean
  readonly gravada: boolean
  readonly emModoPersonalizado?: boolean
  readonly recompensaCustom?: RecompensaCustomizadaPartida
}

const SLUGS_VALIDOS_URL = new Set<SlugExame>(['enem', 'senai', 'etec'])
const STATUS_VALIDOS_URL = new Set<FiltroStatusEstudo>([
  'todas',
  'nao_resolvidas',
  'resolvidas',
  'dominadas',
  'revisao_pendente',
])
const ORDENS_VALIDAS_URL = new Set<OrdenacaoBusca>([
  'relevancia',
  'ano_desc',
  'ano_asc',
  'grau_asc',
  'grau_desc',
  'numero_asc',
])

function lerParametrosCustomDaUrl(): {
  readonly modoPersonalizado: boolean
  readonly filtro: FiltroQuestoes
  readonly selecaoIds: readonly string[]
} {
  if (typeof window === 'undefined') {
    return { modoPersonalizado: false, filtro: filtroQuestoesPadrao([]), selecaoIds: [] }
  }
  try {
    const params = new URLSearchParams(window.location.search)
    if (params.get('modo') !== 'personalizado') {
      return { modoPersonalizado: false, filtro: filtroQuestoesPadrao([]), selecaoIds: [] }
    }
    const examesBruto = params.get('exame') ?? ''
    const exames = examesBruto
      .split(',')
      .map((s) => s.trim())
      .filter((s): s is SlugExame => SLUGS_VALIDOS_URL.has(s as SlugExame))
    const anoStr = params.get('ano')
    const numStr = params.get('num')
    const grausStr = params.get('graus')
    const statusStr = params.get('status') as FiltroStatusEstudo | null
    const ordemStr = params.get('ordem') as OrdenacaoBusca | null
    const selStr = params.get('selecao')

    const base = filtroQuestoesPadrao(exames)
    const filtro: FiltroQuestoes = {
      ...base,
      consulta: params.get('q') ?? '',
      provaCodigo: params.get('prova') || null,
      ano: anoStr && /^\d{4}$/.test(anoStr) ? Number(anoStr) : null,
      numeroQuestao:
        numStr && /^\d{1,3}$/.test(numStr) && Number(numStr) >= 1 && Number(numStr) <= 180
          ? Number(numStr)
          : null,
      temaId: params.get('tema') || null,
      graus: grausStr
        ? grausStr
            .split(',')
            .map((v) => Number(v.trim()))
            .filter((n): n is 5 | 6 | 7 => n === 5 || n === 6 || n === 7)
        : [],
      apenasComFigura: params.get('fig') === '1',
      statusEstudo:
        statusStr && STATUS_VALIDOS_URL.has(statusStr) ? statusStr : 'todas',
      ordenacao:
        ordemStr && ORDENS_VALIDAS_URL.has(ordemStr) ? ordemStr : 'relevancia',
    }
    const selecaoIds = selStr
      ? [...new Set(selStr.split(',').map((s) => s.trim()).filter(Boolean))].slice(0, 40)
      : []
    return { modoPersonalizado: true, filtro, selecaoIds }
  } catch {
    return { modoPersonalizado: false, filtro: filtroQuestoesPadrao([]), selecaoIds: [] }
  }
}

// O preço de evoluir uma obra do nível `nivel` para o seguinte, lido da MESMA tabela que `evoluir` cobra (`custoDeEvoluir`, 1,5× por nível). Nenhum texto da tela reescreve esse número. No nível máximo não há preço: texto vazio.
function precoDeEvoluirNoNivel(nivel: number): string {
  const preco = custoDeEvoluir(nivel)
  return preco ? precoDeEvoluir(preco) : ''
}
import { MundoSandboxCena } from './MundoSandboxCena'
import { custoDeEvoluir, descricaoDaEvolucao } from './evolucaoObra'
import { BordaDoMapa } from './BordaDoMapa'
import {
  aplicarZoomCameraImperio,
  avaliarCliqueDireitoImperio,
  CAMERA_IMPERIO,
  combinarEntradaPan,
  entradaBordaCameraImperio,
  girarCameraImperioPorArrasto,
  normalizarYaw,
  passoCameraImperio,
  resetarCameraImperio,
  yawDaBussolaNoImperio,
  type CameraImperioState,
  type CursorBordaEntrada,
  type RegistroCliqueDireitoImperio,
} from './cameraImperio'
import {
  derivarContextoHud,
  recuperarGrupoControle,
  salvarGrupoControle,
  selecionarMesmoTipoNoViewport,
  type GruposDeControle,
} from './hudContextual'
import {
  alvoPossuidoVivo,
  entrarEmPosseTropa,
  sairDaPosse,
  tituloUnidadePossuida,
} from './posseDaTropa'

const SELETOR_HUD_SEM_BORDA =
  '.ilha-army, button, .ilha-modal, .ilha-modal-ressurreicao, .ilha-banner-ressurreicao, .ilha-herois-barra, .ilha-posse-banner, .ilha-caderno, .ilha-confirmar-card, .ilha-acoes-campo, .ilha-olhar, .ilha-barra, .ilha-minimapa, .ilha-base, .ilha-construcoes, .ilha-ferramentas, .ilha-barra-contextual, .ilha-painel-obra, .ilha-compass, .ilha-conta-atalhos, .ilha-imperio-rotacao, .ilha-enemies, .ilha-selecao-barra'
import { destinoDoClique } from './destinoDoClique'
import { PainelDeConstrucoes } from './PainelDeConstrucoes'
import { raycastCondicional, semRaycast } from './raycastCena'
import { SeloDeVida } from './SeloDeVida'
import { textoDaRecusaDeEvoluir, textoGanhoDaConta } from './textosVida'
import { TropasCena } from './TropasCena'
import './ilha.css'

/** O que o jogador lê ao passar o mouse num quadrado do minimapa: quem domina aquele mapa. `Record<Dono, string>`: um dono novo sem texto não compila. */
const TEXTO_DO_DONO: Record<Dono, string> = {
  nosso: 'seu (ou de aliados)',
  inimigo: 'do inimigo',
  selvagem: 'selvagem (dominado pela natureza)',
}

/** O que o jogador lê quando «Evoluir» é recusado: o MOTIVO REAL vindo de `podeEvoluir` (uma fonte só), com o preço só quando o motivo é falta de recurso. */
function motivoDeNaoEvoluir(estado: PartidaState, obraId: number): string {
  const obra = estado.obras.find((item) => item.id === obraId)
  return textoDaRecusaDeEvoluir(podeEvoluir(estado, obraId), obra ? precoDeEvoluirNoNivel(obra.nivel) : '')
}

function compassLetter(yaw: number): string {
  const angle = Math.atan2(Math.sin(yaw), Math.cos(yaw))
  if (angle >= -0.4 && angle <= 0.4) return 'N'
  if (angle > 0.4 && angle < 2.4) return 'L'
  if (angle < -0.4 && angle > -2.4) return 'O'
  return 'S'
}

function yawDoHeroi(group: Group, state: { yaw: number }) {
  group.rotation.y = -state.yaw
}

function distanciaTerceira(pitch: number, confinado = false): number {
  const sobe = Math.sin(pitch)
  let dist = confinado ? 2.25 : 6.5
  if (sobe > 0.02) {
    const cabe = (PARTIDA.eyeY - 0.5) / sobe
    if (dist > cabe) dist = Math.max(1.15, cabe)
  }
  return dist
}

function documentoAceitaLock(): boolean {
  const doc = document as Document & {
    permissionsPolicy?: { allowsFeature: (nome: string) => boolean; features?: () => string[] }
    featurePolicy?: { allowsFeature: (nome: string) => boolean; features?: () => string[] }
  }
  const politica = doc.permissionsPolicy ?? doc.featurePolicy
  // No Chrome moderno, 'pointer-lock' não faz parte de featurePolicy.features(): chamar allowsFeature('pointer-lock')
  // sem checar antes emite aviso "Unrecognized feature: 'pointer-lock'" e devolve false, travando o pointer lock.
  if (
    politica &&
    typeof politica.features === 'function' &&
    politica.features().includes('pointer-lock') &&
    !politica.allowsFeature('pointer-lock')
  ) {
    return false
  }
  return document.hasFocus()
}

function pedirLock(canvas: HTMLCanvasElement | null) {
  if (!canvas || document.pointerLockElement || !documentoAceitaLock()) return
  try {
    const pedido = canvas.requestPointerLock() as void | Promise<void>
    if (pedido && typeof pedido.catch === 'function') {
      void pedido.catch(() => undefined)
    }
  } catch {
    // Este documento não aceita pointer lock. O botão Olhar continua valendo.
  }
}

function assinaturaPenumbra(state: PartidaState): string {
  const quantizado = (valor: number) => Math.round(valor * 2)
  const partes: string[] = []
  if (!state.semCorpo) partes.push(`h${quantizado(state.heroi.x)},${quantizado(state.heroi.z)}`)
  for (const unidade of state.unidades) {
    if (unidade.lado === 'aliado' && unidade.hp > 0) {
      partes.push(`u${unidade.id}:${quantizado(unidade.x)},${quantizado(unidade.z)}`)
    }
  }
  for (const obra of state.obras) {
    if (obra.lado !== 'inimigo' && obra.hp > 0) {
      partes.push(`o${obra.id}:${quantizado(obra.x)},${quantizado(obra.z)}:${obraEmConstrucao(obra) ? 0 : 1}`)
    }
  }
  return partes.join('|')
}

function olharNome(olhar: PartidaState['olhar']): string {
  if (olhar === 'primeira') return 'Primeira'
  if (olhar === 'imperio') return 'Império'
  return 'Terceira'
}

const SIGLA_BIOMA: Record<string, string> = {
  clareira: 'CL',
  bosque: 'BQ',
  serra_ouro: 'SO',
  basalto_brasa: 'BB',
  tundra_cristal: 'TC',
}

function siglaDoBioma(bioma: string): string {
  return SIGLA_BIOMA[bioma] ?? bioma.slice(0, 2).toUpperCase()
}

function tocarBipAlertaAtaque() {
  tocarSomAlertaAtaque()
}

type Controle = {
  forward: boolean
  back: boolean
  strafe: -1 | 0 | 1
  girarEsq?: boolean
  girarDir?: boolean
  eixoX?: number
  eixoY?: number
}

const RAIO_MANCHE = 56

function Cena(props: {
  sim: React.MutableRefObject<PartidaState>
  timeScale: React.MutableRefObject<number>
  keys: React.MutableRefObject<Controle>
  cam: React.MutableRefObject<CameraImperioState>
  rotacaoBotaoRef: React.MutableRefObject<-1 | 0 | 1>
  cursorBordaRef: React.MutableRefObject<CursorBordaEntrada | null>
  onBussolaImperio: (letra: string) => void
  tool: React.MutableRefObject<PecaId | null>
  moverObraIdRef: React.MutableRefObject<number | null>
  rallyObraIdRef: React.MutableRefObject<number | null>
  painelObraId: number | null
  dragou: React.MutableRefObject<boolean>
  onHud: (state: PartidaState) => void
  onGround: (x: number, z: number) => void
  onGroundOrder: (x: number, z: number) => void
  onUnit: (id: number, lado: 'aliado' | 'inimigo', shiftKey?: boolean) => void
  onObra: (id: number) => void
  onRect: (x0: number, z0: number, x1: number, z1: number, shiftKey?: boolean) => void
  onCaixa: (caixa: { x: number; y: number; x2: number; y2: number } | null) => void
  onHeroi: (shiftKey?: boolean) => void
  onSelecionarHeroiSecundario: (heroiId: number) => void
  heroiEscolhido: boolean
  selectedIds: readonly number[]
  atlas: React.MutableRefObject<ReturnType<typeof criarAtlas>>
  mapa: string
  onQuadro: (texto: string) => void
  modoBloco: 'adicionar' | 'remover' | null
  modoBlocoRef: React.MutableRefObject<'adicionar' | 'remover' | null>
  obraBlocoAlvoIdRef: React.MutableRefObject<number | null>
  /** `pointerId` do clique que caiu numa obra nossa: o container consome e não atira (A2b). */
  ponteiroDaObraRef: React.MutableRefObject<number | null>
  materialBlocoRef: React.MutableRefObject<BlocoMaterial>
  modoLinhaRef: React.MutableRefObject<boolean>
  alturaLinhaRef: React.MutableRefObject<1 | 2 | 3>
  modoConsagrarRef: React.MutableRefObject<PecaId | null>
  cursorNdcRef: React.MutableRefObject<{ x: number; y: number } | null>
  voxelAlvoRef: React.MutableRefObject<AlvoEdicaoUnificado | null>
  resolverAlvoSyncRef: React.MutableRefObject<() => AlvoEdicaoUnificado | null>
  resolverBlocoConsagrarSyncRef: React.MutableRefObject<() => { gx: number; gy: number; gz: number } | null>
  ghostBloco: AlvoEdicaoUnificado | null
  onGhostBloco: (alvo: AlvoEdicaoUnificado | null) => void
  ghostObra: { tipo: PecaId; x: number; z: number; valido: boolean } | null
  onGhostObra: (ghost: { tipo: PecaId; x: number; z: number; valido: boolean } | null) => void
  previewLinha: { plano: PlanoLinhaBlocos; temRecurso: boolean } | null
  onPreviewLinha: (preview: { plano: PlanoLinhaBlocos; temRecurso: boolean } | null) => void
  onConcluirLinha: (x0: number, z0: number, x1: number, z1: number) => void
  onMiraAlvo: (ativo: boolean) => void
  onPedirSubsolo: () => void
  specQualidade: SpecQualidadeGrafica
  onAutoQualidadeFrame: (emaFrameMs: number, dt: number) => void
  projetarNdcRef: React.MutableRefObject<(x: number, z: number) => { x: number; y: number; z: number } | null>
  onResetCameraImperio: () => void
  adsAtivoRef: React.MutableRefObject<boolean>
  zoomIndiceRef: React.MutableRefObject<0 | 1 | 2>
  folegoPresoRef: React.MutableRefObject<boolean>
  folegoRatioRef: React.MutableRefObject<number>
  fovAtualRef: React.MutableRefObject<number>
  raioCameraRef: React.MutableRefObject<Raio3D | undefined>
  sniperCorredorAtivoRef: React.MutableRefObject<boolean>
  corredorSniperRef: React.MutableRefObject<readonly AlvoCorredorSniper[]>
  sniperAdsAtivo: boolean
  corredorSniper: readonly AlvoCorredorSniper[]
  onCorredorSniperChange: (corredor: readonly AlvoCorredorSniper[]) => void
  onMiraDetalhada: (mira: ResultadoMiraAtlas) => void
  onNovosEventosCombate: (eventos: readonly EventoCombate[]) => void
  onFolegoHud: (ratio: number) => void
  ladoOmbroRef: React.MutableRefObject<1 | -1>
}) {
  const avatar = useRef<Group>(null)
  const opacidadeHeroiRef = useRef(1)
  const heroiAndandoRef = useRef(false)
  const dirCameraTmp = useRef(new Vector3())
  const ultimaAssinaturaCorredor = useRef('')
  const ultimoCheckMiraMs = useRef(0)
  const ultimaAssinaturaMira = useRef('')
  const ultimoFolegoHudMs = useRef(0)
  // O RELEVO DO MUNDO (F2, 25/11/2026): gera o campo de cada quadrado em fatias de 4 ms por quadro e o entrega pronto (nunca pela metade). Mora AQUI (um `useRef` por sessão), NÃO num singleton de
  // módulo, que vazaria entre partidas e testes. O campo termina DENTRO do `useFrame` (fora do ciclo do React): sem um ESTADO que mude, a `Cena` não re-renderizaria e a `CenaBiomaVisual` nunca
  // receberia a prop nova (o relevo não apareceria, sem erro). Por isso o campo pronto vai para o estado, e só quando a IDENTIDADE dele muda (no máximo uma vez por quadrado novo).
  const relevoDoMundo = useRef<RelevoDoMundo | null>(null)
  if (!relevoDoMundo.current) relevoDoMundo.current = criarRelevoDoMundo()
  const ultimoCampoDoRelevo = useRef<CampoRelevo | undefined>(undefined)
  const [campoDoRelevo, setCampoDoRelevo] = useState<CampoRelevo | undefined>(undefined)
  // O CHÃO QUE O GPU DESENHA (F2, 26/11, decisão do usuário): o campo `alturaEm` é bilinear e a malha (passo 1/2/4 m conforme a qualidade) é linear por partes, então entre os vértices as duas alturas DIVERGEM (até 1,08 m).
  // Quem POSICIONA um objeto no chão tem de ler a malha. Derivado no render do campo E do passo da qualidade EM USO: quando o preset muda a `Cena` re-renderiza e a malha do `TerrenoRelevoCena` é reconstruída no MESMO quadro.
  const chaoDaMalhaDoDesenho = chaoDaMalha(PARTIDA.relevo.visual ? campoDoRelevo : undefined, passoDaMalha(props.specQualidade.efetiva))
  // A MESMA malha, por REF, para quem roda DENTRO do `useFrame` (o herói, as tropas, o dragão, as 3 câmeras): o `useFrame` não re-captura o render, então lê a REF. Escrita AQUI, no render, porque o PRESET muda por prop
  // (`props.specQualidade`) e só o render o vê: quando a qualidade muda esta REF muda no MESMO quadro em que a malha do terreno é reconstruída, e o ator nunca pisa uma malha que não está na tela.
  const ultimoChaoDaMalha = useRef<ChaoDaMalha | undefined>(undefined)
  ultimoChaoDaMalha.current = chaoDaMalhaDoDesenho
  // A névoa pintada precisa saber se o relevo está COBRINDO o quadrado (chave ligada E campo pronto) para o plano recortar o que o chão com relevo cuida. É uma REF lida DENTRO do `useFrame` da
  // `NevoaPintada` (como `sim`): um valor guardado no render ficaria velho quando `Cena` não re-renderiza. Nasce `false` = o plano de hoje, inteiro (I1).
  const relevoCobreRef = useRef(false)
  // O CANAL das uniforms da névoa até o chão com relevo (passo (a4)): a `NevoaPintada` PUBLICA aqui as suas `material.uniforms` (o mesmo objeto) e o `TerrenoRelevoCena` as copia a cada quadro. É REF
  // porque a `CenaBiomaVisual` monta ANTES da `NevoaPintada`: no 1º compile a ref ainda é `null`, e o chão tem de saber viver assim (o estado seguro dele é «tudo coberto»).
  const nevoaUniformsRef = useRef<Record<string, { value: unknown }> | null>(null)
  const flash = useRef<Mesh>(null)
  const voxeisGroupRef = useRef<Group>(null)
  const blocosMapaGroupRef = useRef<Group>(null)
  const obrasLivresGroupRef = useRef<Group>(null)
  const ultimaAssinaturaGhost = useRef('')
  const ultimaAssinaturaGhostObra = useRef('')
  const ultimoMiraAlvo = useRef(false)
  const ultimaBussolaImperio = useRef('')
  const nuvem = useRef<InstancedMesh>(null)
  const nuvemMatRef = useRef<MeshLambertMaterial | null>(null)
  const penumbra = useRef<InstancedMesh>(null)
  const pedra = useRef<Mesh>(null)
  const marcaNuvem = useRef({ versao: -1, olhar: '', mapa: '', semCorpo: false })
  const marcaPenumbra = useRef({ versao: -1, olhar: '', mapa: '', assinatura: '' })
  const moldeNuvem = useMemo(() => new Object3D(), [])
  useLayoutEffect(() => {
    if (penumbra.current) penumbra.current.count = 0
    if (nuvem.current) nuvem.current.count = 0
  }, [])
  const unidades = useRef(new Map<number, Group>())
  const corpos = useRef(new Map<string, Mesh>())
  const arrasto = useRef<{ x: number; y: number; pointerId: number } | null>(null)
  const linhaDrag = useRef<{ x0: number; z0: number; pointerId: number } | null>(null)
  const rmbDrag = useRef<{ x: number; y: number; worldX: number; worldZ: number; pointerId: number } | null>(null)
  const rmbCliqueReg = useRef<RegistroCliqueDireitoImperio | null>(null)
  const ultimoBoxSelectMs = useRef(0)

  // O ponteiro tocou a obra `obraId`. Se o clique vai abrir o painel dela, marca o ponteiro como «da obra»: o container
  // consome a marca e não atira nem prende o mouse (A2b). Serve às três malhas (comum e as duas instanciadas), que só
  // informam QUAL obra foi tocada; quem decide é a regra pura, com o estado de verdade (hp, olhar, modo de edição).
  const marcarPonteiroDaObra = (obraId: number, pointerId: number, botao: number): boolean => {
    const atual = props.sim.current
    const emEdicao = Boolean(props.modoBlocoRef.current || props.modoLinhaRef.current || props.modoConsagrarRef.current)
    const peca = atual.obras.find((item) => item.id === obraId) ?? null
    if (!cliqueAbreOPainelDaObra(peca, { botao, olhar: atual.olhar, modoEdicao: emEdicao, semCorpo: atual.semCorpo })) return false
    props.ponteiroDaObraRef.current = pointerId
    return true
  }
  /**
   * `pointerdown` de uma obra, para as TRÊS malhas (comum, Nv5 e consagrada). Obra nossa marca o ponteiro (A2b). Obra
   * inimiga viva e visível devolve `true`: a malha PARA o raycast do R3F, senão uma obra nossa colinear atrás marcava o
   * ponteiro e o tiro/ordem na inimiga morria sem efeito (OBS-F2-5). A regra é `paraPropagacaoDoPointerdown`.
   */
  const pointerdownDaObra = (obraId: number, pointerId: number, botao: number): boolean => {
    if (marcarPonteiroDaObra(obraId, pointerId, botao)) return false
    const atual = props.sim.current
    const emEdicao = Boolean(props.modoBlocoRef.current || props.modoLinhaRef.current || props.modoConsagrarRef.current)
    const peca = atual.obras.find((item) => item.id === obraId)
    return paraPropagacaoDoPointerdown(
      peca ? { lado: peca.lado, hp: peca.hp, coberta: cobertoAgora(atual, peca.x, peca.z) } : null,
      { botao, modoEdicao: emEdicao },
    )
  }
  const { camera, gl, raycaster } = useThree()
  props.projetarNdcRef.current = (x: number, z: number) => {
    camera.updateMatrixWorld()
    const v = new Vector3(x, 0.8 + desnivelDoChao(ultimoChaoDaMalha.current, x, z), z).project(camera)
    return { x: v.x, y: v.y, z: v.z }
  }

  const soloNoNdc = (ndcX: number, ndcY: number, planoY = 0) => {
    camera.updateMatrixWorld()
    raycaster.setFromCamera(new Vector2(ndcX, ndcY), camera)
    // O CLIQUE CONTRA O TERRENO (F2, Task 6): com o relevo ligado e pronto o raio acha o terreno VISÍVEL; sem campo é o plano `planoY` de hoje, bit a bit. O campo vem da REF (esta função é guardada por
    // `callbacksCenaRef` no 1º render: o ESTADO `campoDoRelevo` ficaria `undefined` para sempre).
    const acerto = raioContraTerreno(ultimoCampoDoRelevo.current, { origem: raycaster.ray.origin, direcao: raycaster.ray.direction }, planoY, Infinity)
    if (!acerto) return null
    return { x: acerto.x, y: acerto.y, z: acerto.z, t: acerto.t }
  }

  const contextoBlocoMundo = (state: PartidaState) => ({
    blocosMapa: state.blocosMapa,
    recursos: { madeira: state.madeira, lingotes: state.lingotes, ouro: state.ouro },
    heroi: state.semCorpo ? null : state.heroi,
    unidades: state.unidades,
    chaoRevelado: (x: number, z: number) => !PARTIDA.nuvem || chaoRevelado(state, x, z),
    colideObraEm: (gx: number, gy: number, gz: number) => celulaColideObraExistente(state, gx, gy, gz),
  })

  const resolverAlvoNoGrupo = (state: PartidaState): AlvoEdicaoUnificado | null => {
    const modoAtual = props.modoBlocoRef.current
    if (!modoAtual || (!state.semCorpo && state.heroi.y < -0.9)) {
      return null
    }
    const olharDesenho = state.semCorpo ? 'imperio' : state.olhar
    const ndc = olharDesenho === 'imperio' ? props.cursorNdcRef.current : { x: 0, y: 0 }
    if (!ndc) return null
    camera.updateMatrixWorld()
    raycaster.setFromCamera(new Vector2(ndc.x, ndc.y), camera)

    type CandidatoHit =
      | { kind: 'nv5'; meta: IndiceVoxelNv5; hit: VoxelAlvoHit }
      | { kind: 'mundo'; meta: IndiceBlocoMundo; hit: VoxelAlvoHit }
      | { kind: 'obraLivre'; meta: IndiceBlocoMundo; hit: VoxelAlvoHit }

    const candidatos: CandidatoHit[] = []
    const hitsMapeados: VoxelAlvoHit[] = []

    if (voxeisGroupRef.current) {
      voxeisGroupRef.current.updateMatrixWorld(true)
      const hitsNv5 = raycaster.intersectObject(voxeisGroupRef.current, true)
      for (const h of hitsNv5) {
        const idx = h.instanceId
        const lista = h.object.userData?.voxelNv5Indices as IndiceVoxelNv5[] | undefined
        const meta = idx !== undefined && lista ? lista[idx] : undefined
        if (!meta || meta.lado !== 'nosso') continue
        const mapped: VoxelAlvoHit = {
          hitPoint: { x: h.point.x, y: h.point.y, z: h.point.z },
          distance: h.distance,
          obraId: candidatos.length,
          bx: meta.bx,
          by: meta.by,
          bz: meta.bz,
          centro: meta.centro,
        }
        candidatos.push({ kind: 'nv5', meta, hit: mapped })
        hitsMapeados.push(mapped)
      }
    }

    if (blocosMapaGroupRef.current) {
      blocosMapaGroupRef.current.updateMatrixWorld(true)
      const hitsMundo = raycaster.intersectObject(blocosMapaGroupRef.current, true)
      for (const h of hitsMundo) {
        const idx = h.instanceId
        const lista = h.object.userData?.blocoMundoIndices as IndiceBlocoMundo[] | undefined
        const meta = idx !== undefined && lista ? lista[idx] : undefined
        if (!meta) continue
        if (modoAtual === 'remover' && meta.lado !== 'nosso') continue
        const mapped: VoxelAlvoHit = {
          hitPoint: { x: h.point.x, y: h.point.y, z: h.point.z },
          distance: h.distance,
          obraId: candidatos.length,
          bx: meta.gx,
          by: meta.gy,
          bz: meta.gz,
          centro: meta.centro,
        }
        candidatos.push({ kind: 'mundo', meta, hit: mapped })
        hitsMapeados.push(mapped)
      }
    }

    if (obrasLivresGroupRef.current) {
      obrasLivresGroupRef.current.updateMatrixWorld(true)
      const hitsLivres = raycaster.intersectObject(obrasLivresGroupRef.current, true)
      for (const h of hitsLivres) {
        const idx = h.instanceId
        const lista = h.object.userData?.blocoObraLivreIndices as IndiceBlocoMundo[] | undefined
        const meta = idx !== undefined && lista ? lista[idx] : undefined
        if (!meta || meta.lado !== 'nosso' || meta.obraId === undefined) continue
        const mapped: VoxelAlvoHit = {
          hitPoint: { x: h.point.x, y: h.point.y, z: h.point.z },
          distance: h.distance,
          obraId: candidatos.length,
          bx: meta.gx,
          by: meta.gy,
          bz: meta.gz,
          centro: meta.centro,
        }
        candidatos.push({ kind: 'obraLivre', meta, hit: mapped })
        hitsMapeados.push(mapped)
      }
    }

    // O olho do editor está ONDE A CÂMERA DE 1ª PESSOA ESTÁ: com o relevo o desenho sobe com o terreno e o alcance de 7 m tem de ser medido no MESMO referencial (medido: 0,4–2,1 % dos cliques decidiam errado).
    const heroiEye = { x: state.heroi.x, y: PARTIDA.eyeY + state.heroi.y + desnivelDoAtor(ultimoCampoDoRelevo.current, state.heroi.x, state.heroi.z, state.heroi.y), z: state.heroi.z }
    const material = props.materialBlocoRef.current
    const escolhido = filtrarHitEdicao(
      hitsMapeados,
      { x: camera.position.x, y: camera.position.y, z: camera.position.z },
      { x: raycaster.ray.direction.x, y: raycaster.ray.direction.y, z: raycaster.ray.direction.z },
      heroiEye,
      PARTIDA.alcanceEdicaoBlocos,
      olharDesenho === 'imperio',
    )

    if (escolhido) {
      const cand = candidatos[escolhido.obraId]
      const alvoPainel = props.obraBlocoAlvoIdRef.current
      if (alvoPainel !== null) {
        const idHit = cand.kind === 'mundo' ? null : cand.meta.obraId
        if (idHit !== alvoPainel) return null
      }
      if (cand.kind === 'nv5') {
        const obra = state.obras.find((o) => o.id === cand.meta.obraId)
        if (!obra) return null
        const res = resolverAlvoEdicaoVoxel(
          obra,
          cand.meta.bx,
          cand.meta.by,
          cand.meta.bz,
          escolhido.hitPoint,
          cand.meta.centro,
          modoAtual,
          state.madeira,
          state.semCorpo ? null : state.heroi,
        )
        return res ? { ...res, tipo: 'nv5', passo: VOXEL_NV5.passo } : null
      }
      if (cand.kind === 'mundo') {
        return resolverAlvoBlocoMundoPorFace(
          cand.meta.gx,
          cand.meta.gy,
          cand.meta.gz,
          escolhido.hitPoint,
          modoAtual,
          material,
          contextoBlocoMundo(state),
        )
      }
      // cand.kind === 'obraLivre'
      const obraId = cand.meta.obraId!
      const obra = state.obras.find((o) => o.id === obraId)
      if (!obra || !obra.blocosLivres) return null
      if (modoAtual === 'remover') {
        const unico = obra.blocosLivres.filter((b) => b.hp > 0).length <= 1
        return {
          tipo: 'obraLivre',
          obraId,
          gx: cand.meta.gx,
          gy: cand.meta.gy,
          gz: cand.meta.gz,
          material: cand.meta.material,
          wx: cand.meta.centro.x,
          wy: cand.meta.centro.y,
          wz: cand.meta.centro.z,
          passo: PASSO_BLOCO_MUNDO,
          acao: 'remover',
          valido: !unico,
          motivo: unico ? 'ultimo_bloco' : 'ok',
        }
      }
      const [dx, dy, dz] = normalDominanteMundo(escolhido.hitPoint, cand.meta.centro)
      const nx = cand.meta.gx + dx
      const ny = cand.meta.gy + dy
      const nz = cand.meta.gz + dz
      const c = blocoMundoParaCentro(nx, ny, nz)
      const check = validarAdicionarBlocoObraLivre(
        obra.blocosLivres,
        nx,
        ny,
        nz,
        material,
        { madeira: state.madeira, lingotes: state.lingotes, ouro: state.ouro },
        state.semCorpo ? null : state.heroi,
        state.unidades,
        state.blocosMapa,
      )
      return {
        tipo: 'obraLivre',
        obraId,
        gx: nx,
        gy: ny,
        gz: nz,
        material,
        wx: c.x,
        wy: c.y,
        wz: c.z,
        passo: PASSO_BLOCO_MUNDO,
        acao: 'adicionar',
        valido: check.valido,
        motivo: check.motivo,
      }
    }

    // Sem hit em bloco existente: em modo adicionar, permite colocar bloco livre direto no chão!
    // Com o editor preso a UMA obra (painel), o chão livre é o editor global: o painel não pode usá-lo (F2-D3).
    if (modoAtual === 'adicionar' && props.obraBlocoAlvoIdRef.current === null) {
      const chao = soloNoNdc(ndc.x, ndc.y, 0)
      if (!chao) return null
      if (olharDesenho !== 'imperio') {
        const tPlanoHeroi = Math.max(
          0,
          (heroiEye.x - camera.position.x) * raycaster.ray.direction.x +
          (heroiEye.y - camera.position.y) * raycaster.ray.direction.y +
          (heroiEye.z - camera.position.z) * raycaster.ray.direction.z,
        )
        if (chao.t < tPlanoHeroi - 0.15) return null
        if (Math.hypot(chao.x - heroiEye.x, chao.y - heroiEye.y, chao.z - heroiEye.z) > PARTIDA.alcanceEdicaoBlocos) {
          return null
        }
      }
      return resolverAlvoBlocoNoChao(chao.x, chao.z, material, contextoBlocoMundo(state))
    }

    return null
  }

  const resolverBlocoConsagrar = (state: PartidaState): { gx: number; gy: number; gz: number } | null => {
    const olharDesenho = state.semCorpo ? 'imperio' : state.olhar
    const ndc = olharDesenho === 'imperio' ? props.cursorNdcRef.current : { x: 0, y: 0 }
    if (!ndc) return null
    camera.updateMatrixWorld()
    raycaster.setFromCamera(new Vector2(ndc.x, ndc.y), camera)
    if (blocosMapaGroupRef.current) {
      blocosMapaGroupRef.current.updateMatrixWorld(true)
      const hits = raycaster.intersectObject(blocosMapaGroupRef.current, true)
      for (const h of hits) {
        const lista = h.object.userData?.blocoMundoIndices as IndiceBlocoMundo[] | undefined
        const meta = h.instanceId !== undefined && lista ? lista[h.instanceId] : undefined
        if (meta && meta.lado === 'nosso') return { gx: meta.gx, gy: meta.gy, gz: meta.gz }
      }
    }
    const chao = soloNoNdc(ndc.x, ndc.y, 0)
    if (chao) {
      const gx = Math.round(chao.x / PASSO_BLOCO_MUNDO)
      const gz = Math.round(chao.z / PASSO_BLOCO_MUNDO)
      for (let gy = 0; gy < 6; gy += 1) {
        const b = state.blocosMapa[`${gx},${gy},${gz}`]
        if (b && b.hp > 0 && b.lado === 'nosso') return { gx, gy, gz }
      }
    }
    return null
  }

  props.resolverAlvoSyncRef.current = () => {
    const alvo = resolverAlvoNoGrupo(props.sim.current)
    props.voxelAlvoRef.current = alvo
    return alvo
  }
  props.resolverBlocoConsagrarSyncRef.current = () => resolverBlocoConsagrar(props.sim.current)
  const soloNoChao = (clientX: number, clientY: number) => {
    const retangulo = gl.domElement.getBoundingClientRect()
    raycaster.setFromCamera(
      new Vector2(
        ((clientX - retangulo.left) / retangulo.width) * 2 - 1,
        -((clientY - retangulo.top) / retangulo.height) * 2 + 1,
      ),
      camera,
    )
    const acerto = raioContraTerreno(ultimoCampoDoRelevo.current, { origem: raycaster.ray.origin, direcao: raycaster.ray.direction }, Y_SOLO_VISUAL, Infinity)
    if (!acerto) return null
    return { x: acerto.x, z: acerto.z }
  }
  const callbacksCenaRef = useRef({
    onCaixa: props.onCaixa,
    onRect: props.onRect,
    onGroundOrder: props.onGroundOrder,
    onPreviewLinha: props.onPreviewLinha,
    onConcluirLinha: props.onConcluirLinha,
    onResetCameraImperio: props.onResetCameraImperio,
    soloNoChao,
  })
  callbacksCenaRef.current = {
    onCaixa: props.onCaixa,
    onRect: props.onRect,
    onGroundOrder: props.onGroundOrder,
    onPreviewLinha: props.onPreviewLinha,
    onConcluirLinha: props.onConcluirLinha,
    onResetCameraImperio: props.onResetCameraImperio,
    soloNoChao,
  }
  useEffect(() => {
    const moveJanela = (event: PointerEvent) => {
      const dragLinha = linhaDrag.current
      if (dragLinha && event.pointerId === dragLinha.pointerId) {
        const p = callbacksCenaRef.current.soloNoChao(event.clientX, event.clientY)
        if (p) {
          const st = props.sim.current
          const mat = props.materialBlocoRef.current
          const plano = planejarLinhaNoEstado(st, dragLinha.x0, dragLinha.z0, p.x, p.z, props.alturaLinhaRef.current, mat)
          const temRec = temRecursoParaMaterial(
            { madeira: st.madeira, lingotes: st.lingotes, ouro: st.ouro },
            mat,
            plano.celulas.length,
          )
          callbacksCenaRef.current.onPreviewLinha({ plano, temRecurso: temRec })
        }
        return
      }
      const inicio = arrasto.current
      if (!inicio || event.pointerId !== inicio.pointerId) return
      if (Math.hypot(event.clientX - inicio.x, event.clientY - inicio.y) < PARTIDA.limiarArrastoPx + 2) return
      props.dragou.current = true
      callbacksCenaRef.current.onCaixa({ x: inicio.x, y: inicio.y, x2: event.clientX, y2: event.clientY })
    }
    const soltaJanela = (event: PointerEvent) => {
      if (linhaDrag.current && event.pointerId === linhaDrag.current.pointerId) {
        const dragLinha = linhaDrag.current
        linhaDrag.current = null
        callbacksCenaRef.current.onPreviewLinha(null)
        if (event.type === 'pointerup') {
          ultimoBoxSelectMs.current = performance.now()
          const p = callbacksCenaRef.current.soloNoChao(event.clientX, event.clientY) ?? {
            x: dragLinha.x0,
            z: dragLinha.z0,
          }
          callbacksCenaRef.current.onConcluirLinha(dragLinha.x0, dragLinha.z0, p.x, p.z)
        }
        return
      }
      if (rmbDrag.current && event.pointerId === rmbDrag.current.pointerId) {
        const infoRmb = rmbDrag.current
        rmbDrag.current = null
        if (
          event.type === 'pointerup' &&
          !props.modoBlocoRef.current &&
          !props.modoLinhaRef.current &&
          !props.modoConsagrarRef.current &&
          !props.tool.current
        ) {
          const dist = Math.hypot(event.clientX - infoRmb.x, event.clientY - infoRmb.y)
          if (dist <= PARTIDA.limiarArrastoRmbPx) {
            const resRmb = avaliarCliqueDireitoImperio(rmbCliqueReg.current, {
              tempoMs: performance.now(),
              clientX: event.clientX,
              clientY: event.clientY,
            })
            rmbCliqueReg.current = resRmb.proximoRegistro
            if (resRmb.acao === 'resetar_camera') {
              props.cam.current = resetarCameraImperio(props.cam.current)
              callbacksCenaRef.current.onResetCameraImperio()
              return
            }
            const p =
              callbacksCenaRef.current.soloNoChao(event.clientX, event.clientY) ?? {
                x: infoRmb.worldX,
                z: infoRmb.worldZ,
              }
            callbacksCenaRef.current.onGroundOrder(p.x, p.z)
          }
        }
      }
      if (arrasto.current && event.pointerId === arrasto.current.pointerId) {
        const inicio = arrasto.current
        arrasto.current = null
        callbacksCenaRef.current.onCaixa(null)
        const foiArrasto = props.dragou.current
        props.dragou.current = false
        if (event.type === 'pointerup' && foiArrasto) {
          ultimoBoxSelectMs.current = performance.now()
          const a = callbacksCenaRef.current.soloNoChao(inicio.x, inicio.y)
          const b = callbacksCenaRef.current.soloNoChao(event.clientX, event.clientY)
          if (a && b) callbacksCenaRef.current.onRect(a.x, a.z, b.x, b.z, event.shiftKey)
        }
      }
    }
    window.addEventListener('pointermove', moveJanela)
    window.addEventListener('pointerup', soltaJanela)
    window.addEventListener('pointercancel', soltaJanela)
    return () => {
      window.removeEventListener('pointermove', moveJanela)
      window.removeEventListener('pointerup', soltaJanela)
      window.removeEventListener('pointercancel', soltaJanela)
    }
  }, [])
  useFrame((_, dt) => {
    const keys = props.keys.current
    const bruto = Math.min(dt, 0.05)
    // RELEVO (F2): com a chave DESLIGADA nada daqui roda (o jogo de hoje, sem gastar CPU: o relevo gerado em segredo custaria 4 ms por quadro por ~19 quadros a cada quadrado novo e ninguém o veria).
    // Pede o quadrado da cena (a fila é FIFO: o que o jogador pisa vem primeiro; `pedir` de um quadrado já conhecido não faz nada, então chamar todo quadro é barato) e roda uma fatia.
    if (PARTIDA.relevo.visual && relevoDoMundo.current) {
      relevoDoMundo.current.pedir(props.atlas.current.cenaI, props.atlas.current.cenaJ)
      relevoDoMundo.current.passo(ORCAMENTO_POR_QUADRO_MS)
      const campoAgora = relevoDoMundo.current.campoDe(props.atlas.current.cenaI, props.atlas.current.cenaJ)
      relevoCobreRef.current = campoAgora !== undefined
      if (campoAgora !== ultimoCampoDoRelevo.current) {
        ultimoCampoDoRelevo.current = campoAgora
        setCampoDoRelevo(campoAgora)
      }
    }
    if (PARTIDA.relevo.regras && ultimoCampoDoRelevo.current) {
      const simAtual = props.sim.current
      if (
        !simAtual.campoRelevo ||
        simAtual.campoRelevo.i !== ultimoCampoDoRelevo.current.i ||
        simAtual.campoRelevo.j !== ultimoCampoDoRelevo.current.j ||
        simAtual.campoRelevo.versao < ultimoCampoDoRelevo.current.versao
      ) {
        simAtual.campoRelevo = ultimoCampoDoRelevo.current
      }
      simAtual.mapaI = props.atlas.current.cenaI
      simAtual.mapaJ = props.atlas.current.cenaJ
    }
    props.atlas.current = escreverCena(props.atlas.current, props.sim.current)
    props.atlas.current = stepAtlas(
      props.atlas.current,
      {
        forward: keys.forward,
        back: keys.back,
        strafe: keys.strafe,
        ...(keys.eixoX !== undefined || keys.eixoY !== undefined
          ? { eixoX: keys.eixoX ?? 0, eixoY: keys.eixoY ?? 0 }
          : {}),
      },
      bruto,
      props.timeScale.current,
      dt * 1000,
    )
    props.sim.current = estadoCena(props.atlas.current)
    if (
      PARTIDA.relevo.visual &&
      PARTIDA.relevo.regras &&
      props.sim.current.campoRelevo &&
      ultimoCampoDoRelevo.current &&
      relevoDoMundo.current
    ) {
      const campoSim = props.sim.current.campoRelevo
      if (
        campoSim.i === ultimoCampoDoRelevo.current.i &&
        campoSim.j === ultimoCampoDoRelevo.current.j &&
        campoSim.versao > ultimoCampoDoRelevo.current.versao
      ) {
        relevoDoMundo.current.atualizarCampo(campoSim)
      }
    }
    const state = props.sim.current
    const olharDesenho = state.posse ? state.posse.modo : state.semCorpo ? 'imperio' : state.olhar
    const armaAtual: TipoArma =
      PARTIDA.combate.arsenalAtivo && !state.posse ? armaValida(state.armaAtiva ?? 'carabina') : 'carabina'
    const emLunetaSniper =
      armaAtual === 'sniper' &&
      props.adsAtivoRef.current &&
      olharDesenho !== 'imperio' &&
      !state.semCorpo &&
      !state.posse &&
      state.heroi.army > 0
    // O RELEVO NO ATOR (F2, Task 5 + 7): o campo vem da REF `ultimoCampoDoRelevo`, escrita SÓ no bloco da chave acima. Com a chave desligada ela é `undefined` e todo desnível abaixo é +0 exato (I1).
    // É REF e é lida AQUI porque o ator ANDA: o ESTADO `campoDoRelevo` fica velho dentro do `useFrame`.
    const campoDoAtor = ultimoChaoDaMalha.current
    heroiAndandoRef.current = Boolean(
      keys.forward || keys.back || keys.strafe !== 0 || (keys.eixoX ?? 0) !== 0 || (keys.eixoY ?? 0) !== 0,
    )
    if (olharDesenho !== 'terceira' || Boolean(state.posse)) {
      opacidadeHeroiRef.current = 1
    }
    if (avatar.current) {
      avatar.current.position.set(state.heroi.x, 0.9 + state.heroi.y + desnivelDoAtor(campoDoAtor, state.heroi.x, state.heroi.z, state.heroi.y), state.heroi.z)
      yawDoHeroi(avatar.current, { yaw: state.heroi.yaw })
      avatar.current.visible =
        !emLunetaSniper &&
        !state.semCorpo &&
        state.heroi.army > 0 &&
        (Boolean(state.posse) ||
          olharDesenho === 'imperio' ||
          (olharDesenho === 'terceira' &&
            (PARTIDA.camera3pOts ? opacidadeHeroiRef.current > 0.01 : distanciaTerceira(state.heroi.pitch) > 2.2)))
    }
    if (flash.current) {
      flash.current.visible = !state.posse && state.heroi.army > 0 && state.heroi.shootCooldown > PARTIDA.shootCooldown * 0.55
    }
    state.unidades.forEach((unidade) => {
      const group = unidades.current.get(unidade.id)
      if (!group) return
      const possuidaAgora = Boolean(state.posse && state.posse.unidadeId === unidade.id)
      const ocultaPosse = possuidaAgora && olharDesenho === 'primeira'
      const mostra = !ocultaPosse && (unidade.lado === 'inimigo' ? inimigoVisivel(state, unidade) : unidade.hp > 0)
      group.visible = mostra
      const yDaUnidade = possuidaAgora && state.posse ? state.posse.y : 0
      group.position.set(unidade.x, yDaUnidade + desnivelDoAtor(campoDoAtor, unidade.x, unidade.z, yDaUnidade), unidade.z)
      group.scale.set(1, 1, 1)
      if (possuidaAgora && state.posse) {
        group.rotation.y = -state.posse.yaw
      } else if (unidade.ordem?.tipo === 'mover') {
        const dx = unidade.ordem.x - unidade.x
        const dz = unidade.ordem.z - unidade.z
        if (Math.hypot(dx, dz) > 0.1) group.rotation.y = Math.atan2(dx, dz)
      }
      if (unidade.papel === 'dragao') {
        const pontos = pontosDoCorpo(unidade)
        unidade.segmentos.forEach((numero, indice) => {
          const segmento = corpos.current.get(`${unidade.id}:${numero}`)
          const ponto = pontos[indice + 1]
          if (!segmento || !ponto) return
          const esticado = Math.hypot(ponto.x - unidade.x, ponto.z - unidade.z) > 0.6
          segmento.visible = mostra
          segmento.position.set(
            ponto.x,
            (esticado ? 0.25 : 0.95 + indice * 0.36) + desnivelDoAtor(campoDoAtor, ponto.x, ponto.z, 0),
            ponto.z,
          )
        })
      }
    })
    const unidadePossuida = state.posse
      ? state.unidades.find((u) => u.id === state.posse!.unidadeId && u.lado === 'aliado' && u.hp > 0)
      : undefined
    const atorX = unidadePossuida && state.posse ? unidadePossuida.x : state.heroi.x
    const atorY = unidadePossuida && state.posse ? state.posse.y : state.heroi.y
    const atorZ = unidadePossuida && state.posse ? unidadePossuida.z : state.heroi.z
    const yaw = unidadePossuida && state.posse ? state.posse.yaw : state.heroi.yaw
    const pitch = unidadePossuida && state.posse ? state.posse.pitch : state.heroi.pitch
    const raioNv5 = meiaLarguraNv5() + 0.15
    const dentroDeFortaleza = state.obras.some(
      (o) =>
        o.hp > 0 &&
        atorY < 2.5 &&
        ((Boolean(o.blocosNv5) && Math.abs(atorX - o.x) < raioNv5 && Math.abs(atorZ - o.z) < raioNv5) ||
          (Boolean(o.blocosLivres?.length) && Math.hypot(atorX - o.x, atorZ - o.z) < 4.5)),
    )
    const confinado = atorY < -0.9 || dentroDeFortaleza
    // Balanço respiratório sutil da luneta Sniper em 6× e 10× (estabilizável segurando Shift)
    let swayYaw = 0
    let swayPitch = 0
    if (emLunetaSniper) {
      const prendendo = props.folegoPresoRef.current && props.folegoRatioRef.current > 0.02
      if (prendendo) {
        props.folegoRatioRef.current = Math.max(0, props.folegoRatioRef.current - bruto / 3.5)
      } else {
        props.folegoRatioRef.current = Math.min(1, props.folegoRatioRef.current + bruto / 4.2)
        const amp = props.zoomIndiceRef.current === 2 ? 0.0046 : props.zoomIndiceRef.current === 1 ? 0.0024 : 0.0008
        const t = state.tempo
        swayYaw = Math.sin(t * 1.65) * amp
        swayPitch = Math.cos(t * 1.15) * amp * 0.72
      }
      const agoraMs = performance.now()
      if (agoraMs - ultimoFolegoHudMs.current > 90) {
        ultimoFolegoHudMs.current = agoraMs
        props.onFolegoHud(props.folegoRatioRef.current)
      }
    } else if (props.folegoRatioRef.current < 1) {
      props.folegoRatioRef.current = Math.min(1, props.folegoRatioRef.current + bruto / 3.0)
    }

    const olhar = vetorDoOlhar(yaw + swayYaw, pitch + swayPitch)

    if (olharDesenho === 'imperio') {
      const frenteTeclado = keys.eixoY !== undefined ? keys.eixoY : (keys.forward ? 1 : 0) - (keys.back ? 1 : 0)
      const ladoTeclado = keys.eixoX !== undefined ? keys.eixoX : keys.strafe
      const borda =
        typeof document !== 'undefined' && document.hasFocus()
          ? entradaBordaCameraImperio(props.cursorBordaRef.current)
          : { frente: 0, lado: 0 }
      const pan = combinarEntradaPan({ frente: frenteTeclado, lado: ladoTeclado }, borda)
      const girar = ((keys.girarDir ? 1 : 0) - (keys.girarEsq ? 1 : 0)) || props.rotacaoBotaoRef.current
      props.cam.current = passoCameraImperio(props.cam.current, { frente: pan.frente, lado: pan.lado, girar }, bruto)
      const vista = cameraDoImperio(campoDoAtor, props.cam.current)
      camera.position.set(vista.pos.x, vista.pos.y, vista.pos.z)
      camera.lookAt(vista.alvo.x, vista.alvo.y, vista.alvo.z)
      const letraImperio = compassLetter(yawDaBussolaNoImperio(props.cam.current.yaw))
      if (letraImperio !== ultimaBussolaImperio.current) {
        ultimaBussolaImperio.current = letraImperio
        props.onBussolaImperio(letraImperio)
      }
    } else if (olharDesenho === 'primeira' || emLunetaSniper) {
      const vista = posicaoDaCamera1p(campoDoAtor, { x: atorX, y: atorY, z: atorZ }, olhar)
      camera.position.set(vista.pos.x, vista.pos.y, vista.pos.z)
      camera.lookAt(vista.alvo.x, vista.alvo.y, vista.alvo.z)
    } else {
      const dist = distanciaTerceira(pitch, confinado)
      let vista = posicaoDaCamera3p(campoDoAtor, { x: atorX, y: atorY, z: atorZ }, olhar, yaw, dist)
      if (PARTIDA.camera3pOts) {
        const ots = resolverCamera3pOts(vista, {
          campo: campoDoAtor,
          ator: { x: atorX, y: atorY, z: atorZ },
          olhar,
          yaw,
          distBase: dist,
          ladoOmbro: props.ladoOmbroRef.current,
          adsAtivo: props.adsAtivoRef.current && !state.posse,
          obras: state.obras,
        })
        vista = ots.vista
        opacidadeHeroiRef.current = ots.opacidadeAvatar
      } else {
        opacidadeHeroiRef.current = 1
      }
      camera.position.set(vista.pos.x, vista.pos.y, vista.pos.z)
      camera.lookAt(vista.alvo.x, vista.alvo.y, vista.alvo.z)
    }

    // FOV dinâmico (ADS / Luneta Sniper 3×/6×/10×) + plano far estendido para enxergar 2 minimapas à frente
    if (camera instanceof PerspectiveCamera) {
      const fovAlvo =
        olharDesenho === 'imperio' || state.posse
          ? FOV_BASE_GRAUS
          : fovEfetivoDaArma(armaAtual, props.adsAtivoRef.current, props.zoomIndiceRef.current)
      const farAlvo = emLunetaSniper && PARTIDA.combate.sniperInterMapa ? 760 : 320
      const proxFov = camera.fov + (fovAlvo - camera.fov) * Math.min(1, bruto * 14)
      const mudouFov = Math.abs(proxFov - camera.fov) > 0.04
      const mudouFar = Math.abs(camera.far - farAlvo) > 1
      if (mudouFov || mudouFar) {
        camera.fov = Math.abs(fovAlvo - proxFov) < 0.08 ? fovAlvo : proxFov
        camera.far = farAlvo
        camera.updateProjectionMatrix()
      }
      props.fovAtualRef.current = camera.fov
    }

    // Publica raio real da câmera (convergência 3ª pessoa + precisão anatômica + luneta)
    if (olharDesenho !== 'imperio') {
      camera.updateMatrixWorld()
      camera.getWorldDirection(dirCameraTmp.current)
      props.raioCameraRef.current = {
        origem: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
        direcao: { x: dirCameraTmp.current.x, y: dirCameraTmp.current.y, z: dirCameraTmp.current.z },
      }
    } else {
      props.raioCameraRef.current = undefined
    }

    // Corredor dinâmico inter-minimapa da Sniper (até 2 minimapas longe, ~280–336 m)
    const corredorAtivo = PARTIDA.combate.sniperInterMapa && emLunetaSniper
    props.sniperCorredorAtivoRef.current = corredorAtivo
    if (corredorAtivo) {
      const alvosCorredor = alvosDoCorredorSniper(
        props.atlas.current.cenaI,
        props.atlas.current.cenaJ,
        state.heroi.x,
        state.heroi.z,
        state.heroi.yaw,
        2,
      )
      const assCorredor = alvosCorredor.map((q) => `${q.i},${q.j}`).join('|')
      if (assCorredor !== ultimaAssinaturaCorredor.current) {
        ultimaAssinaturaCorredor.current = assCorredor
        props.atlas.current = sincronizarCorredorSniper(props.atlas.current, alvosCorredor)
        props.corredorSniperRef.current = alvosCorredor
        props.onCorredorSniperChange(alvosCorredor)
      }
    } else if (ultimaAssinaturaCorredor.current !== '') {
      ultimaAssinaturaCorredor.current = ''
      props.corredorSniperRef.current = []
      props.onCorredorSniperChange([])
    }

    if (olharDesenho !== 'imperio' && (!state.semCorpo || Boolean(unidadePossuida))) {
      const agoraMiraMs = performance.now()
      if (agoraMiraMs - ultimoCheckMiraMs.current >= 48) {
        ultimoCheckMiraMs.current = agoraMiraMs
        const resMira = avaliarMiraNoAtlas(props.atlas.current, {
          raioCamera: props.raioCameraRef.current,
          armaOverride: armaAtual,
        })
        const temAlvo = resMira.estado !== 'neutro'
        if (temAlvo !== ultimoMiraAlvo.current) {
          ultimoMiraAlvo.current = temAlvo
          props.onMiraAlvo(temAlvo)
        }
        const assMira = `${resMira.estado}:${resMira.zona ?? ''}:${resMira.distancia !== null ? Math.round(resMira.distancia) : ''}:${resMira.mapaAlvo ? `${resMira.mapaAlvo.i},${resMira.mapaAlvo.j}` : ''}`
        if (assMira !== ultimaAssinaturaMira.current) {
          ultimaAssinaturaMira.current = assMira
          props.onMiraDetalhada(resMira)
        }
      }
    } else {
      if (ultimoMiraAlvo.current) {
        ultimoMiraAlvo.current = false
        props.onMiraAlvo(false)
      }
      if (ultimaAssinaturaMira.current !== '') {
        ultimaAssinaturaMira.current = ''
        props.onMiraDetalhada({ estado: 'neutro', zona: null, distancia: null })
      }
    }

    const proximoAlvo = resolverAlvoNoGrupo(state)
    props.voxelAlvoRef.current = proximoAlvo
    const assGhost = proximoAlvo
      ? proximoAlvo.tipo === 'nv5'
        ? `nv5:${proximoAlvo.obraId}:${proximoAlvo.bx}:${proximoAlvo.by}:${proximoAlvo.bz}:${proximoAlvo.acao}:${proximoAlvo.valido ? 1 : 0}:${proximoAlvo.motivo}`
        : `${proximoAlvo.tipo}:${proximoAlvo.gx}:${proximoAlvo.gy}:${proximoAlvo.gz}:${proximoAlvo.material}:${proximoAlvo.acao}:${proximoAlvo.valido ? 1 : 0}:${proximoAlvo.motivo}`
      : ''
    if (assGhost !== ultimaAssinaturaGhost.current) {
      ultimaAssinaturaGhost.current = assGhost
      props.onGhostBloco(proximoAlvo)
    }

    const pecaAtiva = props.tool.current
    const moverId = props.moverObraIdRef.current
    const obraMover =
      !pecaAtiva && moverId !== null
        ? state.obras.find((o) => o.id === moverId && o.hp > 0 && o.lado !== 'inimigo')
        : undefined
    if ((pecaAtiva || obraMover) && olharDesenho === 'imperio' && props.cursorNdcRef.current) {
      const p = soloNoNdc(props.cursorNdcRef.current.x, props.cursorNdcRef.current.y, 0)
      if (p) {
        const px = Math.round(p.x * 2) / 2
        const pz = Math.round(p.z * 2) / 2
        const tipoGhost = pecaAtiva ?? obraMover!.tipo
        const check = pecaAtiva
          ? podeFundarEm(state, pecaAtiva, px, pz, { cobrarRecursos: true, exigirRevelado: true, exigirConstrutor: true })
          : podeMoverObraEm(state, obraMover!.id, px, pz, { exigirRevelado: true })
        const ass = pecaAtiva
          ? `${pecaAtiva}:${px}:${pz}:${check.ok ? 1 : 0}`
          : `move:${obraMover!.id}:${px}:${pz}:${check.ok ? 1 : 0}`
        if (ass !== ultimaAssinaturaGhostObra.current) {
          ultimaAssinaturaGhostObra.current = ass
          props.onGhostObra({ tipo: tipoGhost, x: px, z: pz, valido: check.ok })
        }
      }
    } else if (ultimaAssinaturaGhostObra.current !== '') {
      ultimaAssinaturaGhostObra.current = ''
      props.onGhostObra(null)
    }
    if (nuvem.current) {
      const malhaNuvem = nuvem.current
      if (!PARTIDA.nuvem || PARTIDA.nevoaPintada) {
        // com a névoa PINTADA ligada o chão já mostra o que se vê (`NevoaPintada`): as 12.769 colunas ficam escondidas e nem são calculadas
        malhaNuvem.visible = false
      } else if (
        marcaNuvem.current.versao !== state.versaoChao ||
        marcaNuvem.current.olhar !== olharDesenho ||
        marcaNuvem.current.mapa !== props.mapa ||
        marcaNuvem.current.semCorpo !== state.semCorpo
      ) {
        const cfg = configVisualNuvem(olharDesenho, state.semCorpo)
        let n = 0
        for (const celula of CELULAS_DO_DISCO) {
          if (state.chaoVisto[celula.i] === 1) continue
          moldeNuvem.position.set(celula.x, cfg.centroY, celula.z)
          moldeNuvem.scale.set(1, cfg.altura, 1)
          moldeNuvem.updateMatrix()
          malhaNuvem.setMatrixAt(n, moldeNuvem.matrix)
          n += 1
        }
        malhaNuvem.count = n
        malhaNuvem.instanceMatrix.needsUpdate = true
        if (nuvemMatRef.current) {
          nuvemMatRef.current.color.set(cfg.cor)
          nuvemMatRef.current.opacity = cfg.opacidade
          nuvemMatRef.current.depthWrite = cfg.depthWrite
          nuvemMatRef.current.needsUpdate = true
        }
        marcaNuvem.current = { versao: state.versaoChao, olhar: olharDesenho, mapa: props.mapa, semCorpo: state.semCorpo }
        malhaNuvem.visible = true
      }
    }
    if (pedra.current) {
      pedra.current.visible = state.pedraNoChao && chaoRevelado(state, PARTIDA.pedraX, PARTIDA.pedraZ)
    }
    if (penumbra.current && PARTIDA.nevoaPintada) {
      penumbra.current.visible = false
    } else if (penumbra.current && PARTIDA.nuvem) {
      const malhaPenumbra = penumbra.current
      const assinatura = assinaturaPenumbra(state)
      const marca = marcaPenumbra.current
      if (
        marca.versao !== state.versaoChao ||
        marca.olhar !== olharDesenho ||
        marca.mapa !== props.mapa ||
        marca.assinatura !== assinatura
      ) {
        const altura = olharDesenho === 'imperio' ? 1.2 : 2.6
        let n = 0
        for (const celula of CELULAS_DO_DISCO) {
          if (state.chaoVisto[celula.i] !== 1 || cobertoAgora(state, celula.x, celula.z)) continue
          moldeNuvem.position.set(celula.x, altura / 2, celula.z)
          moldeNuvem.scale.set(1, altura, 1)
          moldeNuvem.updateMatrix()
          malhaPenumbra.setMatrixAt(n, moldeNuvem.matrix)
          n += 1
        }
        malhaPenumbra.count = n
        malhaPenumbra.instanceMatrix.needsUpdate = true
        malhaPenumbra.visible = true
        marcaPenumbra.current = { versao: state.versaoChao, olhar: olharDesenho, mapa: props.mapa, assinatura }
      }
    }
    props.onQuadro(
      resumoAtlas(props.atlas.current)
        .map((ficha) => `${ficha.i},${ficha.j},${ficha.alerta},${ficha.ritmo},${ficha.cena ? 1 : 0},${ficha.corpo ? 1 : 0},${ficha.dono}`)
        .join('|') +
      `:${props.atlas.current.politica}:${props.atlas.current.cotaDinamica}:${estadoCorpo(props.atlas.current).derrota ? 1 : 0}:${estadoCorpo(props.atlas.current).heroi.army}:${Object.keys(props.atlas.current.cartografia).length}:${props.atlas.current.ressurreicao?.aguardando ? Math.ceil(props.atlas.current.ressurreicao.cooldownRestanteSeg) : 0}`,
    )
    props.onAutoQualidadeFrame(props.atlas.current.emaFrameMs, bruto)
    if (typeof window !== 'undefined') {
      const agoraMs = performance.now()
      const w = window as unknown as {
        __ILHA_PERF__?: {
          drawCalls: number
          triangles: number
          geometries: number
          textures: number
          tropasVivas: number
          tropasInstanciadas: number
          atualizadoEmMs: number
        }
      }
      if (!w.__ILHA_PERF__ || agoraMs - w.__ILHA_PERF__.atualizadoEmMs >= 180) {
        w.__ILHA_PERF__ = {
          drawCalls: gl.info.render.calls,
          triangles: gl.info.render.triangles,
          geometries: gl.info.memory.geometries,
          textures: gl.info.memory.textures,
          tropasVivas: state.unidades.filter((u) => u.hp > 0).length,
          tropasInstanciadas: state.unidades.filter((u) => u.hp > 0 && u.papel !== 'dragao').length,
          atualizadoEmMs: agoraMs,
        }
      }
    }
    props.onHud(state)
  })

  const [texturasBlocos, setTexturasBlocos] = useState<PacoteTexturasBlocos | null>(null)
  const visualPbr = PARTIDA.visualPbrHabilitado

  const chaoPointerDown = (event: {
    nativeEvent: PointerEvent
    pointerType: string
    clientX: number
    clientY: number
    point: { x: number; z: number }
    pointerId: number
    stopPropagation: () => void
  }) => {
    if (props.modoBlocoRef.current || props.modoConsagrarRef.current) return
    if (!props.sim.current.semCorpo && props.sim.current.olhar !== 'imperio') return
    if (props.modoLinhaRef.current && (event.nativeEvent.button === 0 || event.pointerType === 'touch')) {
      event.stopPropagation()
      linhaDrag.current = { x0: event.point.x, z0: event.point.z, pointerId: event.pointerId }
      const st = props.sim.current
      const mat = props.materialBlocoRef.current
      const plano = planejarLinhaNoEstado(
        st,
        event.point.x,
        event.point.z,
        event.point.x,
        event.point.z,
        props.alturaLinhaRef.current,
        mat,
      )
      const temRec = temRecursoParaMaterial(
        { madeira: st.madeira, lingotes: st.lingotes, ouro: st.ouro },
        mat,
        plano.celulas.length,
      )
      props.onPreviewLinha({ plano, temRecurso: temRec })
      return
    }
    if (props.tool.current || props.moverObraIdRef.current !== null) return
    if (event.nativeEvent.button === 2) {
      rmbDrag.current = {
        x: event.clientX,
        y: event.clientY,
        worldX: event.point.x,
        worldZ: event.point.z,
        pointerId: event.pointerId,
      }
      return
    }
    if (event.nativeEvent.button === 0 || event.pointerType === 'touch') {
      arrasto.current = { x: event.clientX, y: event.clientY, pointerId: event.pointerId }
    }
  }

  const chaoClick = (event: {
    nativeEvent: MouseEvent
    clientX: number
    clientY: number
    point: { x: number; z: number }
    stopPropagation: () => void
  }) => {
    if (props.modoBlocoRef.current || props.modoLinhaRef.current || props.modoConsagrarRef.current) return
    if (props.dragou.current || performance.now() - ultimoBoxSelectMs.current < 160) {
      props.dragou.current = false
      return
    }
    if (event.nativeEvent.button === 2) return
    event.stopPropagation()
    if (props.tool.current || props.moverObraIdRef.current !== null) {
      const rect = gl.domElement.getBoundingClientRect()
      const p =
        rect.width > 0 && rect.height > 0
          ? soloNoNdc(
            ((event.clientX - rect.left) / rect.width) * 2 - 1,
            -((event.clientY - rect.top) / rect.height) * 2 + 1,
            0,
          )
          : null
      if (p) {
        props.onGround(Math.round(p.x * 2) / 2, Math.round(p.z * 2) / 2)
        return
      }
    }
    props.onGround(event.point.x, event.point.z)
  }

  const focoSombraX =
    props.sim.current.semCorpo || props.sim.current.olhar === 'imperio'
      ? props.cam.current.x
      : props.sim.current.heroi.x
  const focoSombraZ =
    props.sim.current.semCorpo || props.sim.current.olhar === 'imperio'
      ? props.cam.current.z
      : props.sim.current.heroi.z

  const altar = props.sim.current.altar
  const pisos =
    altar && altar.placasAtivas !== false
      ? [
        { nome: 'N', x: altar.cx, z: altar.cz + PARTIDA.altarPasso },
        { nome: 'L', x: altar.cx + PARTIDA.altarPasso, z: altar.cz },
        { nome: 'S', x: altar.cx, z: altar.cz - PARTIDA.altarPasso },
        { nome: 'O', x: altar.cx - PARTIDA.altarPasso, z: altar.cz },
      ]
      : []

  const corpoHeroiCor = (classe?: ClasseHeroi) =>
    classe === 'tanque' ? '#64748b' : classe === 'construtor' ? '#d97706' : '#2563eb'
  const detalheHeroiCor = (classe?: ClasseHeroi) =>
    classe === 'tanque' ? '#cbd5e1' : classe === 'construtor' ? '#fde047' : '#f2b544'
  const heroiAtivoClasse = props.sim.current.heroi.classe ?? 'ataque'
  const heroisSecundarios = listarHerois(props.sim.current).filter(
    (h) => h.id !== (props.sim.current.heroiAtivoId ?? 0) && h.vivo && h.army > 0,
  )
  const obraRallyVisivel = props.painelObraId
    ? props.sim.current.obras.find((o) => o.id === props.painelObraId && o.rallyPoint)
    : undefined

  return (
    <>
      {visualPbr ? (
        <CenaBiomaVisual
          state={props.sim.current}
          mapaI={props.atlas.current.cenaI}
          mapaJ={props.atlas.current.cenaJ}
          campoDoRelevo={PARTIDA.relevo.visual ? campoDoRelevo : undefined}
          nevoaUniforms={nevoaUniformsRef}
          sniperAdsAtivo={props.sniperAdsAtivo}
          corredorSniper={props.corredorSniper}
          focoX={focoSombraX}
          focoZ={focoSombraZ}
          spec={props.specQualidade}
          fichasVivas={props.atlas.current.fichas.length}
          cartografiaTotal={Object.keys(props.atlas.current.cartografia).length}
          onBlocosTexturasProntas={setTexturasBlocos}
          onPointerDownGround={chaoPointerDown}
          onClickGround={chaoClick}
        />
      ) : (
        <>
          <color attach="background" args={['#8ecff0']} />
          <ambientLight intensity={0.75} />
          <directionalLight position={[12, 18, 8]} intensity={1.15} />
          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, -0.45, 0]}
            onPointerDown={chaoPointerDown}
            onClick={chaoClick}
          >
            <planeGeometry args={[PARTIDA.ladoMapa, PARTIDA.ladoMapa]} />
            <meshStandardMaterial color={corDoChaoBioma(props.sim.current.bioma)} />
          </mesh>
        </>
      )}
      {PARTIDA.nevoaPintada && PARTIDA.nuvem && (
        <NevoaPintada sim={props.sim} relevoCobre={relevoCobreRef} uniformsPublicas={nevoaUniformsRef} />
      )}
      <BordaDoMapa
        visivel={
          props.sim.current.olhar === 'imperio' &&
          !props.modoBloco &&
          !props.modoLinhaRef.current &&
          !props.modoConsagrarRef.current &&
          props.selectedIds.some((id) => props.sim.current.unidades.some((u) => u.id === id && u.lado === 'aliado' && u.hp > 0))
        }
      />
      <MundoSandboxCena
        state={props.sim.current}
        lagoas={props.sim.current.lagoas}
        recursos={props.sim.current.recursos}
        subsoloCentro={props.sim.current.subsoloCentro}
        modoBloco={props.modoBloco}
        visualAprimorado={visualPbr}
        texturasBlocos={texturasBlocos}
        sombrasAtivas={visualPbr && props.specQualidade.sombrasAtivas}
        campo={PARTIDA.relevo.visual ? chaoDaMalhaDoDesenho : undefined}
        voxeisGroupRef={voxeisGroupRef}
        blocosMapaGroupRef={blocosMapaGroupRef}
        obrasLivresGroupRef={obrasLivresGroupRef}
        ghostBloco={props.ghostBloco}
        ghostObra={props.ghostObra}
        previewLinha={props.previewLinha}
        bloqueiaCliqueObra={Boolean(props.modoBloco || props.modoLinhaRef.current || props.modoConsagrarRef.current)}
        onTocarObraInstanced={(obraId, pointerId, botao) => pointerdownDaObra(obraId, pointerId, botao)}
        onSelectObraInstanced={(obraId) => {
          if (props.modoBlocoRef.current || props.modoLinhaRef.current || props.modoConsagrarRef.current) return
          if (props.dragou.current || performance.now() - ultimoBoxSelectMs.current < 160) return
          const atual = props.sim.current
          const pecaInst = atual.obras.find((item) => item.id === obraId)
          if (pecaInst && pecaInst.hp > 0 && pecaInst.lado !== 'inimigo') {
            props.onObra(obraId)
            return
          }
          if (atual.semCorpo || atual.olhar === 'imperio') props.onObra(obraId)
        }}
        onPedirSubsolo={props.onPedirSubsolo}
      />
      {!visualPbr && (props.sim.current.semCorpo || props.sim.current.heroi.y >= -0.9) && (
        <mesh position={[0, -0.35, 20]} raycast={() => null}>
          <boxGeometry args={[8, 0.2, 42]} />
          <meshStandardMaterial color="#7d8ea3" />
        </mesh>
      )}
      <mesh
        ref={pedra}
        position={[PARTIDA.pedraX, (PARTIDA.pedraAltura + Y_SOLO_VISUAL) / 2, PARTIDA.pedraZ]}
        raycast={() => null}
      >
        <boxGeometry args={[PARTIDA.pedraMeio * 2, PARTIDA.pedraAltura - Y_SOLO_VISUAL, PARTIDA.pedraMeio * 2]} />
        <meshStandardMaterial color="#78716c" />
      </mesh>
      <group
        ref={avatar}
        onClick={(event) => {
          if (props.modoBlocoRef.current) return
          if (props.dragou.current || performance.now() - ultimoBoxSelectMs.current < 160) return
          if (props.sim.current.olhar !== 'imperio' || props.sim.current.semCorpo) return
          event.stopPropagation()
          props.onHeroi(event.nativeEvent.shiftKey)
        }}
      >
        {/* Pés/botas do herói cravados sobre o solo visual (-0.45 - 0.90 = -1.35 local) */}
        <mesh position={[0, -1.335, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={semRaycast}>
          <circleGeometry args={[0.48, 16]} />
          <meshBasicMaterial color="#090d16" transparent opacity={0.28} depthWrite={false} />
        </mesh>
        {PARTIDA.modelosEstilizados ? (
          <Heroi3DCena
            classe={heroiAtivoClasse}
            armaAtiva={armaValida(props.sim.current.armaAtiva ?? 'carabina')}
            modoBloco={Boolean(props.modoBloco)}
            sombrasAtivas={visualPbr && props.specQualidade.sombrasAtivas}
            emMovimentoRef={heroiAndandoRef}
            opacidadeRef={opacidadeHeroiRef}
          />
        ) : (
          <>
            <mesh position={[0, -1.16, 0]} raycast={raycastCondicional(Boolean(props.modoBloco))}>
              <boxGeometry args={[0.52, 0.38, 0.34]} />
              <meshStandardMaterial color="#1e293b" roughness={0.85} />
            </mesh>
            <mesh position={[0, -0.58, 0]} raycast={raycastCondicional(Boolean(props.modoBloco))}>
              <boxGeometry args={[0.7, 0.82, 0.48]} />
              <meshStandardMaterial color={corpoHeroiCor(heroiAtivoClasse)} roughness={0.65} />
            </mesh>
            <mesh position={[0, 0.06, 0]} raycast={raycastCondicional(Boolean(props.modoBloco))}>
              <sphereGeometry args={[0.26, 12, 12]} />
              <meshStandardMaterial color={detalheHeroiCor(heroiAtivoClasse)} roughness={0.5} />
            </mesh>
            {heroiAtivoClasse === 'tanque' && (
              <mesh position={[-0.45, -0.55, 0.14]} raycast={semRaycast}>
                <boxGeometry args={[0.14, 0.9, 0.56]} />
                <meshStandardMaterial color="#cbd5e1" metalness={0.65} roughness={0.35} />
              </mesh>
            )}
            {heroiAtivoClasse === 'construtor' && (
              <mesh position={[0.42, -0.45, 0.16]} raycast={semRaycast}>
                <boxGeometry args={[0.22, 0.24, 0.34]} />
                <meshStandardMaterial color="#fbbf24" metalness={0.5} roughness={0.35} />
              </mesh>
            )}
            {heroiAtivoClasse !== 'construtor' && PARTIDA.combate.arsenalAtivo && (() => {
              const arma3p = armaValida(props.sim.current.armaAtiva ?? 'carabina')
              const comp = arma3p === 'sniper' ? 1.02 : arma3p === 'escopeta' ? 0.64 : 0.74
              const raio = arma3p === 'escopeta' ? 0.052 : arma3p === 'sniper' ? 0.032 : 0.04
              const corArma = arma3p === 'sniper' ? '#0f172a' : arma3p === 'escopeta' ? '#78350f' : '#334155'
              return (
                <group position={[0.38, -0.52, 0.34]} raycast={semRaycast}>
                  <mesh position={[0, 0, comp * 0.35]} rotation={[Math.PI / 2, 0, 0]} raycast={semRaycast}>
                    <cylinderGeometry args={[raio, raio, comp, 6]} />
                    <meshStandardMaterial color={corArma} metalness={0.7} roughness={0.3} />
                  </mesh>
                  {arma3p === 'sniper' && (
                    <mesh position={[0, 0.075, 0.16]} rotation={[Math.PI / 2, 0, 0]} raycast={semRaycast}>
                      <cylinderGeometry args={[0.026, 0.026, 0.3, 6]} />
                      <meshStandardMaterial color="#38bdf8" emissive="#38bdf8" emissiveIntensity={0.6} />
                    </mesh>
                  )}
                </group>
              )
            })()}
          </>
        )}
        <mesh ref={flash} position={[0, -0.45, 0.95]} visible={false}>
          <boxGeometry args={[0.12, 0.12, 0.45]} />
          <meshStandardMaterial color="#facc15" emissive="#facc15" emissiveIntensity={1.4} />
        </mesh>
        {props.heroiEscolhido && props.sim.current.olhar === 'imperio' && !props.sim.current.semCorpo && (
          <mesh position={[0, -1.325, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={semRaycast}>
            <ringGeometry args={[0.55, 0.75, 20]} />
            <meshStandardMaterial color="#facc15" emissive="#facc15" emissiveIntensity={0.6} />
          </mesh>
        )}
      </group>
      {heroisSecundarios.map((hSec) => (
        <group
          key={`heroi-sec-${hSec.id}`}
          position={[hSec.x, 0.9 + hSec.y + desnivelDoAtor(PARTIDA.relevo.visual ? chaoDaMalhaDoDesenho : undefined, hSec.x, hSec.z, hSec.y), hSec.z]}
          rotation={[0, -hSec.yaw, 0]}
          onClick={(event) => {
            if (props.modoBlocoRef.current) return
            event.stopPropagation()
            props.onSelecionarHeroiSecundario(hSec.id)
          }}
        >
          {PARTIDA.modelosEstilizados ? (
            <Heroi3DCena
              classe={hSec.classe}
              armaAtiva="carabina"
              modoBloco={Boolean(props.modoBloco)}
              sombrasAtivas={visualPbr && props.specQualidade.sombrasAtivas}
              ehSecundario
            />
          ) : (
            <>
              <mesh position={[0, -1.16, 0]}>
                <boxGeometry args={[0.52, 0.38, 0.34]} />
                <meshStandardMaterial color="#1e293b" roughness={0.85} />
              </mesh>
              <mesh position={[0, -0.58, 0]}>
                <boxGeometry args={[0.7, 0.82, 0.48]} />
                <meshStandardMaterial color={corpoHeroiCor(hSec.classe)} roughness={0.6} />
              </mesh>
              <mesh position={[0, 0.06, 0]}>
                <sphereGeometry args={[0.26, 12, 12]} />
                <meshStandardMaterial color={detalheHeroiCor(hSec.classe)} roughness={0.45} />
              </mesh>
              {hSec.classe === 'tanque' && (
                <mesh position={[-0.45, -0.55, 0.14]} raycast={semRaycast}>
                  <boxGeometry args={[0.14, 0.9, 0.56]} />
                  <meshStandardMaterial color="#cbd5e1" metalness={0.65} roughness={0.35} />
                </mesh>
              )}
              {hSec.classe === 'construtor' && (
                <mesh position={[0.42, -0.45, 0.16]} raycast={semRaycast}>
                  <boxGeometry args={[0.22, 0.24, 0.34]} />
                  <meshStandardMaterial color="#fbbf24" metalness={0.5} roughness={0.35} />
                </mesh>
              )}
            </>
          )}
        </group>
      ))}
      {obraRallyVisivel?.rallyPoint && (
        <group position={[obraRallyVisivel.rallyPoint.x, -0.42 + desnivelDoChao(PARTIDA.relevo.visual ? chaoDaMalhaDoDesenho : undefined, obraRallyVisivel.rallyPoint.x, obraRallyVisivel.rallyPoint.z), obraRallyVisivel.rallyPoint.z]}>
          <mesh position={[0, 0.7, 0]} raycast={semRaycast}>
            <cylinderGeometry args={[0.05, 0.05, 1.4, 8]} />
            <meshStandardMaterial color="#f8fafc" />
          </mesh>
          <mesh position={[0.22, 1.25, 0]} raycast={semRaycast}>
            <boxGeometry args={[0.45, 0.28, 0.06]} />
            <meshStandardMaterial color="#22c55e" emissive="#22c55e" emissiveIntensity={0.4} />
          </mesh>
          <mesh position={[0, elevacaoDoAnel(PARTIDA.relevo.visual ? chaoDaMalhaDoDesenho : undefined), 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={semRaycast}>
            <ringGeometry args={[0.4, 0.56, 20]} />
            <meshBasicMaterial color="#22c55e" depthWrite={false} />
          </mesh>
        </group>
      )}
      {props.sim.current.unidades
        .filter((u) => u.lado === 'aliado' && u.hp > 0 && props.selectedIds.includes(u.id) && u.ordem?.tipo === 'patrulhar')
        .slice(0, 4)
        .map((u) => {
          if (u.ordem?.tipo !== 'patrulhar') return null
          const { ax, az, bx, bz } = u.ordem
          const mx = (ax + bx) / 2
          const mz = (az + bz) / 2
          const comp = Math.max(0.2, Math.hypot(bx - ax, bz - az))
          const ang = Math.atan2(bx - ax, bz - az)
          // o campo UMA vez: a MESMA condição do chão (chave ligada E campo pronto). Sem campo a linha é UMA caixa, a de hoje (I1); com campo é a fileira de segmentos, cada um no desnível do SEU ponto
          const campoDaPatrulha = PARTIDA.relevo.visual ? chaoDaMalhaDoDesenho : undefined
          return (
            <group key={`patrulha-${u.id}`}>
              <mesh position={[ax, -0.42 + desnivelDoChao(campoDaPatrulha, ax, az) + elevacaoDoAnel(campoDaPatrulha), az]} rotation={[-Math.PI / 2, 0, 0]} raycast={semRaycast}>
                <ringGeometry args={[0.3, 0.44, 16]} />
                <meshBasicMaterial color="#38bdf8" depthWrite={false} />
              </mesh>
              <mesh position={[bx, -0.42 + desnivelDoChao(campoDaPatrulha, bx, bz) + elevacaoDoAnel(campoDaPatrulha), bz]} rotation={[-Math.PI / 2, 0, 0]} raycast={semRaycast}>
                <ringGeometry args={[0.3, 0.44, 16]} />
                <meshBasicMaterial color="#facc15" depthWrite={false} />
              </mesh>
              {campoDaPatrulha ? (
                segmentosDaPatrulha(ax, az, bx, bz).map((s, k) => {
                  // cada segmento é INCLINADO pelo chão das suas DUAS pontas (medido: horizontais, 59 % tinham uma ponta enterrada e a linha ficava com lacunas na foto 30); 'YXZ' é a ordem de Euler que põe as pontas no lugar
                  const inclinado = inclinarSegmento(s, (x, z) => desnivelDoChao(campoDaPatrulha, x, z))
                  return (
                    <mesh key={k} position={[s.x, -0.41 + inclinado.y + elevacaoDaLinha(campoDaPatrulha), s.z]} rotation={[inclinado.inclinacao, s.ang, 0, 'YXZ']} raycast={semRaycast}>
                      <boxGeometry args={[0.09, 0.03, inclinado.comprimento]} />
                      <meshBasicMaterial color="#38bdf8" transparent opacity={0.6} depthWrite={false} />
                    </mesh>
                  )
                })
              ) : (
                <mesh position={[mx, -0.41, mz]} rotation={[0, ang, 0]} raycast={semRaycast}>
                  <boxGeometry args={[0.09, 0.03, comp]} />
                  <meshBasicMaterial color="#38bdf8" transparent opacity={0.6} depthWrite={false} />
                </mesh>
              )}
            </group>
          )
        })}
      {props.sim.current.obras.map((obra) => {
        const atualCena = props.sim.current
        const ruina = obra.hp <= 0
        const lembrada = chaoRevelado(atualCena, obra.x, obra.z)
        const visivel =
          obra.lado === 'inimigo'
            ? ruina
              ? lembrada
              : cobertoAgora(atualCena, obra.x, obra.z)
            : ruina
              ? lembrada
              : true
        return (
          <ObraArquiteturaMesh
            key={obra.id}
            obra={obra}
            visivel={visivel}
            modoBloco={Boolean(props.modoBloco || props.modoLinhaRef.current || props.modoConsagrarRef.current)}
            sombrasAtivas={visualPbr && props.specQualidade.sombrasAtivas}
            campo={PARTIDA.relevo.visual ? chaoDaMalhaDoDesenho : undefined}
            lagoas={props.sim.current.lagoas}
            onPointerDown={(event) => {
              // Esta malha roda antes do `pointerdown` do container, que atiraria (medido: R3F vem antes).
              if (pointerdownDaObra(obra.id, event.pointerId, event.nativeEvent.button)) event.stopPropagation()
            }}
            onPointerUp={(event) => {
              if (props.modoBlocoRef.current || props.modoLinhaRef.current || props.modoConsagrarRef.current || event.nativeEvent.button !== 2) return
              const atual = props.sim.current
              const peca = atual.obras.find((item) => item.id === obra.id)
              if (!peca || peca.hp <= 0 || peca.lado !== 'inimigo' || !cobertoAgora(atual, peca.x, peca.z)) return
              event.stopPropagation()
              if (atual.semCorpo || atual.olhar === 'imperio') props.onObra(obra.id)
            }}
            onClick={(event) => {
              if (props.modoBlocoRef.current || props.modoLinhaRef.current || props.modoConsagrarRef.current) return
              if (props.dragou.current || performance.now() - ultimoBoxSelectMs.current < 160) return
              const atual = props.sim.current
              const peca = atual.obras.find((item) => item.id === obra.id)
              if (!peca || peca.hp <= 0 || (peca.lado === 'inimigo' && !cobertoAgora(atual, peca.x, peca.z))) return
              event.stopPropagation()
              if (peca.lado !== 'inimigo' || atual.semCorpo || atual.olhar === 'imperio') props.onObra(obra.id)
            }}
          />
        )
      })}
      <TropasCena
        sim={props.sim}
        unidades={props.sim.current.unidades}
        selectedIds={props.selectedIds}
        unidadesRef={unidades}
        campoRef={ultimoChaoDaMalha}
        corposRef={corpos}
        modoBloco={props.modoBloco}
        modoBlocoRef={props.modoBlocoRef}
        sombrasAtivas={visualPbr && props.specQualidade.sombrasAtivas}
        deveIgnorarClique={() => props.dragou.current || performance.now() - ultimoBoxSelectMs.current < 160}
        haloAtivo={
          !props.modoLinhaRef.current &&
          !props.modoConsagrarRef.current &&
          (props.selectedIds.some((id) => props.sim.current.unidades.some((u) => u.id === id && u.lado === 'aliado' && u.hp > 0)) ||
            (props.heroiEscolhido && !props.sim.current.semCorpo))
        }
        onUnit={props.onUnit}
      />
      <CriaturasSelvagensCena
        sim={props.sim}
        unidades={props.sim.current.unidades}
        campoRef={ultimoChaoDaMalha}
        sombrasAtivas={visualPbr && props.specQualidade.sombrasAtivas}
        modoBloco={Boolean(props.modoBloco)}
        onUnit={props.onUnit}
      />
      <ProjeteisCena
        sim={props.sim}
        campoRef={ultimoChaoDaMalha}
        qualidade={props.specQualidade.efetiva}
        onNovosEventos={props.onNovosEventosCombate}
      />
      <ParticulasCombateCena
        sim={props.sim}
        campoRef={ultimoChaoDaMalha}
        qualidade={props.specQualidade.efetiva}
      />
      <DecaisCombateCena
        sim={props.sim}
        campoRef={ultimoChaoDaMalha}
        qualidade={props.specQualidade.efetiva}
      />
      <BarrasVidaCena
        sim={props.sim}
        selectedIds={props.selectedIds}
        campoRef={ultimoChaoDaMalha}
      />
      <ArmaHeroiCena sim={props.sim} adsAtivoRef={props.adsAtivoRef} />
      <AlvosDistantesCena
        atlasRef={props.atlas}
        ativoRef={props.sniperCorredorAtivoRef}
        corredorRef={props.corredorSniperRef}
      />
      {pisos.map((piso) => (
        <group key={piso.nome} position={[piso.x, 0, piso.z]}>
          <mesh position={[0, Y_SOLO_VISUAL / 2, 0]} raycast={() => null}>
            <cylinderGeometry args={[0.74, 0.82, -Y_SOLO_VISUAL, 12]} />
            <meshStandardMaterial color="#64748b" roughness={0.9} />
          </mesh>
          <mesh position={[0, 0.05, 0]} raycast={() => null}>
            <cylinderGeometry args={[0.7, 0.7, 0.12, 12]} />
            <meshStandardMaterial color="#f8fafc" />
          </mesh>
        </group>
      ))}
      <instancedMesh
        ref={penumbra}
        args={[undefined, undefined, CELULAS_DO_DISCO.length]}
        frustumCulled={false}
        raycast={() => null}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshLambertMaterial color="#0b1220" transparent opacity={0.48} depthWrite={false} />
      </instancedMesh>
      <instancedMesh
        ref={nuvem}
        args={[undefined, undefined, CELULAS_DO_DISCO.length]}
        frustumCulled={false}
        raycast={() => null}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshLambertMaterial ref={nuvemMatRef} color="#d5e2ea" transparent opacity={0.86} depthWrite />
      </instancedMesh>
    </>
  )
}

export const IlhaRua: React.FC = () => {
  const atlasRef = useRef(criarAtlas())
  const sim = useRef(estadoCena(atlasRef.current))
  const camadaMini = useRef<HTMLDivElement>(null)
  const miniEscala = useRef(168 / (PARTIDA.ladoMapa * 5))
  const quadro = useRef('')
  const [mapaTick, setMapaTick] = useState(0)
  const [estadoQualidade, setEstadoQualidade] = useState<EstadoQualidadeGrafica>(() =>
    criarEstadoQualidade(carregarPresetQualidadeSalvo()),
  )
  const estadoQualidadeRef = useRef<EstadoQualidadeGrafica>(estadoQualidade)
  estadoQualidadeRef.current = estadoQualidade
  const specQualidade = useMemo(() => specDeQualidade(estadoQualidade), [estadoQualidade])
  const selecionarQualidade = (preset: QualidadeGraficaPreset) => {
    salvarPresetQualidade(preset)
    const prox = definirPresetQualidade(estadoQualidadeRef.current, preset)
    estadoQualidadeRef.current = prox
    setEstadoQualidade(prox)
  }
  const timeScale = useRef(1)
  const memoriaRestaurada = useRef(false)
  const assinaturasVistasRef = useRef<Set<string>>(new Set())
  const arquetiposRecentesRef = useRef<string[]>([])
  // Caderno de estudo (E2 + Fases Q2–Q4): `repoEstudoRef` persiste em IndexedDB (com fallback em memória) os 4 eventos
  // pedagógicos e mantém compatibilidade não destrutiva com `cadernoDeEstudo` v1. `contaAtivaRef` evita closures velhos no `onHud`.
  const cadernoRef = useRef<Caderno | null>(null)
  const repoEstudoRef = useRef<RepositorioEstudo | null>(null)
  const eventoQueueRef = useRef<Promise<void>>(Promise.resolve())
  const modalOpen = useRef(false)
  const reqContaIdRef = useRef(0)
  const keys = useRef<Controle>({ forward: false, back: false, strafe: 0, girarEsq: false, girarDir: false })
  const lookDrag = useRef<{ x: number; y: number } | null>(null)
  const lookPonteiro = useRef<number | null>(null)
  const imperioOrbitDrag = useRef<{
    pointerId: number
    button: number
    x0: number
    y0: number
    lastX: number
    arrastou: boolean
  } | null>(null)
  const rotacaoBotaoRef = useRef<-1 | 0 | 1>(0)
  const rotacaoHoldInicioRef = useRef(0)
  const cursorBordaRef = useRef<CursorBordaEntrada | null>(null)
  const [bussolaImperio, setBussolaImperio] = useState(() => compassLetter(yawDaBussolaNoImperio(0)))
  const stickPonteiro = useRef<number | null>(null)
  const stickOrigem = useRef<{ x: number; y: number } | null>(null)
  const stickEl = useRef<HTMLDivElement>(null)
  const knobEl = useRef<HTMLSpanElement>(null)
  const segurandoTiro = useRef(false)
  const tiroPonteiro = useRef<number | null>(null)
  const [celular, setCelular] = useState(() => window.matchMedia('(pointer: coarse)').matches)
  const cam = useRef<CameraImperioState>({ x: 0, z: 18, yaw: 0 })
  const tool = useRef<PecaId | null>(null)
  const moverObraIdRef = useRef<number | null>(null)
  const rallyObraIdRef = useRef<number | null>(null)
  const dragou = useRef(false)
  const evoluirId = useRef<number | null>(null)
  const obraBlocoAlvoIdRef = useRef<number | null>(null)
  const ponteiroDaObraRef = useRef<number | null>(null)
  const [painelObraId, setPainelObraId] = useState<number | null>(null)
  const [confirmarVendaId, setConfirmarVendaId] = useState<number | null>(null)
  const painelObraRef = useRef<number | null>(null)
  const evoluirPainelRef = useRef<() => void>(() => { })
  const [heroiEscolhido, setHeroiEscolhido] = useState(false)
  const heroiEscolhidoRef = useRef(false)
  heroiEscolhidoRef.current = heroiEscolhido
  const [modoConstruirAberto, setModoConstruirAberto] = useState(false)
  const [modoOrdemCursor, setModoOrdemCursor] = useState<'attackMove' | 'patrulhar_b' | null>(null)
  const modoOrdemCursorRef = useRef<'attackMove' | 'patrulhar_b' | null>(null)
  modoOrdemCursorRef.current = modoOrdemCursor
  const [gruposControle, setGruposControle] = useState<GruposDeControle>({})
  const gruposControleRef = useRef<GruposDeControle>({})
  gruposControleRef.current = gruposControle
  const projetarNdcRef = useRef<(x: number, z: number) => { x: number; y: number; z: number } | null>(() => null)
  const ultimoCliqueUnidadeRef = useRef<{ id: number; tempoMs: number } | null>(null)
  const [caixa, setCaixa] = useState<{ x: number; y: number; x2: number; y2: number } | null>(null)
  const selected = useRef<number[]>([])
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const [modoMoverTouch, setModoMoverTouch] = useState(false)
  const modoMoverTouchRef = useRef(false)
  modoMoverTouchRef.current = modoMoverTouch
  const [hud, setHud] = useState(sim.current)
  const [telaEstudo, setTelaEstudo] = useState<TelaEstudo>('jogo')
  const telaEstudoRef = useRef<TelaEstudo>('jogo')
  telaEstudoRef.current = telaEstudo
  const [tier, setTier] = useState<GrauConta>(1)
  const tierRef = useRef<GrauConta>(1)
  tierRef.current = tier
  const [contaAtiva, setContaAtiva] = useState<ContaAtiva | null>(null)
  const contaAtivaRef = useRef<ContaAtiva | null>(null)
  contaAtivaRef.current = contaAtiva
  const [carregandoConta, setCarregandoConta] = useState(false)
  const [erroCarregamentoConta, setErroCarregamentoConta] = useState(false)
  const [temaTreinoAtivo, setTemaTreinoAtivo] = useState<string | null>(null)
  const temaTreinoRef = useRef<string | null>(null)
  temaTreinoRef.current = temaTreinoAtivo
  const paramCustomInicialRef = useRef(lerParametrosCustomDaUrl())
  const [modoPersonalizado, setModoPersonalizado] = useState<boolean>(
    () => paramCustomInicialRef.current.modoPersonalizado,
  )
  const modoPersonalizadoRef = useRef(modoPersonalizado)
  modoPersonalizadoRef.current = modoPersonalizado
  const [filtroCustom, setFiltroCustom] = useState<FiltroQuestoes>(
    () => paramCustomInicialRef.current.filtro,
  )
  const [selecaoUrlCustom, setSelecaoUrlCustom] = useState<readonly string[]>(
    () => paramCustomInicialRef.current.selecaoIds,
  )
  const [registrosCustom, setRegistrosCustom] = useState<readonly RegistroBuscaQuestao[]>([])
  const registrosCustomRef = useRef(registrosCustom)
  registrosCustomRef.current = registrosCustom
  const [carregandoBuscaCustom, setCarregandoBuscaCustom] = useState(false)
  const carregandoBuscaCustomRef = useRef(carregandoBuscaCustom)
  carregandoBuscaCustomRef.current = carregandoBuscaCustom
  const [buscaTextualIndisponivelCustom, setBuscaTextualIndisponivelCustom] = useState(false)
  const reqBuscaCustomIdRef = useRef(0)
  const aguardandoAutoSelecaoCustomRef = useRef(false)
  const autoAbriuUrlRef = useRef(false)
  const contagemResolucoesNaPartidaRef = useRef<Map<string, number>>(new Map())
  const [contagemResolucoesSnapshot, setContagemResolucoesSnapshot] = useState<ReadonlyMap<string, number>>(
    () => new Map(),
  )
  const [estadoEstudo, setEstadoEstudo] = useState<EstadoEstudoLocal>(() => estadoEstudoVazio())
  const estadoEstudoRef = useRef(estadoEstudo)
  estadoEstudoRef.current = estadoEstudo
  const [statusCaderno, setStatusCaderno] = useState('')
  const openContaRef = useRef<
    (
      nextTier: GrauConta,
      opcoes?: {
        readonly temaPreferido?: string | null
        readonly forcarNova?: boolean
        readonly registrarAbandono?: boolean
        readonly desativarPersonalizado?: boolean
      },
    ) => void
  >(() => { })
  const ativarTelaEstudoRef = useRef<(proxima: TelaEstudo) => void>(() => { })
  const alternarCadernoRef = useRef<() => void>(() => { })
  const diagnostico = useMemo(() => gerarDiagnosticoEstudo(estadoEstudo), [estadoEstudo])
  const [power, setPower] = useState('')
  const [ferramenta, setFerramenta] = useState('')
  const [intencao, setIntencao] = useState<IconeId | null>(null)
  const intencaoRef = useRef<IconeId | null>(null)
  intencaoRef.current = intencao
  const confirmarRef = useRef<(acao: IconeId) => void>(() => { })
  const entradaPorTeclado = useRef(false)
  const confirmarSimRef = useRef<HTMLButtonElement | null>(null)
  const [menuMiniAberto, setMenuMiniAberto] = useState(true)
  const [painelBlocosAberto, setPainelBlocosAberto] = useState(false)
  const [modoBloco, setModoBloco] = useState<'adicionar' | 'remover' | null>(null)
  const modoBlocoRef = useRef<'adicionar' | 'remover' | null>(null)
  modoBlocoRef.current = modoBloco
  const [materialBloco, setMaterialBloco] = useState<BlocoMaterial>(PARTIDA.materialBlocoPadrao)
  const materialBlocoRef = useRef<BlocoMaterial>(PARTIDA.materialBlocoPadrao)
  materialBlocoRef.current = materialBloco
  const [modoLinhaBlocos, setModoLinhaBlocos] = useState(false)
  const modoLinhaRef = useRef(false)
  modoLinhaRef.current = modoLinhaBlocos
  const [alturaLinha, setAlturaLinha] = useState<1 | 2 | 3>(PARTIDA.alturaLinhaPadrao)
  const alturaLinhaRef = useRef<1 | 2 | 3>(PARTIDA.alturaLinhaPadrao)
  alturaLinhaRef.current = alturaLinha
  const [modoConsagrar, setModoConsagrar] = useState<PecaId | null>(null)
  const modoConsagrarRef = useRef<PecaId | null>(null)
  modoConsagrarRef.current = modoConsagrar
  const shellRef = useRef<HTMLDivElement>(null)
  const cursorNdcRef = useRef<{ x: number; y: number } | null>(null)
  const voxelAlvoRef = useRef<AlvoEdicaoUnificado | null>(null)
  const resolverAlvoSyncRef = useRef<() => AlvoEdicaoUnificado | null>(() => null)
  const resolverBlocoConsagrarSyncRef = useRef<() => { gx: number; gy: number; gz: number } | null>(() => null)
  const blocoPonteiro = useRef<{ pointerId: number; x0: number; y0: number; arrastou: boolean; button: number } | null>(null)
  const [ghostBloco, setGhostBloco] = useState<AlvoEdicaoUnificado | null>(null)
  const [ghostObra, setGhostObra] = useState<{ tipo: PecaId; x: number; z: number; valido: boolean } | null>(null)
  const [previewLinha, setPreviewLinha] = useState<{ plano: PlanoLinhaBlocos; temRecurso: boolean } | null>(null)
  const [miraAlvo, setMiraAlvo] = useState(false)
  const [miraDetalhada, setMiraDetalhada] = useState<ResultadoMiraAtlas>({
    estado: 'neutro',
    zona: null,
    distancia: null,
  })
  const [adsAtivo, setAdsAtivo] = useState(false)
  const adsAtivoRef = useRef(false)
  const [zoomIndice, setZoomIndice] = useState<0 | 1 | 2>(0)
  const zoomIndiceRef = useRef<0 | 1 | 2>(0)
  const [folegoPreso, setFolegoPreso] = useState(false)
  const folegoPresoRef = useRef(false)
  const [folegoRatio, setFolegoRatio] = useState(1)
  const folegoRatioRef = useRef(1)
  const fovAtualRef = useRef(FOV_BASE_GRAUS)
  const raioCameraRef = useRef<Raio3D | undefined>(undefined)
  const sniperCorredorAtivoRef = useRef(false)
  const [corredorSniper, setCorredorSniper] = useState<readonly AlvoCorredorSniper[]>([])
  const corredorSniperRef = useRef<readonly AlvoCorredorSniper[]>([])
  const [hitmarker, setHitmarker] = useState<{ tipo: 'normal' | 'critico'; seq: number } | null>(null)
  const hitmarkerTimerRef = useRef<number | null>(null)
  const [popupsDano, setPopupsDano] = useState<
    Array<{ id: number; texto: string; critico: boolean; dx: number; dy: number }>
  >([])
  const [feedCombate, setFeedCombate] = useState<ItemFeedCombate[]>([])
  const [bestiarioAberto, setBestiarioAberto] = useState(false)
  const bestiarioAbertoRef = useRef(false)
  bestiarioAbertoRef.current = bestiarioAberto
  const ladoOmbroRef = useRef<1 | -1>(1)
  const [ladoOmbroHud, setLadoOmbroHud] = useState<1 | -1>(1)
  const ultimaFaseDiaRef = useRef<FaseDiaNoite | null>(null)
  const acionarVarreduraRef = useRef<() => void>(() => {})
  const selecionarTodoExercitoRef = useRef<() => void>(() => {})
  const seqPopupRef = useRef(0)
  const alterarAdsRef = useRef<(ativo: boolean, zoom?: 0 | 1 | 2) => void>(() => {})
  const selecionarArmaRef = useRef<(arma: TipoArma) => void>(() => {})
  const [ressurreicaoMinimizada, setRessurreicaoMinimizada] = useState(false)
  const [modoRessurreicaoConta, setModoRessurreicaoConta] = useState(false)
  const modoRessurreicaoContaRef = useRef(false)
  modoRessurreicaoContaRef.current = modoRessurreicaoConta
  const mapaInteracao = useRef('0,0')
  const [pingAtaque, setPingAtaque] = useState<{
    mapaI: number
    mapaJ: number
    x: number
    z: number
    expiraEm: number
  } | null>(null)
  const pingAtaqueRef = useRef(pingAtaque)
  pingAtaqueRef.current = pingAtaque
  const hpFichaAnteriorRef = useRef<Map<string, number>>(new Map())
  const ultimoPingSomMsRef = useRef(0)

  const irParaPingAtaque = () => {
    const p = pingAtaqueRef.current
    if (!p || Date.now() >= p.expiraEm) {
      setPower('Nenhum alerta de ataque ativo no momento')
      return
    }
    if (sim.current.posse) {
      sim.current = sairDaPosse(sim.current, 'imperio')
      atlasRef.current = escreverCena(atlasRef.current, sim.current)
    }
    limparInteracao(true)
    atlasRef.current = abrirMapa(atlasRef.current, p.mapaI, p.mapaJ)
    sim.current = definirOlhar(estadoCena(atlasRef.current), 'imperio')
    atlasRef.current = escreverCena(atlasRef.current, sim.current)
    cam.current = { ...cam.current, x: p.x, z: p.z }
    setHud(sim.current)
    setPower(`Focado no ataque em (${p.mapaI}, ${p.mapaJ})!`)
  }
  const irParaPingAtaqueRef = useRef(irParaPingAtaque)
  irParaPingAtaqueRef.current = irParaPingAtaque

  useEffect(() => {
    const timer = window.setInterval(() => {
      const agora = Date.now()
      const fichas = atlasRef.current.fichas
      let atacado: { i: number; j: number; x: number; z: number } | null = null
      for (const ficha of fichas) {
        const chave = `${ficha.i},${ficha.j}`
        const anterior = hpFichaAnteriorRef.current.get(chave)
        hpFichaAnteriorRef.current.set(chave, ficha.hpNosso)
        if (anterior !== undefined && ficha.hpNosso < anterior - 0.1) {
          const obraFerida = ficha.state.obras.find((o) => o.lado === 'nosso' && o.hp > 0 && o.hp < o.maxHp)
          const tropaAliada = ficha.state.unidades.find((u) => u.lado === 'aliado' && u.hp > 0)
          atacado = {
            i: ficha.i,
            j: ficha.j,
            x: obraFerida?.x ?? tropaAliada?.x ?? 0,
            z: obraFerida?.z ?? tropaAliada?.z ?? 0,
          }
        }
      }
      if (atacado) {
        setPingAtaque({ mapaI: atacado.i, mapaJ: atacado.j, x: atacado.x, z: atacado.z, expiraEm: agora + 6500 })
        if (agora - ultimoPingSomMsRef.current >= 2500) {
          ultimoPingSomMsRef.current = agora
          tocarBipAlertaAtaque()
        }
      } else if (pingAtaqueRef.current && agora >= pingAtaqueRef.current.expiraEm) {
        setPingAtaque(null)
      }
    }, 350)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!import.meta.env.DEV || typeof window === 'undefined') return
    const w = window as unknown as {
      __ILHA_BENCH__?: {
        spawnarTropas: (qtd: number, tipo?: TipoTropaAliada) => number
        simularPing: (mapaI?: number, mapaJ?: number) => void
        abrirCaderno: () => void
        /** Leva o herói e a cena a `(x, z)` do quadrado `(i, j)` (relevo F2: fotografar um quadrado FORTE sem andar minutos). Devolve onde o herói ficou DE VERDADE. */
        irPara: (i: number, j: number, x?: number, z?: number) => { i: number; j: number; x: number; z: number }
      }
    }
    w.__ILHA_BENCH__ = {
      spawnarTropas: (qtd: number, tipo: TipoTropaAliada = 'soldado') => {
        const atual = sim.current
        const novos = []
        let nextId = atual.nextId
        for (let k = 0; k < qtd; k += 1) {
          const ang = (k / Math.max(1, qtd)) * Math.PI * 2
          const r = 4 + (k % 3) * 1.5
          novos.push({
            id: nextId,
            lado: 'aliado' as const,
            papel: 'tropa' as const,
            tipoTropa: tipo,
            x: Math.cos(ang) * r,
            z: Math.sin(ang) * r,
            hp: 12,
            postura: 'vigia' as const,
            ordem: null,
            cooldown: 0,
            segmentos: [],
            alerta: false,
          })
          nextId += 1
        }
        const prox: PartidaState = {
          ...atual,
          nextId,
          unidades: [...atual.unidades, ...novos],
        }
        sim.current = prox
        atlasRef.current = escreverCena(atlasRef.current, prox)
        setHud(prox)
        return prox.unidades.filter((u) => u.hp > 0).length
      },
      simularPing: (mapaI = atlasRef.current.cenaI, mapaJ = atlasRef.current.cenaJ) => {
        setPingAtaque({ mapaI, mapaJ, x: 0, z: 0, expiraEm: Date.now() + 8000 })
        tocarBipAlertaAtaque()
      },
      abrirCaderno: () => {
        alternarCadernoRef.current()
      },
      irPara: (i: number, j: number, x = 0, z = 0) => {
        atlasRef.current = irParaMapa(atlasRef.current, i, j, x, z)
        sim.current = estadoCena(atlasRef.current)
        setHud(sim.current)
        const corpo = estadoCorpo(atlasRef.current)
        return { i: atlasRef.current.heroiI, j: atlasRef.current.heroiJ, x: corpo.heroi.x, z: corpo.heroi.z }
      },
    }
    return () => {
      delete w.__ILHA_BENCH__
    }
  }, [])

  const definirSelecao = (ids: number[]) => {
    const unicos = Array.from(new Set(ids))
    selected.current = unicos
    setSelectedIds(unicos)
  }

  const limparSelecao = () => {
    definirSelecao([])
    setHeroiEscolhido(false)
    setModoMoverTouch(false)
    evoluirId.current = null
    setFerramenta('')
  }

  const limparInteracao = (preservarMovimento = false) => {
    if (!preservarMovimento) {
      keys.current = { forward: false, back: false, strafe: 0, girarEsq: false, girarDir: false }
      lookDrag.current = null
      lookPonteiro.current = null
      imperioOrbitDrag.current = null
      rotacaoBotaoRef.current = 0
      rotacaoHoldInicioRef.current = 0
      cursorBordaRef.current = null
      stickPonteiro.current = null
      stickOrigem.current = null
      segurandoTiro.current = false
      tiroPonteiro.current = null
      blocoPonteiro.current = null
      adsAtivoRef.current = false
      setAdsAtivo(false)
      folegoPresoRef.current = false
      setFolegoPreso(false)
      sniperCorredorAtivoRef.current = false
      corredorSniperRef.current = []
      setCorredorSniper([])
      stickEl.current?.classList.remove('ativo')
      document.exitPointerLock?.()
    }
    definirSelecao([])
    setModoMoverTouch(false)
    evoluirId.current = null
    // A cena trocou: o painel e o id preso do editor de blocos eram de uma obra do quadrado anterior (A3).
    painelObraRef.current = null
    obraBlocoAlvoIdRef.current = null
    setPainelObraId(null)
    setConfirmarVendaId(null)
    tool.current = null
    moverObraIdRef.current = null
    rallyObraIdRef.current = null
    modoOrdemCursorRef.current = null
    setModoOrdemCursor(null)
    setModoConstruirAberto(false)
    dragou.current = false
    voxelAlvoRef.current = null
    setHeroiEscolhido(false)
    setCaixa(null)
    setFerramenta('')
    setIntencao(null)
    modoBlocoRef.current = null
    setModoBloco(null)
    modoLinhaRef.current = false
    setModoLinhaBlocos(false)
    modoConsagrarRef.current = null
    setModoConsagrar(null)
    setGhostBloco(null)
    setGhostObra(null)
    setPreviewLinha(null)
    ativarTelaEstudo('jogo')
  }

  const podeComandar = () => !estadoCorpo(atlasRef.current).derrota && (sim.current.semCorpo || sim.current.olhar === 'imperio')

  const executarModoOrdemCursor = (x: number, z: number) => {
    const modo = modoOrdemCursorRef.current
    if (!modo) return false
    modoOrdemCursorRef.current = null
    setModoOrdemCursor(null)
    setFerramenta('')
    let atual = sim.current
    if (modo === 'attackMove') {
      const destino = destinoDoClique(x, z)
      if (selected.current.length > 0) {
        atual = ordenar(atual, selected.current, { tipo: 'attackMove', x: destino.x, z: destino.z })
      }
      if (heroiEscolhidoRef.current && !atual.semCorpo) {
        atual = ordenarHeroi(atual, { tipo: 'attackMove', x, z })
      }
      publicar(atual)
      setPower('Marcha de ataque (Attack-Move) enviada!')
      return true
    }
    const primeiraSel = selected.current
      .map((id) => atual.unidades.find((u) => u.id === id && u.lado === 'aliado' && u.hp > 0))
      .find((u) => Boolean(u))
    let ax = primeiraSel ? primeiraSel.x : atual.heroi.x
    let az = primeiraSel ? primeiraSel.z : atual.heroi.z
    if (Math.hypot(x - ax, z - az) < 1.2) {
      ax = x - 6
      az = z
    }
    if (selected.current.length > 0) {
      atual = ordenar(atual, selected.current, { tipo: 'patrulhar', ax, az, bx: x, bz: z, indoPara: 'b' })
    }
    if (heroiEscolhidoRef.current && !atual.semCorpo) {
      atual = ordenarHeroi(atual, { tipo: 'patrulhar', ax, az, bx: x, bz: z, indoPara: 'b' })
    }
    publicar(atual)
    setPower('Patrulha A ↔ B iniciada!')
    return true
  }

  const executarOrdemChao = (x: number, z: number) => {
    if (executarModoOrdemCursor(x, z)) return
    let atual = sim.current
    if (heroiEscolhido && !atual.semCorpo) atual = ordenarHeroi(atual, { tipo: 'mover', x, z })
    // As TROPAS ganham o destino da faixa da borda (M5, escolha do usuário 23/11): um clique nos 3 m da beira do chão manda atravessar para o mapa vizinho. O herói NÃO: ele atravessa andando.
    if (selected.current.length > 0) {
      const destino = destinoDoClique(x, z)
      atual = ordenar(atual, selected.current, { tipo: 'mover', x: destino.x, z: destino.z })
    }
    publicar(atual)
  }

  const sincronizarHud = (next: PartidaState) => {
    setHud((previous) => {
      const mudou =
        previous.olhar !== next.olhar ||
        previous.semCorpo !== next.semCorpo ||
        (previous.posse?.unidadeId ?? null) !== (next.posse?.unidadeId ?? null) ||
        (previous.posse?.modo ?? null) !== (next.posse?.modo ?? null) ||
        previous.heroi.army !== next.heroi.army ||
        previous.heroi.classe !== next.heroi.classe ||
        previous.heroiAtivoId !== next.heroiAtivoId ||
        (previous.herois?.length ?? 1) !== (next.herois?.length ?? 1) ||
        Math.ceil(previous.heroi.invulneravelRestante ?? 0) !== Math.ceil(next.heroi.invulneravelRestante ?? 0) ||
        Boolean(previous.heroiCaido) !== Boolean(next.heroiCaido) ||
        previous.credito !== next.credito ||
        previous.derrota !== next.derrota ||
        previous.ruaPercorrida !== next.ruaPercorrida ||
        previous.versaoSolidos !== next.versaoSolidos ||
        previous.obras.length !== next.obras.length ||
        previous.heroi.classe !== next.heroi.classe ||
        previous.obras
          .map(
            (obra) =>
              `${obra.id}:${obra.lado}:${obra.hp}:${obra.nivel}:${Math.ceil((obra.construindoRestante ?? 0) * 2)}:${obra.construtoresAtivos ?? 0}:${Math.ceil(obra.relocacaoCooldown ?? 0)}:${obra.filaProducao?.length ?? 0}:${Math.ceil((obra.filaProducao?.[0]?.tempoRestanteSeg ?? 0) * 2)}:${obra.rallyPoint ? `${Math.round(obra.rallyPoint.x)},${Math.round(obra.rallyPoint.z)}` : ''}:${obra.lado === 'inimigo' ? (cobertoAgora(previous, obra.x, obra.z) ? 1 : 0) : 1}`,
          )
          .join() !==
        next.obras
          .map(
            (obra) =>
              `${obra.id}:${obra.lado}:${obra.hp}:${obra.nivel}:${Math.ceil((obra.construindoRestante ?? 0) * 2)}:${obra.construtoresAtivos ?? 0}:${Math.ceil(obra.relocacaoCooldown ?? 0)}:${obra.filaProducao?.length ?? 0}:${Math.ceil((obra.filaProducao?.[0]?.tempoRestanteSeg ?? 0) * 2)}:${obra.rallyPoint ? `${Math.round(obra.rallyPoint.x)},${Math.round(obra.rallyPoint.z)}` : ''}:${obra.lado === 'inimigo' ? (cobertoAgora(next, obra.x, obra.z) ? 1 : 0) : 1}`,
          )
          .join() ||
        previous.unidades.length !== next.unidades.length ||
        previous.unidades
          .map((unidade) => `${unidade.id}:${unidade.postura}:${unidade.ordem?.tipo ?? ''}:${unidade.hp}:${unidade.segmentos.join('.')}:${inimigoVisivel(previous, unidade) ? 1 : 0}:${unidade.rota?.semCaminho ? 1 : 0}`)
          .join() !==
        next.unidades
          .map((unidade) => `${unidade.id}:${unidade.postura}:${unidade.ordem?.tipo ?? ''}:${unidade.hp}:${unidade.segmentos.join('.')}:${inimigoVisivel(next, unidade) ? 1 : 0}:${unidade.rota?.semCaminho ? 1 : 0}`)
          .join() ||
        previous.lingotes !== next.lingotes ||
        previous.resto !== next.resto ||
        previous.madeira !== next.madeira ||
        previous.ouro !== next.ouro ||
        previous.bioma !== next.bioma ||
        previous.formacao !== next.formacao ||
        `${previous.upgradesEra?.forja ?? 0}:${previous.upgradesEra?.alvenaria ?? 0}:${previous.upgradesEra?.botas ?? 0}` !==
          `${next.upgradesEra?.forja ?? 0}:${next.upgradesEra?.alvenaria ?? 0}:${next.upgradesEra?.botas ?? 0}` ||
        previous.versaoRecursos !== next.versaoRecursos ||
        Math.round(previous.heroi.y * 10) !== Math.round(next.heroi.y * 10) ||
        previous.heroi.carregandoKg !== next.heroi.carregandoKg ||
        previous.altar?.resolvido !== next.altar?.resolvido ||
        previous.altar?.aviso !== next.altar?.aviso ||
        compassLetter(previous.heroi.yaw) !== compassLetter(next.heroi.yaw) ||
        Math.ceil(PARTIDA.ondaPeriodo - previous.ondaRelogio) !==
        Math.ceil(PARTIDA.ondaPeriodo - next.ondaRelogio) ||
        previous.versaoChao !== next.versaoChao
      return mudou ? next : previous
    })
  }

  const publicar = (next: PartidaState) => {
    sim.current = next
    atlasRef.current = escreverCena(atlasRef.current, next)
    sincronizarHud(next)
  }

  const alterarAds = (ativo: boolean, zoom?: 0 | 1 | 2) => {
    const proxZoom = zoom !== undefined ? zoom : zoomIndiceRef.current
    adsAtivoRef.current = ativo
    setAdsAtivo(ativo)
    zoomIndiceRef.current = proxZoom
    setZoomIndice(proxZoom)
    if (!ativo) {
      folegoPresoRef.current = false
      setFolegoPreso(false)
    }
    const prox = definirSniperAds(sim.current, ativo, proxZoom)
    if (prox !== sim.current) publicar(prox)
  }
  alterarAdsRef.current = alterarAds

  const selecionarArma = (arma: TipoArma) => {
    if (!PARTIDA.combate.arsenalAtivo) return
    if (!classePodeUsarArma(sim.current.heroi.classe, arma)) {
      setPower(`${SPEC_ARMA[arma].nomePt} é exclusiva do Herói Ataque (recrute no Núcleo)`)
      return
    }
    desbloquearAudioCombate()
    tocarSomTrocaArma()
    if (arma !== 'sniper' && adsAtivoRef.current) {
      adsAtivoRef.current = false
      setAdsAtivo(false)
      folegoPresoRef.current = false
      setFolegoPreso(false)
    }
    const prox = definirArmaAtiva(sim.current, arma)
    if (prox !== sim.current) publicar(prox)
    setPower(`Arma equipada: ${SPEC_ARMA[arma].nomePt}`)
  }
  selecionarArmaRef.current = selecionarArma

  const desativarModosMinecraft = () => {
    setPainelBlocosAberto(false)
    modoBlocoRef.current = null
    setModoBloco(null)
    voxelAlvoRef.current = null
    setGhostBloco(null)
    modoLinhaRef.current = false
    setModoLinhaBlocos(false)
    setPreviewLinha(null)
    modoConsagrarRef.current = null
    setModoConsagrar(null)
    setModoConstruirAberto(false)
  }

  const garantirConstrutorParaEdicao = (): boolean => {
    if (!PARTIDA.construcaoManual.ativo) return true
    const check = podeUsarModoMinecraft(sim.current)
    if (check.ok) return true
    if (!sim.current.semCorpo) {
      const construtor = listarHerois(sim.current).find(
        (h) => h.vivo && h.army > 0 && ehClasseConstrutor(h.classe),
      )
      if (construtor) {
        const prox = selecionarHeroiAtivo(sim.current, construtor.id)
        if (prox !== sim.current) {
          publicar(prox)
          setHeroiEscolhido(true)
          definirSelecao([])
          setPower('🔨 Alternado para Herói Construtor (único habilitado para construir e editar blocos)')
          return true
        }
      }
    }
    setPower(check.motivo ?? 'Precisa de um Herói Construtor vivo para construir e editar blocos')
    return false
  }

  const executarDisparoJogador = () => {
    const antes = sim.current
    if (antes.derrota || antes.olhar === 'imperio' || (antes.semCorpo && !antes.posse)) return
    desbloquearAudioCombate()
    const arma =
      PARTIDA.combate.arsenalAtivo && !antes.posse ? armaValida(antes.armaAtiva ?? 'carabina') : 'carabina'
    const atlasAntes = escreverCena(atlasRef.current, antes)
    const atlasDepois = atirarNoAtlas(atlasAntes, {
      raioCamera: raioCameraRef.current,
      adsAtivo: adsAtivoRef.current,
      precisaoAnatomica: true,
    })
    if (atlasDepois === atlasAntes) return
    atlasRef.current = atlasDepois
    let cenaNova = estadoCena(atlasDepois)
    if (cenaNova.heroi.shootCooldown > antes.heroi.shootCooldown && !antes.posse) {
      const recuo = SPEC_ARMA[arma].recuoPitchRad
      if (recuo > 0) {
        cenaNova = mira(cenaNova, 0, recuo)
        atlasRef.current = escreverCena(atlasRef.current, cenaNova)
      }
    }
    sim.current = cenaNova
    sincronizarHud(cenaNova)
  }

  const processarNovosEventosCombate = (eventos: readonly EventoCombate[]) => {
    if (eventos.length === 0) return
    const agoraMs = Date.now()
    let tipoHit: 'normal' | 'critico' | null = null
    const novosPopups: Array<{ id: number; texto: string; critico: boolean; dx: number; dy: number }> = []
    const novosFeed: ItemFeedCombate[] = []

    for (const ev of eventos) {
      const ehTiroJogador =
        ev.lado === 'aliado' &&
        (ev.tipo === 'tiro_carabina' || ev.tipo === 'tiro_escopeta' || ev.tipo === 'tiro_sniper')
      if (ehTiroJogador && ev.acertou && ev.dano > 0) {
        if (ev.critico) tipoHit = 'critico'
        else if (tipoHit !== 'critico') tipoHit = 'normal'
        seqPopupRef.current += 1
        const seq = seqPopupRef.current
        const danoInt = Math.max(1, Math.round(ev.dano))
        const texto = ev.critico
          ? ev.zona === 'obra_critico'
            ? `${danoInt} 2× PONTO FRACO!`
            : `${danoInt} CABEÇA 5×!`
          : `${danoInt}`
        novosPopups.push({
          id: seq,
          texto,
          critico: ev.critico,
          dx: ((seq * 19) % 36) - 18,
          dy: ((seq * 13) % 16) - 8,
        })
      }
      if (ev.abateu || (ev.critico && ev.lado === 'aliado')) {
        const atacante = ev.rotuloAtacante ?? (ev.lado === 'aliado' ? 'Aliado' : 'Inimigo')
        const alvo = ev.rotuloAlvo ?? (ev.lado === 'aliado' ? 'Inimigo' : 'Aliado')
        const tag = ev.critico
          ? ev.mapaDestino
            ? `CABEÇA 5× · ${Math.round(ev.distanciaMetros)}m`
            : 'CABEÇA 5×'
          : ev.abateu
            ? 'ABATEU'
            : ''
        const texto = ev.abateu
          ? `${atacante} ▸ ${alvo}${ev.critico ? ` (${tag})` : ''}`
          : `${atacante} ✦ ${alvo} (${tag})`
        novosFeed.push({
          id: ev.seq,
          texto,
          critico: ev.critico,
          aliado: ev.lado === 'aliado',
          criadoEmMs: agoraMs,
          spriteAlvo: spritePorRotulo(alvo),
        })
      }
    }

    if (tipoHit) {
      setHitmarker({ tipo: tipoHit, seq: Date.now() })
      if (hitmarkerTimerRef.current !== null) window.clearTimeout(hitmarkerTimerRef.current)
      hitmarkerTimerRef.current = window.setTimeout(() => {
        setHitmarker(null)
        hitmarkerTimerRef.current = null
      }, tipoHit === 'critico' ? 230 : 140)
    }

    if (novosPopups.length > 0) {
      setPopupsDano((ant) => [...ant, ...novosPopups].slice(-6))
      const idsRemover = new Set(novosPopups.map((p) => p.id))
      window.setTimeout(() => {
        setPopupsDano((ant) => ant.filter((p) => !idsRemover.has(p.id)))
      }, 720)
    }

    if (novosFeed.length > 0) {
      setFeedCombate((ant) => {
        const ativos = ant.filter((item) => agoraMs - item.criadoEmMs < 4200)
        return [...ativos, ...novosFeed].slice(-4)
      })
      window.setTimeout(() => {
        const t = Date.now()
        setFeedCombate((ant) => ant.filter((item) => t - item.criadoEmMs < 4200))
      }, 4300)
    }
  }

  const aplicarEdicaoVoxel = () => {
    if (!sim.current.semCorpo && sim.current.heroi.y < -0.9) {
      setPower('Volte à superfície para editar blocos')
      return
    }
    if (modoConsagrarRef.current) {
      const tipo = modoConsagrarRef.current
      const bloco = resolverBlocoConsagrarSyncRef.current()
      if (!bloco) {
        setPower('Clique em um bloco aliado livre para consagrar')
        return
      }
      const check = podeConsagrarEm(sim.current, bloco.gx, bloco.gy, bloco.gz, tipo)
      if (!check.ok) {
        setPower(check.motivo ?? 'Estrutura ainda não atende os requisitos')
        return
      }
      publicar(consagrarEstruturaManual(sim.current, bloco.gx, bloco.gy, bloco.gz, tipo))
      modoConsagrarRef.current = null
      setModoConsagrar(null)
      setFerramenta('')
      setPower(`Estrutura consagrada como ${META_INTENCOES[tipo].titulo}!`)
      return
    }
    const alvo =
      sim.current.semCorpo || sim.current.olhar === 'imperio'
        ? resolverAlvoSyncRef.current()
        : (voxelAlvoRef.current ?? resolverAlvoSyncRef.current())
    setGhostBloco(alvo)
    if (!alvo) {
      setPower(modoBlocoRef.current === 'remover' ? 'Mire em um bloco seu para remover' : 'Mire no chão ou em um bloco até 7 m')
      return
    }
    if (!alvo.valido) {
      setPower(mensagemMotivoBloco(alvo.motivo, alvo.tipo === 'nv5' ? 'madeira' : alvo.material))
      return
    }
    if (alvo.tipo === 'nv5') {
      publicar(editarBlocoObra(sim.current, alvo.obraId, alvo.bx, alvo.by, alvo.bz, alvo.acao))
      return
    }
    if (alvo.tipo === 'mundo') {
      publicar(editarBlocoMundo(sim.current, alvo.gx, alvo.gy, alvo.gz, alvo.acao, alvo.material))
      return
    }
    publicar(editarBlocoObraLivre(sim.current, alvo.obraId, alvo.gx, alvo.gy, alvo.gz, alvo.acao, alvo.material))
  }

  const irParaOlhar = (olhar: Olhar) => {
    if (olhar !== 'imperio' && atlasRef.current.ressurreicao?.aguardando) {
      setPower('Herói tombado: escolha um Núcleo para renascer')
      return
    }
    if (olhar === 'imperio') {
      document.exitPointerLock?.()
      if (adsAtivoRef.current) alterarAds(false)
      publicar(sim.current.posse ? sairDaPosse(sim.current, 'imperio') : definirOlhar(sim.current, 'imperio'))
      return
    }
    tool.current = null
    moverObraIdRef.current = null
    setConfirmarVendaId(null)
    setGhostObra(null)
    modoLinhaRef.current = false
    setModoLinhaBlocos(false)
    setPreviewLinha(null)
    modoConsagrarRef.current = null
    setModoConsagrar(null)
    setModoMoverTouch(false)
    if (!modoBlocoRef.current) setFerramenta('')
    const idTropaUnica =
      selected.current.length === 1
        ? selected.current[0]
        : sim.current.posse
          ? sim.current.posse.unidadeId
          : null
    if (idTropaUnica !== null) {
      const possuida = entrarEmPosseTropa(sim.current, idTropaUnica, olhar)
      if (possuida !== sim.current) {
        publicar(possuida)
        const un = possuida.unidades.find((u) => u.id === idTropaUnica)
        if (un) setPower(`Possuindo ${tituloUnidadePossuida(un)} (H retorna ao Herói)`)
        return
      }
    }
    if (sim.current.semCorpo) {
      setPower('Selecione uma tropa aliada para possuir ou retorne ao mapa do Herói (H)')
      return
    }
    publicar(definirOlhar(sim.current, olhar))
  }
  const irParaOlharRef = useRef(irParaOlhar)
  irParaOlharRef.current = irParaOlhar

  const aplicarEdicaoVoxelRef = useRef(aplicarEdicaoVoxel)
  aplicarEdicaoVoxelRef.current = aplicarEdicaoVoxel

  useEffect(() => {
    // O jogador chegou no controle focado pelo teclado (Tab) ou por clique? `:focus-visible` não diz:
    // o Chrome o liga na primeira tecla depois do clique. Quem guarda a origem é este ref.
    const registrarPonteiro = () => {
      entradaPorTeclado.current = proximaEntradaPorTeclado({ tipo: 'ponteiro' }, entradaPorTeclado.current)
    }
    window.addEventListener('pointerdown', registrarPonteiro, true)
    const down = (event: KeyboardEvent) => {
      entradaPorTeclado.current = proximaEntradaPorTeclado({ tipo: 'tecla', code: event.code }, entradaPorTeclado.current)
      const acaoEstudo = acaoDeAtalhoEstudo({
        code: event.code,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey,
        repeat: event.repeat,
        tela: telaEstudoRef.current,
        alvo: alvoDoTeclado(event.target),
      })
      if (acaoEstudo === 'alternar_conta') {
        event.preventDefault()
        const emRess = Boolean(atlasRef.current.ressurreicao?.aguardando)
        if (telaEstudoRef.current === 'conta') {
          ativarTelaEstudoRef.current('jogo')
        } else if ((!emRess && sim.current.semCorpo) || estadoCorpo(atlasRef.current).derrota) {
          return
        } else if (emRess) {
          openContaRef.current(tierRef.current, { forcarNova: true, registrarAbandono: false })
        } else if (contaAtivaRef.current && !contaAtivaRef.current.resolvida) {
          ativarTelaEstudoRef.current('conta')
        } else {
          openContaRef.current(tierRef.current, { forcarNova: true })
        }
        return
      }
      if (acaoEstudo === 'alternar_caderno') {
        event.preventDefault()
        alternarCadernoRef.current()
        return
      }
      if (acaoEstudo === 'voltar_jogo') {
        event.preventDefault()
        ativarTelaEstudoRef.current('jogo')
        return
      }
      if (modalOpen.current) return
      // O Esc é do jogo, EXCETO com o foco num campo de texto ou num controle que trata o próprio Esc (selo de vida: ele fecha a PRÓPRIA legenda).
      // Este handler é de CAPTURA na window e roda antes do onKeyDown do React: sem esta consulta o card/painel fechava por baixo da legenda.
      if (event.code === 'Escape' && jogoTomaEscape(alvoDoTeclado(event.target))) {
        if (bestiarioAbertoRef.current) {
          setBestiarioAberto(false)
          return
        }
        if (adsAtivoRef.current) {
          alterarAdsRef.current(false)
          return
        }
        // O card de confirmação fica NA FRENTE do painel (z-index 12 contra 10): o Esc fecha o que está por cima
        // primeiro, e o painel de trás espera o próximo Esc (OBS-F2-2). Com card aberto o painel não é tocado aqui;
        // o card cai nos ramos de baixo, que já o fecham junto com a ferramenta/fantasma, como sempre fizeram.
        if (
          painelObraRef.current !== null &&
          intencaoRef.current === null &&
          !modoBlocoRef.current &&
          !modoLinhaRef.current &&
          !modoConsagrarRef.current
        ) {
          painelObraRef.current = null
          obraBlocoAlvoIdRef.current = null
          setPainelObraId(null)
          setConfirmarVendaId(null)
          return
        }
        // Card na frente de um modo de edição (bloco, linha, consagrar): o 1º Esc fecha SÓ o card. O modo fica atrás e
        // espera o próximo Esc. Sem isto o Esc fechava o modo escondido e o jogador via um Esc que não fez nada
        // (OBS-F2-2b, medido: card + painel + modoBloco => 1º Esc sem efeito visível, 2º fecha o card, 3º o painel).
        // Não vira um `return` solto para todo card: o ramo da ferramenta, mais abaixo, fecha card + fantasma juntos.
        if (intencaoRef.current !== null && (modoBlocoRef.current || modoLinhaRef.current || modoConsagrarRef.current)) {
          setIntencao(null)
          return
        }
        if (modoBlocoRef.current || modoLinhaRef.current || modoConsagrarRef.current) {
          modoBlocoRef.current = null
          modoLinhaRef.current = false
          modoConsagrarRef.current = null
          voxelAlvoRef.current = null
          setModoBloco(null)
          setModoLinhaBlocos(false)
          setModoConsagrar(null)
          setGhostBloco(null)
          setPreviewLinha(null)
          setFerramenta('')
          return
        }
        if (moverObraIdRef.current !== null) {
          moverObraIdRef.current = null
          setGhostObra(null)
          setIntencao(null)
          setFerramenta('')
          return
        }
        if (rallyObraIdRef.current !== null) {
          rallyObraIdRef.current = null
          setFerramenta('')
          return
        }
        if (modoOrdemCursorRef.current !== null) {
          modoOrdemCursorRef.current = null
          setModoOrdemCursor(null)
          setFerramenta('')
          return
        }
        if (modoMoverTouchRef.current || tool.current) {
          tool.current = null
          setGhostObra(null)
          setIntencao(null)
          setModoMoverTouch(false)
          setFerramenta('')
          return
        }
        setIntencao(null)
      }
      const alvoTecla = alvoDoTeclado(event.target)
      const digitoMatch = /^Digit([1-9])$/.exec(event.code)
      if (digitoMatch && !alvoTecla.ehCampoDeTexto && !event.repeat) {
        const slot = Number(digitoMatch[1])
        if (event.ctrlKey || event.metaKey) {
          event.preventDefault()
          const nextG = salvarGrupoControle(gruposControleRef.current, slot, selected.current)
          gruposControleRef.current = nextG
          setGruposControle(nextG)
          setPower(
            selected.current.length > 0 ? `Grupo ${slot} salvo (${selected.current.length})` : `Grupo ${slot} limpo`,
          )
          return
        }
        if (slot >= 4 || event.altKey) {
          const vivas = new Set(sim.current.unidades.filter((u) => u.lado === 'aliado' && u.hp > 0).map((u) => u.id))
          const rec = recuperarGrupoControle(gruposControleRef.current, slot, vivas)
          if (rec.length > 0) {
            selected.current = rec
            setSelectedIds(rec)
            setHeroiEscolhido(false)
            setFerramenta(`Grupo ${slot} (${rec.length})`)
          }
          return
        }
      }
      if (event.code === 'Digit1' && !event.ctrlKey && !event.altKey) irParaOlharRef.current('primeira')
      if (event.code === 'Digit2' && !event.ctrlKey && !event.altKey) irParaOlharRef.current('terceira')
      if (event.code === 'Digit3' && !event.ctrlKey && !event.altKey) irParaOlharRef.current('imperio')
      if (!alvoTecla.ehCampoDeTexto && !event.ctrlKey && !event.altKey) {
        if (
          event.code === 'KeyX' &&
          !event.repeat &&
          PARTIDA.combate.arsenalAtivo &&
          sim.current.olhar !== 'imperio' &&
          !sim.current.semCorpo &&
          !sim.current.posse
        ) {
          if (armasPermitidasParaClasse(sim.current.heroi.classe).length <= 1) {
            setPower('Escopeta e Sniper são exclusivas do Herói Ataque (recrute no Núcleo)')
            return
          }
          const armaAtual = armaValida(sim.current.armaAtiva ?? 'carabina')
          selecionarArmaRef.current(proximaArma(armaAtual, 1))
          return
        }
        if ((event.code === 'ShiftLeft' || event.code === 'ShiftRight') && adsAtivoRef.current) {
          if (!folegoPresoRef.current) {
            folegoPresoRef.current = true
            setFolegoPreso(true)
          }
        }
      }
      if (!alvoTecla.ehCampoDeTexto && !event.repeat && !event.ctrlKey && !event.altKey) {
        if (event.code === 'KeyH') {
          if (sim.current.posse) {
            if (sim.current.semCorpo) {
              irParaOlharRef.current('imperio')
              setPower('Retornou ao modo Império (herói indisponível neste mapa)')
            } else {
              const saido = sairDaPosse(sim.current, 'terceira')
              publicar(saido)
              setHeroiEscolhido(true)
              definirSelecao([])
              setPower('Retornou ao controle do Herói')
            }
            return
          }
          if (!sim.current.semCorpo && sim.current.heroi.army > 0) {
            cam.current = { ...cam.current, x: sim.current.heroi.x, z: sim.current.heroi.z }
            setHeroiEscolhido(true)
            selected.current = []
            setSelectedIds([])
            setFerramenta('Herói')
            setPower('Foco no Herói ativo')
          }
          return
        }
        if (event.code === 'Period') {
          const ocioso = encontrarConstrutorOcioso(sim.current)
          if (!ocioso) {
            setPower('Nenhum Construtor ocioso no momento')
            return
          }
          const prox = selecionarHeroiAtivo(sim.current, ocioso.id)
          atlasRef.current = escreverCena(atlasRef.current, prox)
          sim.current = prox
          setHud(prox)
          cam.current = { ...cam.current, x: ocioso.x, z: ocioso.z }
          setHeroiEscolhido(true)
          selected.current = []
          setSelectedIds([])
          setFerramenta('Construtor ocioso')
          setPower('Construtor ocioso focado!')
          return
        }
        const taticoAtual = sim.current.semCorpo || sim.current.olhar === 'imperio'
        const temAlvoRts = selected.current.length > 0 || (heroiEscolhidoRef.current && !sim.current.semCorpo)
        if (taticoAtual && temAlvoRts) {
          if (event.code === 'KeyP') {
            modoOrdemCursorRef.current = 'patrulhar_b'
            setModoOrdemCursor('patrulhar_b')
            setFerramenta('Patrulha: clique no ponto B no chão')
            setPower('Patrulha A ↔ B: clique no ponto B no chão (Esc cancela)')
            return
          }
          if (event.code === 'KeyA') {
            modoOrdemCursorRef.current = 'attackMove'
            setModoOrdemCursor('attackMove')
            setFerramenta('Attack-Move: clique no destino no chão')
            setPower('Attack-Move: clique no chão para avançar atacando (Esc cancela)')
            return
          }
          if (event.code === 'KeyS') {
            const prox = pararUnidades(sim.current, selected.current, heroiEscolhidoRef.current)
            atlasRef.current = escreverCena(atlasRef.current, prox)
            sim.current = prox
            setHud(prox)
            setPower('Unidades paradas (S)')
            return
          }
        }
        if (event.code === 'KeyF') {
          irParaPingAtaqueRef.current()
          return
        }
        if (event.code === 'KeyB') {
          event.preventDefault()
          document.exitPointerLock?.()
          setBestiarioAberto((aberto) => !aberto)
          return
        }
        if (event.code === 'F2' && taticoAtual) {
          event.preventDefault()
          selecionarTodoExercitoRef.current()
          return
        }
        if (event.code === 'KeyV' && !taticoAtual && !sim.current.posse && PARTIDA.camera3pOts) {
          const proxLado: 1 | -1 = ladoOmbroRef.current === 1 ? -1 : 1
          ladoOmbroRef.current = proxLado
          setLadoOmbroHud(proxLado)
          setPower(proxLado === 1 ? 'Câmera 3P: ombro direito (V)' : 'Câmera 3P: ombro esquerdo (V)')
          return
        }
        if (event.code === 'KeyR' && !taticoAtual && !sim.current.semCorpo) {
          acionarVarreduraRef.current()
          return
        }
      }
      if (
        jogoTomaConfirmar(
          event.code,
          alvoTecla,
          {
            cardAberto: intencaoRef.current !== null,
            // O painel só conta aberto enquanto a obra dele existe, é nossa e está viva (A3b: painel fantasma).
            painelAberto:
              !sim.current.posse &&
              sim.current.olhar === 'imperio' &&
              painelValido(painelObraRef.current, sim.current.obras, estadoCorpo(atlasRef.current).derrota),
          },
          entradaPorTeclado.current,
        )
      ) {
        event.preventDefault()
        if (event.repeat) return
        if (intencaoRef.current) confirmarRef.current(intencaoRef.current)
        else evoluirPainelRef.current()
        return
      }
      if (event.code === 'Space' && !teclaDoBotaoFocado(alvoTecla, entradaPorTeclado.current)) {
        event.preventDefault()
        if (event.repeat || sim.current.olhar === 'imperio' || sim.current.derrota || (sim.current.semCorpo && !sim.current.posse)) return
        publicar(pular(sim.current))
        return
      }
      if (event.code === 'KeyW' || event.code === 'ArrowUp') keys.current.forward = true
      if (event.code === 'KeyS' || event.code === 'ArrowDown') keys.current.back = true
      if (event.code === 'KeyA' || event.code === 'ArrowLeft') keys.current.strafe = -1
      if (event.code === 'KeyD' || event.code === 'ArrowRight') keys.current.strafe = 1
      if (!alvoTecla.ehCampoDeTexto && (sim.current.olhar === 'imperio' || sim.current.semCorpo)) {
        if (event.code === 'KeyZ') keys.current.girarEsq = true
        if (event.code === 'KeyE' || event.code === 'KeyC') keys.current.girarDir = true
        if (event.code === 'KeyR' && !event.repeat) {
          cam.current = { ...cam.current, yaw: 0 }
        }
      }
    }
    const up = (event: KeyboardEvent) => {
      if (event.code === 'KeyW' || event.code === 'ArrowUp') keys.current.forward = false
      if (event.code === 'KeyS' || event.code === 'ArrowDown') keys.current.back = false
      if ((event.code === 'KeyA' || event.code === 'ArrowLeft') && keys.current.strafe === -1) {
        keys.current.strafe = 0
      }
      if ((event.code === 'KeyD' || event.code === 'ArrowRight') && keys.current.strafe === 1) {
        keys.current.strafe = 0
      }
      if (event.code === 'KeyZ') keys.current.girarEsq = false
      if (event.code === 'KeyE' || event.code === 'KeyC') keys.current.girarDir = false
      if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') {
        if (folegoPresoRef.current) {
          folegoPresoRef.current = false
          setFolegoPreso(false)
        }
      }
    }
    const moverManche = (clientX: number, clientY: number) => {
      const origem = stickOrigem.current
      if (!origem) return
      const dx = clientX - origem.x
      const dy = clientY - origem.y
      const dist = Math.hypot(dx, dy)
      const escala = dist > RAIO_MANCHE ? RAIO_MANCHE / dist : 1
      const px = dx * escala
      const py = dy * escala
      let eixoX = px / RAIO_MANCHE
      let eixoY = -py / RAIO_MANCHE
      if (Math.hypot(eixoX, eixoY) < 0.18) {
        eixoX = 0
        eixoY = 0
      }
      keys.current.eixoX = eixoX
      keys.current.eixoY = eixoY
      if (knobEl.current) knobEl.current.style.transform = `translate(${px}px, ${py}px)`
    }
    const soltarManche = () => {
      stickPonteiro.current = null
      stickOrigem.current = null
      delete keys.current.eixoX
      delete keys.current.eixoY
      stickEl.current?.classList.remove('ativo')
    }
    const atualizarCursorNdc = (clientX: number, clientY: number) => {
      const canvasEl = shellRef.current?.querySelector('canvas')
      if (!canvasEl) return
      const rect = canvasEl.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return
      cursorNdcRef.current = {
        x: ((clientX - rect.left) / rect.width) * 2 - 1,
        y: -((clientY - rect.top) / rect.height) * 2 + 1,
      }
    }
    const atualizarCursorBorda = (event: PointerEvent) => {
      if (
        event.pointerType !== 'mouse' ||
        modalOpen.current ||
        imperioOrbitDrag.current?.arrastou ||
        (!sim.current.semCorpo && sim.current.olhar !== 'imperio')
      ) {
        cursorBordaRef.current = null
        return
      }
      const alvo = event.target as HTMLElement | null
      if (alvo && typeof alvo.closest === 'function' && alvo.closest(SELETOR_HUD_SEM_BORDA)) {
        cursorBordaRef.current = null
        return
      }
      const rect = shellRef.current?.getBoundingClientRect()
      if (!rect || rect.width <= 0 || rect.height <= 0) {
        cursorBordaRef.current = null
        return
      }
      cursorBordaRef.current = {
        localX: event.clientX - rect.left,
        localY: event.clientY - rect.top,
        largura: rect.width,
        altura: rect.height,
      }
    }
    const moveLook = (event: PointerEvent) => {
      atualizarCursorNdc(event.clientX, event.clientY)
      if (blocoPonteiro.current && blocoPonteiro.current.pointerId === event.pointerId) {
        const dist = Math.hypot(event.clientX - blocoPonteiro.current.x0, event.clientY - blocoPonteiro.current.y0)
        if (decidirAcaoPonteiro(dist) === 'arrasto') {
          blocoPonteiro.current.arrastou = true
        }
      }
      const orbit = imperioOrbitDrag.current
      if (orbit && orbit.pointerId === event.pointerId) {
        if (!orbit.arrastou) {
          const dist = Math.hypot(event.clientX - orbit.x0, event.clientY - orbit.y0)
          const limiar = orbit.button === 2 ? PARTIDA.limiarArrastoRmbPx : 0
          if (dist > limiar) {
            orbit.arrastou = true
            orbit.lastX = event.clientX
            cursorBordaRef.current = null
          }
          if (!orbit.arrastou) atualizarCursorBorda(event)
          return
        }
        cursorBordaRef.current = null
        cam.current = girarCameraImperioPorArrasto(cam.current, event.clientX - orbit.lastX)
        orbit.lastX = event.clientX
        return
      }
      atualizarCursorBorda(event)
      if (modalOpen.current) return
      if (stickPonteiro.current === event.pointerId) {
        moverManche(event.clientX, event.clientY)
        return
      }
      if ((sim.current.semCorpo && !sim.current.posse) || sim.current.olhar === 'imperio') return
      const sensFov = escalarSensibilidadePorFov(fovAtualRef.current)
      if (document.pointerLockElement && event.pointerType !== 'touch') {
        sim.current = mira(sim.current, event.movementX * 0.003 * sensFov, -event.movementY * 0.003 * sensFov)
        return
      }
      if (lookPonteiro.current !== null && event.pointerId !== lookPonteiro.current) return
      const drag = lookDrag.current
      if (!drag) return
      const dx = event.clientX - drag.x
      const dy = event.clientY - drag.y
      lookDrag.current = { x: event.clientX, y: event.clientY }
      sim.current = mira(sim.current, dx * 0.005 * sensFov, -dy * 0.004 * sensFov)
    }
    const stopLook = (event: PointerEvent) => {
      if (stickPonteiro.current === event.pointerId) soltarManche()
      if (imperioOrbitDrag.current && imperioOrbitDrag.current.pointerId === event.pointerId) {
        imperioOrbitDrag.current = null
      }
      if (lookPonteiro.current === event.pointerId) {
        lookDrag.current = null
        lookPonteiro.current = null
      }
      if (tiroPonteiro.current === event.pointerId) {
        segurandoTiro.current = false
        tiroPonteiro.current = null
      }
      if (blocoPonteiro.current && blocoPonteiro.current.pointerId === event.pointerId) {
        const info = blocoPonteiro.current
        blocoPonteiro.current = null
        if (
          event.type === 'pointerup' &&
          !info.arrastou &&
          (modoBlocoRef.current || modoConsagrarRef.current) &&
          (info.button === 0 || event.pointerType === 'touch')
        ) {
          atualizarCursorNdc(event.clientX, event.clientY)
          aplicarEdicaoVoxelRef.current()
        }
      }
    }
    const limparCursorBorda = () => {
      cursorBordaRef.current = null
    }
    window.addEventListener('keydown', down, true)
    window.addEventListener('keyup', up)
    window.addEventListener('pointermove', moveLook)
    window.addEventListener('pointerup', stopLook)
    window.addEventListener('pointercancel', stopLook)
    window.addEventListener('blur', limparCursorBorda)
    document.documentElement.addEventListener('mouseleave', limparCursorBorda)
    return () => {
      window.removeEventListener('pointerdown', registrarPonteiro, true)
      window.removeEventListener('keydown', down, true)
      window.removeEventListener('keyup', up)
      window.removeEventListener('pointermove', moveLook)
      window.removeEventListener('pointerup', stopLook)
      window.removeEventListener('pointercancel', stopLook)
      window.removeEventListener('blur', limparCursorBorda)
      document.documentElement.removeEventListener('mouseleave', limparCursorBorda)
    }
  }, [])

  // O editor de blocos preso a uma obra do painel só vale enquanto o modo bloco está armado. O modo termina por muitos
  // caminhos (Esc, a barra normal, outra ferramenta, outra obra) e o alvo ficava preso ao id antigo, travando depois a
  // edição normal de blocos livres (F2-D3). Aqui é o funil: `modoBloco` virou `null`, o alvo do painel é descartado.
  useEffect(() => {
    if (modoBloco === null) obraBlocoAlvoIdRef.current = null
  }, [modoBloco])

  // A obra do painel morreu, sumiu ou trocou de dono, ou a partida acabou: o painel fecha de verdade. Só esconder
  // deixava o id vivo no ref, e o Espaço deixava de pular com um painel invisível (A3b, e de novo na derrota,
  // OBS-F2-1). `hud` muda a cada publicação do estado. A derrota que vale é a do CORPO (a mesma de `podeComandar` e do
  // JSX), lida no render: `hud.derrota` é a da cena OBSERVADA, e com o corpo morrendo em outro quadrado ela não muda,
  // então o painel ficava preso no ref (OBS-F2-1b, medido pelo T2 observando outro quadrado).
  const derrotaDoCorpo = estadoCorpo(atlasRef.current).derrota
  useEffect(() => {
    if (derrotaDoCorpo && telaEstudoRef.current === 'conta') {
      ativarTelaEstudoRef.current('jogo')
    }
    const idMover = moverObraIdRef.current
    if (idMover !== null) {
      const obraMover = hud.obras.find((o) => o.id === idMover)
      if (derrotaDoCorpo || !obraMover || obraMover.hp <= 0 || obraMover.lado === 'inimigo' || obraEmConstrucao(obraMover)) {
        moverObraIdRef.current = null
        setGhostObra(null)
        setFerramenta('')
      }
    }
    const id = painelObraRef.current
    if (id === null) return
    if (painelValido(id, hud.obras, derrotaDoCorpo)) return
    painelObraRef.current = null
    obraBlocoAlvoIdRef.current = null
    setPainelObraId(null)
    setConfirmarVendaId(null)
  }, [hud.obras, derrotaDoCorpo])

  // Card aberto: o foco entra no diálogo, em Confirmar. Sem isso o foco fica no ícone que o abriu e
  // Enter ou Espaço só reabrem o card em vez de confirmá-lo (D-C1 do laudo do T2).
  useEffect(() => {
    if (intencao) confirmarSimRef.current?.focus({ preventScroll: true })
  }, [intencao])

  const escolherFerramenta = (peca: PecaId, nome: string) => {
    if (!podeComandar()) return
    modoBlocoRef.current = null
    modoLinhaRef.current = false
    modoConsagrarRef.current = null
    setModoBloco(null)
    setModoLinhaBlocos(false)
    setModoConsagrar(null)
    setGhostBloco(null)
    setPreviewLinha(null)
    moverObraIdRef.current = null
    setConfirmarVendaId(null)
    tool.current = peca
    setFerramenta(nome)
    publicar(definirOlhar(sim.current, 'imperio'))
    document.exitPointerLock?.()
  }

  useEffect(() => {
    let ativo = true
    const repo = obterRepositorioEstudoCompartilhado()
    repoEstudoRef.current = repo
    void repo
      .inicializar()
      .then(() => repo.lerEstado())
      .then((st) => {
        if (ativo) setEstadoEstudo(st)
      })
      .catch(() => { })
    const desassinar = assinarMudancasProgresso((st) => {
      if (ativo) setEstadoEstudo(st)
    })
    return () => {
      ativo = false
      desassinar()
    }
  }, [])

  useEffect(() => {
    if (!modoPersonalizado || !PARTIDA.filtroCustomizadoHabilitado || !PARTIDA.enemHabilitado) {
      return
    }
    const reqId = ++reqBuscaCustomIdRef.current
    setCarregandoBuscaCustom(true)
    void carregarShardsBusca(filtroCustom.exames)
      .then((res) => {
        if (reqId !== reqBuscaCustomIdRef.current) return
        setRegistrosCustom(res.registros)
        setBuscaTextualIndisponivelCustom(res.buscaTextualIndisponivel)
        setCarregandoBuscaCustom(false)
      })
      .catch(() => {
        if (reqId !== reqBuscaCustomIdRef.current) return
        setCarregandoBuscaCustom(false)
        setBuscaTextualIndisponivelCustom(true)
      })
  }, [modoPersonalizado, filtroCustom.exames])

  const registrosCustomBase = useMemo(() => {
    if (selecaoUrlCustom.length === 0) return registrosCustom
    const porId = new Map(registrosCustom.map((r) => [r.id, r]))
    const ordenados: RegistroBuscaQuestao[] = []
    for (const id of selecaoUrlCustom) {
      const reg = porId.get(id)
      if (reg) ordenados.push(reg)
    }
    return ordenados
  }, [registrosCustom, selecaoUrlCustom])

  const facetasCustom = useMemo(
    () => calcularFacetasDisponiveis(registrosCustomBase),
    [registrosCustomBase],
  )

  const resultadosCustom = useMemo(
    () => filtrarERanquearQuestoes(registrosCustomBase, filtroCustom, { estadoEstudo }),
    [registrosCustomBase, filtroCustom, estadoEstudo],
  )
  const resultadosCustomRef = useRef(resultadosCustom)
  resultadosCustomRef.current = resultadosCustom

  const limparFiltroCustom = () => {
    setFiltroCustom(filtroQuestoesPadrao([]))
    setSelecaoUrlCustom([])
  }

  const registrarEventoEstudo = (evento: EventoEstudo) => {
    const repo = repoEstudoRef.current
    if (!repo) return
    const comSuperficie: EventoEstudo = evento.superficie
      ? evento
      : { ...evento, superficie: 'logic_battle' }
    eventoQueueRef.current = eventoQueueRef.current
      .then(async () => {
        await repo.registrarEvento(comSuperficie)
        const atualizado = await repo.lerEstado()
        setEstadoEstudo(atualizado)
      })
      .catch(() => { })
  }

  const ativarTelaEstudo = (proxima: TelaEstudo) => {
    telaEstudoRef.current = proxima
    setTelaEstudo(proxima)
    if (proxima !== 'jogo') {
      keys.current = { forward: false, back: false, strafe: 0, girarEsq: false, girarDir: false }
      stickPonteiro.current = null
      stickOrigem.current = null
      lookDrag.current = null
      lookPonteiro.current = null
      imperioOrbitDrag.current = null
      rotacaoBotaoRef.current = 0
      rotacaoHoldInicioRef.current = 0
      cursorBordaRef.current = null
      segurandoTiro.current = false
      tiroPonteiro.current = null
      blocoPonteiro.current = null
      adsAtivoRef.current = false
      setAdsAtivo(false)
      folegoPresoRef.current = false
      setFolegoPreso(false)
      sniperCorredorAtivoRef.current = false
      corredorSniperRef.current = []
      setCorredorSniper([])
      stickEl.current?.classList.remove('ativo')
      if (knobEl.current) knobEl.current.style.transform = 'translate(0px, 0px)'
      document.exitPointerLock?.()
    } else {
      const ativoEl = document.activeElement as HTMLElement | null
      if (ativoEl && ativoEl.closest('.ilha-hud, .ilha-modal, .ilha-caderno')) {
        ativoEl.blur()
      }
      entradaPorTeclado.current = false
    }
  }
  ativarTelaEstudoRef.current = ativarTelaEstudo

  const gravarContaV1 = (desafio: DesafioUnificado, erros: number, tempoMs: number) => {
    try {
      const armazenamento = armazenamentoDoNavegador()
      if (cadernoRef.current === null) cadernoRef.current = carregarCaderno(armazenamento)
      cadernoRef.current = registrarTentativa(cadernoRef.current, {
        q: Date.now(),
        g: desafio.grau,
        c: desafio.temaId,
        a: desafio.arquetipoOuItemId,
        e: erros,
        t: tempoMs,
        k: chaveCurta(desafio.assinatura),
      })
      salvarCaderno(armazenamento, cadernoRef.current)
    } catch {
      // Armazenamento indisponível ou cheio nunca interrompe o jogo
    }
  }

  const registrarAbandonoSePendente = () => {
    const ativa = contaAtivaRef.current
    if (!ativa || ativa.resolvida) return
    const tempoAbertoMs = Math.max(0, Math.round(performance.now() - ativa.abertaEmMs))
    registrarEventoEstudo({
      tipo: 'abandono',
      quando: Date.now(),
      itemId: ativa.desafio.id,
      origem: ativa.desafio.origem,
      temaId: ativa.desafio.temaId,
      grau: ativa.desafio.grau,
      errosAntesDeFechar: ativa.erros,
      maiorDicaUsada: ativa.dicasAbertas,
      tempoAbertoMs,
    })
    if (sim.current.altar && !sim.current.altar.resolvido) {
      publicar(fecharAltar(sim.current))
    }
  }

  const escolherProximaCustom = (atualId: string | null): RegistroBuscaQuestao | null => {
    const lista = resultadosCustomRef.current
    if (lista.length === 0) return null
    const contagem = contagemResolucoesNaPartidaRef.current
    const naoFeitaNaPartida = lista.find(
      (item) => (contagem.get(item.registro.id) ?? 0) === 0 && item.registro.id !== atualId,
    )
    if (naoFeitaNaPartida) return naoFeitaNaPartida.registro
    if (atualId) {
      const idxAtual = lista.findIndex((item) => item.registro.id === atualId)
      if (idxAtual >= 0) {
        return lista[(idxAtual + 1) % lista.length].registro
      }
    }
    return lista[0].registro
  }

  const prepararAberturaConta = (
    grauReal: GrauConta,
    proximoTema: string | null,
    registrarAbandonoFlag: boolean,
  ): number | null => {
    const emRessurreicao = Boolean(atlasRef.current.ressurreicao?.aguardando)
    if ((!emRessurreicao && sim.current.semCorpo) || estadoCorpo(atlasRef.current).derrota) return null
    setModoRessurreicaoConta(emRessurreicao)
    modoRessurreicaoContaRef.current = emRessurreicao
    const ativa = contaAtivaRef.current
    if (ativa && !ativa.resolvida && registrarAbandonoFlag) {
      registrarAbandonoSePendente()
    } else if (ativa && !ativa.resolvida && sim.current.altar && !sim.current.altar.resolvido) {
      publicar(fecharAltar(sim.current))
    }
    setTemaTreinoAtivo(proximoTema)
    temaTreinoRef.current = proximoTema
    setTier(grauReal)
    tierRef.current = grauReal
    contaAtivaRef.current = null
    setContaAtiva(null)
    setErroCarregamentoConta(false)
    setCarregandoConta(true)
    ativarTelaEstudo('conta')

    if (!memoriaRestaurada.current) {
      memoriaRestaurada.current = true
      const antigas = carregarAssinaturas(armazenamentoDoNavegador())
      hydrateSeenMathSignatures(antigas)
      for (const s of antigas) assinaturasVistasRef.current.add(s)
    }
    return ++reqContaIdRef.current
  }

  const aplicarDesafioCarregado = (
    reqId: number,
    proxima: DesafioUnificado,
    grauReal: GrauConta,
    opcoes?: { readonly emModoPersonalizado?: boolean; readonly recompensaCustom?: RecompensaCustomizadaPartida },
  ) => {
    if (reqId !== reqContaIdRef.current) return
    const emRessAgora = Boolean(atlasRef.current.ressurreicao?.aguardando)
    if ((!emRessAgora && sim.current.semCorpo) || estadoCorpo(atlasRef.current).derrota) {
      setCarregandoConta(false)
      ativarTelaEstudo('jogo')
      return
    }
    arquetiposRecentesRef.current = [...arquetiposRecentesRef.current, proxima.arquetipoOuItemId].slice(-8)
    assinaturasVistasRef.current.add(proxima.assinatura)
    const combinadas = [...new Set([...getRecentMathSignaturesSnapshot(), ...assinaturasVistasRef.current])].slice(-120)
    salvarAssinaturas(armazenamentoDoNavegador(), combinadas)

    const novaConta: ContaAtiva = {
      desafio: proxima,
      dicasAbertas: 0,
      erradasClicadas: [],
      diagnosticoAtual: '',
      abertaEmMs: performance.now(),
      erros: 0,
      resolvida: false,
      gravada: false,
      ...(opcoes?.emModoPersonalizado ? { emModoPersonalizado: true, recompensaCustom: opcoes.recompensaCustom } : {}),
    }
    contaAtivaRef.current = novaConta
    setContaAtiva(novaConta)
    setCarregandoConta(false)

    const correta = proxima.alternativas.findIndex((item) => item.correta)
    const indice = ((correta < 0 ? 0 : correta) % 4) as 0 | 1 | 2 | 3
    if (!sim.current.semCorpo) {
      publicar(abrirAltar(sim.current, grauReal, indice, proxima.altarFisicoCompativel))
    }
  }

  const abrirQuestaoPersonalizada = (
    reg: RegistroBuscaQuestao,
    opcoes?: { readonly registrarAbandono?: boolean },
  ) => {
    const grauReal: GrauConta = !PARTIDA.enemHabilitado && reg.grau > 4 ? 4 : reg.grau
    const reqId = prepararAberturaConta(grauReal, null, opcoes?.registrarAbandono !== false)
    if (reqId === null) return

    aguardandoAutoSelecaoCustomRef.current = false
    setModoPersonalizado(true)
    modoPersonalizadoRef.current = true

    void carregarQuestaoPorEntrada({ id: reg.id, chunkUrl: reg.chunkUrl })
      .then((proxima) => {
        const recompensaCustom = calcularRecompensaCustomizada(
          proxima.id,
          contagemResolucoesNaPartidaRef.current,
        )
        aplicarDesafioCarregado(reqId, proxima, grauReal, {
          emModoPersonalizado: true,
          recompensaCustom,
        })
      })
      .catch(() => {
        if (reqId === reqContaIdRef.current) {
          setCarregandoConta(false)
          setErroCarregamentoConta(true)
        }
      })
  }

  const openConta = (
    nextTier: GrauConta,
    opcoes?: {
      readonly temaPreferido?: string | null
      readonly forcarNova?: boolean
      readonly registrarAbandono?: boolean
      readonly desativarPersonalizado?: boolean
    },
  ) => {
    if (opcoes?.desativarPersonalizado) {
      aguardandoAutoSelecaoCustomRef.current = false
      setModoPersonalizado(false)
      modoPersonalizadoRef.current = false
    }

    const usarPersonalizado =
      !opcoes?.desativarPersonalizado &&
      modoPersonalizadoRef.current &&
      PARTIDA.filtroCustomizadoHabilitado &&
      PARTIDA.enemHabilitado

    if (usarPersonalizado) {
      const atualId = contaAtivaRef.current?.desafio.id ?? null
      const abandono = opcoes?.registrarAbandono !== false
      if (!carregandoBuscaCustomRef.current && registrosCustomRef.current.length > 0) {
        const prox = escolherProximaCustom(atualId)
        if (prox) {
          abrirQuestaoPersonalizada(prox, { registrarAbandono: abandono })
        } else {
          const reqId = prepararAberturaConta(tierRef.current, null, abandono)
          if (reqId !== null) setCarregandoConta(false)
        }
      } else {
        const reqId = prepararAberturaConta(tierRef.current, null, abandono)
        if (reqId !== null) aguardandoAutoSelecaoCustomRef.current = true
      }
      return
    }

    const grauReal: GrauConta = !PARTIDA.enemHabilitado && nextTier > 4 ? 4 : nextTier
    const proximoTema =
      opcoes && 'temaPreferido' in opcoes ? (opcoes.temaPreferido ?? null) : temaTreinoRef.current
    const reqId = prepararAberturaConta(grauReal, proximoTema, opcoes?.registrarAbandono !== false)
    if (reqId === null) return

    const seed = Math.max(1, Math.round(42 + grauReal * 17 + sim.current.tempo * 100 + reqId * 31))
    void selecionarProximoDesafio({
      grau: grauReal,
      estadoEstudo: estadoEstudoRef.current,
      temaPreferido: proximoTema,
      assinaturasVistas: assinaturasVistasRef.current,
      arquetiposRecentes: arquetiposRecentesRef.current,
      seed,
    })
      .then((proxima) => {
        aplicarDesafioCarregado(reqId, proxima, grauReal)
      })
      .catch(() => {
        if (reqId === reqContaIdRef.current) {
          setCarregandoConta(false)
          setErroCarregamentoConta(true)
        }
      })
  }
  openContaRef.current = openConta

  const ativarPersonalizado = () => {
    if (!PARTIDA.filtroCustomizadoHabilitado || !PARTIDA.enemHabilitado) return
    const houveInteracaoNaoResolvida = Boolean(
      contaAtivaRef.current &&
        !contaAtivaRef.current.resolvida &&
        (contaAtivaRef.current.erros > 0 || contaAtivaRef.current.dicasAbertas > 0),
    )
    setModoPersonalizado(true)
    modoPersonalizadoRef.current = true
    if (!carregandoBuscaCustomRef.current && registrosCustomRef.current.length > 0) {
      const prox = escolherProximaCustom(null)
      if (prox) {
        abrirQuestaoPersonalizada(prox, { registrarAbandono: houveInteracaoNaoResolvida })
      } else {
        const reqId = prepararAberturaConta(tierRef.current, null, houveInteracaoNaoResolvida)
        if (reqId !== null) setCarregandoConta(false)
      }
    } else {
      const reqId = prepararAberturaConta(tierRef.current, null, houveInteracaoNaoResolvida)
      if (reqId !== null) aguardandoAutoSelecaoCustomRef.current = true
    }
  }

  useEffect(() => {
    if (
      !autoAbriuUrlRef.current &&
      paramCustomInicialRef.current.modoPersonalizado &&
      PARTIDA.filtroCustomizadoHabilitado &&
      PARTIDA.enemHabilitado
    ) {
      autoAbriuUrlRef.current = true
      openContaRef.current(tierRef.current, { forcarNova: true, registrarAbandono: false })
    }
  }, [])

  useEffect(() => {
    if (!modoPersonalizado || !PARTIDA.filtroCustomizadoHabilitado || !PARTIDA.enemHabilitado) return
    if (carregandoBuscaCustom) return

    if (buscaTextualIndisponivelCustom && registrosCustom.length === 0) {
      if (aguardandoAutoSelecaoCustomRef.current) {
        aguardandoAutoSelecaoCustomRef.current = false
        setCarregandoConta(false)
        setErroCarregamentoConta(true)
      }
      return
    }

    if (registrosCustom.length === 0) return

    const deveAutoSelecionar =
      aguardandoAutoSelecaoCustomRef.current ||
      (telaEstudo === 'conta' &&
        !contaAtivaRef.current &&
        !carregandoConta &&
        !erroCarregamentoConta &&
        resultadosCustom.length > 0)

    if (!deveAutoSelecionar || telaEstudo !== 'conta') return

    aguardandoAutoSelecaoCustomRef.current = false
    const prox = escolherProximaCustom(null)
    if (prox) {
      abrirQuestaoPersonalizada(prox, { registrarAbandono: false })
    } else {
      contaAtivaRef.current = null
      setContaAtiva(null)
      setErroCarregamentoConta(false)
      setCarregandoConta(false)
    }
  }, [
    modoPersonalizado,
    carregandoBuscaCustom,
    buscaTextualIndisponivelCustom,
    registrosCustom,
    resultadosCustom,
    telaEstudo,
    carregandoConta,
    erroCarregamentoConta,
  ])

  alternarCadernoRef.current = () => {
    setStatusCaderno('')
    ativarTelaEstudo(telaEstudoRef.current === 'caderno' ? 'jogo' : 'caderno')
  }

  const pedirDica = (nivel: 1 | 2 | 3) => {
    const ativa = contaAtivaRef.current
    if (!ativa || ativa.resolvida || nivel <= ativa.dicasAbertas) return
    const novoNivel = Math.max(ativa.dicasAbertas, nivel) as 0 | 1 | 2 | 3
    const atualizada: ContaAtiva = { ...ativa, dicasAbertas: novoNivel }
    contaAtivaRef.current = atualizada
    setContaAtiva(atualizada)
    registrarEventoEstudo({
      tipo: 'dica_pedida',
      quando: Date.now(),
      itemId: ativa.desafio.id,
      origem: ativa.desafio.origem,
      temaId: ativa.desafio.temaId,
      grau: ativa.desafio.grau,
      nivelDica: nivel,
      tempoDesdeAberturaMs: Math.max(0, Math.round(performance.now() - ativa.abertaEmMs)),
    })
  }

  const responderAlternativa = (altId: string) => {
    const ativa = contaAtivaRef.current
    if (!ativa || ativa.resolvida) return
    const emRessAntes = modoRessurreicaoContaRef.current && Boolean(atlasRef.current.ressurreicao?.aguardando)
    if ((!emRessAntes && sim.current.semCorpo) || sim.current.derrota || estadoCorpo(atlasRef.current).derrota) return
    const alt = ativa.desafio.alternativas.find((item) => item.id === altId)
    if (!alt) return

    const tempoDesdeAberturaMs = Math.max(0, Math.round(performance.now() - ativa.abertaEmMs))
    if (!alt.correta) {
      const depoisErro = registrarErroNoAltar(sim.current)
      publicar(depoisErro)
      const novosErros = depoisErro.altar?.erros ?? ativa.erros + 1
      const erradasClicadas = ativa.erradasClicadas.includes(altId)
        ? ativa.erradasClicadas
        : [...ativa.erradasClicadas, altId]
      const atualizada: ContaAtiva = {
        ...ativa,
        erros: novosErros,
        erradasClicadas,
        diagnosticoAtual: alt.diagnosticoPt,
      }
      contaAtivaRef.current = atualizada
      setContaAtiva(atualizada)
      registrarEventoEstudo({
        tipo: 'erro_alternativa',
        quando: Date.now(),
        itemId: ativa.desafio.id,
        origem: ativa.desafio.origem,
        temaId: ativa.desafio.temaId,
        grau: ativa.desafio.grau,
        alternativaId: alt.id,
        tagErro: alt.tagErro,
        tempoDesdeAberturaMs,
      })
      return
    }

    const antes = sim.current
    const totalErros = Math.max(ativa.erros, antes.altar?.erros ?? 0)
    const emRessurreicao = modoRessurreicaoContaRef.current && Boolean(atlasRef.current.ressurreicao?.aguardando)
    const recCustom = ativa.emModoPersonalizado
      ? calcularRecompensaCustomizada(ativa.desafio.id, contagemResolucoesNaPartidaRef.current)
      : null
    let depois = antes
    if (emRessurreicao) {
      atlasRef.current = ressuscitarHeroiNoNucleo(atlasRef.current, {
        viaConta: {
          grau: ativa.desafio.grau,
          erros: totalErros,
          ...(recCustom ? { bonusOverride: recCustom.bonus } : {}),
        },
      })
      const cenaNova = estadoCena(atlasRef.current)
      depois = cenaNova.altar ? { ...cenaNova, altar: { ...cenaNova.altar, resolvido: true, aviso: '' } } : cenaNova
      atlasRef.current = escreverCena(atlasRef.current, depois)
      sim.current = depois
      setModoRessurreicaoConta(false)
      modoRessurreicaoContaRef.current = false
      setRessurreicaoMinimizada(false)
      cam.current = { x: depois.heroi.x, z: depois.heroi.z, yaw: cam.current.yaw }
      publicar(depois)
      setMapaTick((valor) => valor + 1)
    } else {
      depois = aplicarConta(antes, ativa.desafio.grau, recCustom ?? undefined)
      publicar(depois)
    }

    const ganhoBase = emRessurreicao
      ? `Herói renasceu com ${depois.heroi.army} de vida (3s de escudo)!`
      : textoDaContaComErros(
        textoGanhoDaConta(antes.heroi.army, depois.heroi.army, depois.credito - antes.credito),
        totalErros,
      )
    const madeiraGanha = emRessurreicao ? 0 : Math.max(0, depois.madeira - antes.madeira)
    const ouroGanho = emRessurreicao ? 0 : Math.max(0, depois.ouro - antes.ouro)
    const extras: string[] = []
    if (madeiraGanha > 0) extras.push(`+${madeiraGanha} madeira`)
    if (ouroGanho > 0) extras.push(`+${ouroGanho} ouro`)
    const ganhoModal = extras.length > 0 ? `${ganhoBase} · ${extras.join(' · ')}` : ganhoBase

    const atualizada: ContaAtiva = {
      ...ativa,
      erros: totalErros,
      resolvida: true,
      gravada: true,
      diagnosticoAtual: alt.diagnosticoPt,
      ultimoGanhoPt: ganhoModal,
      ...(recCustom ? { recompensaCustom: recCustom } : {}),
    }
    contaAtivaRef.current = atualizada
    setContaAtiva(atualizada)
    if (recCustom) {
      contagemResolucoesNaPartidaRef.current.set(ativa.desafio.id, recCustom.repeticoesAnteriores + 1)
      setContagemResolucoesSnapshot(new Map(contagemResolucoesNaPartidaRef.current))
    }
    registrarEventoEstudo({
      tipo: 'acerto',
      quando: Date.now(),
      itemId: ativa.desafio.id,
      assinatura: ativa.desafio.assinatura,
      origem: ativa.desafio.origem,
      temaId: ativa.desafio.temaId,
      grau: ativa.desafio.grau,
      errosNaConta: totalErros,
      maiorDicaUsada: ativa.dicasAbertas,
      tempoTotalMs: tempoDesdeAberturaMs,
      fatorBuff: fatorDoBuff(totalErros),
    })
    gravarContaV1(ativa.desafio, totalErros, tempoDesdeAberturaMs)
    setPower(ganhoBase)
  }

  const desistirETrocar = () => {
    openConta(tierRef.current, { forcarNova: true, registrarAbandono: true })
  }

  const treinarTemaDoCaderno = (temaId: string) => {
    const ehTemaEnem = temaId.startsWith('enem_') || temaId === 'leitura_dados_codigo'
    const grauAlvo: GrauConta = ehTemaEnem
      ? PARTIDA.enemHabilitado
        ? (Math.max(5, tierRef.current) as GrauConta)
        : 4
      : tierRef.current <= 4
        ? tierRef.current
        : 3
    openConta(grauAlvo, {
      temaPreferido: temaId,
      forcarNova: true,
      registrarAbandono: true,
      desativarPersonalizado: true,
    })
  }

  const exportarDadosEstudo = (): Promise<void> => {
    const repo = repoEstudoRef.current
    if (!repo) return Promise.resolve()
    const prom = eventoQueueRef.current.then(async () => {
      try {
        const json = await repo.exportarTudoJson()
        const blob = new Blob([json], { type: 'application/json' })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = 'logic-battle-caderno-estudo.json'
        document.body.appendChild(link)
        link.click()
        link.remove()
        URL.revokeObjectURL(url)
        setStatusCaderno('Arquivo JSON exportado.')
      } catch {
        setStatusCaderno('Não foi possível exportar os dados neste navegador.')
      }
    })
    eventoQueueRef.current = prom.catch(() => { })
    return prom
  }

  const apagarDadosEstudo = (): Promise<void> => {
    const repo = repoEstudoRef.current
    if (!repo) return Promise.resolve()
    const prom = eventoQueueRef.current.then(async () => {
      await repo.apagarTudo()
      try {
        window.localStorage.removeItem('ld_ilha_caderno_v1')
        window.localStorage.removeItem('ld_ilha_contas_vistas_v1')
      } catch {
        // Ignora bloqueio de storage privado
      }
      cadernoRef.current = null
      assinaturasVistasRef.current.clear()
      arquetiposRecentesRef.current = []
      resetSeenMathMemory()
      setTemaTreinoAtivo(null)
      temaTreinoRef.current = null
      contaAtivaRef.current = null
      setContaAtiva(null)
      if (sim.current.altar && !sim.current.altar.resolvido) {
        publicar(fecharAltar(sim.current))
      }
      const limpo = await repo.lerEstado()
      setEstadoEstudo(limpo)
      setStatusCaderno('Dados locais de estudo apagados deste navegador.')
    })
    eventoQueueRef.current = prom.catch(() => { })
    return prom
  }

  useEffect(() => {
    if (!power) return
    const timer = window.setTimeout(() => setPower(''), 3500)
    return () => window.clearTimeout(timer)
  }, [power])

  // Tempo real 100%: não desaceleramos mais o jogo ao abrir contas ou caderno (compatível com multiplayer futuro).
  timeScale.current = 1
  modalOpen.current = telaEstudo !== 'jogo'

  const nucleoQualquer = hud.obras.find((obra) => obra.tipo === 'nucleo' && obra.lado !== 'inimigo')
  const nucleo = nucleoQualquer && nucleoQualquer.hp > 0 ? nucleoQualquer : undefined
  const ruinaNossa =
    hud.obras.find((obra) => obra.lado !== 'inimigo' && obra.tipo === 'nucleo' && obra.hp <= 0) ??
    hud.obras.find((obra) => obra.lado !== 'inimigo' && obra.hp <= 0)
  const tropasVivas = hud.unidades.filter((unidade) => unidade.lado === 'aliado' && unidade.hp > 0)
  const vivosAliadosSet = new Set(tropasVivas.map((unidade) => unidade.id))
  const selectedVivas = selectedIds.filter((id) => vivosAliadosSet.has(id))
  const emOrdens = tropasVivas.filter((unidade) => unidade.postura === 'ordens').length
  const emVigia = tropasVivas.filter((unidade) => unidade.postura === 'vigia' || unidade.postura === 'automatico').length
  const posturaMarcada = (valor: 'vigia' | 'noLugar' | 'calado') => {
    const tropasAlvo =
      selectedVivas.length > 0
        ? tropasVivas.filter((unidade) => selectedVivas.includes(unidade.id))
        : heroiEscolhido
          ? []
          : tropasVivas
    if (tropasAlvo.length === 0 && !heroiEscolhido) return valor === 'vigia'
    const tropasOk = tropasAlvo.every((unidade) => unidade.postura === valor)
    const heroiOk = !heroiEscolhido || (hud.heroiPostura ?? 'vigia') === valor
    return tropasOk && heroiOk
  }
  const dragaoVivo = hud.unidades.find((unidade) => unidade.papel === 'dragao' && inimigoVisivel(hud, unidade))
  const corpoAtual = estadoCorpo(atlasRef.current)
  const derrotado = corpoAtual.derrota
  const ressurreicaoAtiva = !derrotado && atlasRef.current.ressurreicao?.aguardando ? atlasRef.current.ressurreicao : null
  const ressurreicaoAguardando = Boolean(ressurreicaoAtiva)
  useEffect(() => {
    if (!ressurreicaoAguardando) setRessurreicaoMinimizada(false)
  }, [ressurreicaoAguardando])
  const nucleosVivosRess = ressurreicaoAtiva ? nucleosVivosNoAtlas(atlasRef.current) : []
  // A mesma regra de `painelValido` decide aqui, no efeito que fecha o painel e no Enter: obra nossa e viva, e a
  // partida em andamento (OBS-F2-1: na derrota a tela de derrota manda). `derrotado` vem do corpo.
  const obraPainel = painelValido(painelObraId, hud.obras, derrotado)
    ? hud.obras.find((obra) => obra.id === painelObraId)
    : undefined
  const tatico = (hud.semCorpo && !hud.posse) || hud.olhar === 'imperio' || Boolean(ressurreicaoAtiva)
  const armaAtualHud: TipoArma =
    PARTIDA.combate.arsenalAtivo && !hud.posse ? armaValida(hud.armaAtiva ?? 'carabina') : 'carabina'
  const emLunetaSniperHud =
    adsAtivo &&
    PARTIDA.combate.arsenalAtivo &&
    !tatico &&
    !derrotado &&
    !hud.posse &&
    !hud.semCorpo &&
    armaAtualHud === 'sniper'
  const heroiSelecionavel = heroiEscolhido && !hud.semCorpo
  const temSelecaoAtiva = tatico && !derrotado && (heroiSelecionavel || selectedVivas.length > 0)
  const textoSelecao =
    heroiSelecionavel && selectedVivas.length > 0
      ? `Herói + ${selectedVivas.length} ${selectedVivas.length === 1 ? 'tropa' : 'tropas'}`
      : heroiSelecionavel
        ? 'Herói selecionado'
        : `${selectedVivas.length} ${selectedVivas.length === 1 ? 'tropa' : 'tropas'}`

  const aplicarPostura = (valor: 'vigia' | 'noLugar' | 'calado') => {
    const temTropa = selected.current.length > 0
    const ids = temTropa
      ? selected.current
      : heroiEscolhido
        ? []
        : sim.current.unidades.filter((unidade) => unidade.lado === 'aliado' && unidade.hp > 0).map((unidade) => unidade.id)
    let atual = sim.current
    if (ids.length > 0) atual = postura(atual, ids, valor)
    if (heroiEscolhido) atual = posturaHeroi(atual, valor)
    if (atual === sim.current) return
    publicar(atual)
  }

  const confirmarIntencao = (acao: IconeId) => {
    setIntencao(null)
    if (
      acao === 'nucleo' ||
      acao === 'torre' ||
      acao === 'fogueira' ||
      acao === 'portao' ||
      acao === 'quartel' ||
      acao === 'britador' ||
      acao === 'serraria' ||
      acao === 'mina'
    ) {
      if (!garantirConstrutorParaEdicao()) return
      escolherFerramenta(acao, META_INTENCOES[acao].titulo)
      return
    }
    if (acao === 'evoluir') {
      const id = evoluirId.current ?? nucleo?.id
      if (!id) return
      const antes = sim.current.obras.find((o) => o.id === id)
      const prox = evoluir(sim.current, id)
      publicar(prox)
      const depois = prox.obras.find((o) => o.id === id)
      if (antes && depois && depois.nivel > antes.nivel) {
        setFerramenta(`${META_INTENCOES[depois.tipo].titulo} (Nv. ${depois.nivel})`)
        setPower(`${META_INTENCOES[depois.tipo].titulo} evoluiu para Nv. ${depois.nivel}!`)
      } else if (antes) {
        // O MOTIVO REAL vem de `podeEvoluir` (uma fonte só). Antes havia aqui uma cadeia de 3 mensagens, e qualquer recusa que não fosse «máximo» ou «em construção» caía no balde «Precisa de
        // X para evoluir»: uma recusa por FALTA DE ESPAÇO (a fortaleza do Nv5 sobre outra obra) diria ao jogador que faltava dinheiro.
        setPower(motivoDeNaoEvoluir(sim.current, id))
      }
      return
    }
    if (acao === 'tropa') {
      const selecionada = evoluirId.current
        ? sim.current.obras.find(
          (obra) =>
            obra.id === evoluirId.current &&
            obra.lado !== 'inimigo' &&
            (obra.tipo === 'quartel' || obra.tipo === 'nucleo') &&
            obra.hp > 0 &&
            !obraEmConstrucao(obra),
        )
        : undefined
      const casa =
        selecionada ??
        sim.current.obras.find(
          (obra) => obra.lado !== 'inimigo' && obra.tipo === 'quartel' && obra.hp > 0 && !obraEmConstrucao(obra),
        ) ??
        nucleo
      if (!casa) return
      const prox = enfileirarTropa(sim.current, casa.id, 'soldado')
      if (prox === sim.current) {
        const vivasCount = sim.current.unidades.filter((u) => u.lado === 'aliado' && u.hp > 0).length
        setPower(
          (casa.filaProducao?.length ?? 0) >= PARTIDA.maxFilaProducao
            ? 'Fila de treinamento cheia'
            : vivasCount >= PARTIDA.allyCap
              ? `Limite máximo de ${PARTIDA.allyCap} tropas atingido`
              : obraEmConstrucao(casa)
                ? 'Aguarde concluir a construção'
                : 'Precisa 1 licença ou 2 ouros para recrutar tropa',
        )
        return
      }
      publicar(prox)
      setPower('Soldado adicionado à fila de treino!')
      return
    }
    if (acao === 'todas') {
      const todas = sim.current.unidades
        .filter((unidade) => unidade.lado === 'aliado' && unidade.hp > 0)
        .map((unidade) => unidade.id)
      definirSelecao(todas)
      setFerramenta(`${todas.length} selecionados`)
      return
    }
    if (acao === 'atacar') {
      const ids =
        selected.current.length > 0
          ? selected.current
          : heroiEscolhido
            ? []
            : sim.current.unidades.filter((u) => u.lado === 'aliado' && u.hp > 0).map((u) => u.id)
      if (ids.length === 0 && !heroiEscolhido) return
      if (ids.length > 0) definirSelecao(ids)
      const alvoId = alvoDoBotao(sim.current)
      if (alvoId !== null) {
        let atual = sim.current
        if (ids.length > 0) atual = ordenar(atual, ids, { tipo: 'atacar', alvoId })
        if (heroiEscolhido) atual = ordenarHeroi(atual, { tipo: 'atacar', alvoId })
        publicar(atual)
        return
      }
      const obraId = alvoDoBotaoObra(sim.current)
      if (obraId === null) return
      let atual = sim.current
      if (ids.length > 0) atual = ordenar(atual, ids, { tipo: 'atacarObra', obraId })
      if (heroiEscolhido) atual = ordenarHeroi(atual, { tipo: 'atacarObra', obraId })
      publicar(atual)
      return
    }
    if (acao === 'automatico') {
      aplicarPostura('vigia')
      return
    }
    if (acao === 'reparar') {
      const ruina =
        sim.current.obras.find((obra) => obra.lado !== 'inimigo' && obra.tipo === 'nucleo' && obra.hp <= 0) ??
        sim.current.obras.find((obra) => obra.lado !== 'inimigo' && obra.hp <= 0)
      if (!ruina) return
      publicar(repararObra(sim.current, ruina.id))
      return
    }
    if (acao === 'subsolo') {
      document.exitPointerLock?.()
      publicar(alternarSubsolo(sim.current))
      return
    }
    if (acao === 'editarBlocos') {
      if (!painelBlocosAberto && !garantirConstrutorParaEdicao()) return
      modoLinhaRef.current = false
      setModoLinhaBlocos(false)
      setPreviewLinha(null)
      modoConsagrarRef.current = null
      setModoConsagrar(null)
      setPainelBlocosAberto((aberto) => {
        if (aberto) {
          modoBlocoRef.current = null
          voxelAlvoRef.current = null
          setModoBloco(null)
          setGhostBloco(null)
          setFerramenta('')
        }
        return !aberto
      })
      return
    }
    if (acao === 'blocoAdicionar') {
      if (!garantirConstrutorParaEdicao()) return
      document.exitPointerLock?.()
      tool.current = null
      moverObraIdRef.current = null
      setConfirmarVendaId(null)
      setGhostObra(null)
      modoLinhaRef.current = false
      setModoLinhaBlocos(false)
      setPreviewLinha(null)
      modoConsagrarRef.current = null
      setModoConsagrar(null)
      setPainelBlocosAberto(true)
      const proximo = modoBlocoRef.current === 'adicionar' ? null : 'adicionar'
      modoBlocoRef.current = proximo
      setModoBloco(proximo)
      setFerramenta(proximo ? `Modo Bloco: Adicionar (${SPEC_BLOCO_MATERIAL[materialBlocoRef.current].nome})` : '')
      if (!proximo) {
        voxelAlvoRef.current = null
        setGhostBloco(null)
      }
      return
    }
    if (acao === 'blocoRemover') {
      if (!garantirConstrutorParaEdicao()) return
      document.exitPointerLock?.()
      tool.current = null
      moverObraIdRef.current = null
      setConfirmarVendaId(null)
      setGhostObra(null)
      modoLinhaRef.current = false
      setModoLinhaBlocos(false)
      setPreviewLinha(null)
      modoConsagrarRef.current = null
      setModoConsagrar(null)
      setPainelBlocosAberto(true)
      const proximo = modoBlocoRef.current === 'remover' ? null : 'remover'
      modoBlocoRef.current = proximo
      setModoBloco(proximo)
      setFerramenta(proximo ? 'Modo Bloco: Remover' : '')
      if (!proximo) {
        voxelAlvoRef.current = null
        setGhostBloco(null)
      }
      return
    }
    if (acao === 'muralhaLinha') {
      if (!modoLinhaRef.current && !garantirConstrutorParaEdicao()) return
      document.exitPointerLock?.()
      tool.current = null
      moverObraIdRef.current = null
      setConfirmarVendaId(null)
      setGhostObra(null)
      setPainelBlocosAberto(false)
      modoBlocoRef.current = null
      setModoBloco(null)
      setGhostBloco(null)
      modoConsagrarRef.current = null
      setModoConsagrar(null)
      const proximo = !modoLinhaRef.current
      modoLinhaRef.current = proximo
      setModoLinhaBlocos(proximo)
      setPreviewLinha(null)
      setFerramenta(proximo ? `Linha 360° (${alturaLinhaRef.current}b · ${SPEC_BLOCO_MATERIAL[materialBlocoRef.current].nome})` : '')
      if (proximo) publicar(definirOlhar(sim.current, 'imperio'))
      return
    }
    if (acao === 'consagrar') {
      if (!modoConsagrarRef.current && !garantirConstrutorParaEdicao()) return
      document.exitPointerLock?.()
      tool.current = null
      moverObraIdRef.current = null
      setConfirmarVendaId(null)
      setGhostObra(null)
      setPainelBlocosAberto(false)
      modoBlocoRef.current = null
      setModoBloco(null)
      setGhostBloco(null)
      modoLinhaRef.current = false
      setModoLinhaBlocos(false)
      setPreviewLinha(null)
      const proximo: PecaId | null = modoConsagrarRef.current ? null : 'torre'
      modoConsagrarRef.current = proximo
      setModoConsagrar(proximo)
      setFerramenta(proximo ? 'Consagrar: escolha o tipo e clique na estrutura' : '')
      return
    }
    if (acao === 'menuMinimapas') {
      setMenuMiniAberto((aberto) => !aberto)
      return
    }
    if (acao === 'minimapaAtual' || acao === 'minimapaAlguns' || acao === 'minimapaTodos') {
      const politica = acao === 'minimapaAtual' ? 'atual' : acao === 'minimapaTodos' ? 'todos' : 'alguns'
      atlasRef.current = definirPoliticaMinimapas(atlasRef.current, politica)
      sim.current = estadoCena(atlasRef.current)
      publicar(sim.current)
      setMapaTick((valor) => valor + 1)
    }
  }

  const evoluirDoPainel = () => {
    const id = painelObraRef.current
    if (id == null) return
    const antes = sim.current.obras.find((obra) => obra.id === id)
    if (!antes) return
    const prox = evoluir(sim.current, id)
    publicar(prox)
    const depois = prox.obras.find((obra) => obra.id === id)
    if (depois && depois.nivel > antes.nivel) {
      setFerramenta(`${META_INTENCOES[depois.tipo].titulo} (Nv. ${depois.nivel})`)
      setPower(`${META_INTENCOES[depois.tipo].titulo} evoluiu para Nv. ${depois.nivel}!`)
    } else {
      setPower(motivoDeNaoEvoluir(sim.current, id))
    }
  }
  evoluirPainelRef.current = evoluirDoPainel
  confirmarRef.current = confirmarIntencao

  const acionarVarredura = () => {
    desbloquearAudioCombate()
    if (!podeUsarVarredura(sim.current)) {
      const falta = Math.ceil(sim.current.varreduraCooldown ?? 0)
      setPower(`Varredura recarregando (${falta}s)`)
      return
    }
    const prox = ativarVarreduraTatica(sim.current)
    publicar(prox)
    tocarSomVarredura()
    setPower('📡 Varredura Tática: névoa revelada em 26 m por 8s!')
  }
  acionarVarreduraRef.current = acionarVarredura

  const selecionarTodoExercito = () => {
    const todas = sim.current.unidades
      .filter((u) => u.lado === 'aliado' && u.hp > 0)
      .map((u) => u.id)
    definirSelecao(todas)
    if (todas.length > 0) {
      setHeroiEscolhido(false)
      setFerramenta(`Exército completo (${todas.length})`)
      setPower(`F2: ${todas.length} tropa(s) aliada(s) selecionada(s)`)
    } else {
      setPower('F2: nenhuma tropa aliada viva neste mapa')
    }
  }
  selecionarTodoExercitoRef.current = selecionarTodoExercito

  const cicloDiaHud = estadoDiaNoite(hud.bioma, hud.tempo)
  useEffect(() => {
    if (!PARTIDA.diaNoite.ativo) return
    const anterior = ultimaFaseDiaRef.current
    ultimaFaseDiaRef.current = cicloDiaHud.fase
    if (anterior === null || anterior === cicloDiaHud.fase) return
    if (cicloDiaHud.fase === 'noite') {
      tocarSomAnoitecer()
      setPower(`🌙 Noite ${cicloDiaHud.numeroDia} caiu! Fogueiras protegem contra a fauna selvagem.`)
    } else if (cicloDiaHud.fase === 'amanhecer') {
      tocarSomAmanhecer()
      setPower(`🌅 Amanhecer do Dia ${cicloDiaHud.numeroDia}! O sol dispersa as feras noturnas.`)
    }
  }, [cicloDiaHud.fase, cicloDiaHud.numeroDia])

  const temMinaPronta = hud.obras.some(
    (obra) => obra.lado !== 'inimigo' && obra.tipo === 'mina' && obra.hp > 0 && !obraEmConstrucao(obra),
  )
  const noSubsoloHud = !hud.semCorpo && hud.heroi.y < -0.9

  return (
    <div
      ref={shellRef}
      className={celular ? 'ilha-shell ilha-celular' : 'ilha-shell'}
      onMouseDown={(event) => {
        if (event.button === 1 && (sim.current.olhar === 'imperio' || sim.current.semCorpo)) {
          event.preventDefault()
        }
      }}
      onContextMenu={(event) => event.preventDefault()}
      onPointerLeave={() => {
        cursorBordaRef.current = null
      }}
      onWheel={(event) => {
        if (modalOpen.current) return
        const target = event.target as HTMLElement | null
        if (target?.closest('.ilha-painel-obra, .ilha-modal, .ilha-modal-ressurreicao, .ilha-caderno')) return
        if (sim.current.olhar === 'imperio' && !sim.current.posse) {
          cam.current = aplicarZoomCameraImperio(cam.current, event.deltaY)
          return
        }
        if (PARTIDA.combate.arsenalAtivo && !sim.current.posse && !sim.current.semCorpo) {
          const armaAtual = armaValida(sim.current.armaAtiva ?? 'carabina')
          if (armaAtual === 'sniper' && adsAtivoRef.current) {
            const delta = event.deltaY < 0 ? 1 : -1
            const proxZoom = Math.max(0, Math.min(2, zoomIndiceRef.current + delta)) as 0 | 1 | 2
            if (proxZoom !== zoomIndiceRef.current) {
              alterarAds(true, proxZoom)
              tocarSomTrocaArma()
            }
          } else if (armasPermitidasParaClasse(sim.current.heroi.classe).length > 1) {
            selecionarArma(proximaArma(armaAtual, event.deltaY > 0 ? 1 : -1))
          }
        }
      }}
      onPointerDown={(event) => {
        const target = event.target as HTMLElement
        if (
          target.closest(
            'button, .ilha-modal, .ilha-modal-ressurreicao, .ilha-banner-ressurreicao, .ilha-herois-barra, .ilha-posse-banner, .ilha-caderno, .ilha-confirmar-card, .ilha-acoes-campo, .ilha-olhar, .ilha-barra, .ilha-minimapa, .ilha-base, .ilha-construcoes, .ilha-ferramentas, .ilha-barra-contextual, .ilha-painel-obra, .ilha-arsenal-barra, .ilha-army',
          )
        )
          return
        const canvasEl = shellRef.current?.querySelector('canvas')
        if (canvasEl) {
          const rectCanvas = canvasEl.getBoundingClientRect()
          if (rectCanvas.width > 0 && rectCanvas.height > 0) {
            cursorNdcRef.current = {
              x: ((event.clientX - rectCanvas.left) / rectCanvas.width) * 2 - 1,
              y: -((event.clientY - rectCanvas.top) / rectCanvas.height) * 2 + 1,
            }
          }
        }
        const toque = event.pointerType === 'touch'
        if (toque) setCelular(true)
        if (toque) {
          // A malha da obra marca o ponteiro também no toque. O container LÊ o marcador e o consome (zera), e um dedo
          // que caiu numa obra nossa abre o painel pelo `onClick` da malha: NÃO vira manche nem arrasto de câmera
          // (F2-D4, medido em toque real: tocar a obra na metade esquerda armava o joystick). Sem `preventDefault`
          // aqui, para o navegador seguir com o `click` que abre o painel.
          const retangulo = event.currentTarget.getBoundingClientRect()
          const localX = event.clientX - retangulo.left
          const destino = destinoDoToque({
            marcadoPelaObra: ponteiroDaObraRef.current,
            pointerId: event.pointerId,
            x: localX,
            largura: retangulo.width,
            olhar: sim.current.posse ? sim.current.posse.modo : sim.current.olhar,
            semCorpo: sim.current.semCorpo && !sim.current.posse,
          })
          ponteiroDaObraRef.current = null
          if (destino === 'obra') return
          if (destino === 'manche') {
            event.preventDefault()
            stickPonteiro.current = event.pointerId
            stickOrigem.current = { x: event.clientX, y: event.clientY }
            keys.current.eixoX = 0
            keys.current.eixoY = 0
            if (stickEl.current) {
              stickEl.current.classList.add('ativo')
              stickEl.current.style.left = `${event.clientX - retangulo.left}px`
              stickEl.current.style.top = `${event.clientY - retangulo.top}px`
            }
            if (knobEl.current) knobEl.current.style.transform = 'translate(0px, 0px)'
            return
          }
          if (destino === 'imperio') {
            if (modoBlocoRef.current || modoConsagrarRef.current) {
              blocoPonteiro.current = {
                pointerId: event.pointerId,
                x0: event.clientX,
                y0: event.clientY,
                arrastou: false,
                button: event.button,
              }
            }
            return
          }
          event.preventDefault()
          lookDrag.current = { x: event.clientX, y: event.clientY }
          lookPonteiro.current = event.pointerId
          if (modoBlocoRef.current || modoConsagrarRef.current) {
            blocoPonteiro.current = {
              pointerId: event.pointerId,
              x0: event.clientX,
              y0: event.clientY,
              arrastou: false,
              button: event.button,
            }
          }
          return
        }
        // A malha da obra nossa roda ANTES deste handler e marca o ponteiro. Consome AQUI, antes de qualquer retorno
        // antecipado: um mouse tem sempre o mesmo `pointerId`, e o marcador que sobrava (retorno do império, de
        // «Observando» ou de um modo de edição) engolia o 1º tiro depois (OBS-F2-4, medido: 0 tiros contra 1).
        const ponteiroDaObra = ponteiroDaObraRef.current === event.pointerId
        ponteiroDaObraRef.current = null
        if (sim.current.olhar === 'imperio' || (sim.current.semCorpo && !sim.current.posse)) {
          if (event.button === 1 || event.button === 2) {
            if (event.button === 1) {
              event.preventDefault()
              cursorBordaRef.current = null
            }
            imperioOrbitDrag.current = {
              pointerId: event.pointerId,
              button: event.button,
              x0: event.clientX,
              y0: event.clientY,
              lastX: event.clientX,
              arrastou: event.button === 1,
            }
            return
          }
          if ((modoBlocoRef.current || modoConsagrarRef.current) && event.button === 0) {
            blocoPonteiro.current = {
              pointerId: event.pointerId,
              x0: event.clientX,
              y0: event.clientY,
              arrastou: false,
              button: event.button,
            }
          }
          return
        }
        if (modoBlocoRef.current || modoConsagrarRef.current) {
          lookDrag.current = { x: event.clientX, y: event.clientY }
          lookPonteiro.current = event.pointerId
          blocoPonteiro.current = {
            pointerId: event.pointerId,
            x0: event.clientX,
            y0: event.clientY,
            arrastou: false,
            button: event.button,
          }
          return
        }
        if (event.button === 2 && !sim.current.derrota && !sim.current.posse && !sim.current.semCorpo && PARTIDA.combate.arsenalAtivo) {
          event.preventDefault()
          desbloquearAudioCombate()
          alterarAds(!adsAtivoRef.current)
          lookDrag.current = { x: event.clientX, y: event.clientY }
          lookPonteiro.current = event.pointerId
          if (!ponteiroDaObra) pedirLock(event.currentTarget.querySelector('canvas'))
          return
        }
        if (event.button === 0 && !sim.current.derrota && !ponteiroDaObra) {
          segurandoTiro.current = true
          tiroPonteiro.current = event.pointerId
          executarDisparoJogador()
        }
        lookDrag.current = { x: event.clientX, y: event.clientY }
        lookPonteiro.current = event.pointerId
        // Clique na obra abre o painel: o pointer lock esconderia o cursor e impediria de clicar nele.
        if (!ponteiroDaObra) pedirLock(event.currentTarget.querySelector('canvas'))
      }}
    >
      <Canvas
        shadows={PARTIDA.visualPbrHabilitado && specQualidade.sombrasAtivas}
        dpr={[1, specQualidade.dprMax]}
        gl={{
          antialias: true,
          powerPreference: 'high-performance',
          toneMapping: TOM_DO_JOGO,
          toneMappingExposure: 1.06,
        }}
        camera={{ position: [0, 6, -8], fov: 55 }}
        onCreated={({ gl }) => {
          gl.domElement.addEventListener(
            'webglcontextlost',
            (ev) => {
              ev.preventDefault()
              const protegido = aplicarContextLost(estadoQualidadeRef.current)
              estadoQualidadeRef.current = protegido
              setEstadoQualidade(protegido)
              setPower('Qualidade reduzida para Leve para proteger a GPU')
            },
            false,
          )
        }}
      >
        <PosProcessamento spec={specQualidade} tom={TOM_DO_JOGO} contextoPerdido={estadoQualidade.contextLost} />
        <Cena
          sim={sim}
          specQualidade={specQualidade}
          projetarNdcRef={projetarNdcRef}
          onResetCameraImperio={() => setPower('Câmera do Império reiniciada')}
          onAutoQualidadeFrame={(emaMs, dtSeg) => {
            const prox = passoAutoQualidade(estadoQualidadeRef.current, emaMs, dtSeg)
            if (prox.efetiva !== estadoQualidadeRef.current.efetiva) {
              estadoQualidadeRef.current = prox
              setEstadoQualidade(prox)
            } else {
              estadoQualidadeRef.current = prox
            }
          }}
          timeScale={timeScale}
          keys={keys}
          cam={cam}
          rotacaoBotaoRef={rotacaoBotaoRef}
          cursorBordaRef={cursorBordaRef}
          onBussolaImperio={setBussolaImperio}
          tool={tool}
          moverObraIdRef={moverObraIdRef}
          rallyObraIdRef={rallyObraIdRef}
          painelObraId={painelObraId}
          dragou={dragou}
          selectedIds={selectedIds}
          modoBloco={modoBloco}
          modoBlocoRef={modoBlocoRef}
          obraBlocoAlvoIdRef={obraBlocoAlvoIdRef}
          ponteiroDaObraRef={ponteiroDaObraRef}
          materialBlocoRef={materialBlocoRef}
          modoLinhaRef={modoLinhaRef}
          alturaLinhaRef={alturaLinhaRef}
          modoConsagrarRef={modoConsagrarRef}
          cursorNdcRef={cursorNdcRef}
          voxelAlvoRef={voxelAlvoRef}
          resolverAlvoSyncRef={resolverAlvoSyncRef}
          resolverBlocoConsagrarSyncRef={resolverBlocoConsagrarSyncRef}
          ghostBloco={ghostBloco}
          onGhostBloco={setGhostBloco}
          ghostObra={ghostObra}
          onGhostObra={setGhostObra}
          previewLinha={previewLinha}
          onPreviewLinha={setPreviewLinha}
          onConcluirLinha={(x0, z0, x1, z1) => {
            const st = sim.current
            const mat = materialBlocoRef.current
            const alt = alturaLinhaRef.current
            const plano = planejarLinhaNoEstado(st, x0, z0, x1, z1, alt, mat)
            if (plano.celulas.length === 0) return
            if (!temRecursoParaMaterial({ madeira: st.madeira, lingotes: st.lingotes, ouro: st.ouro }, mat, plano.celulas.length)) {
              setPower(`Precisa ${plano.custoTotal} ${SPEC_BLOCO_MATERIAL[mat].nome} para erguer esta linha`)
              return
            }
            publicar(construirLinhaBlocos(st, x0, z0, x1, z1, alt, mat))
            setPower(`Linha erguida: ${plano.celulas.length} blocos de ${SPEC_BLOCO_MATERIAL[mat].nome}`)
          }}
          onMiraAlvo={setMiraAlvo}
          adsAtivoRef={adsAtivoRef}
          zoomIndiceRef={zoomIndiceRef}
          folegoPresoRef={folegoPresoRef}
          folegoRatioRef={folegoRatioRef}
          fovAtualRef={fovAtualRef}
          raioCameraRef={raioCameraRef}
          sniperCorredorAtivoRef={sniperCorredorAtivoRef}
          corredorSniperRef={corredorSniperRef}
          sniperAdsAtivo={
            adsAtivo &&
            PARTIDA.combate.arsenalAtivo &&
            !tatico &&
            !hud.posse &&
            !hud.semCorpo &&
            armaValida(hud.armaAtiva ?? 'carabina') === 'sniper'
          }
          corredorSniper={corredorSniper}
          onCorredorSniperChange={setCorredorSniper}
          onMiraDetalhada={setMiraDetalhada}
          onNovosEventosCombate={processarNovosEventosCombate}
          onFolegoHud={setFolegoRatio}
          ladoOmbroRef={ladoOmbroRef}
          onPedirSubsolo={() => {
            if (!modoBlocoRef.current && !modoLinhaRef.current && !modoConsagrarRef.current) setIntencao('subsolo')
          }}
          onHud={(state) => {
            const corpo = fichaEm(atlasRef.current, atlasRef.current.heroiI, atlasRef.current.heroiJ)
            const camada = camadaMini.current
            if (corpo && camada) {
              const escala = miniEscala.current
              const hx = atlasRef.current.heroiI * PARTIDA.ladoMapa + corpo.state.heroi.x
              const hz = atlasRef.current.heroiJ * PARTIDA.ladoMapa + corpo.state.heroi.z
              camada.style.transform = `translate(${84 - hx * escala}px, ${84 + hz * escala}px)`
            }
            const ativaHud = contaAtivaRef.current
            if (state.altar && ativaHud && !ativaHud.resolvida && state.altar.erros > ativaHud.erros) {
              const syncErro: ContaAtiva = {
                ...ativaHud,
                erros: state.altar.erros,
                diagnosticoAtual: state.altar.aviso ?? ativaHud.diagnosticoAtual,
              }
              contaAtivaRef.current = syncErro
              setContaAtiva(syncErro)
              registrarEventoEstudo({
                tipo: 'erro_alternativa',
                quando: Date.now(),
                itemId: ativaHud.desafio.id,
                origem: ativaHud.desafio.origem,
                temaId: ativaHud.desafio.temaId,
                grau: ativaHud.desafio.grau,
                alternativaId: 'piso_3d',
                tempoDesdeAberturaMs: Math.max(0, Math.round(performance.now() - ativaHud.abertaEmMs)),
              })
            }
            if (state.altar?.resolvido && ativaHud && !ativaHud.gravada) {
              const errosAltar = state.altar.erros
              const tempoTotalMs = Math.max(0, Math.round(performance.now() - ativaHud.abertaEmMs))
              const ganho = state.altar.ganhoVida
              const textoGanho = textoDaContaComErros(
                textoGanhoDaConta(0, ganho === undefined ? Number.NaN : ganho, state.altar.ganhoCredito ?? 0),
                errosAltar,
              )
              const corretaAlt = ativaHud.desafio.alternativas.find((a) => a.correta)
              const resolvidaHud: ContaAtiva = {
                ...ativaHud,
                erros: errosAltar,
                resolvida: true,
                gravada: true,
                diagnosticoAtual: corretaAlt?.diagnosticoPt ?? 'Conta resolvida pelo piso 3D!',
                ultimoGanhoPt: textoGanho,
              }
              contaAtivaRef.current = resolvidaHud
              setContaAtiva(resolvidaHud)
              registrarEventoEstudo({
                tipo: 'acerto',
                quando: Date.now(),
                itemId: ativaHud.desafio.id,
                assinatura: ativaHud.desafio.assinatura,
                origem: ativaHud.desafio.origem,
                temaId: ativaHud.desafio.temaId,
                grau: ativaHud.desafio.grau,
                errosNaConta: errosAltar,
                maiorDicaUsada: ativaHud.dicasAbertas,
                tempoTotalMs,
                fatorBuff: fatorDoBuff(errosAltar),
              })
              gravarContaV1(ativaHud.desafio, errosAltar, tempoTotalMs)
              setPower(textoGanho)
            }
            if (
              segurandoTiro.current &&
              state.olhar !== 'imperio' &&
              (!state.semCorpo || Boolean(state.posse)) &&
              !state.derrota &&
              state.heroi.shootCooldown <= 0
            ) {
              executarDisparoJogador()
            } else {
              sincronizarHud(state)
            }
          }}
          onGround={(x, z) => {
            if (!podeComandar()) return
            if (tool.current) {
              const check = podeFundarEm(sim.current, tool.current, x, z, {
                cobrarRecursos: true,
                exigirRevelado: true,
                exigirConstrutor: true,
              })
              if (!check.ok) {
                if (check.motivo) setPower(check.motivo)
                return
              }
              publicar(iniciarObra(sim.current, tool.current, x, z))
              tool.current = null
              setGhostObra(null)
              setFerramenta('')
              return
            }
            if (moverObraIdRef.current !== null) {
              const idMover = moverObraIdRef.current
              const obraAlvo = sim.current.obras.find((o) => o.id === idMover && o.hp > 0 && o.lado !== 'inimigo')
              if (!obraAlvo) {
                moverObraIdRef.current = null
                setGhostObra(null)
                setFerramenta('')
                return
              }
              const check = podeMoverObraEm(sim.current, idMover, x, z, { exigirRevelado: true })
              if (!check.ok) {
                if (check.motivo) setPower(check.motivo)
                return
              }
              publicar(moverObra(sim.current, idMover, x, z, { exigirRevelado: true }))
              moverObraIdRef.current = null
              setGhostObra(null)
              setFerramenta('')
              setPower(
                PARTIDA.construcaoManual.ativo
                  ? `🔨 ${META_INTENCOES[obraAlvo.tipo].titulo} desmontada! Construtor enviado para remontar (${tempoRelocacaoObra(obraAlvo.tipo)}s)`
                  : `${META_INTENCOES[obraAlvo.tipo].titulo} movida`,
              )
              return
            }
            if (rallyObraIdRef.current !== null) {
              const idRally = rallyObraIdRef.current
              rallyObraIdRef.current = null
              publicar(definirRallyPoint(sim.current, idRally, x, z))
              setFerramenta('')
              setPower('Ponto de encontro definido!')
              return
            }
            if (executarModoOrdemCursor(x, z)) {
              return
            }
            if (modoMoverTouchRef.current) {
              executarOrdemChao(x, z)
              setModoMoverTouch(false)
              return
            }
            const proxima = selecionarAoClicarChaoVazio({ heroi: heroiEscolhido, tropas: selected.current }, false)
            definirSelecao(proxima.tropas)
            setHeroiEscolhido(proxima.heroi)
            evoluirId.current = null
            setFerramenta('')
            setIntencao(null)
          }}
          onGroundOrder={(x, z) => {
            if (
              !podeComandar() ||
              modoBlocoRef.current ||
              modoLinhaRef.current ||
              modoConsagrarRef.current ||
              tool.current ||
              moverObraIdRef.current !== null
            ) {
              return
            }
            executarOrdemChao(x, z)
          }}
          onUnit={(id, lado, shiftKey) => {
            if (
              !podeComandar() ||
              modoBlocoRef.current ||
              modoLinhaRef.current ||
              modoConsagrarRef.current ||
              moverObraIdRef.current !== null
            ) {
              return
            }
            const unidade = sim.current.unidades.find((item) => item.id === id)
            if (!unidade || unidade.hp <= 0 || (lado === 'inimigo' && !inimigoVisivel(sim.current, unidade))) return
            if (rallyObraIdRef.current !== null) {
              setPower('Clique no chão para definir o Ponto de Encontro do Quartel (Esc cancela)')
              return
            }
            if (lado === 'aliado') {
              const agora = performance.now()
              const anterior = ultimoCliqueUnidadeRef.current
              const ehDuploClique = anterior !== null && anterior.id === id && agora - anterior.tempoMs <= 320
              if (ehDuploClique) {
                ultimoCliqueUnidadeRef.current = null
                const noViewport = selecionarMesmoTipoNoViewport(
                  sim.current.unidades,
                  id,
                  projetarNdcRef.current,
                )
                const proximas = shiftKey
                  ? Array.from(new Set([...selected.current, ...noViewport]))
                  : noViewport
                setHeroiEscolhido(shiftKey ? heroiEscolhido : false)
                setModoMoverTouch(false)
                evoluirId.current = null
                definirSelecao(proximas)
                setFerramenta(`${proximas.length} do mesmo tipo`)
                return
              }
              ultimoCliqueUnidadeRef.current = { id, tempoMs: agora }
              const proxima = selecionarAoClicarUnidade({ heroi: heroiEscolhido, tropas: selected.current }, id, Boolean(shiftKey))
              setHeroiEscolhido(proxima.heroi)
              setModoMoverTouch(false)
              evoluirId.current = null
              definirSelecao(proxima.tropas)
              setFerramenta(`${proxima.tropas.length} ${proxima.tropas.length === 1 ? 'selecionado' : 'selecionados'}`)
              return
            }
            if (selected.current.length > 0) {
              publicar(ordenar(sim.current, selected.current, { tipo: 'atacar', alvoId: id }))
            }
            if (heroiEscolhido && !sim.current.semCorpo) {
              publicar(ordenarHeroi(sim.current, { tipo: 'atacar', alvoId: id }))
            }
          }}
          onObra={(id) => {
            if (moverObraIdRef.current !== null) return
            const obra = sim.current.obras.find((item) => item.id === id)
            if (!obra || obra.hp <= 0) return
            if (obra.lado !== 'inimigo') {
              if (modoBlocoRef.current || modoLinhaRef.current || modoConsagrarRef.current) return
              // Partida encerrada: a tela de derrota manda. Painel interativo por cima dela evolui obra de partida
              // que já acabou (OBS-F2-1). A mesma regra do efeito, do Enter e do JSX, com a derrota do corpo.
              if (!painelValido(id, sim.current.obras, estadoCorpo(atlasRef.current).derrota)) return
              evoluirId.current = id
              painelObraRef.current = id
              setPainelObraId(id)
              setConfirmarVendaId(null)
              setFerramenta(`${META_INTENCOES[obra.tipo].titulo} (Nv. ${obra.nivel})`)
              // O painel tem botões: com o mouse preso no canvas (pointer lock) o jogador não alcança nenhum (F2-D5).
              document.exitPointerLock?.()
              return
            }
            if (!podeComandar() || modoBlocoRef.current || modoLinhaRef.current || modoConsagrarRef.current) return
            if (selected.current.length === 0 && (!heroiEscolhido || sim.current.semCorpo)) return
            let atual = sim.current
            if (heroiEscolhido && !atual.semCorpo) atual = ordenarHeroi(atual, { tipo: 'atacarObra', obraId: obra.id })
            if (selected.current.length > 0) atual = ordenar(atual, selected.current, { tipo: 'atacarObra', obraId: obra.id })
            publicar(atual)
          }}
          onRect={(x0, z0, x1, z1, shiftKey) => {
            if (!podeComandar() || modoBlocoRef.current || moverObraIdRef.current !== null) return
            const proxima = selecionarPorRetanguloEstado(
              sim.current,
              { heroi: heroiEscolhido, tropas: selected.current },
              x0,
              z0,
              x1,
              z1,
              Boolean(shiftKey),
            )
            setModoMoverTouch(false)
            evoluirId.current = null
            definirSelecao(proxima.tropas)
            setHeroiEscolhido(proxima.heroi)
            setFerramenta(`${proxima.tropas.length} no retângulo`)
          }}
          onCaixa={setCaixa}
          onHeroi={(shiftKey) => {
            if (!podeComandar() || sim.current.semCorpo || modoBlocoRef.current || moverObraIdRef.current !== null) return
            const proxima = selecionarAoClicarHeroi({ heroi: heroiEscolhido, tropas: selected.current }, Boolean(shiftKey))
            setModoMoverTouch(false)
            evoluirId.current = null
            definirSelecao(proxima.tropas)
            setHeroiEscolhido(proxima.heroi)
            setFerramenta(proxima.heroi ? 'Herói' : '')
          }}
          onSelecionarHeroiSecundario={(heroiId) => {
            const prox = selecionarHeroiAtivo(sim.current, heroiId)
            if (prox === sim.current) return
            if (!ehClasseConstrutor(prox.heroi.classe)) {
              desativarModosMinecraft()
              tool.current = null
              setGhostObra(null)
            }
            publicar(prox)
            setHeroiEscolhido(true)
            setPower(`${SPEC_HEROI[prox.heroi.classe ?? 'construtor'].tituloPt} ativo`)
          }}
          heroiEscolhido={heroiEscolhido}
          atlas={atlasRef}
          mapa={`${atlasRef.current.cenaI},${atlasRef.current.cenaJ}`}
          onQuadro={(texto) => {
            const indice = `${atlasRef.current.cenaI},${atlasRef.current.cenaJ}`
            if (mapaInteracao.current !== indice) {
              mapaInteracao.current = indice
              limparInteracao(!sim.current.semCorpo)
              setHud(sim.current)
            }
            if (texto === quadro.current) return
            quadro.current = texto
            setMapaTick((valor) => valor + 1)
          }}
        />
      </Canvas>
      <div className="ilha-hud">
        <div className="ilha-barra">
          <button
            type="button"
            className={(!hud.semCorpo || Boolean(hud.posse)) && (hud.posse ? hud.posse.modo === 'primeira' : hud.olhar === 'primeira') ? 'ativo' : undefined}
            aria-pressed={(!hud.semCorpo || Boolean(hud.posse)) && (hud.posse ? hud.posse.modo === 'primeira' : hud.olhar === 'primeira')}
            data-testid="ilha-olhar-primeira"
            onClick={() => irParaOlhar('primeira')}
          >
            Primeira
          </button>
          <button
            type="button"
            className={(!hud.semCorpo || Boolean(hud.posse)) && (hud.posse ? hud.posse.modo === 'terceira' : hud.olhar === 'terceira') ? 'ativo' : undefined}
            aria-pressed={(!hud.semCorpo || Boolean(hud.posse)) && (hud.posse ? hud.posse.modo === 'terceira' : hud.olhar === 'terceira')}
            data-testid="ilha-olhar-terceira"
            onClick={() => irParaOlhar('terceira')}
          >
            Terceira
          </button>
          <button
            type="button"
            className={(hud.semCorpo && !hud.posse) || (!hud.posse && hud.olhar === 'imperio') ? 'ativo' : undefined}
            aria-pressed={(hud.semCorpo && !hud.posse) || (!hud.posse && hud.olhar === 'imperio')}
            data-testid="ilha-olhar-imperio"
            onClick={() => irParaOlhar('imperio')}
          >
            Império
          </button>
          <span className={hud.semCorpo && !hud.posse ? 'ilha-obs-sem-corpo' : undefined} data-testid="ilha-olhar">
            {hud.posse
              ? `${olharNome(hud.posse.modo)} · Posse`
              : hud.semCorpo
                ? 'Observando · Império'
                : olharNome(hud.olhar)}
          </span>
        </div>
        <SeloDeVida vida={corpoAtual.heroi.army} />
        {(corpoAtual.heroi.invulneravelRestante ?? 0) > 0 && !derrotado && (
          <div className="ilha-escudo-badge" data-testid="ilha-escudo-ressurreicao">
            🛡️ Escudo {Math.ceil(corpoAtual.heroi.invulneravelRestante ?? 0)}s
          </div>
        )}
        {(() => {
          const heroisLista = listarHerois(hud)
          const heroisVivosLista = heroisLista.filter((h) => h.vivo && h.army > 0)
          const ativoId = hud.heroiAtivoId ?? 0
          const ativoObj = heroisLista.find((h) => h.id === ativoId)
          const ehConstrutor = Boolean(ativoObj && ativoObj.vivo && SPEC_HEROI[ativoObj.classe].capacidadeConstrutor)
          if (heroisVivosLista.length <= 1 && !ehConstrutor) return null
          return (
            <div className="ilha-herois-barra" data-testid="ilha-herois-barra">
              {heroisVivosLista.length > 1 &&
                heroisVivosLista.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    className={h.id === ativoId ? 'ilha-chip ativo' : 'ilha-chip'}
                    data-testid={`ilha-heroi-btn-${h.classe}`}
                    onClick={() => {
                      const prox = selecionarHeroiAtivo(sim.current, h.id)
                      if (prox !== sim.current) {
                        if (!ehClasseConstrutor(prox.heroi.classe)) {
                          desativarModosMinecraft()
                          tool.current = null
                          setGhostObra(null)
                        }
                        publicar(prox)
                        setPower(`${SPEC_HEROI[h.classe].tituloPt} selecionado`)
                      }
                    }}
                  >
                    {h.classe === 'ataque' ? '⚔️ Ataque' : h.classe === 'tanque' ? '🛡️ Tanque' : '🔨 Construtor'} ({h.army})
                  </button>
                ))}
              {ehConstrutor && (
                <>
                  <button
                    type="button"
                    className="ilha-chip"
                    data-testid="ilha-construtor-coletar"
                    onClick={() => {
                      const rec = sim.current.recursos
                        .filter((r) => r.hp > 0 && r.yBase >= -0.5)
                        .sort(
                          (a, b) =>
                            Math.hypot(a.x - sim.current.heroi.x, a.z - sim.current.heroi.z) -
                            Math.hypot(b.x - sim.current.heroi.x, b.z - sim.current.heroi.z),
                        )[0]
                      if (!rec) {
                        setPower('Nenhum recurso próximo para coletar')
                        return
                      }
                      publicar(ordenarConstrutorColetar(sim.current, ativoId, rec.id))
                      setPower('Construtor coletando recurso')
                    }}
                  >
                    🪵 Coletar
                  </button>
                  <button
                    type="button"
                    className="ilha-chip"
                    data-testid="ilha-construtor-reparar"
                    onClick={() => {
                      const danificada = sim.current.obras
                        .filter((o) => o.lado !== 'inimigo' && (o.hp < o.maxHp || o.hp <= 0))
                        .sort(
                          (a, b) =>
                            Math.hypot(a.x - sim.current.heroi.x, a.z - sim.current.heroi.z) -
                            Math.hypot(b.x - sim.current.heroi.x, b.z - sim.current.heroi.z),
                        )[0]
                      if (!danificada) {
                        setPower('Nenhuma obra danificada para reparar')
                        return
                      }
                      publicar(ordenarConstrutorReparar(sim.current, ativoId, danificada.id))
                      setPower('Construtor reparando obra')
                    }}
                  >
                    🔧 Reparar
                  </button>
                </>
              )}
            </div>
          )
        })()}
        {/* O STATUS DA BASE virou uma lista VERTICAL que abre ao clicar (pedido do usuário, 23/11: «o status dos seus edifícios não é pra ficar mostrando horizontalmente [...] um filtro vertical que ao clicar aparece as suas
            construções e o que você quer evoluir»). A linha horizontal antiga («Núcleo nível 1 · vida · tropas · ... · Torre Nv. 1 · Quartel Nv. 1 ...») cortava o que passava de ~900 px; os avisos dela (sem caminho, núcleo inimigo
            destruído, dragão, obra frágil, «Leva em Xs») continuam, agora no topo do painel aberto. A lógica é de `listaDeConstrucoes.ts`; o preço e o ganho de cada nível, de `evolucaoObra.ts`. */}
        <PainelDeConstrucoes
          obras={hud.obras}
          recursos={{ credito: hud.credito, madeira: hud.madeira, ouro: hud.ouro }}
          resumo={{
            tropas: tropasVivas.length,
            emOrdens,
            emVigia,
            levaEm:
              nucleoQualquer && nucleoQualquer.hp > 0 && hud.obras.some((obra) => obra.lado === 'inimigo' && obra.tipo === 'nucleo' && obra.hp > 0)
                ? PARTIDA.ondaPeriodo - hud.ondaRelogio
                : null,
            dragao: Boolean(dragaoVivo),
            semCaminho: hud.unidades.some((unidade) => unidade.rota?.semCaminho),
            nucleoInimigoCaiu: hud.obras.some((obra) => obra.lado === 'inimigo' && obra.tipo === 'nucleo' && obra.hp <= 0),
          }}
          aoEvoluir={(id) => {
            const antes = sim.current.obras.find((obra) => obra.id === id)
            const prox = evoluir(sim.current, id)
            publicar(prox)
            const depois = prox.obras.find((obra) => obra.id === id)
            if (antes && depois && depois.nivel > antes.nivel) {
              setFerramenta(`${META_INTENCOES[depois.tipo].titulo} (Nv. ${depois.nivel})`)
              setPower(`${META_INTENCOES[depois.tipo].titulo} evoluiu para Nv. ${depois.nivel}!`)
            } else {
              setPower(motivoDeNaoEvoluir(sim.current, id))
            }
          }}
        />
        <div className="ilha-enemies" data-testid="ilha-recursos">
          Licenças {hud.credito} · Madeira {hud.madeira} · Ouro {hud.ouro}
          {hud.lingotes > 0 ? ` · Lingotes ${hud.lingotes} resto ${hud.resto}` : ''}
          {hud.heroi.carregandoKg > 0 ? ` · Pedra ${hud.heroi.carregandoKg} kg` : ''}
          {noSubsoloHud ? ' · Subsolo' : ''}
          {modoBloco ? ` · Blocos (${modoBloco} · ${SPEC_BLOCO_MATERIAL[materialBloco].nome})` : ''}
          {modoLinhaBlocos ? ` · Linha 360° (${alturaLinha}b · ${SPEC_BLOCO_MATERIAL[materialBloco].nome})` : ''}
          {modoConsagrar ? ` · Consagrar (${modoConsagrar})` : ''}
        </div>
        <div className="ilha-compass" data-testid="ilha-bussola">
          {tatico ? bussolaImperio : compassLetter(hud.heroi.yaw)}
        </div>
        {PARTIDA.diaNoite.ativo && (() => {
          const rotuloFase =
            cicloDiaHud.fase === 'noite'
              ? 'Noite'
              : cicloDiaHud.fase === 'entardecer'
                ? 'Entardecer'
                : cicloDiaHud.fase === 'amanhecer'
                  ? 'Amanhecer'
                  : 'Dia'
          return (
            <div
              className={`ilha-relogio-dia fase-${cicloDiaHud.fase}`}
              data-testid="ilha-relogio-dia"
              aria-label={`Ciclo ${rotuloFase} Dia ${cicloDiaHud.numeroDia} ${cicloDiaHud.horaTexto}`}
            >
              {cicloDiaHud.fase === 'noite'
                ? '🌙'
                : cicloDiaHud.fase === 'entardecer'
                  ? '🌅'
                  : cicloDiaHud.fase === 'amanhecer'
                    ? '🌄'
                    : '☀️'}{' '}
              {rotuloFase} {cicloDiaHud.numeroDia} · {cicloDiaHud.horaTexto}
            </div>
          )
        })()}
        <FeedCombateHud itens={feedCombate} />
        <LunetaSniperOverlay
          ativa={emLunetaSniperHud}
          rotuloZoom={rotuloZoomDaArma('sniper', true, zoomIndice)}
          mira={miraDetalhada}
          cenaI={atlasRef.current.cenaI}
          cenaJ={atlasRef.current.cenaJ}
          folegoPreso={folegoPreso}
          folegoRatio={folegoRatio}
        />
        {!tatico && !emLunetaSniperHud && (
          <div
            className={[
              'ilha-mira',
              miraDetalhada.estado === 'critico' ? 'critico' : miraAlvo ? 'alvo' : '',
              armaAtualHud === 'escopeta' ? 'escopeta' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            data-testid="ilha-mira"
          />
        )}
        {!tatico && hitmarker && (
          <div
            key={hitmarker.seq}
            className={hitmarker.tipo === 'critico' ? 'ilha-hitmarker critico' : 'ilha-hitmarker'}
            data-testid="ilha-hitmarker"
          />
        )}
        {!tatico && popupsDano.length > 0 && (
          <div className="ilha-popups-dano" aria-hidden="true">
            {popupsDano.map((p) => (
              <span
                key={p.id}
                className={p.critico ? 'ilha-popup-dano critico' : 'ilha-popup-dano'}
                style={{ transform: `translate(${p.dx}px, ${p.dy}px)` }}
              >
                {p.texto}
              </span>
            ))}
          </div>
        )}
        {!tatico && !derrotado && !hud.posse && !hud.semCorpo && PARTIDA.combate.arsenalAtivo && (
          <div className="ilha-arsenal-barra" data-testid="ilha-arsenal-barra" role="group" aria-label="Arsenal de combate">
            {ORDEM_ARMAS.filter((armaId) => classePodeUsarArma(hud.heroi.classe, armaId)).map((armaId) => (
              <button
                key={armaId}
                type="button"
                className={armaAtualHud === armaId ? 'ilha-arsenal-btn ativo' : 'ilha-arsenal-btn'}
                data-testid={`ilha-arma-${armaId}`}
                title={
                  armasPermitidasParaClasse(hud.heroi.classe).length === 1
                    ? `${SPEC_ARMA[armaId].nomePt} (autodefesa · recrute Herói Ataque no Núcleo para Escopeta e Sniper)`
                    : `${SPEC_ARMA[armaId].nomePt} (X ou roda do mouse)`
                }
                onClick={(event) => {
                  selecionarArma(armaId)
                  event.currentTarget.blur()
                  if (!celular && event.detail > 0) {
                    pedirLock(shellRef.current?.querySelector('canvas') ?? null)
                  }
                }}
              >
                {ehClasseConstrutor(hud.heroi.classe) && armaId === 'carabina'
                  ? 'Carabina Leve'
                  : SPEC_ARMA[armaId].nomePt}
              </button>
            ))}
            {ehClasseConstrutor(hud.heroi.classe) && (
              <button
                type="button"
                className={painelBlocosAberto || modoBloco ? 'ilha-arsenal-btn ativo' : 'ilha-arsenal-btn'}
                data-testid="ilha-btn-blocos-construtor"
                title="Modo Minecraft: construir muralhas, colocar/remover blocos e consagrar edifícios (exclusivo do Construtor)"
                onClick={(event) => {
                  document.exitPointerLock?.()
                  confirmarIntencao('editarBlocos')
                  event.currentTarget.blur()
                }}
              >
                🧱 Blocos
              </button>
            )}
            <button
              type="button"
              className={adsAtivo ? 'ilha-arsenal-btn luneta ativo' : 'ilha-arsenal-btn luneta'}
              data-testid="ilha-btn-ads"
              title="Alternar Mira / Luneta (Botão Direito)"
              onClick={(event) => {
                desbloquearAudioCombate()
                alterarAds(!adsAtivoRef.current)
                event.currentTarget.blur()
                if (!celular && event.detail > 0) {
                  pedirLock(shellRef.current?.querySelector('canvas') ?? null)
                }
              }}
            >
              {armaAtualHud === 'sniper'
                ? adsAtivo
                  ? `Luneta ${rotuloZoomDaArma('sniper', true, zoomIndice)}`
                  : 'Luneta'
                : adsAtivo
                  ? 'Mira ON'
                  : 'Mira'}
            </button>
            {emLunetaSniperHud && (
              <button
                type="button"
                className="ilha-arsenal-btn zoom"
                data-testid="ilha-btn-zoom-sniper"
                title="Alternar ampliação da luneta (3× / 6× / 10×)"
                onClick={(event) => {
                  const prox = ((zoomIndiceRef.current + 1) % 3) as 0 | 1 | 2
                  alterarAds(true, prox)
                  tocarSomTrocaArma()
                  event.currentTarget.blur()
                  if (!celular && event.detail > 0) {
                    pedirLock(shellRef.current?.querySelector('canvas') ?? null)
                  }
                }}
              >
                {rotuloZoomDaArma('sniper', true, ((zoomIndice + 1) % 3) as 0 | 1 | 2)} ▸
              </button>
            )}
            {hud.olhar === 'terceira' && PARTIDA.camera3pOts && (
              <button
                type="button"
                className="ilha-arsenal-btn"
                data-testid="ilha-btn-ombro"
                title="Trocar ombro da câmera 3ª pessoa (V)"
                onClick={(event) => {
                  const proxLado: 1 | -1 = ladoOmbroRef.current === 1 ? -1 : 1
                  ladoOmbroRef.current = proxLado
                  setLadoOmbroHud(proxLado)
                  event.currentTarget.blur()
                  if (!celular && event.detail > 0) {
                    pedirLock(shellRef.current?.querySelector('canvas') ?? null)
                  }
                }}
              >
                {ladoOmbroHud === 1 ? 'Ombro D (V)' : 'Ombro E (V)'}
              </button>
            )}
            <button
              type="button"
              className={(hud.varreduraCooldown ?? 0) > 0 ? 'ilha-arsenal-btn' : 'ilha-arsenal-btn luneta'}
              data-testid="ilha-btn-varredura"
              title="Varredura Tática: revela 26 m de névoa e fauna noturna por 8s (R)"
              onClick={(event) => {
                acionarVarredura()
                event.currentTarget.blur()
                if (!celular && event.detail > 0) {
                  pedirLock(shellRef.current?.querySelector('canvas') ?? null)
                }
              }}
            >
              {(hud.varreduraCooldown ?? 0) > 0 ? `Varredura ${Math.ceil(hud.varreduraCooldown ?? 0)}s` : '📡 Varredura (R)'}
            </button>
          </div>
        )}
        {!tatico && !derrotado && (
          <div className="ilha-acoes-campo" data-testid="ilha-acoes-campo">
            {(temMinaPronta || noSubsoloHud) && (
              <button
                type="button"
                className={noSubsoloHud || intencao === 'subsolo' ? 'ilha-icone-btn ativo' : 'ilha-icone-btn'}
                data-testid="ilha-subsolo"
                aria-label={META_INTENCOES.subsolo.titulo}
                onClick={() => setIntencao('subsolo')}
              >
                <IconeSvg id="subsolo" size={18} />
              </button>
            )}
            <button
              type="button"
              className={painelBlocosAberto || intencao === 'editarBlocos' ? 'ilha-icone-btn ativo' : 'ilha-icone-btn'}
              data-testid="ilha-editar-blocos"
              aria-label={META_INTENCOES.editarBlocos.titulo}
              onClick={() => setIntencao('editarBlocos')}
            >
              <IconeSvg id="editarBlocos" size={18} />
            </button>
            {painelBlocosAberto && (
              <>
                <button
                  type="button"
                  className={modoBloco === 'adicionar' || intencao === 'blocoAdicionar' ? 'ilha-icone-btn ativo' : 'ilha-icone-btn'}
                  data-testid="ilha-bloco-adicionar"
                  aria-label={META_INTENCOES.blocoAdicionar.titulo}
                  onClick={() => setIntencao('blocoAdicionar')}
                >
                  <IconeSvg id="blocoAdicionar" size={18} />
                </button>
                <button
                  type="button"
                  className={modoBloco === 'remover' || intencao === 'blocoRemover' ? 'ilha-icone-btn ativo' : 'ilha-icone-btn'}
                  data-testid="ilha-bloco-remover"
                  aria-label={META_INTENCOES.blocoRemover.titulo}
                  onClick={() => setIntencao('blocoRemover')}
                >
                  <IconeSvg id="blocoRemover" size={18} />
                </button>
                <div className="ilha-subbarra-inline" data-testid="ilha-mat-campo">
                  {(['madeira', 'pedra', 'ouro'] as const).map((mat) => (
                    <button
                      key={mat}
                      type="button"
                      className={materialBloco === mat ? 'ilha-chip ativo' : 'ilha-chip'}
                      data-testid={`ilha-mat-${mat}`}
                      aria-label={`Material ${SPEC_BLOCO_MATERIAL[mat].nome}`}
                      onClick={() => {
                        materialBlocoRef.current = mat
                        setMaterialBloco(mat)
                      }}
                    >
                      {mat === 'madeira' ? 'Mad' : mat === 'pedra' ? 'Ped' : 'Our'}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
        {tatico && !derrotado && (() => {
          const obraPainelCtx =
            painelObraId !== null
              ? hud.obras.find((o) => o.id === painelObraId && o.lado !== 'inimigo' && o.hp > 0)
              : undefined
          const ctxHud = derivarContextoHud({
            qtdTropasSelecionadas: selectedIds.length,
            heroiEscolhido,
            heroiAtivoClasse: hud.heroi.classe,
            obraPainelTipo: obraPainelCtx?.tipo ?? null,
            modoConstruirAberto:
              modoConstruirAberto ||
              Boolean(tool.current) ||
              painelBlocosAberto ||
              modoLinhaBlocos ||
              Boolean(modoConsagrar),
          })
          const construtorOciosoHud = encontrarConstrutorOcioso(hud)
          const vivasCtxSet = new Set(hud.unidades.filter((u) => u.lado === 'aliado' && u.hp > 0).map((u) => u.id))
          return (
            <div className="ilha-barra-contextual" data-testid="ilha-barra-contextual">
              <div className="ilha-ctx-cabecalho">
                <span className="ilha-ctx-titulo" data-testid="ilha-ctx-titulo">
                  {ctxHud.tituloPt}
                </span>
                <button
                  type="button"
                  data-testid="ilha-cmd-focar-heroi"
                  aria-label="Focar Herói (H)"
                  onClick={() => {
                    if (sim.current.semCorpo || sim.current.heroi.army <= 0) return
                    cam.current = { ...cam.current, x: sim.current.heroi.x, z: sim.current.heroi.z }
                    setHeroiEscolhido(true)
                    definirSelecao([])
                    setModoConstruirAberto(false)
                    setFerramenta('Herói')
                  }}
                >
                  🎯 Herói (H)
                </button>
                {nucleo && nucleo.hp > 0 && (
                  <button
                    type="button"
                    data-testid="ilha-cmd-focar-nucleo"
                    aria-label="Focar Núcleo"
                    onClick={() => {
                      cam.current = { ...cam.current, x: nucleo.x, z: nucleo.z }
                      painelObraRef.current = nucleo.id
                      evoluirId.current = nucleo.id
                      setPainelObraId(nucleo.id)
                      setConfirmarVendaId(null)
                      setHeroiEscolhido(false)
                      definirSelecao([])
                      setModoConstruirAberto(false)
                    }}
                  >
                    🏛️ Núcleo
                  </button>
                )}
                {construtorOciosoHud && (
                  <button
                    type="button"
                    data-testid="ilha-cmd-construtor-ocioso"
                    aria-label="Construtor Ocioso (.)"
                    onClick={() => {
                      const prox = selecionarHeroiAtivo(sim.current, construtorOciosoHud.id)
                      publicar(prox)
                      cam.current = { ...cam.current, x: construtorOciosoHud.x, z: construtorOciosoHud.z }
                      setHeroiEscolhido(true)
                      definirSelecao([])
                      setModoConstruirAberto(false)
                      setPower('Construtor ocioso selecionado!')
                    }}
                  >
                    🔨 Ocioso (.)
                  </button>
                )}
                <button
                  type="button"
                  className={modoConstruirAberto ? 'ativo' : undefined}
                  data-testid="ilha-cmd-toggle-construir"
                  aria-label="Construir e Blocos"
                  onClick={() => {
                    if (!modoConstruirAberto && !garantirConstrutorParaEdicao()) return
                    setModoConstruirAberto((aberto) => !aberto)
                  }}
                >
                  🛠️ Construir
                </button>
                <button
                  type="button"
                  className={intencao === 'todas' ? 'ativo' : undefined}
                  data-testid="ilha-todas"
                  aria-label={META_INTENCOES.todas.titulo}
                  onClick={() => setIntencao('todas')}
                >
                  👥 Todas
                </button>
                <button
                  type="button"
                  className={intencao === 'evoluir' ? 'ativo' : undefined}
                  data-testid="ilha-evoluir"
                  aria-label={META_INTENCOES.evoluir.titulo}
                  onClick={() => setIntencao('evoluir')}
                >
                  ⬆️ Evoluir
                </button>
                {Object.entries(gruposControle).map(([slotStr, idsGrupo]) => {
                  const slotNum = Number(slotStr)
                  const vivosNoGrupo = idsGrupo.filter((gid) => vivasCtxSet.has(gid))
                  if (vivosNoGrupo.length === 0) return null
                  return (
                    <button
                      key={`grupo-${slotNum}`}
                      type="button"
                      className="ilha-chip"
                      data-testid={`ilha-grupo-${slotNum}`}
                      onClick={() => {
                        definirSelecao(vivosNoGrupo)
                        setHeroiEscolhido(false)
                        setModoConstruirAberto(false)
                        setFerramenta(`Grupo ${slotNum} (${vivosNoGrupo.length})`)
                      }}
                    >
                      G{slotNum} ({vivosNoGrupo.length})
                    </button>
                  )
                })}
              </div>
              {ctxHud.mostrarConstrucao && (
                <div className="ilha-ctx-acoes" data-testid="ilha-ctx-construcao">
                  {(['nucleo', 'torre', 'fogueira', 'portao', 'quartel', 'britador', 'serraria', 'mina'] as const).map((id) => (
                    <button
                      key={id}
                      type="button"
                      className={tool.current === id || intencao === id ? 'ilha-icone-btn ativo' : 'ilha-icone-btn'}
                      data-testid={`ilha-construir-${id}`}
                      aria-label={META_INTENCOES[id].titulo}
                      onClick={() => setIntencao(id)}
                    >
                      <IconeSvg id={id} size={18} />
                    </button>
                  ))}
                  {(temMinaPronta || noSubsoloHud) && (
                    <button
                      type="button"
                      className={noSubsoloHud || intencao === 'subsolo' ? 'ilha-icone-btn ativo' : 'ilha-icone-btn'}
                      data-testid="ilha-subsolo"
                      aria-label={META_INTENCOES.subsolo.titulo}
                      onClick={() => setIntencao('subsolo')}
                    >
                      <IconeSvg id="subsolo" size={18} />
                    </button>
                  )}
                  <button
                    type="button"
                    className={painelBlocosAberto || intencao === 'editarBlocos' ? 'ilha-icone-btn ativo' : 'ilha-icone-btn'}
                    data-testid="ilha-editar-blocos"
                    aria-label={META_INTENCOES.editarBlocos.titulo}
                    onClick={() => setIntencao('editarBlocos')}
                  >
                    <IconeSvg id="editarBlocos" size={18} />
                  </button>
                  <button
                    type="button"
                    className={modoLinhaBlocos || intencao === 'muralhaLinha' ? 'ilha-icone-btn ativo' : 'ilha-icone-btn'}
                    data-testid="ilha-muralha-linha"
                    aria-label={META_INTENCOES.muralhaLinha.titulo}
                    onClick={() => setIntencao('muralhaLinha')}
                  >
                    <IconeSvg id="muralhaLinha" size={18} />
                  </button>
                  <button
                    type="button"
                    className={Boolean(modoConsagrar) || intencao === 'consagrar' ? 'ilha-icone-btn ativo' : 'ilha-icone-btn'}
                    data-testid="ilha-consagrar"
                    aria-label={META_INTENCOES.consagrar.titulo}
                    onClick={() => setIntencao('consagrar')}
                  >
                    <IconeSvg id="consagrar" size={18} />
                  </button>
                  {painelBlocosAberto && (
                    <>
                      <button
                        type="button"
                        className={modoBloco === 'adicionar' || intencao === 'blocoAdicionar' ? 'ilha-icone-btn ativo' : 'ilha-icone-btn'}
                        data-testid="ilha-bloco-adicionar"
                        aria-label={META_INTENCOES.blocoAdicionar.titulo}
                        onClick={() => setIntencao('blocoAdicionar')}
                      >
                        <IconeSvg id="blocoAdicionar" size={18} />
                      </button>
                      <button
                        type="button"
                        className={modoBloco === 'remover' || intencao === 'blocoRemover' ? 'ilha-icone-btn ativo' : 'ilha-icone-btn'}
                        data-testid="ilha-bloco-remover"
                        aria-label={META_INTENCOES.blocoRemover.titulo}
                        onClick={() => setIntencao('blocoRemover')}
                      >
                        <IconeSvg id="blocoRemover" size={18} />
                      </button>
                    </>
                  )}
                  {ruinaNossa && (
                    <button
                      type="button"
                      className={intencao === 'reparar' ? 'ilha-icone-btn ativo' : 'ilha-icone-btn'}
                      data-testid="ilha-reparar"
                      aria-label={META_INTENCOES.reparar.titulo}
                      onClick={() => setIntencao('reparar')}
                    >
                      <IconeSvg id="reparar" size={18} />
                    </button>
                  )}
                </div>
              )}
              {ctxHud.mostrarOrdensCombate && (
                <div className="ilha-ctx-acoes" data-testid="ilha-ctx-combate">
                  <button
                    type="button"
                    className={modoOrdemCursor === 'attackMove' ? 'ativo' : undefined}
                    data-testid="ilha-cmd-attack-move"
                    aria-label="Marcha de ataque (A)"
                    onClick={() => {
                      modoOrdemCursorRef.current = 'attackMove'
                      setModoOrdemCursor('attackMove')
                      setFerramenta('Attack-Move: clique no destino no chão')
                      setPower('Attack-Move: clique no chão para avançar atacando (Esc cancela)')
                    }}
                  >
                    ⚔️ Atacar (A)
                  </button>
                  <button
                    type="button"
                    className={intencao === 'atacar' ? 'ativo' : undefined}
                    data-testid="ilha-atacar"
                    aria-label={META_INTENCOES.atacar.titulo}
                    onClick={() => setIntencao('atacar')}
                  >
                    🎯 Alvo próximo
                  </button>
                  <button
                    type="button"
                    className={modoOrdemCursor === 'patrulhar_b' ? 'ativo' : undefined}
                    data-testid="ilha-cmd-patrulhar"
                    aria-label="Patrulha A↔B (P)"
                    onClick={() => {
                      modoOrdemCursorRef.current = 'patrulhar_b'
                      setModoOrdemCursor('patrulhar_b')
                      setFerramenta('Patrulha: clique no ponto B no chão')
                      setPower('Patrulha A ↔ B: clique no ponto B no chão (Esc cancela)')
                    }}
                  >
                    🚶 Patrulha (P)
                  </button>
                  <button
                    type="button"
                    data-testid="ilha-cmd-parar"
                    aria-label="Parar (S)"
                    onClick={() => {
                      publicar(pararUnidades(sim.current, selected.current, heroiEscolhido))
                      setPower('Unidades paradas (S)')
                    }}
                  >
                    ✋ Parar (S)
                  </button>
                  {selectedIds.length === 1 &&
                    hud.unidades.some((u) => u.id === selectedIds[0] && u.lado === 'aliado' && u.hp > 0) && (
                      <>
                        <button
                          type="button"
                          data-testid="ilha-posse-primeira"
                          aria-label="Possuir tropa em 1ª Pessoa (1)"
                          onClick={() => irParaOlhar('primeira')}
                        >
                          👁️ 1ª Pessoa (1)
                        </button>
                        <button
                          type="button"
                          data-testid="ilha-posse-terceira"
                          aria-label="Possuir tropa em 3ª Pessoa (2)"
                          onClick={() => irParaOlhar('terceira')}
                        >
                          🎥 3ª Pessoa (2)
                        </button>
                      </>
                    )}
                  {ctxHud.mostrarPosturas && (
                    <>
                      <button
                        type="button"
                        className={posturaMarcada('vigia') ? 'ativo' : undefined}
                        data-testid="ilha-automatico"
                        aria-label="Vigia"
                        aria-pressed={posturaMarcada('vigia')}
                        onClick={() => aplicarPostura('vigia')}
                      >
                        🛡️ Vigia
                      </button>
                      <button
                        type="button"
                        className={posturaMarcada('noLugar') ? 'ativo' : undefined}
                        data-testid="ilha-postura-no-lugar"
                        aria-label="No lugar"
                        aria-pressed={posturaMarcada('noLugar')}
                        onClick={() => aplicarPostura('noLugar')}
                      >
                        📍 No lugar
                      </button>
                      <button
                        type="button"
                        className={posturaMarcada('calado') ? 'ativo' : undefined}
                        data-testid="ilha-postura-calado"
                        aria-label="Calado"
                        aria-pressed={posturaMarcada('calado')}
                        onClick={() => aplicarPostura('calado')}
                      >
                        🤫 Calado
                      </button>
                    </>
                  )}
                  {selectedIds.length > 0 && (
                    <div className="ilha-ctx-grupo-compacto" role="group" aria-label="Formação do exército">
                      {(['linha', 'caixa', 'dispersa'] as const).map((formacao: TipoFormacao) => (
                        <button
                          key={formacao}
                          type="button"
                          className={(hud.formacao ?? 'caixa') === formacao ? 'ativo' : undefined}
                          data-testid={`ilha-formacao-${formacao}`}
                          aria-pressed={(hud.formacao ?? 'caixa') === formacao}
                          onClick={() => {
                            publicar(definirFormacao(sim.current, formacao))
                            setPower(
                              formacao === 'linha'
                                ? 'Formação em Linha ativa'
                                : formacao === 'dispersa'
                                  ? 'Formação Dispersa (anti-Dragão) ativa'
                                  : 'Formação em Caixa ativa',
                            )
                          }}
                        >
                          {formacao === 'linha' ? '═ Linha' : formacao === 'dispersa' ? '✦ Dispersa' : '▣ Caixa'}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {(painelBlocosAberto || modoLinhaBlocos) && (
                <div className="ilha-subbarra" data-testid="ilha-subbarra-blocos">
                  {(['madeira', 'pedra', 'ouro'] as const).map((mat) => (
                    <button
                      key={mat}
                      type="button"
                      className={materialBloco === mat ? 'ilha-chip ativo' : 'ilha-chip'}
                      data-testid={`ilha-mat-${mat}`}
                      aria-label={`Material ${SPEC_BLOCO_MATERIAL[mat].nome}`}
                      onClick={() => {
                        materialBlocoRef.current = mat
                        setMaterialBloco(mat)
                        if (modoLinhaRef.current) {
                          setFerramenta(`Linha 360° (${alturaLinhaRef.current}b · ${SPEC_BLOCO_MATERIAL[mat].nome})`)
                        } else if (modoBlocoRef.current === 'adicionar') {
                          setFerramenta(`Modo Bloco: Adicionar (${SPEC_BLOCO_MATERIAL[mat].nome})`)
                        }
                      }}
                    >
                      {SPEC_BLOCO_MATERIAL[mat].nome}
                    </button>
                  ))}
                  {modoLinhaBlocos &&
                    ([1, 2, 3] as const).map((alt) => (
                      <button
                        key={alt}
                        type="button"
                        className={alturaLinha === alt ? 'ilha-chip ativo' : 'ilha-chip'}
                        data-testid={`ilha-linha-alt-${alt}`}
                        aria-label={`Altura ${alt} ${alt === 1 ? 'bloco' : 'blocos'}`}
                        onClick={() => {
                          alturaLinhaRef.current = alt
                          setAlturaLinha(alt)
                          setFerramenta(`Linha 360° (${alt}b · ${SPEC_BLOCO_MATERIAL[materialBlocoRef.current].nome})`)
                        }}
                      >
                        {alt === 1 ? '1b Trinch' : alt === 2 ? '2b Muralha' : '3b Alta'}
                      </button>
                    ))}
                </div>
              )}
              {modoConsagrar && (
                <div className="ilha-subbarra" data-testid="ilha-subbarra-consagrar">
                  {(
                    [
                      ['nucleo', 'Núcleo'],
                      ['torre', 'Torre'],
                      ['quartel', 'Quartel'],
                      ['portao', 'Portão'],
                      ['britador', 'Britador'],
                      ['serraria', 'Serraria'],
                      ['mina', 'Mina'],
                    ] as const
                  ).map(([peca, rotulo]) => (
                    <button
                      key={peca}
                      type="button"
                      className={modoConsagrar === peca ? 'ilha-chip ativo' : 'ilha-chip'}
                      data-testid={`ilha-consagrar-tipo-${peca}`}
                      onClick={() => {
                        modoConsagrarRef.current = peca
                        setModoConsagrar(peca)
                      }}
                    >
                      {rotulo}
                    </button>
                  ))}
                </div>
              )}
              {(previewLinha || ferramenta || ctxHud.contexto === 'mapa_livre' || ctxHud.mostrarProducaoQuartel || ctxHud.mostrarProducaoNucleo) && (
                <p className="ilha-ctx-nota">
                  {previewLinha
                    ? `Linha: ${previewLinha.plano.celulas.length} blocos · Custo ${previewLinha.plano.custoTotal} ${SPEC_BLOCO_MATERIAL[previewLinha.plano.material].nome}${previewLinha.temRecurso ? '' : ' (insuficiente)'}`
                    : ferramenta ||
                    (ctxHud.mostrarProducaoQuartel
                      ? 'Painel do Quartel aberto à direita: treine tropas ou defina o Rally Point.'
                      : ctxHud.mostrarProducaoNucleo
                        ? 'Painel do Núcleo aberto à direita: treine Heróis ou evolua até o Nível 5.'
                        : 'Selecione Herói (H), tropas (duplo clique = tipo), ou clique em Construir.')}
                </p>
              )}
            </div>
          )
        })()}
        {derrotado ? (
          <>
            <div className="ilha-fim">
              {corpoAtual.obras.some((obra) => obra.lado !== 'inimigo' && obra.tipo === 'nucleo' && obra.hp <= 0) ? 'A base caiu.' : 'O herói caiu.'}
            </div>
            <button
              type="button"
              className="ilha-continuar"
              onClick={() => {
                atlasRef.current = criarAtlas()
                sim.current = estadoCena(atlasRef.current)
                limparInteracao()
                setModoRessurreicaoConta(false)
                modoRessurreicaoContaRef.current = false
                setRessurreicaoMinimizada(false)
                publicar(sim.current)
                setPower('')
                contaAtivaRef.current = null
                setContaAtiva(null)
                contagemResolucoesNaPartidaRef.current.clear()
                setContagemResolucoesSnapshot(new Map())
                ativarTelaEstudo('jogo')
              }}
            >
              Tentar de novo
            </button>
          </>
        ) : (
          PARTIDA.atlas !== 'grade' && hud.ruaPercorrida && (
            <>
              <div className="ilha-fim" data-testid="ilha-fim">
                A rua acabou.
              </div>
              <button
                type="button"
                className="ilha-continuar"
                onClick={() => publicar(continuarNaRua(sim.current))}
              >
                Continuar na rua
              </button>
            </>
          )
        )}
        {temSelecaoAtiva && !modoBloco && !modoLinhaBlocos && !modoConsagrar && (
          <div className="ilha-selecao-barra" data-testid="ilha-selecao-barra">
            <span data-testid="ilha-selecao-texto">{textoSelecao}</span>
            <button
              type="button"
              className={modoMoverTouch ? 'ativo' : undefined}
              aria-pressed={modoMoverTouch}
              data-testid="ilha-mover-aqui"
              onClick={() => setModoMoverTouch((valor) => !valor)}
            >
              <IconeSvg id="moverAqui" size={15} />
              {modoMoverTouch ? 'Toque no chão' : 'Mover'}
            </button>
            <button
              type="button"
              className="ilha-selecao-limpar"
              data-testid="ilha-desmarcar"
              onClick={() => limparSelecao()}
            >
              <IconeSvg id="desmarcar" size={15} />
              Limpar
            </button>
          </div>
        )}
        {!tatico && (
          <>
            <button
              type="button"
              className="ilha-pular"
              data-testid="ilha-pular"
              onPointerDown={(event) => {
                event.stopPropagation()
                event.preventDefault()
                publicar(pular(sim.current))
              }}
              onClick={(event) => {
                // Teclado (Enter ou Espaço no botão focado): `detail` é 0. Mouse e toque já pularam no pointerdown.
                if (event.detail === 0) publicar(pular(sim.current))
              }}
            >
              Pular
            </button>
            <button
              type="button"
              className="ilha-atirar"
              data-testid={modoBloco ? 'ilha-bloco-acao' : 'ilha-atirar'}
              onPointerDown={(event) => {
                event.stopPropagation()
                event.preventDefault()
                if (sim.current.derrota || sim.current.olhar === 'imperio' || (sim.current.semCorpo && !sim.current.posse)) return
                if (modoBlocoRef.current) {
                  aplicarEdicaoVoxelRef.current()
                  return
                }
                segurandoTiro.current = true
                tiroPonteiro.current = event.pointerId
                executarDisparoJogador()
              }}
              onPointerUp={(event) => {
                if (tiroPonteiro.current === event.pointerId) {
                  segurandoTiro.current = false
                  tiroPonteiro.current = null
                }
              }}
              onPointerCancel={(event) => {
                if (tiroPonteiro.current === event.pointerId) {
                  segurandoTiro.current = false
                  tiroPonteiro.current = null
                }
              }}
              onClick={(event) => {
                // Teclado (Enter ou Espaço no botão focado): `detail` é 0. Mouse e toque já agiram no pointerdown.
                if (event.detail !== 0) return
                if (sim.current.derrota || sim.current.olhar === 'imperio' || (sim.current.semCorpo && !sim.current.posse)) return
                if (modoBlocoRef.current) {
                  aplicarEdicaoVoxelRef.current()
                  return
                }
                executarDisparoJogador()
              }}
            >
              {modoBloco === 'adicionar' ? 'Pôr' : modoBloco === 'remover' ? 'Tirar' : 'Atirar'}
            </button>
          </>
        )}
        <div className="ilha-conta-atalhos">
          <button
            type="button"
            className="ilha-abrir-caderno"
            data-testid="ilha-abrir-bestiario"
            title="Abrir Bestiário de Sprites e Pontos Fracos 5× (B)"
            onClick={() => {
              document.exitPointerLock?.()
              setBestiarioAberto((aberto) => !aberto)
            }}
          >
            Bestiário<span className="ilha-atalho-tecla"> (B)</span>
          </button>
          <button
            type="button"
            className="ilha-abrir-caderno"
            data-testid="ilha-abrir-caderno"
            onClick={() => alternarCadernoRef.current()}
          >
            {diagnostico.ondePrecisaAjuda.length > 0 ? (
              <>
                Caderno ({diagnostico.ondePrecisaAjuda.length})
              </>
            ) : (
              <>
                Caderno<span className="ilha-atalho-tecla"> (G)</span>
              </>
            )}
          </button>
          {!derrotado && !hud.semCorpo && !ressurreicaoAtiva && (
            contaAtiva && !contaAtiva.resolvida && telaEstudo === 'jogo' ? (
              <button
                type="button"
                className="ilha-voltar-conta"
                data-testid="ilha-voltar-conta"
                onClick={() => ativarTelaEstudo('conta')}
              >
                Voltar à conta<span className="ilha-atalho-tecla"> (Q)</span>
              </button>
            ) : (
              <button
                type="button"
                className="ilha-conta"
                data-testid="ilha-btn-conta"
                onClick={() => openConta(tier)}
              >
                Fazer conta<span className="ilha-atalho-tecla"> (Q)</span>
              </button>
            )
          )}
        </div>
        {!tatico && (
          <div
            className="ilha-olhar"
            onPointerDown={(event) => {
              event.stopPropagation()
              lookDrag.current = { x: event.clientX, y: event.clientY }
              lookPonteiro.current = event.pointerId
            }}
          >
            Olhar
          </div>
        )}
        {tatico && !derrotado && (
          <div className="ilha-imperio-rotacao" role="group" aria-label="Girar câmera do império">
            <button
              type="button"
              data-testid="ilha-cam-girar-esq"
              title="Girar câmera para a esquerda (Z)"
              aria-label="Girar câmera para a esquerda"
              onPointerDown={() => {
                rotacaoBotaoRef.current = -1
                rotacaoHoldInicioRef.current = performance.now()
              }}
              onPointerUp={() => {
                rotacaoBotaoRef.current = 0
              }}
              onPointerLeave={() => {
                rotacaoBotaoRef.current = 0
              }}
              onPointerCancel={() => {
                rotacaoBotaoRef.current = 0
              }}
              onClick={(event) => {
                if (event.detail === 0 || performance.now() - rotacaoHoldInicioRef.current < 180) {
                  cam.current = {
                    ...cam.current,
                    yaw: normalizarYaw(cam.current.yaw - CAMERA_IMPERIO.passoCliqueRad),
                  }
                }
                rotacaoHoldInicioRef.current = 0
              }}
            >
              ↺
            </button>
            <button
              type="button"
              data-testid="ilha-cam-reset-rot"
              title="Alinhar câmera para o Norte (R)"
              aria-label="Alinhar câmera para o Norte"
              onClick={() => {
                cam.current = { ...cam.current, yaw: 0 }
              }}
            >
              0°
            </button>
            <button
              type="button"
              data-testid="ilha-cam-girar-dir"
              title="Girar câmera para a direita (C ou E)"
              aria-label="Girar câmera para a direita"
              onPointerDown={() => {
                rotacaoBotaoRef.current = 1
                rotacaoHoldInicioRef.current = performance.now()
              }}
              onPointerUp={() => {
                rotacaoBotaoRef.current = 0
              }}
              onPointerLeave={() => {
                rotacaoBotaoRef.current = 0
              }}
              onPointerCancel={() => {
                rotacaoBotaoRef.current = 0
              }}
              onClick={(event) => {
                if (event.detail === 0 || performance.now() - rotacaoHoldInicioRef.current < 180) {
                  cam.current = {
                    ...cam.current,
                    yaw: normalizarYaw(cam.current.yaw + CAMERA_IMPERIO.passoCliqueRad),
                  }
                }
                rotacaoHoldInicioRef.current = 0
              }}
            >
              ↻
            </button>
          </div>
        )}
        <div className="ilha-joystick" ref={stickEl} data-testid="ilha-joystick">
          <span ref={knobEl} />
        </div>
      </div>
      {obraPainel &&
        (() => {
          const reembolsoPainel = obraPainel.tipo !== 'nucleo' ? calcularReembolsoVenda(hud, obraPainel.id) : null
          const partesReembolso = reembolsoPainel
            ? [
              reembolsoPainel.madeira > 0 ? `${reembolsoPainel.madeira} mad` : '',
              reembolsoPainel.ouro > 0 ? `${reembolsoPainel.ouro} ouro` : '',
            ].filter(Boolean)
            : []
          const textoReembolso = partesReembolso.join(' + ')
          const confirmandoVenda = confirmarVendaId === obraPainel.id
          return (
            <div
              className="ilha-painel-obra"
              data-testid="ilha-painel-obra"
              role="dialog"
              aria-label={META_INTENCOES[obraPainel.tipo].titulo}
            >
              <strong data-testid="ilha-painel-titulo">
                {META_INTENCOES[obraPainel.tipo].titulo} (Nv. {obraPainel.nivel})
              </strong>
              {obraEmConstrucao(obraPainel) && PARTIDA.construcaoManual.ativo && (
                <p className="ilha-painel-nota" data-testid="ilha-painel-status-obra">
                  {(obraPainel.construtoresAtivos ?? 0) > 0
                    ? `🔨 Construindo (${Math.ceil(obraPainel.construindoRestante ?? 0)}s · ${obraPainel.construtoresAtivos} construtor(es))`
                    : `⏸ Pausada — aguardando Herói Construtor (${Math.ceil(obraPainel.construindoRestante ?? 0)}s)`}
                </p>
              )}
              {obraPainel.nivel < PARTIDA.nivelMaximoObra ? (
                <>
                  <p data-testid="ilha-painel-preco">Evoluir custa {precoDeEvoluirNoNivel(obraPainel.nivel)}.</p>
                  <p data-testid="ilha-painel-ganho">Ao evoluir: {descricaoDaEvolucao(obraPainel.tipo, obraPainel.nivel)}.</p>
                </>
              ) : (
                <p data-testid="ilha-painel-preco">Nível máximo.</p>
              )}
              <div className="ilha-painel-acoes">
                {obraEmConstrucao(obraPainel) && PARTIDA.construcaoManual.ativo && (
                  <button
                    type="button"
                    data-testid="ilha-painel-enviar-construtor"
                    onClick={() => {
                      const construtor = escolherConstrutorParaObra(sim.current, obraPainel.x, obraPainel.z)
                      if (!construtor) {
                        setPower('Nenhum Herói Construtor vivo disponível neste mapa')
                        return
                      }
                      const prox = ordenarConstrutorConstruir(sim.current, construtor.id, obraPainel.id)
                      publicar(prox)
                      setPower('🔨 Construtor enviado para a obra!')
                    }}
                  >
                    🔨 Enviar Construtor
                  </button>
                )}
                <button type="button" data-testid="ilha-painel-evoluir" onClick={evoluirDoPainel}>
                  Evoluir
                </button>
                <button
                  type="button"
                  data-testid="ilha-painel-blocos"
                  onClick={() => {
                    if (!garantirConstrutorParaEdicao()) return
                    // Entrar no editor solta a ferramenta de fundação armada, como o Esc faz: com `tool.current` vivo o próximo
                    // clique no chão tentava FUNDAR a obra em vez de editar bloco (OBS-F2-3, lido no ref: 'mina' sobrevive
                    // ao painel e a «Editar blocos»).
                    tool.current = null
                    moverObraIdRef.current = null
                    setConfirmarVendaId(null)
                    setGhostObra(null)
                    setPreviewLinha(null)
                    setFerramenta('')
                    obraBlocoAlvoIdRef.current = obraPainel.id
                    modoLinhaRef.current = false
                    setModoLinhaBlocos(false)
                    modoConsagrarRef.current = null
                    setModoConsagrar(null)
                    modoBlocoRef.current = 'adicionar'
                    setModoBloco('adicionar')
                    setPainelBlocosAberto(true)
                  }}
                >
                  Editar blocos
                </button>
                {obraPainel.tipo !== 'nucleo' && (
                  <>
                    <button
                      type="button"
                      data-testid="ilha-painel-mover"
                      onClick={() => {
                        if (obraEmConstrucao(obraPainel)) {
                          setPower('Aguarde concluir a construção antes de mover')
                          return
                        }
                        if (PARTIDA.construcaoManual.ativo) {
                          if ((obraPainel.relocacaoCooldown ?? 0) > 0) {
                            setPower(`Aguarde ${Math.ceil(obraPainel.relocacaoCooldown ?? 0)}s para mover esta obra novamente`)
                            return
                          }
                          if (obraPainel.hp < obraPainel.maxHp * PARTIDA.construcaoManual.hpMinimoRelocacaoFator) {
                            setPower('Repare a obra (acima de 50% HP) antes de movê-la')
                            return
                          }
                          const custoMad = custoMadeiraRelocacao(obraPainel.nivel)
                          if (sim.current.madeira < custoMad) {
                            setPower(`Precisa ${custoMad} madeira(s) para desmontar e remontar esta obra`)
                            return
                          }
                          if (!garantirConstrutorParaEdicao()) return
                        }
                        painelObraRef.current = null
                        obraBlocoAlvoIdRef.current = null
                        setPainelObraId(null)
                        setConfirmarVendaId(null)
                        tool.current = null
                        modoBlocoRef.current = null
                        setModoBloco(null)
                        modoLinhaRef.current = false
                        setModoLinhaBlocos(false)
                        modoConsagrarRef.current = null
                        setModoConsagrar(null)
                        setGhostBloco(null)
                        setPreviewLinha(null)
                        moverObraIdRef.current = obraPainel.id
                        publicar(definirOlhar(sim.current, 'imperio'))
                        document.exitPointerLock?.()
                        setFerramenta(`Mover ${META_INTENCOES[obraPainel.tipo].titulo} · clique no chão`)
                        setPower(
                          PARTIDA.construcaoManual.ativo
                            ? `Clique em um terreno livre para desmontar e remontar (${custoMadeiraRelocacao(obraPainel.nivel)} mad · ${tempoRelocacaoObra(obraPainel.tipo)}s)`
                            : 'Clique em um terreno livre para mover (Esc cancela)',
                        )
                      }}
                    >
                      {PARTIDA.construcaoManual.ativo
                        ? (obraPainel.relocacaoCooldown ?? 0) > 0
                          ? `Mover (${Math.ceil(obraPainel.relocacaoCooldown ?? 0)}s)`
                          : `Mover (${custoMadeiraRelocacao(obraPainel.nivel)} mad · ${tempoRelocacaoObra(obraPainel.tipo)}s)`
                        : 'Mover'}
                    </button>
                    <button
                      type="button"
                      data-testid="ilha-painel-vender"
                      className={confirmandoVenda ? 'ilha-painel-perigo' : undefined}
                      onClick={() => {
                        if (confirmarVendaId !== obraPainel.id) {
                          setConfirmarVendaId(obraPainel.id)
                          return
                        }
                        const check = podeVenderObra(sim.current, obraPainel.id)
                        if (!check.ok) {
                          setPower(check.motivo ?? 'Não é possível vender esta construção')
                          setConfirmarVendaId(null)
                          return
                        }
                        const prox = venderObra(sim.current, obraPainel.id)
                        publicar(prox)
                        painelObraRef.current = null
                        obraBlocoAlvoIdRef.current = null
                        setPainelObraId(null)
                        setConfirmarVendaId(null)
                        setFerramenta('')
                        const ganhoPartes = [
                          check.reembolso && check.reembolso.madeira > 0 ? `+${check.reembolso.madeira} madeira` : '',
                          check.reembolso && check.reembolso.ouro > 0 ? `+${check.reembolso.ouro} ouro` : '',
                        ].filter(Boolean)
                        const titulo = META_INTENCOES[obraPainel.tipo].titulo
                        setPower(ganhoPartes.length > 0 ? `${titulo} vendida (${ganhoPartes.join(', ')})` : `${titulo} demolida`)
                      }}
                    >
                      {confirmandoVenda
                        ? 'Confirmar venda'
                        : textoReembolso
                          ? `Vender (${textoReembolso})`
                          : 'Vender (demolir)'}
                    </button>
                  </>
                )}
              </div>
              {obraPainel.tipo === 'nucleo' && (
                <>
                  <div className="ilha-painel-producao" data-testid="ilha-painel-herois">
                    <span className="ilha-painel-subtitulo">
                      Heróis ({listarHerois(hud).filter((h) => h.vivo && h.army > 0).length}/
                      {limiteHeroisPorNivelNucleo(maiorNivelNucleoNosso(hud))} · Nv.{maiorNivelNucleoNosso(hud)})
                    </span>
                    <div className="ilha-painel-acoes">
                      {(['ataque', 'tanque', 'construtor'] as const).map((classe) => (
                        <button
                          key={classe}
                          type="button"
                          data-testid={`ilha-treinar-heroi-${classe}`}
                          onClick={() => {
                            if (obraEmConstrucao(obraPainel)) {
                              setPower('Aguarde concluir a construção antes de treinar')
                              return
                            }
                            const prox = enfileirarHeroi(sim.current, obraPainel.id, classe)
                            if (prox === sim.current) {
                              setPower('Limite de heróis, classe já ativa ou recursos insuficientes (2 lic. ou 4 ouro + 3 mad.)')
                              return
                            }
                            publicar(prox)
                            setPower(`${SPEC_HEROI[classe].tituloPt} na fila do Núcleo!`)
                          }}
                        >
                          {classe === 'ataque' ? '⚔️ Ataque' : classe === 'tanque' ? '🛡️ Tanque' : '🔨 Construtor'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <p className="ilha-painel-nota">O Núcleo é fixo e não pode ser movido nem vendido.</p>
                </>
              )}
              {obraPainel.tipo === 'quartel' && (
                <div className="ilha-painel-producao" data-testid="ilha-painel-quartel">
                  <span className="ilha-painel-subtitulo">Recrutar Tropas (Fila)</span>
                  <div className="ilha-painel-acoes">
                    {(['soldado', 'arqueiro', 'lanceiro'] as const).map((tipoT) => (
                      <button
                        key={tipoT}
                        type="button"
                        data-testid={`ilha-treinar-tropa-${tipoT}`}
                        onClick={() => {
                          if (obraEmConstrucao(obraPainel)) {
                            setPower('Aguarde concluir a construção antes de treinar')
                            return
                          }
                          const prox = enfileirarTropa(sim.current, obraPainel.id, tipoT)
                          if (prox === sim.current) {
                            setPower('Fila cheia, limite de tropas ou recursos insuficientes')
                            return
                          }
                          publicar(prox)
                          setPower(`${SPEC_TROPA_ALIADA[tipoT].tituloPt} na fila!`)
                        }}
                      >
                        {tipoT === 'soldado' ? '⚔️ Soldado' : tipoT === 'arqueiro' ? '🏹 Arqueiro' : '🔱 Lanceiro'}
                      </button>
                    ))}
                    <button
                      type="button"
                      data-testid="ilha-painel-rally"
                      onClick={() => {
                        tool.current = null
                        moverObraIdRef.current = null
                        rallyObraIdRef.current = obraPainel.id
                        publicar(definirOlhar(sim.current, 'imperio'))
                        setFerramenta('Ponto de Encontro · clique no chão')
                        setPower('Clique no chão para definir o Ponto de Encontro do Quartel (Esc cancela)')
                      }}
                    >
                      🚩 Rally Point
                    </button>
                  </div>
                </div>
              )}
              {(obraPainel.tipo === 'nucleo' || obraPainel.tipo === 'quartel') && (
                <div className="ilha-painel-producao" data-testid="ilha-painel-upgrades">
                  <span className="ilha-painel-subtitulo">Upgrades de Era</span>
                  <div className="ilha-painel-acoes">
                    {(['forja', 'alvenaria', 'botas'] as const).map((tipoUp: TipoUpgradeEra) => {
                      const specUp = SPEC_UPGRADE_ERA[tipoUp]
                      const nvAtual = hud.upgradesEra?.[tipoUp] ?? 0
                      const custoUp = custoUpgradeEra(tipoUp, nvAtual)
                      const noMax = nvAtual >= specUp.maxNivel
                      return (
                        <button
                          key={tipoUp}
                          type="button"
                          data-testid={`ilha-upgrade-${tipoUp}`}
                          title={specUp.resumoPt}
                          onClick={() => {
                            if (noMax) {
                              setPower(`${specUp.nomePt} já está no nível máximo`)
                              return
                            }
                            const prox = comprarUpgradeEra(sim.current, tipoUp)
                            if (prox === sim.current) {
                              setPower(`Precisa de ${custoUp.ouro} ouro e ${custoUp.madeira} madeira para ${specUp.nomePt}`)
                              return
                            }
                            publicar(prox)
                            setPower(`${specUp.nomePt} Nv.${nvAtual + 1} pesquisada!`)
                          }}
                        >
                          {tipoUp === 'forja' ? '🔥 Forja' : tipoUp === 'alvenaria' ? '🧱 Alvenaria' : '🥾 Botas'}{' '}
                          {noMax ? 'MAX' : `${nvAtual}/${specUp.maxNivel} (${custoUp.ouro}o ${custoUp.madeira}m)`}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
              {Boolean(obraPainel.filaProducao?.length) && (
                <div className="ilha-painel-fila" data-testid="ilha-painel-fila">
                  <span className="ilha-painel-subtitulo">
                    Fila (×{obraPainel.filaProducao!.length}) — clique para cancelar (100% reembolso)
                  </span>
                  {(() => {
                    const primeiro = obraPainel.filaProducao![0]
                    const pct =
                      primeiro.tempoTotalSeg > 0
                        ? Math.max(0, Math.min(100, ((primeiro.tempoTotalSeg - primeiro.tempoRestanteSeg) / primeiro.tempoTotalSeg) * 100))
                        : 0
                    return (
                      <div className="ilha-ressurreicao-barra">
                        <div className="ilha-ressurreicao-progresso" style={{ width: `${pct}%` }} />
                      </div>
                    )
                  })()}
                  <div className="ilha-fila-itens">
                    {obraPainel.filaProducao!.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="ilha-chip"
                        data-testid={`ilha-fila-cancelar-${item.id}`}
                        onClick={() => {
                          publicar(cancelarItemFila(sim.current, obraPainel.id, item.id))
                          setPower('Item cancelado com 100% de reembolso')
                        }}
                      >
                        ✕{' '}
                        {item.categoria === 'heroi'
                          ? (item.classeHeroi ? SPEC_HEROI[item.classeHeroi].tituloPt : 'Herói')
                          : SPEC_TROPA_ALIADA[(item.tipoTropa ?? 'soldado') as TipoTropaAliada].tituloPt}{' '}
                        ({Math.ceil(item.tempoRestanteSeg)}s)
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )
        })()}
      {intencao && (
        <div className="ilha-confirmar-card" data-testid="ilha-confirmar-card" role="dialog" aria-label={META_INTENCOES[intencao].titulo}>
          <div className="ilha-confirmar-topo">
            <span className="ilha-confirmar-selo">
              <IconeSvg id={intencao} size={22} />
            </span>
            <strong data-testid="ilha-confirmar-titulo">{META_INTENCOES[intencao].titulo}</strong>
          </div>
          <p className="ilha-confirmar-resumo">{META_INTENCOES[intencao].resumo}</p>
          <p className="ilha-confirmar-detalhe">{META_INTENCOES[intencao].detalhe}</p>
          <div className="ilha-confirmar-acoes">
            <button
              type="button"
              className="ilha-confirmar-nao"
              data-testid="ilha-confirmar-nao"
              onClick={() => setIntencao(null)}
            >
              <IconeSvg id="cancelar" size={15} />
              Cancelar
            </button>
            <button
              type="button"
              ref={confirmarSimRef}
              className="ilha-confirmar-sim"
              data-testid="ilha-confirmar-sim"
              onClick={() => confirmarIntencao(intencao)}
            >
              <IconeSvg id="confirmar" size={15} />
              Confirmar
            </button>
          </div>
        </div>
      )}
      {mapaTick >= 0 && (
        <div className="ilha-minimapa" data-testid="ilha-minimapa">
          <div className="ilha-mini-cabecalho">
            <button
              type="button"
              className={menuMiniAberto || intencao === 'menuMinimapas' ? 'ilha-icone-btn ilha-mini-btn ativo' : 'ilha-icone-btn ilha-mini-btn'}
              data-testid="ilha-menu-minimapas"
              aria-label={META_INTENCOES.menuMinimapas.titulo}
              onClick={(event) => {
                event.stopPropagation()
                setIntencao('menuMinimapas')
              }}
            >
              <IconeSvg id="menuMinimapas" size={16} />
            </button>
            {menuMiniAberto && (
              <div className="ilha-mini-modos" data-testid="ilha-minimapa-opcoes">
                {([
                  ['minimapaAtual', 'atual'],
                  ['minimapaAlguns', 'alguns'],
                  ['minimapaTodos', 'todos'],
                ] as const).map(([icone, modo]) => (
                  <button
                    key={icone}
                    type="button"
                    className={
                      atlasRef.current.politica === modo || intencao === icone
                        ? 'ilha-icone-btn ilha-mini-btn ativo'
                        : 'ilha-icone-btn ilha-mini-btn'
                    }
                    data-testid={`ilha-minimapa-${modo}`}
                    aria-label={META_INTENCOES[icone].titulo}
                    onClick={(event) => {
                      event.stopPropagation()
                      setIntencao(icone)
                    }}
                  >
                    <IconeSvg id={icone} size={15} />
                  </button>
                ))}
              </div>
            )}
            <span className="ilha-mini-status" data-testid="ilha-minimapa-status">
              {atlasRef.current.fichas.filter((f) => f.ritmo === 'cheio').length}/{atlasRef.current.fichas.length} · {Object.keys(atlasRef.current.cartografia).length}
            </span>
          </div>
          <div className="ilha-mini-bioma" data-testid="ilha-minimapa-bioma">
            <span>{nomeDoBioma(hud.bioma)}</span>
            <div className="ilha-mini-qualidade" role="group" aria-label="Qualidade gráfica">
              {(['auto', 'leve', 'bonito', 'ultra'] as const).map((qModo) => (
                <button
                  key={qModo}
                  type="button"
                  data-testid={`ilha-qualidade-${qModo}`}
                  aria-pressed={estadoQualidade.preset === qModo}
                  className={estadoQualidade.preset === qModo ? 'ilha-chip ativo' : 'ilha-chip'}
                  onClick={(event) => {
                    event.stopPropagation()
                    selecionarQualidade(qModo)
                  }}
                >
                  {qModo === 'auto' ? 'Auto' : qModo === 'leve' ? 'Leve' : qModo === 'bonito' ? 'Bonito' : 'Ultra'}
                </button>
              ))}
            </div>
          </div>
          <div className="ilha-mini-janela">
            <div className="ilha-mini-camada" ref={camadaMini}>
              {(() => {
                const atlasAgora = atlasRef.current
                const resumo = resumoCartograficoAtlas(atlasAgora)
                const porChave = new Map(resumo.map((ficha) => [`${ficha.i},${ficha.j}`, ficha]))
                let minI = atlasAgora.heroiI - 2
                let maxI = atlasAgora.heroiI + 2
                let minJ = atlasAgora.heroiJ - 2
                let maxJ = atlasAgora.heroiJ + 2
                for (const ficha of resumo) {
                  minI = Math.min(minI, ficha.i)
                  maxI = Math.max(maxI, ficha.i)
                  minJ = Math.min(minJ, ficha.j)
                  maxJ = Math.max(maxJ, ficha.j)
                }
                minI = Math.min(minI, atlasAgora.cenaI)
                maxI = Math.max(maxI, atlasAgora.cenaI)
                minJ = Math.min(minJ, atlasAgora.cenaJ)
                maxJ = Math.max(maxJ, atlasAgora.cenaJ)
                const span = Math.max(maxI - minI + 1, maxJ - minJ + 1, 5)
                const escala = 168 / (span * PARTIDA.ladoMapa)
                miniEscala.current = escala
                const ladoPx = PARTIDA.ladoMapa * escala
                const quadrados = []
                for (let j = maxJ; j >= minJ; j -= 1) {
                  for (let i = minI; i <= maxI; i += 1) quadrados.push({ i, j, ficha: porChave.get(`${i},${j}`) })
                }
                return quadrados.map(({ i, j, ficha }) => {
                  const pingEste =
                    pingAtaque !== null &&
                    Date.now() < pingAtaque.expiraEm &&
                    pingAtaque.mapaI === i &&
                    pingAtaque.mapaJ === j
                  const hillshadeUrl = ficha && PARTIDA.relevo.visual ? obterHillshadeDataUrl(i, j, ficha.bioma) : null
                  return (
                    <button
                      key={`${i}-${j}`}
                      type="button"
                      data-testid={`ilha-mapa-${i}-${j}`}
                      data-dono={ficha?.dono}
                      title={ficha ? `${i}, ${j} (${nomeDoBioma(ficha.bioma)}): ${TEXTO_DO_DONO[ficha.dono]}` : `${i}, ${j}`}
                      className={[
                        'ilha-mini-quadrado',
                        ficha ? `ilha-dono-${ficha.dono}` : 'ilha-mapa-vazio',
                        ficha?.ritmo === 'cheio' ? 'ilha-mapa-cheio' : '',
                        ficha?.corpo ? 'ilha-mapa-corpo' : '',
                        ficha?.cena ? 'ilha-mapa-vendo' : '',
                        ficha?.alerta === 'verde' ? 'ilha-alerta-verde' : '',
                        ficha?.alerta === 'vermelho' ? 'ilha-alerta-vermelho' : '',
                        pingEste ? 'ilha-ping-ataque' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      style={{
                        left: i * PARTIDA.ladoMapa * escala - ladoPx / 2,
                        top: -(j * PARTIDA.ladoMapa * escala) - ladoPx / 2,
                        width: ladoPx,
                        height: ladoPx,
                      }}
                      onClick={(event) => {
                        event.stopPropagation()
                        if (sim.current.posse) publicar(sairDaPosse(sim.current, 'imperio'))
                        limparInteracao()
                        atlasRef.current = abrirMapa(atlasRef.current, i, j)
                        sim.current = estadoCena(atlasRef.current)
                        cam.current = { x: 0, z: 0, yaw: cam.current.yaw }
                        publicar(sim.current)
                      }}
                    >
                      {hillshadeUrl ? (
                        <span className="ilha-mini-hillshade" aria-hidden="true" style={{ backgroundImage: `url(${hillshadeUrl})` }} />
                      ) : null}
                      {ficha ? <span className="ilha-mini-quadrado-bioma">{siglaDoBioma(ficha.bioma)}</span> : null}
                    </button>
                  )
                })
              })()}
            </div>
            <div className="ilha-pipa" />
          </div>
          <div className="ilha-mini-rodape">
            {pingAtaque && Date.now() < pingAtaque.expiraEm && (
              <button
                type="button"
                className="ilha-ping-ir"
                data-testid="ilha-ping-ir"
                title={`Ir ao ataque em (${pingAtaque.mapaI}, ${pingAtaque.mapaJ}) (F)`}
                onClick={(event) => {
                  event.stopPropagation()
                  irParaPingAtaque()
                }}
              >
                ⚠ ({pingAtaque.mapaI},{pingAtaque.mapaJ}) (F)
              </button>
            )}
            <button
              type="button"
              className="ilha-voltar"
              data-testid="ilha-voltar-corpo"
              onClick={(event) => {
                event.stopPropagation()
                if (sim.current.posse) publicar(sairDaPosse(sim.current, 'imperio'))
                limparInteracao()
                atlasRef.current = voltarAoCorpo(atlasRef.current)
                sim.current = estadoCena(atlasRef.current)
                cam.current = { x: sim.current.heroi.x, z: sim.current.heroi.z, yaw: 0 }
                publicar(sim.current)
              }}
            >
              {pingAtaque && Date.now() < pingAtaque.expiraEm ? 'Voltar' : 'Voltar ao corpo'}
            </button>
          </div>
        </div>
      )}
      {(() => {
        const possuidaHud = alvoPossuidoVivo(hud)
        if (!possuidaHud) return null
        return (
          <div className="ilha-posse-banner" data-testid="ilha-posse-banner">
            <span>
              🎮 Possuindo: {tituloUnidadePossuida(possuidaHud)} (HP {Math.ceil(possuidaHud.hp)})
            </span>
            {!hud.semCorpo && (
              <button
                type="button"
                data-testid="ilha-posse-sair-heroi"
                onClick={() => {
                  publicar(sairDaPosse(sim.current, 'terceira'))
                  setHeroiEscolhido(true)
                  definirSelecao([])
                  setPower('Retornou ao controle do Herói')
                }}
              >
                Herói (H)
              </button>
            )}
            <button
              type="button"
              data-testid="ilha-posse-sair-imperio"
              onClick={() => irParaOlhar('imperio')}
            >
              Império (3)
            </button>
          </div>
        )
      })()}
      {caixa && (
        <div
          className="ilha-retangulo"
          style={{
            left: Math.min(caixa.x, caixa.x2),
            top: Math.min(caixa.y, caixa.y2),
            width: Math.abs(caixa.x2 - caixa.x),
            height: Math.abs(caixa.y2 - caixa.y),
          }}
        />
      )}
      {power && (
        <div className="ilha-power" data-testid="ilha-power">
          {power}
        </div>
      )}
      {ressurreicaoAtiva && telaEstudo === 'jogo' && (
        <ModalRessurreicao
          estado={ressurreicaoAtiva}
          nucleosVivos={nucleosVivosRess}
          minimizado={ressurreicaoMinimizada}
          grauSelecionado={tier}
          onSelecionarNucleo={(mi, mj, obraId) => {
            atlasRef.current = escolherNucleoRessurreicao(atlasRef.current, mi, mj, obraId)
            setMapaTick((v) => v + 1)
          }}
          onSelecionarGrau={(g) => {
            aguardandoAutoSelecaoCustomRef.current = false
            setModoPersonalizado(false)
            modoPersonalizadoRef.current = false
            setTier(g)
          }}
          onRenascerViaConta={() => openConta(tier, { forcarNova: true, registrarAbandono: false })}
          onAlternarMinimizar={(min) => setRessurreicaoMinimizada(min)}
        />
      )}
      {telaEstudo === 'conta' && (
        <ModalConta
          desafio={contaAtiva?.desafio ?? null}
          grauSelecionado={tier}
          carregando={carregandoConta}
          erroCarregamento={erroCarregamentoConta}
          dicasAbertas={contaAtiva?.dicasAbertas ?? 0}
          erradasClicadas={contaAtiva?.erradasClicadas ?? []}
          diagnosticoAtual={contaAtiva?.diagnosticoAtual ?? ''}
          ultimoGanhoPt={contaAtiva?.ultimoGanhoPt}
          erros={contaAtiva?.erros ?? 0}
          resolvida={contaAtiva?.resolvida ?? false}
          temaTreinoAtivo={temaTreinoAtivo}
          modoPersonalizado={modoPersonalizado}
          onAtivarPersonalizado={ativarPersonalizado}
          filtroCustom={filtroCustom}
          onChangeFiltroCustom={setFiltroCustom}
          onLimparFiltroCustom={limparFiltroCustom}
          facetasCustom={facetasCustom}
          resultadosCustom={resultadosCustom}
          totalGeralCustom={registrosCustomBase.length}
          carregandoBuscaCustom={carregandoBuscaCustom}
          buscaTextualIndisponivel={buscaTextualIndisponivelCustom}
          estadoEstudo={estadoEstudo}
          contagemResolucoesNaPartida={contagemResolucoesSnapshot}
          recompensaCustomAtiva={
            modoPersonalizado
              ? contaAtiva?.recompensaCustom ??
                (contaAtiva
                  ? calcularRecompensaCustomizada(contaAtiva.desafio.id, contagemResolucoesSnapshot)
                  : resultadosCustom[0]
                    ? calcularRecompensaCustomizada(resultadosCustom[0].registro.id, contagemResolucoesSnapshot)
                    : null)
              : null
          }
          selecaoUrlAtiva={selecaoUrlCustom}
          onLimparSelecaoUrl={() => setSelecaoUrlCustom([])}
          onSelecionarRegistroCustom={(reg) =>
            abrirQuestaoPersonalizada(reg, {
              registrarAbandono: Boolean(
                contaAtivaRef.current &&
                  !contaAtivaRef.current.resolvida &&
                  (contaAtivaRef.current.erros > 0 || contaAtivaRef.current.dicasAbertas > 0),
              ),
            })
          }
          onSelecionarGrau={(g) =>
            openConta(g, {
              temaPreferido: null,
              forcarNova: true,
              registrarAbandono: Boolean(
                contaAtivaRef.current && (contaAtivaRef.current.erros > 0 || contaAtivaRef.current.dicasAbertas > 0),
              ),
              desativarPersonalizado: true,
            })
          }
          onResponder={responderAlternativa}
          onPedirDica={pedirDica}
          onProximaQuestao={() =>
            openConta(tier, { temaPreferido: temaTreinoAtivo, forcarNova: true, registrarAbandono: false })
          }
          onTentarNovamente={() =>
            openConta(tier, { temaPreferido: temaTreinoAtivo, forcarNova: true, registrarAbandono: false })
          }
          onMinimizarJogo={() => ativarTelaEstudo('jogo')}
          onDesistirETrocar={desistirETrocar}
          onAbrirCaderno={() => alternarCadernoRef.current()}
          onLimparTemaTreino={() =>
            openConta(tier, { temaPreferido: null, forcarNova: true, registrarAbandono: false })
          }
        />
      )}
      <BestiarioModal aberto={bestiarioAberto} onFechar={() => setBestiarioAberto(false)} />
      {telaEstudo === 'caderno' && (
        <CadernoEstudoOverlay
          estadoEstudo={estadoEstudo}
          diagnostico={diagnostico}
          statusAcao={statusCaderno}
          onFechar={() => ativarTelaEstudo('jogo')}
          onTreinarTema={treinarTemaDoCaderno}
          onExportarJson={exportarDadosEstudo}
          onApagarTudo={apagarDadosEstudo}
        />
      )}
    </div>
  )
}
