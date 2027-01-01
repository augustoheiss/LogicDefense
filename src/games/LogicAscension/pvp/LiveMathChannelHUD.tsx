/**
 * LiveMathChannelHUD — Non-Blocking Real-Time Math Solving Overlay (~20% bottom strip)
 * The 3D/2D battlefield stays 100% visible while you solve with keys [1][2][3][4] or tap!
 * Press [ESC] or [Shift] (Dash) to abort immediately and dodge enemy fire.
 */

import { useEffect, useState } from 'react';
import type { ActiveMathChannel } from './pvpTypes';

interface LiveMathChannelHUDProps {
  channel: ActiveMathChannel;
  isMobile?: boolean;
  onAnswer: (qid: string, choiceIdx: number) => void;
  onCancel: () => void;
}

const TIER_THEME: Record<number, { accent: string; bg: string; badge: string }> = {
  1: { accent: '#34d399', bg: 'rgba(6, 78, 59, 0.42)', badge: '🟢 TIER 1 · BÁSICO' },
  2: { accent: '#38bdf8', bg: 'rgba(12, 74, 110, 0.42)', badge: '🔵 TIER 2 · MENTAL' },
  3: { accent: '#c084fc', bg: 'rgba(88, 28, 135, 0.44)', badge: '🟣 TIER 3 · ÉPICO' },
  4: { accent: '#fde047', bg: 'rgba(113, 63, 18, 0.48)', badge: '🟡 TIER 4 · ORÁCULO' },
};

function FractionChoiceLabel({ text }: { text: string }) {
  const parts = text.split('/');
  if (parts.length !== 2) return <span>{text}</span>;
  return (
    <span
      style={{
        display: 'inline-flex',
        flexDirection: 'column',
        alignItems: 'center',
        lineHeight: 1.0,
        verticalAlign: 'middle',
      }}
    >
      <span style={{ fontSize: '0.8em', paddingBottom: 1 }}>{parts[0]}</span>
      <span style={{ width: '115%', height: 2, background: 'currentColor', borderRadius: 2 }} />
      <span style={{ fontSize: '0.8em', paddingTop: 1 }}>{parts[1]}</span>
    </span>
  );
}

export function LiveMathChannelHUD({ channel, isMobile = false, onAnswer, onCancel }: LiveMathChannelHUDProps) {
  const [remPct, setRemPct] = useState(100);
  const [remSec, setRemSec] = useState(Math.ceil(channel.timeoutMs / 1000));
  const [locked, setLocked] = useState(false);

  const isSacrifice = channel.altarKind === 'sacrifice';
  const theme = isSacrifice
    ? { accent: '#fb7185', bg: 'rgba(136, 19, 55, 0.5)', badge: '💀 SACRIFÍCIO (×½ → ×3!)' }
    : (TIER_THEME[channel.tier] ?? TIER_THEME[1]);

  useEffect(() => {
    setLocked(false);
    const id = setInterval(() => {
      const elapsed = performance.now() - channel.openedAtMs;
      const leftMs = Math.max(0, channel.timeoutMs - elapsed);
      setRemPct((leftMs / channel.timeoutMs) * 100);
      setRemSec(Math.ceil(leftMs / 1000));
    }, 80);
    return () => clearInterval(id);
  }, [channel.qid, channel.openedAtMs, channel.timeoutMs]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (locked) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
        return;
      }
      if (e.key === '1' || e.key === '2' || e.key === '3' || e.key === '4') {
        e.preventDefault();
        const idx = Number(e.key) - 1;
        setLocked(true);
        onAnswer(channel.qid, idx);
      }
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [channel.qid, locked, onAnswer, onCancel]);

  return (
    <div
      style={{
        position: 'absolute',
        left: '50%',
        bottom: isMobile ? 10 : 14,
        transform: 'translateX(-50%)',
        width: isMobile ? 'calc(100% - 16px)' : 'min(760px, calc(100% - 24px))',
        zIndex: 42,
        background: `linear-gradient(180deg, rgba(6, 10, 24, 0.92) 0%, ${theme.bg} 100%)`,
        backdropFilter: 'blur(10px)',
        border: `2px solid ${channel.contested ? '#f97316' : theme.accent}`,
        borderRadius: 16,
        padding: '10px 14px 12px',
        boxShadow: channel.contested
          ? '0 0 32px rgba(249,115,22,0.55), 0 12px 32px rgba(0,0,0,0.65)'
          : `0 0 24px ${theme.accent}44, 0 12px 32px rgba(0,0,0,0.65)`,
        color: '#f8fafc',
        pointerEvents: 'auto',
      }}
    >
      {/* Top Status Strip + Countdown Bar */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 8,
          flexWrap: 'wrap',
          marginBottom: 6,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span
            style={{
              fontSize: 10,
              fontWeight: 900,
              letterSpacing: '0.12em',
              color: theme.accent,
              background: 'rgba(2, 6, 23, 0.72)',
              border: `1px solid ${theme.accent}66`,
              padding: '2px 8px',
              borderRadius: 99,
            }}
          >
            {theme.badge}
          </span>
          <span style={{ fontSize: 11, fontWeight: 700, color: '#cbd5e1' }}>
            {channel.lensTitle}
          </span>
          {channel.contested && (
            <span
              style={{
                fontSize: 10,
                fontWeight: 900,
                color: '#fff',
                background: 'linear-gradient(135deg, #ea580c, #dc2626)',
                padding: '2px 8px',
                borderRadius: 99,
              }}
            >
              ⚔️ DISPUTA AO VIVO{channel.rivalName ? ` vs ${channel.rivalName}` : ''}!
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 10, fontWeight: 800, color: channel.anchored ? '#fda4af' : '#6ee7b7' }}>
            {channel.anchored
              ? isMobile
                ? '🛡️ Canalizando (ao vivo!)'
                : '🛡️ Canalizando Fixo (MUNDO AO VIVO!)'
              : isMobile
                ? '⚡ Responda rápido!'
                : '🏃 Walk & Solve (WASD livre!)'}
          </span>
          <span style={{ fontSize: 12, fontWeight: 900, color: remSec <= 4 ? '#f87171' : '#fde047' }}>
            ⏱ {remSec}s
          </span>
          <button
            type="button"
            onClick={onCancel}
            style={{
              background: 'rgba(239, 68, 68, 0.2)',
              border: '1px solid rgba(248, 113, 113, 0.5)',
              color: '#fecaca',
              borderRadius: 7,
              padding: isMobile ? '4px 10px' : '2px 8px',
              fontSize: 10.5,
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            {isMobile ? '✕ Fugir' : '[ESC/Shift] Fugir'}
          </button>
        </div>
      </div>

      {/* Slim countdown bar */}
      <div style={{ height: 4, width: '100%', background: 'rgba(15,23,42,0.8)', borderRadius: 99, overflow: 'hidden', marginBottom: 8 }}>
        <div
          style={{
            height: '100%',
            width: `${remPct}%`,
            background: remSec <= 4 ? '#ef4444' : theme.accent,
            transition: 'width 80ms linear',
          }}
        />
      </div>

      {/* Expression + 4 Fast-Response Choice Buttons (2x2 touch-friendly grid on mobile!) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: isMobile ? '1fr' : 'minmax(180px, 1.15fr) minmax(280px, 1.85fr)',
          gap: isMobile ? 8 : 12,
          alignItems: 'center',
        }}
      >
        <div style={{ textAlign: isMobile ? 'center' : 'left' }}>
          <div
            style={{
              fontSize: isMobile ? 22 : 'clamp(20px, 2.8vw, 28px)',
              fontWeight: 900,
              color: '#ffffff',
              letterSpacing: '0.02em',
              lineHeight: 1.12,
            }}
          >
            {channel.expression}
          </div>
          {channel.hint && (
            <div style={{ fontSize: 11, color: '#cbd5e1', marginTop: 3, lineHeight: 1.3 }}>
              💡 {channel.hint}
            </div>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(4, minmax(0, 1fr))', gap: 8 }}>
          {channel.choices.map((lbl, idx) => (
            <button
              key={`${channel.qid}-${idx}`}
              type="button"
              disabled={locked}
              onClick={() => {
                if (locked) return;
                setLocked(true);
                onAnswer(channel.qid, idx);
              }}
              style={{
                position: 'relative',
                minHeight: 54,
                background: 'rgba(15, 23, 42, 0.92)',
                border: `1.5px solid ${theme.accent}99`,
                borderRadius: 11,
                color: '#f8fafc',
                fontSize: 18,
                fontWeight: 900,
                cursor: locked ? 'wait' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '6px 4px',
                transition: 'transform 90ms ease, background 90ms ease',
              }}
            >
              <span
                style={{
                  position: 'absolute',
                  top: 3,
                  left: 6,
                  fontSize: 9,
                  fontWeight: 900,
                  color: theme.accent,
                  opacity: 0.9,
                }}
              >
                [{idx + 1}]
              </span>
              <FractionChoiceLabel text={lbl} />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
