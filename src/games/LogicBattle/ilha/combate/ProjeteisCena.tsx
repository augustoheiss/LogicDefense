import { useFrame, useThree } from '@react-three/fiber'
import React, { useEffect, useMemo, useRef } from 'react'
import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  type InstancedMesh,
  Object3D,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three'
import { PARTIDA } from '../partidaPolicies'
import type { PartidaState } from '../partidaSim'
import { semRaycast } from '../raycastCena'
import { desnivelDoAtor } from '../relevo/alturaDoAtor'
import type { ChaoDoDesenho } from '../relevo/alturaVisual'
import type { QualidadeEfetiva } from '../visual/qualidadeGrafica'
import { Y_SOLO_VISUAL } from '../visual/suporteFundacao'
import { tocarSomEventoCombate } from './audioCombate'
import type { EventoCombate } from './eventosCombate'

const MAX_TRAJ = 96
const MAX_FLASHES = 24

interface TrajetoAtivo {
  readonly origem: Vector3
  readonly destino: Vector3
  readonly cor: Color
  readonly espessura: number
  readonly duracao: number
  readonly alturaArco: number
  readonly ehFeixeContinuo: boolean
  idade: number
}

interface FlashAtivo {
  readonly pos: Vector3
  readonly cor: Color
  readonly raio: number
  readonly duracao: number
  idade: number
}

export interface ProjeteisCenaProps {
  readonly sim: React.MutableRefObject<PartidaState>
  readonly campoRef?: React.MutableRefObject<ChaoDoDesenho | undefined>
  readonly qualidade: QualidadeEfetiva
  readonly onNovosEventos?: (eventos: readonly EventoCombate[]) => void
}

const EIXO_Y = new Vector3(0, 1, 0)

/**
 * Renderiza todos os projéteis, traçantes HDR, flechas em arco parabólico, feixes de torre/sniper,
 * lampejos de cano e a linha fina de mira (sightline) do Herói no modo Império via GPU Instancing (~3 draw calls).
 */
export const ProjeteisCena: React.FC<ProjeteisCenaProps> = ({
  sim,
  campoRef,
  qualidade,
  onNovosEventos,
}) => {
  const { camera } = useThree()
  const instTracerRef = useRef<InstancedMesh | null>(null)
  const instFlashRef = useRef<InstancedMesh | null>(null)
  const instSightRef = useRef<InstancedMesh | null>(null)

  const geos = useMemo(
    () => ({
      tracer: new CylinderGeometry(0.5, 0.5, 1, 6, 1, true),
      flash: new SphereGeometry(1, 8, 6),
      sight: new BoxGeometry(0.035, 0.015, 1),
    }),
    [],
  )

  useEffect(() => {
    return () => {
      geos.tracer.dispose()
      geos.flash.dispose()
      geos.sight.dispose()
    }
  }, [geos])

  const trajetosRef = useRef<TrajetoAtivo[]>([])
  const flashesRef = useRef<FlashAtivo[]>([])
  const ultimoSeqRef = useRef(0)

  const dummyRef = useRef(new Object3D())
  const vecA = useRef(new Vector3())
  const vecB = useRef(new Vector3())
  const vecDir = useRef(new Vector3())
  const vecMid = useRef(new Vector3())
  const quatRef = useRef(new Quaternion())

  useEffect(() => {
    const branca = new Color('#ffffff')
    for (const m of [instTracerRef.current, instFlashRef.current, instSightRef.current]) {
      if (!m) continue
      const total = m.count
      for (let i = 0; i < total; i += 1) m.setColorAt(i, branca)
      if (m.instanceColor) m.instanceColor.needsUpdate = true
      m.count = 0
    }
  }, [])

  useFrame((_, dt) => {
    if (!PARTIDA.combate.vfxAtivo) {
      if (instTracerRef.current) instTracerRef.current.count = 0
      if (instFlashRef.current) instFlashRef.current.count = 0
      if (instSightRef.current) instSightRef.current.count = 0
      return
    }
    const passo = Math.min(dt, 0.05)
    const state = sim.current
    const eventos = state.eventosCombate
    const seqAtual = state.seqEventoCombate ?? 0

    // Reset seguro ao trocar de mapa ou reiniciar partida
    if (seqAtual < ultimoSeqRef.current) {
      ultimoSeqRef.current = 0
      trajetosRef.current = []
      flashesRef.current = []
    }

    if (eventos && eventos.length > 0 && seqAtual > ultimoSeqRef.current) {
      const novos: EventoCombate[] = []
      for (const ev of eventos) {
        if (ev.seq <= ultimoSeqRef.current) continue
        novos.push(ev)
        const distCam = Math.hypot(
          ev.origem.x - camera.position.x,
          ev.origem.y - camera.position.y,
          ev.origem.z - camera.position.z,
        )
        tocarSomEventoCombate(ev, distCam)

        const cor = new Color().setRGB(ev.corHdr[0], ev.corHdr[1], ev.corHdr[2])
        const ehFeixe = ev.tipo === 'tiro_sniper' || ev.tipo === 'torre'
        trajetosRef.current.push({
          origem: new Vector3(ev.origem.x, ev.origem.y, ev.origem.z),
          destino: new Vector3(ev.destino.x, ev.destino.y, ev.destino.z),
          cor,
          espessura: ev.espessura,
          duracao: ev.duracaoSeg,
          alturaArco: ev.alturaArco,
          ehFeixeContinuo: ehFeixe,
          idade: 0,
        })
        if (trajetosRef.current.length > MAX_TRAJ) {
          trajetosRef.current.shift()
        }

        if (ev.tipo !== 'golpe_melee' && ev.tipo !== 'flecha') {
          flashesRef.current.push({
            pos: new Vector3(ev.origem.x, ev.origem.y, ev.origem.z),
            cor: cor.clone(),
            raio: ev.tipo === 'tiro_escopeta' ? 0.38 : ev.tipo === 'tiro_sniper' ? 0.34 : 0.22,
            duracao: 0.075,
            idade: 0,
          })
          if (flashesRef.current.length > MAX_FLASHES) flashesRef.current.shift()
        }
      }
      ultimoSeqRef.current = seqAtual
      if (novos.length > 0) onNovosEventos?.(novos)
    }

    const dummy = dummyRef.current
    const a = vecA.current
    const b = vecB.current
    const dir = vecDir.current
    const mid = vecMid.current
    const q = quatRef.current

    // 1. Atualiza traçantes & projéteis em voo
    const ativos = trajetosRef.current
    let nTraj = 0
    const maxRender = qualidade === 'leve' ? 40 : MAX_TRAJ
    for (let i = ativos.length - 1; i >= 0; i -= 1) {
      const tr = ativos[i]
      tr.idade += passo
      if (tr.idade >= tr.duracao) {
        ativos.splice(i, 1)
        continue
      }
      if (nTraj >= maxRender) continue
      const u = tr.idade / tr.duracao
      const distTotal = tr.origem.distanceTo(tr.destino)
      if (distTotal < 0.05) continue

      let t0 = 0
      let t1 = 1
      if (!tr.ehFeixeContinuo) {
        // Projétil/traçante rápido cruzando do ponto origem ao destino
        const fracCorpo = Math.min(0.45, Math.max(0.14, 2.2 / Math.max(2.2, distTotal)))
        t1 = Math.min(1, u * 1.25)
        t0 = Math.max(0, t1 - fracCorpo)
      }

      a.lerpVectors(tr.origem, tr.destino, t0)
      b.lerpVectors(tr.origem, tr.destino, t1)
      if (tr.alturaArco > 0.01) {
        a.y += 4 * tr.alturaArco * t0 * (1 - t0)
        b.y += 4 * tr.alturaArco * t1 * (1 - t1)
      }

      dir.subVectors(b, a)
      const comp = dir.length()
      if (comp < 0.02) continue
      dir.divideScalar(comp)
      mid.addVectors(a, b).multiplyScalar(0.5)
      q.setFromUnitVectors(EIXO_Y, dir)

      const fade = tr.ehFeixeContinuo ? 1 - u * u : 1 - u * 0.45
      const gros = Math.max(0.012, tr.espessura * fade)
      dummy.position.copy(mid)
      dummy.quaternion.copy(q)
      dummy.scale.set(gros, comp, gros)
      dummy.updateMatrix()

      const mesh = instTracerRef.current
      if (mesh) {
        mesh.setMatrixAt(nTraj, dummy.matrix)
        mesh.setColorAt(nTraj, tr.cor)
      }
      nTraj += 1
    }
    if (instTracerRef.current) {
      instTracerRef.current.count = nTraj
      instTracerRef.current.instanceMatrix.needsUpdate = true
      if (instTracerRef.current.instanceColor) instTracerRef.current.instanceColor.needsUpdate = true
    }

    // 2. Atualiza lampejos de cano (muzzle flashes)
    const flashes = flashesRef.current
    let nFlash = 0
    for (let i = flashes.length - 1; i >= 0; i -= 1) {
      const fl = flashes[i]
      fl.idade += passo
      if (fl.idade >= fl.duracao) {
        flashes.splice(i, 1)
        continue
      }
      const k = 1 - fl.idade / fl.duracao
      dummy.position.copy(fl.pos)
      dummy.rotation.set(0, 0, 0)
      const r = fl.raio * (0.4 + 0.85 * k)
      dummy.scale.set(r, r, r)
      dummy.updateMatrix()
      const mesh = instFlashRef.current
      if (mesh) {
        mesh.setMatrixAt(nFlash, dummy.matrix)
        mesh.setColorAt(nFlash, fl.cor)
      }
      nFlash += 1
    }
    if (instFlashRef.current) {
      instFlashRef.current.count = nFlash
      instFlashRef.current.instanceMatrix.needsUpdate = true
      if (instFlashRef.current.instanceColor) instFlashRef.current.instanceColor.needsUpdate = true
    }

    // 3. Linha fina de mira (sightline) do Herói no modo Império (inspirada na cena 4:07)
    const meshSight = instSightRef.current
    if (meshSight) {
      const olharDesenho = state.posse ? state.posse.modo : state.semCorpo ? 'imperio' : state.olhar
      const mostrarSight = olharDesenho === 'imperio' && !state.semCorpo && state.heroi.army > 0 && !state.derrota
      if (mostrarSight) {
        const fx = -Math.sin(state.heroi.yaw)
        const fz = Math.cos(state.heroi.yaw)
        const compSight = 6.5
        const chao = campoRef?.current
        const baseY = Y_SOLO_VISUAL + state.heroi.y + desnivelDoAtor(chao, state.heroi.x, state.heroi.z, state.heroi.y)
        dummy.position.set(
          state.heroi.x + fx * (compSight * 0.5 + 0.45),
          baseY + 0.65,
          state.heroi.z + fz * (compSight * 0.5 + 0.45),
        )
        dummy.rotation.set(0, -state.heroi.yaw, 0)
        dummy.scale.set(1, 1, compSight)
        dummy.updateMatrix()
        meshSight.setMatrixAt(0, dummy.matrix)
        meshSight.count = 1
        meshSight.instanceMatrix.needsUpdate = true
      } else {
        meshSight.count = 0
      }
    }
  })

  return (
    <group name="projeteis-combate-c1">
      <instancedMesh
        ref={instTracerRef}
        args={[geos.tracer, undefined, MAX_TRAJ]}
        frustumCulled={false}
        raycast={semRaycast}
      >
        <meshBasicMaterial color="#ffffff" toneMapped={false} transparent opacity={0.94} depthWrite={false} />
      </instancedMesh>
      <instancedMesh
        ref={instFlashRef}
        args={[geos.flash, undefined, MAX_FLASHES]}
        frustumCulled={false}
        raycast={semRaycast}
      >
        <meshBasicMaterial color="#ffffff" toneMapped={false} transparent opacity={0.9} depthWrite={false} />
      </instancedMesh>
      <instancedMesh
        ref={instSightRef}
        args={[geos.sight, undefined, 1]}
        frustumCulled={false}
        raycast={semRaycast}
      >
        <meshBasicMaterial color="#38bdf8" transparent opacity={0.34} depthWrite={false} />
      </instancedMesh>
    </group>
  )
}
