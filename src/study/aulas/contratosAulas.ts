/**
 * Contratos puros da biblioteca de aulas comentadas (1.452 master-plans compilados).
 *
 * FRONTEIRA DE BUNDLE INVIOLÁVEL: este namespace (`src/study/aulas/`) é 100% browser-safe
 * e não importa nenhum código 3D (Three.js, Rapier ou IlhaRua).
 */
import type { SlugExame } from '../questoes/contratosBusca'

export interface ExercicioRelampago {
  readonly perguntaMd: string
  readonly respostaMd: string | null
}

export interface CamadaConceitoAula {
  readonly aberturaMd: string
  readonly armadilhaMd: string
  readonly conceitoMd: string
  readonly vidaRealMd: string
  readonly filosofiaMd: string
  readonly pensadorTitulo?: string
}

export interface CamadaResolucaoAula {
  readonly resolucaoMd: string
  readonly autopsiaMd: string
  readonly sinceridadeMd: string
  readonly exerciciosRelampago: readonly ExercicioRelampago[]
  readonly recapMd: string
}

export interface AulaQuestaoCompilada {
  readonly id: string
  readonly temaId: string
  readonly duracaoMin: number
  readonly erroMaisDerrubaPt: string
  readonly objetivoPt: string
  readonly conceito: CamadaConceitoAula
  readonly resolucao: CamadaResolucaoAula
}

export interface PacoteAulasJson {
  readonly versao: 1
  readonly exame: SlugExame
  readonly provaCodigo: string
  readonly itens: Readonly<Record<string, AulaQuestaoCompilada>>
}

export interface EntradaManifestoChunkAula {
  readonly exame: SlugExame
  readonly provaCodigo: string
  readonly url: string
  readonly totalItens: number
  readonly bytesCru: number
  readonly bytesGzip: number
}

export interface ManifestoAulas {
  readonly versao: 1
  readonly geradoEmIso: string
  readonly totalAulas: number
  readonly totalChunks: number
  readonly totaisPorExame: Readonly<Record<SlugExame, number>>
  readonly chunks: readonly EntradaManifestoChunkAula[]
}

export interface ApostilaRelacionada {
  readonly slug: string
  readonly titulo: string
}

/**
 * Mapeia os temas de questões oficiais às apostilas teóricas correspondentes em `/repositorio/:slug`.
 * Todos os slugs pertencem a `lessonPlans` em `src/data/content.ts`.
 */
export const APOSTILA_POR_TEMA: Readonly<Record<string, ApostilaRelacionada>> = {
  enem_razoes_escalas: {
    slug: 'regra-de-ouro-1',
    titulo: 'A Regra de Ouro: Proporção Direta e o Equilíbrio',
  },
  divisao_por_fracao: {
    slug: 'regra-de-ouro-1',
    titulo: 'A Regra de Ouro: Proporção Direta e o Equilíbrio',
  },
  enem_porcentagem_financeira: {
    slug: 'magica-porcentagem',
    titulo: 'O Universo em 100 Partes: A Mágica da Porcentagem',
  },
  enem_aritmetica_ciclos: {
    slug: 'segredo-divisores',
    titulo: 'O Segredo dos Números: Por Que o Mundo é Dividido Assim?',
  },
  divisao_euclidiana_resto: {
    slug: 'segredo-divisores',
    titulo: 'O Segredo dos Números: Por Que o Mundo é Dividido Assim?',
  },
  notacao_milhar: {
    slug: 'matematica-elegante-recuperacao',
    titulo: 'Recuperação: Matemática Elegante e Cálculo Mental',
  },
  enem_funcoes_sequencias: {
    slug: 'equacao-balanca',
    titulo: 'O Segredo da Balança: A Filosofia do Sinal de Igual',
  },
  enem_geometria_medidas: {
    slug: 'quadrados-perfeitos-ajustes',
    titulo: 'Avançado 2: Quadrados Perfeitos e Ajustes Finos',
  },
}

export function obterApostilaSugeridaParaTema(temaId: string): ApostilaRelacionada | null {
  return APOSTILA_POR_TEMA[temaId] ?? null
}
