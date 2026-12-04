import { criarAtlas, escreverCena, escreverFicha, estadoCena, fichaEm, LADO_MAPA, sincronizarCorredorSniper } from '../atlas'
import { definirArmaAtiva, definirOlhar, definirSniperAds, type Unidade } from '../partidaSim'
import { Y_SOLO_VISUAL } from '../visual/suporteFundacao'
import { alvosDoCorredorSniper, MAX_PROMOCAO_CORREDOR } from './corredorSniper'
import { normalizarVetor3, type Raio3D } from './hitboxesAnatomicas'
import { atirarNoAtlas, avaliarMiraNoAtlas } from './tiroNoAtlas'

function assert(condicao: unknown, mensagem: string): asserts condicao {
  if (!condicao) throw new Error(mensagem)
}

export function run(): void {
  // 1) Corredor da Sniper cobre 2..5 minimapas (Chebyshev 1..2) para todos os 16 ângulos
  for (let k = 0; k < 16; k += 1) {
    const yaw = (k / 16) * Math.PI * 2
    const alvos = alvosDoCorredorSniper(0, 0, 0, 0, yaw, 2)
    assert(alvos.length >= 2 && alvos.length <= 5, `yaw=${yaw.toFixed(2)} retornou ${alvos.length} quadrados`)
    for (const q of alvos) {
      const cheb = Math.max(Math.abs(q.i), Math.abs(q.j))
      assert(cheb >= 1 && cheb <= 2, `quadrado (${q.i},${q.j}) fora de Chebyshev 1..2`)
    }
  }

  // 2) Promoção limitada a MAX_PROMOCAO_CORREDOR (3 fichas)
  let atlas = criarAtlas()
  const corredorLeste = alvosDoCorredorSniper(0, 0, 0, 0, -Math.PI / 2, 2) // fx = +1 (+X)
  atlas = sincronizarCorredorSniper(atlas, corredorLeste)
  const promovidas = corredorLeste.filter((q) => fichaEm(atlas, q.i, q.j)?.ritmo === 'cheio')
  assert(
    promovidas.length <= MAX_PROMOCAO_CORREDOR && promovidas.length >= 2,
    `esperava 2..${MAX_PROMOCAO_CORREDOR} fichas promovidas no corredor, veio ${promovidas.length}`,
  )

  // 3) Headshot inter-minimapa: Herói em (0, 0) acerta cabeça de inimigo em (2, 0) (~224 m)
  const fichaRemota = fichaEm(atlas, 2, 0)
  assert(fichaRemota, 'ficha (2, 0) deve existir após sincronizarCorredorSniper')
  const inimigoRemoto: Unidade = {
    id: 8801,
    lado: 'inimigo',
    papel: 'horda',
    x: 0,
    z: 0,
    hp: 100,
    hpMax: 100,
    postura: 'vigia',
    ordem: null,
    cooldown: 0,
    segmentos: [],
    alerta: false,
  }
  atlas = escreverFicha(
    atlas,
    2,
    0,
    {
      ...fichaRemota.state,
      unidades: [...fichaRemota.state.unidades.filter((u) => u.lado !== 'inimigo'), inimigoRemoto],
    },
    'cheio',
  )

  let cenaBase = estadoCena(atlas)
  cenaBase = { ...cenaBase, heroi: { ...cenaBase.heroi, classe: 'ataque' } }
  let cena = definirSniperAds(definirArmaAtiva(definirOlhar(cenaBase, 'primeira'), 'sniper'), true, 2)
  cena = {
    ...cena,
    heroi: { ...cena.heroi, x: 0, z: 0, y: 0, yaw: -Math.PI / 2, pitch: 0, shootCooldown: 0 },
    unidades: cena.unidades.filter((u) => u.lado !== 'inimigo'),
  }
  atlas = escreverCena(atlas, cena)

  const alturaPlana = () => 0
  const distX = 2 * LADO_MAPA // 224 m
  const yCabecaRemota = Y_SOLO_VISUAL + 0.90
  const yOrigem = Y_SOLO_VISUAL + 1.6
  const raioHeadshot: Raio3D = {
    origem: { x: 0, y: yOrigem, z: 0 },
    direcao: normalizarVetor3({ x: distX, y: yCabecaRemota - yOrigem, z: 0 })!,
  }

  // Telêmetro da luneta deve identificar ponto fraco crítico em (2, 0)
  const miraAntes = avaliarMiraNoAtlas(atlas, {
    raioCamera: raioHeadshot,
    armaOverride: 'sniper',
    alturaGlobalFn: alturaPlana,
  })
  assert(miraAntes.estado === 'critico', `luneta deveria acusar 'critico' em (2,0), veio ${miraAntes.estado}`)
  assert(
    miraAntes.mapaAlvo?.i === 2 && miraAntes.mapaAlvo?.j === 0,
    `mapaAlvo esperado (2,0), veio (${miraAntes.mapaAlvo?.i},${miraAntes.mapaAlvo?.j})`,
  )
  assert((miraAntes.distancia ?? 0) > 200, `distância esperada > 200 m, veio ${miraAntes.distancia}`)

  // 4) Morro intermediário de +25 m em (1, 0) bloqueia o tiro
  const comMorroIntermediario = (X: number, _Z: number) => (X > 70 && X < 150 ? 25 : 0)
  const atlasBloqueado = atirarNoAtlas(atlas, {
    raioCamera: raioHeadshot,
    adsAtivo: true,
    alturaGlobalFn: comMorroIntermediario,
  })
  const remotoBloqueado = fichaEm(atlasBloqueado, 2, 0)!.state.unidades.find((u) => u.id === 8801)!
  assert(remotoBloqueado.hp === 100, `morro intermediário deveria bloquear o tiro (hp=${remotoBloqueado.hp})`)

  // 5) Sem morro: tiro atravessa 224 m, dá headshot 5× (18 * 5 = 90) e alerta (2, 0)
  const atlasAcertado = atirarNoAtlas(atlas, {
    raioCamera: raioHeadshot,
    adsAtivo: true,
    alturaGlobalFn: alturaPlana,
  })
  const remotoDepois = fichaEm(atlasAcertado, 2, 0)!.state.unidades.find((u) => u.id === 8801)!
  assert(remotoDepois.hp <= 15, `headshot 5× de Sniper a 224 m deveria tirar ~90 HP (sobrou ${remotoDepois.hp})`)
  assert(remotoDepois.alerta === true, 'inimigo atingido em minimapa distante deve entrar em alerta')
  const cenaDepois = estadoCena(atlasAcertado)
  const ultEv = cenaDepois.eventosCombate?.[cenaDepois.eventosCombate.length - 1]
  assert(
    ultEv &&
      ultEv.tipo === 'tiro_sniper' &&
      ultEv.critico === true &&
      ultEv.mapaDestino?.i === 2 &&
      ultEv.mapaDestino?.j === 0,
    'tiro Sniper inter-minimapa deve emitir evento crítico com mapaDestino (2, 0)',
  )
}
