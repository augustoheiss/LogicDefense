import React from 'react'

/**
 * Catálogo declarativo de Sprites 2D estilizados e Bestiário do LogicBattle (16 slots).
 * Alimenta retratos do HUD, Feed de Combate, cards de seleção e o Modal de Bestiário (tecla B).
 *
 * Todos os retratos são vetores SVG ultra-leves (0 KB de rede, nítidos em 24px e 128px)
 * com silhuetas de alto contraste inspiradas em Battlefield Heroes / StarCraft II / AoE IV.
 */

export type IdSpriteBestiario =
  | 'heroi_ataque'
  | 'heroi_tanque'
  | 'heroi_construtor'
  | 'tropa_soldado'
  | 'tropa_arqueiro'
  | 'tropa_lanceiro'
  | 'horda'
  | 'isca'
  | 'sitiante'
  | 'dragao'
  | 'aranha_gigante'
  | 'lobo_sombrio'
  | 'urso_alfa'
  | 'escorpiao_basalto'
  | 'espectro_gelo'
  | 'golem_ouro'

export interface SpecSpriteBestiario {
  readonly id: IdSpriteBestiario
  readonly nomePt: string
  readonly categoria: 'heroi' | 'tropa' | 'inimigo_base' | 'selvagem_noturno' | 'futuro'
  readonly horario: string
  readonly pontoFracoPt: string
  readonly dicaTaticaPt: string
  readonly corFundo: string
  readonly corBorda: string
  readonly corPrincipal: string
  readonly corDetalhe: string
  readonly corOlho: string
  readonly disponivel: boolean
}

export const SPRITES_BESTIARIO: readonly SpecSpriteBestiario[] = [
  {
    id: 'heroi_ataque',
    nomePt: 'Herói de Ataque',
    categoria: 'heroi',
    horario: 'Sempre',
    pontoFracoPt: '—',
    dicaTaticaPt: 'Troque entre Carabina, Escopeta e Sniper (X / Scroll) para explorar críticos 5×.',
    corFundo: '#0f2744',
    corBorda: '#38bdf8',
    corPrincipal: '#2563eb',
    corDetalhe: '#facc15',
    corOlho: '#7dd3fc',
    disponivel: true,
  },
  {
    id: 'heroi_tanque',
    nomePt: 'Herói Tanque',
    categoria: 'heroi',
    horario: 'Núcleo Nv. 1+',
    pontoFracoPt: '—',
    dicaTaticaPt: 'Absorve dano pesado na linha de frente enquanto tropas e torres eliminam a horda.',
    corFundo: '#1e293b',
    corBorda: '#cbd5e1',
    corPrincipal: '#64748b',
    corDetalhe: '#f8fafc',
    corOlho: '#38bdf8',
    disponivel: true,
  },
  {
    id: 'heroi_construtor',
    nomePt: 'Herói Construtor',
    categoria: 'heroi',
    horario: 'Núcleo Nv. 1+',
    pontoFracoPt: '—',
    dicaTaticaPt: 'Use ponto (.) para focar o Construtor ocioso e erguer torres, fogueiras ou reparar obras.',
    corFundo: '#451a03',
    corBorda: '#f59e0b',
    corPrincipal: '#d97706',
    corDetalhe: '#fde047',
    corOlho: '#fef08a',
    disponivel: true,
  },
  {
    id: 'tropa_soldado',
    nomePt: 'Soldado',
    categoria: 'tropa',
    horario: 'Quartel',
    pontoFracoPt: '—',
    dicaTaticaPt: 'Linha de frente equilibrada com escudo. Forte contra Batedores e Lobos.',
    corFundo: '#052e16',
    corBorda: '#22c55e',
    corPrincipal: '#16a34a',
    corDetalhe: '#cbd5e1',
    corOlho: '#86efac',
    disponivel: true,
  },
  {
    id: 'tropa_arqueiro',
    nomePt: 'Arqueiro',
    categoria: 'tropa',
    horario: 'Quartel',
    pontoFracoPt: '—',
    dicaTaticaPt: 'Dispara flechas em arco à distância. Excelente em terrenos elevados (+25% dano).',
    corFundo: '#082f49',
    corBorda: '#38bdf8',
    corPrincipal: '#0284c7',
    corDetalhe: '#fbbf24',
    corOlho: '#bae6fd',
    disponivel: true,
  },
  {
    id: 'tropa_lanceiro',
    nomePt: 'Lanceiro',
    categoria: 'tropa',
    horario: 'Quartel',
    pontoFracoPt: '—',
    dicaTaticaPt: 'Lança longa anti-cerco: segura Sitiantes, Ursos Alfa e Aranhas Gigantes.',
    corFundo: '#3b0764',
    corBorda: '#c084fc',
    corPrincipal: '#7e22ce',
    corDetalhe: '#e2e8f0',
    corOlho: '#e9d5ff',
    disponivel: true,
  },
  {
    id: 'horda',
    nomePt: 'Saqueador da Horda',
    categoria: 'inimigo_base',
    horario: 'Dia & Noite',
    pontoFracoPt: 'Cabeça / Elmo (5×)',
    dicaTaticaPt: 'Um único tiro na cabeça de Carabina ou Sniper elimina instantaneamente.',
    corFundo: '#2c0b0e',
    corBorda: '#ef4444',
    corPrincipal: '#7f1d1d',
    corDetalhe: '#dc2626',
    corOlho: '#ff3b30',
    disponivel: true,
  },
  {
    id: 'isca',
    nomePt: 'Batedor',
    categoria: 'inimigo_base',
    horario: 'Dia & Noite',
    pontoFracoPt: 'Capuz / Rosto (5×)',
    dicaTaticaPt: 'Ágil e sorrateiro. Use Escopeta de perto ou intercepte de longe na luneta.',
    corFundo: '#27121b',
    corBorda: '#fb7185',
    corPrincipal: '#3f3f46',
    corDetalhe: '#be123c',
    corOlho: '#fb7185',
    disponivel: true,
  },
  {
    id: 'sitiante',
    nomePt: 'Aríete Sitiante',
    categoria: 'inimigo_base',
    horario: 'Dia & Noite',
    pontoFracoPt: 'Cabeça acima do escudo (5×)',
    dicaTaticaPt: 'Escudo frontal reduz dano (0,75×). Mire na cabeça ou flanqueie pelas costas!',
    corFundo: '#1c0a14',
    corBorda: '#f97316',
    corPrincipal: '#14121a',
    corDetalhe: '#9f1239',
    corOlho: '#f97316',
    disponivel: true,
  },
  {
    id: 'dragao',
    nomePt: 'Dragão Matemático',
    categoria: 'inimigo_base',
    horario: 'Ondas de Cerco',
    pontoFracoPt: 'Olhos / Focinho (5×)',
    dicaTaticaPt: 'Headshot 5× no focinho arranca 2 a 3 segmentos numerados de uma só vez!',
    corFundo: '#2e1065',
    corBorda: '#f59e0b',
    corPrincipal: '#581c87',
    corDetalhe: '#c084fc',
    corOlho: '#f59e0b',
    disponivel: true,
  },
  {
    id: 'aranha_gigante',
    nomePt: 'Aranha Gigante',
    categoria: 'selvagem_noturno',
    horario: 'Somente à Noite',
    pontoFracoPt: '6 Olhos Frontais HDR (5×)',
    dicaTaticaPt: 'Aplica teia que desacelera. Fogueiras impedem spawn perto da base; dropa +2 Ouro/Madeira.',
    corFundo: '#1a080f',
    corBorda: '#ef4444',
    corPrincipal: '#18181b',
    corDetalhe: '#991b1b',
    corOlho: '#ef4444',
    disponivel: true,
  },
  {
    id: 'lobo_sombrio',
    nomePt: 'Lobo Sombrio',
    categoria: 'selvagem_noturno',
    horario: 'Somente à Noite',
    pontoFracoPt: 'Focinho / Olhos HDR (5×)',
    dicaTaticaPt: 'Caça em matilhas velozes nos flancos escuros. Escopeta devasta de perto; recua ao amanhecer.',
    corFundo: '#0b1829',
    corBorda: '#38bdf8',
    corPrincipal: '#334155',
    corDetalhe: '#64748b',
    corOlho: '#38bdf8',
    disponivel: true,
  },
  {
    id: 'urso_alfa',
    nomePt: 'Urso Alfa das Sombras',
    categoria: 'selvagem_noturno',
    horario: 'Noite 2+',
    pontoFracoPt: 'Cabeça / Focinho (5×)',
    dicaTaticaPt: 'Predador pesado que testa muralhas. Abater rende +4 Ouro, +4 Madeira e +2 Vida!',
    corFundo: '#1c1208',
    corBorda: '#f97316',
    corPrincipal: '#292524',
    corDetalhe: '#78350f',
    corOlho: '#f97316',
    disponivel: true,
  },
  {
    id: 'escorpiao_basalto',
    nomePt: 'Escorpião de Basalto',
    categoria: 'futuro',
    horario: 'Em breve (Basalto/Noite)',
    pontoFracoPt: 'Cabeça / Ferrão (5×)',
    dicaTaticaPt: 'Previsto para expansão de fauna por bioma vulcânico.',
    corFundo: '#2b0d06',
    corBorda: '#fb923c',
    corPrincipal: '#431407',
    corDetalhe: '#ea580c',
    corOlho: '#fde047',
    disponivel: false,
  },
  {
    id: 'espectro_gelo',
    nomePt: 'Espectro da Tundra',
    categoria: 'futuro',
    horario: 'Em breve (Tundra/Noite)',
    pontoFracoPt: 'Núcleo Facial (5×)',
    dicaTaticaPt: 'Previsto para expansão de fauna por bioma congelado.',
    corFundo: '#0c2338',
    corBorda: '#67e8f9',
    corPrincipal: '#164e63',
    corDetalhe: '#a5f3fc',
    corOlho: '#cffafe',
    disponivel: false,
  },
  {
    id: 'golem_ouro',
    nomePt: 'Golem da Serra',
    categoria: 'futuro',
    horario: 'Em breve (Serra/Chefe)',
    pontoFracoPt: 'Gema Frontal (5×)',
    dicaTaticaPt: 'Previsto como chefe raro guardião de veios de ouro.',
    corFundo: '#2e2206',
    corBorda: '#facc15',
    corPrincipal: '#57534e',
    corDetalhe: '#eab308',
    corOlho: '#fef08a',
    disponivel: false,
  },
]

export function spritePorRotulo(rotulo?: string): IdSpriteBestiario {
  const r = (rotulo ?? '').toLowerCase()
  if (r.includes('aranha')) return 'aranha_gigante'
  if (r.includes('lobo')) return 'lobo_sombrio'
  if (r.includes('urso')) return 'urso_alfa'
  if (r.includes('drag')) return 'dragao'
  if (r.includes('sitiante')) return 'sitiante'
  if (r.includes('batedor') || r.includes('isca')) return 'isca'
  if (r.includes('arqueiro')) return 'tropa_arqueiro'
  if (r.includes('lanceiro')) return 'tropa_lanceiro'
  if (r.includes('soldado')) return 'tropa_soldado'
  if (r.includes('tanque')) return 'heroi_tanque'
  if (r.includes('construtor')) return 'heroi_construtor'
  if (r.includes('ataque') || r.includes('herói')) return 'heroi_ataque'
  return 'horda'
}

/**
 * Retrato Sprite vetorial estilizado (nítido de 20px no Feed até 96px no Bestiário).
 */
export const RetratoSpriteSvg: React.FC<{
  readonly id: IdSpriteBestiario
  readonly size?: number
}> = ({ id, size = 36 }) => {
  const spec = SPRITES_BESTIARIO.find((s) => s.id === id) ?? SPRITES_BESTIARIO[0]
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      style={{ flexShrink: 0, borderRadius: 8, display: 'block' }}
    >
      <rect x="2" y="2" width="60" height="60" rx="12" fill={spec.corFundo} stroke={spec.corBorda} strokeWidth="2.5" />
      {id === 'aranha_gigante' ? (
        <g>
          {/* 8 patas articuladas */}
          <path d="M18 34 L8 24 L4 34 M18 38 L7 38 L4 48 M18 42 L10 48 L7 56 M46 34 L56 24 L60 34 M46 38 L57 38 L60 48 M46 42 L54 48 L57 56" stroke={spec.corDetalhe} strokeWidth="3.2" fill="none" strokeLinecap="round" />
          <ellipse cx="32" cy="24" rx="12" ry="10" fill={spec.corPrincipal} stroke={spec.corDetalhe} strokeWidth="2" />
          <circle cx="32" cy="40" r="10" fill={spec.corPrincipal} stroke={spec.corBorda} strokeWidth="1.8" />
          {/* 6 olhos vermelhos brilhantes */}
          <circle cx="27" cy="39" r="2.6" fill={spec.corOlho} />
          <circle cx="37" cy="39" r="2.6" fill={spec.corOlho} />
          <circle cx="30" cy="43" r="1.8" fill={spec.corOlho} />
          <circle cx="34" cy="43" r="1.8" fill={spec.corOlho} />
          <circle cx="24" cy="42" r="1.4" fill={spec.corOlho} />
          <circle cx="40" cy="42" r="1.4" fill={spec.corOlho} />
        </g>
      ) : id === 'lobo_sombrio' ? (
        <g>
          <polygon points="16,32 14,12 26,22" fill={spec.corPrincipal} stroke={spec.corBorda} strokeWidth="1.5" />
          <polygon points="48,32 50,12 38,22" fill={spec.corPrincipal} stroke={spec.corBorda} strokeWidth="1.5" />
          <polygon points="16,28 32,20 48,28 42,48 32,54 22,48" fill={spec.corPrincipal} stroke={spec.corDetalhe} strokeWidth="1.8" />
          <polygon points="26,38 38,38 32,52" fill={spec.corDetalhe} />
          <polygon points="22,32 29,34 25,36" fill={spec.corOlho} />
          <polygon points="42,32 35,34 39,36" fill={spec.corOlho} />
          <circle cx="32" cy="48" r="2.5" fill="#090d16" />
        </g>
      ) : id === 'urso_alfa' ? (
        <g>
          <circle cx="18" cy="20" r="7" fill={spec.corPrincipal} stroke={spec.corDetalhe} strokeWidth="2" />
          <circle cx="46" cy="20" r="7" fill={spec.corPrincipal} stroke={spec.corDetalhe} strokeWidth="2" />
          <rect x="14" y="20" width="36" height="32" rx="14" fill={spec.corPrincipal} stroke={spec.corBorda} strokeWidth="2" />
          <ellipse cx="32" cy="42" rx="10" ry="8" fill={spec.corDetalhe} />
          <circle cx="24" cy="31" r="2.8" fill={spec.corOlho} />
          <circle cx="40" cy="31" r="2.8" fill={spec.corOlho} />
          <polygon points="28,44 36,44 32,49" fill="#090d16" />
        </g>
      ) : id === 'dragao' ? (
        <g>
          <path d="M18 22 L10 10 L26 18 M46 22 L54 10 L38 18" stroke={spec.corDetalhe} strokeWidth="3.5" fill="none" strokeLinecap="round" />
          <polygon points="16,26 32,16 48,26 44,46 32,54 20,46" fill={spec.corPrincipal} stroke={spec.corBorda} strokeWidth="2" />
          <polygon points="22,32 29,34 24,37" fill={spec.corOlho} />
          <polygon points="42,32 35,34 40,37" fill={spec.corOlho} />
          <path d="M26 45 L32 49 L38 45" stroke="#fde047" strokeWidth="2.4" fill="none" />
        </g>
      ) : (
        <g>
          {/* Silhueta heroica/tropa/inimigo com ombreiras, elmo e visor */}
          <path d="M12 58 Q14 40 32 40 Q50 40 52 58 Z" fill={spec.corPrincipal} stroke={spec.corDetalhe} strokeWidth="2" />
          <circle cx="32" cy="28" r="12" fill={spec.categoria === 'inimigo_base' ? '#18181b' : '#f5d0a9'} />
          <path d="M19 26 Q32 10 45 26 L44 31 Q32 25 20 31 Z" fill={spec.corDetalhe} stroke={spec.corBorda} strokeWidth="1.5" />
          {id === 'horda' || id === 'sitiante' ? (
            <path d="M19 22 L12 12 M45 22 L52 12" stroke={spec.corBorda} strokeWidth="3" strokeLinecap="round" />
          ) : null}
          <rect x="24" y="27" width="16" height="4" rx="2" fill={spec.corOlho} />
        </g>
      )}
    </svg>
  )
}
