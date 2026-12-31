import React, { useEffect, useRef } from 'react';
import type {
  AimPoint,
  EnemyProjectile,
  FloatingText,
  LiveMonster,
  LiveProjectile,
  PlayerPos,
  Tile,
} from '../types';
import { GRID_COLS, GRID_ROWS } from '../mapData';
import { formatPower } from '../utils';
import type { ChronoGhost } from '../../_shared/ghostEngine';
import { sampleGhostAt } from '../../_shared/ghostEngine';
import type { CitadelBiome } from '../scene3d/biomes';
import type { LiveRivalPose } from '../scene3d/CitadelScene3D';

interface CitadelCanvas2DProps {
  grid: Tile[][];
  playerPos: PlayerPos;
  heroPosRef: React.MutableRefObject<PlayerPos>;
  playerPower: number;
  biome: CitadelBiome;
  paused: boolean;
  auraActive?: boolean;
  liveMonstersRef: React.MutableRefObject<LiveMonster[]>;
  projectilesRef: React.MutableRefObject<LiveProjectile[]>;
  enemyProjectilesRef: React.MutableRefObject<EnemyProjectile[]>;
  aimPointRef: React.MutableRefObject<AimPoint>;
  ghosts: ChronoGhost[];
  runStartPerfMs: number;
  liveRival: LiveRivalPose | null;
  floatingTexts: FloatingText[];
  onShootAt: (targetRow: number, targetCol: number) => void;
  onTileClick: (row: number, col: number) => void;
}

const CELL = 52;

/**
 * Crisp HD 2D Canvas fallback renderer — activates automatically if WebGL2 fails
 * or when the player toggles "Modo 2D Leve" on older mobile hardware.
 */
export function CitadelCanvas2D({
  grid,
  playerPos,
  heroPosRef,
  playerPower,
  biome,
  paused,
  auraActive = false,
  liveMonstersRef,
  projectilesRef,
  enemyProjectilesRef,
  aimPointRef,
  ghosts,
  runStartPerfMs,
  liveRival,
  floatingTexts,
  onShootAt,
  onTileClick,
}: CitadelCanvas2DProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const camRef = useRef({ x: playerPos.col * CELL, y: playerPos.row * CELL });

  useEffect(() => {
    let rafId = 0;
    const draw = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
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
      ctx.fillStyle = biome.voidBg;
      ctx.fillRect(0, 0, w, h);

      // Smooth continuous camera centered on heroPosRef
      const hPos = heroPosRef.current;
      const targetX = hPos.col * CELL + CELL / 2;
      const targetY = hPos.row * CELL + CELL / 2;
      camRef.current.x += (targetX - camRef.current.x) * 0.18;
      camRef.current.y += (targetY - camRef.current.y) * 0.18;

      const ox = w / 2 - camRef.current.x;
      const oy = h / 2 - camRef.current.y;
      const now = performance.now();
      const t = now * 0.001;

      ctx.save();
      ctx.translate(ox, oy);

      for (let r = 0; r < GRID_ROWS; r++) {
        for (let c = 0; c < GRID_COLS; c++) {
          const tile = grid[r][c];
          if (tile.type === 'WALL') continue;
          const x = c * CELL;
          const y = r * CELL;

          if (tile.type === 'FOG') {
            ctx.fillStyle = biome.fogMistPrimary;
            ctx.fillRect(x + 1, y + 1, CELL - 2, CELL - 2);
            ctx.strokeStyle = `${biome.fogMistSecondary}66`;
            ctx.strokeRect(x + 2, y + 2, CELL - 4, CELL - 4);
            continue;
          }

          ctx.fillStyle = r <= 7 ? biome.buffWingTint : r >= 13 ? biome.sacWingTint : biome.floorBase;
          ctx.fillRect(x + 1, y + 1, CELL - 2, CELL - 2);
          ctx.strokeStyle = `${biome.wallTrim}44`;
          ctx.lineWidth = 1.5;
          ctx.strokeRect(x + 2, y + 2, CELL - 4, CELL - 4);

          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';

          if (tile.type === 'TRICKY_BUFF') {
            const good = (tile.multiplier ?? 1) >= 1;
            ctx.fillStyle = good ? '#fbbf24' : '#f43f5e';
            ctx.beginPath();
            ctx.moveTo(x + CELL / 2, y + 10);
            ctx.lineTo(x + CELL - 12, y + CELL / 2);
            ctx.lineTo(x + CELL / 2, y + CELL - 10);
            ctx.lineTo(x + 12, y + CELL / 2);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = '#020617';
            ctx.font = 'bold 12px Inter, sans-serif';
            ctx.fillText(tile.multiplierLabel ?? '×2', x + CELL / 2, y + CELL / 2);
          } else if (tile.type === 'MAJOR_CHOICE') {
            const isBuff = tile.pathId === 'buff';
            ctx.strokeStyle = isBuff ? '#38bdf8' : '#fb7185';
            ctx.lineWidth = 2.5;
            ctx.strokeRect(x + 5, y + 5, CELL - 10, CELL - 10);
            ctx.fillStyle = isBuff ? '#7dd3fc' : '#fda4af';
            ctx.font = 'bold 12px Inter, sans-serif';
            ctx.fillText(tile.multiplierLabel ?? '', x + CELL / 2, y + CELL / 2);
          } else if (tile.type === 'MONSTER' || tile.type === 'BOSS') {
            const lvl = tile.level ?? 5;
            const isStronger = lvl >= playerPower;
            const huntable = tile.type === 'MONSTER' && !tile.shielded && !isStronger;
            const flashing = (tile.hitFlashUntil ?? 0) > now;
            ctx.fillStyle = flashing
              ? '#ffffff'
              : tile.type === 'BOSS'
                ? '#ec4899'
                : isStronger
                  ? '#f97316'
                  : huntable
                    ? '#10b981'
                    : '#a855f7';
            ctx.beginPath();
            ctx.arc(x + CELL / 2, y + CELL / 2, tile.type === 'BOSS' ? 19 : 15, 0, Math.PI * 2);
            ctx.fill();
            if (tile.shielded) {
              ctx.strokeStyle = '#fde047';
              ctx.lineWidth = 3;
              ctx.stroke();
            }
            ctx.fillStyle = flashing ? '#020617' : '#ffffff';
            ctx.font = 'bold 11px Inter, sans-serif';
            ctx.fillText(formatPower(lvl), x + CELL / 2, y + CELL / 2);

            // Live HP bar ONLY on arrow-damageable unshielded weaker monsters!
            if (huntable) {
              const maxHp = tile.maxHp ?? 2;
              const hp = tile.hp ?? maxHp;
              const ratio = Math.max(0, Math.min(1, hp / maxHp));
              ctx.fillStyle = '#020617';
              ctx.fillRect(x + 8, y + 3, CELL - 16, 5);
              ctx.fillStyle = ratio > 0.5 ? '#34d399' : '#fbbf24';
              ctx.fillRect(x + 9, y + 4, (CELL - 18) * ratio, 3);
            }
          } else if (tile.type === 'PORTAL') {
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(x + CELL / 2, y + CELL / 2, 16 + Math.sin(t * 4) * 2, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      }

      // Warm torchlight radial glow around continuous hero
      const hx = hPos.col * CELL + CELL / 2;
      const hy = hPos.row * CELL + CELL / 2;
      const grad = ctx.createRadialGradient(hx, hy, 8, hx, hy, CELL * 3.5);
      grad.addColorStop(0, `${auraActive ? '#fde047' : biome.torchColor}44`);
      grad.addColorStop(1, 'transparent');
      ctx.fillStyle = grad;
      ctx.fillRect(hx - CELL * 3.5, hy - CELL * 3.5, CELL * 7.0, CELL * 7.0);

      // Continuous living monsters & Boss with live HP bars!
      for (const m of liveMonstersRef.current) {
        const mx = (m.col + 0.5) * CELL;
        const my = (m.row + 0.5) * CELL;
        const isStronger = m.level >= playerPower;
        const flashing = m.hitFlashUntil > now;
        ctx.fillStyle = flashing
          ? '#ffffff'
          : m.isBoss
            ? '#ec4899'
            : isStronger
              ? '#f97316'
              : m.shielded
                ? '#a855f7'
                : '#10b981';
        ctx.beginPath();
        ctx.arc(mx, my, m.isBoss ? 21 : 15, 0, Math.PI * 2);
        ctx.fill();
        if (m.shielded || m.isBoss) {
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 3;
          ctx.stroke();
        }
        ctx.fillStyle = flashing ? '#020617' : '#ffffff';
        ctx.font = 'bold 11px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(formatPower(m.level), mx, my);

        const ratio = Math.max(0, Math.min(1, m.hp / Math.max(1, m.maxHp)));
        const bw = m.isBoss ? 48 : 34;
        ctx.fillStyle = '#020617';
        ctx.fillRect(mx - bw / 2, my - (m.isBoss ? 28 : 22), bw, 5);
        ctx.fillStyle = m.isBoss ? '#ec4899' : !isStronger && !m.shielded ? '#34d399' : auraActive ? '#fde047' : '#fb7185';
        ctx.fillRect(mx - bw / 2 + 1, my - (m.isBoss ? 27 : 21), (bw - 2) * ratio, 3);
      }

      // Live 60fps hostile enemy plasma fireballs
      for (const orb of enemyProjectilesRef.current) {
        const ox2 = (orb.col + 0.5) * CELL;
        const oy2 = (orb.row + 0.5) * CELL;
        ctx.fillStyle = orb.color;
        ctx.beginPath();
        ctx.arc(ox2, oy2, Math.max(5, orb.radius * 22), 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ox2, oy2, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Ghosts & live rival
      const elapsed = Math.max(0, now - runStartPerfMs);
      for (const g of ghosts) {
        const pose = sampleGhostAt(g, elapsed);
        if (!pose) continue;
        const gx = pose.col * CELL + CELL / 2;
        const gy = pose.row * CELL + CELL / 2;
        ctx.fillStyle = `${pose.color}88`;
        ctx.beginPath();
        ctx.arc(gx, gy, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = pose.color;
        ctx.font = 'bold 10px Inter, sans-serif';
        ctx.fillText(`👻 ${pose.nickname}`, gx, gy - 18);
      }
      if (liveRival) {
        const rx = liveRival.col * CELL + CELL / 2;
        const ry = liveRival.row * CELL + CELL / 2;
        ctx.fillStyle = 'rgba(34, 211, 238, 0.72)';
        ctx.beginPath();
        ctx.arc(rx, ry, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#67e8f9';
        ctx.font = 'bold 10px Inter, sans-serif';
        ctx.fillText(`⚔️ ${liveRival.nickname}`, rx, ry - 18);
      }

      // Live 60fps physical projectile arrows
      for (const p of projectilesRef.current) {
        const px = (p.col + 0.5) * CELL;
        const py = (p.row + 0.5) * CELL;
        const ang = Math.atan2(p.vRow, p.vCol);
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(ang);
        ctx.strokeStyle = p.isGolden ? '#fde047' : '#38bdf8';
        ctx.lineWidth = p.isGolden ? 4 : 3;
        ctx.beginPath();
        ctx.moveTo(-12, 0);
        ctx.lineTo(10, 0);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(14, 0);
        ctx.lineTo(6, -4);
        ctx.lineTo(6, 4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // 360° Free-Aim Reticle & Sightline
      const aim = aimPointRef.current;
      if (aim.active) {
        const ax = (aim.col + 0.5) * CELL;
        const ay = (aim.row + 0.5) * CELL;
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 6]);
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.lineTo(ax, ay);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(ax, ay, 11, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ax, ay, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Hero Archer token (+ Invincibility Shield Dome ring when Math Overdrive active!)
      if (auraActive) {
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(hx, hy, 23 + Math.sin(t * 7) * 2, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = auraActive ? '#fde047' : '#fbbf24';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(hx, hy, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = auraActive ? '#fde047' : '#4ade80';
      ctx.font = 'bold 11px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(formatPower(playerPower), hx, hy);

      // Floating dopamine popups
      for (const ft of floatingTexts) {
        ctx.fillStyle = ft.color;
        ctx.font = 'bold 13px Inter, sans-serif';
        ctx.fillText(ft.text, ft.col * CELL + CELL / 2, ft.row * CELL - 8);
      }

      ctx.restore();
      if (!paused) rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [
    grid,
    playerPos,
    heroPosRef,
    playerPower,
    biome,
    paused,
    auraActive,
    ghosts,
    runStartPerfMs,
    liveRival,
    floatingTexts,
    liveMonstersRef,
    projectilesRef,
    enemyProjectilesRef,
    aimPointRef,
  ]);

  const toGridCoords = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const ox = rect.width / 2 - camRef.current.x;
    const oy = rect.height / 2 - camRef.current.y;
    return {
      row: (e.clientY - rect.top - oy) / CELL - 0.5,
      col: (e.clientX - rect.left - ox) / CELL - 0.5,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pt = toGridCoords(e);
    if (!pt) return;
    aimPointRef.current.row = pt.row;
    aimPointRef.current.col = pt.col;
    aimPointRef.current.active = true;
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pt = toGridCoords(e);
    if (!pt) return;
    aimPointRef.current.row = pt.row;
    aimPointRef.current.col = pt.col;
    aimPointRef.current.active = true;
    if (e.button === 0) {
      onShootAt(pt.row, pt.col);
    } else if (e.button === 2) {
      const rr = Math.round(pt.row);
      const rc = Math.round(pt.col);
      if (rr >= 0 && rr < GRID_ROWS && rc >= 0 && rc < GRID_COLS) {
        onTileClick(rr, rc);
      }
    }
  };

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }}>
      <canvas
        ref={canvasRef}
        onMouseMove={handleMouseMove}
        onMouseDown={handleMouseDown}
        onContextMenu={(e) => e.preventDefault()}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', cursor: 'crosshair' }}
      />
    </div>
  );
}
