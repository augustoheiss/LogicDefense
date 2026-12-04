import { atirar, createPartida, definirOlhar, type Unidade } from '../partidaSim'
import { LADO_RELEVO, type CampoRelevo } from '../relevo/campoRelevo'
import { perfilVisualDaUnidade } from '../visual/perfilUnidadeVisual'
import { Y_SOLO_VISUAL } from '../visual/suporteFundacao'
import { multiplicadorDaZona } from './catalogoArmas'
import {
  avaliarImpactoAnatomicoUnidade,
  normalizarVetor3,
  resolverConvergenciaMira,
  type Raio3D,
} from './hitboxesAnatomicas'

function assert(condicao: unknown, mensagem: string): asserts condicao {
  if (!condicao) throw new Error(mensagem)
}

function criarCampoPlano(alturaConstante: number): CampoRelevo {
  const alturas = new Float32Array(LADO_RELEVO * LADO_RELEVO)
  alturas.fill(alturaConstante)
  return {
    i: 0,
    j: 0,
    alturas,
    nivelAgua: -10,
    versao: 1,
  }
}

export function run(): void {
  const inimigo: Unidade = {
    id: 10,
    lado: 'inimigo',
    papel: 'horda',
    x: 0,
    z: 10,
    hp: 80,
    hpMax: 80,
    postura: 'vigia',
    ordem: null,
    cooldown: 0,
    segmentos: [],
    alerta: true,
  }

  // 1) Cabeça (5×) vs Torso (1×) vs Pernas (0.7×) em terreno plano
  const yCabeca = Y_SOLO_VISUAL + 0.90
  const yTorso = Y_SOLO_VISUAL + 0.50
  const yPernas = Y_SOLO_VISUAL + 0.12

  const hitCabeca = avaliarImpactoAnatomicoUnidade(
    { origem: { x: 0, y: yCabeca, z: 0 }, direcao: { x: 0, y: 0, z: 1 } },
    inimigo,
    undefined,
    40,
  )
  assert(hitCabeca?.zona === 'cabeca', `esperava 'cabeca', veio ${hitCabeca?.zona}`)
  assert(multiplicadorDaZona('carabina', hitCabeca.zona, true) === 5, 'headshot da carabina deve dar 5×')

  const hitTorso = avaliarImpactoAnatomicoUnidade(
    { origem: { x: 0, y: yTorso, z: 0 }, direcao: { x: 0, y: 0, z: 1 } },
    inimigo,
    undefined,
    40,
  )
  assert(hitTorso?.zona === 'torso', `esperava 'torso', veio ${hitTorso?.zona}`)
  assert(multiplicadorDaZona('carabina', hitTorso.zona, true) === 1, 'torso deve dar 1×')

  const hitPernas = avaliarImpactoAnatomicoUnidade(
    { origem: { x: 0, y: yPernas, z: 0 }, direcao: { x: 0, y: 0, z: 1 } },
    inimigo,
    undefined,
    40,
  )
  assert(hitPernas?.zona === 'perna', `esperava 'perna', veio ${hitPernas?.zona}`)
  assert(multiplicadorDaZona('carabina', hitPernas.zona, true) === 0.7, 'perna deve dar 0.7×')

  // 2) Escudo frontal do Sitiante (0.75×) vs flanco pelas costas (1×)
  const sitiante: Unidade = {
    ...inimigo,
    id: 11,
    papel: 'sitiante',
    alvoYaw: Math.PI, // olhando para -Z (em direção ao atirador em z=0)
  }
  const hitEscudo = avaliarImpactoAnatomicoUnidade(
    { origem: { x: 0, y: Y_SOLO_VISUAL + 0.55, z: 0 }, direcao: { x: 0, y: 0, z: 1 } },
    { ...sitiante, yaw: Math.PI },
    undefined,
    40,
  )
  assert(hitEscudo?.zona === 'escudo', `esperava 'escudo' frontal do sitiante, veio ${hitEscudo?.zona}`)
  assert(multiplicadorDaZona('carabina', hitEscudo.zona, true) === 0.75, 'escudo frontal deve reduzir para 0.75×')

  const hitCostas = avaliarImpactoAnatomicoUnidade(
    { origem: { x: 0, y: Y_SOLO_VISUAL + 0.55, z: 20 }, direcao: { x: 0, y: 0, z: -1 } },
    { ...sitiante, yaw: Math.PI },
    undefined,
    40,
  )
  assert(hitCostas?.zona === 'torso', `esperava 'torso' pelas costas do sitiante, veio ${hitCostas?.zona}`)

  // 3) Alinhamento exato em morro elevado (+4.2 m)
  const campoAlto = criarCampoPlano(4.2)
  const yCabecaMorro = Y_SOLO_VISUAL + 4.2 + 0.90
  const hitMorro = avaliarImpactoAnatomicoUnidade(
    { origem: { x: 0, y: yCabecaMorro, z: 0 }, direcao: { x: 0, y: 0, z: 1 } },
    inimigo,
    campoAlto,
    40,
  )
  assert(hitMorro?.zona === 'cabeca', `headshot em morro +4.2m falhou: veio ${hitMorro?.zona}`)

  // 4) Headshot 5× no Dragão via `atirar` remove múltiplos segmentos
  let st = definirOlhar(createPartida(), 'primeira')
  const dragao: Unidade = {
    id: 777,
    lado: 'inimigo',
    papel: 'dragao',
    x: st.heroi.x,
    z: st.heroi.z + 9,
    hp: 90,
    hpMax: 90,
    alvoYaw: Math.PI, // olhando para o herói (-Z)
    postura: 'vigia',
    ordem: null,
    cooldown: 0,
    segmentos: [1, 2, 3, 4, 5, 6],
    alerta: true,
  }
  st = {
    ...st,
    heroi: { ...st.heroi, classe: 'ataque', yaw: 0, pitch: 0, shootCooldown: 0 },
    unidades: [...st.unidades.filter((u) => u.lado !== 'inimigo'), dragao],
  }
  const [, syDragao, szDragao] = perfilVisualDaUnidade('inimigo', 'dragao', false).escala
  const yOlhosDragao = Y_SOLO_VISUAL + 0.86 * syDragao
  const zOlhosDragao = dragao.z - 0.92 * szDragao
  const dirDragao = normalizarVetor3({
    x: 0,
    y: yOlhosDragao - (Y_SOLO_VISUAL + 1.6),
    z: zOlhosDragao - st.heroi.z,
  })!
  const raioDragao: Raio3D = {
    origem: { x: st.heroi.x, y: Y_SOLO_VISUAL + 1.6, z: st.heroi.z },
    direcao: dirDragao,
  }
  const stDepois = atirar(st, { raioCamera: raioDragao, precisaoAnatomica: true })
  const dragaoDepois = stDepois.unidades.find((u) => u.id === 777)!
  const ultEvDragao = stDepois.eventosCombate?.[stDepois.eventosCombate.length - 1]
  assert(
    ultEvDragao && ultEvDragao.critico === true && ultEvDragao.dano >= 50,
    `headshot 5× no Dragão deveria emitir evento crítico com dano >= 50 (dano=${ultEvDragao?.dano}, critico=${ultEvDragao?.critico})`,
  )
  assert(
    dragaoDepois.segmentos.length <= dragao.segmentos.length - 2,
    `headshot 5× no Dragão deveria remover pelo menos 2 segmentos (sobrou ${dragaoDepois.segmentos.length})`,
  )

  // 5) Convergência 3ª pessoa elimina paralaxe do ombro (câmera deslocada em X = +0.85 m, Z = -4.2 m)
  const alvoCabeca3p = { x: inimigo.x, y: Y_SOLO_VISUAL + 0.95, z: inimigo.z }
  const cam3p = { x: 0.85, y: 1.8, z: -4.2 }
  const raioCam3p: Raio3D = {
    origem: cam3p,
    direcao: normalizarVetor3({
      x: alvoCabeca3p.x - cam3p.x,
      y: alvoCabeca3p.y - cam3p.y,
      z: alvoCabeca3p.z - cam3p.z,
    })!,
  }
  const cano = { x: 0, y: Y_SOLO_VISUAL + 1.6, z: 0 }
  const conv = resolverConvergenciaMira(raioCam3p, cano, 30, [inimigo], [], undefined)
  assert(conv.zonaPrevista === 'cabeca', `convergência 3P deveria travar em 'cabeca', veio ${conv.zonaPrevista}`)
  const hitPeloCano = avaliarImpactoAnatomicoUnidade(conv.raioBalistico, inimigo, undefined, 30)
  assert(hitPeloCano?.zona === 'cabeca', `raio balístico saído do cano deveria acertar 'cabeca', veio ${hitPeloCano?.zona}`)
}
