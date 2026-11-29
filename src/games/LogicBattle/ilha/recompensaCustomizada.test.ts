/**
 * Testes unitários da economia customizada (curva `+512 -> /2 -> +4` fixo) — T9.
 */
import { criarAtlas, escreverCena, estadoCorpo, stepAtlas } from './atlas'
import { PARTIDA, calcularRecompensaCustomizada } from './partidaPolicies'
import { abrirAltar, aplicarConta, createPartida, fundar, INPUT_PARADO, registrarErroNoAltar } from './partidaSim'
import { ressuscitarHeroiNoNucleo } from './ressurreicaoHeroi'

function assert(condicao: unknown, mensagem: string): asserts condicao {
  if (!condicao) throw new Error(`recompensaCustomizada.test: ${mensagem}`)
}

export function run(): void {
  const itemId = 'enem_2023_d2_c5_q137'
  const ks = [0, 1, 2, 3, 4, 5, 6, 7, 8, 20]
  const esperados = [512, 256, 128, 64, 32, 16, 8, 4, 4, 4]
  const creditosEsp = [6, 5, 4, 3, 2, 2, 1, 1, 1, 1]
  const madeirasEsp = [16, 14, 12, 10, 8, 6, 4, 2, 2, 2]
  const ourosEsp = [8, 7, 6, 5, 4, 3, 2, 1, 1, 1]

  // 1) Verifica cada degrau da curva `512 -> /2 -> +4` e trava permanente em +4
  ks.forEach((k, idx) => {
    const map = k > 0 ? new Map([[itemId, k]]) : new Map<string, number>()
    const rec = calcularRecompensaCustomizada(itemId, map)
    assert(rec.bonus === esperados[idx], `k=${k}: esperava bonus ${esperados[idx]}, veio ${rec.bonus}`)
    assert(rec.credito === creditosEsp[idx], `k=${k}: esperava credito ${creditosEsp[idx]}, veio ${rec.credito}`)
    assert(rec.madeira === madeirasEsp[idx], `k=${k}: esperava madeira ${madeirasEsp[idx]}, veio ${rec.madeira}`)
    assert(rec.ouro === ourosEsp[idx], `k=${k}: esperava ouro ${ourosEsp[idx]}, veio ${rec.ouro}`)
    assert(rec.noPisoMinimo === (k >= 7), `k=${k}: noPisoMinimo incorreto (${rec.noPisoMinimo})`)
  })

  // 2) Outra questão nunca resolvida na mesma partida continua pagando +512 cheio
  const mapaComOutra = new Map([[itemId, 9]])
  const outra = calcularRecompensaCustomizada('etec_2022_2_q04', mapaComOutra)
  assert(outra.bonus === 512 && outra.repeticoesAnteriores === 0 && !outra.noPisoMinimo, 'outra questão deveria valer +512')

  // 3) Integração em `aplicarConta`: com 0 erros paga +512, com 1 erro cai pela metade (+256), e no piso k>=7 paga +4
  const base = createPartida()
  const com512 = aplicarConta(base, 6, calcularRecompensaCustomizada(itemId, new Map()))
  assert(com512.heroi.army - base.heroi.army === 512, `esperava +512 vida, veio ${com512.heroi.army - base.heroi.army}`)
  assert(com512.credito - base.credito === 6, `esperava +6 créditos, veio ${com512.credito - base.credito}`)
  assert(com512.madeira - base.madeira === 16, `esperava +16 madeira, veio ${com512.madeira - base.madeira}`)
  assert(com512.ouro - base.ouro === 8, `esperava +8 ouro, veio ${com512.ouro - base.ouro}`)

  const altarCom1Erro = registrarErroNoAltar(abrirAltar(base, 6, 0, false))
  const comErro = aplicarConta(altarCom1Erro, 6, calcularRecompensaCustomizada(itemId, new Map()))
  assert(comErro.heroi.army - base.heroi.army === 256, `1 erro sobre +512 deveria pagar +256, veio ${comErro.heroi.army - base.heroi.army}`)
  assert(comErro.credito - base.credito === 3, `1 erro sobre 6 créditos deveria pagar 3, veio ${comErro.credito - base.credito}`)

  const noPiso = aplicarConta(base, 7, calcularRecompensaCustomizada(itemId, new Map([[itemId, 12]])))
  assert(noPiso.heroi.army - base.heroi.army === 4, `piso mínimo deveria pagar +4 vida, veio ${noPiso.heroi.army - base.heroi.army}`)
  assert(noPiso.credito - base.credito === 1, 'piso mínimo deveria pagar +1 crédito')

  // 4) Retrocompatibilidade total: Grau 7 clássico sem specOverride continua pagando +256
  const grau7Classico = aplicarConta(base, 7)
  assert(grau7Classico.heroi.army - base.heroi.army === 256, 'Grau 7 clássico alterado indevidamente')

  // 5) Ressurreição no núcleo via Modo Personalizado (+512 sobre ressuscitarVidaBase)
  const casa = fundar({ ...createPartida(0, 0), unidades: [] }, 'nucleo', -10, -10)
  let atlas = escreverCena(criarAtlas(), { ...casa, heroi: { ...casa.heroi, army: 0 } })
  atlas = stepAtlas(atlas, INPUT_PARADO, 0.05)
  atlas = ressuscitarHeroiNoNucleo(atlas, { viaConta: { grau: 5, erros: 0, bonusOverride: 512 } })
  assert(
    estadoCorpo(atlas).heroi.army === PARTIDA.ressurreicaoVidaBase + 512,
    `ressurreição custom +512 esperada (${PARTIDA.ressurreicaoVidaBase + 512}), veio ${estadoCorpo(atlas).heroi.army}`,
  )

  console.log('recompensa-customizada: ok (+512 -> /2 -> +4 fixo)')
}
