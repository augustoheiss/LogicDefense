export type TileType =
  | 'EMPTY'
  | 'WALL'
  | 'MONSTER'
  | 'TRICKY_BUFF'
  | 'MAJOR_CHOICE'
  | 'FOG'
  | 'BOSS'
  | 'PORTAL';

export type PathId = 'buff' | 'sacrifice';

export type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

/** What a FOG tile is concealing until the path is revealed. */
export interface HiddenContent {
  type: 'EMPTY' | 'TRICKY_BUFF' | 'MONSTER';
  multiplier?: number;
  multiplierLabel?: string;
}

export interface Tile {
  type: TileType;
  /** TRICKY_BUFF / MAJOR_CHOICE – the power multiplier applied on step. */
  multiplier?: number;
  multiplierLabel?: string;
  /** MONSTER / BOSS – level set dynamically by the Math Engine at fog-lift time. */
  level?: number;
  /** MONSTER – stable entity id so 3D monsters glide smoothly when patrolling tiles. */
  entityId?: string;
  /** MONSTER – sealed guardians have a golden rune shield that requires a math duel (+120% power + quiver refill). */
  shielded?: boolean;
  /** MONSTER – room anchor so patrol AI stays inside its own room. */
  roomKey?: string;
  /** MONSTER – current & maximum HP for top-down free-aim arrow combat (weaker monsters only). */
  hp?: number;
  maxHp?: number;
  /** MONSTER – timestamp (performance.now) until hit-flash visual ends. */
  hitFlashUntil?: number;
  /** MAJOR_CHOICE – display label shown on the tile. */
  label?: string;
  /** MAJOR_CHOICE – which branch this choice opens. */
  pathId?: PathId;
  /** MAJOR_CHOICE – true after the player has already triggered this tile. */
  activated?: boolean;
  /** FOG – what is hidden underneath. */
  hidden?: HiddenContent;
  /**
   * TRICKY_BUFF – set to 'punish' or 'reward' immediately after fog reveal so the
   * cell renders a one-shot CSS animation, then cleared back to undefined.
   */
  animationType?: 'punish' | 'reward';
}

/** Live 3D flying arrow projectile inside the Citadel diorama */
export interface WorldArrowFX {
  id: number;
  fromRow: number;
  fromCol: number;
  toRow: number;
  toCol: number;
  color: string;
  isGolden: boolean;
  createdAt: number;
  durationMs: number;
}

/** Live 3D explosion burst when a monster is slain or a room reveals */
export interface WorldBurstFX {
  id: number;
  row: number;
  col: number;
  color: string;
  count?: number;
  createdAt: number;
}

/** Real-time physical projectile simulated at 60fps in continuous grid coordinates */
export interface LiveProjectile {
  id: number;
  row: number;
  col: number;
  vRow: number; // tiles per second
  vCol: number; // tiles per second
  isGolden: boolean;
  pierceLeft: number; // Golden Super shots pierce through multiple monsters!
  hitIds?: Set<string>;
  ttlMs: number;
}

/** Real-time hostile projectile fired by monsters & Boss toward the player */
export interface EnemyProjectile {
  id: number;
  row: number;
  col: number;
  vRow: number;
  vCol: number;
  damage: number;
  color: string;
  radius: number;
  ttlMs: number;
}

/** Continuous-space living monster or Boss entity gliding smoothly at 60fps */
export interface LiveMonster {
  id: string;
  row: number;
  col: number;
  vx: number;
  vz: number;
  level: number;
  hp: number;
  maxHp: number;
  shielded: boolean;
  isBoss: boolean;
  roomKey: string;
  bounds: { rMin: number; rMax: number; cMin: number; cMax: number };
  shootCooldownMs: number;
  wanderTimerMs: number;
  hitFlashUntil: number;
}

/** Expanding golden shockwave FX when unleashing a [Q] Mega Nova during Math Overdrive */
export interface SuperNovaFX {
  id: number;
  row: number;
  col: number;
  maxRadius: number;
  createdAt: number;
}

/** Live mouse/keyboard top-down aim reticle target in continuous grid coordinates */
export interface AimPoint {
  row: number;
  col: number;
  active: boolean;
}

export interface PlayerPos {
  row: number;
  col: number;
}

/** Floating dopamine popup rendered directly over a dungeon grid tile. */
export interface FloatingText {
  id: number;
  row: number;
  col: number;
  text: string;
  subtext?: string;
  color: string;
}

