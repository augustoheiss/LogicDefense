import React from 'react'
import { type IdSpriteBestiario, RetratoSpriteSvg } from '../visual/spritesBestiario'

export interface ItemFeedCombate {
  readonly id: number
  readonly texto: string
  readonly critico: boolean
  readonly aliado: boolean
  readonly criadoEmMs: number
  readonly spriteAlvo?: IdSpriteBestiario
}

export interface FeedCombateHudProps {
  readonly itens: readonly ItemFeedCombate[]
}

/**
 * Feed tático discreto de abates e críticos 5× no canto superior esquerdo (com mini-sprite do alvo).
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
          {item.spriteAlvo && <RetratoSpriteSvg id={item.spriteAlvo} size={20} />}
          <span>{item.texto}</span>
        </div>
      ))}
    </div>
  )
}
