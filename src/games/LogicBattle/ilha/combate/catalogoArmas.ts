import type { ClasseHeroi } from '../partidaPolicies'
import { PARTIDA, SPEC_HEROI } from '../partidaPolicies'

/**
 * Catálogo declarativo de armas e zonas anatômicas do LogicBattle (Anti-Dodo Code).
 * Módulo 100% PURO (sem `three` ou React). Políticas voláteis de dano, balins, falloff,
 * multiplicadores críticos e zoom residem exclusivamente aqui.
 */

export type TipoArma = 'carabina' | 'escopeta' | 'sniper'

export type ZonaImpacto = 'cabeca' | 'torso' | 'perna' | 'escudo' | 'obra_critico' | 'obra' | 'erro' | 'chao'

export interface DesvioBalim {
  readonly dYawRad: number
  readonly dPitchRad: number
}

export interface SpecArma {
  readonly id: TipoArma
  readonly nomePt: string
  readonly siglaPt: string
  readonly resumoPt: string
  readonly cooldownSeg: number
  /** Alcance máximo efetivo em metros (no modo manual). */
  readonly alcanceMax: number
  /** Distância a partir da qual o dano começa a cair (falloff). Igual a `alcanceMax` quando sem queda. */
  readonly alcanceQuedaInicio: number
  /** Piso de multiplicador de distância na borda do alcance (`0..1`). */
  readonly pisoFalloff: number
  /** Dano base por projétil/balim no torso (para Herói Ataque; demais classes escalam pela razão de `SPEC_HEROI`). */
  readonly danoPorBalim: number
  /** Multiplicador ao acertar Cabeça ou Olhos do Dragão. */
  readonly multCabeca: number
  /** Multiplicador ao acertar Topo/Cristal de Obra inimiga. */
  readonly multObraCritico: number
  /** Quantidade de projéteis simultâneos por clique (1 para Carabina/Sniper, 8 para Escopeta). */
  readonly balins: number
  /** Meia-abertura do cone de dispersão em radianos (para Escopeta). */
  readonly aberturaConeRad: number
  /** Fator de redução de abertura quando mirando com RMB (ADS). */
  readonly fatorConeAds: number
  /** Estágios de FOV (em graus) quando segurando/ativando ADS (`[55]` = sem zoom extra). */
  readonly estagiosFovAds: readonly number[]
  /** Rótulos exibidos no HUD para cada estágio de zoom. */
  readonly rotulosZoomAds: readonly string[]
  /** Habilita luneta telescópica completa e corredor inter-minimapa. */
  readonly usaLuneta: boolean
  /** Alcance em minimapas adicionais quando em luneta (0 = só mapa atual, 2 = até 2 minimapas longe). */
  readonly alcanceMinimapasAds: 0 | 1 | 2
  /** Cor HDR do traçante (`[r, g, b]`, valores > 1 acionam Bloom). */
  readonly corTracerHdr: readonly [number, number, number]
  /** Duração visual do rastro/feixe em segundos. */
  readonly duracaoTracerSeg: number
  /** Espessura visual do traçante em metros. */
  readonly espessuraTracer: number
  /** Recuo visual da câmera (pitch kick em radianos). */
  readonly recuoPitchRad: number
  /** Permite tolerância assistida no torso quando o tiro não intersecta uma zona anatômica fina. */
  readonly usaFolgaAssistidaTorso: boolean
}

export const FOV_BASE_GRAUS = 55

export const ORDEM_ARMAS: readonly TipoArma[] = ['carabina', 'escopeta', 'sniper']

export const MULT_ZONA_BASE: Readonly<Record<ZonaImpacto, number>> = {
  cabeca: 5.0,
  torso: 1.0,
  perna: 0.7,
  escudo: 0.75,
  obra_critico: 2.0,
  obra: 1.0,
  erro: 0,
  chao: 0,
}

export const SPEC_ARMA: Readonly<Record<TipoArma, SpecArma>> = {
  carabina: {
    id: 'carabina',
    nomePt: 'Carabina Tática',
    siglaPt: 'CAR',
    resumoPt: 'Equilibrada · Crítico 5× na cabeça',
    cooldownSeg: PARTIDA.shootCooldown,
    alcanceMax: 24,
    alcanceQuedaInicio: 24,
    pisoFalloff: 1,
    danoPorBalim: SPEC_HEROI.ataque.danoTiro, // 12 — preserva baseline do Herói Ataque
    multCabeca: 5.0,
    multObraCritico: 2.0,
    balins: 1,
    aberturaConeRad: 0,
    fatorConeAds: 0.7,
    estagiosFovAds: [42],
    rotulosZoomAds: ['1.3×'],
    usaLuneta: false,
    alcanceMinimapasAds: 0,
    corTracerHdr: [2.2, 1.75, 0.55],
    duracaoTracerSeg: 0.16,
    espessuraTracer: 0.055,
    recuoPitchRad: 0.014,
    usaFolgaAssistidaTorso: true,
  },
  escopeta: {
    id: 'escopeta',
    nomePt: 'Escopeta Pesada',
    siglaPt: 'ESC',
    resumoPt: '8 balins · Devastadora de perto (≤ 15 m)',
    cooldownSeg: 0.85,
    alcanceMax: 15,
    alcanceQuedaInicio: 7,
    pisoFalloff: 0.12,
    danoPorBalim: 3.5, // 8 × 3.5 = 28 torso; 8 × 3.5 × 3.0 = 84 headshot à queima-roupa
    multCabeca: 3.0,
    multObraCritico: 1.6,
    balins: 8,
    aberturaConeRad: (6.5 * Math.PI) / 180,
    fatorConeAds: 0.75,
    estagiosFovAds: [48],
    rotulosZoomAds: ['1.15×'],
    usaLuneta: false,
    alcanceMinimapasAds: 0,
    corTracerHdr: [2.6, 1.15, 0.35],
    duracaoTracerSeg: 0.14,
    espessuraTracer: 0.042,
    recuoPitchRad: 0.048,
    usaFolgaAssistidaTorso: false,
  },
  sniper: {
    id: 'sniper',
    nomePt: 'Rifle Sniper',
    siglaPt: 'SNP',
    resumoPt: 'Luneta 3×/6×/10× · Alcança 2 minimapas (320 m)',
    cooldownSeg: 1.25,
    alcanceMax: 320,
    alcanceQuedaInicio: 320,
    pisoFalloff: 1,
    danoPorBalim: 22, // 22 torso; 22 × 5.0 = 110 headshot
    multCabeca: 5.0,
    multObraCritico: 2.0,
    balins: 1,
    aberturaConeRad: 0,
    fatorConeAds: 0,
    estagiosFovAds: [20, 10, 6],
    rotulosZoomAds: ['3×', '6×', '10×'],
    usaLuneta: true,
    alcanceMinimapasAds: 2,
    corTracerHdr: [0.55, 2.25, 2.8],
    duracaoTracerSeg: 0.65,
    espessuraTracer: 0.075,
    recuoPitchRad: 0.042,
    usaFolgaAssistidaTorso: false,
  },
}

export function armaValida(valor: unknown): TipoArma {
  if (valor === 'escopeta' || valor === 'sniper' || valor === 'carabina') return valor
  return 'carabina'
}

export function proximaArma(atual: TipoArma, direcao: 1 | -1 = 1): TipoArma {
  const idx = ORDEM_ARMAS.indexOf(atual)
  const prox = (idx + direcao + ORDEM_ARMAS.length) % ORDEM_ARMAS.length
  return ORDEM_ARMAS[prox]
}

/**
 * Escala o dano base da arma pela classe do Herói (preservando identidade de Tanque/Construtor/Ataque
 * sem quebrar o baseline do Herói Ataque onde fator === 1.0).
 */
export function danoBaseArmaParaHeroi(arma: TipoArma, classe?: ClasseHeroi): number {
  const spec = SPEC_ARMA[arma]
  const refAtaque = SPEC_HEROI.ataque.danoTiro
  const danoClasse = SPEC_HEROI[classe ?? 'ataque'].danoTiro
  if (arma === 'carabina') return danoClasse
  // Tanque tem bônus de afinidade com Escopeta (+25% sobre a proporção natural da classe)
  const proporcao = Math.max(0.45, danoClasse / refAtaque)
  const afinidade = classe === 'tanque' && arma === 'escopeta' ? 1.55 : 1.0
  return Math.round(spec.danoPorBalim * proporcao * afinidade * 100) / 100
}

/**
 * Multiplicador de dano por zona anatômica respeitando o perfil da arma
 * (Carabina/Sniper 5× na cabeça; Escopeta 3× por balim na cabeça).
 */
export function multiplicadorDaZona(arma: TipoArma, zona: ZonaImpacto, criticosAtivos = true): number {
  if (zona === 'erro' || zona === 'chao') return 0
  if (!criticosAtivos) return 1.0
  const spec = SPEC_ARMA[arma]
  if (zona === 'cabeca') return spec.multCabeca
  if (zona === 'obra_critico') return spec.multObraCritico
  return MULT_ZONA_BASE[zona]
}

/**
 * Fator de queda de dano por distância (`0..1`).
 * Para a Escopeta: 1.0 até 7 m, cai linearmente até `pisoFalloff` em 15 m, e 0 além de `alcanceMax`.
 */
export function fatorFalloffDistancia(arma: TipoArma, distanciaMetros: number): number {
  const spec = SPEC_ARMA[arma]
  if (!Number.isFinite(distanciaMetros) || distanciaMetros < 0) return 0
  if (distanciaMetros > spec.alcanceMax) return 0
  if (distanciaMetros <= spec.alcanceQuedaInicio || spec.alcanceQuedaInicio >= spec.alcanceMax) return 1
  const t = (distanciaMetros - spec.alcanceQuedaInicio) / (spec.alcanceMax - spec.alcanceQuedaInicio)
  return Math.max(spec.pisoFalloff, 1 - t * (1 - spec.pisoFalloff))
}

/**
 * Padrão determinístico de balins (estilo Team Fortress 2 / Apex Legends):
 * 1 balim exatamente no centro + (N - 1) balins igualmente espaçados em anel radial (com leve alternância
 * de raio entre anel interno e externo para cobrir toda a área sem buracos).
 */
export function padraoBalinsArma(arma: TipoArma, adsAtivo: boolean): readonly DesvioBalim[] {
  const spec = SPEC_ARMA[arma]
  if (spec.balins <= 1 || spec.aberturaConeRad <= 0) {
    return [{ dYawRad: 0, dPitchRad: 0 }]
  }
  const abertura = spec.aberturaConeRad * (adsAtivo ? spec.fatorConeAds : 1)
  const lista: DesvioBalim[] = [{ dYawRad: 0, dPitchRad: 0 }]
  const externos = spec.balins - 1
  for (let i = 0; i < externos; i += 1) {
    const ang = (i / externos) * Math.PI * 2
    const raio = i % 2 === 0 ? abertura : abertura * 0.62
    lista.push({
      dYawRad: Math.cos(ang) * raio,
      dPitchRad: Math.sin(ang) * raio,
    })
  }
  return lista
}

/**
 * Retorna o FOV em graus para a arma, estado de ADS e índice de zoom atual.
 */
export function fovEfetivoDaArma(arma: TipoArma, adsAtivo: boolean, indiceZoom: number): number {
  if (!adsAtivo) return FOV_BASE_GRAUS
  const estagios = SPEC_ARMA[arma].estagiosFovAds
  if (estagios.length === 0) return FOV_BASE_GRAUS
  const idx = Math.max(0, Math.min(estagios.length - 1, Math.floor(indiceZoom)))
  return estagios[idx]
}

export function rotuloZoomDaArma(arma: TipoArma, adsAtivo: boolean, indiceZoom: number): string {
  if (!adsAtivo) return '1×'
  const rotulos = SPEC_ARMA[arma].rotulosZoomAds
  if (rotulos.length === 0) return '1×'
  const idx = Math.max(0, Math.min(rotulos.length - 1, Math.floor(indiceZoom)))
  return rotulos[idx]
}

/**
 * Escalonamento trigonométrico de sensibilidade do mouse proporcional a `tan(fov/2)`
 * (padrão Arma/Battlefield): preserva o deslocamento de tela por cm de mouse em zoom 3×/6×/10×.
 */
export function escalarSensibilidadePorFov(fovAtualGraus: number, fovBaseGraus = FOV_BASE_GRAUS): number {
  if (!Number.isFinite(fovAtualGraus) || !Number.isFinite(fovBaseGraus) || fovAtualGraus <= 0.5 || fovBaseGraus <= 0.5) {
    return 1
  }
  const atualRad = ((fovAtualGraus * Math.PI) / 180) * 0.5
  const baseRad = ((fovBaseGraus * Math.PI) / 180) * 0.5
  const razao = Math.tan(atualRad) / Math.tan(baseRad)
  return Math.max(0.06, Math.min(1.5, razao))
}
