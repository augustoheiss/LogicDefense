import { useFrame } from '@react-three/fiber'
import React, { useEffect, useMemo, useRef } from 'react'
import {
  CapsuleGeometry,
  ConeGeometry,
  CylinderGeometry,
  type Group,
  SphereGeometry,
} from 'three'
import { ehCriaturaSelvagem } from '../combate/faunaNoturna'
import { inimigoVisivel, type PartidaState, type Unidade } from '../partidaSim'
import { raycastCondicional, semRaycast } from '../raycastCena'
import { desnivelDoAtor } from '../relevo/alturaDoAtor'
import type { ChaoDoDesenho } from '../relevo/alturaVisual'
import { fatorDeReflexo } from './ceuEIbl'
import { Y_SOLO_VISUAL } from './suporteFundacao'

export interface CriaturasSelvagensCenaProps {
  readonly sim: React.MutableRefObject<PartidaState>
  readonly unidades: readonly Unidade[]
  readonly campoRef?: React.MutableRefObject<ChaoDoDesenho | undefined>
  readonly sombrasAtivas: boolean
  readonly modoBloco: boolean
  readonly onUnit: (id: number, lado: 'aliado' | 'inimigo', shiftKey?: boolean) => void
}

const ANGULOS_PATAS_ARANHA: readonly number[] = [-1.15, -0.45, 0.35, 1.05]

/**
 * Renderizador 3D articulado dedicado às Criaturas Selvagens Noturnas (Fase V4):
 * - Aranha Gigante: abdômen bulboso negro/carmesim, cefalotórax, 6 olhos vermelhos HDR brilhando no escuro
 *   (ponto fraco 5×!) e 8 patas articuladas em marcha alternada (tripod gait).
 * - Lobo Sombrio: corpo lupino esguio, orelhas pontudas, focinho, cauda animada e olhos ciano HDR (5×!).
 * - Urso Alfa das Sombras: corpo robusto com ombreiras de pedra/pelagem, presas e olhos laranja HDR (5×!).
 */
export const CriaturasSelvagensCena: React.FC<CriaturasSelvagensCenaProps> = ({
  sim,
  unidades,
  campoRef,
  sombrasAtivas,
  modoBloco,
  onUnit,
}) => {
  const gruposRef = useRef<Map<number, Group>>(new Map())
  const patasRef = useRef<Map<string, Group>>(new Map())

  const geos = useMemo(
    () => ({
      abdomenAranha: new SphereGeometry(0.46, 12, 10),
      cefalotorax: new SphereGeometry(0.28, 10, 8),
      olho: new SphereGeometry(0.055, 8, 6),
      femur: new CylinderGeometry(0.036, 0.028, 0.56, 6),
      tibia: new CylinderGeometry(0.026, 0.014, 0.64, 6),
      corpoLobo: new CapsuleGeometry(0.22, 0.68, 6, 10),
      cabecaLobo: new ConeGeometry(0.19, 0.44, 8),
      orelhaLobo: new ConeGeometry(0.06, 0.18, 5),
      pernaFera: new CapsuleGeometry(0.065, 0.32, 4, 6),
      corpoUrso: new SphereGeometry(0.58, 12, 10),
      cabecaUrso: new SphereGeometry(0.32, 10, 8),
      focinhoUrso: new CylinderGeometry(0.14, 0.19, 0.26, 8),
    }),
    [],
  )

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose())
    }
  }, [geos])

  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    const state = sim.current
    const campo = campoRef?.current

    for (const u of state.unidades) {
      if (!ehCriaturaSelvagem(u.papel)) continue
      const g = gruposRef.current.get(u.id)
      if (!g) continue
      const vis = u.hp > 0 && inimigoVisivel(state, u)
      g.visible = vis
      if (!vis) continue

      const ySolo = Y_SOLO_VISUAL + desnivelDoAtor(campo, u.x, u.z, 0)
      const tempoGolpe = u.ultimoGolpeEm !== undefined ? state.tempo - u.ultimoGolpeEm : 99
      const golpe = tempoGolpe >= 0 && tempoGolpe < 0.22 ? Math.sin((1 - tempoGolpe / 0.22) * Math.PI) : 0
      const bounce = Math.abs(Math.sin(t * 7.5 + u.id)) * (u.papel === 'lobo_sombrio' ? 0.08 : 0.04)

      g.position.set(u.x, ySolo + bounce + golpe * 0.18, u.z)
      if (u.alvoYaw !== undefined) {
        g.rotation.y = u.alvoYaw
      } else {
        g.rotation.y = Math.atan2(state.heroi.x - u.x, state.heroi.z - u.z)
      }

      if (u.papel === 'aranha_gigante') {
        // Marcha alternada nas 8 patas (par/ímpar em contra-fase)
        for (let lado = -1; lado <= 1; lado += 2) {
          for (let i = 0; i < 4; i += 1) {
            const p = patasRef.current.get(`${u.id}:${lado}:${i}`)
            if (!p) continue
            const fase = t * 11.0 + u.id * 1.7 + (i % 2 === 0 ? 0 : Math.PI) + (lado > 0 ? Math.PI : 0)
            p.rotation.z = lado * (0.48 + Math.sin(fase) * 0.24)
            p.rotation.y = ANGULOS_PATAS_ARANHA[i] * lado + Math.cos(fase) * 0.14
          }
        }
      }
    }
  })

  const criaturas = unidades.filter((u) => u.hp > 0 && ehCriaturaSelvagem(u.papel))
  if (criaturas.length === 0) return null
  const ray = raycastCondicional(modoBloco)

  return (
    <group name="criaturas-selvagens-noturnas-v4">
      {criaturas.map((u) => (
        <group
          key={u.id}
          ref={(node) => {
            if (node) gruposRef.current.set(u.id, node)
            else gruposRef.current.delete(u.id)
          }}
          onClick={(ev) => {
            if (modoBloco) return
            ev.stopPropagation()
            onUnit(u.id, 'inimigo', Boolean(ev.nativeEvent?.shiftKey))
          }}
        >
          {u.papel === 'aranha_gigante' && (
            <group position={[0, 0.44, 0]}>
              {/* Abdômen bulboso negro com faixa carmesim */}
              <mesh position={[0, 0.12, -0.44]} scale={[1.05, 0.88, 1.32]} geometry={geos.abdomenAranha} castShadow={sombrasAtivas} raycast={ray}>
                <meshStandardMaterial color="#18181b" roughness={0.42} metalness={0.35} envMapIntensity={fatorDeReflexo(0.35, 0.42)} />
              </mesh>
              <mesh position={[0, 0.26, -0.48]} scale={[0.55, 0.3, 0.82]} geometry={geos.abdomenAranha} raycast={semRaycast}>
                <meshStandardMaterial color="#991b1b" emissive="#dc2626" emissiveIntensity={1.25} roughness={0.35} />
              </mesh>
              {/* Cefalotórax / cabeça (ponto fraco 5× nos 6 olhos frontais!) */}
              <mesh position={[0, 0.04, 0.26]} scale={[1.05, 0.86, 1.1]} geometry={geos.cefalotorax} castShadow={sombrasAtivas} raycast={ray}>
                <meshStandardMaterial color="#0f0f14" roughness={0.45} metalness={0.4} envMapIntensity={fatorDeReflexo(0.4, 0.45)} />
              </mesh>
              {/* 6 olhos vermelhos HDR brilhando no escuro */}
              {([-0.14, -0.06, 0.06, 0.14] as const).map((ex, k) => (
                <mesh key={`oe-${k}`} position={[ex, 0.09 + (Math.abs(ex) < 0.1 ? 0.03 : 0), 0.50]} geometry={geos.olho} raycast={semRaycast}>
                  <meshStandardMaterial color="#ff2a2a" emissive="#ff2a2a" emissiveIntensity={2.4} />
                </mesh>
              ))}
              <mesh position={[-0.08, 0.01, 0.52]} scale={[0.75, 0.75, 0.75]} geometry={geos.olho} raycast={semRaycast}>
                <meshStandardMaterial color="#ff4444" emissive="#ff2a2a" emissiveIntensity={2.1} />
              </mesh>
              <mesh position={[0.08, 0.01, 0.52]} scale={[0.75, 0.75, 0.75]} geometry={geos.olho} raycast={semRaycast}>
                <meshStandardMaterial color="#ff4444" emissive="#ff2a2a" emissiveIntensity={2.1} />
              </mesh>
              {/* 8 patas articuladas (fêmur + tíbia) */}
              {([-1, 1] as const).map((lado) =>
                ANGULOS_PATAS_ARANHA.map((ang, i) => (
                  <group
                    key={`pata-${lado}-${i}`}
                    position={[lado * 0.22, 0.04, 0.12 - i * 0.16]}
                    rotation={[0, ang * lado, lado * 0.5]}
                    ref={(node) => {
                      const chave = `${u.id}:${lado}:${i}`
                      if (node) patasRef.current.set(chave, node)
                      else patasRef.current.delete(chave)
                    }}
                  >
                    <mesh position={[lado * 0.24, 0.16, 0]} rotation={[0, 0, -lado * 0.95]} geometry={geos.femur} castShadow={sombrasAtivas} raycast={semRaycast}>
                      <meshStandardMaterial color="#27272a" roughness={0.55} />
                    </mesh>
                    <mesh position={[lado * 0.56, -0.14, 0]} rotation={[0, 0, lado * 0.32]} geometry={geos.tibia} castShadow={sombrasAtivas} raycast={semRaycast}>
                      <meshStandardMaterial color="#3f1d2e" roughness={0.5} />
                    </mesh>
                  </group>
                )),
              )}
            </group>
          )}

          {u.papel === 'lobo_sombrio' && (
            <group position={[0, 0.44, 0]}>
              <mesh rotation={[Math.PI / 2, 0, 0]} geometry={geos.corpoLobo} castShadow={sombrasAtivas} raycast={ray}>
                <meshStandardMaterial color="#1e293b" roughness={0.72} envMapIntensity={fatorDeReflexo(0.1, 0.72)} />
              </mesh>
              {/* Cabeça/focinho pontudo + orelhas + olhos ciano HDR (5×) */}
              <mesh position={[0, 0.14, 0.52]} rotation={[Math.PI / 2, 0, 0]} geometry={geos.cabecaLobo} castShadow={sombrasAtivas} raycast={ray}>
                <meshStandardMaterial color="#334155" roughness={0.68} />
              </mesh>
              <mesh position={[-0.11, 0.30, 0.36]} rotation={[0.1, 0, 0.22]} geometry={geos.orelhaLobo} raycast={semRaycast}>
                <meshStandardMaterial color="#0f172a" roughness={0.75} />
              </mesh>
              <mesh position={[0.11, 0.30, 0.36]} rotation={[0.1, 0, -0.22]} geometry={geos.orelhaLobo} raycast={semRaycast}>
                <meshStandardMaterial color="#0f172a" roughness={0.75} />
              </mesh>
              <mesh position={[-0.08, 0.18, 0.62]} geometry={geos.olho} raycast={semRaycast}>
                <meshStandardMaterial color="#38bdf8" emissive="#38bdf8" emissiveIntensity={2.5} />
              </mesh>
              <mesh position={[0.08, 0.18, 0.62]} geometry={geos.olho} raycast={semRaycast}>
                <meshStandardMaterial color="#38bdf8" emissive="#38bdf8" emissiveIntensity={2.5} />
              </mesh>
              {/* 4 patas + cauda */}
              {([-0.15, 0.15] as const).map((px) =>
                ([-0.26, 0.26] as const).map((pz) => (
                  <mesh key={`lp-${px}-${pz}`} position={[px, -0.22, pz]} geometry={geos.pernaFera} castShadow={sombrasAtivas} raycast={semRaycast}>
                    <meshStandardMaterial color="#0f172a" roughness={0.78} />
                  </mesh>
                )),
              )}
              <mesh position={[0, 0.08, -0.56]} rotation={[-0.75, 0, 0]} geometry={geos.orelhaLobo} scale={[1.2, 2.2, 1.2]} raycast={semRaycast}>
                <meshStandardMaterial color="#475569" roughness={0.75} />
              </mesh>
            </group>
          )}

          {u.papel === 'urso_alfa' && (
            <group position={[0, 0.68, 0]}>
              <mesh scale={[1.15, 0.95, 1.38]} geometry={geos.corpoUrso} castShadow={sombrasAtivas} raycast={ray}>
                <meshStandardMaterial color="#292524" roughness={0.82} envMapIntensity={fatorDeReflexo(0.12, 0.82)} />
              </mesh>
              <mesh position={[0, 0.22, 0.68]} geometry={geos.cabecaUrso} castShadow={sombrasAtivas} raycast={ray}>
                <meshStandardMaterial color="#1c1917" roughness={0.75} />
              </mesh>
              <mesh position={[0, 0.14, 0.94]} rotation={[Math.PI / 2, 0, 0]} geometry={geos.focinhoUrso} raycast={semRaycast}>
                <meshStandardMaterial color="#44403c" roughness={0.7} />
              </mesh>
              <mesh position={[-0.12, 0.28, 0.92]} geometry={geos.olho} scale={[1.25, 1.25, 1.25]} raycast={semRaycast}>
                <meshStandardMaterial color="#f97316" emissive="#f97316" emissiveIntensity={2.6} />
              </mesh>
              <mesh position={[0.12, 0.28, 0.92]} geometry={geos.olho} scale={[1.25, 1.25, 1.25]} raycast={semRaycast}>
                <meshStandardMaterial color="#f97316" emissive="#f97316" emissiveIntensity={2.6} />
              </mesh>
              {([-0.34, 0.34] as const).map((px) =>
                ([-0.36, 0.36] as const).map((pz) => (
                  <mesh key={`up-${px}-${pz}`} position={[px, -0.40, pz]} scale={[1.9, 1.3, 1.9]} geometry={geos.pernaFera} castShadow={sombrasAtivas} raycast={semRaycast}>
                    <meshStandardMaterial color="#1c1917" roughness={0.85} />
                  </mesh>
                )),
              )}
            </group>
          )}
        </group>
      ))}
    </group>
  )
}
