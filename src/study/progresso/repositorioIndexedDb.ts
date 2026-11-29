/**
 * Adaptador assíncrono em IndexedDB para o `RepositorioEstudo` compartilhado entre Portal e Jogos.
 *
 * Isolado atrás da porta `RepositorioEstudo`:
 *  - Preserva inviolavelmente `NOME_IDB_ESTUDO = 'ld_ilha_estudo_v2'` e as 4 object stores
 *    (`eventos`, `perfis`, `historico_itens`, `meta`) para manter 100% dos dados existentes dos usuários.
 *  - Qualquer falha (aba privada restritiva, cota cheia, `typeof indexedDB === 'undefined'` no Node,
 *    timeout ou erro de transação) cai silenciosamente em `criarRepositorioMemoria()` sem lançar.
 *  - Migra `ld_ilha_caderno_v1` na primeira abertura sem apagar a chave v1 (rollback seguro).
 *  - Barramento local + `BroadcastChannel` opcional sincronizam imediatamente Portal, LogicBattle e demais jogos.
 */
import { carregarCaderno } from '../../games/LogicBattle/ilha/cadernoDeEstudo'
import { armazenamentoDoNavegador, type ArmazenamentoSimples } from '../../games/LogicBattle/ilha/memoriaDeContas'
import {
  aplicarEventoNoEstado,
  CHAVE_MIGRADA_V1,
  criarRepositorioMemoria,
  estadoEstudoVazio,
  LIMITE_EVENTOS_MEMORIA,
  migrarCadernoV1ParaEstado,
  type EstadoEstudoLocal,
  type EventoEstudo,
  type PerfilTema,
  type RegistroItemEstudo,
  type RepositorioEstudo,
} from './repositorioEstudo'

export const NOME_IDB_ESTUDO = 'ld_ilha_estudo_v2'
const VERSAO_IDB = 1
const STORES = ['eventos', 'perfis', 'historico_itens', 'meta'] as const
const CANAL_SYNC_NOME = 'heisslab_estudo_sync_v1'

type AssinanteProgresso = (estado: EstadoEstudoLocal) => void

const assinantesLocais = new Set<AssinanteProgresso>()
const ID_INSTANCIA_ABA = `tab_${Math.random().toString(36).slice(2)}`
let canalBroadcast: BroadcastChannel | null = null
let repositorioCompartilhadoSingleton: RepositorioEstudo | null = null

function garantirCanalBroadcast(): BroadcastChannel | null {
  if (canalBroadcast || typeof globalThis.BroadcastChannel !== 'function') return canalBroadcast
  try {
    canalBroadcast = new globalThis.BroadcastChannel(CANAL_SYNC_NOME)
  } catch {
    canalBroadcast = null
  }
  return canalBroadcast
}

function notificarAssinantes(estado: EstadoEstudoLocal, transmitirAbas: boolean): void {
  for (const fn of assinantesLocais) {
    try {
      fn(estado)
    } catch {
      // Assinante com erro não pode quebrar o barramento
    }
  }
  if (transmitirAbas) {
    try {
      garantirCanalBroadcast()?.postMessage({ origem: ID_INSTANCIA_ABA, tipo: 'atualizado' })
    } catch {
      // Ignora ambiente sem suporte completo a BroadcastChannel
    }
  }
}

export function assinarMudancasProgresso(listener: AssinanteProgresso): () => void {
  assinantesLocais.add(listener)
  return () => {
    assinantesLocais.delete(listener)
  }
}

function esperarReq<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('IDBRequest falhou'))
  })
}

function esperarTx(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('IDBTransaction falhou'))
    tx.onabort = () => reject(tx.error ?? new Error('IDBTransaction abortada'))
  })
}

function abrirBancoIdb(nomeDb: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(nomeDb, VERSAO_IDB)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains('eventos')) {
        db.createObjectStore('eventos', { autoIncrement: true })
      }
      if (!db.objectStoreNames.contains('perfis')) {
        db.createObjectStore('perfis', { keyPath: 'temaId' })
      }
      if (!db.objectStoreNames.contains('historico_itens')) {
        db.createObjectStore('historico_itens', { keyPath: 'itemId' })
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'chave' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('indexedDB.open falhou'))
    req.onblocked = () => reject(new Error('indexedDB.open bloqueado'))
  })
}

export function criarRepositorioIndexedDb(opcoes?: {
  nomeDb?: string
  storageV1?: ArmazenamentoSimples | null
}): RepositorioEstudo {
  const nomeDb = opcoes?.nomeDb ?? NOME_IDB_ESTUDO
  const ehBancoCompartilhado = nomeDb === NOME_IDB_ESTUDO
  const fallback = criarRepositorioMemoria({ storageV1: opcoes?.storageV1 })
  let db: IDBDatabase | null = null
  let cacheEstado: EstadoEstudoLocal = estadoEstudoVazio()
  let usandoFallback = false
  let promessaInit: Promise<void> | null = null

  async function lerDoBanco(banco: IDBDatabase): Promise<EstadoEstudoLocal> {
    const tx = banco.transaction([...STORES], 'readonly')
    const [eventosRaw, perfisRaw, itensRaw, migradoRaw] = await Promise.all([
      esperarReq(tx.objectStore('eventos').getAll()),
      esperarReq(tx.objectStore('perfis').getAll()),
      esperarReq(tx.objectStore('historico_itens').getAll()),
      esperarReq(tx.objectStore('meta').get(CHAVE_MIGRADA_V1)),
    ])
    const perfis: Record<string, PerfilTema> = {}
    for (const p of perfisRaw as PerfilTema[]) {
      if (p?.temaId) perfis[p.temaId] = p
    }
    const historicoItens: Record<string, RegistroItemEstudo> = {}
    for (const it of itensRaw as RegistroItemEstudo[]) {
      if (it?.itemId) historicoItens[it.itemId] = it
    }
    return {
      versao: 2,
      migradoV1: Boolean((migradoRaw as { valor?: unknown } | undefined)?.valor),
      eventos: (eventosRaw as EventoEstudo[]).slice(-LIMITE_EVENTOS_MEMORIA),
      perfis,
      historicoItens,
    }
  }

  async function persistirMigracaoV1(banco: IDBDatabase, estadoDepois: EstadoEstudoLocal): Promise<void> {
    const tx = banco.transaction(['perfis', 'meta'], 'readwrite')
    const storePerfis = tx.objectStore('perfis')
    for (const p of Object.values(estadoDepois.perfis)) {
      storePerfis.put(p)
    }
    tx.objectStore('meta').put({ chave: CHAVE_MIGRADA_V1, valor: true })
    await esperarTx(tx)
  }

  const inicializar = async (): Promise<void> => {
    if (promessaInit) return promessaInit
    promessaInit = (async () => {
      if (typeof indexedDB === 'undefined') {
        usandoFallback = true
        await fallback.inicializar()
        cacheEstado = await fallback.lerEstado()
        return
      }
      let aberto: IDBDatabase | null = null
      try {
        aberto = await abrirBancoIdb(nomeDb)
        let lido = await lerDoBanco(aberto)
        if (!lido.migradoV1) {
          const storageV1 = opcoes?.storageV1 !== undefined ? opcoes.storageV1 : armazenamentoDoNavegador()
          const cadernoV1 = carregarCaderno(storageV1)
          lido = migrarCadernoV1ParaEstado(cadernoV1, lido)
          await persistirMigracaoV1(aberto, lido)
        }
        db = aberto
        cacheEstado = lido
        if (ehBancoCompartilhado) {
          const canal = garantirCanalBroadcast()
          if (canal && !canal.onmessage) {
            canal.onmessage = (ev: MessageEvent<{ origem?: string }>) => {
              if (!db || ev.data?.origem === ID_INSTANCIA_ABA) return
              void lerDoBanco(db)
                .then((atual) => {
                  cacheEstado = atual
                  notificarAssinantes(atual, false)
                })
                .catch(() => {
                  // Silencioso em erro transitório de leitura entre abas
                })
            }
          }
        }
      } catch {
        aberto?.close()
        usandoFallback = true
        db = null
        await fallback.inicializar()
        cacheEstado = await fallback.lerEstado()
      }
    })()
    return promessaInit
  }

  return {
    inicializar,
    async registrarEvento(evento: EventoEstudo): Promise<void> {
      await inicializar()
      const proximo = aplicarEventoNoEstado(cacheEstado, evento)
      if (proximo === cacheEstado) return
      cacheEstado = proximo
      if (usandoFallback || !db) {
        await fallback.registrarEvento(evento)
        if (ehBancoCompartilhado) notificarAssinantes(cacheEstado, false)
        return
      }
      try {
        const tx = db.transaction(['eventos', 'perfis', 'historico_itens'], 'readwrite')
        tx.objectStore('eventos').add(evento)
        const perfilAtualizado = proximo.perfis[evento.temaId]
        if (perfilAtualizado) tx.objectStore('perfis').put(perfilAtualizado)
        const itemAtualizado = proximo.historicoItens[evento.itemId]
        if (itemAtualizado) tx.objectStore('historico_itens').put(itemAtualizado)
        await esperarTx(tx)
      } catch {
        // Mantém cache em memória ativo mesmo se uma gravação em disco falhar (aba privada/cota)
      }
      if (ehBancoCompartilhado) notificarAssinantes(cacheEstado, true)
    },
    async lerEstado(): Promise<EstadoEstudoLocal> {
      await inicializar()
      if (!usandoFallback && db && ehBancoCompartilhado) {
        try {
          cacheEstado = await lerDoBanco(db)
        } catch {
          // Mantém último snapshot válido
        }
      }
      return usandoFallback ? fallback.lerEstado() : cacheEstado
    },
    async exportarTudoJson(): Promise<string> {
      await inicializar()
      const atual = await this.lerEstado()
      return JSON.stringify(atual, null, 2)
    },
    async apagarTudo(): Promise<void> {
      await inicializar()
      cacheEstado = { ...estadoEstudoVazio(), migradoV1: true }
      await fallback.apagarTudo()
      if (!usandoFallback && db) {
        try {
          const tx = db.transaction([...STORES], 'readwrite')
          tx.objectStore('eventos').clear()
          tx.objectStore('perfis').clear()
          tx.objectStore('historico_itens').clear()
          tx.objectStore('meta').put({ chave: CHAVE_MIGRADA_V1, valor: true })
          await esperarTx(tx)
        } catch {
          // Sem exceções para a UI
        }
      }
      if (ehBancoCompartilhado) notificarAssinantes(cacheEstado, !usandoFallback)
    },
  }
}

export function obterRepositorioEstudoCompartilhado(): RepositorioEstudo {
  if (!repositorioCompartilhadoSingleton) {
    repositorioCompartilhadoSingleton = criarRepositorioIndexedDb()
  }
  return repositorioCompartilhadoSingleton
}

export function resetarRepositorioEstudoCompartilhadoParaTeste(): void {
  repositorioCompartilhadoSingleton = null
  assinantesLocais.clear()
}
