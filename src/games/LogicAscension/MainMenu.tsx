import { useState, useEffect } from 'react';
import { getHighScores, HighScore } from './leaderboard';
import { formatPower } from './utils';
import {
  DailySeedPayload,
  fetchDailySeed,
  loadLocalPassport,
} from '../_shared/arcadeClient';

export interface MainMenuProps {
  onPlayClassic: (fullscreen?: boolean) => void;
  onPlayDaily: (daily: DailySeedPayload) => void;
  onHostDuel: () => void;
  onJoinDuel: (code: string) => void;
  onOpenPvPArena?: () => void;
  onOpenForge: () => void;
  onOpenLeaderboard: () => void;
  duelBusy?: boolean;
  duelError?: string | null;
}

export function MainMenu({
  onPlayClassic,
  onPlayDaily,
  onHostDuel,
  onJoinDuel,
  onOpenPvPArena,
  onOpenForge,
  onOpenLeaderboard,
  duelBusy = false,
  duelError = null,
}: MainMenuProps) {
  const pvpEnabled = (import.meta.env?.VITE_ASCENSION_PVP_ENABLED as string | undefined) !== 'false';
  const [scores, setScores] = useState<HighScore[]>([]);
  const [daily, setDaily] = useState<DailySeedPayload | null>(null);
  const [joinCode, setJoinCode] = useState('');
  const passport = loadLocalPassport();

  useEffect(() => {
    setScores(getHighScores());
    let alive = true;
    fetchDailySeed('logic-ascension', passport?.classroomCode).then((d) => {
      if (alive) setDaily(d);
    });
    return () => {
      alive = false;
    };
  }, [passport?.classroomCode]);

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        minHeight: 640,
        background:
          'radial-gradient(ellipse at 25% 15%, rgba(251,191,36,0.12) 0%, transparent 50%), radial-gradient(ellipse at 80% 75%, rgba(56,189,248,0.12) 0%, transparent 55%), #060714',
        color: '#f1f5f9',
        fontFamily: "'Inter', system-ui, sans-serif",
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '32px 18px 40px',
        boxSizing: 'border-box',
        overflow: 'hidden',
      }}
    >
      {/* Subtle geometric obsidian grid */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage:
            'linear-gradient(rgba(251,191,36,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(56,189,248,0.035) 1px, transparent 1px)',
          backgroundSize: '42px 42px',
          pointerEvents: 'none',
        }}
      />

      {/* Header & Flagship Title */}
      <div style={{ textAlign: 'center', position: 'relative', zIndex: 1, maxWidth: 680, marginBottom: 24 }}>
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '5px 14px',
            borderRadius: 999,
            background: 'rgba(251,191,36,0.1)',
            border: '1px solid rgba(251,191,36,0.38)',
            color: '#fde68a',
            fontSize: 10,
            fontWeight: 800,
            letterSpacing: '0.22em',
            textTransform: 'uppercase',
            marginBottom: 12,
          }}
        >
          ⚔️ CITADEL OF THE ORACLE · 3D ISOMETRIC EDITION
        </div>

        <h2
          style={{
            margin: '0 0 8px',
            fontFamily: "'Cinzel', Georgia, serif",
            fontSize: 'clamp(30px, 6vw, 52px)',
            fontWeight: 900,
            letterSpacing: '0.06em',
            lineHeight: 1.06,
            background: 'linear-gradient(135deg, #fde68a 0%, #fbbf24 40%, #38bdf8 100%)',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
          }}
        >
          LOGIC ASCENSION
        </h2>

        <p style={{ margin: '0 auto', fontSize: 14, color: '#94a3b8', lineHeight: 1.6, maxWidth: 560 }}>
          Explore a Cidadela 3D iluminada a tocha, enfrente chefes na <strong style={{ color: '#fde68a' }}>Arena de Arco 2.0</strong>,
          corra contra <strong style={{ color: '#38bdf8' }}>Fantasmas Holográficos</strong> no Desafio Diário ou duele 1v1 ao vivo!
        </p>

        {/* Passport quick badge */}
        <div style={{ marginTop: 12, display: 'flex', justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={onOpenLeaderboard}
            style={{
              background: 'rgba(15,23,42,0.8)',
              border: '1px solid rgba(56,189,248,0.32)',
              borderRadius: 999,
              padding: '5px 14px',
              color: '#cbd5e1',
              fontSize: 12,
              cursor: 'pointer',
              fontWeight: 600,
            }}
          >
            🪪 {passport?.nickname ?? 'Viajante'}
            {passport?.classroomCode ? ` · 🏫 ${passport.classroomCode}` : ' · Definir Turma / Placar'}
          </button>
        </div>
      </div>

      {/* Mode Launch Grid */}
      <div
        style={{
          position: 'relative',
          zIndex: 1,
          width: '100%',
          maxWidth: 960,
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(215px, 1fr))',
          gap: 12,
          marginBottom: 18,
        }}
      >
        {/* 0. NEW: Shared-Arena Real-Time Team PvP ("Guerra da Ascensão") */}
        {pvpEnabled && onOpenPvPArena && (
          <div
            style={{
              background: 'linear-gradient(155deg, rgba(14,165,233,0.18), rgba(168,85,247,0.18) 55%, rgba(15,23,42,0.92))',
              border: '1.5px solid rgba(56,189,248,0.68)',
              borderRadius: 14,
              padding: 16,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: 12,
              boxShadow: '0 0 28px rgba(56,189,248,0.16)',
            }}
          >
            <div>
              <div style={{ fontSize: 11, fontWeight: 900, color: '#38bdf8', letterSpacing: '0.14em' }}>
                🔥 NOVO · ARENA COMPARTILHADA
              </div>
              <div style={{ fontSize: 17, fontWeight: 900, marginTop: 4, color: '#f8fafc' }}>
                ⚔️ Guerra PvP em Times
              </div>
              <p style={{ fontSize: 12, color: '#cbd5e1', margin: '6px 0 0', lineHeight: 1.5 }}>
                Tela única, <strong style={{ color: '#fde047' }}>o mundo nunca para</strong> ao resolver contas!
                Todos os 4 Tiers + Monstros + Buffs + Sacrifícios (3v3, 5v5 + Bots ou Turma 15v15).
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenPvPArena}
              style={{
                background: 'linear-gradient(135deg, #0ea5e9, #8b5cf6)',
                color: '#fff',
                border: 'none',
                borderRadius: 9,
                padding: '10px 14px',
                fontWeight: 900,
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              ⚔️ Entrar na Arena PvP
            </button>
          </div>
        )}

        {/* 1. Classic 3D Citadel */}
        <div
          style={{
            background: 'linear-gradient(155deg, rgba(251,191,36,0.12), rgba(15,23,42,0.9))',
            border: '1.5px solid rgba(251,191,36,0.5)',
            borderRadius: 14,
            padding: 16,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div>
            <div style={{ fontSize: 11, fontWeight: 800, color: '#fbbf24', letterSpacing: '0.14em' }}>
              CAMPANHA INFINITA NG+
            </div>
            <div style={{ fontSize: 17, fontWeight: 800, marginTop: 4, color: '#f8fafc' }}>
              ⚔️ Cidadela 3D Clássica
            </div>
            <p style={{ fontSize: 12, color: '#94a3b8', margin: '6px 0 0', lineHeight: 1.5 }}>
              5 Biomas PBR progressivos, Oráculo determinístico, Arena de Arco 2.0 e Áudio 4-Stems.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              onClick={() => onPlayClassic(false)}
              style={{
                flex: 1,
                background: 'linear-gradient(135deg, #fbbf24, #d97706)',
                color: '#020617',
                border: 'none',
                borderRadius: 9,
                padding: '10px 12px',
                fontWeight: 900,
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              ▶ Jogar 3D
            </button>
            <button
              type="button"
              onClick={() => onPlayClassic(true)}
              title="Abrir em Tela Cheia"
              style={{
                background: 'rgba(251,191,36,0.16)',
                color: '#fde68a',
                border: '1px solid rgba(251,191,36,0.45)',
                borderRadius: 9,
                padding: '10px 12px',
                fontWeight: 800,
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              ⛶
            </button>
          </div>
        </div>

        {/* 2. Daily Oracle Seed + Live 3D Chrono-Ghosts */}
        <div
          style={{
            background: 'linear-gradient(155deg, rgba(56,189,248,0.12), rgba(15,23,42,0.9))',
            border: '1.5px solid rgba(56,189,248,0.48)',
            borderRadius: 14,
            padding: 16,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div>
            <div style={{ fontSize: 11, fontWeight: 800, color: '#38bdf8', letterSpacing: '0.14em' }}>
              MULTIPLAYER ASSÍNCRONO · TURSO
            </div>
            <div style={{ fontSize: 17, fontWeight: 800, marginTop: 4, color: '#f8fafc' }}>
              👻 Oráculo Diário ({daily?.dateBrt ?? 'Hoje'})
            </div>
            <p style={{ fontSize: 12, color: '#94a3b8', margin: '6px 0 0', lineHeight: 1.5 }}>
              Mesma seed para todo o Brasil! Corra lado a lado com{' '}
              <strong style={{ color: '#7dd3fc' }}>{daily?.ghosts.length ?? 0} Fantasma(s) 3D</strong> ao vivo.
            </p>
          </div>
          <button
            type="button"
            disabled={!daily}
            onClick={() => daily && onPlayDaily(daily)}
            style={{
              background: 'linear-gradient(135deg, #0ea5e9, #2563eb)',
              color: '#fff',
              border: 'none',
              borderRadius: 9,
              padding: '10px 14px',
              fontWeight: 800,
              fontSize: 13,
              cursor: daily ? 'pointer' : 'wait',
            }}
          >
            🌅 Entrar no Desafio Diário
          </button>
        </div>

        {/* 3. Live 1v1 Split-Citadel WebRTC Duel */}
        <div
          style={{
            background: 'linear-gradient(155deg, rgba(168,85,247,0.14), rgba(15,23,42,0.9))',
            border: '1.5px solid rgba(192,132,252,0.45)',
            borderRadius: 14,
            padding: 16,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <div>
            <div style={{ fontSize: 11, fontWeight: 800, color: '#c084fc', letterSpacing: '0.14em' }}>
              MULTIPLAYER AO VIVO · /SIGNAL
            </div>
            <div style={{ fontSize: 17, fontWeight: 800, marginTop: 4, color: '#f8fafc' }}>
              ⚡ Duelo 1v1 Split-Citadel
            </div>
            <p style={{ fontSize: 12, color: '#94a3b8', margin: '6px 0 0', lineHeight: 1.5 }}>
              Corra na mesma Cidadela contra um amigo, roube relíquias e envie Selos Hex!
            </p>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <button
              type="button"
              disabled={duelBusy}
              onClick={onHostDuel}
              style={{
                background: 'linear-gradient(135deg, #9333ea, #ec4899)',
                color: '#fff',
                border: 'none',
                borderRadius: 8,
                padding: '8px 12px',
                fontWeight: 800,
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              {duelBusy ? 'Conectando...' : '➕ Criar Sala (HEISS-XXXX)'}
            </button>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="Código HEISS-XXXX"
                maxLength={12}
                style={{
                  flex: 1,
                  minWidth: 0,
                  background: '#050814',
                  border: '1px solid #334155',
                  borderRadius: 7,
                  padding: '6px 8px',
                  color: '#fde047',
                  fontSize: 11,
                  fontWeight: 800,
                }}
              />
              <button
                type="button"
                disabled={duelBusy || !joinCode.trim()}
                onClick={() => onJoinDuel(joinCode.trim())}
                style={{
                  background: 'rgba(192,132,252,0.2)',
                  border: '1px solid #c084fc',
                  borderRadius: 7,
                  padding: '6px 10px',
                  color: '#e9d5ff',
                  fontSize: 11,
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                Entrar
              </button>
            </div>
            {duelError && <div style={{ fontSize: 11, color: '#fca5a5' }}>{duelError}</div>}
          </div>
        </div>
      </div>

      {/* Forge-a-Citadel + Leaderboard Action Strip */}
      <div
        style={{
          position: 'relative',
          zIndex: 1,
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          gap: 10,
          marginBottom: 22,
        }}
      >
        <button
          type="button"
          onClick={onOpenForge}
          style={{
            background: 'rgba(16,185,129,0.14)',
            border: '1px solid rgba(52,211,153,0.45)',
            color: '#6ee7b7',
            borderRadius: 10,
            padding: '9px 18px',
            fontSize: 13,
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          🏛️ Forjar ou Invadir Cidadela (?raid=)
        </button>
        <button
          type="button"
          onClick={onOpenLeaderboard}
          style={{
            background: 'rgba(251,191,36,0.12)',
            border: '1px solid rgba(251,191,36,0.4)',
            color: '#fde68a',
            borderRadius: 10,
            padding: '9px 18px',
            fontSize: 13,
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          🏆 Abrir Placar Global / Turma (SQLite · Turso)
        </button>
      </div>

      {/* Compact Local Top 5 Preview */}
      {scores.length > 0 && (
        <div
          style={{
            position: 'relative',
            zIndex: 1,
            width: '100%',
            maxWidth: 560,
            background: 'rgba(10, 14, 28, 0.78)',
            border: '1px solid rgba(148,163,184,0.18)',
            borderRadius: 12,
            padding: '12px 14px',
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 800, color: '#fbbf24', letterSpacing: '0.16em', marginBottom: 8 }}>
            📜 SEUS MELHORES RECORDES NESTE DISPOSITIVO
          </div>
          {scores.slice(0, 5).map((s, idx) => (
            <div
              key={`${s.name}-${idx}`}
              style={{
                display: 'grid',
                gridTemplateColumns: '32px 1fr 90px 56px 84px',
                fontSize: 12,
                padding: '5px 4px',
                borderTop: idx > 0 ? '1px solid rgba(148,163,184,0.08)' : undefined,
              }}
            >
              <span style={{ color: idx === 0 ? '#fbbf24' : '#64748b', fontWeight: 800 }}>#{idx + 1}</span>
              <span style={{ color: '#f1f5f9', fontWeight: 700 }}>{s.name}</span>
              <span style={{ color: '#38bdf8', fontWeight: 800 }}>{formatPower(s.power)}</span>
              <span style={{ color: '#94a3b8' }}>Nv.{s.stage}</span>
              <span style={{ color: '#64748b', textAlign: 'right' }}>{s.date}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
