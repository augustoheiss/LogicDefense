/**
 * PvPScoreboardModal — Post-Match Summary + "Caderno do Oráculo" Mental Math Recap
 */

import { useState } from 'react';
import { formatPower } from '../utils';
import type { PvPMatchOverPayload, PvPTeam } from './pvpTypes';

interface PvPScoreboardModalProps {
  result: PvPMatchOverPayload;
  myPeerId: string | null;
  myTeam: PvPTeam;
  isHost: boolean;
  isQuickPlay?: boolean;
  onRematch: () => void;
  onNextQuickPlay?: () => void;
  onExit: () => void;
}

export function PvPScoreboardModal({
  result,
  myPeerId,
  myTeam,
  isHost,
  isQuickPlay = false,
  onRematch,
  onNextQuickPlay,
  onExit,
}: PvPScoreboardModalProps) {
  const [tab, setTab] = useState<'board' | 'recap'>('board');
  const iWon = result.winnerTeam === myTeam;
  const wrongRecaps = result.recap.filter((r) => !r.isCorrect);

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 60,
        background: 'rgba(2, 6, 23, 0.86)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        style={{
          width: 'min(820px, 100%)',
          maxHeight: '90vh',
          overflowY: 'auto',
          background: 'linear-gradient(180deg, #0b1124 0%, #050814 100%)',
          border: `2px solid ${iWon ? '#fde047' : '#c084fc'}`,
          borderRadius: 18,
          padding: 22,
          color: '#f8fafc',
          boxShadow: '0 24px 64px rgba(0,0,0,0.75)',
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: 16 }}>
          <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: '0.2em', color: iWon ? '#fde047' : '#f472b6' }}>
            {result.winnerTeam === 0 ? '☀️ VITÓRIA DO TIME SOLAR' : '🔮 VITÓRIA DO TIME OBSIDIANA'}
          </div>
          <h3 style={{ margin: '4px 0 6px', fontSize: 30, fontWeight: 900, fontFamily: "'Cinzel', Georgia, serif" }}>
            {iWon ? '🏆 VITÓRIA NA ARENA!' : '⚔️ FIM DA BATALHA!'}
          </h3>
          <div style={{ fontSize: 13, color: '#cbd5e1' }}>{result.reason}</div>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 18, marginTop: 10, fontSize: 14, fontWeight: 900 }}>
            <span style={{ color: '#38bdf8' }}>☀️ Solar: {formatPower(result.scores[0])} (Núcleo {result.coresHp[0]})</span>
            <span style={{ color: '#64748b' }}>vs</span>
            <span style={{ color: '#c084fc' }}>🔮 Obsidiana: {formatPower(result.scores[1])} (Núcleo {result.coresHp[1]})</span>
          </div>
        </div>

        {/* Tabs */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
          <button
            type="button"
            onClick={() => setTab('board')}
            style={{
              flex: 1,
              padding: '9px 12px',
              borderRadius: 9,
              border: `1px solid ${tab === 'board' ? '#38bdf8' : '#334155'}`,
              background: tab === 'board' ? 'rgba(56,189,248,0.2)' : 'rgba(15,23,42,0.7)',
              color: tab === 'board' ? '#7dd3fc' : '#94a3b8',
              fontWeight: 800,
              fontSize: 12,
              cursor: 'pointer',
            }}
          >
            🏆 Placar da Partida ({result.scoreboard.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('recap')}
            style={{
              flex: 1,
              padding: '9px 12px',
              borderRadius: 9,
              border: `1px solid ${tab === 'recap' ? '#fde047' : '#334155'}`,
              background: tab === 'recap' ? 'rgba(251,191,36,0.2)' : 'rgba(15,23,42,0.7)',
              color: tab === 'recap' ? '#fde68a' : '#94a3b8',
              fontWeight: 800,
              fontSize: 12,
              cursor: 'pointer',
            }}
          >
            🧠 Caderno do Oráculo ({result.recap.length} contas · {wrongRecaps.length} p/ revisar)
          </button>
        </div>

        {tab === 'board' ? (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ color: '#94a3b8', borderBottom: '1px solid #1e293b', textAlign: 'left' }}>
                  <th style={{ padding: '6px 8px' }}>Jogador</th>
                  <th style={{ padding: '6px 8px' }}>Time</th>
                  <th style={{ padding: '6px 8px' }}>Poder</th>
                  <th style={{ padding: '6px 8px' }}>K / D / A</th>
                  <th style={{ padding: '6px 8px' }}>Contas</th>
                  <th style={{ padding: '6px 8px' }}>Núcleo</th>
                </tr>
              </thead>
              <tbody>
                {result.scoreboard.map((row) => (
                  <tr
                    key={row.id}
                    style={{
                      background: row.id === myPeerId ? 'rgba(74, 222, 128, 0.12)' : undefined,
                      borderBottom: '1px solid rgba(30,41,59,0.65)',
                    }}
                  >
                    <td style={{ padding: '7px 8px', fontWeight: 800 }}>
                      {row.nick} {row.id === myPeerId ? '⭐' : ''}
                    </td>
                    <td style={{ padding: '7px 8px', color: row.team === 0 ? '#38bdf8' : '#c084fc', fontWeight: 700 }}>
                      {row.team === 0 ? '☀️ Solar' : '🔮 Obsidiana'}
                    </td>
                    <td style={{ padding: '7px 8px', color: '#4ade80', fontWeight: 900 }}>{formatPower(row.power)}</td>
                    <td style={{ padding: '7px 8px' }}>{row.kills} / {row.deaths} / {row.assists}</td>
                    <td style={{ padding: '7px 8px', color: '#fde047', fontWeight: 700 }}>
                      {row.mathCorrect}/{row.mathTotal}
                    </td>
                    <td style={{ padding: '7px 8px', color: '#f472b6' }}>{row.coreDamage}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 340, overflowY: 'auto' }}>
            {result.recap.length === 0 ? (
              <div style={{ fontSize: 13, color: '#94a3b8', textAlign: 'center', padding: 20 }}>
                Você ainda não respondeu contas nesta partida. Toque nas Runas coloridas no chão para ficar gigante!
              </div>
            ) : (
              result.recap.map((item, idx) => (
                <div
                  key={`${item.qid}-${idx}`}
                  style={{
                    background: 'rgba(15, 23, 42, 0.85)',
                    border: `1px solid ${item.isCorrect ? 'rgba(52,211,153,0.45)' : 'rgba(248,113,113,0.6)'}`,
                    borderRadius: 11,
                    padding: '10px 12px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                    <strong style={{ fontSize: 15 }}>
                      {item.isCorrect ? '✅' : '❌'} {item.expression} = <span style={{ color: '#4ade80' }}>{item.correctLabel}</span>
                    </strong>
                    <span style={{ fontSize: 10, fontWeight: 800, color: '#fde047' }}>
                      Tier {item.tier} · {item.lensTitle}
                    </span>
                  </div>
                  {!item.isCorrect && item.chosenLabel && (
                    <div style={{ fontSize: 11, color: '#fca5a5', marginTop: 2 }}>
                      Você marcou: {item.chosenLabel} {item.trapNote ? `(${item.trapNote})` : ''}
                    </div>
                  )}
                  <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 3 }}>
                    {item.methods.map((m, mi) => (
                      <div key={mi} style={{ fontSize: 11, color: '#cbd5e1' }}>
                        <strong style={{ color: '#7dd3fc' }}>{m.badge}:</strong> {m.summary}
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* Footer buttons */}
        <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginTop: 18, flexWrap: 'wrap' }}>
          {isQuickPlay && onNextQuickPlay && (
            <button
              type="button"
              onClick={onNextQuickPlay}
              style={{
                background: 'linear-gradient(135deg, #f59e0b, #ec4899)',
                color: '#ffffff',
                border: 'none',
                borderRadius: 10,
                padding: '10px 20px',
                fontSize: 13,
                fontWeight: 900,
                cursor: 'pointer',
              }}
            >
              ⚡ Próxima Partida Rápida
            </button>
          )}
          {isHost && (
            <button
              type="button"
              onClick={onRematch}
              style={{
                background: 'linear-gradient(135deg, #22c55e, #0ea5e9)',
                color: '#020617',
                border: 'none',
                borderRadius: 10,
                padding: '10px 20px',
                fontSize: 13,
                fontWeight: 900,
                cursor: 'pointer',
              }}
            >
              🔄 Revanche na Mesma Sala!
            </button>
          )}
          <button
            type="button"
            onClick={onExit}
            style={{
              background: 'rgba(148,163,184,0.16)',
              border: '1px solid #475569',
              color: '#f1f5f9',
              borderRadius: 10,
              padding: '10px 20px',
              fontSize: 13,
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            🏠 Sair da Arena
          </button>
        </div>
      </div>
    </div>
  );
}
