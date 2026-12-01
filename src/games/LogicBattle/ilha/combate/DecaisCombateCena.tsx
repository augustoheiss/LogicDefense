import { useFrame } from '@react-three/fiber'
import React, { useEffect, useMemo, useRef } from 'react'
import { CircleGeometry, Color, type InstancedMesh, Object3D } from 'three'
import { PARTIDA } from '../partidaPolicies'
import type { PartidaState } from '../partidaSim'
import { semRaycast } from '../raycastCena'
import { desnivelDoChao, type ChaoDoDesenho } from '../relevo/alturaVisual'
import { elevacaoDaLinha } from '../relevo/segmentosDaPatrulha'
import type { QualidadeEfetiva } from '../visual/qualidadeGrafica'
import { Y_SOLO_VISUAL } from '../visual/suporteFundacao'
import { hashDeterministicoCombate } from './eventosCombate'

const MAX_DECAIS = 64
const TTL_DECAL_SEG = 14

interface MarcaSolo {
  readonly x: number
  readonly y: number
  readonly z: number
  readonly raio: number
  readonly rot: number
  readonly cor: Color
  idade: number
}

export interface DecaisCombateCenaProps {
  readonly sim: React.MutableRefObject<PartidaState>
  readonly campoRef?: React.MutableRefObject<ChaoDoDesenho | undefined>
  readonly qualidade: QualidadeEfetiva
}

/**
 * Marcas temporárias de batalha no solo ("Battlefield Scars", inspiradas no campo marcado em 4:12–4:26).
 * Ring-buffer FIFO de até 64 marcas (16 no preset Leve) em 1 único `InstancedMesh` que acompanha o relevo
 * e desaparece suavemente após 14 s.
 */
export const DecaisCombateCena: React.FC<DecaisCombateCenaProps> = ({
  sim,
  campoRef,
  qualidade,
}) => {
  const instRef = useRef<InstancedMesh | null>(null)
  const geo = useMemo(() => new CircleGeometry(1, 10), [])
  useEffect(() => () => geo.dispose(), [geo])

  const marcasRef = useRef<MarcaSolo[]>([])
  const ultimoSeqRef = useRef(0)
  const mapaChaveRef = useRef('')
  const dummyRef = useRef(new Object3D())

  useEffect(() => {
    const m = instRef.current
    if (!m) return
    const branca = new Color('#ffffff')
    for (let i = 0; i < MAX_DECAIS; i += 1) m.setColorAt(i, branca)
    if (m.instanceColor) m.instanceColor.needsUpdate = true
    m.count = 0
  }, [])

  useFrame((_, dt) => {
    const m = instRef.current
    if (!m) return
    if (!PARTIDA.combate.vfxAtivo) {
      m.count = 0
      return
    }
    const state = sim.current
    const chaveMapa = `${state.mapaI ?? 0},${state.mapaJ ?? 0}`
    if (chaveMapa !== mapaChaveRef.current) {
      mapaChaveRef.current = chaveMapa
      marcasRef.current = []
      ultimoSeqRef.current = state.seqEventoCombate ?? 0
    }
    const seqAtual = state.seqEventoCombate ?? 0
    if (seqAtual < ultimoSeqRef.current) {
      ultimoSeqRef.current = 0
      marcasRef.current = []
    }

    const cap = qualidade === 'leve' ? 16 : MAX_DECAIS
    if (state.eventosCombate && seqAtual > ultimoSeqRef.current) {
      const chao = campoRef?.current
      for (const ev of state.eventosCombate) {
        if (ev.seq <= ultimoSeqRef.current) continue
        if (ev.mapaDestino) continue
        if (ev.tipo === 'golpe_melee' && !ev.abateu) continue
        const x = ev.destino.x
        const z = ev.destino.z
        if (Math.abs(x) > PARTIDA.radius || Math.abs(z) > PARTIDA.radius) continue
        const y = Y_SOLO_VISUAL + 0.02 + desnivelDoChao(chao, x, z) + elevacaoDaLinha(chao)
        const cor = ev.critico
          ? new Color('#f59e0b')
          : ev.abateu
            ? new Color(ev.lado === 'aliado' ? '#38bdf8' : '#ef4444')
            : ev.tipo === 'torre'
              ? new Color(ev.lado === 'aliado' ? '#0284c7' : '#be123c')
              : new Color('#1e293b')
        marcasRef.current.push({
          x,
          y,
          z,
          raio: ev.critico ? 0.72 : ev.abateu ? 0.65 : ev.tipo === 'tiro_escopeta' ? 0.32 : 0.42,
          rot: hashDeterministicoCombate(ev.seq, 7, 19) * Math.PI * 2,
          cor,
          idade: 0,
        })
        if (marcasRef.current.length > cap) marcasRef.current.shift()
      }
      ultimoSeqRef.current = seqAtual
    }

    const passo = Math.min(dt, 0.05)
    const dummy = dummyRef.current
    const marcas = marcasRef.current
    let n = 0
    for (let i = marcas.length - 1; i >= 0; i -= 1) {
      const mc = marcas[i]
      mc.idade += passo
      if (mc.idade >= TTL_DECAL_SEG) {
        marcas.splice(i, 1)
        continue
      }
      const restante = 1 - mc.idade / TTL_DECAL_SEG
      // Encolhe suavemente nos últimos 30% da vida
      const escala = mc.raio * (restante < 0.3 ? restante / 0.3 : 1)
      dummy.position.set(mc.x, mc.y, mc.z)
      dummy.rotation.set(-Math.PI / 2, mc.rot, 0)
      dummy.scale.set(escala, escala, 1)
      dummy.updateMatrix()
      m.setMatrixAt(n, dummy.matrix)
      m.setColorAt(n, mc.cor)
      n += 1
    }
    m.count = n
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
  })

  return (
    <instancedMesh
      ref={instRef}
      name="decais-combate-c1"
      args={[geo, undefined, MAX_DECAIS]}
      frustumCulled={false}
      raycast={semRaycast}
      renderOrder={PARTIDA.relevo.visual ? 5 : 1}
    >
      <meshBasicMaterial color="#ffffff" transparent opacity={0.44} depthWrite={false} />
    </instancedMesh>
  )
}
