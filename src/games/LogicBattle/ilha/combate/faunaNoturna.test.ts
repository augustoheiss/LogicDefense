import { createPartida, type Obra } from '../partidaSim'
import {
  ehCriaturaSelvagem,
  passoFaunaNoturna,
  pontoProtegidoDeFauna,
  recompensaAbateSelvagem,
} from './faunaNoturna'
import { ativarVarreduraTatica, podeUsarVarredura, pontoIluminadoPorVarredura } from './habilidadesHeroi'
import { avaliarImpactoAnatomicoUnidade } from './hitboxesAnatomicas'

function assert(condicao: unknown, mensagem: string): asserts condicao {
  if (!condicao) throw new Error(mensagem)
}

export function run(): void {
  // 1) Não nasce fauna selvagem de dia (t = 60 s)
  const dia = { ...createPartida(), tempo: 60, relogioFaunaNoturna: 20 }
  const diaDepois = passoFaunaNoturna(dia, 1)
  assert(
    !diaDepois.unidades.some((u) => ehCriaturaSelvagem(u.papel)),
    'fauna selvagem não deve nascer durante o dia',
  )

  // 2) À noite (t = 275 s em ciclo 360 s) spawna Aranha Gigante ou Lobo Sombrio
  const noite = { ...createPartida(), tempo: 275, relogioFaunaNoturna: 16 }
  const noiteDepois = passoFaunaNoturna(noite, 0.5)
  const selvagens = noiteDepois.unidades.filter((u) => u.hp > 0 && ehCriaturaSelvagem(u.papel))
  assert(selvagens.length >= 1, `esperava spawn noturno selvagem, veio ${selvagens.length}`)

  // 3) Fogueira protege raio de 18 m contra spawn selvagem
  const fogueira: Obra = {
    id: 777,
    lado: 'nosso',
    tipo: 'fogueira',
    x: 10,
    z: 10,
    hp: 45,
    maxHp: 45,
    nivel: 1,
    gateApplied: false,
    cooldown: 0,
  }
  assert(pontoProtegidoDeFauna(14, 14, [fogueira]) === true, 'ponto a ~5.6 m da Fogueira deve estar protegido')
  assert(pontoProtegidoDeFauna(40, 40, [fogueira]) === false, 'ponto a > 40 m da Fogueira está exposto')

  // 4) Ao amanhecer/dia, criaturas selvagens sofrem dano solar e são limpas
  const amanhecer = { ...noiteDepois, tempo: 345 }
  const depoisSol = passoFaunaNoturna(amanhecer, 5)
  const hpAntes = selvagens[0].hp
  const mesmaDepois = depoisSol.unidades.find((u) => u.id === selvagens[0].id)!
  assert(mesmaDepois.hp < hpAntes, 'amanhecer deve causar dano solar às criaturas noturnas')

  // 5) Recompensas de caça
  const lootUrso = recompensaAbateSelvagem('urso_alfa')
  assert(lootUrso.ouro === 4 && lootUrso.madeira === 4 && lootUrso.vida === 2, 'loot do Urso Alfa incorreto')
  const lootAranha = recompensaAbateSelvagem('aranha_gigante')
  assert(lootAranha.ouro === 2 && lootAranha.madeira === 2, 'loot da Aranha Gigante incorreto')

  // 6) Hitbox anatômica da Aranha Gigante: tiro nos olhos HDR = 'cabeca' (5×)
  const aranha = {
    id: 888,
    lado: 'inimigo' as const,
    papel: 'aranha_gigante' as const,
    x: 0,
    z: 10,
    hp: 34,
    yaw: Math.PI, // olhando para -Z (em direção ao jogador em z=0)
  }
  const hitOlhos = avaliarImpactoAnatomicoUnidade(
    { origem: { x: 0, y: 0.05, z: 0 }, direcao: { x: 0, y: 0, z: 1 } },
    aranha,
    undefined,
    40,
  )
  assert(hitOlhos?.zona === 'cabeca', `esperava crítico cabeca (5×) nos olhos da Aranha, veio ${hitOlhos?.zona}`)

  // 7) Habilidade Varredura Tática (V5): ilumina 26 m por 8 s e entra em cooldown de 35 s
  const base = createPartida()
  assert(podeUsarVarredura(base), 'varredura deve começar disponível')
  const varrido = ativarVarreduraTatica(base, 20, 20)
  assert(!podeUsarVarredura(varrido), 'varredura deve entrar em cooldown após uso')
  assert(pontoIluminadoPorVarredura(varrido, 30, 30), 'ponto a ~14 m do centro da varredura deve estar iluminado')
  assert(!pontoIluminadoPorVarredura(varrido, 55, 55), 'ponto fora de 26 m não deve estar iluminado')
}
