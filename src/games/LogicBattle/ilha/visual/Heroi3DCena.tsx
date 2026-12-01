import { useFrame } from '@react-three/fiber'
import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { DoubleSide, type Group, type Mesh, type MeshStandardMaterial } from 'three'
import type { TipoArma } from '../combate/catalogoArmas'
import { type ClasseHeroi, PARTIDA } from '../partidaPolicies'
import { raycastCondicional, semRaycast } from '../raycastCena'
import { fatorDeReflexo } from './ceuEIbl'
import {
  criarPacoteGeosPersonagem,
  descartarPacoteGeosPersonagem,
  injetarRimLightEstilizado,
} from './geometriasPersonagem'

export interface Heroi3DCenaProps {
  readonly classe: ClasseHeroi
  readonly armaAtiva: TipoArma
  readonly modoBloco: boolean
  readonly sombrasAtivas: boolean
  readonly emMovimentoRef?: React.MutableRefObject<boolean>
  /** Opacidade dinâmica em 3ª pessoa (fade quando a câmera OTS aproxima `< 2.65 m`). */
  readonly opacidadeRef?: React.MutableRefObject<number>
  readonly ehSecundario?: boolean
}

function paletaHeroi(classe: ClasseHeroi) {
  if (classe === 'tanque') {
    return {
      armadura: '#475569',
      detalhe: '#e2e8f0',
      capa: '#1e3a8a',
      elmo: '#94a3b8',
      visor: '#38bdf8',
      rim: '#93c5fd',
    }
  }
  if (classe === 'construtor') {
    return {
      armadura: '#b45309',
      detalhe: '#fde047',
      capa: '#78350f',
      elmo: '#d97706',
      visor: '#fef08a',
      rim: '#fcd34d',
    }
  }
  return {
    armadura: '#1d4ed8',
    detalhe: '#facc15',
    capa: '#1e40af',
    elmo: '#1e293b',
    visor: '#38bdf8',
    rim: '#60a5fa',
  }
}

/**
 * Herói 3D estilizado e articulado (estilo Battlefield Heroes / AoE IV):
 * - Couraça anatômica esculpida com ombreiras, capa ondulante, 2 pernas com ciclo de corrida,
 *   2 braços segurando a arma equipada (Carabina, Escopeta ou Rifle Sniper) ou escudo/martelo.
 * - Suporta opacidade dinâmica da câmera 3P OTS (nunca bloqueia a mira ao aproximar!).
 * - Coordenadas locais idênticas ao avatar anterior (pés em y = -1.35, centro em 0, topo ~+0.30).
 */
export const Heroi3DCena: React.FC<Heroi3DCenaProps> = ({
  classe,
  armaAtiva,
  modoBloco,
  sombrasAtivas,
  emMovimentoRef,
  opacidadeRef,
  ehSecundario = false,
}) => {
  const raizRef = useRef<Group>(null)
  const pernaEsqRef = useRef<Group>(null)
  const pernaDirRef = useRef<Group>(null)
  const bracoEsqRef = useRef<Group>(null)
  const bracoDirRef = useRef<Group>(null)
  const capaRef = useRef<Mesh>(null)
  const ultimaOpacidadeRef = useRef(1)

  const geos = useMemo(() => criarPacoteGeosPersonagem(), [])
  useEffect(() => () => descartarPacoteGeosPersonagem(geos), [geos])

  const pal = paletaHeroi(classe)
  const ray = raycastCondicional(modoBloco)

  useLayoutEffect(() => {
    const g = raizRef.current
    if (!g) return
    g.traverse((obj) => {
      const m = obj as Mesh
      if (!m.isMesh) return
      m.castShadow = sombrasAtivas
      m.receiveShadow = sombrasAtivas
      const mat = m.material as MeshStandardMaterial | undefined
      if (mat && mat.isMeshStandardMaterial) {
        mat.envMapIntensity = fatorDeReflexo(mat.metalness ?? 0.35, mat.roughness ?? 0.45)
        if (!mat.userData.rimAplicado) {
          injetarRimLightEstilizado(mat, pal.rim, 0.38)
          mat.userData.rimAplicado = true
          mat.needsUpdate = true
        }
      }
    })
  }, [sombrasAtivas, pal.rim, classe, armaAtiva])

  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    const andando = emMovimentoRef?.current ?? false
    const amp = andando ? 0.52 : 0.04
    const freq = andando ? 11.5 : 2.2
    const passo = Math.sin(t * freq) * amp

    if (pernaEsqRef.current) pernaEsqRef.current.rotation.x = passo
    if (pernaDirRef.current) pernaDirRef.current.rotation.x = -passo
    if (bracoEsqRef.current) {
      bracoEsqRef.current.rotation.x = classe === 'tanque' ? -0.35 : -0.62 - passo * 0.25
    }
    if (bracoDirRef.current) {
      bracoDirRef.current.rotation.x = classe === 'construtor' ? -0.4 + passo * 0.4 : -0.95
    }
    if (capaRef.current) {
      capaRef.current.rotation.x = 0.22 + (andando ? 0.28 : 0.04) + Math.sin(t * (andando ? 9.5 : 3.2)) * 0.09
    }

    // Fade suave em 3ª pessoa quando a câmera OTS encosta perto do herói
    if (opacidadeRef && raizRef.current) {
      const op = opacidadeRef.current
      if (Math.abs(op - ultimaOpacidadeRef.current) > 0.02) {
        ultimaOpacidadeRef.current = op
        const trans = op < 0.99
        raizRef.current.traverse((obj) => {
          const m = obj as Mesh
          if (!m.isMesh) return
          const mat = m.material as MeshStandardMaterial | undefined
          if (!mat) return
          mat.transparent = trans
          mat.opacity = op
          mat.depthWrite = !trans
        })
      }
    }
  })

  if (!PARTIDA.modelosEstilizados) {
    return (
      <group ref={raizRef}>
        <mesh position={[0, -1.16, 0]} raycast={ray}>
          <boxGeometry args={[0.52, 0.38, 0.34]} />
          <meshStandardMaterial color="#1e293b" roughness={0.85} />
        </mesh>
        <mesh position={[0, -0.58, 0]} raycast={ray}>
          <boxGeometry args={[0.7, 0.82, 0.48]} />
          <meshStandardMaterial color={pal.armadura} roughness={0.65} />
        </mesh>
        <mesh position={[0, 0.06, 0]} raycast={ray}>
          <sphereGeometry args={[0.26, 12, 12]} />
          <meshStandardMaterial color={pal.detalhe} roughness={0.5} />
        </mesh>
      </group>
    )
  }

  const escalaEscopeta = armaAtiva === 'escopeta'
  const escalaSniper = armaAtiva === 'sniper'
  const compCano = escalaSniper ? 1.1 : escalaEscopeta ? 0.62 : 0.76
  const raioCano = escalaEscopeta ? 0.046 : escalaSniper ? 0.028 : 0.035

  return (
    <group ref={raizRef} scale={ehSecundario ? [0.95, 0.95, 0.95] : [1, 1, 1]}>
      {/* Pernas independentes articuladas (pés em y = -1.35) */}
      <group ref={pernaEsqRef} position={[-0.14, -0.96, 0]}>
        <mesh position={[0, -0.18, 0]} geometry={geos.perna} scale={[1.2, 1.15, 1.2]} raycast={ray}>
          <meshStandardMaterial color="#1e293b" roughness={0.78} metalness={0.18} />
        </mesh>
      </group>
      <group ref={pernaDirRef} position={[0.14, -0.96, 0]}>
        <mesh position={[0, -0.18, 0]} geometry={geos.perna} scale={[1.2, 1.15, 1.2]} raycast={ray}>
          <meshStandardMaterial color="#1e293b" roughness={0.78} metalness={0.18} />
        </mesh>
      </group>

      {/* Couraça / Torso esculpido */}
      <mesh position={[0, -0.58, 0]} geometry={geos.torso} scale={[1.38, 1.48, 1.38]} raycast={ray}>
        <meshStandardMaterial color={pal.armadura} metalness={0.48} roughness={0.38} />
      </mesh>
      {/* Peitoral / Cinto dourado */}
      <mesh position={[0, -0.78, 0]} raycast={semRaycast}>
        <cylinderGeometry args={[0.27, 0.28, 0.1, 10]} />
        <meshStandardMaterial color={pal.detalhe} metalness={0.68} roughness={0.28} />
      </mesh>

      {/* Ombreiras curvas heroicas */}
      <mesh position={[-0.36, -0.34, 0]} geometry={geos.ombreira} scale={[1.35, 1.25, 1.35]} raycast={semRaycast}>
        <meshStandardMaterial color={pal.detalhe} metalness={0.65} roughness={0.3} />
      </mesh>
      <mesh position={[0.36, -0.34, 0]} geometry={geos.ombreira} scale={[1.35, 1.25, 1.35]} raycast={semRaycast}>
        <meshStandardMaterial color={pal.detalhe} metalness={0.65} roughness={0.3} />
      </mesh>

      {/* Capa heroica fluida nas costas */}
      <mesh
        ref={capaRef}
        position={[0, -0.64, -0.27]}
        rotation={[0.24, 0, 0]}
        geometry={geos.capa}
        raycast={semRaycast}
      >
        <meshStandardMaterial color={pal.capa} roughness={0.75} side={DoubleSide} />
      </mesh>

      {/* Cabeça + Elmo estilizado + Visor luminoso */}
      <mesh position={[0, 0.02, 0]} geometry={geos.cabeca} scale={[1.25, 1.25, 1.25]} raycast={ray}>
        <meshStandardMaterial color="#f5d0a9" roughness={0.55} />
      </mesh>
      <mesh position={[0, 0.11, 0]} geometry={geos.elmo} scale={[1.28, 1.28, 1.28]} raycast={ray}>
        <meshStandardMaterial color={pal.elmo} metalness={0.62} roughness={0.32} />
      </mesh>
      <mesh position={[0, 0.04, 0.19]} raycast={semRaycast}>
        <boxGeometry args={[0.24, 0.07, 0.07]} />
        <meshStandardMaterial color={pal.visor} emissive={pal.visor} emissiveIntensity={1.15} />
      </mesh>

      {/* Braço Esquerdo (+ Escudo curvo para Tanque) */}
      <group ref={bracoEsqRef} position={[-0.38, -0.38, 0.04]}>
        <mesh position={[0, -0.16, 0]} geometry={geos.braco} scale={[1.2, 1.15, 1.2]} raycast={semRaycast}>
          <meshStandardMaterial color={pal.armadura} metalness={0.45} roughness={0.4} />
        </mesh>
        {classe === 'tanque' && (
          <mesh position={[-0.12, -0.18, 0.16]} geometry={geos.escudoCurvo} scale={[1.55, 1.6, 1.55]} raycast={semRaycast}>
            <meshStandardMaterial color="#cbd5e1" metalness={0.72} roughness={0.28} />
          </mesh>
        )}
      </group>

      {/* Braço Direito + Arma equipada (Carabina / Escopeta / Sniper / Martelo Construtor) */}
      <group ref={bracoDirRef} position={[0.38, -0.38, 0.08]}>
        <mesh position={[0, -0.16, 0]} geometry={geos.braco} scale={[1.2, 1.15, 1.2]} raycast={semRaycast}>
          <meshStandardMaterial color={pal.armadura} metalness={0.45} roughness={0.4} />
        </mesh>
        {classe === 'construtor' ? (
          <group position={[0, -0.26, 0.18]} rotation={[Math.PI / 2, 0, 0]} raycast={semRaycast}>
            <mesh position={[0, 0.22, 0]} raycast={semRaycast}>
              <cylinderGeometry args={[0.032, 0.032, 0.56, 6]} />
              <meshStandardMaterial color="#78350f" roughness={0.8} />
            </mesh>
            <mesh position={[0, 0.48, 0]} raycast={semRaycast}>
              <boxGeometry args={[0.22, 0.18, 0.34]} />
              <meshStandardMaterial color="#fbbf24" metalness={0.7} roughness={0.28} />
            </mesh>
          </group>
        ) : (
          <group position={[0, -0.28, 0.14]} rotation={[Math.PI / 2, 0, 0]} raycast={semRaycast}>
            {/* Coronha/corpo */}
            <mesh position={[0, 0.08, 0]} raycast={semRaycast}>
              <boxGeometry args={[0.09, 0.32, 0.11]} />
              <meshStandardMaterial
                color={escalaSniper ? '#0f172a' : escalaEscopeta ? '#78350f' : '#1e293b'}
                metalness={0.62}
                roughness={0.35}
              />
            </mesh>
            {/* Cano */}
            <mesh position={[0, 0.18 + compCano * 0.45, 0.02]} raycast={semRaycast}>
              <cylinderGeometry args={[raioCano, raioCano, compCano, 8]} />
              <meshStandardMaterial color="#94a3b8" metalness={0.82} roughness={0.22} />
            </mesh>
            {escalaSniper && (
              <mesh position={[0, 0.32, 0.1]} raycast={semRaycast}>
                <cylinderGeometry args={[0.028, 0.028, 0.34, 8]} />
                <meshStandardMaterial color="#38bdf8" emissive="#38bdf8" emissiveIntensity={1.1} />
              </mesh>
            )}
          </group>
        )}
      </group>
    </group>
  )
}
