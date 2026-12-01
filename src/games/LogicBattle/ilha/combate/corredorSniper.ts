import { PARTIDA } from '../partidaPolicies'
import { alturaDeBaseDoMundo } from '../relevo/geradorRelevo'

/**
 * Corredor Direcional & Geometria Global para a Sniper Inter-Minimapa (Fase C4).
 * Módulo 100% PURO (sem `three` ou React).
 *
 * Em vez de carregar 5×5 = 25 minimapas, o cone da luneta seleciona apenas os 2..5
 * quadrados vizinhos dentro do raio de Chebyshev <= 2 na direção do olhar do atirador.
 */

export const LADO_QUADRADO = PARTIDA.ladoMapa // 112 m
export const MEIA_QUADRADO = PARTIDA.radius // 56 m
export const MAX_PROMOCAO_CORREDOR = 3

export interface IndiceMapa {
  readonly i: number
  readonly j: number
}

export interface AlvoCorredorSniper extends IndiceMapa {
  /** Distância de Chebyshev até `(cenaI, cenaJ)`: 1 ou 2. */
  readonly anel: 1 | 2
  /** Distância do centro do quadrado ao atirador em metros. */
  readonly distCentro: number
}

export function distanciaChebyshev(ai: number, aj: number, bi: number, bj: number): number {
  return Math.max(Math.abs(ai - bi), Math.abs(aj - bj))
}

export function pontoGlobalDoMapa(i: number, j: number, x: number, z: number): { readonly X: number; readonly Z: number } {
  return { X: i * LADO_QUADRADO + x, Z: j * LADO_QUADRADO + z }
}

export function pontoLocalNoMapa(i: number, j: number, X: number, Z: number): { readonly x: number; readonly z: number } {
  return { x: X - i * LADO_QUADRADO, z: Z - j * LADO_QUADRADO }
}

/**
 * Retorna os 2..5 quadrados vizinhos (distância Chebyshev 1 ou 2) cujo perímetro intersecta
 * o cone de visão da luneta Sniper a partir de `(cenaI, cenaJ)` + posição local `(x, z)` e `yaw`.
 * Nunca inclui o próprio quadrado `(cenaI, cenaJ)`.
 */
export function alvosDoCorredorSniper(
  cenaI: number,
  cenaJ: number,
  xLocal: number,
  zLocal: number,
  yaw: number,
  alcanceMinimapas: 0 | 1 | 2 = 2,
): readonly AlvoCorredorSniper[] {
  if (alcanceMinimapas <= 0) return []
  if (!Number.isInteger(cenaI) || !Number.isInteger(cenaJ) || !Number.isFinite(yaw)) return []
  const ox = Number.isFinite(xLocal) ? xLocal : 0
  const oz = Number.isFinite(zLocal) ? zLocal : 0
  // Mesma convenção de `vetorDoOlhar(yaw, 0)` em partidaSim.ts: fx = -sin(yaw), fz = cos(yaw)
  const fx = -Math.sin(yaw)
  const fz = Math.cos(yaw)
  const cosMeioCone = Math.cos((24 * Math.PI) / 180)
  const raioQuadrado = MEIA_QUADRADO * Math.SQRT2 // ~79.2 m

  const selecionados: AlvoCorredorSniper[] = []
  for (let di = -alcanceMinimapas; di <= alcanceMinimapas; di += 1) {
    for (let dj = -alcanceMinimapas; dj <= alcanceMinimapas; dj += 1) {
      const anel = Math.max(Math.abs(di), Math.abs(dj))
      if (anel === 0 || anel > alcanceMinimapas) continue
      const cx = di * LADO_QUADRADO - ox
      const cz = dj * LADO_QUADRADO - oz
      const dist = Math.hypot(cx, cz)
      if (dist < 1e-4) continue
      const along = cx * fx + cz * fz
      if (along < -MEIA_QUADRADO * 0.25) continue
      const perp = Math.abs(cx * fz - cz * fx)
      // Aceita se o raio central cruza a caixa expandida do quadrado OU se o centro está dentro do cone ±24°
      const cruzaCaixa = perp <= MEIA_QUADRADO * 1.18
      const dentroCone = along / dist >= cosMeioCone
      const tocaCone = along > 0 && perp - raioQuadrado * 0.55 <= along * Math.tan((20 * Math.PI) / 180)
      if (cruzaCaixa || dentroCone || tocaCone) {
        selecionados.push({
          i: cenaI + di,
          j: cenaJ + dj,
          anel: anel as 1 | 2,
          distCentro: dist,
        })
      }
    }
  }

  selecionados.sort((a, b) => a.distCentro - b.distCentro)
  // Garante teto enxuto (máx 5 quadrados para orçamento de GPU)
  return selecionados.slice(0, 5)
}

/**
 * Linha de visão 3D global sobre o relevo contínuo `alturaDeBaseDoMundo(X, Z)` entre minimapas.
 * Retorna `true` se alguma colina intermediária bloquear o segmento de `(X0, Y0, Z0)` até `(X1, Y1, Z1)`.
 * Nota: `Y0` e `Y1` devem estar na mesma régua do terreno (sem `Y_SOLO_VISUAL`, ou seja, `hTerreno + alturaSobreSolo`).
 */
export function terrenoBloqueiaLinhaGlobal(
  X0: number,
  Y0: number,
  Z0: number,
  X1: number,
  Y1: number,
  Z1: number,
  alturaFn: (X: number, Z: number) => number = alturaDeBaseDoMundo,
  folga = 0.22,
): boolean {
  if (![X0, Y0, Z0, X1, Y1, Z1].every(Number.isFinite)) return false
  const dist = Math.hypot(X1 - X0, Z1 - Z0)
  if (dist < 2) return false
  // Passo de 2 m (máximo 180 amostras em 360 m) — sub-milissegundo no JS
  const passos = Math.min(180, Math.max(8, Math.ceil(dist / 2)))
  for (let k = 1; k < passos; k += 1) {
    const t = k / passos
    if (t < 0.02 || t > 0.98) continue
    const X = X0 + (X1 - X0) * t
    const Z = Z0 + (Z1 - Z0) * t
    const yLinha = Y0 + (Y1 - Y0) * t
    if (alturaFn(X, Z) + folga > yLinha) {
      return true
    }
  }
  return false
}
