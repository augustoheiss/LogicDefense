import React, { useState } from 'react'
import { RetratoSpriteSvg, SPRITES_BESTIARIO, type SpecSpriteBestiario } from './spritesBestiario'

export interface BestiarioModalProps {
  readonly aberto: boolean
  readonly onFechar: () => void
}

type FiltroBestiario = 'todos' | 'inimigo_base' | 'selvagem_noturno' | 'aliados'

/**
 * Guia ilustrado / Bestiário de Sprites do LogicBattle (tecla B).
 * Mostra cada herói, tropa, inimigo e criatura noturna selvagem com retrato,
 * horário de aparição, ponto fraco 5× e dica tática.
 */
export const BestiarioModal: React.FC<BestiarioModalProps> = ({ aberto, onFechar }) => {
  const [filtro, setFiltro] = useState<FiltroBestiario>('todos')
  if (!aberto) return null

  const lista = SPRITES_BESTIARIO.filter((item: SpecSpriteBestiario) => {
    if (filtro === 'todos') return true
    if (filtro === 'aliados') return item.categoria === 'heroi' || item.categoria === 'tropa'
    return item.categoria === filtro
  })

  return (
    <div className="ilha-modal ilha-bestiario-modal" role="dialog" aria-label="Bestiário e Sprites" data-testid="ilha-bestiario-modal">
      <div className="ilha-bestiario-topo">
        <div>
          <h3>Bestiário &amp; Guia Tático</h3>
          <p>Pontos fracos 5× em 1ª/3ª pessoa, fauna noturna e unidades aliadas</p>
        </div>
        <button type="button" className="ilha-fechar" onClick={onFechar}>
          Fechar (Esc)
        </button>
      </div>
      <div className="ilha-bestiario-abas">
        {(
          [
            ['todos', 'Todos (16)'],
            ['selvagem_noturno', 'Fauna Noturna'],
            ['inimigo_base', 'Inimigos da Base'],
            ['aliados', 'Heróis & Tropas'],
          ] as const
        ).map(([id, rotulo]) => (
          <button
            key={id}
            type="button"
            className={filtro === id ? 'ilha-chip ativo' : 'ilha-chip'}
            onClick={() => setFiltro(id)}
          >
            {rotulo}
          </button>
        ))}
      </div>
      <div className="ilha-bestiario-grade">
        {lista.map((item) => (
          <div
            key={item.id}
            className={item.disponivel ? 'ilha-bestiario-card' : 'ilha-bestiario-card futuro'}
          >
            <RetratoSpriteSvg id={item.id} size={52} />
            <div className="ilha-bestiario-info">
              <strong>{item.nomePt}</strong>
              <span className="ilha-bestiario-meta">
                {item.horario} · Alvo: <em>{item.pontoFracoPt}</em>
              </span>
              <p>{item.dicaTaticaPt}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
