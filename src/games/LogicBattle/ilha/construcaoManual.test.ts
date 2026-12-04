import {
  armasPermitidasParaClasse,
  custoMadeiraRelocacao,
  taxaConstrucaoPorConstrutores,
  tempoRelocacaoObra,
} from './construcaoManual'
import { limiteHeroisPorNivelNucleo, PARTIDA, TEMPO_CONSTRUCAO } from './partidaPolicies'
import {
  atirar,
  consagrarEstruturaManual,
  construirLinhaBlocos,
  createPartida,
  definirArmaAtiva,
  editarBlocoMundo,
  enfileirarHeroi,
  fundar,
  iniciarObra,
  INPUT_PARADO,
  listarHerois,
  moverObra,
  obraEmConstrucao,
  ordenarConstrutorConstruir,
  ordenarHeroi,
  podeMoverObraEm,
  podeUsarModoMinecraft,
  selecionarHeroiAtivo,
  stepPartida,
  type PartidaState,
} from './partidaSim'

function assert(condicao: unknown, mensagem: string): asserts condicao {
  if (!condicao) throw new Error(mensagem)
}

export function run(): void {
  // 1) A partida começa com o Herói Construtor, tempos 3x mais lentos e limite de heróis 2/3/4
  {
    const inicio = createPartida(0, 0)
    assert(inicio.heroi.classe === 'construtor', `herói inicial deve ser construtor, veio ${inicio.heroi.classe}`)
    assert(TEMPO_CONSTRUCAO.torre === 15, `torre deve levar 15s (3x), veio ${TEMPO_CONSTRUCAO.torre}`)
    assert(TEMPO_CONSTRUCAO.nucleo === 18, `núcleo deve levar 18s (3x), veio ${TEMPO_CONSTRUCAO.nucleo}`)
    assert(limiteHeroisPorNivelNucleo(1) === 2, 'Núcleo Nv1 deve permitir 2 heróis')
    assert(limiteHeroisPorNivelNucleo(3) === 3, 'Núcleo Nv3 deve permitir 3 heróis')
    assert(limiteHeroisPorNivelNucleo(5) === 4, 'Núcleo Nv5 deve permitir 4 heróis')
  }

  // 2) Construção 100% manual: NÃO avança sozinha sem Construtor, avança 1x com 1 Construtor e 1.65x com 2
  {
    let s = fundar({ ...createPartida(0, 0), unidades: [], madeira: 30, ouro: 30, credito: 10 }, 'nucleo', -10, -10)
    // Coloca o Construtor bem longe e planta uma Torre
    s = { ...s, heroi: { ...s.heroi, x: -30, z: -30 } }
    s = iniciarObra(s, 'torre', 5, 5)
    const torre = s.obras.find((o) => o.tipo === 'torre' && o.lado === 'nosso')!
    assert(torre && obraEmConstrucao(torre), 'iniciarObra deve criar torre em andaime')
    assert(torre.construindoRestante === 15, `torre deve iniciar com 15s, veio ${torre.construindoRestante}`)

    // Cancela a tarefa do Construtor (mandando andar para longe) -> obra DEVE PAUSAR em 15s!
    s = ordenarHeroi(s, { tipo: 'mover', x: -35, z: -35 })
    for (let k = 0; k < 40; k += 1) s = stepPartida(s, INPUT_PARADO, 0.05)
    const torrePausada = s.obras.find((o) => o.id === torre.id)!
    assert(
      torrePausada.construindoRestante === 15 && (torrePausada.construtoresAtivos ?? 0) === 0,
      `sem construtor a obra não pode avançar sozinha (restante=${torrePausada.construindoRestante})`,
    )

    // Posiciona 1 Construtor encostado na torre e avança 10s -> falta exatamente 5s (15 - 10)
    s = {
      ...s,
      heroi: { ...s.heroi, x: 5, z: 3.2 },
      herois: listarHerois(s).map((h) => ({ ...h, x: 5, z: 3.2, tarefaConstrutor: { tipo: 'construir' as const, obraId: torre.id } })),
    }
    for (let k = 0; k < 200; k += 1) s = stepPartida(s, INPUT_PARADO, 0.05)
    const torre10s = s.obras.find((o) => o.id === torre.id)!
    assert(
      Math.abs((torre10s.construindoRestante ?? 0) - 5) < 0.15 && (torre10s.construtoresAtivos ?? 0) === 1,
      `com 1 construtor após 10s deve faltar ~5s, veio ${torre10s.construindoRestante}`,
    )

    // Com 2 Construtores trabalhando juntos, a taxa é 1.65x -> os 5s restantes terminam em ~3.05s (< 3.5s)
    const hBase = listarHerois(s)[0]
    s = {
      ...s,
      herois: [
        hBase,
        {
          ...hBase,
          id: 999,
          x: 6.5,
          z: 5,
          tarefaConstrutor: { tipo: 'construir' as const, obraId: torre.id },
        },
      ],
    }
    assert(Math.abs(taxaConstrucaoPorConstrutores(2) - 1.65) < 1e-6, 'taxa com 2 construtores = 1.65x')
    for (let k = 0; k < 70; k += 1) s = stepPartida(s, INPUT_PARADO, 0.05) // 3.5s
    const torrePronta = s.obras.find((o) => o.id === torre.id)!
    assert(!obraEmConstrucao(torrePronta), 'com 2 construtores (1.65x), 5s restantes concluem em <= 3.5s')
  }

  // 3) Recrutar 2º Construtor e Herói Ataque no Núcleo; Modo Minecraft, Coleta e Arsenal separados por classe
  {
    let s = fundar({ ...createPartida(0, 0), unidades: [], madeira: 40, ouro: 40, credito: 20 }, 'nucleo', -12, -12)
    const nuc = s.obras.find((o) => o.tipo === 'nucleo' && o.lado === 'nosso')!
    // No Núcleo Nv1 já aceita recrutar Herói Ataque (2º herói)
    s = enfileirarHeroi(s, nuc.id, 'ataque')
    assert(s.obras.find((o) => o.id === nuc.id)!.filaProducao?.length === 1, 'Núcleo Nv1 aceita recrutar Herói Ataque')
    for (let k = 0; k < 200; k += 1) s = stepPartida(s, INPUT_PARADO, 0.05)
    const ataque = listarHerois(s).find((h) => h.classe === 'ataque')!
    assert(Boolean(ataque), 'Herói Ataque nasceu no Núcleo Nv1')

    // Sobe Núcleo para Nv3 -> permite recrutar 2º Construtor (múltiplos Construtores permitidos!)
    s = { ...s, obras: s.obras.map((o) => (o.id === nuc.id ? { ...o, nivel: 3 } : o)) }
    s = enfileirarHeroi(s, nuc.id, 'construtor')
    assert(s.obras.find((o) => o.id === nuc.id)!.filaProducao?.length === 1, 'permite recrutar 2º Construtor')

    // Construtor só pode usar Carabina (não equipa Sniper/Escopeta), mas pode editar blocos e colher árvores
    assert(armasPermitidasParaClasse('construtor').length === 1, 'Construtor usa apenas Carabina leve')
    assert(armasPermitidasParaClasse('ataque').length === 3, 'Ataque usa Carabina, Escopeta e Sniper')
    const constrTentouSniper = definirArmaAtiva(s, 'sniper')
    assert((constrTentouSniper.armaAtiva ?? 'carabina') === 'carabina', 'Construtor não equipa Sniper')
    assert(podeUsarModoMinecraft(s).ok, 'Construtor tem acesso ao Modo Minecraft')
    const comBloco = editarBlocoMundo(s, 4, 0, 4, 'adicionar', 'madeira')
    assert(Object.keys(comBloco.blocosMapa).length === 1, 'Construtor coloca blocos normalmente')

    // Troca para Herói Ataque: pode equipar Sniper, mas NÃO pode usar Modo Minecraft nem colher árvores!
    const emAtaque = selecionarHeroiAtivo(comBloco, ataque.id)
    const ataqueComSniper = definirArmaAtiva(emAtaque, 'sniper')
    assert(ataqueComSniper.armaAtiva === 'sniper', 'Herói Ataque equipa Sniper normalmente')
    assert(!podeUsarModoMinecraft(ataqueComSniper).ok, 'Herói Ataque não pode ativar Modo Minecraft')
    assert(
      editarBlocoMundo(ataqueComSniper, 6, 0, 6, 'adicionar', 'madeira') === ataqueComSniper,
      'Herói Ataque é impedido de colocar bloco',
    )
    assert(
      construirLinhaBlocos(ataqueComSniper, 2, 2, 6, 2, 1, 'madeira') === ataqueComSniper,
      'Herói Ataque é impedido de erguer linha de blocos',
    )
    assert(
      consagrarEstruturaManual(ataqueComSniper, 4, 0, 4, 'torre') === ataqueComSniper,
      'Herói Ataque é impedido de consagrar blocos',
    )

    // Coleta manual por tiro: Construtor colhe árvore à frente; Ataque não colhe!
    const arvoreFrente = { id: 7001, tipo: 'arvore' as const, x: 0, z: 4, yBase: 0, hp: 3, maxHp: 3, regeneraEm: 0 }
    const cenaColheitaAtaque: PartidaState = {
      ...ataqueComSniper,
      armaAtiva: 'carabina',
      unidades: [],
      recursos: [arvoreFrente],
      heroi: { ...ataqueComSniper.heroi, x: 0, z: 0, y: 0, yaw: 0, pitch: 0, shootCooldown: 0 },
    }
    const aposAtaqueTiro = atirar(cenaColheitaAtaque)
    assert(aposAtaqueTiro.madeira === cenaColheitaAtaque.madeira, 'Herói Ataque não colhe árvores no tiro')

    const cenaColheitaConstr: PartidaState = {
      ...comBloco,
      unidades: [],
      recursos: [arvoreFrente],
      heroi: { ...comBloco.heroi, x: 0, z: 0, y: 0, yaw: 0, pitch: 0, shootCooldown: 0 },
    }
    const aposConstrTiro = atirar(cenaColheitaConstr)
    assert(aposConstrTiro.madeira > cenaColheitaConstr.madeira, 'Herói Construtor colhe madeira ao bater/atirar na árvore')
  }

  // 4) Realocação tática de Torre (fim da torre ambulante): custo, HP > 50%, andaime 15s, cooldown 30s e Construtor despachado
  {
    let s = fundar({ ...createPartida(0, 0), unidades: [], madeira: 10, ouro: 10, credito: 10 }, 'nucleo', -12, -12)
    s = fundar(s, 'torre', 6, 6)
    const torre = s.obras.find((o) => o.tipo === 'torre' && o.lado === 'nosso')!

    // Obra danificada (< 50% HP) não pode ser movida
    const danificada = { ...s, obras: s.obras.map((o) => (o.id === torre.id ? { ...o, hp: 10 } : o)) }
    assert(!podeMoverObraEm(danificada, torre.id, 14, 14).ok, 'torre abaixo de 50% HP não pode ser movida')

    // Sem madeira não pode ser movida
    const semMadeira = { ...s, madeira: 0 }
    assert(!podeMoverObraEm(semMadeira, torre.id, 14, 14).ok, 'sem madeira não pode mover obra')

    // Com madeira e Construtor vivo: move, cobra 1 madeira, entra em andaime de 15s, ganha cooldown 30s e envia Construtor
    const madAntes = s.madeira
    const movida = moverObra(s, torre.id, 14, 14)
    const tMov = movida.obras.find((o) => o.id === torre.id)!
    assert(movida.madeira === madAntes - custoMadeiraRelocacao(1), 'moverObra cobra 1 madeira para obra Nv1')
    assert(tMov.x === 14 && tMov.z === 14, 'moverObra move para destino')
    assert(
      obraEmConstrucao(tMov) && tMov.construindoRestante === tempoRelocacaoObra('torre'),
      `torre movida deve entrar em reconstrução de ${tempoRelocacaoObra('torre')}s`,
    )
    assert(tMov.relocacaoCooldown === PARTIDA.construcaoManual.cooldownRelocacaoSeg, 'torre movida recebe cooldown de 30s')
    assert(!podeMoverObraEm(movida, torre.id, 18, 18).ok, 'torre em reconstrução não pode ser movida de novo')
    const constrDespachado = listarHerois(movida).find((h) => h.tarefaConstrutor?.tipo === 'construir' && h.tarefaConstrutor.obraId === torre.id)
    assert(Boolean(constrDespachado), 'moverObra envia automaticamente o Herói Construtor para remontar')

    // Mesmo após concluir a reconstrução, o cooldown de 30s bloqueia sair "andando" com a torre
    const prontaEmCooldown = {
      ...movida,
      obras: movida.obras.map((o) => (o.id === torre.id ? { ...o, construindoRestante: 0 } : o)),
    }
    assert(!podeMoverObraEm(prontaEmCooldown, torre.id, 18, 18).ok, 'cooldown de 30s impede mover torre logo após remontar')

    // Sem Construtor vivo no mapa: recusado!
    const semConstrutor: PartidaState = {
      ...s,
      heroi: { ...s.heroi, classe: 'ataque' },
      herois: undefined,
    }
    assert(!podeMoverObraEm(semConstrutor, torre.id, 14, 14).ok, 'sem Construtor vivo não pode mover obra')
    assert(ordenarConstrutorConstruir(s, 0, torre.id) === s, 'obra já pronta não aceita tarefa construir')
  }
}
