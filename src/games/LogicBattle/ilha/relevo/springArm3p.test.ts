import { PARTIDA } from '../partidaPolicies'
import { posicaoDaCamera3p } from './alturaDoAtor'
import { LADO_RELEVO, type CampoRelevo } from './campoRelevo'
import { opacidadeAvatarPorDistancia, resolverCamera3pOts } from './springArm3p'

function assert(condicao: unknown, mensagem: string): asserts condicao {
  if (!condicao) throw new Error(mensagem)
}

function campoPlano(altura = 0): CampoRelevo {
  const alturas = new Float32Array(LADO_RELEVO * LADO_RELEVO)
  alturas.fill(altura)
  return { i: 0, j: 0, alturas, nivelAgua: -10, versao: 1 }
}

export function run(): void {
  const ator = { x: 0, y: 0, z: 0 }
  const olharReto = { x: 0, y: 0, z: 1 }
  const vistaBase = posicaoDaCamera3p(undefined, ator, olharReto, 0, 5.5)

  // 1) Offset lateral OTS permanece firme mesmo quando dist encolhe (pitch > 0) — boneco não tapa a mira!
  const olharCima = { x: 0, y: 0.65, z: 0.76 }
  const baseCurta = posicaoDaCamera3p(undefined, ator, olharCima, 0, 2.4)
  const otsCurta = resolverCamera3pOts(baseCurta, {
    campo: undefined,
    ator,
    olhar: olharCima,
    yaw: 0,
    distBase: 2.4,
    ladoOmbro: 1,
    adsAtivo: false,
  })
  assert(
    Math.abs(otsCurta.vista.pos.x) > 0.95,
    `offset lateral OTS não deve colapsar perto do herói (veio x=${otsCurta.vista.pos.x})`,
  )
  assert(
    otsCurta.vista.pos.y > baseCurta.pos.y + 0.15,
    'câmera OTS deve elevar acima dos ombros do herói',
  )

  // 2) Troca de ombro (ladoOmbro = -1) espelha X perfeitamente
  const otsDir = resolverCamera3pOts(vistaBase, {
    campo: undefined,
    ator,
    olhar: olharReto,
    yaw: 0,
    distBase: 5.5,
    ladoOmbro: 1,
    adsAtivo: false,
  })
  const otsEsq = resolverCamera3pOts(vistaBase, {
    campo: undefined,
    ator,
    olhar: olharReto,
    yaw: 0,
    distBase: 5.5,
    ladoOmbro: -1,
    adsAtivo: false,
  })
  assert(
    Math.abs(otsDir.vista.pos.x + otsEsq.vista.pos.x) < 1e-6 && Math.abs(otsDir.vista.pos.x) > 0.95,
    'troca de ombro (V) deve espelhar deslocamento lateral',
  )

  // 3) ADS em 3P aproxima suavemente para sobre o ombro (~3 m)
  const otsAds = resolverCamera3pOts(vistaBase, {
    campo: undefined,
    ator,
    olhar: olharReto,
    yaw: 0,
    distBase: 5.5,
    ladoOmbro: 1,
    adsAtivo: true,
  })
  assert(otsAds.distEfetiva <= 3.1 && otsAds.distEfetiva >= 2.8, `distância ADS 3P fora do esperado: ${otsAds.distEfetiva}`)

  // 4) Spring-arm recolhe antes de atravessar uma torre sólida atrás do herói
  const torreAtras = [{ x: -1, z: -3.2, tipo: 'torre' as const, hp: 50 }]
  const otsColisao = resolverCamera3pOts(vistaBase, {
    campo: campoPlano(0),
    ator,
    olhar: olharReto,
    yaw: 0,
    distBase: 5.5,
    ladoOmbro: 1,
    adsAtivo: false,
    obras: torreAtras,
  })
  assert(
    otsColisao.distEfetiva < 4.0,
    `spring-arm deveria recolher antes da torre atrás do herói (dist=${otsColisao.distEfetiva})`,
  )

  // 5) Curva de transparência do herói
  assert(opacidadeAvatarPorDistancia(3.2) === 1, 'acima de 2,65 m herói é 100% opaco')
  const mid = opacidadeAvatarPorDistancia(2.2)
  assert(mid > 0.3 && mid < 0.85, `fade intermediário fora da faixa: ${mid}`)
  assert(opacidadeAvatarPorDistancia(1.5) === 0, 'abaixo de 1,75 m herói some para não tapar a retícula')
  assert(PARTIDA.camera3pOts === true, 'chave PARTIDA.camera3pOts deve nascer ligada')
}
