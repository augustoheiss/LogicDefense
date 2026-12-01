import { useFrame } from '@react-three/fiber'
import React, { useEffect, useMemo, useRef } from 'react'
import {
  BoxGeometry,
  Color,
  type InstancedMesh,
  Object3D,
  RingGeometry,
  Vector3,
} from 'three'
import { PARTIDA } from '../partidaPolicies'
import type { PartidaState } from '../partidaSim'
import { semRaycast } from '../raycastCena'
import { desnivelDoChao, type ChaoDoDesenho } from '../relevo/alturaVisual'
import { elevacaoDoAnel } from '../relevo/segmentosDaPatrulha'
import type { QualidadeEfetiva } from '../visual/qualidadeGrafica'
import { Y_SOLO_VISUAL } from '../visual/suporteFundacao'
import { hashDeterministicoCombate } from './eventosCombate'

const MAX_FAISCAS = 144
const MAX_ANEIS = 16

interface Faisca {
  readonly pos: Vector3
  readonly vel: Vector3
  readonly cor: Color
  readonly escalaBase: number
  readonly duracao: number
  idade: number
}

interface AnelPulso {
  readonly x: number
  readonly y: number
  readonly z: number
  readonly cor: Color
  readonly raioMax: number
  readonly duracao: number
  idade: number
}

export interface ParticulasCombateCenaProps {
  readonly sim: React.MutableRefObject<PartidaState>
  readonly campoRef?: React.MutableRefObject<ChaoDoDesenho | undefined>
  readonly qualidade: QualidadeEfetiva
}

/**
 * Pool GPU instanced de faíscas de impacto, estilhaços dourados de headshot 5×,
 * poeira de tiro perdido no chão e anéis concêntricos expansivos em abates/críticos (2 draw calls fixos).
 */
export const ParticulasCombateCena: React.FC<ParticulasCombateCenaProps> = ({
  sim,
  campoRef,
  qualidade,
}) => {
  const instFaiscaRef = useRef<InstancedMesh | null>(null)
  const instAnelRef = useRef<InstancedMesh | null>(null)

  const geos = useMemo(
    () => ({
      faisca: new BoxGeometry(0.11, 0.11, 0.11),
      anel: new RingGeometry(0.74, 1.0, 24),
    }),
    [],
  )

  useEffect(() => {
    return () => {
      geos.faisca.dispose()
      geos.anel.dispose()
    }
  }, [geos])

  const faiscasRef = useRef<Faisca[]>([])
  const aneisRef = useRef<AnelPulso[]>([])
  const ultimoSeqRef = useRef(0)
  const dummyRef = useRef(new Object3D())

  useEffect(() => {
    const branca = new Color('#ffffff')
    for (const m of [instFaiscaRef.current, instAnelRef.current]) {
      if (!m) continue
      const n = m === instFaiscaRef.current ? MAX_FAISCAS : MAX_ANEIS
      for (let i = 0; i < n; i += 1) m.setColorAt(i, branca)
      if (m.instanceColor) m.instanceColor.needsUpdate = true
      m.count = 0
    }
  }, [])

  useFrame((_, dt) => {
    if (!PARTIDA.combate.vfxAtivo) {
      if (instFaiscaRef.current) instFaiscaRef.current.count = 0
      if (instAnelRef.current) instAnelRef.current.count = 0
      return
    }
    const passo = Math.min(dt, 0.05)
    const state = sim.current
    const seqAtual = state.seqEventoCombate ?? 0

    if (seqAtual < ultimoSeqRef.current) {
      ultimoSeqRef.current = 0
      faiscasRef.current = []
      aneisRef.current = []
    }

    const capFaiscas = qualidade === 'leve' ? 36 : MAX_FAISCAS
    if (state.eventosCombate && seqAtual > ultimoSeqRef.current) {
      const chao = campoRef?.current
      for (const ev of state.eventosCombate) {
        if (ev.seq <= ultimoSeqRef.current) continue
        const qtd = ev.critico
          ? qualidade === 'leve' ? 4 : 12
          : ev.abateu
            ? qualidade === 'leve' ? 4 : 10
            : ev.acertou
              ? qualidade === 'leve' ? 2 : 5
              : qualidade === 'leve' ? 1 : 3

        const corBase = ev.critico
          ? new Color().setRGB(3.1, 1.8, 0.25)
          : ev.acertou
            ? new Color().setRGB(ev.corHdr[0], ev.corHdr[1], ev.corHdr[2])
            : new Color('#cbd5e1')

        for (let k = 0; k < qtd; k += 1) {
          const a = hashDeterministicoCombate(ev.seq, k, 13) * Math.PI * 2
          const elev = 0.35 + hashDeterministicoCombate(ev.seq, k, 29) * 0.85
          const velMag = (ev.critico ? 4.8 : ev.acertou ? 3.2 : 2.0) * (0.55 + hashDeterministicoCombate(ev.seq, k, 41))
          faiscasRef.current.push({
            pos: new Vector3(ev.destino.x, ev.destino.y, ev.destino.z),
            vel: new Vector3(Math.cos(a) * velMag, elev * velMag, Math.sin(a) * velMag),
            cor: corBase,
            escalaBase: ev.critico ? 1.55 : ev.abateu ? 1.35 : 0.9,
            duracao: ev.critico || ev.abateu ? 0.42 : 0.26,
            idade: 0,
          })
          if (faiscasRef.current.length > capFaiscas) faiscasRef.current.shift()
        }

        // Anel expansivo no chão para críticos 5× e abates (inspirado na cena 4:26)
        if ((ev.critico || ev.abateu) && !ev.mapaDestino) {
          const ySolo = Y_SOLO_VISUAL + 0.04 + desnivelDoChao(chao, ev.destino.x, ev.destino.z) + elevacaoDoAnel(chao)
          aneisRef.current.push({
            x: ev.destino.x,
            y: ySolo,
            z: ev.destino.z,
            cor: ev.critico ? new Color().setRGB(2.9, 1.7, 0.25) : new Color().setRGB(2.4, 0.55, 0.35),
            raioMax: ev.critico ? 2.6 : 1.9,
            duracao: 0.45,
            idade: 0,
          })
          if (aneisRef.current.length > MAX_ANEIS) aneisRef.current.shift()
        }
      }
      ultimoSeqRef.current = seqAtual
    }

    const dummy = dummyRef.current

    // 1. Atualiza faíscas com gravidade
    const faiscas = faiscasRef.current
    let nF = 0
    for (let i = faiscas.length - 1; i >= 0; i -= 1) {
      const f = faiscas[i]
      f.idade += passo
      if (f.idade >= f.duracao) {
        faiscas.splice(i, 1)
        continue
      }
      f.vel.y -= 13.5 * passo
      f.pos.addScaledVector(f.vel, passo)
      const k = 1 - f.idade / f.duracao
      const sc = Math.max(0.05, f.escalaBase * k)
      dummy.position.copy(f.pos)
      dummy.rotation.set(f.idade * 8, f.idade * 6, 0)
      dummy.scale.set(sc, sc, sc)
      dummy.updateMatrix()
      const m = instFaiscaRef.current
      if (m) {
        m.setMatrixAt(nF, dummy.matrix)
        m.setColorAt(nF, f.cor)
      }
      nF += 1
    }
    if (instFaiscaRef.current) {
      instFaiscaRef.current.count = nF
      instFaiscaRef.current.instanceMatrix.needsUpdate = true
      if (instFaiscaRef.current.instanceColor) instFaiscaRef.current.instanceColor.needsUpdate = true
    }

    // 2. Atualiza anéis expansivos
    const aneis = aneisRef.current
    let nA = 0
    for (let i = aneis.length - 1; i >= 0; i -= 1) {
      const an = aneis[i]
      an.idade += passo
      if (an.idade >= an.duracao) {
        aneis.splice(i, 1)
        continue
      }
      const u = an.idade / an.duracao
      const raio = 0.25 + an.raioMax * (1 - (1 - u) * (1 - u))
      dummy.position.set(an.x, an.y, an.z)
      dummy.rotation.set(-Math.PI / 2, 0, 0)
      dummy.scale.set(raio, raio, 1)
      dummy.updateMatrix()
      const m = instAnelRef.current
      if (m) {
        m.setMatrixAt(nA, dummy.matrix)
        m.setColorAt(nA, an.cor)
      }
      nA += 1
    }
    if (instAnelRef.current) {
      instAnelRef.current.count = nA
      instAnelRef.current.instanceMatrix.needsUpdate = true
      if (instAnelRef.current.instanceColor) instAnelRef.current.instanceColor.needsUpdate = true
    }
  })

  return (
    <group name="particulas-combate-c1">
      <instancedMesh
        ref={instFaiscaRef}
        args={[geos.faisca, undefined, MAX_FAISCAS]}
        frustumCulled={false}
        raycast={semRaycast}
      >
        <meshBasicMaterial color="#ffffff" toneMapped={false} transparent opacity={0.92} depthWrite={false} />
      </instancedMesh>
      <instancedMesh
        ref={instAnelRef}
        args={[geos.anel, undefined, MAX_ANEIS]}
        frustumCulled={false}
        raycast={semRaycast}
        renderOrder={6}
      >
        <meshBasicMaterial color="#ffffff" toneMapped={false} transparent opacity={0.78} depthWrite={false} />
      </instancedMesh>
    </group>
  )
}
