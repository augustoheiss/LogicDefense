import { DIMENSOES_OBRA, OBRA_CENTRO_Y, PARTIDA, type PecaId } from '../partidaPolicies'
import { Y_SOLO_VISUAL } from '../visual/suporteFundacao'
import { desnivelDoAtor, type Vetor3, type VistaDaCamera } from './alturaDoAtor'
import { desnivelDoChao, type ChaoDoDesenho } from './alturaVisual'

/**
 * Câmera de 3ª pessoa estilo Battlefield Heroes (Over-The-Shoulder / OTS) com Spring-Arm
 * anti-colisão contra relevo e estruturas sólidas + curva de opacidade do avatar por proximidade.
 *
 * Problema real resolvido:
 * Em `alturaDoAtor.ts`, `ombro = Math.min(0.8, dist * 0.14)` encolhe quando `dist` diminui
 * (ao mirar para cima ou perto de muralhas), empurrando a câmera para trás da nuca do herói e
 * fazendo o próprio boneco tapar a retícula. Aqui o deslocamento lateral do ombro permanece firme
 * (alternável entre ombro direito/esquerdo via tecla V), a câmera eleva +0,26 m acima dos ombros,
 * um spring-arm evita penetrar morros/obras e o avatar fica translúcido quando a câmera aproxima.
 */

export interface CaixaSolidaCamera {
  readonly x: number
  readonly z: number
  readonly tipo: PecaId
  readonly hp: number
}

export interface EntradaCamera3pOts {
  readonly campo: ChaoDoDesenho | undefined
  readonly ator: Vetor3
  readonly olhar: Vetor3
  readonly yaw: number
  readonly distBase: number
  readonly ladoOmbro: 1 | -1
  readonly adsAtivo: boolean
  readonly obras?: readonly CaixaSolidaCamera[]
}

export interface ResultadoCamera3pOts {
  readonly vista: VistaDaCamera
  readonly distEfetiva: number
  readonly opacidadeAvatar: number
}

const LIMITE_SUBSOLO = -0.9
const FOLGA_CHAO_CAM = 0.65
const OMBRO_HIP_M = 1.04
const OMBRO_ADS_M = 0.84
const ALTURA_EXTRA_OTS = 0.26
const DIST_ADS_MAX = 3.05
const DIST_MIN_CAM = 1.25

/**
 * Curva suave de transparência do herói conforme a distância efetiva da câmera ao ator:
 * - >= 2,65 m: totalmente opaco (1.0)
 * - 1,75 m .. 2,65 m: fade linear até 0,14 (sempre deixa a mira 100% legível)
 * - < 1,75 m: invisível (0) para nunca obstruir o tiro em espaços apertados.
 */
export function opacidadeAvatarPorDistancia(distEfetiva: number): number {
  if (!Number.isFinite(distEfetiva)) return 1
  if (distEfetiva >= 2.65) return 1
  if (distEfetiva <= 1.75) return 0
  const t = (distEfetiva - 1.75) / (2.65 - 1.75)
  return Math.round((0.14 + t * 0.86) * 1000) / 1000
}

function pontoBloqueadoPorObra(
  x: number,
  y: number,
  z: number,
  obras: readonly CaixaSolidaCamera[] | undefined,
  campo: ChaoDoDesenho | undefined,
): boolean {
  if (!obras || obras.length === 0) return false
  for (let i = 0; i < obras.length; i += 1) {
    const o = obras[i]
    if (o.hp <= 0 || o.tipo === 'portao') continue
    const [lx, ly, lz] = DIMENSOES_OBRA[o.tipo]
    const margem = 0.28
    if (Math.abs(x - o.x) > lx * 0.5 + margem || Math.abs(z - o.z) > lz * 0.5 + margem) continue
    const baseY = desnivelDoChao(campo, o.x, o.z)
    const centroY = baseY + OBRA_CENTRO_Y
    if (y >= centroY - ly * 0.5 - margem && y <= centroY + ly * 0.5 + margem) {
      return true
    }
  }
  return false
}

/**
 * Calcula a vista 3ª pessoa Over-The-Shoulder estilo Battlefield Heroes com Spring-Arm contra terreno e obras.
 */
export function resolverCamera3pOts(
  vistaBase: VistaDaCamera,
  entrada: EntradaCamera3pOts,
): ResultadoCamera3pOts {
  const { campo, ator, olhar, yaw, distBase, ladoOmbro, adsAtivo, obras } = entrada
  const noSubsolo = ator.y < LIMITE_SUBSOLO
  const distAlvo = adsAtivo ? Math.min(distBase, DIST_ADS_MAX) : Math.min(distBase, 5.5)
  const ombro = (adsAtivo ? OMBRO_ADS_M : OMBRO_HIP_M) * (ladoOmbro < 0 ? -1 : 1)

  // Vetor "direita" horizontal da câmera (consistente com `alturaDoAtor.ts`: frente = (-sin yaw, cos yaw))
  const direitaX = -Math.cos(yaw)
  const direitaZ = -Math.sin(yaw)

  const sobeAtor = desnivelDoAtor(campo, ator.x, ator.z, ator.y)
  const pivoX = ator.x + direitaX * ombro * 0.35
  const pivoY = PARTIDA.eyeY + ALTURA_EXTRA_OTS + ator.y + sobeAtor
  const pivoZ = ator.z + direitaZ * ombro * 0.35

  const alvoCamX = ator.x - olhar.x * distAlvo + direitaX * ombro
  const alvoCamY = pivoY - olhar.y * distAlvo
  const alvoCamZ = ator.z - olhar.z * distAlvo + direitaZ * ombro

  // Spring-arm: marcha curta do pivô até a posição desejada da câmera (8 amostras)
  const PASSOS = 8
  let fracLivre = 1
  for (let i = 1; i <= PASSOS; i += 1) {
    const f = i / PASSOS
    const px = pivoX + (alvoCamX - pivoX) * f
    const py = pivoY + (alvoCamY - pivoY) * f
    const pz = pivoZ + (alvoCamZ - pivoZ) * f

    if (!noSubsolo && campo) {
      const chao = Y_SOLO_VISUAL + desnivelDoChao(campo, px, pz)
      if (py < chao + FOLGA_CHAO_CAM * 0.85) {
        fracLivre = Math.max(0.22, (i - 1) / PASSOS)
        break
      }
    }
    if (!noSubsolo && pontoBloqueadoPorObra(px, py, pz, obras, campo)) {
      fracLivre = Math.max(0.22, (i - 1) / PASSOS)
      break
    }
  }

  const distEfetiva = Math.max(DIST_MIN_CAM, distAlvo * fracLivre)
  const camX = pivoX + (alvoCamX - pivoX) * fracLivre
  let camY = pivoY + (alvoCamY - pivoY) * fracLivre
  const camZ = pivoZ + (alvoCamZ - pivoZ) * fracLivre

  if (campo && !noSubsolo) {
    camY = Math.max(camY, Y_SOLO_VISUAL + desnivelDoChao(campo, camX, camZ) + FOLGA_CHAO_CAM)
  }

  if (!Number.isFinite(camX) || !Number.isFinite(camY) || !Number.isFinite(camZ)) {
    return {
      vista: vistaBase,
      distEfetiva: distBase,
      opacidadeAvatar: opacidadeAvatarPorDistancia(distBase),
    }
  }

  return {
    vista: {
      pos: { x: camX, y: camY, z: camZ },
      alvo: { x: camX + olhar.x, y: camY + olhar.y, z: camZ + olhar.z },
    },
    distEfetiva,
    opacidadeAvatar: opacidadeAvatarPorDistancia(distEfetiva),
  }
}
