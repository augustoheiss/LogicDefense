import { type Papel, PARTIDA } from '../partidaPolicies'
import type { Obra, PartidaState, Unidade } from '../partidaSim'
import { estadoDiaNoite } from '../visual/cicloDiaNoite'
import { hashDeterministicoCombate, registrarEventoCombate } from './eventosCombate'

/**
 * Ecossistema de Fauna Selvagem Noturna do LogicBattle (Fase V4).
 * Módulo 100% PURO (sem `three` ou React) — testado em `faunaNoturna.test.ts`.
 *
 * Criaturas noturnas:
 * - Aranha Gigante (`aranha_gigante`): rápida, 6 olhos vermelhos HDR (5×), teia que desacelera por 2s.
 * - Lobo Sombrio (`lobo_sombrio`): matilha ágil nos flancos, olhos ciano HDR (5×).
 * - Urso Alfa (`urso_alfa`): surge a partir da 2ª noite, tanque selvagem com recompensa generosa.
 *
 * Regras estratégicas:
 * - Só nascem à noite (`fase === 'noite'`), fora do raio seguro (`18 m`) de Núcleos e Fogueiras aliadas.
 * - Ao amanhecer (`fase === 'amanhecer'`), recuam e sofrem dano solar progressivo até desaparecerem.
 * - Abater criaturas selvagens rende Ouro, Madeira e (no Urso Alfa) Vida extra!
 */

export type PapelSelvagem = 'aranha_gigante' | 'lobo_sombrio' | 'urso_alfa'

export interface SpecCriaturaSelvagem {
  readonly papel: PapelSelvagem
  readonly nomePt: string
  readonly hp: number
  readonly velocidade: number
  readonly dano: number
  readonly alcance: number
  readonly cooldownSeg: number
  readonly recompensaOuro: number
  readonly recompensaMadeira: number
  readonly recompensaVida: number
  readonly noiteMinima: number
}

export const SPEC_CRIATURA_SELVAGEM: Readonly<Record<PapelSelvagem, SpecCriaturaSelvagem>> = {
  aranha_gigante: {
    papel: 'aranha_gigante',
    nomePt: 'Aranha Gigante',
    hp: 34,
    velocidade: 4.1,
    dano: 4,
    alcance: 2.3,
    cooldownSeg: 1.15,
    recompensaOuro: 2,
    recompensaMadeira: 2,
    recompensaVida: 0,
    noiteMinima: 1,
  },
  lobo_sombrio: {
    papel: 'lobo_sombrio',
    nomePt: 'Lobo Sombrio',
    hp: 24,
    velocidade: 4.8,
    dano: 3,
    alcance: 1.9,
    cooldownSeg: 0.95,
    recompensaOuro: 1,
    recompensaMadeira: 1,
    recompensaVida: 0,
    noiteMinima: 1,
  },
  urso_alfa: {
    papel: 'urso_alfa',
    nomePt: 'Urso Alfa',
    hp: 78,
    velocidade: 2.9,
    dano: 8,
    alcance: 2.4,
    cooldownSeg: 1.6,
    recompensaOuro: 4,
    recompensaMadeira: 4,
    recompensaVida: 2,
    noiteMinima: 2,
  },
}

export function ehCriaturaSelvagem(papel: Papel): papel is PapelSelvagem {
  return papel === 'aranha_gigante' || papel === 'lobo_sombrio' || papel === 'urso_alfa'
}

export function recompensaAbateSelvagem(papel: Papel): { ouro: number; madeira: number; vida: number } {
  if (!ehCriaturaSelvagem(papel)) return { ouro: 0, madeira: 0, vida: 0 }
  const spec = SPEC_CRIATURA_SELVAGEM[papel]
  return {
    ouro: spec.recompensaOuro,
    madeira: spec.recompensaMadeira,
    vida: spec.recompensaVida,
  }
}

export function pontoProtegidoDeFauna(x: number, z: number, obras: readonly Obra[]): boolean {
  const raio = PARTIDA.faunaNoturna.raioSeguroFogueira
  for (const o of obras) {
    if (o.lado !== 'nosso' || o.hp <= 0) continue
    if (o.tipo === 'fogueira' || o.tipo === 'nucleo') {
      if (Math.hypot(x - o.x, z - o.z) < raio) return true
    }
  }
  return false
}

const MAX_FAUNA_NOTURNA = 6
const PERIODO_SPAWN_NOITE_SEG = 16

/**
 * Executa o ciclo de fauna selvagem noturna:
 * 1) Na noite, spawna Aranhas Gigantes, Lobos Sombrios (e Urso Alfa a partir da noite 2) em bordas escuras.
 * 2) Ao amanhecer/dia, aplica queima solar gradual para limpar criaturas sobreviventes.
 */
export function passoFaunaNoturna(state: PartidaState, dt: number): PartidaState {
  if (!PARTIDA.diaNoite.ativo || !PARTIDA.faunaNoturna.ativo || state.derrota) return state
  const dn = estadoDiaNoite(state.bioma, state.tempo)

  // De dia ou amanhecer: criaturas selvagens sobreviventes enfraquecem ao sol e recuam
  if (dn.fase === 'amanhecer' || dn.fase === 'dia') {
    const temSelvagem = state.unidades.some((u) => u.hp > 0 && ehCriaturaSelvagem(u.papel))
    if (!temSelvagem) return state
    const danoSolar = dn.fase === 'dia' ? 14 * dt : 7 * dt
    let mudou = false
    const novasUnidades = state.unidades.map((u) => {
      if (u.hp <= 0 || !ehCriaturaSelvagem(u.papel)) return u
      mudou = true
      const hpNovo = Math.max(0, u.hp - danoSolar)
      return { ...u, hp: hpNovo }
    })
    return mudou ? { ...state, unidades: novasUnidades } : state
  }

  if (dn.fase !== 'noite') return state

  const relogio = (state.relogioFaunaNoturna ?? 0) + dt
  const vivas = state.unidades.filter((u) => u.hp > 0 && ehCriaturaSelvagem(u.papel))
  const inimigosVivosTotal = state.unidades.filter((u) => u.lado === 'inimigo' && u.hp > 0).length
  const vagasGlobais = PARTIDA.enemyCap - inimigosVivosTotal
  if (relogio < PERIODO_SPAWN_NOITE_SEG || vivas.length >= MAX_FAUNA_NOTURNA || vagasGlobais <= 0) {
    return { ...state, relogioFaunaNoturna: relogio }
  }

  // Escolhe quais arquétipos podem nascer nesta noite
  const candidatos: PapelSelvagem[] = []
  if (PARTIDA.faunaNoturna.aranha) candidatos.push('aranha_gigante')
  if (PARTIDA.faunaNoturna.lobo) candidatos.push('lobo_sombrio')
  if (PARTIDA.faunaNoturna.urso && dn.numeroDia >= 2) candidatos.push('urso_alfa')
  if (candidatos.length === 0) return { ...state, relogioFaunaNoturna: 0 }

  const semente = Math.floor(state.tempo * 10) + state.nextId * 17 + dn.numeroDia * 31
  const escolha = candidatos[Math.floor(hashDeterministicoCombate(semente, 11) * candidatos.length) % candidatos.length]
  const spec = SPEC_CRIATURA_SELVAGEM[escolha]
  const qtd = Math.min(
    vagasGlobais,
    escolha === 'lobo_sombrio' ? Math.min(2, MAX_FAUNA_NOTURNA - vivas.length) : 1,
  )

  // Procura ponto fora da zona segura das Fogueiras/Núcleo (entre 24 m e 46 m do herói/centro)
  let spawnX = 32
  let spawnZ = 32
  let achou = false
  const cx = state.semCorpo ? 0 : state.heroi.x
  const cz = state.semCorpo ? 0 : state.heroi.z
  for (let t = 0; t < 14; t += 1) {
    const ang = hashDeterministicoCombate(semente + t * 13, 29) * Math.PI * 2
    const dist = 24 + hashDeterministicoCombate(semente + t * 23, 47) * 20
    const px = Math.max(-48, Math.min(48, cx + Math.cos(ang) * dist))
    const pz = Math.max(-48, Math.min(48, cz + Math.sin(ang) * dist))
    if (!pontoProtegidoDeFauna(px, pz, state.obras)) {
      spawnX = Math.round(px * 10) / 10
      spawnZ = Math.round(pz * 10) / 10
      achou = true
      break
    }
  }
  if (!achou) return { ...state, relogioFaunaNoturna: 0 }

  let nextId = state.nextId
  const nascidas: Unidade[] = []
  for (let k = 0; k < qtd; k += 1) {
    const offX = k === 0 ? 0 : 2.1
    const offZ = k === 0 ? 0 : -1.6
    nascidas.push({
      id: nextId++,
      lado: 'inimigo',
      papel: spec.papel,
      x: Math.max(-50, Math.min(50, spawnX + offX)),
      z: Math.max(-50, Math.min(50, spawnZ + offZ)),
      hp: spec.hp,
      hpMax: spec.hp,
      postura: 'vigia',
      ordem: null,
      cooldown: 0.4,
      segmentos: [],
      alerta: true,
    })
  }

  let proximo: PartidaState = {
    ...state,
    nextId,
    relogioFaunaNoturna: 0,
    unidades: [...state.unidades, ...nascidas],
  }

  if (PARTIDA.combate.vfxAtivo) {
    proximo = registrarEventoCombate(proximo, {
      tipo: 'abate',
      lado: 'inimigo',
      origem: { x: spawnX, y: 1.2, z: spawnZ },
      destino: { x: spawnX, y: 1.2, z: spawnZ },
      corHdr: escolha === 'lobo_sombrio' ? [0.6, 1.8, 2.6] : [2.4, 0.4, 0.3],
      espessura: 0.14,
      duracaoSeg: 0.28,
      alturaArco: 0,
      acertou: false,
      zona: 'erro',
      dano: 0,
      critico: false,
      abateu: false,
      distanciaMetros: 0,
      tempoSim: state.tempo,
      rotuloAtacante: 'Noite',
      rotuloAlvo: `${spec.nomePt} surgiu!`,
    })
  }

  return proximo
}
