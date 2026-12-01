import {
  BufferGeometry,
  CapsuleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  LatheGeometry,
  type MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  Vector2,
  type WebGLProgramParametersWithUniforms,
} from 'three'

/**
 * Fábrica pura de geometrias 3D estilizadas (estilo Battlefield Heroes / AoE IV) e shader
 * de Fresnel Rim Light para acabar com o visual "caixa empilhada" mantendo 60 FPS no navegador.
 *
 * Todas as dimensões verticais respeitam a calibração de `TropasCena.tsx` e `hitboxesAnatomicas.ts`:
 * pés em y = 0, pernas 0..0.34, torso/couraça 0.32..0.78, cabeça em 0.90, elmo em 1.02.
 */

export interface PacoteGeosPersonagem {
  readonly perna: BufferGeometry
  readonly braco: BufferGeometry
  readonly torso: BufferGeometry
  readonly cabeca: BufferGeometry
  readonly elmo: BufferGeometry
  readonly ombreira: BufferGeometry
  readonly escudoCurvo: BufferGeometry
  readonly espada: BufferGeometry
  readonly capa: BufferGeometry
  readonly dragaoCorpo: BufferGeometry
  readonly dragaoFocinho: BufferGeometry
  readonly dragaoSegmento: BufferGeometry
  readonly dragaoAsa: BufferGeometry
  readonly dragaoChifre: BufferGeometry
}

/** Couraça estilizada (ombros largos, cintura atlética, peitoral curvo via LatheGeometry). */
export function criarGeometriaTorsoEstilizado(): BufferGeometry {
  const pontos = [
    new Vector2(0.0, -0.25),
    new Vector2(0.16, -0.24),
    new Vector2(0.18, -0.14), // cinto
    new Vector2(0.16, -0.05), // cintura
    new Vector2(0.24, 0.14), // peito largo heroico
    new Vector2(0.23, 0.22), // linha dos ombros
    new Vector2(0.11, 0.26), // colarinho
    new Vector2(0.0, 0.27),
  ]
  const geo = new LatheGeometry(pontos, 10)
  // Levemente mais estreito em profundidade Z para silhueta anatômica
  geo.scale(1.06, 1.0, 0.78)
  geo.computeVertexNormals()
  return geo
}

/** Elmo abobadado estilizado com aba frontal e crista suave. */
export function criarGeometriaElmoEstilizado(): BufferGeometry {
  const pontos = [
    new Vector2(0.20, -0.08),
    new Vector2(0.22, -0.02), // aba
    new Vector2(0.20, 0.06),
    new Vector2(0.16, 0.14),
    new Vector2(0.08, 0.19),
    new Vector2(0.0, 0.21),
  ]
  const geo = new LatheGeometry(pontos, 10)
  geo.computeVertexNormals()
  return geo
}

/** Escudo curvo estilo cavaleiro/torre (seção cilíndrica fechada, muito superior a um cubo plano). */
export function criarGeometriaEscudoCurvo(): BufferGeometry {
  const geo = new CylinderGeometry(0.24, 0.18, 0.50, 8, 1, false, -Math.PI * 0.36, Math.PI * 0.72)
  geo.rotateY(Math.PI / 2)
  geo.computeVertexNormals()
  return geo
}

/** Corpo orgânico fusiforme do Dragão (em vez de um tijolo retangular). */
export function criarGeometriaDragaoCorpo(): BufferGeometry {
  const pontos = [
    new Vector2(0.0, -0.78),
    new Vector2(0.28, -0.62),
    new Vector2(0.52, -0.20),
    new Vector2(0.58, 0.18),
    new Vector2(0.42, 0.55),
    new Vector2(0.22, 0.78),
    new Vector2(0.0, 0.84),
  ]
  const geo = new LatheGeometry(pontos, 10)
  geo.rotateX(Math.PI / 2)
  geo.scale(1.0, 0.78, 1.0)
  geo.computeVertexNormals()
  return geo
}

/** Cabeça/focinho esculpido do Dragão. */
export function criarGeometriaDragaoFocinho(): BufferGeometry {
  const pontos = [
    new Vector2(0.0, -0.34),
    new Vector2(0.28, -0.26),
    new Vector2(0.32, 0.02),
    new Vector2(0.22, 0.32),
    new Vector2(0.12, 0.44),
    new Vector2(0.0, 0.46),
  ]
  const geo = new LatheGeometry(pontos, 8)
  geo.rotateX(Math.PI / 2)
  geo.scale(1.0, 0.76, 1.0)
  geo.computeVertexNormals()
  return geo
}

/** Segmento escamado arredondado da cauda do Dragão (substitui os cubos roxos flutuantes). */
export function criarGeometriaDragaoSegmento(): BufferGeometry {
  const geo = new SphereGeometry(0.48, 10, 8)
  geo.scale(0.95, 0.78, 1.18)
  geo.computeVertexNormals()
  return geo
}

/** Cria um pacote completo de geometrias esculpidas para compartilhamento em `useMemo`. */
export function criarPacoteGeosPersonagem(): PacoteGeosPersonagem {
  const perna = new CapsuleGeometry(0.082, 0.16, 4, 8)
  const braco = new CapsuleGeometry(0.064, 0.22, 4, 8)
  const torso = criarGeometriaTorsoEstilizado()
  const cabeca = new SphereGeometry(0.175, 12, 10)
  cabeca.scale(0.96, 1.04, 0.98)
  const elmo = criarGeometriaElmoEstilizado()
  const ombreira = new SphereGeometry(0.125, 8, 6)
  ombreira.scale(1.15, 0.78, 1.0)
  const escudoCurvo = criarGeometriaEscudoCurvo()
  const espada = new ConeGeometry(0.055, 0.74, 4)
  const capa = new PlaneGeometry(0.54, 0.74, 3, 5)
  const dragaoCorpo = criarGeometriaDragaoCorpo()
  const dragaoFocinho = criarGeometriaDragaoFocinho()
  const dragaoSegmento = criarGeometriaDragaoSegmento()
  const dragaoAsa = new ConeGeometry(0.58, 1.35, 3)
  dragaoAsa.rotateZ(Math.PI / 2)
  dragaoAsa.scale(1.0, 0.14, 1.15)
  const dragaoChifre = new ConeGeometry(0.065, 0.34, 6)

  return {
    perna,
    braco,
    torso,
    cabeca,
    elmo,
    ombreira,
    escudoCurvo,
    espada,
    capa,
    dragaoCorpo,
    dragaoFocinho,
    dragaoSegmento,
    dragaoAsa,
    dragaoChifre,
  }
}

export function descartarPacoteGeosPersonagem(p: PacoteGeosPersonagem): void {
  Object.values(p).forEach((g) => g.dispose())
}

/**
 * Injeta Fresnel Rim Light estilizado (segredo visual de Battlefield Heroes / TF2 / Fortnite)
 * para recortar nitidamente a silhueta de heróis, tropas e monstros sob sol, névoa ou luar noturno.
 */
export function injetarRimLightEstilizado(
  material: MeshStandardMaterial,
  corHex: string,
  intensidade = 0.42,
): void {
  const corRim = new Color(corHex)
  material.customProgramCacheKey = () => `rim-estilizado-${corHex}-${intensidade.toFixed(2)}`
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uRimCor = { value: corRim }
    shader.uniforms.uRimForca = { value: intensidade }
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uRimCor;
        uniform float uRimForca;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `vec3 rimViewDir = normalize(vViewPosition);
        float rimNdotV = clamp(1.0 - max(dot(normalize(normal), rimViewDir), 0.0), 0.0, 1.0);
        gl_FragColor.rgb += uRimCor * pow(rimNdotV, 2.6) * uRimForca;
        #include <dithering_fragment>`,
      )
  }
}
