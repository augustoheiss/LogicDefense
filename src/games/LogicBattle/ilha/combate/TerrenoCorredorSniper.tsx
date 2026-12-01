import React, { useEffect, useMemo } from 'react'
import { BufferGeometry, Float32BufferAttribute, MeshStandardMaterial, Uint32BufferAttribute } from 'three'
import { biomaDoQuadrado, corDoChaoBioma } from '../biomaRecursos'
import { PARTIDA } from '../partidaPolicies'
import { semRaycast } from '../raycastCena'
import { alturaDeBaseDoMundo } from '../relevo/geradorRelevo'
import { fatorDeReflexo } from '../visual/ceuEIbl'
import type { QualidadeEfetiva } from '../visual/qualidadeGrafica'
import { Y_SOLO_VISUAL } from '../visual/suporteFundacao'
import { type AlvoCorredorSniper, LADO_QUADRADO, MEIA_QUADRADO } from './corredorSniper'

const MAX_CACHE_MALHAS_SNIPER = 8
const cacheMalhasSniper = new Map<string, BufferGeometry>()

function obterMalhaCoarseLru(i: number, j: number, passo: number): BufferGeometry {
  const chave = `${i},${j}:${passo}`
  const existente = cacheMalhasSniper.get(chave)
  if (existente) {
    // Atualiza ordem LRU
    cacheMalhasSniper.delete(chave)
    cacheMalhasSniper.set(chave, existente)
    return existente
  }
  const nova = construirMalhaCoarse(i, j, passo)
  cacheMalhasSniper.set(chave, nova)
  if (cacheMalhasSniper.size > MAX_CACHE_MALHAS_SNIPER) {
    const maisAntiga = cacheMalhasSniper.keys().next().value
    if (maisAntiga !== undefined) {
      cacheMalhasSniper.get(maisAntiga)?.dispose()
      cacheMalhasSniper.delete(maisAntiga)
    }
  }
  return nova
}

export interface TerrenoCorredorSniperProps {
  readonly ativo: boolean
  readonly cenaI: number
  readonly cenaJ: number
  readonly quadrados: readonly AlvoCorredorSniper[]
  readonly qualidade: QualidadeEfetiva
}

function construirMalhaCoarse(i: number, j: number, passo: number): BufferGeometry {
  const n = Math.round(LADO_QUADRADO / passo)
  const vertsPorLado = n + 1
  const posicoes = new Float32Array(vertsPorLado * vertsPorLado * 3)
  const indices: number[] = []

  let p = 0
  for (let iz = 0; iz <= n; iz += 1) {
    const zLocal = -MEIA_QUADRADO + iz * passo
    const zGlobal = j * LADO_QUADRADO + zLocal
    for (let ix = 0; ix <= n; ix += 1) {
      const xLocal = -MEIA_QUADRADO + ix * passo
      const xGlobal = i * LADO_QUADRADO + xLocal
      posicoes[p] = xLocal
      posicoes[p + 1] = alturaDeBaseDoMundo(xGlobal, zGlobal)
      posicoes[p + 2] = zLocal
      p += 3
    }
  }

  for (let iz = 0; iz < n; iz += 1) {
    for (let ix = 0; ix < n; ix += 1) {
      const a = iz * vertsPorLado + ix
      const b = a + 1
      const c = a + vertsPorLado
      const d = c + 1
      indices.push(a, c, b, b, c, d)
    }
  }

  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(posicoes, 3))
  geo.setIndex(new Uint32BufferAttribute(indices, 1))
  geo.computeVertexNormals()
  return geo
}

const MalhaQuadradoRemoto: React.FC<{
  readonly i: number
  readonly j: number
  readonly offsetX: number
  readonly offsetZ: number
  readonly passo: number
}> = ({ i, j, offsetX, offsetZ, passo }) => {
  const geo = useMemo(() => obterMalhaCoarseLru(i, j, passo), [i, j, passo])
  const mat = useMemo(() => {
    const bioma = biomaDoQuadrado(i, j)
    return new MeshStandardMaterial({
      color: corDoChaoBioma(bioma),
      roughness: 0.94,
      metalness: 0.02,
      envMapIntensity: fatorDeReflexo(0.02, 0.94),
    })
  }, [i, j])

  useEffect(() => () => mat.dispose(), [mat])

  return (
    <mesh
      name={`terreno-sniper-${i}-${j}`}
      geometry={geo}
      material={mat}
      position={[offsetX, Y_SOLO_VISUAL, offsetZ]}
      raycast={semRaycast}
    />
  )
}

/**
 * Renderiza o terreno contínuo dos 2..5 minimapas dentro do cone óptico da Sniper (até 2 minimapas
 * de distância, ~280–336 m) usando `alturaDeBaseDoMundo(X, Z)` com passo coarse (4 m / 8 m no Leve).
 */
export const TerrenoCorredorSniper: React.FC<TerrenoCorredorSniperProps> = ({
  ativo,
  cenaI,
  cenaJ,
  quadrados,
  qualidade,
}) => {
  if (!PARTIDA.combate.sniperInterMapa || !ativo || quadrados.length === 0) return null
  const passo = qualidade === 'leve' ? 8 : 4
  return (
    <group name="terreno-corredor-sniper-c4">
      {quadrados.map((q) => (
        <MalhaQuadradoRemoto
          key={`${q.i},${q.j}`}
          i={q.i}
          j={q.j}
          offsetX={(q.i - cenaI) * LADO_QUADRADO}
          offsetZ={(q.j - cenaJ) * LADO_QUADRADO}
          passo={passo}
        />
      ))}
    </group>
  )
}
