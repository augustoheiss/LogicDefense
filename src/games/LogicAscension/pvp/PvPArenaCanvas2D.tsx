/**
 * PvPArenaCanvas2D — Ultra-Crisp 60fps 2D Arena Renderer for Logic Ascension PvP (25×43)
 * Ideal for Classroom Mode (15v15 = 30 players on school Chromebooks) & automatic WebGL fallback.
 */

import React, { useEffect, useRef } from 'react';
import { formatPower } from '../utils';
import type { AimPoint, PlayerPos } from '../types';
import {
  PVP_FLAG_ALIVE,
  PVP_FLAG_AURA,
  PVP_FLAG_BOUNTY,
  PVP_FLAG_CHANNELING,
  PVP_FLAG_CURSE,
  PVP_FLAG_SACRIFICE,
  TILE_OBSIDIAN_BASE,
  TILE_ORACLE_SANCTUM,
  TILE_SOLAR_BASE,
  TILE_WALL,
  type PvPStaticMap,
  type PvPWorldRefState,
} from './pvpTypes';

interface PvPArenaCanvas2DProps {
  map: PvPStaticMap;
  worldRef: React.MutableRefObject<PvPWorldRefState>;
  myPeerId: string | null;
  cameraPosRef: React.MutableRefObject<PlayerPos>;
  aimPointRef: React.MutableRefObject<AimPoint>;
  onPointerFireChange: (firing: boolean) => void;
  onAltarInteract: (altarId: string) => void;
  onSceneReady?: () => void;
}

const CELL = 46;
const TIER_COLOR: Record<number, string> = {
  1: '#34d399',
  2: '#38bdf8',
  3: '#c084fc',
  4: '#fde047',
};

export function PvPArenaCanvas2D({
  map,
  worldRef,
  myPeerId,
  cameraPosRef,
  aimPointRef,
  onPointerFireChange,
  onSceneReady,
}: PvPArenaCanvas2DProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const camRef = useRef({ x: cameraPosRef.current.col * CELL, y: cameraPosRef.current.row * CELL });
  const onSceneReadyRef = useRef(onSceneReady);
  onSceneReadyRef.current = onSceneReady;

  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let notifiedReady = false;

    const draw = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const canvas = canvasRef.current;
      if (!canvas) {
        rafId = requestAnimationFrame(draw);
        return;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(320, Math.round(rect.width));
      const h = Math.max(320, Math.round(rect.height));
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#040610';
      ctx.fillRect(0, 0, w, h);

      const targetX = cameraPosRef.current.col * CELL + CELL / 2;
      const targetY = cameraPosRef.current.row * CELL + CELL / 2;
      camRef.current.x += (targetX - camRef.current.x) * (1 - Math.exp(-10 * dt));
      camRef.current.y += (targetY - camRef.current.y) * (1 - Math.exp(-10 * dt));

      const ox = w / 2 - camRef.current.x;
      const oy = h / 2 - camRef.current.y;
      const world = worldRef.current;
      const dtExtrap = Math.min(0.08, Math.max(0, (now - world.lastSnapAt) / 1000));

      ctx.save();
      ctx.translate(ox, oy);

      // 1. Arena Tiles
      for (let r = 0; r < map.rows; r++) {
        for (let c = 0; c < map.cols; c++) {
          const code = map.grid[r][c];
          const x = c * CELL;
          const y = r * CELL;
          if (code === TILE_WALL) {
            ctx.fillStyle = '#0b1120';
            ctx.fillRect(x, y, CELL, CELL);
            ctx.strokeStyle = 'rgba(148,163,184,0.14)';
            ctx.strokeRect(x + 2, y + 2, CELL - 4, CELL - 4);
            continue;
          }
          ctx.fillStyle =
            code === TILE_SOLAR_BASE
              ? '#0e3652'
              : code === TILE_OBSIDIAN_BASE
                ? '#361550'
                : code === TILE_ORACLE_SANCTUM
                  ? '#45350f'
                  : c < map.cols / 2
                    ? '#162033'
                    : '#1d1830';
          ctx.fillRect(x + 1, y + 1, CELL - 2, CELL - 2);
        }
      }

      // 2. Citadel Cores
      for (const core of map.cores) {
        const [hp, shielded] = world.cores[core.team];
        const cx = core.col * CELL + CELL / 2;
        const cy = core.row * CELL + CELL / 2;
        const color = core.team === 0 ? '#38bdf8' : '#c084fc';
        if (shielded && hp > 0) {
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(cx, cy, CELL * 0.78, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = hp > 0 ? color : '#475569';
        ctx.beginPath();
        ctx.arc(cx, cy, CELL * 0.56, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 11px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${core.team === 0 ? '☀️' : '🔮'} ${hp}`, cx, cy);
      }

      // 3. Math Altars (Tier 1..4 + Sacrifice)
      for (const a of world.altars) {
        const ax = a.col * CELL + CELL / 2;
        const ay = a.row * CELL + CELL / 2;
        const ready = a.cdSec <= 0;
        const color = a.kind === 'sacrifice' ? '#fb7185' : (TIER_COLOR[a.tier] ?? '#34d399');
        ctx.strokeStyle = a.contestants > 1 ? '#f97316' : color;
        ctx.lineWidth = a.kind === 'oracle' ? 3.5 : 2.2;
        ctx.globalAlpha = ready ? 0.95 : 0.28;
        ctx.beginPath();
        ctx.arc(ax, ay, a.kind === 'oracle' ? CELL * 0.68 : CELL * 0.44, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = `${color}33`;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = ready ? '#f8fafc' : '#94a3b8';
        ctx.font = 'bold 10px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const txt = !ready ? `${a.cdSec}s` : a.kind === 'sacrifice' ? '💀×3' : a.kind === 'oracle' ? '👑T4' : `T${a.tier}`;
        ctx.fillText(txt, ax, ay);
      }

      // 4. Buff Relics
      for (const b of world.buffs) {
        const bx = b.col * CELL + CELL / 2;
        const by = b.row * CELL + CELL / 2;
        if (b.cdSec > 0) {
          ctx.fillStyle = '#64748b';
          ctx.font = 'bold 10px Inter, sans-serif';
          ctx.fillText(`${b.cdSec}s`, bx, by);
          continue;
        }
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.moveTo(bx, by - 13);
        ctx.lineTo(bx + 13, by);
        ctx.lineTo(bx, by + 13);
        ctx.lineTo(bx - 13, by);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#020617';
        ctx.font = 'bold 10px Inter, sans-serif';
        ctx.fillText(b.label, bx, by);
      }

      // 5. Neutral Monsters & Allied Bosses
      const alpha = 1 - Math.exp(-14 * dt);
      for (const m of world.monsters.values()) {
        m.renderRow += (m.row - m.renderRow) * alpha;
        m.renderCol += (m.col - m.renderCol) * alpha;
        const mx = m.renderCol * CELL + CELL / 2;
        const my = m.renderRow * CELL + CELL / 2;
        const rad = m.isBoss ? 24 : 15;
        ctx.fillStyle = m.isBoss ? (m.team === 0 ? '#38bdf8' : '#ec4899') : m.shielded ? '#f59e0b' : '#fb923c';
        ctx.beginPath();
        ctx.arc(mx, my, rad, 0, Math.PI * 2);
        ctx.fill();
        if (m.shielded) {
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 10px Inter, sans-serif';
        ctx.fillText(`${m.hp}/${m.maxHp}`, mx, my);
      }

      // 6. Players (Smoothly Interpolated!)
      for (const p of world.players.values()) {
        if (!(p.flags & PVP_FLAG_ALIVE)) continue;
        p.renderRow += (p.row - p.renderRow) * alpha;
        p.renderCol += (p.col - p.renderCol) * alpha;
        const px = p.renderCol * CELL + CELL / 2;
        const py = p.renderRow * CELL + CELL / 2;
        const isMe = p.id === myPeerId;
        const hasAura = Boolean(p.flags & PVP_FLAG_AURA);
        const hasSac = Boolean(p.flags & PVP_FLAG_SACRIFICE);
        const isChan = Boolean(p.flags & PVP_FLAG_CHANNELING);
        const isBounty = Boolean(p.flags & PVP_FLAG_BOUNTY);
        const isCursed = Boolean(p.flags & PVP_FLAG_CURSE);

        if (hasAura || hasSac || isChan) {
          ctx.strokeStyle = hasSac ? '#fb7185' : '#fde047';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(px, py, 22, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.fillStyle = isMe ? '#22c55e' : p.team === 0 ? '#0ea5e9' : '#c026d3';
        ctx.beginPath();
        ctx.arc(px, py, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = isMe ? 2.5 : 1.4;
        ctx.stroke();

        const prefix = `${isMe ? '⭐ VOCÊ · ' : ''}${isBounty ? '👑' : ''}${hasSac ? '💀' : ''}${isChan ? '🧠' : ''}`;
        ctx.fillStyle = isMe ? '#86efac' : p.team === 0 ? '#7dd3fc' : '#f5d0fe';
        ctx.font = 'bold 11px Inter, sans-serif';
        ctx.fillText(`${prefix}${p.nick.slice(0, 10)} (${formatPower(p.power)})${isCursed ? '⚠️' : ''}`, px, py - 22);
      }

      // 7. Projectiles & Enemy Orbs & FX
      for (const pr of world.projectiles) {
        const px = (pr.col + pr.vc * dtExtrap) * CELL + CELL / 2;
        const py = (pr.row + pr.vr * dtExtrap) * CELL + CELL / 2;
        ctx.fillStyle = pr.isGolden ? '#fde047' : pr.team === 0 ? '#38bdf8' : '#f472b6';
        ctx.beginPath();
        ctx.arc(px, py, pr.isGolden ? 6 : 4, 0, Math.PI * 2);
        ctx.fill();
      }
      for (const o of world.enemyOrbs) {
        const oxp = (o.col + o.vc * dtExtrap) * CELL + CELL / 2;
        const oyp = (o.row + o.vr * dtExtrap) * CELL + CELL / 2;
        ctx.fillStyle = '#fb7185';
        ctx.beginPath();
        ctx.arc(oxp, oyp, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
      for (const fx of world.fx) {
        const age = Math.max(0, (now - fx.createdAt) / 650);
        if (age >= 1) continue;
        const fxX = fx.col * CELL + CELL / 2;
        const fxY = fx.row * CELL + CELL / 2;
        ctx.strokeStyle = fx.color;
        ctx.globalAlpha = Math.max(0, 1 - age);
        ctx.lineWidth = fx.kind === 'nova' ? 4 : 2;
        ctx.beginPath();
        ctx.arc(fxX, fxY, Math.max(1, age * fx.maxRadius * CELL), 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // Aim reticle
      if (aimPointRef.current.active) {
        const ax = aimPointRef.current.col * CELL + CELL / 2;
        const ay = aimPointRef.current.row * CELL + CELL / 2;
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(ax, ay, 10, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();
      if (!notifiedReady) {
        notifiedReady = true;
        onSceneReadyRef.current?.();
      }
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [map, worldRef, myPeerId, cameraPosRef, aimPointRef]);

  const updateAim = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'touch') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const wx = sx - rect.width / 2 + camRef.current.x;
    const wy = sy - rect.height / 2 + camRef.current.y;
    aimPointRef.current = {
      row: (wy - CELL / 2) / CELL,
      col: (wx - CELL / 2) / CELL,
      active: true,
    };
  };

  return (
    <canvas
      ref={canvasRef}
      onContextMenu={(e) => e.preventDefault()}
      onPointerMove={updateAim}
      onPointerDown={(e) => {
        if (e.pointerType === 'touch') return;
        updateAim(e);
        if (e.button === 0) onPointerFireChange(true);
      }}
      onPointerUp={(e) => {
        if (e.pointerType === 'touch') return;
        onPointerFireChange(false);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'touch') return;
        onPointerFireChange(false);
      }}
      style={{ width: '100%', height: '100%', display: 'block', cursor: 'crosshair', touchAction: 'none' }}
    />
  );
}
