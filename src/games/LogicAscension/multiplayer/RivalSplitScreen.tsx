import { useEffect, useRef } from 'react';
import { GRID_COLS, GRID_ROWS } from '../mapData';
import type { Tile } from '../types';
import { formatPower } from '../utils';
import type { CitadelBiome } from '../scene3d/biomes';
import type { RivalCellCompact } from '../../_shared/multiplayerTransport';

export interface RivalScreenState {
  nickname: string;
  connected: boolean;
  row: number;
  col: number;
  power: number;
  streak: number;
  inCombat: boolean;
  combatEnemyLvl?: number;
  wingsCleared: number;
  banner?: string;
  revealedMap: Map<string, RivalCellCompact>;
}

interface RivalSplitScreenProps {
  baseGrid: Tile[][];
  rival: RivalScreenState;
  biome: CitadelBiome;
  roomCode?: string;
  isGhostPreview?: boolean;
  onCopyCode?: () => void;
}

const ISO_W = 54;
const ISO_H = 30;
const WALL_LIFT = 16;

function toIso(row: number, col: number): [number, number] {
  const x = (col - row) * (ISO_W * 0.5);
  const y = (col + row) * (ISO_H * 0.5);
  return [x, y];
}

/**
 * Nintendo 64 GoldenEye / Mario Kart 64 style Split-Screen Rival Camera!
 * Renders a crisp 2.5D Isometric viewport locked onto P2's hero at 60fps
 * using pure Canvas 2D (ZERO extra WebGL context, ZERO lag!).
 */
export function RivalSplitScreen({
  baseGrid,
  rival,
  biome,
  roomCode,
  isGhostPreview = false,
  onCopyCode,
}: RivalSplitScreenProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const smoothPoseRef = useRef({ row: rival.row, col: rival.col });
  const rivalRef = useRef(rival);
  rivalRef.current = rival;

  useEffect(() => {
    let rafId = 0;

    const drawDiamond = (
      ctx: CanvasRenderingContext2D,
      cx: number,
      cy: number,
      hw: number,
      hh: number,
      fill: string,
      stroke?: string,
      lineWidth = 1.2,
    ) => {
      ctx.beginPath();
      ctx.moveTo(cx, cy - hh);
      ctx.lineTo(cx + hw, cy);
      ctx.lineTo(cx, cy + hh);
      ctx.lineTo(cx - hw, cy);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lineWidth;
        ctx.stroke();
      }
    };

    const drawIsometricBlock = (
      ctx: CanvasRenderingContext2D,
      cx: number,
      cy: number,
      hw: number,
      hh: number,
      lift: number,
      topColor: string,
      leftColor: string,
      rightColor: string,
      trimColor: string,
    ) => {
      // Left extruded face
      ctx.beginPath();
      ctx.moveTo(cx - hw, cy - lift);
      ctx.lineTo(cx, cy + hh - lift);
      ctx.lineTo(cx, cy + hh);
      ctx.lineTo(cx - hw, cy);
      ctx.closePath();
      ctx.fillStyle = leftColor;
      ctx.fill();

      // Right extruded face
      ctx.beginPath();
      ctx.moveTo(cx + hw, cy - lift);
      ctx.lineTo(cx, cy + hh - lift);
      ctx.lineTo(cx, cy + hh);
      ctx.lineTo(cx + hw, cy);
      ctx.closePath();
      ctx.fillStyle = rightColor;
      ctx.fill();

      // Top face with golden cornice outline
      drawDiamond(ctx, cx, cy - lift, hw, hh, topColor, trimColor, 1.1);
    };

    const loop = (now: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const host = canvas.parentElement ?? canvas;
      const rect = host.getBoundingClientRect();
      const w = Math.max(240, Math.round(rect.width));
      const h = Math.max(220, Math.round(rect.height));
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      const rv = rivalRef.current;
      smoothPoseRef.current.row += (rv.row - smoothPoseRef.current.row) * 0.18;
      smoothPoseRef.current.col += (rv.col - smoothPoseRef.current.col) * 0.18;
      const t = now * 0.001;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Deep cyan-indigo astral void backdrop
      const bg = ctx.createRadialGradient(w * 0.5, h * 0.45, 20, w * 0.5, h * 0.5, Math.max(w, h) * 0.75);
      bg.addColorStop(0, '#0a162c');
      bg.addColorStop(1, '#040611');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      const [camIsoX, camIsoY] = toIso(smoothPoseRef.current.row, smoothPoseRef.current.col);
      const offsetX = w / 2 - camIsoX;
      const offsetY = h / 2 - camIsoY + 8;

      const hw = ISO_W * 0.48;
      const hh = ISO_H * 0.48;

      // Painter's algorithm: iterate back-to-front by (r + c)
      for (let sum = 0; sum <= GRID_ROWS + GRID_COLS - 2; sum++) {
        for (let r = 0; r < GRID_ROWS; r++) {
          const c = sum - r;
          if (c < 0 || c >= GRID_COLS) continue;

          const baseTile = baseGrid[r][c];
          const [ix, iy] = toIso(r, c);
          const sx = ix + offsetX;
          const sy = iy + offsetY;

          // Viewport frustum cull
          if (sx < -ISO_W || sx > w + ISO_W || sy < -ISO_H * 2 || sy > h + ISO_H * 2) continue;

          const key = `${r},${c}`;
          const override = rv.revealedMap.get(key);

          if (baseTile.type === 'WALL') {
            // Only draw perimeter walls adjacent to playable tiles
            let nearPlayable = false;
            for (let dr = -1; dr <= 1 && !nearPlayable; dr++) {
              for (let dc = -1; dc <= 1; dc++) {
                const nt = baseGrid[r + dr]?.[c + dc];
                if (nt && nt.type !== 'WALL') nearPlayable = true;
              }
            }
            if (nearPlayable) {
              drawIsometricBlock(
                ctx,
                sx,
                sy,
                hw,
                hh,
                WALL_LIFT,
                '#17203a',
                '#0e1529',
                '#0a0f1f',
                'rgba(56,189,248,0.35)',
              );
            }
            continue;
          }

          // Determine rival's tile state (Grand Entry Hall rows 7..13, cols 1..5)
          const isStartHall = r >= 7 && r <= 13 && c >= 1 && c <= 5;
          const cellType = override?.t ?? (isStartHall ? (baseTile.type === 'TRICKY_BUFF' ? 'B' : baseTile.type === 'MAJOR_CHOICE' ? 'C' : 'E') : 'F');

          if (cellType === 'F') {
            // Swirling mystical indigo Fog of War on rival's unrevealed rooms
            const wave = Math.sin(r * 0.8 + c * 0.6 + t * 1.8) * 0.08;
            drawDiamond(
              ctx,
              sx,
              sy - 4,
              hw * 1.05,
              hh * 1.05,
              `rgba(38, 36, 98, ${0.72 + wave})`,
              'rgba(99, 102, 241, 0.25)',
              1,
            );
            continue;
          }

          // Revealed stone floor slab (wing tinted for 21×35 Grand Arenas)
          const floorFill = r <= 7 ? '#2a2e2e' : r >= 13 ? '#2d1c2b' : '#1b273d';
          drawDiamond(ctx, sx, sy, hw, hh, floorFill, 'rgba(56,189,248,0.42)', 1.2);

          // Inlaid glowing cyan rune dot
          ctx.fillStyle = 'rgba(56,189,248,0.32)';
          ctx.fillRect(sx - 1.5, sy - 1.5, 3, 3);

          // Entities on Rival's screen
          if (cellType === 'B') {
            const mult = override?.v ?? baseTile.multiplier ?? 2;
            const good = mult >= 1;
            const hover = Math.sin(t * 3.5 + c) * 3;
            drawDiamond(ctx, sx, sy - 12 + hover, 9, 11, good ? '#fbbf24' : '#f43f5e', '#ffffff', 1);
            ctx.fillStyle = good ? '#fde047' : '#fda4af';
            ctx.font = 'bold 10px Inter, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(override?.l ?? baseTile.multiplierLabel ?? `×${mult}`, sx, sy - 25 + hover);
          } else if (cellType === 'C') {
            const isBuff = r === 5;
            drawDiamond(
              ctx,
              sx,
              sy - 2,
              hw * 0.85,
              hh * 0.85,
              isBuff ? 'rgba(56,189,248,0.28)' : 'rgba(244,63,94,0.28)',
              isBuff ? '#38bdf8' : '#fb7185',
              2,
            );
          } else if (cellType === 'M' || cellType === 'K') {
            const isBoss = cellType === 'K';
            const rad = isBoss ? 14 : 9.5;
            const hover = Math.sin(t * 4 + r) * 2.5;
            ctx.fillStyle = isBoss ? '#ec4899' : '#a855f7';
            ctx.beginPath();
            ctx.arc(sx, sy - 11 + hover, rad, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = isBoss ? '#fbbf24' : '#e9d5ff';
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 10px Inter, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(
              isBoss ? `👑 ${formatPower(override?.v ?? 50)}` : `${formatPower(override?.v ?? 5)}`,
              sx,
              sy - 25 + hover,
            );
          } else if (cellType === 'P') {
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(sx, sy - 12, 11 + Math.sin(t * 5) * 1.5, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      }

      // Draw Rival Hero Archer + Cyan Volumetric Torch Halo at center
      const [hx, hy] = toIso(smoothPoseRef.current.row, smoothPoseRef.current.col);
      const px = hx + offsetX;
      const py = hy + offsetY;
      const hop = Math.min(8, Math.hypot(rv.row - smoothPoseRef.current.row, rv.col - smoothPoseRef.current.col) * 12);

      // Flickering Cyan Torch Halo
      const flicker = 1 + Math.sin(t * 10) * 0.06;
      const halo = ctx.createRadialGradient(px, py, 6, px, py, 86 * flicker);
      halo.addColorStop(0, 'rgba(34, 211, 238, 0.42)');
      halo.addColorStop(0.5, 'rgba(56, 189, 248, 0.14)');
      halo.addColorStop(1, 'transparent');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(px, py, 86 * flicker, 0, Math.PI * 2);
      ctx.fill();

      // Ground Ring
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(px, py, 16, 9, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Rival Cloaked Archer Silhouette
      ctx.fillStyle = '#0e7490';
      ctx.strokeStyle = '#67e8f9';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px, py - 24 - hop);
      ctx.lineTo(px + 11, py - 3 - hop);
      ctx.lineTo(px - 11, py - 3 - hop);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Head + Cyan Bow
      ctx.fillStyle = '#ecfeff';
      ctx.beginPath();
      ctx.arc(px, py - 26 - hop, 5.5, 0, Math.PI * 2);
      ctx.fill();

      // Floating Rival Power Pill
      const label = `${isGhostPreview ? '👻' : '⚔️'} ${formatPower(rv.power)}`;
      ctx.font = 'bold 11px Inter, sans-serif';
      const tw = ctx.measureText(label).width + 16;
      ctx.fillStyle = 'rgba(4, 10, 24, 0.9)';
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(px - tw / 2, py - 52 - hop, tw, 20, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#67e8f9';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, px, py - 42 - hop);

      // CRT / N64 subtle scanline rim for retro-modern vibe
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.16)';
      ctx.lineWidth = 3;
      ctx.strokeRect(1.5, 1.5, w - 3, h - 3);

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [baseGrid, biome, isGhostPreview]);

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        minHeight: 0,
        background: '#040611',
        overflow: 'hidden',
      }}
    >
      {/* Top N64 Player 2 Camera Header */}
      <div
        style={{
          position: 'absolute',
          top: 10,
          left: 10,
          right: 10,
          zIndex: 10,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 8,
          pointerEvents: 'none',
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            background: 'rgba(4, 10, 26, 0.86)',
            backdropFilter: 'blur(6px)',
            border: '1px solid rgba(34, 211, 238, 0.5)',
            borderRadius: 999,
            padding: '4px 12px',
            fontSize: 11,
            fontWeight: 800,
            color: '#67e8f9',
          }}
        >
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              background: rival.connected ? '#22d3ee' : '#f59e0b',
              boxShadow: rival.connected ? '0 0 10px #22d3ee' : '0 0 8px #f59e0b',
            }}
          />
          <span>
            {isGhostPreview ? `P2 · 👻 ${rival.nickname}` : `P2 · ${rival.nickname}`}
          </span>
          <span style={{ color: '#fde047' }}>⚡ {formatPower(rival.power)}</span>
          {rival.streak > 0 && <span style={{ color: '#fb923c' }}>🔥×{rival.streak}</span>}
        </div>

        <span
          style={{
            background: 'rgba(4, 10, 26, 0.82)',
            border: '1px solid rgba(148,163,184,0.28)',
            borderRadius: 999,
            padding: '3px 10px',
            fontSize: 10,
            fontWeight: 800,
            color: '#cbd5e1',
            letterSpacing: '0.12em',
          }}
        >
          📺 CÂMERA P2 · AO VIVO
        </span>
      </div>

      {/* Live Isometric Rival Canvas (absolutely positioned so it never feeds back into CSS Grid height!) */}
      <canvas
        ref={canvasRef}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }}
      />

      {/* Live Combat Alert Overlay on Rival's Screen */}
      {rival.connected && rival.inCombat && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            background: 'radial-gradient(circle at center, rgba(236,72,153,0.18) 0%, rgba(4,6,18,0.45) 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 8,
          }}
        >
          <div
            style={{
              background: 'rgba(15, 6, 26, 0.9)',
              border: '1.5px solid #ec4899',
              borderRadius: 12,
              padding: '10px 18px',
              textAlign: 'center',
              boxShadow: '0 0 32px rgba(236,72,153,0.45)',
            }}
          >
            <div style={{ fontSize: 10, letterSpacing: '0.2em', color: '#f472b6', fontWeight: 900 }}>
              ARENA DE ARCO 2.0
            </div>
            <div style={{ fontSize: 15, fontWeight: 900, color: '#ffffff', marginTop: 2 }}>
              ⚔️ {rival.nickname} EM COMBATE
              {rival.combatEnemyLvl ? ` (Lv.${formatPower(rival.combatEnemyLvl)})` : '!'}
            </div>
          </div>
        </div>
      )}

      {/* Waiting for Opponent Overlay (before guest joins) */}
      {!rival.connected && !isGhostPreview && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(4, 7, 18, 0.72)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            padding: 20,
            textAlign: 'center',
            zIndex: 12,
          }}
        >
          <div style={{ fontSize: 11, letterSpacing: '0.22em', color: '#38bdf8', fontWeight: 800 }}>
            TELA DIVIDIDA N64 · AGUARDANDO JOGADOR 2
          </div>
          <div style={{ fontSize: 28, fontWeight: 900, color: '#fde047', letterSpacing: '0.14em' }}>
            {roomCode ?? 'HEISS-XXXX'}
          </div>
          <p style={{ margin: 0, fontSize: 12, color: '#cbd5e1', maxWidth: 280, lineHeight: 1.5 }}>
            Abra outra aba ou envie este código para um amigo clicar em <strong>Entrar</strong> — assim que ele entrar, a tela dele aparece aqui ao vivo!
          </p>
          {onCopyCode && (
            <button
              type="button"
              onClick={onCopyCode}
              style={{
                marginTop: 4,
                background: 'linear-gradient(135deg, #0ea5e9, #2563eb)',
                border: 'none',
                borderRadius: 9,
                padding: '8px 16px',
                color: '#ffffff',
                fontWeight: 800,
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              📋 Copiar Código {roomCode}
            </button>
          )}
        </div>
      )}

      {/* Bottom Rival Banner Toast */}
      {rival.banner && rival.connected && (
        <div
          style={{
            position: 'absolute',
            left: 12,
            right: 12,
            bottom: 12,
            zIndex: 10,
            textAlign: 'center',
            pointerEvents: 'none',
          }}
        >
          <span
            style={{
              display: 'inline-block',
              background: 'rgba(6, 12, 28, 0.9)',
              border: '1px solid rgba(34,211,238,0.5)',
              borderRadius: 999,
              padding: '4px 14px',
              fontSize: 11,
              fontWeight: 800,
              color: '#a5f3fc',
            }}
          >
            {rival.banner}
          </span>
        </div>
      )}
    </div>
  );
}
