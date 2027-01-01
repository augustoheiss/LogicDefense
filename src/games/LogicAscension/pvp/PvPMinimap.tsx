/**
 * PvPMinimap — Zero-DOM-Overhead Canvas Tactical Minimap for the 43×25 Shared Arena
 * Displays Solar vs Obsidian players, Bounty Crowns, Sacrifice Marks, Channeling Beams,
 * Tier 1-4 Altars, Contested Buff Relics, Neutral Monsters, and both Citadel Cores!
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  PVP_FLAG_ALIVE,
  PVP_FLAG_BOUNTY,
  PVP_FLAG_CHANNELING,
  PVP_FLAG_SACRIFICE,
  TILE_OBSIDIAN_BASE,
  TILE_ORACLE_SANCTUM,
  TILE_SOLAR_BASE,
  TILE_WALL,
  type PvPStaticMap,
  type PvPWorldRefState,
} from './pvpTypes';

interface PvPMinimapProps {
  map: PvPStaticMap | null;
  worldRef: React.MutableRefObject<PvPWorldRefState>;
  myPeerId: string | null;
  compact?: boolean;
}

const CELL = 5;

const TIER_COLORS: Record<number, string> = {
  1: '#34d399',
  2: '#38bdf8',
  3: '#c084fc',
  4: '#fde047',
};

export function PvPMinimap({ map, worldRef, myPeerId, compact = false }: PvPMinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!map) return;
    const id = setInterval(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const w = map.cols * CELL;
      const h = map.rows * CELL;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      ctx.fillStyle = '#030612';
      ctx.fillRect(0, 0, w, h);

      // Static arena terrain
      for (let r = 0; r < map.rows; r++) {
        for (let c = 0; c < map.cols; c++) {
          const t = map.grid[r][c];
          if (t === TILE_WALL) {
            ctx.fillStyle = '#0f172a';
          } else if (t === TILE_SOLAR_BASE) {
            ctx.fillStyle = 'rgba(14, 165, 233, 0.25)';
          } else if (t === TILE_OBSIDIAN_BASE) {
            ctx.fillStyle = 'rgba(168, 85, 247, 0.25)';
          } else if (t === TILE_ORACLE_SANCTUM) {
            ctx.fillStyle = 'rgba(250, 204, 21, 0.2)';
          } else {
            ctx.fillStyle = '#1e293b';
          }
          ctx.fillRect(c * CELL, r * CELL, CELL - 0.5, CELL - 0.5);
        }
      }

      const world = worldRef.current;

      // Cores
      for (const core of map.cores) {
        const [hp, shielded] = world.cores[core.team];
        ctx.fillStyle = hp > 0 ? (core.team === 0 ? '#38bdf8' : '#c084fc') : '#475569';
        ctx.fillRect(core.col * CELL - 2, core.row * CELL - 2, CELL + 4, CELL + 4);
        if (shielded && hp > 0) {
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 1;
          ctx.strokeRect(core.col * CELL - 3, core.row * CELL - 3, CELL + 6, CELL + 6);
        }
      }

      // Math Altars (Tier 1..4 + Sacrifice) rendered as small diamonds so they never look like player dots!
      for (const a of world.altars) {
        if (a.cdSec > 0) {
          ctx.fillStyle = 'rgba(148,163,184,0.22)';
        } else if (a.kind === 'sacrifice') {
          ctx.fillStyle = '#fb7185';
        } else {
          ctx.fillStyle = TIER_COLORS[a.tier] ?? '#34d399';
        }
        const ax = a.col * CELL + CELL / 2;
        const ay = a.row * CELL + CELL / 2;
        const r = a.kind === 'oracle' ? 3.8 : 2.2;
        ctx.beginPath();
        ctx.moveTo(ax, ay - r);
        ctx.lineTo(ax + r, ay);
        ctx.lineTo(ax, ay + r);
        ctx.lineTo(ax - r, ay);
        ctx.closePath();
        ctx.fill();
      }

      // Contested Buff Relics
      for (const b of world.buffs) {
        if (b.cdSec > 0) continue;
        ctx.fillStyle = '#facc15';
        ctx.fillRect(b.col * CELL + 1, b.row * CELL + 1, CELL - 2, CELL - 2);
      }

      // Neutral Monsters & Boss
      for (const m of world.monsters.values()) {
        ctx.fillStyle = m.isBoss ? '#ec4899' : m.shielded ? '#f59e0b' : '#fb923c';
        ctx.beginPath();
        ctx.arc(m.col * CELL + CELL / 2, m.row * CELL + CELL / 2, m.isBoss ? 4.0 : 2.1, 0, Math.PI * 2);
        ctx.fill();
      }

      // Players (Allies, Enemies, Bounty Crown, Sacrifice Mark, Heavy Channeling)
      for (const p of world.players.values()) {
        if (!(p.flags & PVP_FLAG_ALIVE)) continue;
        const px = p.renderCol * CELL + CELL / 2;
        const py = p.renderRow * CELL + CELL / 2;
        const isMe = p.id === myPeerId;
        const isChanneling = Boolean(p.flags & PVP_FLAG_CHANNELING) && p.channelTier >= 3;
        const isSac = Boolean(p.flags & PVP_FLAG_SACRIFICE);
        const isBounty = Boolean(p.flags & PVP_FLAG_BOUNTY);

        if (isChanneling || isSac || isBounty) {
          ctx.strokeStyle = isSac ? '#fb7185' : '#fde047';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(px, py, 5.2, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.fillStyle = isMe ? '#4ade80' : p.team === 0 ? '#38bdf8' : '#f472b6';
        ctx.beginPath();
        ctx.arc(px, py, isMe ? 4.5 : 3.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isMe ? '#ffffff' : '#020617';
        ctx.lineWidth = isMe ? 1.6 : 1.0;
        ctx.stroke();
      }
    }, 90);
    return () => clearInterval(id);
  }, [map, worldRef, myPeerId]);

  if (!map) return null;

  const fullW = map.cols * CELL;
  const fullH = map.rows * CELL;
  const scale = compact ? (expanded ? 0.82 : 0.52) : 1;
  const displayW = Math.round(fullW * scale);
  const displayH = Math.round(fullH * scale);

  return (
    <div
      onClick={compact ? () => setExpanded((v) => !v) : undefined}
      title={compact ? 'Toque para ampliar/reduzir o minimapa' : undefined}
      style={{
        position: 'absolute',
        right: compact ? 8 : 12,
        top: compact ? 8 : 12,
        zIndex: 25,
        background: 'rgba(4, 7, 18, 0.86)',
        border: '1px solid rgba(56, 189, 248, 0.42)',
        borderRadius: compact ? 8 : 10,
        padding: compact ? 4 : 6,
        backdropFilter: 'blur(6px)',
        pointerEvents: compact ? 'auto' : 'none',
        cursor: compact ? 'pointer' : 'default',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: compact && !expanded ? 7.5 : 9,
          fontWeight: 800,
          color: '#94a3b8',
          marginBottom: compact ? 2 : 4,
          gap: 4,
        }}
      >
        <span style={{ color: '#38bdf8' }}>☀️{compact && !expanded ? '' : ' SOLAR'}</span>
        <span style={{ color: '#fde047' }}>{compact ? (expanded ? '🔽' : '🗺️') : '🟡 ORÁCULO'}</span>
        <span style={{ color: '#c084fc' }}>{compact && !expanded ? '' : 'OBSIDIANA '}🔮</span>
      </div>
      <canvas
        ref={canvasRef}
        style={{
          display: 'block',
          width: displayW,
          height: displayH,
          borderRadius: 5,
        }}
      />
    </div>
  );
}
