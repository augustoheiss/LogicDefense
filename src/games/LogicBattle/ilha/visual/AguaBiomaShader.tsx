import { useFrame } from '@react-three/fiber'
import React, { useEffect, useMemo } from 'react'
import { Color, ShaderMaterial } from 'three'
import type { BiomaId, LagoaRasa } from '../biomaRecursos'
import type { PartidaState } from '../partidaSim'
import { semRaycast } from '../raycastCena'
import type { Rio } from '../relevo/aguaDoMundo'
import { BIOMA_VISUAL_CATALOG } from './biomaVisualCatalog'
import { FitaDoRio } from './FitaDoRio'
import type { SpecQualidadeGrafica } from './qualidadeGrafica'
import { paisagemNaturalVisivel } from './suporteFundacao'
import type { PacoteTexturasBioma } from './texturasPbrProcedural'

export interface AguaBiomaShaderProps {
  readonly state: PartidaState
  readonly bioma: BiomaId
  readonly lagoas: readonly LagoaRasa[]
  readonly texturas: PacoteTexturasBioma | null
  readonly spec: SpecQualidadeGrafica
  /** Os RIOS que tocam o quadrado (F2, 26/11/2026): OPCIONAL, e sem ele o desenho é o de hoje (I1). Só chega com a chave `PARTIDA.relevo.agua` ligada E o relevo desenhado (a guarda mora em `CenaBiomaVisual`). */
  readonly rios?: readonly Rio[]
  /** O quadrado dos rios (as coordenadas da fita são LOCAIS a ele). */
  readonly quadrado?: { readonly i: number; readonly j: number }
  /** As uniforms da névoa pintada: a MESMA ref que o terreno lê (nenhuma cópia). */
  readonly nevoaUniforms?: React.MutableRefObject<Record<string, { value: unknown }> | null>
}

export const AguaBiomaShader: React.FC<AguaBiomaShaderProps> = ({
  state,
  bioma,
  lagoas,
  texturas,
  spec,
  rios,
  quadrado,
  nevoaUniforms,
}) => {
  const cat = BIOMA_VISUAL_CATALOG[bioma]

  const waterShader = useMemo(() => {
    return new ShaderMaterial({
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uRasa: { value: new Color(cat.aguaCorRasa) },
        uFunda: { value: new Color(cat.aguaCorFunda) },
        uEspuma: { value: new Color(cat.aguaEspumaCor) },
        uCongelada: { value: cat.aguaCongelada ? 1.0 : 0.0 },
        uEmissiva: { value: cat.aguaEmissiva ? 1.0 : 0.0 },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uRasa;
        uniform vec3 uFunda;
        uniform vec3 uEspuma;
        uniform float uCongelada;
        uniform float uEmissiva;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          float onda1 = sin(p.x * 11.0 + uTime * 2.1 + p.y * 5.0) * 0.5 + 0.5;
          float onda2 = cos(p.y * 13.0 - uTime * 1.7 + p.x * 4.0) * 0.5 + 0.5;
          float onda3 = sin((p.x - p.y) * 18.0 + uTime * 2.9) * 0.5 + 0.5;
          float ond = onda1 * 0.45 + onda2 * 0.35 + onda3 * 0.2;
          // Profundidade radial com absorção estilo Beer-Lambert simplificado
          float prof = clamp(1.0 - r * 0.92, 0.0, 1.0);
          vec3 cor = mix(uRasa, uFunda, smoothstep(0.05, 0.85, prof) + (ond - 0.5) * 0.12);
          // Espuma animada na margem
          float borda = smoothstep(0.74, 0.98, r + (ond - 0.5) * 0.09);
          cor = mix(cor, uEspuma, borda * (uCongelada > 0.5 ? 0.68 : 0.56));
          // Reflexo Fresnel + brilho especular de Sol/Lua na água
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          vec3 normOnda = normalize(vec3((onda1 - 0.5) * 0.14, 1.0, (onda2 - 0.5) * 0.14));
          float fresnel = pow(1.0 - max(dot(normOnda, viewDir), 0.0), 3.0);
          if (uCongelada > 0.5) {
            float brilhoGelo = smoothstep(0.62, 0.95, onda1 * onda2);
            cor += vec3(0.28, 0.40, 0.52) * (brilhoGelo + fresnel * 0.45);
          } else if (uEmissiva > 0.5) {
            cor += uEspuma * (0.28 + 0.28 * ond);
          } else {
            float glitter = pow(smoothstep(0.68, 0.99, ond), 3.0);
            cor += vec3(0.32, 0.42, 0.52) * fresnel * 0.55 + vec3(0.55, 0.62, 0.72) * glitter * 0.42;
          }
          float alpha = uCongelada > 0.5 ? 0.9 : (uEmissiva > 0.5 ? 0.94 : mix(0.68, 0.88, prof + fresnel * 0.3));
          gl_FragColor = vec4(cor, alpha);
        }
      `,
    })
  }, [])

  useEffect(() => {
    waterShader.uniforms.uRasa.value.set(cat.aguaCorRasa)
    waterShader.uniforms.uFunda.value.set(cat.aguaCorFunda)
    waterShader.uniforms.uEspuma.value.set(cat.aguaEspumaCor)
    waterShader.uniforms.uCongelada.value = cat.aguaCongelada ? 1.0 : 0.0
    waterShader.uniforms.uEmissiva.value = cat.aguaEmissiva ? 1.0 : 0.0
  }, [waterShader, cat.aguaCorRasa, cat.aguaCorFunda, cat.aguaEspumaCor, cat.aguaCongelada, cat.aguaEmissiva])

  useEffect(() => {
    return () => {
      waterShader.dispose()
    }
  }, [waterShader])

  useFrame((_, dt) => {
    if (!spec.aguaAnimada) return
    waterShader.uniforms.uTime.value += Math.min(dt, 0.05)
  })

  const matKey = texturas ? `pbr-${texturas.bioma}-${texturas.resolucao}` : `solid-${bioma}`

  return (
    <group name="agua-bioma">
      {lagoas.map((lagoa, idx) => {
        const visivel = paisagemNaturalVisivel(state, lagoa.x, lagoa.z)
        if (!visivel) return null
        return (
          <group key={`lagoa-vis-${idx}`} position={[lagoa.x, -0.41, lagoa.z]}>
            <mesh
              rotation={[-Math.PI / 2, 0, 0]}
              scale={[lagoa.rx + 0.65, lagoa.rz + 0.65, 1]}
              receiveShadow={spec.sombrasAtivas}
              raycast={semRaycast}
            >
              <circleGeometry args={[1, 28]} />
              <meshStandardMaterial
                key={`margem-${idx}-${matKey}`}
                color={texturas ? '#ffffff' : cat.margemCorBase}
                map={texturas?.margem.map ?? null}
                normalMap={texturas?.margem.normalMap ?? null}
                roughness={0.92}
              />
            </mesh>
            {spec.aguaAnimada ? (
              <mesh
                position={[0, 0.035, 0]}
                rotation={[-Math.PI / 2, 0, 0]}
                scale={[lagoa.rx, lagoa.rz, 1]}
                raycast={semRaycast}
                material={waterShader}
              >
                <circleGeometry args={[1, 28]} />
              </mesh>
            ) : (
              <mesh
                position={[0, 0.035, 0]}
                rotation={[-Math.PI / 2, 0, 0]}
                scale={[lagoa.rx, lagoa.rz, 1]}
                raycast={semRaycast}
              >
                <circleGeometry args={[1, 20]} />
                <meshStandardMaterial
                  color={cat.aguaCorRasa}
                  transparent
                  opacity={0.78}
                  roughness={0.22}
                  metalness={0.15}
                />
              </mesh>
            )}
          </group>
        )
      })}
      {rios?.map((rio) => (quadrado ? <FitaDoRio key={rio.id} rio={rio} i={quadrado.i} j={quadrado.j} bioma={bioma} spec={spec} nevoaUniforms={nevoaUniforms} /> : null))}
    </group>
  )
}
