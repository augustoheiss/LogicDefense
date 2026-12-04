import { PARTIDA } from '../partidaPolicies'
import { atirar, createPartida, definirArmaAtiva, definirOlhar, type Unidade } from '../partidaSim'
import { Y_SOLO_VISUAL } from '../visual/suporteFundacao'
import { acertouAutoImperio, danoAutoImperio } from './autoCombateImperio'
import {
  escalarSensibilidadePorFov,
  fatorFalloffDistancia,
  FOV_BASE_GRAUS,
  fovEfetivoDaArma,
  padraoBalinsArma,
  SPEC_ARMA,
} from './catalogoArmas'
import { normalizarVetor3, type Raio3D } from './hitboxesAnatomicas'

function assert(condicao: unknown, mensagem: string): asserts condicao {
  if (!condicao) throw new Error(mensagem)
}

export function run(): void {
  // 1) Escopeta: 8 balins determinísticos e falloff 7 m -> 15 m
  const balins = padraoBalinsArma('escopeta', false)
  assert(balins.length === 8, `esperava 8 balins na escopeta, veio ${balins.length}`)
  const balins2 = padraoBalinsArma('escopeta', false)
  assert(
    balins.every((b, i) => b.dYawRad === balins2[i].dYawRad && b.dPitchRad === balins2[i].dPitchRad),
    'padrão de balins deve ser 100% determinístico',
  )
  assert(fatorFalloffDistancia('escopeta', 5) === 1, 'escopeta até 7 m tem fator 1.0')
  const f11 = fatorFalloffDistancia('escopeta', 11)
  assert(f11 > 0.4 && f11 < 0.85, `falloff a 11 m fora da faixa esperada: ${f11}`)
  assert(fatorFalloffDistancia('escopeta', 18) === 0, 'escopeta além de 15 m tem fator 0')

  // Escopeta a curta distância (4.5 m) dá mais dano que Carabina em tiro no tronco
  let base = definirOlhar(createPartida(), 'primeira')
  const alvoPerto: Unidade = {
    id: 501,
    lado: 'inimigo',
    papel: 'horda',
    x: base.heroi.x,
    z: base.heroi.z + 4.5,
    hp: 120,
    hpMax: 120,
    postura: 'vigia',
    ordem: null,
    cooldown: 0,
    segmentos: [],
    alerta: true,
  }
  base = {
    ...base,
    heroi: { ...base.heroi, classe: 'ataque', yaw: 0, pitch: 0, shootCooldown: 0 },
    unidades: [...base.unidades.filter((u) => u.lado !== 'inimigo'), alvoPerto],
  }
  const raioPeito: Raio3D = {
    origem: { x: base.heroi.x, y: PARTIDA.eyeY, z: base.heroi.z },
    direcao: normalizarVetor3({
      x: 0,
      y: Y_SOLO_VISUAL + 0.50 - PARTIDA.eyeY,
      z: 4.5,
    })!,
  }
  const depoisCarabina = atirar(definirArmaAtiva(base, 'carabina'), { raioCamera: raioPeito })
  const danoCarabina = alvoPerto.hp - depoisCarabina.unidades.find((u) => u.id === 501)!.hp
  const depoisEscopeta = atirar(definirArmaAtiva(base, 'escopeta'), { raioCamera: raioPeito })
  const danoEscopeta = alvoPerto.hp - depoisEscopeta.unidades.find((u) => u.id === 501)!.hp
  assert(
    danoEscopeta > danoCarabina,
    `escopeta a 4.5 m (${danoEscopeta}) deveria dar mais dano que carabina (${danoCarabina})`,
  )

  // 2) Sniper FOV (20° / 10° / 6°) e escala de sensibilidade tan(fov/2)
  assert(fovEfetivoDaArma('sniper', false, 0) === FOV_BASE_GRAUS, 'sem ADS FOV = 55°')
  assert(fovEfetivoDaArma('sniper', true, 0) === SPEC_ARMA.sniper.estagiosFovAds[0], 'zoom 3× = 20°')
  assert(fovEfetivoDaArma('sniper', true, 1) === SPEC_ARMA.sniper.estagiosFovAds[1], 'zoom 6× = 10°')
  assert(fovEfetivoDaArma('sniper', true, 2) === SPEC_ARMA.sniper.estagiosFovAds[2], 'zoom 10× = 6°')

  const sens10x = escalarSensibilidadePorFov(6)
  const esperado10x = Math.tan((3 * Math.PI) / 180) / Math.tan((27.5 * Math.PI) / 180)
  assert(
    Math.abs(sens10x - esperado10x) < 1e-4,
    `sensibilidade 10× incorreta: veio ${sens10x}, esperava ${esperado10x}`,
  )

  // 3) Auto-combate no Império: dano 0.45×, acerto determinístico ~72%, erro emite traçante desviado
  assert(
    Math.abs(danoAutoImperio(12) - 12 * PARTIDA.combate.fatorDanoImperio) < 0.02,
    'danoAutoImperio deve aplicar fator 0.45×',
  )
  let acertos = 0
  let erros = 0
  for (let s = 1; s <= 200; s += 1) {
    if (acertouAutoImperio(s, 0, 7)) acertos += 1
    else erros += 1
  }
  const taxa = acertos / 200
  assert(taxa > 0.6 && taxa < 0.85 && erros > 20, `taxa determinística de acerto fora de ~72%: ${taxa}`)

  // Força um erro no modo Império escolhendo seqEventoCombate que dê miss (atiradorId = 0, alvoId = 501)
  let seqMiss = 0
  for (let k = 0; k < 40; k += 1) {
    if (!acertouAutoImperio(k, 0, 501)) {
      seqMiss = k
      break
    }
  }
  const imp = {
    ...definirOlhar(base, 'imperio'),
    seqEventoCombate: seqMiss,
  }
  const impDepois = atirar(imp, { modoAutoImperio: true })
  const alvoImpDepois = impDepois.unidades.find((u) => u.id === 501)!
  assert(alvoImpDepois.hp === alvoPerto.hp, 'tiro perdido no modo Império não deve tirar HP')
  const ultEv = impDepois.eventosCombate?.[impDepois.eventosCombate.length - 1]
  assert(ultEv && ultEv.acertou === false && ultEv.dano === 0, 'tiro perdido no Império deve emitir traçante visível com acertou=false')
}
