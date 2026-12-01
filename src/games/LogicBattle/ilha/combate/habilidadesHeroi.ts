import type { PartidaState } from '../partidaSim'
import { registrarEventoCombate } from './eventosCombate'

/**
 * Habilidade Tática do Herói — Varredura / Sinalizador (Fase V5, inspirada no Scanner Sweep do StarCraft II).
 * Revela névoa de guerra e ilumina alvos noturnos em raio de 26 m por 8 s (cooldown 35 s),
 * potencializando emboscadas e disparos de Sniper.
 */

export const VARREDURA_COOLDOWN_SEG = 35
export const VARREDURA_DURACAO_SEG = 8
export const VARREDURA_RAIO_M = 26

export interface VarreduraAtiva {
  readonly x: number
  readonly z: number
  readonly expiraEm: number
  readonly raio: number
}

export function podeUsarVarredura(state: PartidaState): boolean {
  if (state.derrota) return false
  return (state.varreduraCooldown ?? 0) <= 0
}

export function ativarVarreduraTatica(state: PartidaState, x?: number, z?: number): PartidaState {
  if (!podeUsarVarredura(state)) return state
  const alvoX = x !== undefined && Number.isFinite(x) ? x : state.heroi.x
  const alvoZ = z !== undefined && Number.isFinite(z) ? z : state.heroi.z

  let proximo: PartidaState = {
    ...state,
    varreduraCooldown: VARREDURA_COOLDOWN_SEG,
    varreduraAtiva: {
      x: alvoX,
      z: alvoZ,
      expiraEm: state.tempo + VARREDURA_DURACAO_SEG,
      raio: VARREDURA_RAIO_M,
    },
  }

  proximo = registrarEventoCombate(proximo, {
    tipo: 'torre',
    lado: 'aliado',
    origem: { x: alvoX, y: 22, z: alvoZ },
    destino: { x: alvoX, y: 0.2, z: alvoZ },
    corHdr: [0.6, 2.4, 3.2],
    espessura: 0.24,
    duracaoSeg: 0.45,
    alturaArco: 0,
    acertou: false,
    zona: 'erro',
    dano: 0,
    critico: false,
    abateu: false,
    distanciaMetros: 22,
    tempoSim: state.tempo,
    rotuloAtacante: 'Varredura',
    rotuloAlvo: 'Área revelada (26 m)',
  })

  return proximo
}

export function pontoIluminadoPorVarredura(state: PartidaState, x: number, z: number): boolean {
  const v = state.varreduraAtiva
  if (!v || state.tempo >= v.expiraEm) return false
  return Math.hypot(x - v.x, z - v.z) <= v.raio
}
