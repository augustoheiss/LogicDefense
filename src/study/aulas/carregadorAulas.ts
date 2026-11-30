/**
 * Carregador lazy com cache por prova para os 57 chunks de aulas (`public/aulas/{exame}/{prova}.json`).
 * Espelha a estratégia de `carregadorAcervo.ts`, mantendo 0 KB adicionais no bundle do Vite.
 */
import type { LeitorJsonAcervo } from '../../games/LogicBattle/ilha/estudo/carregadorAcervo'
import type { AulaQuestaoCompilada, PacoteAulasJson } from './contratosAulas'

let adaptadorAulas: LeitorJsonAcervo | null = null
const cachePacotesAulas = new Map<string, Promise<PacoteAulasJson>>()

async function fetchJsonPadrao(urlRelativa: string): Promise<unknown> {
  if (typeof globalThis.fetch !== 'function') {
    throw new Error(`fetch indisponível para carregar ${urlRelativa}`)
  }
  const resp = await globalThis.fetch(urlRelativa)
  if (!resp.ok) {
    throw new Error(`Falha HTTP ${resp.status} ao carregar ${urlRelativa}`)
  }
  return resp.json()
}

function obterLeitor(): LeitorJsonAcervo {
  return adaptadorAulas ?? fetchJsonPadrao
}

export function configurarAdaptadorAulas(leitor: LeitorJsonAcervo | null): void {
  adaptadorAulas = leitor
  limparCacheAulas()
}

export function limparCacheAulas(): void {
  cachePacotesAulas.clear()
}

export function resolverChunkUrlAula(chunkUrlQuestao: string): string {
  return chunkUrlQuestao.replace(/^\/questoes\//, '/aulas/')
}

export async function carregarPacoteAulas(chunkUrlAula: string): Promise<PacoteAulasJson> {
  let existente = cachePacotesAulas.get(chunkUrlAula)
  if (!existente) {
    existente = obterLeitor()(chunkUrlAula)
      .then((raw) => {
        const pacote = raw as PacoteAulasJson | null
        if (!pacote || pacote.versao !== 1 || !pacote.itens || typeof pacote.itens !== 'object') {
          throw new Error(`Pacote de aulas inválido em ${chunkUrlAula}`)
        }
        return pacote
      })
      .catch((erro) => {
        cachePacotesAulas.delete(chunkUrlAula)
        throw erro
      })
    cachePacotesAulas.set(chunkUrlAula, existente)
  }
  return existente
}

export async function carregarAulaPorQuestao(entrada: {
  readonly id: string
  readonly chunkUrl: string
}): Promise<AulaQuestaoCompilada> {
  const urlAula = resolverChunkUrlAula(entrada.chunkUrl)
  const pacote = await carregarPacoteAulas(urlAula)
  const aula = pacote.itens[entrada.id]
  if (!aula) {
    throw new Error(`Aula da questão ${entrada.id} não encontrada em ${urlAula}`)
  }
  return aula
}
