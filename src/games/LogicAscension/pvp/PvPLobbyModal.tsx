/**
 * PvPLobbyModal — Random Online Quick Play (Option A: 8s Mini-Lobby / Live Drop-In)
 *                 + Private Rooms (with/without Bots, 3v3 / 5v5 / Classroom 15v15)
 *                 + Public Open Room Browser
 */

import { useEffect, useRef, useState } from 'react';
import { listOpenPvPRooms } from './pvpClient';
import type { PvPPreset, PvPRoomSummary, PvPRosterMember, PvPTeam } from './pvpTypes';

interface PvPLobbyModalProps {
  nickname: string;
  onChangeNickname: (nick: string) => void;
  pendingInviteCode?: string | null;
  onAcceptInvite?: (code: string) => void;
  room: PvPRoomSummary | null;
  roster: PvPRosterMember[];
  myPeerId: string | null;
  isHost: boolean;
  busy: boolean;
  error: string | null;
  onQuickPlay: (opts: { fillBots: boolean; preset?: PvPPreset }) => void;
  onCreateRoom: (opts: {
    preset: PvPPreset;
    fillBots: boolean;
    isPrivate: boolean;
    durationSec: number;
  }) => void;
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
  pendingInviteCode,
  onAcceptInvite,
  room,
  roster,
  myPeerId,
  isHost,
  busy,
  error,
  onQuickPlay,
  onCreateRoom,
  onJoinRoom,
  onUpdateLobby,
  onStartMatch,
  onLeave,
}: PvPLobbyModalProps) {
  const [quickFillBots, setQuickFillBots] = useState(true);
  const [preset, setPreset] = useState<PvPPreset>('5v5');
  const [fillBots, setFillBots] = useState(true);
  const [isPrivate, setIsPrivate] = useState(true);
  const [durationSec, setDurationSec] = useState(240);
  const [joinCode, setJoinCode] = useState('');
  const [openRooms, setOpenRooms] = useState<PvPRoomSummary[]>([]);
  const [copied, setCopied] = useState(false);
  const inviteCardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!room && pendingInviteCode) {
      requestAnimationFrame(() => {
        inviteCardRef.current?.scrollIntoView({ behavior: 'auto', block: 'center' });
      });
    }
  }, [room, pendingInviteCode]);

  useEffect(() => {
    if (room) return;
    let alive = true;
    const refresh = () => {
      listOpenPvPRooms().then((list) => {
        if (alive) setOpenRooms(list);
      });
    };
    refresh();
    const id = setInterval(refresh, 4000);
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

  const matchingPublicRooms = openRooms.filter((r) => r.fill_bots === quickFillBots);
  const publicHumansOnline = openRooms.reduce((acc, r) => acc + r.human_count, 0);
  const autoRem = room?.auto_start_rem_sec ?? 0;

  return (
    <div
      style={{
        minHeight: 640,
        width: '100%',
        background:
          'radial-gradient(ellipse at 20% 20%, rgba(56,189,248,0.16) 0%, transparent 50%), radial-gradient(ellipse at 80% 75%, rgba(192,132,252,0.16) 0%, transparent 55%), #050714',
        color: '#f8fafc',
        padding: '16px 12px 32px',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        fontFamily: "'Inter', system-ui, sans-serif",
      }}
    >
      <div style={{ width: '100%', maxWidth: 860 }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
          <div>
            <div style={{ fontSize: 10, fontWeight: 900, letterSpacing: '0.2em', color: '#38bdf8' }}>
              ⚔️ ARENA COMPARTILHADA · MUNDO VIVO 24/7
            </div>
            <h2 style={{ margin: '4px 0 0', fontSize: 'clamp(19px, 5.2vw, 28px)', fontWeight: 900, fontFamily: "'Cinzel', Georgia, serif" }}>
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

        {/* 1-Step Invite Welcome Card FIRST (zero scrolling on smartphones when opening ?pvp=HEISS-XXXX!) */}
        {!room && pendingInviteCode && (
          <div
            ref={inviteCardRef}
            style={{
              scrollMarginTop: 74,
              background:
                'linear-gradient(135deg, rgba(16, 46, 36, 0.96) 0%, rgba(14, 24, 56, 0.96) 100%)',
              border: '2px solid #4ade80',
              borderRadius: 16,
              padding: 16,
              marginBottom: 16,
              boxShadow: '0 14px 40px rgba(34, 197, 94, 0.25)',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div>
              <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: '0.14em', color: '#4ade80' }}>
                ⚔️ VOCÊ FOI CONVIDADO PARA A SALA {pendingInviteCode}
              </div>
              <div style={{ fontSize: 19, fontWeight: 900, color: '#f8fafc', marginTop: 2 }}>
                Digite seu nome para entrar na arena!
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10, alignItems: 'end' }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, fontWeight: 800, color: '#cbd5e1' }}>
                SEU NOME (PARA SEUS AMIGOS TE VEREM)
                <input
                  type="text"
                  value={nickname === 'Arqueiro' ? '' : nickname}
                  maxLength={20}
                  onChange={(e) => onChangeNickname(e.target.value || 'Arqueiro')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !busy) onAcceptInvite?.(pendingInviteCode);
                  }}
                  placeholder="Ex.: Evelin"
                  style={{
                    background: '#050814',
                    border: '1.5px solid #4ade80',
                    borderRadius: 9,
                    padding: '11px 12px',
                    color: '#f8fafc',
                    fontSize: 15,
                    fontWeight: 800,
                  }}
                />
              </label>

              <button
                type="button"
                disabled={busy}
                onClick={() => onAcceptInvite?.(pendingInviteCode)}
                style={{
                  background: 'linear-gradient(135deg, #22c55e, #0ea5e9)',
                  color: '#020617',
                  border: 'none',
                  borderRadius: 10,
                  padding: '13px 18px',
                  fontSize: 15,
                  fontWeight: 950,
                  cursor: busy ? 'wait' : 'pointer',
                  boxShadow: '0 8px 24px rgba(34, 197, 94, 0.35)',
                }}
              >
                {busy ? 'Entrando na sala...' : `▶ ENTRAR NA SALA ${pendingInviteCode}!`}
              </button>
            </div>

            <div
              style={{
                background: 'rgba(2, 6, 23, 0.55)',
                border: '1px solid rgba(74, 222, 128, 0.25)',
                borderRadius: 10,
                padding: '9px 11px',
                fontSize: 12,
                color: '#cbd5e1',
                lineHeight: 1.45,
              }}
            >
              <div>
                <strong style={{ color: '#4ade80' }}>🟢 Dica importante:</strong> Na sua tela, <strong style={{ color: '#4ade80' }}>⭐ VOCÊ</strong> sempre aparece de <strong>VERDE</strong> (seus aliados de <strong>AZUL</strong> e o time rival de <strong>ROXO</strong>).
              </div>
              <div style={{ marginTop: 4 }}>
                <strong style={{ color: '#7dd3fc' }}>📱 No celular:</strong> use o <strong>Joystick 🕹️</strong> (esquerda) para andar, segure <strong>🏹 ATIRAR</strong> (direita, mira automática!) e pise nas <strong>Runas ✨</strong> para multiplicar seu Poder!
              </div>
            </div>
          </div>
        )}

        {/* Mechanics highlight banner */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
            gap: 8,
            marginBottom: 16,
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

        {/* VIEW 1: Quick Play Hero + Private/Public Cards */}
        {!room ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* HERO CARD: RANDOM ONLINE MATCHMAKING ("Partida Rápida") */}
            <div
              style={{
                background:
                  'linear-gradient(135deg, rgba(14, 24, 52, 0.96) 0%, rgba(28, 16, 54, 0.96) 100%)',
                border: '2px solid rgba(250, 204, 21, 0.58)',
                borderRadius: 16,
                padding: 18,
                boxShadow: '0 14px 38px rgba(0, 0, 0, 0.45)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
                <div>
                  <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: '0.14em', color: '#fde047' }}>
                    ⚡ MATCHMAKING ALEATÓRIO · ENTRA EM QUALQUER SALA ATIVA
                  </div>
                  <div style={{ fontSize: 19, fontWeight: 900, color: '#f8fafc', marginTop: 2 }}>
                    Partida Rápida Online (5v5)
                  </div>
                </div>
                <span
                  style={{
                    background: 'rgba(34, 197, 94, 0.16)',
                    border: '1px solid rgba(74, 222, 128, 0.5)',
                    color: '#86efac',
                    borderRadius: 99,
                    padding: '4px 11px',
                    fontSize: 11,
                    fontWeight: 800,
                  }}
                >
                  🌐 {openRooms.length} {openRooms.length === 1 ? 'arena pública' : 'arenas públicas'} · {publicHumansOnline}{' '}
                  {publicHumansOnline === 1 ? 'jogador online' : 'jogadores online'}
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10, alignItems: 'end' }}>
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
                      borderRadius: 9,
                      padding: '9px 11px',
                      color: '#f8fafc',
                      fontSize: 13,
                      fontWeight: 700,
                    }}
                  />
                </label>

                <div>
                  <div style={{ fontSize: 11, fontWeight: 800, color: '#cbd5e1', marginBottom: 4 }}>FILA DA PARTIDA RÁPIDA</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                    <button
                      type="button"
                      onClick={() => setQuickFillBots(true)}
                      style={{
                        background: quickFillBots ? 'rgba(56,189,248,0.24)' : '#050814',
                        border: `1.5px solid ${quickFillBots ? '#38bdf8' : '#334155'}`,
                        color: quickFillBots ? '#7dd3fc' : '#94a3b8',
                        borderRadius: 9,
                        padding: '9px 8px',
                        fontSize: 11.5,
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      🤖 Com Bots (Rápido)
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuickFillBots(false)}
                      style={{
                        background: !quickFillBots ? 'rgba(192,132,252,0.24)' : '#050814',
                        border: `1.5px solid ${!quickFillBots ? '#c084fc' : '#334155'}`,
                        color: !quickFillBots ? '#e9d5ff' : '#94a3b8',
                        borderRadius: 9,
                        padding: '9px 8px',
                        fontSize: 11.5,
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      👥 Só Humanos
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onQuickPlay({ fillBots: quickFillBots, preset: '5v5' })}
                  style={{
                    background: 'linear-gradient(135deg, #f59e0b 0%, #ef4444 50%, #ec4899 100%)',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: 10,
                    padding: '11px 16px',
                    fontSize: 14,
                    fontWeight: 950,
                    letterSpacing: '0.02em',
                    cursor: busy ? 'wait' : 'pointer',
                    boxShadow: '0 8px 24px rgba(236, 72, 153, 0.35)',
                  }}
                >
                  {busy
                    ? 'Procurando arena...'
                    : matchingPublicRooms.length > 0
                      ? '⚡ ENTRAR NA ARENA AGORA!'
                      : '⚡ JOGAR ONLINE AGORA!'}
                </button>
              </div>

              <div style={{ fontSize: 11.5, color: '#cbd5e1', marginTop: 10, lineHeight: 1.45 }}>
                {quickFillBots ? (
                  <>
                    Localiza automaticamente qualquer arena pública ativa (vaga livre ou substituindo um Bot ao vivo com Poder justo). Se não houver nenhuma aberta, cria uma nova sala pública e inicia em <strong style={{ color: '#fde047' }}>8 segundos</strong>!
                  </>
                ) : (
                  <>
                    Procura uma arena pública <strong style={{ color: '#e9d5ff' }}>100% sem Bots</strong>. Se não houver nenhuma, cria uma sala pública aberta para outros jogadores entrarem!
                  </>
                )}
              </div>
            </div>

            {/* SECONDARY GRID: Private / Custom Rooms + Join by Code / Public List */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: 16 }}>
              {/* Create Custom / Private Room Card */}
              <div
                style={{
                  background: 'rgba(12, 18, 36, 0.92)',
                  border: '1.5px solid rgba(56,189,248,0.4)',
                  borderRadius: 14,
                  padding: 18,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <div style={{ fontSize: 15, fontWeight: 900, color: '#38bdf8' }}>
                  {isPrivate ? '🔒 Criar Sala Particular (Amigos / Turma)' : '🌐 Criar Sala Pública Personalizada'}
                </div>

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

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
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

                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 700, color: '#cbd5e1', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={isPrivate}
                      onChange={(e) => setIsPrivate(e.target.checked)}
                    />
                    🔒 Sala Particular (só entra por código ou link)
                  </label>
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onCreateRoom({ preset, fillBots, isPrivate, durationSec })}
                  style={{
                    marginTop: 4,
                    background: 'linear-gradient(135deg, #0ea5e9, #8b5cf6)',
                    color: '#fff',
                    border: 'none',
                    borderRadius: 10,
                    padding: '11px 16px',
                    fontSize: 13.5,
                    fontWeight: 900,
                    cursor: busy ? 'wait' : 'pointer',
                  }}
                >
                  {busy
                    ? 'Criando sala...'
                    : isPrivate
                      ? '🔒 Criar Sala Particular (HEISS-XXXX)'
                      : '🌐 Criar Sala Pública (HEISS-XXXX)'}
                </button>
              </div>

              {/* Join by Code + Public Open Rooms */}
              <div
                style={{
                  background: 'rgba(12, 18, 36, 0.92)',
                  border: '1.5px solid rgba(192,132,252,0.4)',
                  borderRadius: 14,
                  padding: 18,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <div style={{ fontSize: 15, fontWeight: 900, color: '#c084fc' }}>🚪 Entrar com Código de Convite</div>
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
                    🌐 SALAS PÚBLICAS ABERTAS AGORA ({openRooms.length})
                  </div>
                  {openRooms.length === 0 ? (
                    <div style={{ fontSize: 12, color: '#64748b', fontStyle: 'italic' }}>
                      Nenhuma sala pública ativa no momento — clique em <strong>⚡ Jogar Online Agora</strong> acima!
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 170, overflowY: 'auto' }}>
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
                              {r.preset} · {r.human_count}/{r.max_players} humanos
                              {r.fill_bots ? ` · ${r.bot_count ?? 0} bots` : ' · Sem bots'} ·{' '}
                              {r.state === 'playing'
                                ? `🔥 Em jogo (${Math.floor((r.rem_sec ?? 0) / 60)}:${String((r.rem_sec ?? 0) % 60).padStart(2, '0')})`
                                : r.state === 'loading'
                                  ? '⚡ Carregando'
                                  : '⏳ Lobby'}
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
          </div>
        ) : (
          /* VIEW 2: Active Room Waiting Lobby (Supports Option A 8s Auto-Start Quick Play Banner!) */
          <div
            style={{
              background: 'rgba(12, 18, 36, 0.94)',
              border: '1.5px solid rgba(56,189,248,0.45)',
              borderRadius: 16,
              padding: 20,
            }}
          >
            {/* Option A Quick Play 8s Mini-Lobby Countdown Banner */}
            {room.is_quickplay && (
              <div
                style={{
                  background: 'linear-gradient(90deg, rgba(245, 158, 11, 0.18), rgba(236, 72, 153, 0.16))',
                  border: '1.5px solid rgba(250, 204, 21, 0.55)',
                  borderRadius: 12,
                  padding: '12px 14px',
                  marginBottom: 16,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 900, color: '#fde047', letterSpacing: '0.1em' }}>
                      ⚡ PARTIDA RÁPIDA PÚBLICA · AGRUPAMENTO AUTOMÁTICO
                    </div>
                    <div style={{ fontSize: 14, fontWeight: 800, color: '#f8fafc', marginTop: 2 }}>
                      {autoRem > 0 ? (
                        <>
                          Iniciando automaticamente em <strong style={{ color: '#fde047', fontSize: 16 }}>{Math.ceil(autoRem)}s</strong>… (outros jogadores online podem cair nesta sala agora!)
                        </>
                      ) : !room.fill_bots ? (
                        <>Aguardando pelo menos 2 jogadores humanos (Sem Bots) para iniciar a contagem…</>
                      ) : (
                        <>Preparando início sincronizado…</>
                      )}
                    </div>
                  </div>
                  {isHost && (
                    <button
                      type="button"
                      onClick={onStartMatch}
                      style={{
                        background: 'linear-gradient(135deg, #22c55e, #0ea5e9)',
                        color: '#020617',
                        border: 'none',
                        borderRadius: 9,
                        padding: '8px 16px',
                        fontSize: 12.5,
                        fontWeight: 950,
                        cursor: 'pointer',
                      }}
                    >
                      ▶ INICIAR JÁ!
                    </button>
                  )}
                </div>
                {autoRem > 0 && (
                  <div style={{ height: 6, borderRadius: 99, background: 'rgba(15, 23, 42, 0.85)', marginTop: 8, overflow: 'hidden' }}>
                    <div
                      style={{
                        height: '100%',
                        width: `${Math.min(100, Math.max(4, ((8 - autoRem) / 8) * 100))}%`,
                        background: 'linear-gradient(90deg, #38bdf8, #fde047)',
                        transition: 'width 400ms linear',
                      }}
                    />
                  </div>
                )}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 11, color: '#94a3b8', fontWeight: 700 }}>CÓDIGO DA SALA PVP</span>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 900,
                      padding: '2px 8px',
                      borderRadius: 99,
                      background: room.is_private ? 'rgba(192,132,252,0.18)' : 'rgba(56,189,248,0.18)',
                      border: `1px solid ${room.is_private ? '#c084fc66' : '#38bdf866'}`,
                      color: room.is_private ? '#e9d5ff' : '#7dd3fc',
                    }}
                  >
                    {room.is_private ? '🔒 Particular' : '🌐 Pública'}
                  </span>
                </div>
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
                {isHost && !room.is_quickplay && (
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
                {room.is_quickplay && autoRem > 0
                  ? `⏳ Partida rápida iniciando em ${Math.ceil(autoRem)}s…`
                  : '⏳ Aguardando o anfitrião iniciar a partida...'}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
