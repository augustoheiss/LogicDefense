import type { BiomaId } from '../biomaRecursos'
import { PARTIDA } from '../partidaPolicies'
import { BIOMA_VISUAL_CATALOG } from './biomaVisualCatalog'

/**
 * Ciclo contínuo e determinístico de Dia e Noite do LogicBattle (Fase V3).
 * Módulo 100% PURO (sem `three` ou React) — testado em `cicloDiaNoite.test.ts`.
 *
 * Ritmo padrão (360 s = 6 minutos por ciclo completo):
 * - 0.00 .. 0.52 (~3m07s): Dia pleno (cores vibrantes do bioma, expansão e contas).
 * - 0.52 .. 0.64 (~43s):   Entardecer / Golden Hour (sol quente, sombras douradas, alerta de crepúsculo).
 * - 0.64 .. 0.90 (~1m34s): Noite estrelada com Lua prateada + fauna selvagem noturna + tochas HDR no Bloom.
 * - 0.90 .. 1.00 (~36s):   Amanhecer rosado/dourado (fauna selvagem recua e enfraquece ao sol).
 *
 * Invariante R1 (Legibilidade): a noite NUNCA vira tela preta; mantém piso luminoso lunar azulado
 * (`intensidadeSol >= 0.46`, `intensidadeHemisf >= 0.38`) para contraste dramático com tochas e olhos HDR.
 */

export type FaseDiaNoite = 'dia' | 'entardecer' | 'noite' | 'amanhecer'

export interface EstadoDiaNoite {
  readonly ativo: boolean
  readonly fase: FaseDiaNoite
  /** Fração do ciclo em [0, 1). */
  readonly ciclo01: number
  /** 0 = dia pleno, 1 = noite plena (transição suave). */
  readonly fatorNoite: number
  /** 0 = normal, 1 = pico de Golden Hour (entardecer ou amanhecer). */
  readonly fatorCrepusculo: number
  /** Índice inteiro do dia/noite atual (1 na 1ª noite, 2 na 2ª, etc.). */
  readonly numeroDia: number
  /** Relógio estilizado para HUD (ex.: "14:20" ou "22:45"). */
  readonly horaTexto: string
  readonly corCeuTopo: string
  readonly corCeuHorizonte: string
  readonly corFog: string
  readonly corSolOuLua: string
  readonly intensidadeSol: number
  readonly corHemisfCeu: string
  readonly corHemisfChao: string
  readonly intensidadeHemisf: number
  /** Multiplicador de brilho de tochas, fogueiras e olhos HDR (1.0 de dia, até 2.4 à noite). */
  readonly multiplicadorBrilhoNoturno: number
  /** Fator aplicado ao raio de visão normal na névoa de guerra (1.0 de dia, 0.78 à noite). */
  readonly fatorVisaoNoturna: number
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-6, edge1 - edge0))
  return t * t * (3 - 2 * t)
}

function hexParaRgb(hex: string): [number, number, number] {
  const limpo = hex.replace('#', '')
  const n = parseInt(limpo.length === 3 ? limpo.split('').map((c) => c + c).join('') : limpo, 16)
  if (!Number.isFinite(n)) return [128, 128, 128]
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function rgbParaHex(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')
  return `#${c(r)}${c(g)}${c(b)}`
}

export function misturarCorHex(a: string, b: string, t: number): string {
  const k = clamp01(t)
  const [ar, ag, ab] = hexParaRgb(a)
  const [br, bg, bb] = hexParaRgb(b)
  return rgbParaHex(ar + (br - ar) * k, ag + (bg - ag) * k, ab + (bb - ab) * k)
}

/**
 * Calcula o estado solar/lunar determinístico no instante `tempoSeg` da partida.
 * Quando `ativo === false`, devolve o dia fixo do catálogo do bioma (rollback I1 exato).
 */
export function estadoDiaNoite(
  bioma: BiomaId,
  tempoSeg: number,
  opcoes?: { readonly ativo?: boolean; readonly duracaoCicloSeg?: number },
): EstadoDiaNoite {
  const cat = BIOMA_VISUAL_CATALOG[bioma]
  const ativo = opcoes?.ativo ?? PARTIDA.diaNoite.ativo
  const duracao = Math.max(30, opcoes?.duracaoCicloSeg ?? PARTIDA.diaNoite.duracaoCicloSeg)
  const tSeguro = Number.isFinite(tempoSeg) && tempoSeg >= 0 ? tempoSeg : 0

  if (!ativo) {
    return {
      ativo: false,
      fase: 'dia',
      ciclo01: 0.25,
      fatorNoite: 0,
      fatorCrepusculo: 0,
      numeroDia: 1,
      horaTexto: '12:00',
      corCeuTopo: cat.ceuTopo,
      corCeuHorizonte: cat.ceuHorizonte,
      corFog: cat.fogCor,
      corSolOuLua: cat.corSol,
      intensidadeSol: cat.intensidadeSol,
      corHemisfCeu: cat.luzCeu,
      corHemisfChao: cat.luzChao,
      intensidadeHemisf: cat.intensidadeHemisf,
      multiplicadorBrilhoNoturno: 1,
      fatorVisaoNoturna: 1,
    }
  }

  const numeroDia = Math.floor(tSeguro / duracao) + 1
  const ciclo01 = (tSeguro % duracao) / duracao

  // Fase nominal
  let fase: FaseDiaNoite = 'dia'
  if (ciclo01 >= 0.52 && ciclo01 < 0.64) fase = 'entardecer'
  else if (ciclo01 >= 0.64 && ciclo01 < 0.90) fase = 'noite'
  else if (ciclo01 >= 0.90) fase = 'amanhecer'

  // Curvas contínuas [0..1]
  const entrandoNoite = smoothstep(0.55, 0.67, ciclo01)
  const saindoNoite = 1 - smoothstep(0.88, 0.98, ciclo01)
  const fatorNoite = clamp01(entrandoNoite * saindoNoite)

  const picoEntardecer = smoothstep(0.49, 0.57, ciclo01) * (1 - smoothstep(0.59, 0.68, ciclo01))
  const picoAmanhecer = smoothstep(0.87, 0.94, ciclo01) * (1 - smoothstep(0.96, 1.0, ciclo01))
  const fatorCrepusculo = clamp01(Math.max(picoEntardecer, picoAmanhecer))

  // Relógio simbólico (ciclo 0 = 07:00 da manhã -> 0.55 = 18:00 -> 0.77 = 00:00 -> 0.95 = 05:30)
  const horas = (7 + ciclo01 * 24) % 24
  const hh = Math.floor(horas).toString().padStart(2, '0')
  const mm = Math.floor((horas - Math.floor(horas)) * 60)
    .toString()
    .padStart(2, '0')

  // Paletas Golden Hour + Noite Estrelada Legível (R1)
  const topoGolden = misturarCorHex(cat.ceuTopo, '#4c2c52', 0.58)
  const horGolden = misturarCorHex(cat.ceuHorizonte, '#f97316', 0.62)
  const fogGolden = misturarCorHex(cat.fogCor, '#ea8c55', 0.52)

  const topoNoite = '#070d1f'
  const horNoite = '#162544'
  const fogNoite = '#13203b'

  const corCeuTopo = misturarCorHex(misturarCorHex(cat.ceuTopo, topoGolden, fatorCrepusculo), topoNoite, fatorNoite)
  const corCeuHorizonte = misturarCorHex(
    misturarCorHex(cat.ceuHorizonte, horGolden, fatorCrepusculo),
    horNoite,
    fatorNoite,
  )
  const corFog = misturarCorHex(misturarCorHex(cat.fogCor, fogGolden, fatorCrepusculo), fogNoite, fatorNoite)
  const corSolOuLua = misturarCorHex(
    misturarCorHex(cat.corSol, '#fb923c', fatorCrepusculo),
    '#8cb4ff',
    fatorNoite,
  )

  // Piso de iluminação noturna (R1): nunca escuro demais para jogar no Império ou em 1ª/3ª pessoa
  const intensidadeSol = Math.max(
    0.46,
    cat.intensidadeSol * (1 - fatorNoite * 0.58) * (1 - fatorCrepusculo * 0.14),
  )
  const intensidadeHemisf = Math.max(
    0.38,
    cat.intensidadeHemisf * (1 - fatorNoite * 0.42),
  )
  const corHemisfCeu = misturarCorHex(misturarCorHex(cat.luzCeu, '#fdba74', fatorCrepusculo * 0.55), '#3b5998', fatorNoite)
  const corHemisfChao = misturarCorHex(cat.luzChao, '#162033', fatorNoite * 0.8)

  return {
    ativo: true,
    fase,
    ciclo01,
    fatorNoite,
    fatorCrepusculo,
    numeroDia,
    horaTexto: `${hh}:${mm}`,
    corCeuTopo,
    corCeuHorizonte,
    corFog,
    corSolOuLua,
    intensidadeSol,
    corHemisfCeu,
    corHemisfChao,
    intensidadeHemisf,
    multiplicadorBrilhoNoturno: 1 + fatorNoite * 1.35 + fatorCrepusculo * 0.35,
    fatorVisaoNoturna: 1 - fatorNoite * 0.22,
  }
}

export function ehNoiteNoCiclo(tempoSeg: number, duracaoCicloSeg = PARTIDA.diaNoite.duracaoCicloSeg): boolean {
  if (!PARTIDA.diaNoite.ativo) return false
  return estadoDiaNoite('clareira', tempoSeg, { ativo: true, duracaoCicloSeg }).fase === 'noite'
}
