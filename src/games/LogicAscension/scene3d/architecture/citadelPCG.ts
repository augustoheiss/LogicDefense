/**
 * Deterministic Seeded Biome PCG Generator (UE5 PCG-Inspired)
 * Populates floating rock cliff undersides, abyss monoliths, biome crystals,
 * and bioluminescent flora with STRICT exclusion zones so walkable gameplay tiles
 * and isometric camera sightlines are NEVER obstructed.
 */

export interface CliffColumnInstance {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rotY: number;
}

export interface AbyssShardInstance {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  orbitSpeed: number;
  bobPhase: number;
}

export interface WallDecorInstance {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  kind: 'crystal' | 'frond' | 'obelisk';
}

export interface CitadelPCGLayout {
  cliffColumns: CliffColumnInstance[];
  abyssShards: AbyssShardInstance[];
  wallDecors: WallDecorInstance[];
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates deterministic floating-island architecture & biome decorations around any grid.
 * Works identically for Solo 21x35 (`CitadelScene3D`) and PvP 25x43 (`PvPArenaScene3D`).
 */
export function generateCitadelPCG(params: {
  rows: number;
  cols: number;
  tileStep: number;
  floorH: number;
  wallH: number;
  isWallAt: (r: number, c: number) => boolean;
  isVisibleCell: (r: number, c: number) => boolean;
  biomeId: number;
  density: number;
}): CitadelPCGLayout {
  const { rows, cols, tileStep, floorH, wallH, isWallAt, isVisibleCell, biomeId, density } = params;
  const rng = mulberry32(142857 + biomeId * 7919 + rows * 31 + cols * 97);

  const toWorld = (r: number, c: number): [number, number] => [
    (c - cols / 2) * tileStep,
    (r - rows / 2) * tileStep,
  ];

  const cliffColumns: CliffColumnInstance[] = [];
  const wallDecors: WallDecorInstance[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!isVisibleCell(r, c)) continue;

      // Check if this cell sits on the outer edge of the floating citadel island
      let touchesVoid = false;
      for (let dr = -1; dr <= 1 && !touchesVoid; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr < 0 || nr >= rows || nc < 0 || nc >= cols || !isVisibleCell(nr, nc)) {
            touchesVoid = true;
            break;
          }
        }
      }

      const [wx, wz] = toWorld(r, c);

      // 1. Floating Obsidian Cliff Skirt hanging beneath every outer perimeter tile
      if (touchesVoid) {
        const depth = 1.65 + rng() * 2.55;
        cliffColumns.push({
          x: wx + (rng() - 0.5) * 0.14,
          y: -floorH - depth * 0.48,
          z: wz + (rng() - 0.5) * 0.14,
          sx: tileStep * (0.76 + rng() * 0.24),
          sy: depth,
          sz: tileStep * (0.76 + rng() * 0.24),
          rotY: (Math.floor(rng() * 4) * Math.PI) / 2 + (rng() - 0.5) * 0.18,
        });

        // Secondary tapered stalactite rock tip on ~45% of edges
        if (rng() < 0.45 * Math.min(1.15, density + 0.25)) {
          const subDepth = 1.4 + rng() * 2.4;
          cliffColumns.push({
            x: wx + (rng() - 0.5) * 0.55,
            y: -floorH - depth * 0.78 - subDepth * 0.35,
            z: wz + (rng() - 0.5) * 0.55,
            sx: tileStep * (0.34 + rng() * 0.24),
            sy: subDepth,
            sz: tileStep * (0.34 + rng() * 0.24),
            rotY: rng() * Math.PI * 2,
          });
        }
      }

      // 2. Non-intrusive perimeter wall-top decorations (strictly on WALL tiles, never blocking floors)
      if (isWallAt(r, c) && (r + c) % 4 !== 0 && rng() < 0.16 * density) {
        const kind: WallDecorInstance['kind'] =
          biomeId === 3
            ? rng() < 0.65
              ? 'frond'
              : 'crystal'
            : biomeId === 4
              ? 'obelisk'
              : rng() < 0.6
                ? 'crystal'
                : 'obelisk';

        wallDecors.push({
          x: wx + (rng() - 0.5) * 0.38,
          y: wallH - floorH + 0.02,
          z: wz + (rng() - 0.5) * 0.38,
          scale: 0.65 + rng() * 0.55,
          rotY: rng() * Math.PI * 2,
          kind,
        });
      }
    }
  }

  // 3. Drifting Floating Abyss Rock Monoliths orbiting around the citadel perimeter
  const abyssShards: AbyssShardInstance[] = [];
  const halfW = (cols * tileStep) * 0.54;
  const halfH = (rows * tileStep) * 0.54;
  const shardCount = Math.round(26 * Math.max(0.4, density));

  for (let i = 0; i < shardCount; i++) {
    const angle = (i / shardCount) * Math.PI * 2 + (rng() - 0.5) * 0.25;
    const radialBoost = 1.28 + rng() * 0.45;
    const x = Math.cos(angle) * halfW * radialBoost;
    const z = Math.sin(angle) * halfH * radialBoost;
    const y = -6.5 + rng() * 4.6;
    abyssShards.push({
      x,
      y,
      z,
      scale: 0.48 + rng() * 1.15,
      rotX: (rng() - 0.5) * 0.5,
      rotY: rng() * Math.PI * 2,
      rotZ: (rng() - 0.5) * 0.5,
      orbitSpeed: (rng() < 0.5 ? -1 : 1) * (0.04 + rng() * 0.09),
      bobPhase: rng() * Math.PI * 2,
    });
  }

  return { cliffColumns, abyssShards, wallDecors };
}
