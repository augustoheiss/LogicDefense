import type { LiveMonster, PlayerPos, Tile } from '../types';
import { GRID_COLS, GRID_ROWS } from '../mapData';
import type { LiveRivalPose } from '../scene3d/CitadelScene3D';

interface CitadelMinimapProps {
  grid: Tile[][];
  playerPos: PlayerPos;
  playerPower: number;
  monsters: LiveMonster[];
  liveRival: LiveRivalPose | null;
  onTileClick: (row: number, col: number) => void;
}

const CELL_PX = 6;

/**
 * Compact 35×21 Grand Open-Arena Tactical Minimap of the Citadel of the Oracle.
 * Shows all grand battle courtyards, cover pillars, fog of war, live continuous monsters
 * (emerald huntable vs gold shielded vs red stronger vs magenta Boss), Hero, and Rival.
 * Click any revealed tile to smoothly auto-travel there!
 */
export function CitadelMinimap({
  grid,
  playerPos,
  playerPower,
  monsters,
  liveRival,
  onTileClick,
}: CitadelMinimapProps) {
  // Index live continuous monsters by rounded tile for O(1) lookup
  const monsterByCell = new Map<string, LiveMonster>();
  for (const m of monsters) {
    monsterByCell.set(`${Math.round(m.row)},${Math.round(m.col)}`, m);
  }

  return (
    <div
      style={{
        background: 'rgba(5, 8, 20, 0.88)',
        border: '1px solid rgba(251, 191, 36, 0.35)',
        borderRadius: 10,
        padding: 6,
        backdropFilter: 'blur(6px)',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: 9,
          fontWeight: 800,
          letterSpacing: '0.12em',
          color: '#fbbf24',
          marginBottom: 4,
          paddingInline: 2,
        }}
      >
        <span>🗺️ ARENA {GRID_COLS}×{GRID_ROWS}</span>
        <span style={{ color: '#94a3b8' }}>🎯 Fraco · 🛡️ Selo</span>
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${GRID_COLS}, ${CELL_PX}px)`,
          gridTemplateRows: `repeat(${GRID_ROWS}, ${CELL_PX}px)`,
          gap: 1,
          background: '#02040b',
          padding: 2,
          borderRadius: 6,
          overflowX: 'auto',
        }}
      >
        {grid.map((row, r) =>
          row.map((tile, c) => {
            const isHero = playerPos.row === r && playerPos.col === c;
            const isRival = liveRival && Math.round(liveRival.row) === r && Math.round(liveRival.col) === c;
            const liveMonster = monsterByCell.get(`${r},${c}`);

            let bg = 'transparent';
            let clickable = false;

            if (tile.type === 'WALL') {
              bg = 'rgba(15, 23, 42, 0.36)';
            } else if (tile.type === 'FOG') {
              bg = 'rgba(67, 56, 202, 0.36)';
            } else {
              clickable = true;
              bg = r <= 7 ? '#333022' : r >= 13 ? '#361f29' : '#1e293b';
              if (tile.type === 'TRICKY_BUFF') {
                bg = (tile.multiplier ?? 1) >= 1 ? '#eab308' : '#f43f5e';
              } else if (tile.type === 'MAJOR_CHOICE') {
                bg = tile.pathId === 'buff' ? '#0ea5e9' : '#e11d48';
              } else if (tile.type === 'PORTAL') {
                bg = '#38bdf8';
              }
            }

            if (liveMonster) {
              bg = liveMonster.isBoss
                ? '#ec4899'
                : liveMonster.shielded
                  ? '#fbbf24'
                  : playerPower > liveMonster.level
                    ? '#10b981'
                    : '#ef4444';
            }
            if (isRival && !isHero) bg = '#22d3ee';
            if (isHero) bg = '#4ade80';

            return (
              <div
                key={`${r}-${c}`}
                onClick={() => clickable && onTileClick(r, c)}
                style={{
                  width: CELL_PX,
                  height: CELL_PX,
                  borderRadius: isHero || isRival || liveMonster ? 99 : 1,
                  background: bg,
                  boxShadow: isHero
                    ? '0 0 6px #4ade80'
                    : isRival
                      ? '0 0 6px #22d3ee'
                      : liveMonster?.isBoss
                        ? '0 0 6px #ec4899'
                        : undefined,
                  cursor: clickable ? 'pointer' : 'default',
                }}
              />
            );
          }),
        )}
      </div>
    </div>
  );
}
