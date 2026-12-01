import { DIMENSOES_OBRA, OBRA_CENTRO_Y, PARTIDA, type Papel, type PecaId } from '../partidaPolicies'
import { alturaEm, type CampoRelevo } from '../relevo/campoRelevo'
import { raioContraTerreno } from '../relevo/raioTerreno'
import { perfilVisualDaUnidade } from '../visual/perfilUnidadeVisual'
import { Y_SOLO_VISUAL } from '../visual/suporteFundacao'
import type { Ponto3D } from './eventosCombate'
import type { ZonaImpacto } from './catalogoArmas'

/**
 * Hitboxes anatômicas unificadas com o relevo e o desenho real de `TropasCena.tsx`.
 * Módulo 100% PURO (sem `three` ou React).
 *
 * Achado crítico resolvido:
 * Em `TropasCena.tsx`, os pés da tropa ficam em `baseY = Y_SOLO_VISUAL (-0.45) + desnivelDoAtor`,
 * torso em `baseY + 0.50 * sy`, cabeça em `baseY + 0.90 * sy` e elmo em `baseY + 1.02 * sy`.
 * Este módulo deriva TODAS as esferas e cilindros de colisão dessa mesma geometria para que
 * mirar na cabeça sobre morros, vales ou 2 minimapas longe acerte exatamente no pixel renderizado.
 */

export interface Raio3D {
  readonly origem: Ponto3D
  readonly direcao: Ponto3D
}

export interface AlvoUnidadeHitbox {
  readonly id: number
  readonly lado: 'aliado' | 'inimigo'
  readonly papel: Papel
  readonly x: number
  readonly z: number
  readonly hp: number
  readonly yaw?: number
  readonly segmentos?: readonly number[]
  readonly pontosCorpo?: readonly { readonly x: number; readonly z: number }[]
}

export interface AlvoObraHitbox {
  readonly id: number
  readonly lado: 'nosso' | 'inimigo'
  readonly tipo: PecaId
  readonly x: number
  readonly z: number
  readonly hp: number
}

export interface ResultadoImpactoAnatomico {
  readonly zona: ZonaImpacto
  readonly distT: number
  readonly pontoImpacto: Ponto3D
}

/**
 * Altura base (pés no solo visual) de um ator no espaço 3D do mundo.
 * No subsolo (`yLocal < -0.9`), o relevo é ignorado (mesma regra de `desnivelDoAtor`).
 */
export function alturaBaseAtorNoMundo(
  campo: CampoRelevo | undefined,
  x: number,
  z: number,
  yLocal = 0,
): number {
  const desnivel = campo && yLocal >= -0.9 ? alturaEm(campo, x, z) : 0
  return Y_SOLO_VISUAL + yLocal + desnivel
}

/**
 * Altura do olho/cano do ator no espaço 3D do mundo (coerente com `posicaoDaCamera1p` em `alturaDoAtor.ts`).
 */
export function alturaOlhoAtorNoMundo(
  campo: CampoRelevo | undefined,
  x: number,
  z: number,
  yLocal = 0,
): number {
  const desnivel = campo && yLocal >= -0.9 ? alturaEm(campo, x, z) : 0
  return PARTIDA.eyeY + yLocal + desnivel
}

export function normalizarVetor3(v: Ponto3D): Ponto3D | null {
  const mag = Math.hypot(v.x, v.y, v.z)
  if (!Number.isFinite(mag) || mag < 1e-8) return null
  return { x: v.x / mag, y: v.y / mag, z: v.z / mag }
}

/**
 * Interseção raio-esfera. Retorna a menor distância `t >= 0`, ou `Infinity` se não acerta.
 */
export function intersecarRaioEsfera(raio: Raio3D, centro: Ponto3D, raioEsfera: number): number {
  const ox = raio.origem.x - centro.x
  const oy = raio.origem.y - centro.y
  const oz = raio.origem.z - centro.z
  const b = ox * raio.direcao.x + oy * raio.direcao.y + oz * raio.direcao.z
  const c = ox * ox + oy * oy + oz * oz - raioEsfera * raioEsfera
  if (c <= 0) return 0
  const disc = b * b - c
  if (disc < 0) return Number.POSITIVE_INFINITY
  const t = -b - Math.sqrt(disc)
  return t >= 0 ? t : Number.POSITIVE_INFINITY
}

/**
 * Interseção raio-cilindro vertical finito (`yMin..yMax`, raio `r` em XZ).
 */
export function intersecarRaioCilindroY(
  raio: Raio3D,
  cx: number,
  cz: number,
  yMin: number,
  yMax: number,
  r: number,
): number {
  const ox = raio.origem.x - cx
  const oz = raio.origem.z - cz
  const dx = raio.direcao.x
  const dy = raio.direcao.y
  const dz = raio.direcao.z

  let melhor = Number.POSITIVE_INFINITY

  // Parede lateral
  const a = dx * dx + dz * dz
  const b = ox * dx + oz * dz
  const c = ox * ox + oz * oz - r * r
  if (a > 1e-8) {
    const disc = b * b - a * c
    if (disc >= 0) {
      const raiz = Math.sqrt(disc)
      for (const t of [(-b - raiz) / a, (-b + raiz) / a]) {
        if (t < 0) continue
        const y = raio.origem.y + dy * t
        if (y >= yMin && y <= yMax && t < melhor) {
          melhor = t
        }
      }
    }
  } else if (c <= 0 && raio.origem.y >= yMin && raio.origem.y <= yMax) {
    return 0
  }

  // Tampas superior e inferior
  if (Math.abs(dy) > 1e-8) {
    for (const yCap of [yMin, yMax]) {
      const t = (yCap - raio.origem.y) / dy
      if (t < 0 || t >= melhor) continue
      const hx = ox + dx * t
      const hz = oz + dz * t
      if (hx * hx + hz * hz <= r * r) {
        melhor = t
      }
    }
  }

  return melhor
}

/**
 * Interseção raio-AABB (caixas de obras), retornando entrada `t` e coordenada Y do impacto.
 */
export function intersecarRaioCaixa(
  raio: Raio3D,
  cx: number,
  cy: number,
  cz: number,
  hx: number,
  hy: number,
  hz: number,
): number {
  const orig = [raio.origem.x, raio.origem.y, raio.origem.z]
  const dir = [raio.direcao.x, raio.direcao.y, raio.direcao.z]
  const min = [cx - hx, cy - hy, cz - hz]
  const max = [cx + hx, cy + hy, cz + hz]
  let tMin = 0
  let tMax = Number.POSITIVE_INFINITY
  for (let i = 0; i < 3; i += 1) {
    if (Math.abs(dir[i]) < 1e-8) {
      if (orig[i] < min[i] || orig[i] > max[i]) return Number.POSITIVE_INFINITY
      continue
    }
    const t1 = (min[i] - orig[i]) / dir[i]
    const t2 = (max[i] - orig[i]) / dir[i]
    tMin = Math.max(tMin, Math.min(t1, t2))
    tMax = Math.min(tMax, Math.max(t1, t2))
    if (tMin > tMax) return Number.POSITIVE_INFINITY
  }
  return tMin
}

/**
 * Avalia qual zona anatômica de uma unidade inimiga foi atingida pelo raio 3D.
 * Considera escala real do arquétipo (`perfilVisualDaUnidade`), altura do terreno local
 * (ou altura global passada em `alturaSoloOverride` para alvos em minimapas distantes)
 * e tie-breaker justo para a Cabeça quando o tiro vem de cima.
 */
export function avaliarImpactoAnatomicoUnidade(
  raio: Raio3D,
  alvo: AlvoUnidadeHitbox,
  campo: CampoRelevo | undefined,
  alcanceMax: number,
  alturaSoloOverride?: number,
): ResultadoImpactoAnatomico | null {
  if (alvo.hp <= 0) return null
  const perfil = perfilVisualDaUnidade(alvo.lado, alvo.papel, false)
  const [sx, sy, sz] = perfil.escala
  const baseY = alturaSoloOverride !== undefined
    ? Y_SOLO_VISUAL + alturaSoloOverride
    : alturaBaseAtorNoMundo(campo, alvo.x, alvo.z, 0)

  const pontoEm = (t: number): Ponto3D => ({
    x: raio.origem.x + raio.direcao.x * t,
    y: raio.origem.y + raio.direcao.y * t,
    z: raio.origem.z + raio.direcao.z * t,
  })

  if (alvo.papel === 'dragao') {
    const yaw = alvo.yaw ?? 0
    const focinhoX = alvo.x + Math.sin(yaw) * 0.92 * sz
    const focinhoZ = alvo.z + Math.cos(yaw) * 0.92 * sz
    const focinhoY = baseY + 0.86 * sy
    const tOlhos = intersecarRaioEsfera(raio, { x: focinhoX, y: focinhoY, z: focinhoZ }, 0.48 * Math.max(sx, sz))

    let tCorpo = intersecarRaioEsfera(raio, { x: alvo.x, y: baseY + 0.72 * sy, z: alvo.z }, 0.78 * Math.max(sx, sz))
    if (alvo.pontosCorpo && alvo.pontosCorpo.length > 1) {
      for (let i = 1; i < alvo.pontosCorpo.length; i += 1) {
        const seg = alvo.pontosCorpo[i]
        const segY = alturaSoloOverride !== undefined
          ? Y_SOLO_VISUAL + alturaSoloOverride + 0.65
          : alturaBaseAtorNoMundo(campo, seg.x, seg.z, 0) + 0.65
        const tSeg = intersecarRaioEsfera(raio, { x: seg.x, y: segY, z: seg.z }, 0.62)
        if (tSeg < tCorpo) tCorpo = tSeg
      }
    }

    if (tOlhos <= alcanceMax && tOlhos <= tCorpo + 0.2) {
      return { zona: 'cabeca', distT: tOlhos, pontoImpacto: pontoEm(tOlhos) }
    }
    if (tCorpo <= alcanceMax) {
      return { zona: 'torso', distT: tCorpo, pontoImpacto: pontoEm(tCorpo) }
    }
    return null
  }

  // Fauna noturna selvagem (V4): olhos/cabeça HDR = 'cabeca' (5×), corpo = 'torso'
  if (alvo.papel === 'aranha_gigante') {
    const yaw = alvo.yaw ?? 0
    const fx = Math.sin(yaw)
    const fz = Math.cos(yaw)
    const tOlhos = intersecarRaioEsfera(
      raio,
      { x: alvo.x + fx * 0.48, y: baseY + 0.5, z: alvo.z + fz * 0.48 },
      0.32,
    )
    const tCorpo = intersecarRaioEsfera(
      raio,
      { x: alvo.x - fx * 0.3, y: baseY + 0.48, z: alvo.z - fz * 0.3 },
      0.6,
    )
    if (tOlhos <= alcanceMax && tOlhos <= tCorpo + 0.2) {
      return { zona: 'cabeca', distT: tOlhos, pontoImpacto: pontoEm(tOlhos) }
    }
    if (tCorpo <= alcanceMax) {
      return { zona: 'torso', distT: tCorpo, pontoImpacto: pontoEm(tCorpo) }
    }
    return null
  }

  if (alvo.papel === 'lobo_sombrio') {
    const yaw = alvo.yaw ?? 0
    const fx = Math.sin(yaw)
    const fz = Math.cos(yaw)
    const tCabeca = intersecarRaioEsfera(
      raio,
      { x: alvo.x + fx * 0.52, y: baseY + 0.58, z: alvo.z + fz * 0.52 },
      0.29,
    )
    const tCorpo = intersecarRaioEsfera(
      raio,
      { x: alvo.x, y: baseY + 0.44, z: alvo.z },
      0.5,
    )
    if (tCabeca <= alcanceMax && tCabeca <= tCorpo + 0.18) {
      return { zona: 'cabeca', distT: tCabeca, pontoImpacto: pontoEm(tCabeca) }
    }
    if (tCorpo <= alcanceMax) {
      return { zona: 'torso', distT: tCorpo, pontoImpacto: pontoEm(tCorpo) }
    }
    return null
  }

  if (alvo.papel === 'urso_alfa') {
    const yaw = alvo.yaw ?? 0
    const fx = Math.sin(yaw)
    const fz = Math.cos(yaw)
    const tCabeca = intersecarRaioEsfera(
      raio,
      { x: alvo.x + fx * 0.72, y: baseY + 0.9, z: alvo.z + fz * 0.72 },
      0.38,
    )
    const tCorpo = intersecarRaioEsfera(
      raio,
      { x: alvo.x, y: baseY + 0.68, z: alvo.z },
      0.74,
    )
    if (tCabeca <= alcanceMax && tCabeca <= tCorpo + 0.2) {
      return { zona: 'cabeca', distT: tCabeca, pontoImpacto: pontoEm(tCabeca) }
    }
    if (tCorpo <= alcanceMax) {
      return { zona: 'torso', distT: tCorpo, pontoImpacto: pontoEm(tCorpo) }
    }
    return null
  }

  // Unidades humanoides: Cabeça/Elmo (esfera), Torso (cilindro), Botas/Pernas (cilindro)
  const raioXZ = Math.max(sx, sz)
  const centroCabeca: Ponto3D = { x: alvo.x, y: baseY + 0.95 * sy, z: alvo.z }
  const raioCabeca = 0.27 * raioXZ
  const tCabeca = intersecarRaioEsfera(raio, centroCabeca, raioCabeca)

  const tTorso = intersecarRaioCilindroY(
    raio,
    alvo.x,
    alvo.z,
    baseY + 0.28 * sy,
    baseY + 0.79 * sy,
    0.37 * raioXZ,
  )

  const tPernas = intersecarRaioCilindroY(
    raio,
    alvo.x,
    alvo.z,
    baseY,
    baseY + 0.28 * sy,
    0.31 * raioXZ,
  )

  // Tie-breaker de precisão: se o raio acerta a cabeça com diferença <= 0.18 m do torso (tiro de cima ou ângulo rasante), cabeça vence
  let melhorT = Number.POSITIVE_INFINITY
  let zona: ZonaImpacto | null = null

  if (tCabeca <= alcanceMax) {
    melhorT = tCabeca
    zona = 'cabeca'
  }
  if (tTorso <= alcanceMax && tTorso + 0.18 < melhorT) {
    melhorT = tTorso
    zona = 'torso'
  }
  if (tPernas <= alcanceMax && tPernas + 0.1 < melhorT) {
    melhorT = tPernas
    zona = 'perna'
  }

  if (zona === null || !Number.isFinite(melhorT)) return null

  const impacto = pontoEm(melhorT)
  // Escudo frontal do Sitiante: reduz dano no torso se o tiro veio pelo quadrante frontal esquerdo do escudo
  if (zona === 'torso' && alvo.papel === 'sitiante') {
    const yaw = alvo.yaw ?? 0
    const fx = Math.sin(yaw)
    const fz = Math.cos(yaw)
    const vImpactoX = impacto.x - alvo.x
    const vImpactoZ = impacto.z - alvo.z
    const dotFrente = vImpactoX * fx + vImpactoZ * fz
    if (dotFrente > 0.08 * raioXZ) {
      return { zona: 'escudo', distT: melhorT, pontoImpacto: impacto }
    }
  }

  return { zona, distT: melhorT, pontoImpacto: impacto }
}

/**
 * Avalia interseção 3D contra obra inimiga; o quarto superior (cristal/topo de torre ou núcleo) conta como `obra_critico` (2×).
 */
export function avaliarImpactoAnatomicoObra(
  raio: Raio3D,
  obra: AlvoObraHitbox,
  campo: CampoRelevo | undefined,
  alcanceMax: number,
  alturaSoloOverride?: number,
): ResultadoImpactoAnatomico | null {
  if (obra.hp <= 0) return null
  const dim = DIMENSOES_OBRA[obra.tipo]
  const desnivel = alturaSoloOverride !== undefined ? alturaSoloOverride : campo ? alturaEm(campo, obra.x, obra.z) : 0
  const cy = OBRA_CENTRO_Y + desnivel
  const hy = dim[1] / 2
  const t = intersecarRaioCaixa(raio, obra.x, cy, obra.z, dim[0] / 2, hy, dim[2] / 2)
  if (!Number.isFinite(t) || t > alcanceMax) return null
  const pontoImpacto: Ponto3D = {
    x: raio.origem.x + raio.direcao.x * t,
    y: raio.origem.y + raio.direcao.y * t,
    z: raio.origem.z + raio.direcao.z * t,
  }
  const topoInicio = cy + hy * 0.45
  const temPontoCritico = obra.tipo === 'torre' || obra.tipo === 'nucleo'
  const zona: ZonaImpacto = temPontoCritico && pontoImpacto.y >= topoInicio ? 'obra_critico' : 'obra'
  return { zona, distT: t, pontoImpacto }
}

export interface ConvergenciaMiraResultado {
  readonly pontoAlvo: Ponto3D
  readonly raioBalistico: Raio3D
  readonly zonaPrevista: ZonaImpacto | null
}

/**
 * Dual-Space Ray Convergence para 3ª pessoa (e 1ª pessoa com câmera real):
 * 1) Traça o raio a partir da câmera (`raioCamera`) para descobrir o ponto 3D sob a retícula (`P_aim`).
 * 2) Constrói o raio balístico saindo do cano/olho do ator em direção a `P_aim`, eliminando a paralaxe
 *    lateral de até 0,8 m do ombro da câmera de 3ª pessoa (`alturaDoAtor.ts`).
 */
export function resolverConvergenciaMira(
  raioCamera: Raio3D,
  origemCano: Ponto3D,
  alcanceMax: number,
  unidadesInimigas: readonly AlvoUnidadeHitbox[],
  obrasInimigas: readonly AlvoObraHitbox[],
  campo: CampoRelevo | undefined,
): ConvergenciaMiraResultado {
  const dirCam = normalizarVetor3(raioCamera.direcao) ?? { x: 0, y: 0, z: 1 }
  const camNorm: Raio3D = { origem: raioCamera.origem, direcao: dirCam }

  let melhorT = alcanceMax
  let zonaPrevista: ZonaImpacto | null = null

  // 1. Checa o terreno primeiro para limitar o horizonte do raio da câmera
  const chao = raioContraTerreno(campo, camNorm, Y_SOLO_VISUAL, alcanceMax)
  if (chao && chao.t > 0.5 && chao.t < melhorT) {
    melhorT = chao.t
  }

  // 2. Checa unidades inimigas ao longo do raio da câmera
  for (const u of unidadesInimigas) {
    if (u.hp <= 0 || u.lado !== 'inimigo') continue
    const res = avaliarImpactoAnatomicoUnidade(camNorm, u, campo, melhorT)
    if (res && res.distT < melhorT) {
      melhorT = res.distT
      zonaPrevista = res.zona
    }
  }

  // 3. Checa obras inimigas
  for (const o of obrasInimigas) {
    if (o.hp <= 0 || o.lado !== 'inimigo') continue
    const res = avaliarImpactoAnatomicoObra(camNorm, o, campo, melhorT)
    if (res && res.distT < melhorT) {
      melhorT = res.distT
      zonaPrevista = res.zona
    }
  }

  const distMinima = Math.max(1.2, melhorT)
  const pontoAlvo: Ponto3D = {
    x: camNorm.origem.x + camNorm.direcao.x * distMinima,
    y: camNorm.origem.y + camNorm.direcao.y * distMinima,
    z: camNorm.origem.z + camNorm.direcao.z * distMinima,
  }

  const dirCano = normalizarVetor3({
    x: pontoAlvo.x - origemCano.x,
    y: pontoAlvo.y - origemCano.y,
    z: pontoAlvo.z - origemCano.z,
  }) ?? dirCam

  return {
    pontoAlvo,
    raioBalistico: { origem: origemCano, direcao: dirCano },
    zonaPrevista,
  }
}

/**
 * Aplica pequeno desvio angular `(dYawRad, dPitchRad)` ao redor de um vetor direção unitário
 * (usado nos 8 balins da Escopeta).
 */
export function desviarDirecao3D(dir: Ponto3D, dYawRad: number, dPitchRad: number): Ponto3D {
  if (dYawRad === 0 && dPitchRad === 0) return dir
  const base = normalizarVetor3(dir) ?? { x: 0, y: 0, z: 1 }
  // Vetor direita no plano horizontal perpendicular a base
  let rx = -base.z
  let rz = base.x
  const rMag = Math.hypot(rx, rz)
  if (rMag < 1e-6) {
    rx = 1
    rz = 0
  } else {
    rx /= rMag
    rz /= rMag
  }
  // Vetor "cima" local = direita × frente
  const ux = -base.y * rz
  const uy = base.z * rx - base.x * rz
  const uz = base.y * rx
  const tx = Math.tan(dYawRad)
  const ty = Math.tan(dPitchRad)
  return (
    normalizarVetor3({
      x: base.x + rx * tx + ux * ty,
      y: base.y + uy * ty,
      z: base.z + rz * tx + uz * ty,
    }) ?? base
  )
}
