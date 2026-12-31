/**
 * PvPLobbyModal — Create / Join / Team Select / Bots / Classroom 15v15 Lobby
 */

import { useEffect, useState } from 'react';
import { listOpenPvPRooms } from './pvpClient';
import type { PvPPreset, PvPRoomSummary, PvPRosterMember, PvPTeam } from './pvpTypes';

interface PvPLobbyModalProps {
  nickname: string;
  onChangeNickname: (nick: string) => void;
  room: PvPRoomSummary | null;
  roster: PvPRosterMember[];
  myPeerId: string | null;
  isHost: boolean;
  busy: boolean;
  error: string | null;
  onCreateRoom: (opts: { preset: PvPPreset; fillBots: boolean; durationSec: number }) => void;
  onJoinRoom: (shortCode: string) => void;
  onUpdateLobby: (cfg: {
    team?: PvPTeam;
    preset?: PvPPreset;
    fillBots?: boolean;
    durationSec?: number;
  }) => void;
  onStartMatch: () => void;
  onLeave: () => void;
}

export function PvPLobbyModal({
  nickname,
  onChangeNickname,
  room,
  roster,
  myPeerId,
  isHost,
  busy,
  error,
  onCreateRoom,
  onJoinRoom,
  onUpdateLobby,
  onStartMatch,
  onLeave,
}: PvPLobbyModalProps) {
  const [preset, setPreset] = useState<PvPPreset>('5v5');
  const [fillBots, setFillBots] = useState(true);
  const [durationSec, setDurationSec] = useState(240);
  const [joinCode, setJoinCode] = useState('');
  const [openRooms, setOpenRooms] = useState<PvPRoomSummary[]>([]);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (room) return;
    let alive = true;
    const refresh = () => {
      listOpenPvPRooms().then((list) => {
        if (alive) setOpenRooms(list);
      });
    };
    refresh();
    const id = setInterval(refresh, 4500);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [room]);

  const copyInviteLink = () => {
    if (!room) return;
    const url = `${window.location.origin}${window.location.pathname}?pvp=${encodeURIComponent(room.short_code)}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const solarMembers = roster.filter((m) => m.team === 0);
  const obsidianMembers = roster.filter((m) => m.team === 1);
  const myMember = roster.find((m) => m.id === myPeerId);

  return (
    <div
      style={{
        minHeight: 640,
        width: '100%',
        background:
          'radial-gradient(ellipse at 20% 20%, rgba(56,189,248,0.16) 0%, transparent 50%), radial-gradient(ellipse at 80% 75%, rgba(192,132,252,0.16) 0%, transparent 55%), #050714',
        color: '#f8fafc',
        padding: '24px 16px 36px',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        fontFamily: "'Inter', system-ui, sans-serif",
      }}
    >
      <div style={{ width: '100%', maxWidth: 820 }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18, flexWrap: 'wrap', gap: 10 }}>
          <div>
            <div style={{ fontSize: 10, fontWeight: 900, letterSpacing: '0.2em', color: '#38bdf8' }}>
              ⚔️ ARENA COMPARTILHADA · MUNDO VIVO 24/7
            </div>
            <h2 style={{ margin: '4px 0 0', fontSize: 28, fontWeight: 900, fontFamily: "'Cinzel', Georgia, serif" }}>
              GUERRA DA ASCENSÃO (PvP EM TIMES)
            </h2>
          </div>
          <button
            type="button"
            onClick={onLeave}
            style={{
              background: 'rgba(148,163,184,0.14)',
              border: '1px solid #475569',
              color: '#e2e8f0',
              borderRadius: 9,
              padding: '8px 14px',
              fontSize: 12,
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            ← Voltar ao Menu
          </button>
        </div>

        {/* Mechanics highlight banner */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
            gap: 8,
            marginBottom: 18,
          }}
        >
          {[
            ['🌍 Mundo Nunca Para', 'Tocar numa conta abre HUD rápido [1-4] enquanto a guerra continua!'],
            ['🧮 4 Tiers no Mesmo Mapa', '🟢 Base (T1) · 🔵 Selva (T2) · 🟣 Flancos (T3) · 🟡 Centro Oráculo (T4)'],
            ['💀 Sacrifícios & Buffs', 'Altar ×½→×3 com caçada no mapa + Relíquias ×1.5 + Monstros neutros'],
            ['👑 Vitória em 4 Min', 'Destrua o Núcleo inimigo (1.200 HP) ou lidere em Poder Coletivo!'],
          ].map(([title, desc]) => (
            <div
              key={title}
              style={{
                background: 'rgba(10, 15, 32, 0.85)',
                border: '1px solid rgba(148,163,184,0.18)',
                borderRadius: 11,
                padding: '10px 12px',
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 900, color: '#fde047' }}>{title}</div>
              <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 3, lineHeight: 1.4 }}>{desc}</div>
            </div>
          ))}
        </div>

        {error && (
          <div
            style={{
              background: 'rgba(239,68,68,0.18)',
              border: '1px solid #ef4444',
              color: '#fecaca',
              borderRadius: 10,
              padding: '10px 14px',
              fontSize: 12,
              fontWeight: 700,
              marginBottom: 14,
            }}
          >
            ⚠️ {error}
          </div>
        )}

        {/* VIEW 1: Create or Join Room */}
        {!room ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: 16 }}>
            {/* Create Card */}
            <div
              style={{
                background: 'rgba(12, 18, 36, 0.92)',
                border: '1.5px solid rgba(56,189,248,0.45)',
                borderRadius: 14,
                padding: 18,
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              <div style={{ fontSize: 15, fontWeight: 900, color: '#38bdf8' }}>➕ Criar Nova Arena PvP</div>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, fontWeight: 800, color: '#cbd5e1' }}>
                SEU APELIDO NA ARENA
                <input
                  type="text"
                  value={nickname}
                  maxLength={20}
                  onChange={(e) => onChangeNickname(e.target.value)}
                  placeholder="Ex.: Augusto"
                  style={{
                    background: '#050814',
                    border: '1px solid #334155',
                    borderRadius: 8,
                    padding: '8px 10px',
                    color: '#f8fafc',
                    fontSize: 13,
                    fontWeight: 700,
                  }}
                />
              </label>

              <div>
                <div style={{ fontSize: 11, fontWeight: 800, color: '#cbd5e1', marginBottom: 6 }}>TAMANHO DOS TIMES</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                  {(
                    [
                      ['3v3', '3v3 Rápido'],
                      ['5v5', '5v5 Padrão ⭐'],
                      ['classroom_15v15', 'Turma 15v15'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setPreset(key)}
                      style={{
                        background: preset === key ? 'rgba(56,189,248,0.22)' : '#050814',
                        border: `1.5px solid ${preset === key ? '#38bdf8' : '#334155'}`,
                        color: preset === key ? '#7dd3fc' : '#94a3b8',
                        borderRadius: 8,
                        padding: '8px 6px',
                        fontSize: 11,
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={fillBots}
                    onChange={(e) => setFillBots(e.target.checked)}
                  />
                  🤖 Preencher vagas com Bots IA
                </label>

                <select
                  value={durationSec}
                  onChange={(e) => setDurationSec(Number(e.target.value))}
                  style={{
                    background: '#050814',
                    border: '1px solid #334155',
                    color: '#fde047',
                    borderRadius: 7,
                    padding: '5px 8px',
                    fontSize: 12,
                    fontWeight: 800,
                  }}
                >
                  <option value={180}>⏱ 3 min</option>
                  <option value={240}>⏱ 4 min</option>
                  <option value={300}>⏱ 5 min</option>
                </select>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => onCreateRoom({ preset, fillBots, durationSec })}
                style={{
                  marginTop: 4,
                  background: 'linear-gradient(135deg, #0ea5e9, #8b5cf6)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 10,
                  padding: '12px 16px',
                  fontSize: 14,
                  fontWeight: 900,
                  cursor: busy ? 'wait' : 'pointer',
                }}
              >
                {busy ? 'Criando servidor da arena...' : '⚔️ Criar Sala PvP (HEISS-XXXX)'}
              </button>
            </div>

            {/* Join Card + Open Rooms */}
            <div
              style={{
                background: 'rgba(12, 18, 36, 0.92)',
                border: '1.5px solid rgba(192,132,252,0.45)',
                borderRadius: 14,
                padding: 18,
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              <div style={{ fontSize: 15, fontWeight: 900, color: '#c084fc' }}>🚪 Entrar em Sala Existente</div>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="text"
                  value={joinCode}
                  maxLength={12}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="Código HEISS-XXXX"
                  style={{
                    flex: 1,
                    background: '#050814',
                    border: '1px solid #334155',
                    borderRadius: 8,
                    padding: '9px 10px',
                    color: '#fde047',
                    fontSize: 14,
                    fontWeight: 900,
                  }}
                />
                <button
                  type="button"
                  disabled={busy || !joinCode.trim()}
                  onClick={() => onJoinRoom(joinCode.trim())}
                  style={{
                    background: 'linear-gradient(135deg, #9333ea, #ec4899)',
                    color: '#fff',
                    border: 'none',
                    borderRadius: 8,
                    padding: '9px 16px',
                    fontSize: 13,
                    fontWeight: 900,
                    cursor: busy || !joinCode.trim() ? 'not-allowed' : 'pointer',
                  }}
                >
                  Entrar
                </button>
              </div>

              <div style={{ borderTop: '1px solid rgba(148,163,184,0.16)', paddingTop: 10 }}>
                <div style={{ fontSize: 11, fontWeight: 800, color: '#94a3b8', marginBottom: 8 }}>
                  🌐 SALAS ABERTAS NO SERVIDOR ({openRooms.length})
                </div>
                {openRooms.length === 0 ? (
                  <div style={{ fontSize: 12, color: '#64748b', fontStyle: 'italic' }}>
                    Nenhuma sala pública aberta agora — crie uma ao lado (Bots completam os times na hora!).
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 165, overflowY: 'auto' }}>
                    {openRooms.map((r) => (
                      <div
                        key={r.room_id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          background: '#050814',
                          border: '1px solid #1e293b',
                          borderRadius: 8,
                          padding: '7px 10px',
                          fontSize: 12,
                        }}
                      >
                        <div>
                          <strong style={{ color: '#fde047' }}>{r.short_code}</strong>{' '}
                          <span style={{ color: '#94a3b8' }}>· {r.host_nickname}</span>
                          <div style={{ fontSize: 10, color: '#64748b' }}>
                            {r.preset} · {r.human_count}/{r.max_players} humanos · {r.state === 'playing' ? '🔥 Em jogo' : '⏳ Lobby'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onJoinRoom(r.short_code)}
                          style={{
                            background: 'rgba(56,189,248,0.18)',
                            border: '1px solid #38bdf8',
                            color: '#7dd3fc',
                            borderRadius: 7,
                            padding: '5px 10px',
                            fontSize: 11,
                            fontWeight: 800,
                            cursor: 'pointer',
                          }}
                        >
                          Entrar
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* VIEW 2: Active Room Waiting Lobby */
          <div
            style={{
              background: 'rgba(12, 18, 36, 0.94)',
              border: '1.5px solid rgba(56,189,248,0.45)',
              borderRadius: 16,
              padding: 20,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
              <div>
                <div style={{ fontSize: 11, color: '#94a3b8', fontWeight: 700 }}>CÓDIGO DA SALA PVP</div>
                <div style={{ fontSize: 28, fontWeight: 900, color: '#fde047', letterSpacing: '0.08em' }}>
                  {room.short_code}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={copyInviteLink}
                  style={{
                    background: 'rgba(251,191,36,0.16)',
                    border: '1px solid rgba(251,191,36,0.55)',
                    color: '#fde68a',
                    borderRadius: 9,
                    padding: '9px 14px',
                    fontSize: 12,
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  {copied ? '✅ Link Copiado!' : '🔗 Copiar Link de Convite'}
                </button>
                {isHost && (
                  <button
                    type="button"
                    onClick={onStartMatch}
                    style={{
                      background: 'linear-gradient(135deg, #22c55e, #0ea5e9)',
                      color: '#020617',
                      border: 'none',
                      borderRadius: 9,
                      padding: '10px 22px',
                      fontSize: 14,
                      fontWeight: 900,
                      cursor: 'pointer',
                    }}
                  >
                    ▶ INICIAR GUERRA!
                  </button>
                )}
              </div>
            </div>

            {/* Team Columns */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14, marginBottom: 16 }}>
              {/* Solar Team */}
              <div style={{ background: 'rgba(14, 165, 233, 0.1)', border: '1.5px solid rgba(56,189,248,0.5)', borderRadius: 12, padding: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <strong style={{ color: '#38bdf8', fontSize: 15 }}>☀️ TIME SOLAR ({solarMembers.length}/{room.team_size})</strong>
                  {myMember?.team !== 0 && (
                    <button
                      type="button"
                      onClick={() => onUpdateLobby({ team: 0 })}
                      style={{
                        background: 'rgba(56,189,248,0.22)',
                        border: '1px solid #38bdf8',
                        color: '#e0f2fe',
                        borderRadius: 7,
                        padding: '4px 10px',
                        fontSize: 11,
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      Trocar p/ Solar
                    </button>
                  )}
                </div>
                {solarMembers.map((m) => (
                  <div key={m.id} style={{ padding: '6px 8px', borderRadius: 7, background: 'rgba(2,6,23,0.55)', marginBottom: 6, fontSize: 13, fontWeight: 700 }}>
                    {m.isHost ? '👑 ' : '🏹 '}{m.nick} {m.id === myPeerId && <span style={{ color: '#4ade80' }}>(Você)</span>}
                  </div>
                ))}
                {room.fill_bots && (
                  <div style={{ fontSize: 11, color: '#7dd3fc', marginTop: 6 }}>
                    + Bots IA preenchem até {Math.min(room.team_size, 5)} jogadores ao iniciar!
                  </div>
                )}
              </div>

              {/* Obsidian Team */}
              <div style={{ background: 'rgba(192, 132, 252, 0.1)', border: '1.5px solid rgba(192,132,252,0.5)', borderRadius: 12, padding: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <strong style={{ color: '#c084fc', fontSize: 15 }}>🔮 TIME OBSIDIANA ({obsidianMembers.length}/{room.team_size})</strong>
                  {myMember?.team !== 1 && (
                    <button
                      type="button"
                      onClick={() => onUpdateLobby({ team: 1 })}
                      style={{
                        background: 'rgba(192,132,252,0.22)',
                        border: '1px solid #c084fc',
                        color: '#f3e8ff',
                        borderRadius: 7,
                        padding: '4px 10px',
                        fontSize: 11,
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      Trocar p/ Obsidiana
                    </button>
                  )}
                </div>
                {obsidianMembers.map((m) => (
                  <div key={m.id} style={{ padding: '6px 8px', borderRadius: 7, background: 'rgba(2,6,23,0.55)', marginBottom: 6, fontSize: 13, fontWeight: 700 }}>
                    {m.isHost ? '👑 ' : '🏹 '}{m.nick} {m.id === myPeerId && <span style={{ color: '#4ade80' }}>(Você)</span>}
                  </div>
                ))}
                {room.fill_bots && (
                  <div style={{ fontSize: 11, color: '#d8b4fe', marginTop: 6 }}>
                    + Bots IA preenchem até {Math.min(room.team_size, 5)} jogadores ao iniciar!
                  </div>
                )}
              </div>
            </div>

            {isHost ? (
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', fontSize: 12, color: '#cbd5e1' }}>
                <span>Modo: <strong>{room.preset}</strong></span>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={room.fill_bots}
                    onChange={(e) => onUpdateLobby({ fillBots: e.target.checked })}
                  />
                  Preencher vagas com Bots
                </label>
                <span>Duração: <strong>{Math.round(room.duration_sec / 60)} min</strong></span>
              </div>
            ) : (
              <div style={{ fontSize: 12, color: '#94a3b8' }}>
                ⏳ Aguardando o anfitrião iniciar a partida...
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
