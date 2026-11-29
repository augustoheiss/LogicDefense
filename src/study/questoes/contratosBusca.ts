/**
 * Contratos puros do motor de busca e dos repositórios de provas oficiais (ENEM, SENAI, ETEC).
 *
 * FRONTEIRA DE BUNDLE INVIOLÁVEL: este namespace (`src/study/questoes/`) NÃO pode importar
 * `IlhaRua`, `partidaSim`, `ModalConta`, `three`, `@dimforge/rapier3d` ou qualquer código 3D/HUD.
 */
import type { OrigemOficial } from '../../games/LogicBattle/ilha/estudo/contratosEstudo'

export type SlugExame = 'enem' | 'senai' | 'etec'

export const SLUGS_EXAMES: readonly SlugExame[] = ['enem', 'senai', 'etec']

export const ORIGEM_POR_EXAME: Readonly<Record<SlugExame, OrigemOficial>> = {
  enem: 'enem_oficial',
  senai: 'senai_oficial',
  etec: 'etec_oficial',
}

export const EXAME_POR_ORIGEM: Readonly<Record<OrigemOficial, SlugExame>> = {
  enem_oficial: 'enem',
  senai_oficial: 'senai',
  etec_oficial: 'etec',
}

export const URL_BUSCA_POR_EXAME: Readonly<Record<SlugExame, string>> = {
  enem: '/questoes/busca-enem.json',
  senai: '/questoes/busca-senai.json',
  etec: '/questoes/busca-etec.json',
}

export interface MetadadosExame {
  readonly slug: SlugExame
  readonly sigla: string
  readonly titulo: string
  readonly subtitulo: string
  readonly rota: `/repositorio/${SlugExame}`
  readonly licencaCurta: string
  readonly faixaQuestoesPt: string
  readonly corAcento: string
  readonly corSecundaria: string
  readonly exemploBuscaPlaceholder: string
}

export const METADADOS_EXAME: Readonly<Record<SlugExame, MetadadosExame>> = {
  enem: {
    slug: 'enem',
    sigla: 'ENEM',
    titulo: 'Repositório ENEM · Matemática (2009–2026)',
    subtitulo: 'Provas oficiais do INEP curadas com resolução em LaTeX, 3 dicas progressivas e figuras WebP.',
    rota: '/repositorio/enem',
    licencaCurta: 'Domínio Público / INEP (CC BY-ND)',
    faixaQuestoesPt: 'Q136 a Q180 (ou 1ª a 45ª de Matemática)',
    corAcento: '#38bdf8',
    corSecundaria: '#6366f1',
    exemploBuscaPlaceholder: 'Ex.: "pergunta 2 de enem de 2023", Q136, mastro de uma bandeira...',
  },
  senai: {
    slug: 'senai',
    sigla: 'SENAI',
    titulo: 'Repositório SENAI · Processos Seletivos CGE',
    subtitulo: 'Questões técnicas oficiais do SENAI com foco em razões, escalas, geometria e cálculo aplicado.',
    rota: '/repositorio/senai',
    licencaCurta: 'Acervo Público de Processos Seletivos SENAI',
    faixaQuestoesPt: 'Q21 a Q40 (ou 1ª a 20ª de Matemática)',
    corAcento: '#f59e0b',
    corSecundaria: '#ef4444',
    exemploBuscaPlaceholder: 'Ex.: "questão 2 senai 2023", cge 2215, pista de atletismo...',
  },
  etec: {
    slug: 'etec',
    sigla: 'ETEC',
    titulo: 'Repositório ETEC · Vestibulinho Centro Paula Souza',
    subtitulo: 'Questões oficiais do Vestibulinho ETEC contextualizadas em leitura de gráficos, finanças e medidas.',
    rota: '/repositorio/etec',
    licencaCurta: 'Acervo Público Vestibulinho ETEC / CPS',
    faixaQuestoesPt: 'Q1 a Q49 (ou 1ª a Nª de Matemática)',
    corAcento: '#10b981',
    corSecundaria: '#06b6d4',
    exemploBuscaPlaceholder: 'Ex.: "etec 2022-2", adubação kg/ha, porcentagem...',
  },
}

export interface RegistroBuscaQuestao {
  readonly id: string
  readonly origem: OrigemOficial
  readonly exame: SlugExame
  readonly provaCodigo: string
  readonly ano: number
  readonly questao: number
  readonly ordemNaProva: number
  readonly totalNaProva: number
  readonly grau: 5 | 6 | 7
  readonly temaId: string
  readonly temFigura: boolean
  readonly chunkUrl: string
  readonly citacaoCurta: string
  readonly snippet: string
  readonly textoEnunciadoNorm: string
  readonly textoAlternativasNorm: string
}

export interface IndiceBuscaExame {
  readonly versao: 1
  readonly exame: SlugExame
  readonly origem: OrigemOficial
  readonly geradoEm: string
  readonly totalQuestoes: number
  readonly provasDisponiveis: readonly string[]
  readonly anosDisponiveis: readonly number[]
  readonly registros: readonly RegistroBuscaQuestao[]
}

export interface ConsultaInterpretada {
  readonly textoOriginal: string
  readonly exameDetectado: SlugExame | null
  readonly provaCodigoDetectado: string | null
  readonly codigoCgeDetectado: string | null
  readonly anoDetectado: number | null
  readonly numeroQuestaoDetectado: number | null
  readonly frasesExatas: readonly string[]
  readonly tokensTexto: readonly string[]
}

export type FiltroStatusEstudo =
  | 'todas'
  | 'nao_resolvidas'
  | 'resolvidas'
  | 'dominadas'
  | 'revisao_pendente'

export type OrdenacaoBusca =
  | 'relevancia'
  | 'ano_desc'
  | 'ano_asc'
  | 'grau_asc'
  | 'grau_desc'
  | 'numero_asc'

export interface FiltroQuestoes {
  readonly exames: readonly SlugExame[]
  readonly consulta: string
  readonly provaCodigo: string | null
  readonly ano: number | null
  readonly numeroQuestao: number | null
  readonly temaId: string | null
  readonly graus: readonly (5 | 6 | 7)[]
  readonly apenasComFigura: boolean
  readonly statusEstudo: FiltroStatusEstudo
  readonly ordenacao: OrdenacaoBusca
}

export type MotivoMatchBusca =
  | 'referencia_exata'
  | 'referencia_ordinal'
  | 'frase_exata_enunciado'
  | 'palavras_enunciado'
  | 'palavras_alternativas'
  | 'filtro_estrutural'

export interface TrechoDestaque {
  readonly inicio: number
  readonly fim: number
}

export interface ResultadoBuscaQuestao {
  readonly registro: RegistroBuscaQuestao
  readonly pontuacao: number
  readonly motivoMatch: MotivoMatchBusca
  readonly trechosDestaque: readonly TrechoDestaque[]
}

export interface ContagemFacetas<T extends string | number> {
  readonly valor: T
  readonly quantidade: number
}

export interface FacetasDisponiveis {
  readonly anos: readonly ContagemFacetas<number>[]
  readonly provasCodigo: readonly ContagemFacetas<string>[]
  readonly temas: readonly ContagemFacetas<string>[]
  readonly graus: readonly ContagemFacetas<5 | 6 | 7>[]
  readonly totalComFigura: number
}

export function filtroQuestoesPadrao(exames: readonly SlugExame[] = []): FiltroQuestoes {
  return {
    exames,
    consulta: '',
    provaCodigo: null,
    ano: null,
    numeroQuestao: null,
    temaId: null,
    graus: [],
    apenasComFigura: false,
    statusEstudo: 'todas',
    ordenacao: 'relevancia',
  }
}
