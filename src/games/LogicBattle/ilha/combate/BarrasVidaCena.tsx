import { useFrame, useThree } from '@react-three/fiber'
import React, { useEffect, useMemo, useRef } from 'react'
import {
  Color,
  type InstancedMesh,
  Object3D,
  PlaneGeometry,
  RingGeometry,
} from 'three'
import { PARTIDA } from '../partidaPolicies'
import { inimigoVisivel, type PartidaState } from '../partidaSim'
import { semRaycast } from '../raycastCena'
import { desnivelDoAtor } from '../relevo/alturaDoAtor'
import type { ChaoDoDesenho } from '../relevo/alturaVisual'
import { elevacaoDoAnel } from '../relevo/segmentosDaPatrulha'
import { perfilVisualDaUnidade } from '../visual/perfilUnidadeVisual'
import { Y_SOLO_VISUAL } from '../visual/suporteFundacao'

const MAX_BARRAS = 72
const MAX_ANEIS_FACCAO = 72

export interface BarrasVidaCenaProps {
  readonly sim: React.MutableRefObject<PartidaState>
  readonly selectedIds: readonly number[]
  readonly campoRef?: React.MutableRefObject<ChaoDoDesenho | undefined>
}

/**
 * Combina dois elementos centrais de leitura tática (inspirados em StarCraft II e na cena 4:07–4:12):
 * 1) Anéis sutis de facção no chão sob cada unidade (dourado no Herói, ciano em aliados, vermelho em inimigos),
 *    mantidos aqui fora de `TropasCena.tsx` para preservar intacto o contrato de `ligacaoDoAtor.test.ts`.
 * 2) Barras de vida billboard compactas via 2 `InstancedMesh` (fundo + preenchimento), exibidas APENAS
 *    em unidades feridas (`hp < hpMax`) ou selecionadas (zero `<Html>` DOM por tropa!).
 */
export const BarrasVidaCena: React.FC<BarrasVidaCenaProps> = ({
  sim,
  selectedIds,
  campoRef,
}) => {
  const { camera } = useThree()
  const instFundoRef = useRef<InstancedMesh | null>(null)
  const instFillRef = useRef<InstancedMesh | null>(null)
  const instAnelFaccaoRef = useRef<InstancedMesh | null>(null)

  const selectedRef = useRef(new Set(selectedIds))
  selectedRef.current = new Set(selectedIds)

  const geos = useMemo(
    () => ({
      barra: new PlaneGeometry(1, 0.13),
      anel: new RingGeometry(0.42, 0.56, 20),
    }),
    [],
  )

  useEffect(() => {
    return () => {
      geos.barra.dispose()
      geos.anel.dispose()
    }
  }, [geos])

  const dummyRef = useRef(new Object3D())
  const corRef = useRef(new Color('#ffffff'))
  const hpMaxCacheRef = useRef<Map<number, number>>(new Map())

  useEffect(() => {
    const branca = new Color('#ffffff')
    for (const [m, cap] of [
      [instFundoRef.current, MAX_BARRAS],
      [instFillRef.current, MAX_BARRAS],
      [instAnelFaccaoRef.current, MAX_ANEIS_FACCAO],
    ] as const) {
      if (!m) continue
      for (let i = 0; i < cap; i += 1) m.setColorAt(i, branca)
      if (m.instanceColor) m.instanceColor.needsUpdate = true
      m.count = 0
    }
  }, [])

  useFrame(() => {
    if (!PARTIDA.combate.vfxAtivo) {
      if (instFundoRef.current) instFundoRef.current.count = 0
      if (instFillRef.current) instFillRef.current.count = 0
      if (instAnelFaccaoRef.current) instAnelFaccaoRef.current.count = 0
      return
    }
    const state = sim.current
    const chao = campoRef?.current
    const dummy = dummyRef.current
    const cor = corRef.current
    const selSet = selectedRef.current
    const olharDesenho = state.posse ? state.posse.modo : state.semCorpo ? 'imperio' : state.olhar
    const camQuat = camera.quaternion
    const cacheMax = hpMaxCacheRef.current

    let nBarra = 0
    let nAnel = 0

    // Anel dourado de destaque sob o Herói no modo Império / 3ª pessoa
    if (!state.semCorpo && state.heroi.army > 0 && olharDesenho !== 'primeira') {
      const yHeroi = Y_SOLO_VISUAL + state.heroi.y + desnivelDoAtor(chao, state.heroi.x, state.heroi.z, state.heroi.y)
      dummy.position.set(state.heroi.x, yHeroi + 0.03 + elevacaoDoAnel(chao), state.heroi.z)
      dummy.rotation.set(-Math.PI / 2, 0, 0)
      dummy.scale.set(1.28, 1.28, 1)
      dummy.updateMatrix()
      cor.set('#facc15')
      instAnelFaccaoRef.current?.setMatrixAt(nAnel, dummy.matrix)
      instAnelFaccaoRef.current?.setColorAt(nAnel, cor)
      nAnel += 1
    }

    for (const u of state.unidades) {
      if (u.hp <= 0) {
        cacheMax.delete(u.id)
        continue
      }
      if (u.lado === 'inimigo' && !inimigoVisivel(state, u)) continue
      const possuidaAgora = Boolean(state.posse && state.posse.unidadeId === u.id)
      if (possuidaAgora && olharDesenho === 'primeira') continue

      const maxPrev = cacheMax.get(u.id) ?? 0
      const hpMax = Math.max(maxPrev, u.hpMax ?? 0, u.hp)
      if (hpMax !== maxPrev) cacheMax.set(u.id, hpMax)

      const perfil = perfilVisualDaUnidade(u.lado, u.papel, false)
      const baseY = Y_SOLO_VISUAL + (possuidaAgora && state.posse ? state.posse.y : 0) + desnivelDoAtor(chao, u.x, u.z, possuidaAgora && state.posse ? state.posse.y : 0)
      const selecionada = u.lado === 'aliado' && selSet.has(u.id)

      // 1. Anel de facção no chão (dá contraste instantâneo na visão de Império como na cena 4:07)
      if (nAnel < MAX_ANEIS_FACCAO && !selecionada && (olharDesenho === 'imperio' || u.lado === 'inimigo')) {
        const escalaAnel = u.papel === 'dragao' ? 1.85 : perfil.escala[0] * 0.92
        dummy.position.set(u.x, baseY + 0.022 + elevacaoDoAnel(chao), u.z)
        dummy.rotation.set(-Math.PI / 2, 0, 0)
        dummy.scale.set(escalaAnel, escalaAnel, 1)
        dummy.updateMatrix()
        cor.set(u.lado === 'aliado' ? '#38bdf8' : u.papel === 'dragao' ? '#c084fc' : '#f97316')
        instAnelFaccaoRef.current?.setMatrixAt(nAnel, dummy.matrix)
        instAnelFaccaoRef.current?.setColorAt(nAnel, cor)
        nAnel += 1
      }

      // 2. Barra de HP compacta: exibida só se ferida, selecionada, dragão ou acabou de sofrer dano
      const ratio = u.papel === 'dragao' && u.segmentos.length > 0
        ? Math.max(0, Math.min(1, u.segmentos.length / 5))
        : Math.max(0, Math.min(1, u.hp / Math.max(1, hpMax)))
      const ferida = ratio < 0.995
      const recenteDano = u.ultimoDanoEm !== undefined && state.tempo - u.ultimoDanoEm < 2.2
      if ((ferida || selecionada || recenteDano || u.papel === 'dragao') && nBarra < MAX_BARRAS) {
        const largura = u.papel === 'dragao' ? 1.7 : 0.92
        const alturaY = baseY + (u.papel === 'dragao' ? 1.85 : 1.32 * perfil.escala[1])

        // Fundo escuro
        dummy.position.set(u.x, alturaY, u.z)
        dummy.quaternion.copy(camQuat)
        dummy.scale.set(largura + 0.06, 1.28, 1)
        dummy.updateMatrix()
        instFundoRef.current?.setMatrixAt(nBarra, dummy.matrix)

        // Preenchimento alinhado à esquerda no espaço da câmera
        const fillW = Math.max(0.03, largura * ratio)
        const offsetX = -(largura - fillW) * 0.5
        dummy.position.set(u.x, alturaY, u.z)
        dummy.quaternion.copy(camQuat)
        dummy.translateX(offsetX)
        dummy.translateZ(0.008)
        dummy.scale.set(fillW, 0.92, 1)
        dummy.updateMatrix()

        if (u.lado === 'aliado') {
          cor.set(ratio > 0.5 ? '#22c55e' : ratio > 0.25 ? '#eab308' : '#ef4444')
        } else {
          cor.set(u.papel === 'dragao' ? '#c084fc' : ratio > 0.4 ? '#fb923c' : '#ef4444')
        }
        instFillRef.current?.setMatrixAt(nBarra, dummy.matrix)
        instFillRef.current?.setColorAt(nBarra, cor)
        nBarra += 1
      }
    }

    if (instFundoRef.current) {
      instFundoRef.current.count = nBarra
      instFundoRef.current.instanceMatrix.needsUpdate = true
    }
    if (instFillRef.current) {
      instFillRef.current.count = nBarra
      instFillRef.current.instanceMatrix.needsUpdate = true
      if (instFillRef.current.instanceColor) instFillRef.current.instanceColor.needsUpdate = true
    }
    if (instAnelFaccaoRef.current) {
      instAnelFaccaoRef.current.count = nAnel
      instAnelFaccaoRef.current.instanceMatrix.needsUpdate = true
      if (instAnelFaccaoRef.current.instanceColor) instAnelFaccaoRef.current.instanceColor.needsUpdate = true
    }
  })

  return (
    <group name="barras-vida-e-faccao-c1">
      <instancedMesh
        ref={instAnelFaccaoRef}
        args={[geos.anel, undefined, MAX_ANEIS_FACCAO]}
        frustumCulled={false}
        raycast={semRaycast}
        renderOrder={PARTIDA.relevo.visual ? 5 : 1}
      >
        <meshBasicMaterial color="#ffffff" transparent opacity={0.58} depthWrite={false} />
      </instancedMesh>
      <instancedMesh
        ref={instFundoRef}
        args={[geos.barra, undefined, MAX_BARRAS]}
        frustumCulled={false}
        raycast={semRaycast}
        renderOrder={12}
      >
        <meshBasicMaterial color="#090d16" transparent opacity={0.78} depthWrite={false} />
      </instancedMesh>
      <instancedMesh
        ref={instFillRef}
        args={[geos.barra, undefined, MAX_BARRAS]}
        frustumCulled={false}
        raycast={semRaycast}
        renderOrder={13}
      >
        <meshBasicMaterial color="#ffffff" depthWrite={false} />
      </instancedMesh>
    </group>
  )
}
