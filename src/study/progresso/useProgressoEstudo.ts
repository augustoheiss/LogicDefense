/**
 * Hook React compartilhado entre Portal (/repositorio/{enem,senai,etec}) e jogos do Heiss-Lab
 * para leitura e gravação sincronizada no banco local-first `ld_ilha_estudo_v2`.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  estadoEstudoVazio,
  type EstadoEstudoLocal,
  type EventoEstudo,
  type SuperficieEstudo,
} from './repositorioEstudo'
import {
  assinarMudancasProgresso,
  obterRepositorioEstudoCompartilhado,
} from './repositorioIndexedDb'

export interface ProgressoEstudoHook {
  readonly estado: EstadoEstudoLocal
  readonly carregado: boolean
  readonly registrarEvento: (evento: EventoEstudo) => Promise<void>
  readonly exportarJson: () => Promise<string>
  readonly apagarTudo: () => Promise<void>
}

export function useProgressoEstudo(superficie: SuperficieEstudo): ProgressoEstudoHook {
  const [estado, setEstado] = useState<EstadoEstudoLocal>(() => estadoEstudoVazio())
  const [carregado, setCarregado] = useState(false)
  const montadoRef = useRef(true)

  useEffect(() => {
    montadoRef.current = true
    const repo = obterRepositorioEstudoCompartilhado()

    void repo
      .lerEstado()
      .then((atual) => {
        if (!montadoRef.current) return
        setEstado(atual)
        setCarregado(true)
      })
      .catch(() => {
        if (montadoRef.current) setCarregado(true)
      })

    const desassinar = assinarMudancasProgresso((novoEstado) => {
      if (montadoRef.current) setEstado(novoEstado)
    })

    return () => {
      montadoRef.current = false
      desassinar()
    }
  }, [])

  const registrarEvento = useCallback(
    async (evento: EventoEstudo) => {
      const repo = obterRepositorioEstudoCompartilhado()
      const eventoComSuperficie: EventoEstudo = evento.superficie
        ? evento
        : { ...evento, superficie }
      await repo.registrarEvento(eventoComSuperficie)
      const atualizado = await repo.lerEstado()
      if (montadoRef.current) setEstado(atualizado)
    },
    [superficie],
  )

  const exportarJson = useCallback(async () => {
    return obterRepositorioEstudoCompartilhado().exportarTudoJson()
  }, [])

  const apagarTudo = useCallback(async () => {
    const repo = obterRepositorioEstudoCompartilhado()
    await repo.apagarTudo()
    const atualizado = await repo.lerEstado()
    if (montadoRef.current) setEstado(atualizado)
  }, [])

  return { estado, carregado, registrarEvento, exportarJson, apagarTudo }
}
