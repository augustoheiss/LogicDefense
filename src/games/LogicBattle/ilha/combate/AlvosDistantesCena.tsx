import { useFrame } from '@react-three/fiber'
import React, { useEffect, useMemo, useRef } from 'react'
import {
  BoxGeometry,
  Color,
  type InstancedMesh,
  Object3D,
  SphereGeometry,
} from 'three'
import { type Atlas, fichaEm, LADO_MAPA } from '../atlas'
import { DIMENSOES_OBRA, OBRA_CENTRO_Y, PARTIDA } from '../partidaPolicies'
import { semRaycast } from '../raycastCena'
import { alturaEm } from '../relevo/campoRelevo'
import { alturaDeBaseDoMundo } from '../relevo/geradorRelevo'
import { perfilVisualDaUnidade } from '../visual/perfilUnidadeVisual'
import { Y_SOLO_VISUAL } from '../visual/suporteFundacao'
import type { AlvoCorredorSniper } from './corredorSniper'

const MAX_UNIDADES_DISTANTES = 96
const MAX_OBRAS_DISTANTES = 64

export interface AlvosDistantesCenaProps {
  readonly atlasRef: React.MutableRefObject<Atlas>
  readonly ativoRef: React.MutableRefObject<boolean>
  readonly corredorRef: React.MutableRefObject<readonly AlvoCorredorSniper[]>
}

/**
 * Proxies GPU instanced dos inimigos, aliados e obras presentes nos minimapas do corredor
 * da luneta Sniper (até 2 minimapas longe, ~320 m).
 *
 * Usa 3 `InstancedMesh` leves (corpos de unidades, cabeças destacadas com leve realce óptico
 * para leitura confortável a 250 m em 10×, e caixas de obras), custo total = 3 draw calls fixos.
 */
export const AlvosDistantesCena: React.FC<AlvosDistantesCenaProps> = ({
  atlasRef,
  ativoRef,
  corredorRef,
}) => {
  const instCorpoRef = useRef<InstancedMesh | null>(null)
  const instCabecaRef = useRef<InstancedMesh | null>(null)
  const instObraRef = useRef<InstancedMesh | null>(null)

  const geos = useMemo(
    () => ({
      corpo: new BoxGeometry(0.48, 0.72, 0.36),
      cabeca: new SphereGeometry(0.21, 8, 6),
      obra: new BoxGeometry(1, 1, 1),
    }),
    [],
  )

  useEffect(() => {
    return () => {
      geos.corpo.dispose()
      geos.cabeca.dispose()
      geos.obra.dispose()
    }
  }, [geos])

  const dummyRef = useRef(new Object3D())
  const corRef = useRef(new Color('#ffffff'))

  useEffect(() => {
    const branca = new Color('#ffffff')
    for (const [m, cap] of [
      [instCorpoRef.current, MAX_UNIDADES_DISTANTES],
      [instCabecaRef.current, MAX_UNIDADES_DISTANTES],
      [instObraRef.current, MAX_OBRAS_DISTANTES],
    ] as const) {
      if (!m) continue
      for (let i = 0; i < cap; i += 1) m.setColorAt(i, branca)
      if (m.instanceColor) m.instanceColor.needsUpdate = true
      m.count = 0
    }
  }, [])

  useFrame(() => {
    const corpoMesh = instCorpoRef.current
    const cabecaMesh = instCabecaRef.current
    const obraMesh = instObraRef.current
    if (!corpoMesh || !cabecaMesh || !obraMesh) return

    if (!PARTIDA.combate.sniperInterMapa || !ativoRef.current || corredorRef.current.length === 0) {
      corpoMesh.count = 0
      cabecaMesh.count = 0
      obraMesh.count = 0
      return
    }

    const atlas = atlasRef.current
    const dummy = dummyRef.current
    const cor = corRef.current
    let nUn = 0
    let nObra = 0

    for (const q of corredorRef.current) {
      const ficha = fichaEm(atlas, q.i, q.j)
      if (!ficha) continue
      const offX = (q.i - atlas.cenaI) * LADO_MAPA
      const offZ = (q.j - atlas.cenaJ) * LADO_MAPA

      for (const u of ficha.state.unidades) {
        if (u.hp <= 0 || nUn >= MAX_UNIDADES_DISTANTES) continue
        const gx = q.i * LADO_MAPA + u.x
        const gz = q.j * LADO_MAPA + u.z
        const hSolo = ficha.state.campoRelevo ? alturaEm(ficha.state.campoRelevo, u.x, u.z) : alturaDeBaseDoMundo(gx, gz)
        const baseY = Y_SOLO_VISUAL + hSolo
        const perfil = perfilVisualDaUnidade(u.lado, u.papel, false)
        const [sx, sy, sz] = perfil.escala
        const wx = u.x + offX
        const wz = u.z + offZ

        // Corpo/Torso
        dummy.position.set(wx, baseY + 0.44 * sy, wz)
        dummy.rotation.set(0, u.alvoYaw ?? 0, 0)
        dummy.scale.set(
          u.papel === 'dragao' ? sx * 2.2 : sx,
          u.papel === 'dragao' ? sy * 1.15 : sy,
          u.papel === 'dragao' ? sz * 2.4 : sz,
        )
        dummy.updateMatrix()
        corpoMesh.setMatrixAt(nUn, dummy.matrix)
        cor.set(u.lado === 'aliado' ? '#22c55e' : u.papel === 'dragao' ? '#9333ea' : '#dc2626')
        corpoMesh.setColorAt(nUn, cor)

        // Cabeça / ponto fraco com brilho óptico sutil para identificação a 250 m na luneta
        const cabY = baseY + (u.papel === 'dragao' ? 0.88 * sy : 0.94 * sy)
        const cabX = u.papel === 'dragao' ? wx + Math.sin(u.alvoYaw ?? 0) * 0.9 * sz : wx
        const cabZ = u.papel === 'dragao' ? wz + Math.cos(u.alvoYaw ?? 0) * 0.9 * sz : wz
        dummy.position.set(cabX, cabY, cabZ)
        dummy.rotation.set(0, 0, 0)
        const escCab = u.papel === 'dragao' ? 1.8 : Math.max(sx, sz)
        dummy.scale.set(escCab, escCab, escCab)
        dummy.updateMatrix()
        cabecaMesh.setMatrixAt(nUn, dummy.matrix)
        if (u.lado === 'inimigo') {
          cor.setRGB(2.4, 0.95, 0.25) // realce óptico HDR no ponto fraco da cabeça inimiga na luneta
        } else {
          cor.set('#38bdf8')
        }
        cabecaMesh.setColorAt(nUn, cor)

        nUn += 1
      }

      for (const o of ficha.state.obras) {
        if (o.hp <= 0 || nObra >= MAX_OBRAS_DISTANTES) continue
        const gx = q.i * LADO_MAPA + o.x
        const gz = q.j * LADO_MAPA + o.z
        const hSolo = ficha.state.campoRelevo ? alturaEm(ficha.state.campoRelevo, o.x, o.z) : alturaDeBaseDoMundo(gx, gz)
        const dim = DIMENSOES_OBRA[o.tipo]
        dummy.position.set(o.x + offX, OBRA_CENTRO_Y + hSolo, o.z + offZ)
        dummy.rotation.set(0, 0, 0)
        dummy.scale.set(dim[0], dim[1], dim[2])
        dummy.updateMatrix()
        obraMesh.setMatrixAt(nObra, dummy.matrix)
        cor.set(
          o.lado === 'inimigo'
            ? o.tipo === 'nucleo'
              ? '#e11d48'
              : o.tipo === 'torre'
                ? '#be123c'
                : '#7f1d1d'
            : '#0284c7',
        )
        obraMesh.setColorAt(nObra, cor)
        nObra += 1
      }
    }

    corpoMesh.count = nUn
    corpoMesh.instanceMatrix.needsUpdate = true
    if (corpoMesh.instanceColor) corpoMesh.instanceColor.needsUpdate = true

    cabecaMesh.count = nUn
    cabecaMesh.instanceMatrix.needsUpdate = true
    if (cabecaMesh.instanceColor) cabecaMesh.instanceColor.needsUpdate = true

    obraMesh.count = nObra
    obraMesh.instanceMatrix.needsUpdate = true
    if (obraMesh.instanceColor) obraMesh.instanceColor.needsUpdate = true
  })

  return (
    <group name="alvos-distantes-sniper-c4">
      <instancedMesh
        ref={instCorpoRef}
        args={[geos.corpo, undefined, MAX_UNIDADES_DISTANTES]}
        frustumCulled={false}
        raycast={semRaycast}
      >
        <meshStandardMaterial color="#ffffff" roughness={0.55} />
      </instancedMesh>
      <instancedMesh
        ref={instCabecaRef}
        args={[geos.cabeca, undefined, MAX_UNIDADES_DISTANTES]}
        frustumCulled={false}
        raycast={semRaycast}
      >
        <meshBasicMaterial color="#ffffff" toneMapped={false} />
      </instancedMesh>
      <instancedMesh
        ref={instObraRef}
        args={[geos.obra, undefined, MAX_OBRAS_DISTANTES]}
        frustumCulled={false}
        raycast={semRaycast}
      >
        <meshStandardMaterial color="#ffffff" roughness={0.62} metalness={0.2} />
      </instancedMesh>
    </group>
  )
}
