import { PARTIDA } from '../partidaPolicies'
import { hashDeterministicoCombate, type Ponto3D } from './eventosCombate'

/**
 * Regras puras do auto-combate no Modo Império (Fase C1).
 *
 * Princípio de design `[D-usuário]`:
 * - Na visão de Império, heróis e tropas atiram automaticamente com dano padrão reduzido (`0.45×`)
 *   e taxa de acerto moderada (`~72%`), mantendo o campo vivo e tático sem anular o incentivo
 *   de assumir a mira manual em 1ª/3ª pessoa para cravar críticos de `5×` na cabeça.
 */

export const FATOR_DANO_IMPERIO_PADRAO = 0.45
export const TAXA_ACERTO_IMPERIO_PADRAO = 0.72

/**
 * Decide de forma 100% determinística se um disparo automático do Modo Império acertou.
 * O disparo de índice `0` (primeiro tiro de um teste curto ou de uma ordem nova) sempre acerta,
 * garantindo previsibilidade em regressões enquanto mantém a taxa de longo prazo em ~`taxaAcerto`.
 */
export function acertouAutoImperio(
  seqCombate: number,
  atiradorId: number,
  alvoId: number,
  taxaAcerto = PARTIDA.combate.taxaAcertoImperio,
): boolean {
  if (taxaAcerto >= 1) return true
  if (taxaAcerto <= 0) return false
  if (seqCombate <= 0) return true
  return hashDeterministicoCombate(seqCombate + 17, atiradorId * 31 + 7, alvoId * 13 + 3) < taxaAcerto
}

/**
 * Calcula o dano efetivo de um tiro automático no Império (nunca aplica crítico de ponto fraco).
 */
export function danoAutoImperio(danoBase: number, fator = PARTIDA.combate.fatorDanoImperio): number {
  if (!Number.isFinite(danoBase) || danoBase <= 0) return 0
  return Math.round(danoBase * fator * 100) / 100
}

/**
 * Calcula um ponto de impacto desviado (raspando ao lado do alvo ou batendo no chão)
 * quando um disparo automático no Império erra, gerando traçante e faísca visíveis no campo.
 */
export function pontoDesvioErro(
  origem: Ponto3D,
  alvo: Ponto3D,
  seqCombate: number,
  atiradorId: number,
): Ponto3D {
  const dx = alvo.x - origem.x
  const dz = alvo.z - origem.z
  const dist = Math.max(0.5, Math.hypot(dx, dz))
  // Perpendicular horizontal ao tiro
  const px = -dz / dist
  const pz = dx / dist
  const h1 = hashDeterministicoCombate(seqCombate + 53, atiradorId, 11)
  const h2 = hashDeterministicoCombate(seqCombate + 97, atiradorId, 29)
  const lado = h1 < 0.5 ? -1 : 1
  const desvioLat = (0.85 + h2 * 0.95) * lado
  const desvioProf = (h1 - 0.5) * 1.4
  return {
    x: alvo.x + px * desvioLat + (dx / dist) * desvioProf,
    y: Math.max(alvo.y - 0.55, alvo.y - 0.85 * h2),
    z: alvo.z + pz * desvioLat + (dz / dist) * desvioProf,
  }
}
