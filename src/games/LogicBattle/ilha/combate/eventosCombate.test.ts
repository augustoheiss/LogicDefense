import { createPartida, definirOlhar, stepPartida, type Unidade } from '../partidaSim'
import {
  MAX_EVENTOS_COMBATE,
  podarEventosCombate,
  registrarEventoCombate,
  TTL_EVENTO_COMBATE_SEG,
} from './eventosCombate'

function assert(condicao: unknown, mensagem: string): asserts condicao {
  if (!condicao) throw new Error(mensagem)
}

export function run(): void {
  // 1) Ring-buffer: limite rígido de 64 eventos e seq monotônico
  let st = createPartida()
  for (let i = 0; i < 120; i += 1) {
    st = registrarEventoCombate(st, {
      tipo: 'tiro_carabina',
      lado: 'aliado',
      origem: { x: 0, y: 1, z: 0 },
      destino: { x: 0, y: 1, z: 8 },
      corHdr: [2.2, 2.0, 1.0],
      espessura: 0.08,
      duracaoSeg: 0.14,
      alturaArco: 0,
      acertou: true,
      zona: 'torso',
      dano: 12,
      critico: false,
      abateu: false,
      distanciaMetros: 8,
      tempoSim: st.tempo,
    })
  }
  const evs = st.eventosCombate ?? []
  assert(evs.length === MAX_EVENTOS_COMBATE, `esperava ${MAX_EVENTOS_COMBATE} eventos no ring-buffer, veio ${evs.length}`)
  assert(st.seqEventoCombate === 120, `esperava seq 120, veio ${st.seqEventoCombate}`)
  for (let i = 1; i < evs.length; i += 1) {
    assert(evs[i].seq > evs[i - 1].seq, 'seq dos eventos deve ser estritamente crescente')
  }

  // 2) Rejeição de coordenadas NaN / não-finitas
  const antesNan = evs.length
  const seqAntesNan = st.seqEventoCombate ?? 0
  st = registrarEventoCombate(st, {
    tipo: 'tiro_carabina',
    lado: 'aliado',
    origem: { x: Number.NaN, y: 1, z: 0 },
    destino: { x: 0, y: 1, z: 8 },
    corHdr: [2, 2, 1],
    espessura: 0.08,
    duracaoSeg: 0.14,
    alturaArco: 0,
    acertou: false,
    zona: 'erro',
    dano: 0,
    critico: false,
    abateu: false,
    distanciaMetros: 8,
    tempoSim: st.tempo,
  })
  assert((st.eventosCombate?.length ?? 0) === antesNan && (st.seqEventoCombate ?? 0) === seqAntesNan, 'evento com NaN deve ser descartado')

  // 3) Poda por TTL
  const mistos = [
    { ...evs[0], tempoSim: 1.0 },
    { ...evs[1], tempoSim: 1.0 + TTL_EVENTO_COMBATE_SEG },
  ]
  const podados = podarEventosCombate(mistos, 1.0 + TTL_EVENTO_COMBATE_SEG + 0.05)
  assert(podados.length === 1 && podados[0].seq === evs[1].seq, 'poda por TTL deve manter apenas eventos recentes')

  // 4) Substeps de stepPartida preservam eventos emitidos no modo Império
  let sim = definirOlhar(createPartida(), 'imperio')
  const inimigoPerto: Unidade = {
    id: 9901,
    lado: 'inimigo',
    papel: 'horda',
    x: sim.heroi.x,
    z: sim.heroi.z + 6,
    hp: 30,
    hpMax: 30,
    postura: 'vigia',
    ordem: null,
    cooldown: 0,
    segmentos: [],
    alerta: true,
  }
  sim = {
    ...sim,
    unidades: [...sim.unidades, inimigoPerto],
  }
  // 120 ms força múltiplos substeps internos de 50 ms
  for (let k = 0; k < 5; k += 1) {
    sim = stepPartida(sim, { forward: false, back: false, strafe: 0 }, 0.12)
  }
  assert(
    (sim.eventosCombate?.length ?? 0) > 0 && (sim.seqEventoCombate ?? 0) > 0,
    'stepPartida com múltiplos substeps deve preservar eventos de auto-combate do Império',
  )
}
