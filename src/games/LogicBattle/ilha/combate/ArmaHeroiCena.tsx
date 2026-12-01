import { useFrame, useThree } from '@react-three/fiber'
import React, { useRef } from 'react'
import { type Group, Vector3 } from 'three'
import { PARTIDA } from '../partidaPolicies'
import type { PartidaState } from '../partidaSim'
import { semRaycast } from '../raycastCena'
import { armaValida, SPEC_ARMA, type TipoArma } from './catalogoArmas'

export interface ArmaHeroiCenaProps {
  readonly sim: React.MutableRefObject<PartidaState>
  readonly adsAtivoRef: React.MutableRefObject<boolean>
}

const POS_LOCAL = new Vector3()

/**
 * Viewmodel procedural da arma equipada em 1ª pessoa (`carabina`, `escopeta`, `sniper`) com recuo
 * dinâmico e ocultação automática quando a luneta telescópica da Sniper está aberta.
 */
export const ArmaHeroiCena: React.FC<ArmaHeroiCenaProps> = ({ sim, adsAtivoRef }) => {
  const { camera } = useThree()
  const grupoRef = useRef<Group | null>(null)
  const armaAtualRef = useRef<TipoArma>('carabina')

  useFrame(() => {
    const g = grupoRef.current
    if (!g) return
    const state = sim.current
    const olharDesenho = state.posse ? state.posse.modo : state.semCorpo ? 'imperio' : state.olhar
    const arma = PARTIDA.combate.arsenalAtivo ? armaValida(state.armaAtiva ?? 'carabina') : 'carabina'
    armaAtualRef.current = arma
    const emLuneta = arma === 'sniper' && (adsAtivoRef.current || Boolean(state.sniperAdsAtivo))
    const visivel =
      PARTIDA.combate.vfxAtivo &&
      olharDesenho === 'primeira' &&
      !state.semCorpo &&
      !state.posse &&
      state.heroi.army > 0 &&
      !emLuneta

    g.visible = visivel
    if (!visivel) return

    const cdMax = SPEC_ARMA[arma].cooldownSeg
    const recuoRatio = cdMax > 0 ? Math.max(0, Math.min(1, state.heroi.shootCooldown / cdMax)) : 0
    const recuoZ = recuoRatio * recuoRatio * (arma === 'escopeta' ? 0.12 : arma === 'sniper' ? 0.1 : 0.06)
    const recuoPitch = recuoRatio * recuoRatio * (arma === 'escopeta' ? 0.14 : 0.06)
    const adsOffset = adsAtivoRef.current ? 0.11 : 0

    POS_LOCAL.set(0.24 - adsOffset, -0.22 + (adsAtivoRef.current ? 0.04 : 0), -0.52 + recuoZ)
    POS_LOCAL.applyQuaternion(camera.quaternion)
    g.position.copy(camera.position).add(POS_LOCAL)
    g.quaternion.copy(camera.quaternion)
    g.rotateX(recuoPitch)
  })

  const arma = PARTIDA.combate.arsenalAtivo ? armaValida(sim.current.armaAtiva ?? 'carabina') : 'carabina'
  const corCorpo = arma === 'sniper' ? '#0f172a' : arma === 'escopeta' ? '#44403c' : '#1e293b'
  const corDetalhe = arma === 'sniper' ? '#38bdf8' : arma === 'escopeta' ? '#f97316' : '#facc15'
  const compCano = arma === 'sniper' ? 0.85 : arma === 'escopeta' ? 0.52 : 0.62
  const raioCano = arma === 'escopeta' ? 0.036 : arma === 'sniper' ? 0.022 : 0.026

  return (
    <group ref={grupoRef} name="viewmodel-arma-1p" visible={false}>
      {/* Corpo principal */}
      <mesh position={[0, 0, 0.05]} raycast={semRaycast}>
        <boxGeometry args={[0.07, 0.09, 0.34]} />
        <meshStandardMaterial color={corCorpo} metalness={0.62} roughness={0.34} />
      </mesh>
      {/* Cano */}
      <mesh position={[0, 0.02, -compCano * 0.5]} rotation={[Math.PI / 2, 0, 0]} raycast={semRaycast}>
        <cylinderGeometry args={[raioCano, raioCano, compCano, 8]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.82} roughness={0.22} />
      </mesh>
      {/* Segundo cano (Escopeta) ou Luneta (Sniper) */}
      {arma === 'escopeta' && (
        <mesh position={[0, -0.02, -compCano * 0.42]} rotation={[Math.PI / 2, 0, 0]} raycast={semRaycast}>
          <cylinderGeometry args={[0.026, 0.026, compCano * 0.82, 8]} />
          <meshStandardMaterial color="#78350f" roughness={0.7} />
        </mesh>
      )}
      {arma === 'sniper' && (
        <mesh position={[0, 0.075, -0.04]} rotation={[Math.PI / 2, 0, 0]} raycast={semRaycast}>
          <cylinderGeometry args={[0.028, 0.024, 0.28, 10]} />
          <meshStandardMaterial color="#020617" metalness={0.75} roughness={0.2} />
        </mesh>
      )}
      {/* Faixa energética de identificação */}
      <mesh position={[0, 0.035, 0.04]} raycast={semRaycast}>
        <boxGeometry args={[0.074, 0.018, 0.16]} />
        <meshStandardMaterial color={corDetalhe} emissive={corDetalhe} emissiveIntensity={1.25} />
      </mesh>
    </group>
  )
}
