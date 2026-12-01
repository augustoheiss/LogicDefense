import {
  type Atlas,
  escreverCena,
  escreverFicha,
  estadoCena,
  fichaEm,
  LADO_MAPA,
  sincronizarCorredorSniper,
} from '../atlas'
import { PARTIDA, SPEC_HEROI } from '../partidaPolicies'
import {
  aplicarDanoObra,
  atirar,
  avaliarEstadoMira,
  type EstadoMiraDetalhado,
  fereDragaoOuCorpo,
  type OpcoesTiro,
  pontosDoCorpo,
  type Unidade,
  vetorDoOlhar,
} from '../partidaSim'
import { alturaEm } from '../relevo/campoRelevo'
import { alturaDeBaseDoMundo } from '../relevo/geradorRelevo'
import { fatorAltura } from '../relevo/regrasDoRelevo'
import {
  armaValida,
  danoBaseArmaParaHeroi,
  multiplicadorDaZona,
  SPEC_ARMA,
  type TipoArma,
  type ZonaImpacto,
} from './catalogoArmas'
import {
  alvosDoCorredorSniper,
  pontoGlobalDoMapa,
  terrenoBloqueiaLinhaGlobal,
} from './corredorSniper'
import { type Ponto3D, registrarEventoCombate } from './eventosCombate'
import {
  alturaBaseAtorNoMundo,
  alturaOlhoAtorNoMundo,
  avaliarImpactoAnatomicoObra,
  avaliarImpactoAnatomicoUnidade,
  normalizarVetor3,
  type Raio3D,
} from './hitboxesAnatomicas'

/**
 * Orquestrador puro de visão e disparo inter-minimapa da Sniper (Fase C4).
 * Sem import de `three` ou React — 100% testável no Node (`tiroNoAtlas.test.ts`).
 */

export interface OpcoesTiroAtlas extends OpcoesTiro {
  /** Override opcional da função global de elevação (usado em testes unitários de morro intermediário). */
  readonly alturaGlobalFn?: (X: number, Z: number) => number
}

export interface ResultadoMiraAtlas extends EstadoMiraDetalhado {
  readonly mapaAlvo?: { readonly i: number; readonly j: number }
}

function rotuloInimigo(u: Unidade): string {
  if (u.papel === 'dragao') return 'Dragão'
  if (u.papel === 'sitiante') return 'Sitiante'
  if (u.papel === 'isca') return 'Batedor'
  return 'Horda'
}

/**
 * Avalia o que a luneta/mira aponta considerando o mapa atual E (quando em Sniper ADS)
 * os quadrados do corredor até 2 minimapas de distância. Alimenta retícula e telêmetro.
 */
export function avaliarMiraNoAtlas(
  atlas: Atlas,
  opcoes?: {
    readonly raioCamera?: Raio3D
    readonly armaOverride?: TipoArma
    readonly alturaGlobalFn?: (X: number, Z: number) => number
  },
): ResultadoMiraAtlas {
  const cena = estadoCena(atlas)
  const local = avaliarEstadoMira(cena, opcoes)
  if (local.estado !== 'neutro') {
    return { ...local, mapaAlvo: { i: atlas.cenaI, j: atlas.cenaJ } }
  }

  const arma = PARTIDA.combate.arsenalAtivo
    ? armaValida(opcoes?.armaOverride ?? cena.armaAtiva ?? 'carabina')
    : 'carabina'
  if (
    !PARTIDA.combate.sniperInterMapa ||
    arma !== 'sniper' ||
    cena.olhar === 'imperio' ||
    cena.semCorpo ||
    Boolean(cena.posse)
  ) {
    return local
  }

  const alturaFn = opcoes?.alturaGlobalFn ?? alturaDeBaseDoMundo
  const campoLocal = cena.campoRelevo
  const origemLocal: Ponto3D = opcoes?.raioCamera
    ? opcoes.raioCamera.origem
    : {
        x: cena.heroi.x,
        y: alturaOlhoAtorNoMundo(campoLocal, cena.heroi.x, cena.heroi.z, cena.heroi.y),
        z: cena.heroi.z,
      }
  const dir = normalizarVetor3(opcoes?.raioCamera?.direcao ?? vetorDoOlhar(cena.heroi.yaw, cena.heroi.pitch))
  if (!dir) return local

  const origGlobalXZ = pontoGlobalDoMapa(atlas.cenaI, atlas.cenaJ, origemLocal.x, origemLocal.z)
  const hSoloAtor = campoLocal ? alturaEm(campoLocal, cena.heroi.x, cena.heroi.z) : alturaFn(origGlobalXZ.X, origGlobalXZ.Z)
  const yLinhaAtor = hSoloAtor + PARTIDA.eyeY + cena.heroi.y

  const raioLocal: Raio3D = { origem: origemLocal, direcao: dir }
  const corredor = alvosDoCorredorSniper(atlas.cenaI, atlas.cenaJ, cena.heroi.x, cena.heroi.z, cena.heroi.yaw, 2)

  let melhorT = SPEC_ARMA.sniper.alcanceMax
  let melhorZona: ZonaImpacto | null = null
  let melhorMapa: { readonly i: number; readonly j: number } | undefined
  let melhorNome: string | undefined

  for (const alvoQuad of corredor) {
    const ficha = fichaEm(atlas, alvoQuad.i, alvoQuad.j)
    if (!ficha) continue
    const offX = (alvoQuad.i - atlas.cenaI) * LADO_MAPA
    const offZ = (alvoQuad.j - atlas.cenaJ) * LADO_MAPA

    for (const u of ficha.state.unidades) {
      if (u.lado !== 'inimigo' || u.hp <= 0) continue
      const gx = alvoQuad.i * LADO_MAPA + u.x
      const gz = alvoQuad.j * LADO_MAPA + u.z
      const hSoloAlvo = ficha.state.campoRelevo ? alturaEm(ficha.state.campoRelevo, u.x, u.z) : alturaFn(gx, gz)
      const res = avaliarImpactoAnatomicoUnidade(
        raioLocal,
        {
          ...u,
          x: u.x + offX,
          z: u.z + offZ,
          yaw: u.alvoYaw ?? 0,
          pontosCorpo: pontosDoCorpo(u).map((p) => ({ x: p.x + offX, z: p.z + offZ })),
        },
        undefined,
        melhorT,
        hSoloAlvo,
      )
      if (!res) continue
      if (terrenoBloqueiaLinhaGlobal(origGlobalXZ.X, yLinhaAtor, origGlobalXZ.Z, gx, hSoloAlvo + 0.9, gz, alturaFn)) {
        continue
      }
      melhorT = res.distT
      melhorZona = res.zona
      melhorMapa = { i: alvoQuad.i, j: alvoQuad.j }
      melhorNome = rotuloInimigo(u)
    }

    for (const o of ficha.state.obras) {
      if (o.lado !== 'inimigo' || o.hp <= 0) continue
      const gx = alvoQuad.i * LADO_MAPA + o.x
      const gz = alvoQuad.j * LADO_MAPA + o.z
      const hSoloObra = ficha.state.campoRelevo ? alturaEm(ficha.state.campoRelevo, o.x, o.z) : alturaFn(gx, gz)
      const res = avaliarImpactoAnatomicoObra(
        raioLocal,
        { ...o, x: o.x + offX, z: o.z + offZ },
        undefined,
        melhorT,
        hSoloObra,
      )
      if (!res) continue
      if (terrenoBloqueiaLinhaGlobal(origGlobalXZ.X, yLinhaAtor, origGlobalXZ.Z, gx, hSoloObra + 1.2, gz, alturaFn)) {
        continue
      }
      melhorT = res.distT
      melhorZona = res.zona
      melhorMapa = { i: alvoQuad.i, j: alvoQuad.j }
      melhorNome = o.tipo === 'nucleo' ? 'Núcleo Inimigo' : o.tipo === 'torre' ? 'Torre Inimiga' : 'Obra Inimiga'
    }
  }

  if (melhorZona) {
    const crit = melhorZona === 'cabeca' || melhorZona === 'obra_critico'
    return {
      estado: crit ? 'critico' : 'alvo',
      zona: melhorZona,
      distancia: Math.round(melhorT * 10) / 10,
      nomeAlvo: melhorNome,
      mapaAlvo: melhorMapa,
    }
  }
  return local
}

/**
 * Executa o disparo do jogador no contexto completo do `Atlas`.
 * - Para Carabina/Escopeta (ou Sniper acertando algo dentro do quadrado atual): delega diretamente a `atirar()`.
 * - Para Sniper sem acerto local: estende o raio em espaço global pelos quadrados do corredor
 *   (até 2 minimapas de distância, ~320 m), respeitando relevo global intermediário (`terrenoBloqueiaLinhaGlobal`),
 *   aplicando dano + crítico 5× diretamente na ficha remota e emitindo evento visual inter-minimapa!
 */
export function atirarNoAtlas(atlas: Atlas, opcoes?: OpcoesTiroAtlas): Atlas {
  const cenaAntes = estadoCena(atlas)
  if (cenaAntes.derrota) return atlas
  const arma: TipoArma =
    PARTIDA.combate.arsenalAtivo && !cenaAntes.posse && !opcoes?.modoAutoImperio
      ? armaValida(opcoes?.armaOverride ?? cenaAntes.armaAtiva ?? 'carabina')
      : 'carabina'

  const podeInterMapa =
    PARTIDA.combate.sniperInterMapa &&
    arma === 'sniper' &&
    !cenaAntes.semCorpo &&
    !cenaAntes.posse &&
    cenaAntes.olhar !== 'imperio' &&
    cenaAntes.heroi.army > 0 &&
    cenaAntes.heroi.shootCooldown <= 0

  if (!podeInterMapa) {
    const cenaDepois = atirar(cenaAntes, opcoes)
    return cenaDepois === cenaAntes ? atlas : escreverCena(atlas, cenaDepois)
  }

  // Primeiro tenta o disparo normal no quadrado atual
  const cenaLocal = atirar(cenaAntes, opcoes)
  const ultimoEvLocal = cenaLocal.eventosCombate?.[cenaLocal.eventosCombate.length - 1]
  if (ultimoEvLocal?.acertou) {
    return escreverCena(atlas, cenaLocal)
  }

  // Nenhum alvo local atingido: estende o raio Sniper pelos quadrados do corredor (até 2 minimapas)
  const corredor = alvosDoCorredorSniper(
    atlas.cenaI,
    atlas.cenaJ,
    cenaAntes.heroi.x,
    cenaAntes.heroi.z,
    cenaAntes.heroi.yaw,
    2,
  )
  let proximoAtlas = sincronizarCorredorSniper(atlas, corredor)
  const alturaFn = opcoes?.alturaGlobalFn ?? alturaDeBaseDoMundo
  const campoLocal = cenaAntes.campoRelevo
  const origemLocal: Ponto3D = opcoes?.raioCamera
    ? opcoes.raioCamera.origem
    : {
        x: cenaAntes.heroi.x,
        y: alturaOlhoAtorNoMundo(campoLocal, cenaAntes.heroi.x, cenaAntes.heroi.z, cenaAntes.heroi.y),
        z: cenaAntes.heroi.z,
      }
  const dir = normalizarVetor3(opcoes?.raioCamera?.direcao ?? vetorDoOlhar(cenaAntes.heroi.yaw, cenaAntes.heroi.pitch))
  if (!dir) return escreverCena(proximoAtlas, cenaLocal)

  const origGlobalXZ = pontoGlobalDoMapa(atlas.cenaI, atlas.cenaJ, origemLocal.x, origemLocal.z)
  const hSoloAtor = campoLocal
    ? alturaEm(campoLocal, cenaAntes.heroi.x, cenaAntes.heroi.z)
    : alturaFn(origGlobalXZ.X, origGlobalXZ.Z)
  const yLinhaAtor = hSoloAtor + PARTIDA.eyeY + cenaAntes.heroi.y
  const raioLocal: Raio3D = { origem: origemLocal, direcao: dir }

  type HitRemoto =
    | {
        readonly kind: 'unidade'
        readonly i: number
        readonly j: number
        readonly unidade: Unidade
        readonly zona: ZonaImpacto
        readonly distT: number
        readonly pontoLocalCena: Ponto3D
        readonly hSoloAlvo: number
      }
    | {
        readonly kind: 'obra'
        readonly i: number
        readonly j: number
        readonly obraId: number
        readonly obraTipo: string
        readonly zona: ZonaImpacto
        readonly distT: number
        readonly pontoLocalCena: Ponto3D
        readonly hSoloAlvo: number
      }

  let melhorHit: HitRemoto | null = null
  let melhorT = SPEC_ARMA.sniper.alcanceMax

  for (const q of corredor) {
    const ficha = fichaEm(proximoAtlas, q.i, q.j)
    if (!ficha) continue
    const offX = (q.i - atlas.cenaI) * LADO_MAPA
    const offZ = (q.j - atlas.cenaJ) * LADO_MAPA

    for (const u of ficha.state.unidades) {
      if (u.lado !== 'inimigo' || u.hp <= 0) continue
      const gx = q.i * LADO_MAPA + u.x
      const gz = q.j * LADO_MAPA + u.z
      const hSoloAlvo = ficha.state.campoRelevo ? alturaEm(ficha.state.campoRelevo, u.x, u.z) : alturaFn(gx, gz)
      const res = avaliarImpactoAnatomicoUnidade(
        raioLocal,
        {
          ...u,
          x: u.x + offX,
          z: u.z + offZ,
          yaw: u.alvoYaw ?? 0,
          pontosCorpo: pontosDoCorpo(u).map((p) => ({ x: p.x + offX, z: p.z + offZ })),
        },
        undefined,
        melhorT,
        hSoloAlvo,
      )
      if (!res) continue
      if (terrenoBloqueiaLinhaGlobal(origGlobalXZ.X, yLinhaAtor, origGlobalXZ.Z, gx, hSoloAlvo + 0.9, gz, alturaFn)) {
        continue
      }
      melhorT = res.distT
      melhorHit = {
        kind: 'unidade',
        i: q.i,
        j: q.j,
        unidade: u,
        zona: res.zona,
        distT: res.distT,
        pontoLocalCena: res.pontoImpacto,
        hSoloAlvo,
      }
    }

    for (const o of ficha.state.obras) {
      if (o.lado !== 'inimigo' || o.hp <= 0) continue
      const gx = q.i * LADO_MAPA + o.x
      const gz = q.j * LADO_MAPA + o.z
      const hSoloObra = ficha.state.campoRelevo ? alturaEm(ficha.state.campoRelevo, o.x, o.z) : alturaFn(gx, gz)
      const res = avaliarImpactoAnatomicoObra(
        raioLocal,
        { ...o, x: o.x + offX, z: o.z + offZ },
        undefined,
        melhorT,
        hSoloObra,
      )
      if (!res) continue
      if (terrenoBloqueiaLinhaGlobal(origGlobalXZ.X, yLinhaAtor, origGlobalXZ.Z, gx, hSoloObra + 1.2, gz, alturaFn)) {
        continue
      }
      melhorT = res.distT
      melhorHit = {
        kind: 'obra',
        i: q.i,
        j: q.j,
        obraId: o.id,
        obraTipo: o.tipo,
        zona: res.zona,
        distT: res.distT,
        pontoLocalCena: res.pontoImpacto,
        hSoloAlvo: hSoloObra,
      }
    }
  }

  if (!melhorHit) {
    return escreverCena(proximoAtlas, cenaLocal)
  }

  const fichaAlvo = fichaEm(proximoAtlas, melhorHit.i, melhorHit.j)
  if (!fichaAlvo) return escreverCena(proximoAtlas, cenaLocal)

  const danoBase = danoBaseArmaParaHeroi('sniper', cenaAntes.heroi.classe)
  const multZona = multiplicadorDaZona('sniper', melhorHit.zona, PARTIDA.combate.criticosAtivos)
  const fatorAlt = fatorAltura(hSoloAtor + cenaAntes.heroi.y - melhorHit.hSoloAlvo)
  const danoFinal = Math.round(danoBase * multZona * fatorAlt * 100) / 100
  const critico = (melhorHit.zona === 'cabeca' || melhorHit.zona === 'obra_critico') && PARTIDA.combate.criticosAtivos

  let abateu = false
  let rotuloAlvo = 'Alvo Distante'

  if (melhorHit.kind === 'unidade') {
    const idAlvo = melhorHit.unidade.id
    rotuloAlvo = `${rotuloInimigo(melhorHit.unidade)} (${melhorHit.i},${melhorHit.j})`
    const novasUnidades = fichaAlvo.state.unidades.map((u) => {
      if (u.id === idAlvo) {
        const ferida = fereDragaoOuCorpo(u, danoFinal, fichaAlvo.state.tempo, critico)
        if (u.hp > 0 && ferida.hp <= 0) abateu = true
        return { ...ferida, alerta: true }
      }
      // Alerta tático suave nos companheiros próximos do inimigo atingido
      if (u.lado === 'inimigo' && u.hp > 0 && Math.hypot(u.x - melhorHit!.unidade.x, u.z - melhorHit!.unidade.z) <= 10) {
        return { ...u, alerta: true }
      }
      return u
    })
    proximoAtlas = escreverFicha(
      proximoAtlas,
      melhorHit.i,
      melhorHit.j,
      { ...fichaAlvo.state, unidades: novasUnidades },
      fichaAlvo.ritmo,
    )
  } else {
    const idObra = melhorHit.obraId
    rotuloAlvo =
      melhorHit.obraTipo === 'nucleo'
        ? `Núcleo (${melhorHit.i},${melhorHit.j})`
        : melhorHit.obraTipo === 'torre'
          ? `Torre (${melhorHit.i},${melhorHit.j})`
          : `Obra (${melhorHit.i},${melhorHit.j})`
    let caiuSolido = false
    const novasObras = fichaAlvo.state.obras.map((o) => {
      if (o.id !== idObra) return o
      const ferida = aplicarDanoObra(o, danoFinal)
      if (o.hp > 0 && ferida.hp <= 0) {
        abateu = true
        if (o.tipo !== 'portao') caiuSolido = true
      }
      return ferida
    })
    proximoAtlas = escreverFicha(
      proximoAtlas,
      melhorHit.i,
      melhorHit.j,
      {
        ...fichaAlvo.state,
        obras: novasObras,
        versaoSolidos: fichaAlvo.state.versaoSolidos + (caiuSolido ? 1 : 0),
      },
      fichaAlvo.ritmo,
    )
  }

  // Substitui o último evento "miss" local pelo evento real do acerto inter-minimapa (tracer atravessando o horizonte!)
  const fx = -Math.sin(cenaAntes.heroi.yaw)
  const fz = Math.cos(cenaAntes.heroi.yaw)
  const origemVisual: Ponto3D = {
    x: cenaAntes.heroi.x + fx * 0.5,
    y: alturaBaseAtorNoMundo(campoLocal, cenaAntes.heroi.x, cenaAntes.heroi.z, cenaAntes.heroi.y) + 0.95,
    z: cenaAntes.heroi.z + fz * 0.5,
  }
  const eventosSemMiss =
    cenaLocal.eventosCombate && cenaLocal.eventosCombate.length > 0 && !cenaLocal.eventosCombate[cenaLocal.eventosCombate.length - 1].acertou
      ? cenaLocal.eventosCombate.slice(0, -1)
      : (cenaLocal.eventosCombate ?? [])

  const cenaComEvento = registrarEventoCombate(
    { ...cenaLocal, eventosCombate: eventosSemMiss },
    {
      tipo: 'tiro_sniper',
      lado: 'aliado',
      origem: origemVisual,
      destino: melhorHit.pontoLocalCena,
      corHdr: critico ? [3.2, 0.85, 0.35] : SPEC_ARMA.sniper.corTracerHdr,
      espessura: critico ? SPEC_ARMA.sniper.espessuraTracer * 1.45 : SPEC_ARMA.sniper.espessuraTracer,
      duracaoSeg: SPEC_ARMA.sniper.duracaoTracerSeg,
      alturaArco: 0,
      acertou: true,
      zona: melhorHit.zona,
      dano: danoFinal,
      critico,
      abateu,
      distanciaMetros: Math.round(melhorHit.distT * 10) / 10,
      tempoSim: cenaLocal.tempo,
      arma: 'sniper',
      rotuloAtacante: SPEC_HEROI[cenaAntes.heroi.classe ?? 'ataque'].tituloPt,
      rotuloAlvo,
      mapaDestino: { i: melhorHit.i, j: melhorHit.j },
    },
  )

  return escreverCena(proximoAtlas, cenaComEvento)
}
