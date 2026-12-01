import { useFrame, useThree } from '@react-three/fiber'
import React, { useEffect, useMemo, useRef } from 'react'
import {
  AdditiveBlending,
  CircleGeometry,
  Color,
  type InstancedMesh,
  Object3D,
  type PointLight,
} from 'three'
import { PARTIDA } from '../partidaPolicies'
import type { PartidaState } from '../partidaSim'
import { semRaycast } from '../raycastCena'
import { desnivelDoChao, type ChaoDoDesenho } from '../relevo/alturaVisual'
import { elevacaoDoAnel } from '../relevo/segmentosDaPatrulha'
import { estadoDiaNoite } from './cicloDiaNoite'
import type { SpecQualidadeGrafica } from './qualidadeGrafica'
import { Y_SOLO_VISUAL } from './suporteFundacao'

const MAX_HALOS_LUZ = 48
const MAX_POINT_LIGHTS = 4

export interface LuzesNoturnasCenaProps {
  readonly state: PartidaState
  readonly campo?: ChaoDoDesenho
  readonly spec: SpecQualidadeGrafica
}

interface FonteQuente {
  readonly x: number
  readonly y: number
  readonly z: number
  readonly raio: number
  readonly forca: number
  readonly cor: string
}

/**
 * Iluminação local inteligente para a noite (Fase V3):
 * 1) Pool de até 4 `PointLight` reais (0 no Leve, 2 no Bonito, 4 no Ultra) alocadas dinamicamente
 *    às fontes quentes mais próximas da câmera (Herói, Fogueiras, Núcleo, Torres).
 * 2) 1 único `InstancedMesh` aditivo de "halos quentes no solo" sob TODAS as fogueiras, núcleos e
 *    torres visíveis — dá o brilho acolhedor das luzes noturnas no modo Império a custo de 1 draw call!
 */
export const LuzesNoturnasCena: React.FC<LuzesNoturnasCenaProps> = ({ state, campo, spec }) => {
  const { camera } = useThree()
  const luzesRef = useRef<(PointLight | null)[]>([])
  const instHaloRef = useRef<InstancedMesh | null>(null)
  const geoHalo = useMemo(() => new CircleGeometry(1, 20), [])
  const dummyRef = useRef(new Object3D())
  const corRef = useRef(new Color('#ff9e3d'))

  useEffect(() => () => geoHalo.dispose(), [geoHalo])

  useEffect(() => {
    const m = instHaloRef.current
    if (!m) return
    const cor = new Color('#ffffff')
    for (let i = 0; i < MAX_HALOS_LUZ; i += 1) m.setColorAt(i, cor)
    if (m.instanceColor) m.instanceColor.needsUpdate = true
    m.count = 0
  }, [])

  const maxLuzesReais =
    spec.efetiva === 'leve' ? 0 : spec.efetiva === 'bonito' ? 2 : MAX_POINT_LIGHTS

  useFrame(({ clock }) => {
    const ativo = PARTIDA.diaNoite.ativo && PARTIDA.diaNoite.luzesNoturnas
    const dn = estadoDiaNoite(state.bioma, state.tempo)
    const pesoLuz = ativo ? Math.max(dn.fatorNoite, dn.fatorCrepusculo * 0.45) : 0

    const haloMesh = instHaloRef.current
    if (pesoLuz <= 0.02) {
      for (let i = 0; i < MAX_POINT_LIGHTS; i += 1) {
        const l = luzesRef.current[i]
        if (l) l.intensity = 0
      }
      if (haloMesh) haloMesh.count = 0
      return
    }

    const t = clock.elapsedTime
    const fontes: FonteQuente[] = []

    // Lanterna / halo de proteção do Herói à noite
    if (!state.semCorpo && state.heroi.army > 0 && state.heroi.y >= -0.9) {
      const h = desnivelDoChao(campo, state.heroi.x, state.heroi.z)
      fontes.push({
        x: state.heroi.x,
        y: Y_SOLO_VISUAL + h + 1.65,
        z: state.heroi.z,
        raio: 13,
        forca: 1.5,
        cor: '#ffd494',
      })
    }

    for (const o of state.obras) {
      if (o.hp <= 0) continue
      const ehFogueira = o.tipo === 'fogueira'
      const ehLuminosa = ehFogueira || o.tipo === 'nucleo' || o.tipo === 'torre' || o.tipo === 'quartel'
      if (!ehLuminosa) continue
      const h = desnivelDoChao(campo, o.x, o.z)
      fontes.push({
        x: o.x,
        y: Y_SOLO_VISUAL + h + (ehFogueira ? 1.15 : o.tipo === 'torre' ? 2.6 : 1.9),
        z: o.z,
        raio: ehFogueira ? 17 : o.tipo === 'nucleo' ? 14 : 10,
        forca: ehFogueira ? 2.3 : o.tipo === 'nucleo' ? 1.7 : 1.15,
        cor: o.lado === 'inimigo' ? '#ff4d4d' : ehFogueira ? '#ff8c24' : '#ffad42',
      })
    }

    // 1) Atualiza halos aditivos no solo (todas as fontes, até 48)
    if (haloMesh) {
      const dummy = dummyRef.current
      const cor = corRef.current
      const elev = elevacaoDoAnel(campo)
      let n = 0
      for (const f of fontes) {
        if (n >= MAX_HALOS_LUZ) break
        const flicker = 0.92 + Math.sin(t * 7.5 + f.x * 1.3 + f.z * 0.9) * 0.08
        const hSolo = desnivelDoChao(campo, f.x, f.z)
        dummy.position.set(f.x, Y_SOLO_VISUAL + hSolo + 0.045 + elev, f.z)
        dummy.rotation.set(-Math.PI / 2, 0, 0)
        const s = f.raio * 0.42 * flicker
        dummy.scale.set(s, s, 1)
        dummy.updateMatrix()
        haloMesh.setMatrixAt(n, dummy.matrix)
        cor.set(f.cor).multiplyScalar(0.32 * pesoLuz * flicker)
        haloMesh.setColorAt(n, cor)
        n += 1
      }
      haloMesh.count = n
      haloMesh.instanceMatrix.needsUpdate = true
      if (haloMesh.instanceColor) haloMesh.instanceColor.needsUpdate = true
    }

    // 2) Aloca até `maxLuzesReais` PointLights às fontes mais próximas da câmera
    const ordenadas = [...fontes].sort(
      (a, b) =>
        Math.hypot(a.x - camera.position.x, a.z - camera.position.z) -
        Math.hypot(b.x - camera.position.x, b.z - camera.position.z),
    )

    for (let i = 0; i < MAX_POINT_LIGHTS; i += 1) {
      const l = luzesRef.current[i]
      if (!l) continue
      const f = i < maxLuzesReais ? ordenadas[i] : undefined
      if (!f) {
        l.intensity = 0
        continue
      }
      const flicker = 0.94 + Math.sin(t * 8.2 + i * 2.1) * 0.06
      l.position.set(f.x, f.y, f.z)
      l.color.set(f.cor)
      l.distance = f.raio * 1.35
      l.decay = 1.65
      l.intensity = f.forca * 4.5 * pesoLuz * flicker
    }
  })

  return (
    <group name="luzes-noturnas-v3">
      {Array.from({ length: MAX_POINT_LIGHTS }).map((_, idx) => (
        <pointLight
          key={`pl-${idx}`}
          ref={(node) => {
            luzesRef.current[idx] = node
          }}
          intensity={0}
          distance={18}
          decay={1.65}
        />
      ))}
      <instancedMesh
        ref={instHaloRef}
        args={[geoHalo, undefined, MAX_HALOS_LUZ]}
        frustumCulled={false}
        raycast={semRaycast}
      >
        <meshBasicMaterial
          color="#ffffff"
          transparent
          opacity={0.42}
          blending={AdditiveBlending}
          depthWrite={false}
        />
      </instancedMesh>
    </group>
  )
}
