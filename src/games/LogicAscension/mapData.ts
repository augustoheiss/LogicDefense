import { Tile, PathId } from './types';

// ── Grand Open Arena Citadel Dimensions (21 × 35!) ─────────────────────────────
export const GRID_ROWS = 21;
export const GRID_COLS = 35;
export const NUM_ROOMS = 3;

/**
 * 35 × 21 Grand Open-Arena Citadel layout (row × col, 0-indexed):
 *
 *  - Entry Courtyard (Rows 8..12, Cols 1..5): wide 5×5 Marble Hall with Twin Gates!
 *      Hero spawns at (10, 2) facing the Golden ×2 Relic at (10, 4).
 *      North Gate (⚡ Ala Solar) at (7, 4) → opens wide 3-col archway into North Courtyards.
 *      South Gate (💀 Ala Sacrifício) at (13, 4) → opens wide 3-col archway into South Courtyards.
 *  - North Solar Wing (Rows 1..7, Spine Rows 3..5):
 *      3 HUGE 9×7 open battle courtyards (Cols 6..14, 15..23, 24..32) with 2 tactical cover pillars each,
 *      connected by 3-tile-wide grand archways so you can strafe, kite, and dodge enemy projectiles freely!
 *  - South Sacrifice Wing (Rows 13..19, Spine Rows 15..17):
 *      3 HUGE 9×7 open battle courtyards (Cols 6..14, 15..23, 24..32) with 2 tactical cover pillars each!
 *  - Boss Sanctum: Void Guardian Boss spawns in the open Entry Hall at (10, 4) when both wings clear,
 *    with full room to dodge Boss plasma volleys across the open halls!
 */
export const PLAYER_START = { row: 10, col: 2 } as const;
export const BOSS_SPAWN   = { row: 10, col: 4 } as const;
export const PORTAL_SPAWN = { row: 10, col: 2 } as const;

export const MAJOR_CHOICE_POS: Record<PathId, { row: number; col: number }> = {
  buff:      { row: 7, col: 4 },
  sacrifice: { row: 13, col: 4 },
};

// ── Internal layout constants ──────────────────────────────────────────────────
const BUFF_ROW_MIN    = 1;
const BUFF_ROW_MAX    = 7;   // 7 rows tall!
const BUFF_SPINE_ROW  = 4;
const SAC_ROW_MIN     = 13;
const SAC_ROW_MAX     = 19;  // 7 rows tall!
const SAC_SPINE_ROW   = 16;
const CHUNK_START_COL = 6;   // arenas start at col 6
const CHUNK_COLS      = 9;   // 9 cols wide per grand arena → 3 arenas = cols 6..32

/** Mild buff multipliers for arenas 1+ (arena 0 uses MC punishment/reward). */
const ROOM_BUFF_POOL = [0.5, 0.75, 1.25, 1.5, 2.0] as const;

// ── ProcGen data types ─────────────────────────────────────────────────────────
export interface RoomData {
  pathId: PathId;
  index: number; // 0 – NUM_ROOMS-1
  /** All carved open floor tiles in this grand arena (excluding cover pillars). */
  floorTiles: { row: number; col: number }[];
  /** Bounding box of the grand courtyard (for smooth continuous monster AI patrolling!). */
  bounds: { rMin: number; rMax: number; cMin: number; cMax: number };
  /** Indices match OracleResult.monsterLevels exactly. */
  monsterPositions: [
    { row: number; col: number },
    { row: number; col: number },
    { row: number; col: number },
  ];
  buffPosition: { row: number; col: number };
  buffMultiplier: number;
  /** Archway / connector tiles (starting as FOG) revealed alongside this arena. */
  accessTiles: { row: number; col: number }[];
}

export interface GeneratedMap {
  grid: Tile[][];
  rooms: Record<PathId, RoomData[]>;
}

// ── Helpers ────────────────────────────────────────────────────────────────────
function randInt(min: number, max: number, rng: () => number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export interface CustomCitadelOptions {
  startBuffMult?: number;
  buffWingMult?: number;
  sacWingMult?: number;
}

function multToLabel(mult: number): string {
  if (mult === 0.25) return '×¼';
  if (mult === 0.5) return '×½';
  if (mult === 0.75) return '×¾';
  if (mult === 1.25) return '×1¼';
  return `×${mult}`;
}

// ── Procedural Grand Open-Arena Generator (100% deterministic with seeded RNG) ──
export function generateRandomMap(
  rng: () => number = Math.random,
  custom?: CustomCitadelOptions,
): GeneratedMap {
  const grid: Tile[][] = Array.from({ length: GRID_ROWS }, () =>
    Array.from({ length: GRID_COLS }, () => ({ type: 'WALL' } as Tile)),
  );

  const startMult = custom?.startBuffMult ?? 2;
  const buffMult = custom?.buffWingMult ?? 2;
  const sacMult = custom?.sacWingMult ?? 0.5;

  // ── Grand Open Entry Hall (Rows 8..12, Cols 1..5 — wide marble plaza!) ────
  for (let r = 8; r <= 12; r++) {
    for (let c = 1; c <= 5; c++) {
      grid[r][c] = { type: 'EMPTY' };
    }
  }
  // Open wings' gate approaches (3-col wide gatehouses)
  grid[7][3] = { type: 'EMPTY' };
  grid[7][5] = { type: 'EMPTY' };
  grid[13][3] = { type: 'EMPTY' };
  grid[13][5] = { type: 'EMPTY' };

  // Starting Relic + Twin Grand Wing Gates
  grid[10][4] = {
    type: 'TRICKY_BUFF',
    multiplier: startMult,
    multiplierLabel: multToLabel(startMult),
  };
  grid[7][4] = {
    type: 'MAJOR_CHOICE',
    label: '⚡ Ala Solar',
    pathId: 'buff',
    multiplier: buffMult,
    multiplierLabel: multToLabel(buffMult),
  };
  grid[13][4] = {
    type: 'MAJOR_CHOICE',
    label: '💀 Sacrifício',
    pathId: 'sacrifice',
    multiplier: sacMult,
    multiplierLabel: multToLabel(sacMult),
  };

  const rooms: Record<PathId, RoomData[]> = { buff: [], sacrifice: [] };

  const pathCfgs = [
    {
      pathId: 'buff' as PathId,
      rowMin: BUFF_ROW_MIN,
      rowMax: BUFF_ROW_MAX,
      spineRow: BUFF_SPINE_ROW,
      // Wide 3-tile-wide fog gatehouse bridging North Gate (row 7, cols 3..5) into Arena 0
      mcConnector: [
        { row: 6, col: 3 }, { row: 6, col: 4 }, { row: 6, col: 5 },
        { row: 5, col: 3 }, { row: 5, col: 4 }, { row: 5, col: 5 },
        { row: 4, col: 3 }, { row: 4, col: 4 }, { row: 4, col: 5 },
      ] as const,
    },
    {
      pathId: 'sacrifice' as PathId,
      rowMin: SAC_ROW_MIN,
      rowMax: SAC_ROW_MAX,
      spineRow: SAC_SPINE_ROW,
      // Wide 3-tile-wide fog gatehouse bridging South Gate (row 13, cols 3..5) into Arena 0
      mcConnector: [
        { row: 14, col: 3 }, { row: 14, col: 4 }, { row: 14, col: 5 },
        { row: 15, col: 3 }, { row: 15, col: 4 }, { row: 15, col: 5 },
        { row: 16, col: 3 }, { row: 16, col: 4 }, { row: 16, col: 5 },
      ] as const,
    },
  ] as const;

  for (const { pathId, rowMin, rowMax, spineRow, mcConnector } of pathCfgs) {
    for (let k = 0; k < NUM_ROOMS; k++) {
      const cStart = CHUNK_START_COL + k * CHUNK_COLS;
      const cEnd = cStart + CHUNK_COLS - 2; // leave 1 divider column with a wide 3-row archway
      const rStart = rowMin;
      const rEnd = rowMax;

      // 2 tactical cover pillars inside each spacious 8×7 courtyard (never blocking center lane or spawns)
      const pillarOffset = rng() > 0.5 ? 0 : 1;
      const pillars = new Set<string>([
        `${rStart + 1 + pillarOffset},${cStart + 2}`,
        `${rEnd - 1 - pillarOffset},${cEnd - 2}`,
      ]);

      // Carve huge open courtyard as FOG
      const floorTiles: { row: number; col: number }[] = [];
      for (let r = rStart; r <= rEnd; r++) {
        for (let c = cStart; c <= cEnd; c++) {
          if (pillars.has(`${r},${c}`)) {
            grid[r][c] = { type: 'WALL' };
            continue;
          }
          grid[r][c] = { type: 'FOG' };
          floorTiles.push({ row: r, col: c });
        }
      }

      // Carve wide 3-row archway connecting previous arena (or gatehouse) cleanly
      const accessTiles: { row: number; col: number }[] = [];
      if (k === 0) {
        for (const t of mcConnector) {
          grid[t.row][t.col] = { type: 'FOG' };
          accessTiles.push({ row: t.row, col: t.col });
        }
      } else {
        const archCol = cStart - 1;
        for (let dr = -1; dr <= 1; dr++) {
          const ar = spineRow + dr;
          grid[ar][archCol] = { type: 'FOG' };
          accessTiles.push({ row: ar, col: archCol });
        }
      }

      // Spawn 3 monsters + 1 relic well spread out across the huge courtyard (away from entrance doorway!)
      const candidateSpots = [
        { row: rStart + 1, col: cEnd - 1 },     // Far Top-Right
        { row: rEnd - 1, col: cEnd - 1 },       // Far Bottom-Right
        { row: spineRow, col: cEnd - 2 },       // Mid-Right Center
        { row: rStart + 1, col: cStart + 4 },   // Mid-Top
        { row: rEnd - 1, col: cStart + 4 },     // Mid-Bottom
      ].filter((p) => !pillars.has(`${p.row},${p.col}`));

      const picked = shuffle(candidateSpots, rng);
      const monsterPositions = [
        picked[0],
        picked[1],
        picked[2],
      ] as [
        { row: number; col: number },
        { row: number; col: number },
        { row: number; col: number },
      ];
      const buffPosition = picked[3] ?? { row: spineRow, col: cStart + 3 };

      const buffMultiplier =
        k === 0
          ? 1.0 // placeholder for Arena 0 — Oracle determines real value
          : ROOM_BUFF_POOL[randInt(0, ROOM_BUFF_POOL.length - 1, rng)];

      rooms[pathId].push({
        pathId,
        index: k,
        floorTiles,
        bounds: { rMin: rStart, rMax: rEnd, cMin: cStart, cMax: cEnd },
        monsterPositions,
        buffPosition,
        buffMultiplier,
        accessTiles,
      });
    }
  }

  return { grid, rooms };
}

/**
 * Shortest step-by-step path (BFS) from `start` to `goal` across revealed tiles.
 * Used for optional Minimap click-to-travel or Right-Click navigation.
 */
export function findGridPath(
  grid: Tile[][],
  start: { row: number; col: number },
  goal: { row: number; col: number },
): { row: number; col: number }[] {
  if (start.row === goal.row && start.col === goal.col) return [];
  const target = grid[goal.row]?.[goal.col];
  if (!target || target.type === 'WALL' || target.type === 'FOG') return [];

  const key = (r: number, c: number) => `${r},${c}`;
  const queue: { row: number; col: number }[] = [start];
  const parent = new Map<string, { row: number; col: number } | null>();
  parent.set(key(start.row, start.col), null);

  const dirs: [number, number][] = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.row === goal.row && cur.col === goal.col) {
      const path: { row: number; col: number }[] = [];
      let node: { row: number; col: number } | null = cur;
      while (node && !(node.row === start.row && node.col === start.col)) {
        path.push(node);
        node = parent.get(key(node.row, node.col)) ?? null;
      }
      path.reverse();
      return path;
    }

    for (const [dr, dc] of dirs) {
      const nr = cur.row + dr;
      const nc = cur.col + dc;
      if (nr < 0 || nr >= GRID_ROWS || nc < 0 || nc >= GRID_COLS) continue;
      const k = key(nr, nc);
      if (parent.has(k)) continue;
      const tile = grid[nr][nc];
      if (tile.type === 'WALL' || tile.type === 'FOG') continue;
      parent.set(k, cur);
      queue.push({ row: nr, col: nc });
    }
  }

  return [];
}
