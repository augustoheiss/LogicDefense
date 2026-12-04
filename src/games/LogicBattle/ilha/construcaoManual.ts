import type { TipoArma } from './combate/catalogoArmas'
import {
  type ClasseHeroi,
  DIMENSOES_OBRA,
  PARTIDA,
  type PecaId,
  SPEC_HEROI,
  TEMPO_CONSTRUCAO,
} from './partidaPolicies'

/**
 * Regras puras de Construção Manual, Exclusividade do Herói Construtor (Modo Minecraft & Coleta),
 * Arsenal por Classe e Realocação Tática de Obras (01/12/2026).
 *
 * Módulo 100% PURO (sem `three` ou React) — testado em `construcaoManual.test.ts`.
 */

export function classeInicialHeroi(): ClasseHeroi {
  return PARTIDA.construcaoManual.ativo ? 'construtor' : 'ataque'
}

export function ehClasseConstrutor(classe?: ClasseHeroi): boolean {
  const efetiva = classe ?? classeInicialHeroi()
  return SPEC_HEROI[efetiva].capacidadeConstrutor
}

/**
 * Armas liberadas por classe de herói em 1ª/3ª pessoa:
 * - Herói Construtor: apenas Carabina leve (autodefesa); foco em construção, coleta e Modo Minecraft.
 * - Herói Tanque: Carabina de suporte (alcance curto) + resistência a dano.
 * - Herói Ataque: arsenal completo (Carabina, Escopeta e Rifle Sniper com luneta inter-minimapa).
 */
export function armasPermitidasParaClasse(classe?: ClasseHeroi): readonly TipoArma[] {
  const efetiva = classe ?? classeInicialHeroi()
  if (!PARTIDA.construcaoManual.ativo || efetiva === 'ataque') {
    return ['carabina', 'escopeta', 'sniper']
  }
  return ['carabina']
}

export function classePodeUsarArma(classe: ClasseHeroi | undefined, arma: TipoArma): boolean {
  return armasPermitidasParaClasse(classe).includes(arma)
}

export function armaEfetivaParaClasse(classe: ClasseHeroi | undefined, armaDesejada: TipoArma): TipoArma {
  return classePodeUsarArma(classe, armaDesejada) ? armaDesejada : 'carabina'
}

/**
 * Taxa de avanço da construção por número de Construtores aliados trabalhando no canteiro:
 * - 0 construtores: 0× (obra pausada em andaime — nunca constrói sozinha!)
 * - 1 construtor:   1,00× (tempo base 3×, ex.: Torre 15 s)
 * - 2 construtores: 1,65× (~9,1 s na Torre)
 * - 3 construtores: 2,30× (~6,5 s na Torre)
 */
export function taxaConstrucaoPorConstrutores(qtdConstrutores: number): number {
  if (!Number.isFinite(qtdConstrutores) || qtdConstrutores <= 0) return 0
  const k = Math.floor(qtdConstrutores)
  return 1 + PARTIDA.construcaoManual.bonusConstrutorExtra * (k - 1)
}

/**
 * Custo em madeira para desmontar e remontar uma obra em outro ponto do mapa.
 * Obras evoluídas (Nv 3+) exigem 2 madeiras; Nv 1–2 exigem 1 madeira.
 */
export function custoMadeiraRelocacao(nivelObra: number): number {
  if (!PARTIDA.construcaoManual.ativo) return 0
  return nivelObra >= 3
    ? PARTIDA.construcaoManual.custoMadeiraRelocacaoAvancada
    : PARTIDA.construcaoManual.custoMadeiraRelocacaoBase
}

/**
 * Tempo de reconstrução em andaime após mover uma obra para um novo local.
 */
export function tempoRelocacaoObra(tipo: PecaId): number {
  if (!PARTIDA.construcaoManual.ativo) return 0
  return Math.max(1, Math.round(TEMPO_CONSTRUCAO[tipo] * PARTIDA.construcaoManual.fatorTempoRelocacao))
}

/**
 * Distância euclidiana do ponto `(px, pz)` até o perímetro externo da pegada XZ da obra.
 * Retorna `0` se o ponto estiver encostado ou sobre a pegada.
 */
export function distanciaAoPerimetroObra(
  obra: { readonly x: number; readonly z: number; readonly tipo: PecaId },
  px: number,
  pz: number,
): number {
  const dim = DIMENSOES_OBRA[obra.tipo]
  const hx = dim[0] / 2
  const hz = dim[2] / 2
  const dx = Math.max(0, Math.abs(px - obra.x) - hx)
  const dz = Math.max(0, Math.abs(pz - obra.z) - hz)
  return Math.hypot(dx, dz)
}
