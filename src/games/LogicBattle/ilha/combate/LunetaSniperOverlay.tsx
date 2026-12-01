import React from 'react'
import type { ResultadoMiraAtlas } from './tiroNoAtlas'

export interface LunetaSniperOverlayProps {
  readonly ativa: boolean
  readonly rotuloZoom: string
  readonly mira: ResultadoMiraAtlas
  readonly cenaI: number
  readonly cenaJ: number
  readonly folegoPreso: boolean
  readonly folegoRatio: number
}

/**
 * Overlay telescópico da Sniper (`3× / 6× / 10×`) com retícula mil-dot, telêmetro em metros,
 * coordenada do minimapa visado (até 2 minimapas de distância), selo `CABEÇA 5×` e barra de fôlego.
 * Totalmente `pointer-events: none`.
 */
export const LunetaSniperOverlay: React.FC<LunetaSniperOverlayProps> = ({
  ativa,
  rotuloZoom,
  mira,
  cenaI,
  cenaJ,
  folegoPreso,
  folegoRatio,
}) => {
  if (!ativa) return null
  const ehCritico = mira.estado === 'critico'
  const ehAlvo = mira.estado === 'alvo'
  const corLinha = ehCritico ? '#f43f5e' : ehAlvo ? '#facc15' : 'rgba(226, 232, 240, 0.85)'
  const mapaRemoto =
    mira.mapaAlvo && (mira.mapaAlvo.i !== cenaI || mira.mapaAlvo.j !== cenaJ)
      ? `MAPA (${mira.mapaAlvo.i}, ${mira.mapaAlvo.j})`
      : `MAPA (${cenaI}, ${cenaJ})`

  return (
    <div className="ilha-luneta-sniper" data-testid="ilha-luneta-sniper">
      <svg className="ilha-luneta-svg" viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMid slice">
        <defs>
          <mask id="ilha-luneta-mascara">
            <rect x="0" y="0" width="1000" height="1000" fill="white" />
            <circle cx="500" cy="500" r="370" fill="black" />
          </mask>
        </defs>
        {/* Máscara preta periférica da lente */}
        <rect x="0" y="0" width="1000" height="1000" fill="rgba(2, 6, 16, 0.94)" mask="url(#ilha-luneta-mascara)" />
        {/* Aro óptico */}
        <circle cx="500" cy="500" r="370" fill="none" stroke="rgba(56, 189, 248, 0.45)" strokeWidth="3" />
        <circle cx="500" cy="500" r="364" fill="none" stroke="rgba(15, 23, 42, 0.9)" strokeWidth="8" />
        {/* Eixos Mil-Dot */}
        <line x1="130" y1="500" x2="482" y2="500" stroke={corLinha} strokeWidth="1.5" />
        <line x1="518" y1="500" x2="870" y2="500" stroke={corLinha} strokeWidth="1.5" />
        <line x1="500" y1="130" x2="500" y2="482" stroke={corLinha} strokeWidth="1.5" />
        <line x1="500" y1="518" x2="500" y2="870" stroke={corLinha} strokeWidth="1.5" />
        {/* Marcas Mil-Dot */}
        {[-180, -120, -60, 60, 120, 180].map((off) => (
          <g key={off}>
            <line x1={500 + off} y1="493" x2={500 + off} y2="507" stroke={corLinha} strokeWidth="1.6" />
            <line x1="493" y1={500 + off} x2="507" y2={500 + off} stroke={corLinha} strokeWidth="1.6" />
          </g>
        ))}
        {/* Ponto central cirúrgico */}
        <circle cx="500" cy="500" r={ehCritico ? 5.5 : 3.2} fill={corLinha} />
        {ehCritico && (
          <circle cx="500" cy="500" r="14" fill="none" stroke="#facc15" strokeWidth="2.2" />
        )}
      </svg>

      {/* Telemetria óptica */}
      <div className="ilha-luneta-hud-topo">
        <span className="ilha-luneta-chip">ZOOM {rotuloZoom}</span>
        <span className="ilha-luneta-chip">{mapaRemoto}</span>
        <span className="ilha-luneta-chip">
          {mira.distancia !== null ? `DIST ${mira.distancia.toFixed(0)} m` : 'DIST ---'}
        </span>
      </div>

      {ehCritico && (
        <div className="ilha-luneta-critico" data-testid="ilha-luneta-critico">
          🎯 PONTO FRACO · 5× CRÍTICO {mira.nomeAlvo ? `(${mira.nomeAlvo})` : ''}
        </div>
      )}

      <div className="ilha-luneta-hud-rodape">
        <span>Scroll: Zoom · Shift: {folegoPreso ? 'Estabilizado' : 'Prender fôlego'} · RMB: Sair</span>
        <div className="ilha-luneta-folego">
          <div style={{ width: `${Math.round(Math.max(0, Math.min(1, folegoRatio)) * 100)}%` }} />
        </div>
      </div>
    </div>
  )
}
