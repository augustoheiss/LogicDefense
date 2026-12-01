import type { TipoArma, ZonaImpacto } from './catalogoArmas'

/**
 * Barramento imutável de eventos de combate (CQRS / Event-Driven Combat Bus).
 * Módulo 100% PURO (sem `three` ou React).
 *
 * Por que um ring-buffer com cursor monotônico (`seq`):
 * `stepPartida` pode rodar múltiplos sub-steps no mesmo frame (`while (budget > 1e-8)`) e
 * `atirar()` pode ser chamado diretamente por clique fora de `stepPartida`. Zerar o array em
 * cada sub-step perderia eventos antes do `useFrame` desenhar os traçantes/sons. Com TTL curto
 * (0,45 s), cap rígido (64) e `seq` monotônico, nenhum evento se perde e a memória é O(1).
 */

export type TipoEventoCombate =
  | 'tiro_carabina'
  | 'tiro_escopeta'
  | 'tiro_sniper'
  | 'flecha'
  | 'torre'
  | 'golpe_melee'
  | 'abate'

export interface Ponto3D {
  readonly x: number
  readonly y: number
  readonly z: number
}

export interface EventoCombate {
  readonly seq: number
  readonly tipo: TipoEventoCombate
  readonly lado: 'aliado' | 'inimigo'
  readonly origem: Ponto3D
  readonly destino: Ponto3D
  readonly corHdr: readonly [number, number, number]
  readonly espessura: number
  readonly duracaoSeg: number
  /** Altura do arco parabólico em metros (`0` para linha reta; `> 0` para flechas/virotes). */
  readonly alturaArco: number
  readonly acertou: boolean
  readonly zona: ZonaImpacto
  readonly dano: number
  readonly critico: boolean
  readonly abateu?: boolean
  readonly distanciaMetros: number
  readonly tempoSim: number
  readonly arma?: TipoArma
  readonly rotuloAtacante?: string
  readonly rotuloAlvo?: string
  readonly mapaDestino?: { readonly i: number; readonly j: number }
}

export type NovoEventoCombate = Omit<EventoCombate, 'seq'>

export const MAX_EVENTOS_COMBATE = 64
export const TTL_EVENTO_COMBATE_SEG = 0.45

function pontoFinito(p: Ponto3D): boolean {
  return Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)
}

export interface EstadoEventosCombate {
  readonly eventosCombate?: readonly EventoCombate[]
  readonly seqEventoCombate?: number
  readonly tempo: number
}

/**
 * Remove eventos expirados pelo TTL, preservando a ordem cronológica crescente de `seq`.
 */
export function podarEventosCombate(
  eventos: readonly EventoCombate[] | undefined,
  tempoAtual: number,
): readonly EventoCombate[] {
  if (!eventos || eventos.length === 0) return []
  const filtrados = eventos.filter((ev) => tempoAtual - ev.tempoSim <= TTL_EVENTO_COMBATE_SEG && tempoAtual >= ev.tempoSim - 0.05)
  if (filtrados.length === eventos.length) return eventos
  return filtrados.length > MAX_EVENTOS_COMBATE ? filtrados.slice(filtrados.length - MAX_EVENTOS_COMBATE) : filtrados
}

/**
 * Anexa um novo evento validado ao buffer imutável (Crash Early contra NaN/Infinity).
 */
export function registrarEventoCombate<T extends EstadoEventosCombate>(
  state: T,
  evento: NovoEventoCombate,
): T {
  if (!pontoFinito(evento.origem) || !pontoFinito(evento.destino)) return state
  if (!Number.isFinite(evento.dano) || evento.dano < 0) return state
  if (!Number.isFinite(evento.duracaoSeg) || evento.duracaoSeg <= 0) return state
  const seq = (state.seqEventoCombate ?? 0) + 1
  const vivos = podarEventosCombate(state.eventosCombate, state.tempo)
  const novo: EventoCombate = { ...evento, seq }
  const combinados = vivos.length >= MAX_EVENTOS_COMBATE
    ? [...vivos.slice(vivos.length - (MAX_EVENTOS_COMBATE - 1)), novo]
    : [...vivos, novo]
  return {
    ...state,
    seqEventoCombate: seq,
    eventosCombate: combinados,
  }
}

/**
 * Hash determinístico puro em `[0, 1)` para dispersão/precisão do auto-fire no Império.
 * Nunca usa `Math.random()`: o mesmo estado e sequência sempre produzem o mesmo resultado em testes.
 */
export function hashDeterministicoCombate(sementeA: number, sementeB: number, sementeC = 0): number {
  let h = (Math.imul(Math.floor(sementeA) | 0, 374761393) + Math.imul(Math.floor(sementeB) | 0, 668265263) + Math.imul(Math.floor(sementeC) | 0, 1442695041)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h = h ^ (h >>> 16)
  return (h >>> 0) / 4294967296
}
