/**
 * Logic Ascension PvP ("Guerra da Ascensão") — Shared Client Types & Snapshot Decoder
 */

export type PvPPreset = '3v3' | '5v5' | 'classroom_15v15';
export type PvPTeam = 0 | 1; // 0 = Solar ☀️, 1 = Obsidian 🔮

export const PVP_FLAG_ALIVE = 1;
export const PVP_FLAG_AURA = 2;
export const PVP_FLAG_SPEED = 4;
export const PVP_FLAG_CURSE = 8;
export const PVP_FLAG_SACRIFICE = 16;
export const PVP_FLAG_BOUNTY = 32;
export const PVP_FLAG_CHANNELING = 64;
export const PVP_FLAG_BOT = 128;

export const TILE_WALL = 0;
export const TILE_FLOOR = 1;
export const TILE_SOLAR_BASE = 2;
export const TILE_OBSIDIAN_BASE = 3;
export const TILE_ORACLE_SANCTUM = 4;

export interface PvPRoomSummary {
  room_id: string;
  short_code: string;
  host_nickname: string;
  preset: PvPPreset;
  team_size: number;
  max_players: number;
  fill_bots: boolean;
  is_private?: boolean;
  is_quickplay?: boolean;
  duration_sec: number;
  state: 'lobby' | 'loading' | 'playing' | 'ended';
  human_count: number;
  bot_count?: number;
  players_count: number;
  rem_sec?: number;
  auto_start_rem_sec?: number;
}

export interface PvPQuickPlayResponse extends PvPRoomSummary {
  action: 'joined_lobby' | 'joined_live' | 'created_new';
}

export interface PvPLoadingPlayerStatus {
  id: string;
  nick: string;
  team: PvPTeam;
  isBot: boolean;
  loaded: boolean;
}

export interface PvPLoadingStatusPayload {
  loadedHumans: number;
  totalHumans: number;
  allLoaded: boolean;
  timeoutRemSec: number;
  countdownSec: number;
  players: PvPLoadingPlayerStatus[];
}

export interface PvPRosterMember {
  id: string;
  nick: string;
  team: PvPTeam;
  isBot: boolean;
  isHost: boolean;
}

export interface PvPStaticMap {
  rows: number;
  cols: number;
  grid: number[][];
  cores: Array<{ team: PvPTeam; row: number; col: number }>;
}

export interface PvPPlayerEntity {
  id: string;
  nick: string;
  team: PvPTeam;
  row: number;
  col: number;
  /** Smoothly interpolated client display coordinates (updated at 60fps) */
  renderRow: number;
  renderCol: number;
  power: number;
  quiver: number;
  nova: number;
  flags: number;
  channelTier: number;
  respawnSec: number;
}

export interface PvPMonsterEntity {
  id: string;
  row: number;
  col: number;
  renderRow: number;
  renderCol: number;
  level: number;
  hp: number;
  maxHp: number;
  shielded: boolean;
  isBoss: boolean;
  team: number; // -1 neutral, 0 Solar ally, 1 Obsidian ally
}

export interface PvPAltarEntity {
  id: string;
  row: number;
  col: number;
  tier: number; // 1..4
  kind: 'rune' | 'sacrifice' | 'oracle';
  cdSec: number;
  contestants: number;
}

export interface PvPBuffEntity {
  id: string;
  row: number;
  col: number;
  label: string;
  cdSec: number;
}

export interface PvPProjectileEntity {
  id: number;
  row: number;
  col: number;
  vr: number;
  vc: number;
  team: PvPTeam;
  isGolden: boolean;
}

export interface PvPEnemyOrbEntity {
  id: number;
  row: number;
  col: number;
  vr: number;
  vc: number;
  team: number;
}

export interface PvPBurstFX {
  id: number;
  kind: 'burst' | 'nova';
  row: number;
  col: number;
  color: string;
  maxRadius: number;
  createdAt: number;
}

export interface PvPWorldRefState {
  tick: number;
  lastSnapAt: number;
  remSec: number;
  scores: [number, number];
  cores: [[number, boolean], [number, boolean]]; // [hp, shielded]
  players: Map<string, PvPPlayerEntity>;
  monsters: Map<string, PvPMonsterEntity>;
  altars: PvPAltarEntity[];
  buffs: PvPBuffEntity[];
  projectiles: PvPProjectileEntity[];
  enemyOrbs: PvPEnemyOrbEntity[];
  fx: PvPBurstFX[];
}

export interface ActiveMathChannel {
  qid: string;
  altarId: string;
  altarKind: 'rune' | 'sacrifice' | 'oracle';
  tier: number;
  lensTitle: string;
  expression: string;
  hint: string;
  choices: string[];
  contested: boolean;
  rivalName?: string;
  anchored: boolean;
  openedAtMs: number;
  timeoutMs: number;
}

export interface PvPFeedItem {
  id: number;
  msg: string;
  color: string;
  ts: number;
}

export interface PvPScoreboardRow {
  id: string;
  nick: string;
  team: PvPTeam;
  isBot: boolean;
  power: number;
  kills: number;
  deaths: number;
  assists: number;
  mathCorrect: number;
  mathTotal: number;
  coreDamage: number;
}

export interface PvPRecapEntry {
  qid: string;
  tier: number;
  expression: string;
  lensTitle: string;
  correctLabel: string;
  chosenLabel: string | null;
  isCorrect: boolean;
  methods: Array<{ badge: string; summary: string }>;
  realLifeTip: string;
  trapNote?: string | null;
}

export interface PvPMatchOverPayload {
  winnerTeam: PvPTeam;
  reason: string;
  scores: [number, number];
  coresHp: [number, number];
  durationMs: number;
  scoreboard: PvPScoreboardRow[];
  recap: PvPRecapEntry[];
}

export function createInitialPvPWorld(): PvPWorldRefState {
  return {
    tick: 0,
    lastSnapAt: performance.now(),
    remSec: 240,
    scores: [300, 300],
    cores: [
      [1200, true],
      [1200, true],
    ],
    players: new Map(),
    monsters: new Map(),
    altars: [],
    buffs: [],
    projectiles: [],
    enemyOrbs: [],
    fx: [],
  };
}

let _fxSeq = 1;

/** Applies a compact 15 Hz server snapshot directly into the mutable 60fps world ref. */
export function applyCompactSnapshot(
  world: PvPWorldRefState,
  snap: Record<string, unknown>,
  nowMs: number,
): void {
  world.tick = Number(snap.tick ?? world.tick + 1);
  world.lastSnapAt = nowMs;
  world.remSec = Number(snap.rem ?? world.remSec);

  const sc = snap.sc as [number, number] | undefined;
  if (Array.isArray(sc) && sc.length === 2) {
    world.scores = [Number(sc[0]), Number(sc[1])];
  }

  const cores = snap.cores as [[number, number], [number, number]] | undefined;
  if (Array.isArray(cores) && cores.length === 2) {
    world.cores = [
      [Number(cores[0][0]), Boolean(cores[0][1])],
      [Number(cores[1][0]), Boolean(cores[1][1])],
    ];
  }

  // Players: [id, nick, team, row, col, power, quiver, nova, flags, chanTier, respawnSec]
  const rawPlayers = (snap.pl as unknown[][]) ?? [];
  const seenPlayers = new Set<string>();
  for (const row of rawPlayers) {
    const id = String(row[0]);
    seenPlayers.add(id);
    const r = Number(row[3]);
    const c = Number(row[4]);
    const existing = world.players.get(id);
    if (existing) {
      // Snap instantly on teleport/respawn jumps > 4 tiles; otherwise keep smooth renderRow/Col for lerp
      const jumped = Math.hypot(r - existing.row, c - existing.col) > 4.2;
      existing.nick = String(row[1]);
      existing.team = (Number(row[2]) === 1 ? 1 : 0) as PvPTeam;
      existing.row = r;
      existing.col = c;
      if (jumped) {
        existing.renderRow = r;
        existing.renderCol = c;
      }
      existing.power = Number(row[5]);
      existing.quiver = Number(row[6]);
      existing.nova = Number(row[7]);
      existing.flags = Number(row[8]);
      existing.channelTier = Number(row[9]);
      existing.respawnSec = Number(row[10]);
    } else {
      world.players.set(id, {
        id,
        nick: String(row[1]),
        team: (Number(row[2]) === 1 ? 1 : 0) as PvPTeam,
        row: r,
        col: c,
        renderRow: r,
        renderCol: c,
        power: Number(row[5]),
        quiver: Number(row[6]),
        nova: Number(row[7]),
        flags: Number(row[8]),
        channelTier: Number(row[9]),
        respawnSec: Number(row[10]),
      });
    }
  }
  for (const id of Array.from(world.players.keys())) {
    if (!seenPlayers.has(id)) world.players.delete(id);
  }

  // Monsters: [id, row, col, level, hp, maxHp, flags, team]
  const rawMonsters = (snap.mn as unknown[][]) ?? [];
  const seenMonsters = new Set<string>();
  for (const m of rawMonsters) {
    const id = String(m[0]);
    seenMonsters.add(id);
    const r = Number(m[1]);
    const c = Number(m[2]);
    const flags = Number(m[6]);
    const existing = world.monsters.get(id);
    if (existing) {
      const jumped = Math.hypot(r - existing.row, c - existing.col) > 4.0;
      existing.row = r;
      existing.col = c;
      if (jumped) {
        existing.renderRow = r;
        existing.renderCol = c;
      }
      existing.level = Number(m[3]);
      existing.hp = Number(m[4]);
      existing.maxHp = Number(m[5]);
      existing.shielded = Boolean(flags & 1);
      existing.isBoss = Boolean(flags & 2);
      existing.team = Number(m[7]);
    } else {
      world.monsters.set(id, {
        id,
        row: r,
        col: c,
        renderRow: r,
        renderCol: c,
        level: Number(m[3]),
        hp: Number(m[4]),
        maxHp: Number(m[5]),
        shielded: Boolean(flags & 1),
        isBoss: Boolean(flags & 2),
        team: Number(m[7]),
      });
    }
  }
  for (const id of Array.from(world.monsters.keys())) {
    if (!seenMonsters.has(id)) world.monsters.delete(id);
  }

  // Altars: [id, row, col, tier, kindCode, cdSec, contestantCount]
  const kindDecode = ['rune', 'sacrifice', 'oracle'] as const;
  const rawAltars = (snap.al as unknown[][]) ?? [];
  world.altars = rawAltars.map((a) => ({
    id: String(a[0]),
    row: Number(a[1]),
    col: Number(a[2]),
    tier: Number(a[3]),
    kind: kindDecode[Number(a[4])] ?? 'rune',
    cdSec: Number(a[5]),
    contestants: Number(a[6]),
  }));

  // Buffs: [id, row, col, label, cdSec]
  const rawBuffs = (snap.bf as unknown[][]) ?? [];
  world.buffs = rawBuffs.map((b) => ({
    id: String(b[0]),
    row: Number(b[1]),
    col: Number(b[2]),
    label: String(b[3]),
    cdSec: Number(b[4]),
  }));

  // Projectiles: [id, row, col, vr, vc, team, isGolden]
  const rawProj = (snap.pr as unknown[][]) ?? [];
  world.projectiles = rawProj.map((p) => ({
    id: Number(p[0]),
    row: Number(p[1]),
    col: Number(p[2]),
    vr: Number(p[3]),
    vc: Number(p[4]),
    team: (Number(p[5]) === 1 ? 1 : 0) as PvPTeam,
    isGolden: Boolean(p[6]),
  }));

  // Enemy Orbs: [id, row, col, vr, vc, team]
  const rawOrbs = (snap.ep as unknown[][]) ?? [];
  world.enemyOrbs = rawOrbs.map((o) => ({
    id: Number(o[0]),
    row: Number(o[1]),
    col: Number(o[2]),
    vr: Number(o[3]),
    vc: Number(o[4]),
    team: Number(o[5]),
  }));

  // One-shot FX: ["burst", r, c, color] | ["nova", r, c, radius]
  const rawFx = (snap.fx as unknown[][]) ?? [];
  for (const fx of rawFx) {
    const kind = fx[0] === 'nova' ? 'nova' : 'burst';
    world.fx.push({
      id: ++_fxSeq,
      kind,
      row: Number(fx[1]),
      col: Number(fx[2]),
      color: kind === 'nova' ? '#fde047' : String(fx[3] ?? '#fde047'),
      maxRadius: kind === 'nova' ? Number(fx[3] ?? 5.2) : 1.4,
      createdAt: nowMs,
    });
  }
  // Prune expired FX (> 700ms)
  if (world.fx.length > 0) {
    world.fx = world.fx.filter((f) => nowMs - f.createdAt < 700);
    if (world.fx.length > 24) world.fx.splice(0, world.fx.length - 24);
  }
}

export function isPvPWalkable(map: PvPStaticMap | null, row: number, col: number, radius = 0.24): boolean {
  if (!map) return true;
  const offsets: [number, number][] = [
    [-radius, -radius],
    [-radius, radius],
    [radius, -radius],
    [radius, radius],
  ];
  for (const [dr, dc] of offsets) {
    const gr = Math.round(row + dr);
    const gc = Math.round(col + dc);
    if (gr < 0 || gr >= map.rows || gc < 0 || gc >= map.cols) return false;
    if (map.grid[gr]?.[gc] === TILE_WALL) return false;
  }
  return true;
}
