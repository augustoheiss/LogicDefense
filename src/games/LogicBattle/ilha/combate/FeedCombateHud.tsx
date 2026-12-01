import React from 'react'

export interface ItemFeedCombate {
  readonly id: number
  readonly texto: string
  readonly critico: boolean
  readonly aliado: boolean
  readonly criadoEmMs: number
}

export interface FeedCombateHudProps {
  readonly itens: readonly ItemFeedCombate[]
}

/**
 * Feed tático discreto de abates e críticos 5× no canto superior esquerdo (inspirado em 4:09.5–4:26).
 * `pointer-events: none` absoluto: nunca intercepta cliques nem interfere no contrato de HUD.
 */
export const FeedCombateHud: React.FC<FeedCombateHudProps> = ({ itens }) => {
  if (itens.length === 0) return null
  return (
    <div className="ilha-feed-combate" aria-live="polite" data-testid="ilha-feed-combate">
      {itens.map((item) => (
        <div
          key={item.id}
          className={
            item.critico
              ? 'ilha-feed-linha critico'
              : item.aliado
                ? 'ilha-feed-linha aliado'
                : 'ilha-feed-linha inimigo'
          }
        >
          {item.texto}
        </div>
      ))}
    </div>
  )
}
