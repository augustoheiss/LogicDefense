import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Tile,
  Direction,
  PlayerPos,
  PathId,
  FloatingText,
  WorldBurstFX,
  LiveProjectile,
  EnemyProjectile,
  LiveMonster,
  SuperNovaFX,
  AimPoint,
} from './types';
import {
  generateRandomMap,
  findGridPath,
  GeneratedMap,
  CustomCitadelOptions,
  PLAYER_START,
  BOSS_SPAWN,
  PORTAL_SPAWN,
  GRID_ROWS,
  GRID_COLS,
  NUM_ROOMS,
} from './mapData';
import {
  runOracle,
  generateDynamicQuestion,
  createQuestionSessionContext,
  QuestionSessionContext,
  Question,
  OracleResult,
  SolutionMethod,
  calculateTheoreticalMax,
} from './mathEngine';
import { CombatArena, ChoiceOption } from './CombatArena';
import { MainMenu } from './MainMenu';
import { formatPower } from './utils';
import { getHighScores, saveHighScore } from './leaderboard';
import { soundEngine } from './soundEngine';
import { CitadelScene3D, LiveRivalPose } from './scene3d/CitadelScene3D';
import { CitadelCanvas2D } from './scene2d/CitadelCanvas2D';
import { getBiomeForStage } from './scene3d/biomes';
import { prewarmCitadelTextures } from './scene3d/materials/pbrTextureForge';
import {
  cycleGraphicsPreference,
  GRAPHICS_PRESETS,
  type GraphicsPreference,
  loadGraphicsPreference,
  resolveGraphicsTier,
  saveGraphicsPreference,
} from './scene3d/core/graphicsQuality';
import { ForgeCitadelModal, ForgedCitadelConfig } from './editor/ForgeCitadelModal';
import { createSeededRng, rngShuffle } from '../_shared/seededRng';
import { ChronoGhost, GhostRecorder } from '../_shared/ghostEngine';
import {
  ArcadeMode,
  DailySeedPayload,
  fetchSharedChallenge,
  loadLocalPassport,
  startArcadeRun,
  submitArcadeScore,
} from '../_shared/arcadeClient';
import {
  DuelPacket,
  GameRoomSession,
  HeissMultiplayerTransport,
  RivalCellCompact,
} from '../_shared/multiplayerTransport';
import { ArcadeLeaderboardModal } from '../_shared/ArcadeLeaderboardModal';
import { RivalSplitScreen, RivalScreenState } from './multiplayer/RivalSplitScreen';
import { sampleGhostAt } from '../_shared/ghostEngine';
import { CitadelMinimap } from './components/CitadelMinimap';
import { LogicAscensionPvP } from './pvp/LogicAscensionPvP';

// ── Helpers ───────────────────────────────────────────────────────────────────
function setTile(grid: Tile[][], row: number, col: number, tile: Tile): Tile[][] {
  return grid.map((r, ri) =>
    ri === row ? r.map((c, ci) => (ci === col ? tile : c)) : r,
  );
}

const DIR_DELTA: Record<Direction, [number, number]> = {
  UP: [-1, 0],
  DOWN: [1, 0],
  LEFT: [0, -1],
  RIGHT: [0, 1],
};

function requestFullScreen(el: HTMLElement): void {
  const e = el as HTMLElement & {
    webkitRequestFullscreen?: () => void;
    msRequestFullscreen?: () => void;
  };
  if (e.requestFullscreen) {
    e.requestFullscreen().catch(() => {});
  } else if (e.webkitRequestFullscreen) {
    e.webkitRequestFullscreen();
  } else if (e.msRequestFullscreen) {
    e.msRequestFullscreen();
  }
}

type GamePhase = 'playing' | 'victory' | 'gameover';

interface CombatState {
  kind: 'monster' | 'boss' | 'overdrive' | 'curse';
  targetPos: { row: number; col: number };
  monsterId?: string;
  monsterLevel: number;
  question: Question;
  choices: ChoiceOption[];
  powerSnapshot: number;
  isBoss: boolean;
  isDesperationMode: boolean;
  isImpossibleMode: boolean;
  hexBonusPct: number;
  curseMultiplier?: number;
  curseLabel?: string;
}

interface PendingCursePrompt {
  row: number;
  col: number;
  multiplier: number;
  label: string;
}

interface RivalMatchResult {
  nickname: string;
  outcome: 'victory' | 'gameover';
  power: number;
  mathCorrect: number;
  mathTotal: number;
  durationMs: number;
}

const MAX_QUIVER = 12;
const AURA_DURATION_MS = 14_000; // 14s of Bullet Immunity + Super Piercing Shots!
const ARROW_SPEED_NORMAL = 15.0; // tiles/sec
const ARROW_SPEED_GOLDEN = 21.0; // tiles/sec
const ARROW_TTL_MS = 1050;
const SHOT_COOLDOWN_MS = 115;
const HERO_SPEED = 5.6; // continuous tiles/sec
const DASH_SPEED = 14.5;
const DASH_DURATION_MS = 180;
const DASH_COOLDOWN_MS = 850;
const HERO_RADIUS = 0.24;
const MONSTER_RADIUS = 0.34;
const NOVA_RADIUS = 5.8;
const NOVA_CHARGES_PER_OVERDRIVE = 3;

function isWalkablePoint(grid: Tile[][], row: number, col: number, radius: number): boolean {
  const offsets: [number, number][] = [
    [-radius, -radius],
    [-radius, radius],
    [radius, -radius],
    [radius, radius],
  ];
  for (const [dr, dc] of offsets) {
    const gr = Math.round(row + dr);
    const gc = Math.round(col + dc);
    if (gr < 0 || gr >= GRID_ROWS || gc < 0 || gc >= GRID_COLS) return false;
    const t = grid[gr][gc];
    if (!t || t.type === 'WALL' || t.type === 'FOG') return false;
  }
  return true;
}

interface KnowledgeEntry {
  expression?: string;
  lensTitle?: string;
  hint?: string;
  text: string;
  methods?: SolutionMethod[];
  realLifeTip?: string;
  isCorrect: boolean;
}

interface LogItem {
  id: number;
  text: string;
  kind: 'info' | 'oracle' | 'combat' | 'duel';
  knowledge?: KnowledgeEntry;
}

function serializeRevealedCells(grid: Tile[][], liveMonsters: LiveMonster[] = []): RivalCellCompact[] {
  const out: RivalCellCompact[] = [];
  const monsterByKey = new Map<string, LiveMonster>();
  for (const m of liveMonsters) {
    monsterByKey.set(`${Math.round(m.row)},${Math.round(m.col)}`, m);
  }
  for (let r = 0; r < GRID_ROWS; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      const t = grid[r][c];
      if (t.type === 'WALL' || t.type === 'FOG') continue;
      const lm = monsterByKey.get(`${r},${c}`);
      if (lm) {
        out.push({ r, c, t: lm.isBoss ? 'K' : 'M', v: lm.level });
      } else if (t.type === 'EMPTY') {
        out.push({ r, c, t: 'E' });
      } else if (t.type === 'TRICKY_BUFF') {
        out.push({ r, c, t: 'B', v: t.multiplier, l: t.multiplierLabel });
      } else if (t.type === 'MAJOR_CHOICE') {
        out.push({ r, c, t: 'C', v: t.multiplier, l: t.multiplierLabel });
      } else if (t.type === 'PORTAL') {
        out.push({ r, c, t: 'P' });
      }
    }
  }
  return out;
}

function makeInitialRivalState(nickname: string = 'Aguardando...', connected: boolean = false): RivalScreenState {
  return {
    nickname,
    connected,
    row: PLAYER_START.row,
    col: PLAYER_START.col,
    power: 10,
    streak: 0,
    inCombat: false,
    wingsCleared: 0,
    revealedMap: new Map(),
  };
}

let logSeq = 1;
function mkLog(text: string, kind: LogItem['kind'], knowledge?: KnowledgeEntry): LogItem {
  return { id: logSeq++, text, kind, knowledge };
}

export interface LogicAscensionProps {
  onGoToMenu?: () => void;
}

export function LogicAscension({ onGoToMenu }: LogicAscensionProps = {}) {
  const wrapperRef = useRef<HTMLDivElement>(null);

  // ── Mode & Cloud / Multiplayer state ───────────────────────────────────────
  const [gameState, setGameState] = useState<'MENU' | 'PLAYING' | 'PVP'>('MENU');
  const [pvpDeepLinkCode, setPvpDeepLinkCode] = useState<string | null>(null);
  const [renderMode, setRenderMode] = useState<'3d' | '2d'>('3d');
  const [sceneReady, setSceneReady] = useState<boolean>(false);
  const sceneReadyRef = useRef<boolean>(false);
  sceneReadyRef.current = renderMode === '2d' ? true : sceneReady;
  const [graphicsPref, setGraphicsPref] = useState<GraphicsPreference>(() => loadGraphicsPreference());
  const [arcadeMode, setArcadeMode] = useState<ArcadeMode>('classic');
  const [activeSeed, setActiveSeed] = useState<string>('classic');
  const [forcedBiome, setForcedBiome] = useState<number | null>(null);
  const [customLabel, setCustomLabel] = useState<string | null>(null);
  const [activeGhosts, setActiveGhosts] = useState<ChronoGhost[]>([]);
  const [runStartPerfMs, setRunStartPerfMs] = useState<number>(() => performance.now());

  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [showForge, setShowForge] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => Boolean(document.fullscreenElement));

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Pre-warm Biome 0 PBR maps & Astral Nebula sky texture during idle time on the menu
  // so clicking "▶ Jogar 3D" hits 100% warm caches with 0ms texture synthesis delay!
  useEffect(() => {
    const run = () => prewarmCitadelTextures(getBiomeForStage(1, 0));
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (win.requestIdleCallback) {
      const id = win.requestIdleCallback(run, { timeout: 600 });
      return () => win.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(run, 180);
    return () => window.clearTimeout(timer);
  }, []);

  const toggleFullscreen = useCallback(() => {
    const el = wrapperRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    } else {
      el.requestFullscreen?.().catch(() => {});
    }
  }, []);

  // 1v1 WebRTC / WebSocket N64 Split-Screen Duel state
  const [duelSession, setDuelSession] = useState<GameRoomSession | null>(null);
  const [duelStatus, setDuelStatus] = useState<'idle' | 'waiting' | 'connected' | 'disconnected'>('idle');
  const [duelBusy, setDuelBusy] = useState(false);
  const [duelError, setDuelError] = useState<string | null>(null);
  const [liveRival, setLiveRival] = useState<LiveRivalPose | null>(null);
  const [rivalScreen, setRivalScreen] = useState<RivalScreenState>(() => makeInitialRivalState());
  const [splitScreen, setSplitScreen] = useState<boolean>(false);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [pendingHexBonus, setPendingHexBonus] = useState(0);
  const [rivalFinish, setRivalFinish] = useState<RivalMatchResult | null>(null);
  const transportRef = useRef<HeissMultiplayerTransport | null>(null);

  // Cidadela Viva — 60fps Continuous Analog Movement, Living Shooters, Bullet Immunity & Super Overdrive!
  const [quiver, setQuiver] = useState<number>(MAX_QUIVER);
  const [auraRemainingSec, setAuraRemainingSec] = useState<number>(0);
  const [novaCharges, setNovaCharges] = useState<number>(0);
  const [damageVignette, setDamageVignette] = useState<boolean>(false);
  const [monsters, setMonsters] = useState<LiveMonster[]>([]);
  const [worldBursts, setWorldBursts] = useState<WorldBurstFX[]>([]);
  const [superNovas, setSuperNovas] = useState<SuperNovaFX[]>([]);
  const [pendingCurse, setPendingCurse] = useState<PendingCursePrompt | null>(null);
  const heroPosRef = useRef<PlayerPos>({ row: PLAYER_START.row, col: PLAYER_START.col });
  const liveMonstersRef = useRef<LiveMonster[]>([]);
  const projectilesRef = useRef<LiveProjectile[]>([]);
  const enemyProjectilesRef = useRef<EnemyProjectile[]>([]);
  const aimPointRef = useRef<AimPoint>({ row: PLAYER_START.row, col: PLAYER_START.col + 3, active: false });
  const keysDownRef = useRef<Set<Direction>>(new Set());
  const dashUntilRef = useRef<number>(0);
  const dashCooldownUntilRef = useRef<number>(0);
  const dashDirRef = useRef<[number, number]>([0, 1]);
  const heroInvulnUntilRef = useRef<number>(0);
  const heroDamagedUntilRef = useRef<number>(0);
  const combatTouchCooldownUntilRef = useRef<number>(0);
  const lastShieldMsgMsRef = useRef<number>(0);
  const lastShotMsRef = useRef<number>(0);
  const auraUntilRef = useRef<number>(0);
  const facingDirRef = useRef<Direction>('RIGHT');
  const fxIdRef = useRef<number>(1);
  const quiverRef = useRef<number>(quiver);
  quiverRef.current = quiver;
  const novaChargesRef = useRef<number>(novaCharges);
  novaChargesRef.current = novaCharges;
  const pendingCurseRef = useRef<PendingCursePrompt | null>(pendingCurse);
  pendingCurseRef.current = pendingCurse;

  // Run telemetry & SQLite/Turso score submission state
  const [playerNameInput, setPlayerNameInput] = useState<string>(
    () => loadLocalPassport()?.nickname ?? '',
  );
  const [scoreSavedMsg, setScoreSavedMsg] = useState<string | null>(null);
  const [savingScore, setSavingScore] = useState(false);
  const runIdRef = useRef<string | null>(null);
  const ghostRecorderRef = useRef<GhostRecorder | null>(null);
  const mathCorrectRef = useRef(0);
  const mathTotalRef = useRef(0);
  const qSessionRef = useRef<QuestionSessionContext>(createQuestionSessionContext());
  const customMapOptsRef = useRef<CustomCitadelOptions | undefined>(undefined);

  // ── Core Dungeon RPG State ─────────────────────────────────────────────────
  const [currentStage, setCurrentStage] = useState(1);
  const [mapData, setMapData] = useState<GeneratedMap>(() => generateRandomMap());
  const [grid, setGrid] = useState<Tile[][]>(() => mapData.grid);
  const [playerPos, setPlayerPos] = useState<PlayerPos>(PLAYER_START);
  const [playerPower, setPlayerPower] = useState(10);
  const [combat, setCombat] = useState<CombatState | null>(null);
  const [completedRooms, setCompletedRooms] = useState<Set<PathId>>(() => new Set());
  const [activeRoomIdx, setActiveRoomIdx] = useState<Partial<Record<PathId, number>>>({});
  const [oracleChain, setOracleChain] = useState<Partial<Record<PathId, OracleResult[]>>>({});
  const [gamePhase, setGamePhase] = useState<GamePhase>('playing');
  const [bossSpawned, setBossSpawned] = useState(false);
  const [gameOverReason, setGameOverReason] = useState('');
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [lastExplanation, setLastExplanation] = useState<KnowledgeEntry | null>(null);
  const [floatingTexts, setFloatingTexts] = useState<FloatingText[]>([]);
  const [log, setLog] = useState<LogItem[]>([
    mkLog('⚔️ Cidadela do Oráculo desperta — pegue o Cristal ×2 e escolha sua Ala.', 'info'),
  ]);
  const [sideTab, setSideTab] = useState<'oracle' | 'knowledge' | 'log'>('oracle');
  const [isMuted, setIsMuted] = useState<boolean>(() => soundEngine.isMuted());

  // Refs to avoid stale closures in keyboard/pathing/duel handlers
  const gridRef = useRef(grid);
  gridRef.current = grid;
  const posRef = useRef(playerPos);
  posRef.current = playerPos;
  const powerRef = useRef(playerPower);
  powerRef.current = playerPower;
  const combatRef = useRef(combat);
  combatRef.current = combat;
  const gamePhaseRef = useRef(gamePhase);
  gamePhaseRef.current = gamePhase;
  const stageRef = useRef(currentStage);
  stageRef.current = currentStage;
  const mapDataRef = useRef(mapData);
  mapDataRef.current = mapData;
  const oracleChainRef = useRef(oracleChain);
  oracleChainRef.current = oracleChain;
  const activeRoomIdxRef = useRef(activeRoomIdx);
  activeRoomIdxRef.current = activeRoomIdx;
  const completedRoomsRef = useRef(completedRooms);
  completedRoomsRef.current = completedRooms;
  const bossSpawnedRef = useRef(bossSpawned);
  bossSpawnedRef.current = bossSpawned;
  const streakRef = useRef(streak);
  streakRef.current = streak;
  const pendingHexRef = useRef(pendingHexBonus);
  pendingHexRef.current = pendingHexBonus;

  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const pathQueueRef = useRef<{ row: number; col: number }[]>([]);
  const pathTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const floatIdRef = useRef(0);

  const registerTimeout = useCallback((fn: () => void, ms: number) => {
    const id = setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  const clearPathQueue = useCallback(() => {
    pathQueueRef.current = [];
    if (pathTimerRef.current) {
      clearInterval(pathTimerRef.current);
      pathTimerRef.current = null;
    }
  }, []);

  const clearAllTimers = useCallback(() => {
    clearPathQueue();
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
  }, [clearPathQueue]);

  useEffect(() => {
    return () => {
      clearAllTimers();
      transportRef.current?.stop();
      soundEngine.stopAdaptiveMusic();
    };
  }, [clearAllTimers]);

  const addEntries = useCallback((entries: LogItem[]) => {
    setLog((prev) => [...entries, ...prev].slice(0, 40));
  }, []);

  const spawnFloatingText = useCallback(
    (row: number, col: number, text: string, color: string, subtext?: string) => {
      const id = ++floatIdRef.current;
      setFloatingTexts((prev) => [...prev, { id, row, col, text, subtext, color }]);
      registerTimeout(() => {
        setFloatingTexts((prev) => prev.filter((f) => f.id !== id));
      }, 1450);
    },
    [registerTimeout],
  );

  const spawnWorldBurst = useCallback(
    (row: number, col: number, color: string, count: number = 14) => {
      const id = ++fxIdRef.current;
      setWorldBursts((prev) => [...prev.slice(-8), { id, row, col, color, count, createdAt: performance.now() }]);
      registerTimeout(() => {
        setWorldBursts((prev) => prev.filter((b) => b.id !== id));
      }, 720);
    },
    [registerTimeout],
  );

  const spawnSuperNovaRing = useCallback(
    (row: number, col: number, maxRadius: number = NOVA_RADIUS) => {
      const id = ++fxIdRef.current;
      setSuperNovas((prev) => [...prev.slice(-4), { id, row, col, maxRadius, createdAt: performance.now() }]);
      registerTimeout(() => {
        setSuperNovas((prev) => prev.filter((n) => n.id !== id));
      }, 560);
    },
    [registerTimeout],
  );

  const activateGoldenAura = useCallback((durationMs: number = AURA_DURATION_MS) => {
    auraUntilRef.current = Math.max(auraUntilRef.current, performance.now()) + durationMs;
    setAuraRemainingSec(Math.ceil((auraUntilRef.current - performance.now()) / 1000));
    setNovaCharges((n) => Math.max(n, NOVA_CHARGES_PER_OVERDRIVE));
    soundEngine.playAuraActivate();
  }, []);

  // Countdown tick for Golden Overdrive Aura HUD pill
  useEffect(() => {
    if (gameState !== 'PLAYING') return;
    const id = setInterval(() => {
      const rem = Math.max(0, Math.ceil((auraUntilRef.current - performance.now()) / 1000));
      setAuraRemainingSec((prev) => (prev === rem ? prev : rem));
    }, 300);
    return () => clearInterval(id);
  }, [gameState]);

  // Passive quiver stamina recharge (+1 arrow every 1.4s up to MAX_QUIVER so twin-stick aiming always flows!)
  useEffect(() => {
    if (gameState !== 'PLAYING') return;
    const id = setInterval(() => {
      if (combatRef.current || pendingCurseRef.current || gamePhaseRef.current !== 'playing') return;
      setQuiver((q) => (q < MAX_QUIVER ? q + 1 : q));
    }, 1400);
    return () => clearInterval(id);
  }, [gameState]);

  // ── Bootstrap a new Citadel Run (Classic, Daily, Raid, or 1v1 Duel) ────────
  const launchCitadelRun = useCallback(
    async (opts: {
      mode: ArcadeMode;
      seed?: string;
      ghosts?: ChronoGhost[];
      biomeId?: number | null;
      customMap?: CustomCitadelOptions;
      label?: string | null;
      fullscreen?: boolean;
      keepDuelTransport?: boolean;
    }) => {
      clearAllTimers();
      if (!opts.keepDuelTransport) {
        transportRef.current?.stop();
        transportRef.current = null;
        setDuelSession(null);
        setDuelStatus('idle');
        setLiveRival(null);
        setRivalScreen(makeInitialRivalState());
      }
      setSplitScreen(opts.mode === 'duel');

      if (opts.fullscreen && wrapperRef.current) {
        requestFullScreen(wrapperRef.current);
      }

      const runSeed = opts.seed || `${opts.mode}-${Date.now().toString(36)}`;
      const mapRng = opts.mode === 'classic' ? Math.random : createSeededRng(`${runSeed}::map::1`);
      const qRng = opts.mode === 'classic' ? Math.random : createSeededRng(`${runSeed}::math::1`);

      customMapOptsRef.current = opts.customMap;
      qSessionRef.current = createQuestionSessionContext(qRng);
      mathCorrectRef.current = 0;
      mathTotalRef.current = 0;
      ghostRecorderRef.current = new GhostRecorder(PLAYER_START.row, PLAYER_START.col, 10);

      const generated = generateRandomMap(mapRng, opts.customMap);
      setArcadeMode(opts.mode);
      setActiveSeed(runSeed);
      setForcedBiome(opts.biomeId ?? null);
      setCustomLabel(opts.label ?? null);
      setActiveGhosts(opts.ghosts ?? []);
      setRunStartPerfMs(performance.now());

      setCurrentStage(1);
      setMapData(generated);
      setGrid(generated.grid);
      setPlayerPos(PLAYER_START);
      setPlayerPower(10);
      setCombat(null);
      setCompletedRooms(new Set());
      setActiveRoomIdx({});
      setOracleChain({});
      setGamePhase('playing');
      setBossSpawned(false);
      setGameOverReason('');
      setStreak(0);
      setBestStreak(0);
      setPendingHexBonus(0);
      setRivalFinish(null);
      setQuiver(MAX_QUIVER);
      setNovaCharges(0);
      setDamageVignette(false);
      auraUntilRef.current = 0;
      setAuraRemainingSec(0);
      heroPosRef.current = { row: PLAYER_START.row, col: PLAYER_START.col };
      liveMonstersRef.current = [];
      setMonsters([]);
      projectilesRef.current = [];
      enemyProjectilesRef.current = [];
      keysDownRef.current.clear();
      dashUntilRef.current = 0;
      dashCooldownUntilRef.current = 0;
      heroInvulnUntilRef.current = 0;
      heroDamagedUntilRef.current = 0;
      combatTouchCooldownUntilRef.current = 0;
      aimPointRef.current = { row: PLAYER_START.row, col: PLAYER_START.col + 3, active: false };
      setWorldBursts([]);
      setSuperNovas([]);
      setPendingCurse(null);
      setLastExplanation(null);
      setFloatingTexts([]);
      setScoreSavedMsg(null);
      setSceneReady(renderMode === '2d');
      setGameState('PLAYING');

      // Blur clicked menu buttons so pressing Space immediately fires the 3D bow & never scrolls!
      (document.activeElement as HTMLElement | null)?.blur?.();
      if (!opts.fullscreen) {
        requestAnimationFrame(() => {
          wrapperRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        });
      }

      soundEngine.playRoomReveal();
      soundEngine.setMusicIntensity('explore');

      const modeBanner =
        opts.mode === 'daily'
          ? `🌅 Oráculo Diário iniciado! Seed ${runSeed} · ${opts.ghosts?.length ?? 0} Fantasma(s) 3D`
          : opts.mode === 'duel'
            ? `⚡ Duelo 1v1 Split-Citadel iniciado! Corra para vencer o Chefe primeiro!`
            : opts.mode === 'raid'
              ? `🏛️ Invasão da Cidadela "${opts.label ?? runSeed}" iniciada!`
              : '⚔️ Cidadela 3D Nível 1 — Pegue o Cristal ×2 e escolha sua Ala!';

      setLog([mkLog(modeBanner, 'info')]);

      // Register run with SQLite/Turso backend asynchronously (non-blocking)
      runIdRef.current = null;
      const started = await startArcadeRun('logic-ascension', opts.mode, runSeed);
      runIdRef.current = started.runId;
    },
    [clearAllTimers],
  );

  // ── Handle URL Deep-Links `?pvp=HEISS-XXXX` and `?raid=CODE` automatically ─
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const pvpCode = params.get('pvp');
    if (pvpCode) {
      setPvpDeepLinkCode(pvpCode.trim().toUpperCase());
      setGameState('PVP');
      return;
    }
    const raidCode = params.get('raid');
    if (!raidCode) return;
    fetchSharedChallenge('logic-ascension', raidCode).then((rec) => {
      if (!rec) return;
      const p = rec.payload;
      void launchCitadelRun({
        mode: 'raid',
        seed: String(p.seed ?? rec.shortCode),
        biomeId: typeof p.biomeId === 'number' ? p.biomeId : 0,
        customMap: {
          startBuffMult: Number(p.startBuffMult ?? 2),
          buffWingMult: Number(p.buffWingMult ?? 2),
          sacWingMult: Number(p.sacWingMult ?? 0.5),
        },
        label: `${rec.title} (por ${rec.authorNickname})`,
      });
    });
  }, [launchCitadelRun]);

  // Helper to broadcast live full state to rival's N64 split-screen camera
  const broadcastDuelState = useCallback(
    (overrides?: Partial<{
      type: DuelPacket['type'];
      row: number;
      col: number;
      power: number;
      streak: number;
      inCombat: boolean;
      combatEnemyLvl?: number;
      grid: Tile[][];
      banner?: string;
    }>) => {
      if (!transportRef.current) return;
      const g = overrides?.grid ?? gridRef.current;
      void transportRef.current.send({
        type: overrides?.type ?? 'STATE',
        row: overrides?.row ?? posRef.current.row,
        col: overrides?.col ?? posRef.current.col,
        power: overrides?.power ?? powerRef.current,
        streak: overrides?.streak ?? streakRef.current,
        inCombat: overrides?.inCombat ?? combatRef.current !== null,
        combatEnemyLvl: overrides?.combatEnemyLvl,
        wingsCleared: completedRoomsRef.current.size,
        revealedCells: serializeRevealedCells(g, liveMonstersRef.current),
        banner: overrides?.banner,
      });
    },
    [],
  );

  // ── 1v1 Split-Citadel Incoming Rival Packet Handler (Updates N64 Split-Screen Live!) ──
  const handleDuelPacket = useCallback(
    (pkt: DuelPacket) => {
      if (pkt.type === 'HELLO' || pkt.type === 'STATE' || pkt.type === 'POS' || pkt.type === 'COMBAT' || pkt.type === 'BOSS_KILL') {
        const nextRow = pkt.row ?? 7;
        const nextCol = pkt.col ?? 1;
        const nextPower = pkt.power ?? 10;

        setLiveRival({
          nickname: pkt.nickname,
          row: nextRow,
          col: nextCol,
          power: nextPower,
        });

        setRivalScreen((prev) => {
          const nextMap = new Map(prev.revealedMap);
          if (Array.isArray(pkt.revealedCells) && pkt.revealedCells.length > 0) {
            nextMap.clear();
            for (const cell of pkt.revealedCells) {
              nextMap.set(`${cell.r},${cell.c}`, cell);
            }
          }
          return {
            nickname: pkt.nickname || prev.nickname,
            connected: true,
            row: pkt.row ?? prev.row,
            col: pkt.col ?? prev.col,
            power: pkt.power ?? prev.power,
            streak: pkt.streak ?? prev.streak,
            inCombat: pkt.inCombat ?? (pkt.type === 'COMBAT' ? true : prev.inCombat),
            combatEnemyLvl: pkt.combatEnemyLvl ?? prev.combatEnemyLvl,
            wingsCleared: pkt.wingsCleared ?? prev.wingsCleared,
            banner: pkt.banner ?? prev.banner,
            revealedMap: nextMap,
          };
        });

        // When rival greets us, immediately send back our live board so BOTH screens sync instantly!
        if (pkt.type === 'HELLO') {
          broadcastDuelState({ type: 'STATE', banner: '⚔️ Conectado ao Duelo!' });
        }
      } else if (pkt.type === 'RELIC' && pkt.relicKey) {
        // Shared relic rule: if rival grabbed a crystal before you, it degrades slightly (×2 -> ×1.25)
        const [rs, cs] = pkt.relicKey.split(',');
        const r = Number(rs);
        const c = Number(cs);
        setGrid((prev) => {
          const tile = prev[r]?.[c];
          if (tile?.type !== 'TRICKY_BUFF' || (tile.multiplier ?? 1) <= 1.25) return prev;
          addEntries([mkLog(`⚡ ${pkt.nickname} drenou uma relíquia antes de você (reduzida para ×1.25)!`, 'duel')]);
          return setTile(prev, r, c, { ...tile, multiplier: 1.25, multiplierLabel: '×1¼' });
        });
        setRivalScreen((prev) => ({
          ...prev,
          connected: true,
          power: pkt.power ?? prev.power,
          banner: `💎 ${pkt.nickname} capturou uma relíquia!`,
        }));
      } else if (pkt.type === 'HEX') {
        soundEngine.playHexWarning();
        const bonus = pkt.hexBonusPct ?? 30;
        setPendingHexBonus(bonus);
        addEntries([
          mkLog(`🔮 ${pkt.nickname} lançou um Selo Hex! Vença o próximo duelo para +${bonus}% de Contra-Poder!`, 'duel'),
        ]);
        setRivalScreen((prev) => ({
          ...prev,
          connected: true,
          banner: `🔮 ${pkt.nickname} lançou um Selo Hex em você!`,
        }));
      } else if (pkt.type === 'VICTORY' || pkt.type === 'GAMEOVER') {
        const outcome = pkt.type === 'VICTORY' ? 'victory' : 'gameover';
        setRivalFinish({
          nickname: pkt.nickname,
          outcome,
          power: pkt.power ?? 0,
          mathCorrect: pkt.mathCorrect ?? 0,
          mathTotal: pkt.mathTotal ?? 0,
          durationMs: pkt.durationMs ?? 0,
        });
        addEntries([
          mkLog(
            outcome === 'victory'
              ? `🏁 ${pkt.nickname} cruzou o Portal com ${formatPower(pkt.power ?? 0)} de poder! Termine para superar!`
              : `💀 ${pkt.nickname} caiu na Cidadela com ${formatPower(pkt.power ?? 0)} de poder!`,
            'duel',
          ),
        ]);
        setRivalScreen((prev) => ({
          ...prev,
          connected: true,
          inCombat: false,
          power: pkt.power ?? prev.power,
          banner:
            outcome === 'victory'
              ? `👑 ${pkt.nickname} venceu com ${formatPower(pkt.power ?? 0)}!`
              : `💀 ${pkt.nickname} foi derrotado!`,
        }));
      } else if (pkt.type === 'REMATCH' && pkt.rematchSeed) {
        addEntries([mkLog(`🔄 ${pkt.nickname} iniciou uma REVANCHE na mesma sala!`, 'duel')]);
        setRivalScreen((prev) => ({
          ...makeInitialRivalState(prev.nickname, true),
          banner: '⚔️ Revanche iniciada!',
        }));
        void launchCitadelRun({
          mode: 'duel',
          seed: pkt.rematchSeed,
          label: duelSession ? `Revanche · ${duelSession.shortCode}` : 'Revanche 1v1',
          keepDuelTransport: true,
        });
      }
    },
    [addEntries, broadcastDuelState, duelSession, launchCitadelRun],
  );

  // Ghost live-camera sampler when user enables N64 Split-Screen during Daily Seed!
  useEffect(() => {
    if (!splitScreen || arcadeMode === 'duel' || activeGhosts.length === 0 || gameState !== 'PLAYING') return;
    const topGhost = activeGhosts[0];
    const id = setInterval(() => {
      const elapsed = Math.max(0, performance.now() - runStartPerfMs);
      const pose = sampleGhostAt(topGhost, elapsed);
      if (!pose) return;
      setRivalScreen((prev) => ({
        ...prev,
        nickname: topGhost.nickname,
        connected: true,
        row: pose.row,
        col: pose.col,
        power: pose.power,
        inCombat: false,
        banner: pose.finished ? `🏁 Terminou com ${formatPower(topGhost.finalScore)}!` : `👻 Recorde #1: ${formatPower(topGhost.finalScore)}`,
      }));
    }, 140);
    return () => clearInterval(id);
  }, [splitScreen, arcadeMode, activeGhosts, gameState, runStartPerfMs]);

  const handleHostDuel = async () => {
    setDuelBusy(true);
    setDuelError(null);
    try {
      const nick = loadLocalPassport()?.nickname || playerNameInput || 'Arqueiro';
      const transport = new HeissMultiplayerTransport(nick, handleDuelPacket, (st) => {
        setDuelStatus(st);
      });
      const session = await transport.hostRoom('logic-ascension');
      transportRef.current = transport;
      setDuelSession(session);
      setRivalScreen(makeInitialRivalState('Aguardando P2...', false));
      await launchCitadelRun({
        mode: 'duel',
        seed: session.seed,
        label: `Sala ${session.shortCode}`,
        keepDuelTransport: true,
      });
    } catch (e) {
      setDuelError(e instanceof Error ? e.message : 'Servidor de duelo indisponível.');
    } finally {
      setDuelBusy(false);
    }
  };

  const handleJoinDuel = async (code: string) => {
    setDuelBusy(true);
    setDuelError(null);
    try {
      const nick = loadLocalPassport()?.nickname || playerNameInput || 'Desafiante';
      const transport = new HeissMultiplayerTransport(nick, handleDuelPacket, (st) => {
        setDuelStatus(st);
      });
      const session = await transport.joinRoom(code);
      transportRef.current = transport;
      setDuelSession(session);
      setRivalScreen(makeInitialRivalState(session.hostNickname, true));
      await launchCitadelRun({
        mode: 'duel',
        seed: session.seed,
        label: `Sala ${session.shortCode}`,
        keepDuelTransport: true,
      });
    } catch (e) {
      setDuelError(e instanceof Error ? e.message : 'Não foi possível entrar na sala.');
    } finally {
      setDuelBusy(false);
    }
  };

  // ── Room Reveal (Adaptive Oracle Anti-Softlock) ────────────────────────────
  const revealNextRoom = useCallback(
    (pathId: PathId, roomIdx: number) => {
      const room = mapDataRef.current.rooms[pathId][roomIdx];
      const chain = oracleChainRef.current[pathId] ?? [];
      const projPrev = chain[roomIdx - 1]?.projectedPowerAfterRoom ?? powerRef.current;

      const inputPower = Math.max(
        4,
        Math.min(
          Math.round(powerRef.current * 1.35),
          Math.round(powerRef.current * 0.72 + projPrev * 0.28),
        ),
      );
      const oracle = runOracle(inputPower, pathId, room.buffMultiplier);
      soundEngine.playRoomReveal();

      setOracleChain((prev) => ({
        ...prev,
        [pathId]: [...(prev[pathId] ?? []), oracle],
      }));

      const roomKey = `${pathId}-${roomIdx}`;
      const spawned: LiveMonster[] = [];
      for (let i = 0; i < 3; i++) {
        const p = room.monsterPositions[i];
        const maxHp = i === 0 ? 3 : i === 1 ? 4 : 5;
        spawned.push({
          id: `${roomKey}-m${i}`,
          row: p.row,
          col: p.col,
          vx: 0,
          vz: 0,
          level: oracle.monsterLevels[i],
          hp: maxHp,
          maxHp,
          shielded: i === 2, // Highest monster in each courtyard is a Golden-Shielded Guardian!
          isBoss: false,
          roomKey,
          bounds: room.bounds,
          shootCooldownMs: 1300 + i * 550,
          wanderTimerMs: 600 + i * 350,
          hitFlashUntil: 0,
        });
      }
      liveMonstersRef.current = [...liveMonstersRef.current, ...spawned];
      setMonsters([...liveMonstersRef.current]);

      setGrid((g) => {
        let ng = g;
        for (const { row, col } of room.accessTiles) ng = setTile(ng, row, col, { type: 'EMPTY' });
        for (const ft of room.floorTiles) ng = setTile(ng, ft.row, ft.col, { type: 'EMPTY' });
        const isReward = oracle.revealedBuffMultiplier >= oracle.baseBuffMultiplier;
        ng = setTile(ng, room.buffPosition.row, room.buffPosition.col, {
          type: 'TRICKY_BUFF',
          multiplier: oracle.revealedBuffMultiplier,
          multiplierLabel: oracle.revealedBuffLabel,
          animationType: isReward ? 'reward' : 'punish',
        });
        return ng;
      });
      const centerFloor = room.floorTiles[Math.floor(room.floorTiles.length / 2)];
      if (centerFloor) {
        spawnWorldBurst(centerFloor.row, centerFloor.col, pathId === 'buff' ? '#fde047' : '#fb7185', 16);
      }

      addEntries([
        mkLog(`🔓 Grande Arena ${roomIdx + 1}/${NUM_ROOMS} aberta (${pathId === 'buff' ? '⚡ Solar' : '💀 Sacrifício'})!`, 'info'),
        ...oracle.logLines.map((l) => mkLog(l, 'oracle')),
      ]);
    },
    [addEntries, spawnWorldBurst],
  );

  // ── Room completion detector (tracks live continuous monsters + arena relic!) ──
  useEffect(() => {
    if (gameState !== 'PLAYING') return;
    const paths: PathId[] = ['buff', 'sacrifice'];
    for (const pathId of paths) {
      if (completedRoomsRef.current.has(pathId)) continue;
      const activeIdx = activeRoomIdxRef.current[pathId];
      if (activeIdx === undefined) continue;

      const roomKey = `${pathId}-${activeIdx}`;
      const hasLiveMonsters = monsters.some((m) => m.roomKey === roomKey);
      if (hasLiveMonsters) continue;

      const room = mapDataRef.current.rooms[pathId][activeIdx];
      const hasRelic = room.floorTiles.some(({ row, col }) => grid[row]?.[col]?.type === 'TRICKY_BUFF');
      if (hasRelic) continue;

      addEntries([
        mkLog(`🏆 Arena ${activeIdx + 1}/${NUM_ROOMS} conquistada (${pathId === 'buff' ? '⚡ Solar' : '💀 Sac'})!`, 'info'),
      ]);

      if (activeIdx < NUM_ROOMS - 1) {
        setActiveRoomIdx((prev) => ({ ...prev, [pathId]: activeIdx + 1 }));
        revealNextRoom(pathId, activeIdx + 1);
      } else {
        setCompletedRooms((prev) => new Set([...prev, pathId]));
        addEntries([mkLog(`👑 Ala ${pathId === 'buff' ? 'Solar' : 'Obsidiana'} 100% conquistada!`, 'info')]);
      }
    }
  }, [grid, monsters, gameState, addEntries, revealNextRoom]);

  // ── Boss Spawn Detector (Spawns Living Void Guardian Boss in Grand Entry Hall!) ──
  useEffect(() => {
    if (gameState !== 'PLAYING' || completedRooms.size < 2 || bossSpawnedRef.current) return;
    const buffProj = oracleChainRef.current.buff?.[NUM_ROOMS - 1]?.projectedPowerAfterRoom;
    const sacProj = oracleChainRef.current.sacrifice?.[NUM_ROOMS - 1]?.projectedPowerAfterRoom;
    const rawBase = Math.max(buffProj ?? 0, sacProj ?? 0) || calculateTheoreticalMax();
    const bossLvl = Math.max(12, Math.min(Math.round(powerRef.current * 1.15), Math.round(rawBase * 0.85)));

    setBossSpawned(true);
    soundEngine.playBossSpawn();
    const boss: LiveMonster = {
      id: 'boss-void-guardian',
      row: BOSS_SPAWN.row,
      col: BOSS_SPAWN.col,
      vx: 0,
      vz: 0,
      level: bossLvl,
      hp: 14,
      maxHp: 14,
      shielded: false,
      isBoss: true,
      roomKey: 'boss',
      bounds: { rMin: 8, rMax: 12, cMin: 1, cMax: 5 },
      shootCooldownMs: 1400,
      wanderTimerMs: 700,
      hitFlashUntil: 0,
    };
    liveMonstersRef.current = [...liveMonstersRef.current, boss];
    setMonsters([...liveMonstersRef.current]);
    spawnWorldBurst(BOSS_SPAWN.row, BOSS_SPAWN.col, '#ec4899', 22);
    addEntries([
      mkLog(`💥 O GUARDIÃO DO VAZIO despertou no Salão Principal! Lv.${formatPower(bossLvl)} — Aperte [E] para Super Tiro ou Duele!`, 'info'),
    ]);
  }, [completedRooms, gameState, addEntries, spawnWorldBurst]);

  // ── Helper: Open CombatArena 2.0 for Monster, Boss, Overdrive or Curse-Breaker ──
  const openCombatModal = useCallback(
    (opts: {
      kind: CombatState['kind'];
      targetPos: { row: number; col: number };
      monsterId?: string;
      monsterLevel: number;
      powerSnapshot: number;
      curseMultiplier?: number;
      curseLabel?: string;
    }) => {
      clearPathQueue();
      keysDownRef.current.clear();
      const isBoss = opts.kind === 'boss';
      const isImpossibleMode =
        (opts.kind === 'monster' || opts.kind === 'boss') &&
        opts.powerSnapshot < Math.floor(opts.monsterLevel / 2);
      const isDesperationMode =
        (opts.kind === 'monster' || opts.kind === 'boss') &&
        !isImpossibleMode &&
        opts.powerSnapshot < opts.monsterLevel;

      const question = generateDynamicQuestion(stageRef.current, qSessionRef.current);
      const choices = rngShuffle<ChoiceOption>(qSessionRef.current.rng, [
        { value: question.correctAnswer, isCorrect: true },
        ...question.wrongAnswers.map((v) => ({ value: v, isCorrect: false })),
      ]);

      const hexBonus = opts.kind === 'monster' || opts.kind === 'boss' ? pendingHexRef.current : 0;
      if (hexBonus > 0) setPendingHexBonus(0);

      broadcastDuelState({
        type: 'COMBAT',
        inCombat: true,
        combatEnemyLvl: opts.monsterLevel,
        power: opts.powerSnapshot,
        banner:
          opts.kind === 'boss'
            ? `👑 Enfrentando o Guardião (Lv.${formatPower(opts.monsterLevel)})!`
            : opts.kind === 'overdrive'
              ? '🔮 Carregando Escudo Imune + Super Tiro!'
              : opts.kind === 'curse'
                ? '⚡ Quebrando Maldição!'
                : `⚔️ Em combate vs Lv.${formatPower(opts.monsterLevel)}`,
      });

      setCombat({
        kind: opts.kind,
        targetPos: opts.targetPos,
        monsterId: opts.monsterId,
        monsterLevel: opts.monsterLevel,
        question,
        choices,
        powerSnapshot: opts.powerSnapshot,
        isBoss,
        isDesperationMode,
        isImpossibleMode,
        hexBonusPct: hexBonus,
        curseMultiplier: opts.curseMultiplier,
        curseLabel: opts.curseLabel,
      });
    },
    [broadcastDuelState, clearPathQueue],
  );

  // ── Kill a Living 3D Monster or Boss directly in the Arena! ────────────────
  const killLiveMonster = useCallback(
    (m: LiveMonster, viaLabel: string, isSuperShot: boolean) => {
      liveMonstersRef.current = liveMonstersRef.current.filter((x) => x.id !== m.id);
      setMonsters([...liveMonstersRef.current]);

      const wasTough = m.isBoss || m.shielded || m.level >= powerRef.current;
      const gainRate = m.isBoss ? 1.0 : wasTough ? 1.05 : isSuperShot ? 0.85 : 0.65;
      const gained = Math.max(1, Math.round(m.level * gainRate));
      const nextPower = powerRef.current + gained;
      setPlayerPower(nextPower);
      setQuiver((q) => Math.min(MAX_QUIVER, q + 2));

      let updatedGrid = gridRef.current;
      if (m.isBoss) {
        updatedGrid = setTile(updatedGrid, PORTAL_SPAWN.row, PORTAL_SPAWN.col, { type: 'PORTAL' });
        gridRef.current = updatedGrid;
        setGrid(updatedGrid);
        soundEngine.playVictoryFanfare();
      } else {
        soundEngine.playDirectKill();
      }

      spawnWorldBurst(m.row, m.col, m.isBoss ? '#ec4899' : isSuperShot ? '#fde047' : '#10b981', m.isBoss ? 24 : 16);
      spawnFloatingText(
        m.row,
        m.col,
        `+${formatPower(gained)} PODER`,
        m.isBoss ? '#f472b6' : isSuperShot ? '#fde047' : '#34d399',
        m.isBoss ? '👑 BOSS ABATIDO · PORTAL ABERTO!' : viaLabel,
      );
      ghostRecorderRef.current?.record(
        Math.round(heroPosRef.current.row),
        Math.round(heroPosRef.current.col),
        nextPower,
        m.isBoss ? 3 : 2,
      );
      broadcastDuelState({
        type: m.isBoss ? 'BOSS_KILL' : 'STATE',
        row: Math.round(heroPosRef.current.row),
        col: Math.round(heroPosRef.current.col),
        power: nextPower,
        inCombat: false,
        grid: updatedGrid,
        banner: m.isBoss ? '👑 Derrotou o Guardião na Porrada!' : `${viaLabel} (+${formatPower(gained)})!`,
      });
      addEntries([
        mkLog(
          `${viaLabel} abateu ${m.isBoss ? '👑 Boss' : `Lv.${formatPower(m.level)}`}! +${formatPower(gained)} poder.`,
          'combat',
        ),
      ]);
    },
    [addEntries, broadcastDuelState, spawnFloatingText, spawnWorldBurst],
  );

  // ── Free-Aim Top-Down FPS Bow Shot (ZERO Auto-Aim! Super Overdrive Bolts Pierce & Hurt ALL!) ──
  const fireWorldArrow = useCallback(
    (explicitAim?: { row: number; col: number }) => {
      if (combatRef.current || pendingCurseRef.current || gamePhaseRef.current !== 'playing') return;

      const now = performance.now();
      const auraOn = now < auraUntilRef.current;
      const minGap = auraOn ? 85 : SHOT_COOLDOWN_MS;
      if (now - lastShotMsRef.current < minGap) return;

      const hero = heroPosRef.current;

      if (!auraOn && quiverRef.current <= 0) {
        spawnFloatingText(hero.row, hero.col, 'ALJAVA VAZIA!', '#fde047', 'AGUARDE OU APERTE [E]');
        return;
      }

      let dRow = 0;
      let dCol = 0;
      if (explicitAim) {
        dRow = explicitAim.row - hero.row;
        dCol = explicitAim.col - hero.col;
      } else if (aimPointRef.current.active) {
        dRow = aimPointRef.current.row - hero.row;
        dCol = aimPointRef.current.col - hero.col;
      } else {
        const [fdr, fdc] = DIR_DELTA[facingDirRef.current];
        dRow = fdr;
        dCol = fdc;
      }

      let len = Math.hypot(dRow, dCol);
      if (len < 0.08) {
        const [fdr, fdc] = DIR_DELTA[facingDirRef.current];
        dRow = fdr;
        dCol = fdc;
        len = 1;
      }
      const uRow = dRow / len;
      const uCol = dCol / len;
      const speed = auraOn ? ARROW_SPEED_GOLDEN : ARROW_SPEED_NORMAL;

      lastShotMsRef.current = now;
      if (!auraOn) {
        setQuiver((q) => Math.max(0, q - 1));
      }
      soundEngine.playArrow(auraOn);

      const proj: LiveProjectile = {
        id: ++fxIdRef.current,
        row: hero.row + uRow * 0.42,
        col: hero.col + uCol * 0.42,
        vRow: uRow * speed,
        vCol: uCol * speed,
        isGolden: auraOn,
        pierceLeft: auraOn ? 3 : 1,
        hitIds: new Set<string>(),
        ttlMs: ARROW_TTL_MS,
      };
      const arr = projectilesRef.current;
      if (arr.length >= 24) arr.shift();
      arr.push(proj);
    },
    [spawnFloatingText],
  );

  // ── [Shift] Quick Arcane Dash (brief invulnerability + high-speed burst to dodge enemy bullets!) ──
  const triggerDash = useCallback(() => {
    if (combatRef.current || pendingCurseRef.current || gamePhaseRef.current !== 'playing') return;
    const now = performance.now();
    if (now < dashCooldownUntilRef.current) return;

    let dRow = 0;
    let dCol = 0;
    const keys = keysDownRef.current;
    if (keys.has('UP')) dRow -= 1;
    if (keys.has('DOWN')) dRow += 1;
    if (keys.has('LEFT')) dCol -= 1;
    if (keys.has('RIGHT')) dCol += 1;

    if (dRow === 0 && dCol === 0) {
      if (aimPointRef.current.active) {
        dRow = aimPointRef.current.row - heroPosRef.current.row;
        dCol = aimPointRef.current.col - heroPosRef.current.col;
      } else {
        [dRow, dCol] = DIR_DELTA[facingDirRef.current];
      }
    }
    const len = Math.hypot(dRow, dCol) || 1;
    dashDirRef.current = [dRow / len, dCol / len];
    dashUntilRef.current = now + DASH_DURATION_MS;
    dashCooldownUntilRef.current = now + DASH_COOLDOWN_MS;
    soundEngine.playDash();
    spawnWorldBurst(heroPosRef.current.row, heroPosRef.current.col, '#38bdf8', 8);
  }, [spawnWorldBurst]);

  // ── [Q] Mega Arcane Nova (Damages ALL enemies in 5.8-tile radius, even Stronger & Boss!) ──
  const triggerSuperNova = useCallback(() => {
    if (combatRef.current || pendingCurseRef.current || gamePhaseRef.current !== 'playing') return;
    if (novaChargesRef.current <= 0) {
      spawnFloatingText(
        heroPosRef.current.row,
        heroPosRef.current.col,
        'SEM CARGA NOVA!',
        '#fde047',
        'APERTE [E] E RESOLVA 1 CONTA!',
      );
      return;
    }

    setNovaCharges((n) => Math.max(0, n - 1));
    const hero = heroPosRef.current;
    soundEngine.playSuperNova();
    spawnSuperNovaRing(hero.row, hero.col, NOVA_RADIUS);
    spawnWorldBurst(hero.row, hero.col, '#fde047', 22);

    // Fire 8-way Golden Piercing Arrow ring!
    for (let i = 0; i < 8; i++) {
      const ang = (Math.PI * 2 * i) / 8;
      const proj: LiveProjectile = {
        id: ++fxIdRef.current,
        row: hero.row + Math.sin(ang) * 0.45,
        col: hero.col + Math.cos(ang) * 0.45,
        vRow: Math.sin(ang) * ARROW_SPEED_GOLDEN,
        vCol: Math.cos(ang) * ARROW_SPEED_GOLDEN,
        isGolden: true,
        pierceLeft: 3,
        hitIds: new Set<string>(),
        ttlMs: 650,
      };
      if (projectilesRef.current.length >= 24) projectilesRef.current.shift();
      projectilesRef.current.push(proj);
    }

    // Also blast direct 3 HP shockwave damage to EVERY enemy & Boss within NOVA_RADIUS!
    const toKill: LiveMonster[] = [];
    let damagedAny = false;
    for (const m of liveMonstersRef.current) {
      if (Math.hypot(m.row - hero.row, m.col - hero.col) <= NOVA_RADIUS) {
        m.hp -= 3;
        m.hitFlashUntil = performance.now() + 200;
        damagedAny = true;
        spawnWorldBurst(m.row, m.col, '#fde047', 10);
        if (m.hp <= 0) {
          toKill.push(m);
        } else {
          spawnFloatingText(m.row, m.col, `☄️ −3 HP (${m.hp}/${m.maxHp})`, '#fde047');
        }
      }
    }
    for (const k of toKill) {
      killLiveMonster(k, '☄️ MEGA NOVA!', true);
    }
    if (damagedAny && toKill.length === 0) {
      setMonsters([...liveMonstersRef.current]);
    }
  }, [killLiveMonster, spawnFloatingText, spawnSuperNovaRing, spawnWorldBurst]);

  // ── Voluntary Math Overdrive ([E] = 14s Invincible Shield + Super Piercing Shots + 3× Nova!) ──
  const triggerOverdriveMath = useCallback(() => {
    if (combatRef.current || pendingCurseRef.current || gamePhaseRef.current !== 'playing') return;
    openCombatModal({
      kind: 'overdrive',
      targetPos: { row: Math.round(heroPosRef.current.row), col: Math.round(heroPosRef.current.col) },
      monsterLevel: Math.max(5, Math.round(powerRef.current * 0.45)),
      powerSnapshot: powerRef.current,
    });
  }, [openCombatModal]);

  // ── Unified 60fps Action-Shooter Simulation Loop ───────────────────────────
  // Handles: Smooth Analog Hero Movement + Sliding Collision + Dash + Tile Triggers
  //          + Continuous Living Monster AI & Enemy Plasma Fireballs
  //          + Player Piercing Arrows + Bullet Invincibility Shield!
  useEffect(() => {
    if (gameState !== 'PLAYING') return;
    let rafId = 0;
    let lastTs = performance.now();
    let lastSyncedRow = Math.round(heroPosRef.current.row);
    let lastSyncedCol = Math.round(heroPosRef.current.col);
    let lastBroadcastTs = 0;

    const tick = (now: number) => {
      const dtMs = Math.min(48, Math.max(0, now - lastTs));
      lastTs = now;

      if (sceneReadyRef.current && !combatRef.current && !pendingCurseRef.current && gamePhaseRef.current === 'playing') {
        const dtSec = dtMs / 1000;
        const auraOn = now < auraUntilRef.current;
        let workingGrid = gridRef.current;
        let gridChanged = false;
        let monstersSnapshotDirty = false;
        const hero = heroPosRef.current;

        // 1. CONTINUOUS FREE ANALOG HERO MOVEMENT (Zero Grid-Hopping!)
        let moveR = 0;
        let moveC = 0;
        let spd = HERO_SPEED;

        if (now < dashUntilRef.current) {
          moveR = dashDirRef.current[0];
          moveC = dashDirRef.current[1];
          spd = DASH_SPEED;
          clearPathQueue();
        } else {
          const keys = keysDownRef.current;
          if (keys.has('UP')) moveR -= 1;
          if (keys.has('DOWN')) moveR += 1;
          if (keys.has('LEFT')) moveC -= 1;
          if (keys.has('RIGHT')) moveC += 1;

          if (moveR !== 0 || moveC !== 0) {
            clearPathQueue();
            const len = Math.hypot(moveR, moveC);
            moveR /= len;
            moveC /= len;
            if (Math.abs(moveC) >= Math.abs(moveR)) {
              facingDirRef.current = moveC > 0 ? 'RIGHT' : 'LEFT';
            } else {
              facingDirRef.current = moveR > 0 ? 'DOWN' : 'UP';
            }
          } else if (pathQueueRef.current.length > 0) {
            // Smooth analog auto-follow for Minimap / Right-Click waypoints
            const wp = pathQueueRef.current[0];
            const dr = wp.row - hero.row;
            const dc = wp.col - hero.col;
            const dist = Math.hypot(dr, dc);
            if (dist < 0.14) {
              pathQueueRef.current.shift();
            } else {
              moveR = dr / dist;
              moveC = dc / dist;
            }
          }
        }

        if (moveR !== 0 || moveC !== 0) {
          const nextC = hero.col + moveC * spd * dtSec;
          if (isWalkablePoint(workingGrid, hero.row, nextC, HERO_RADIUS)) {
            hero.col = nextC;
          }
          const nextR = hero.row + moveR * spd * dtSec;
          if (isWalkablePoint(workingGrid, nextR, hero.col, HERO_RADIUS)) {
            hero.row = nextR;
          }
        }

        // Sync rounded tile pos to React HUD / Minimap / Rival Split-Screen only when changed
        const rRound = Math.round(hero.row);
        const cRound = Math.round(hero.col);
        if (rRound !== lastSyncedRow || cRound !== lastSyncedCol) {
          lastSyncedRow = rRound;
          lastSyncedCol = cRound;
          setPlayerPos({ row: rRound, col: cRound });
          ghostRecorderRef.current?.record(rRound, cRound, powerRef.current, 0);
          if (now - lastBroadcastTs > 120) {
            lastBroadcastTs = now;
            broadcastDuelState({ type: 'STATE', row: rRound, col: cRound, power: powerRef.current, inCombat: false });
          }
        }

        // 2. CONTINUOUS TILE INTERACTIONS (Relics, Wide 3-Tile Twin Wing Gates, Victory Portal)
        const standingTile = workingGrid[rRound]?.[cRound];
        if (standingTile?.type === 'PORTAL' && Math.hypot(hero.row - rRound, hero.col - cRound) <= 0.72) {
          clearPathQueue();
          keysDownRef.current.clear();
          soundEngine.playVictoryFanfare();
          soundEngine.setMusicIntensity('menu');
          ghostRecorderRef.current?.record(rRound, cRound, powerRef.current, 4);
          void transportRef.current?.send({
            type: 'VICTORY',
            row: rRound,
            col: cRound,
            power: powerRef.current,
            mathCorrect: mathCorrectRef.current,
            mathTotal: mathTotalRef.current,
            durationMs: Math.round(now - runStartPerfMs),
          });
          setGamePhase('victory');
          rafId = requestAnimationFrame(tick);
          return;
        }

        // Magnetic Relic Crystal pickup (smooth 0.72-tile radius around hero!)
        relicScan: for (let rr = Math.max(0, rRound - 1); rr <= Math.min(GRID_ROWS - 1, rRound + 1); rr++) {
          for (let cc = Math.max(0, cRound - 1); cc <= Math.min(GRID_COLS - 1, cRound + 1); cc++) {
            const rt = workingGrid[rr][cc];
            if (rt.type !== 'TRICKY_BUFF') continue;
            if (Math.hypot(hero.row - rr, hero.col - cc) > 0.72) continue;

            const mult = rt.multiplier ?? 1;
            if (mult < 1) {
              clearPathQueue();
              keysDownRef.current.clear();
              setPendingCurse({
                row: rr,
                col: cc,
                multiplier: mult,
                label: rt.multiplierLabel ?? `×${mult}`,
              });
              soundEngine.playHexWarning();
              rafId = requestAnimationFrame(tick);
              return;
            }
            const nextPower = Math.max(1, Math.round(powerRef.current * mult));
            setPlayerPower(nextPower);
            powerRef.current = nextPower;
            soundEngine.playBuff(true);
            spawnWorldBurst(rr, cc, '#fde047', 14);
            spawnFloatingText(rr, cc, `${rt.multiplierLabel} → ${formatPower(nextPower)}`, '#fde047', '⚡ RELÍQUIA!');
            addEntries([mkLog(`💎 Relíquia ${rt.multiplierLabel} → ${formatPower(nextPower)} poder!`, 'info')]);
            workingGrid = setTile(workingGrid, rr, cc, { type: 'EMPTY' });
            gridChanged = true;
            void transportRef.current?.send({ type: 'RELIC', relicKey: `${rr},${cc}`, row: rr, col: cc, power: nextPower });
            break relicScan;
          }
        }

        // Wide 3-Tile Twin Grand Wing Gate Archways (walking anywhere across row 7 or 13 cols 3..5 bursts open the Grand Arena!)
        for (const pid of ['buff', 'sacrifice'] as PathId[]) {
          const gp = pid === 'buff' ? { row: 7, col: 4 } : { row: 13, col: 4 };
          const gateTile = workingGrid[gp.row]?.[gp.col];
          if (
            gateTile?.type === 'MAJOR_CHOICE' &&
            !gateTile.activated &&
            Math.abs(hero.row - gp.row) <= 1.35 &&
            Math.abs(hero.col - gp.col) <= 1.85
          ) {
            const pathId = gateTile.pathId!;
            const mcMult = gateTile.multiplier ?? 1;
            const nextPower = Math.max(2, Math.round(powerRef.current * mcMult));
            setPlayerPower(nextPower);
            powerRef.current = nextPower;
            soundEngine.playBuff(mcMult >= 1);
            soundEngine.playRoomReveal();
            spawnFloatingText(
              gp.row,
              gp.col,
              `${gateTile.multiplierLabel ?? ''} → ${formatPower(nextPower)}`,
              pathId === 'buff' ? '#38bdf8' : '#fb7185',
              pathId === 'buff' ? '⚡ ALA SOLAR ABERTA!' : '💀 ALA SACRIFÍCIO ABERTA!',
            );

            const oracle0 = runOracle(nextPower, pathId);
            const room0 = mapDataRef.current.rooms[pathId][0];
            const roomKey = `${pathId}-0`;
            for (const { row: ar, col: ac } of room0.accessTiles) workingGrid = setTile(workingGrid, ar, ac, { type: 'EMPTY' });
            for (const ft of room0.floorTiles) workingGrid = setTile(workingGrid, ft.row, ft.col, { type: 'EMPTY' });
            workingGrid = setTile(workingGrid, room0.buffPosition.row, room0.buffPosition.col, {
              type: 'TRICKY_BUFF',
              multiplier: oracle0.revealedBuffMultiplier,
              multiplierLabel: oracle0.revealedBuffLabel,
              animationType: oracle0.revealedBuffMultiplier < oracle0.baseBuffMultiplier ? 'punish' : 'reward',
            });
            workingGrid = setTile(workingGrid, gp.row, gp.col, { ...gateTile, activated: true });
            gridChanged = true;

            const wave0: LiveMonster[] = [];
            for (let i = 0; i < 3; i++) {
              const p = room0.monsterPositions[i];
              const maxHp = i === 0 ? 3 : i === 1 ? 4 : 5;
              wave0.push({
                id: `${roomKey}-m${i}`,
                row: p.row,
                col: p.col,
                vx: 0,
                vz: 0,
                level: oracle0.monsterLevels[i],
                hp: maxHp,
                maxHp,
                shielded: i === 2,
                isBoss: false,
                roomKey,
                bounds: room0.bounds,
                shootCooldownMs: 1350 + i * 500,
                wanderTimerMs: 500 + i * 300,
                hitFlashUntil: 0,
              });
            }
            liveMonstersRef.current = [...liveMonstersRef.current, ...wave0];
            monstersSnapshotDirty = true;

            setActiveRoomIdx((prev) => ({ ...prev, [pathId]: 0 }));
            setOracleChain((prev) => ({ ...prev, [pathId]: [oracle0] }));
            addEntries([
              mkLog(`🔓 ${gateTile.label} aberta! Grande Arena 1/3 liberada!`, 'info'),
              ...oracle0.logLines.map((l) => mkLog(l, 'oracle')),
            ]);
            spawnWorldBurst(gp.row, gp.col, pathId === 'buff' ? '#38bdf8' : '#fb7185', 18);
            broadcastDuelState({
              type: 'STATE',
              row: rRound,
              col: cRound,
              power: nextPower,
              grid: workingGrid,
              banner: `🔓 Abriu ${pathId === 'buff' ? 'Ala Solar' : 'Ala Sacrifício'}!`,
            });
          }
        }

        // 3. CONTINUOUS LIVING MONSTER AI + ENEMY PLASMA SHOTS!
        let touchDuelMonster: LiveMonster | null = null;
        let stompKillMonster: LiveMonster | null = null;

        for (const m of liveMonstersRef.current) {
          const drHero = hero.row - m.row;
          const dcHero = hero.col - m.col;
          const distHero = Math.hypot(drHero, dcHero);

          // Smooth continuous movement within courtyard bounds
          m.wanderTimerMs -= dtMs;
          if (m.wanderTimerMs <= 0) {
            m.wanderTimerMs = 850 + Math.random() * 950;
            const aggressive = m.isBoss || m.shielded || m.level >= powerRef.current;
            if (distHero < 12 && distHero > 0.4) {
              const ux = drHero / distHero;
              const uz = dcHero / distHero;
              const strafeSign = Math.random() > 0.5 ? 1 : -1;
              if (aggressive && distHero > 2.2) {
                // Chase + slight strafe
                m.vx = ux * 0.78 + -uz * 0.45 * strafeSign;
                m.vz = uz * 0.78 + ux * 0.45 * strafeSign;
              } else if (!aggressive && distHero < 3.6) {
                // Kite / retreat while firing
                m.vx = -ux * 0.72 + -uz * 0.5 * strafeSign;
                m.vz = -uz * 0.72 + ux * 0.5 * strafeSign;
              } else {
                // Strafe sideways around hero!
                m.vx = -uz * strafeSign;
                m.vz = ux * strafeSign;
              }
            } else {
              const ang = Math.random() * Math.PI * 2;
              m.vx = Math.sin(ang);
              m.vz = Math.cos(ang);
            }
            const vLen = Math.hypot(m.vx, m.vz) || 1;
            m.vx /= vLen;
            m.vz /= vLen;
          }

          const mSpd = m.isBoss ? 2.15 : m.shielded || m.level >= powerRef.current ? 1.85 : 1.55;
          const nextMC = m.col + m.vz * mSpd * dtSec;
          if (
            nextMC >= m.bounds.cMin + 0.25 &&
            nextMC <= m.bounds.cMax - 0.25 &&
            isWalkablePoint(workingGrid, m.row, nextMC, MONSTER_RADIUS)
          ) {
            m.col = nextMC;
          } else {
            m.vz = -m.vz;
          }
          const nextMR = m.row + m.vx * mSpd * dtSec;
          if (
            nextMR >= m.bounds.rMin + 0.25 &&
            nextMR <= m.bounds.rMax - 0.25 &&
            isWalkablePoint(workingGrid, nextMR, m.col, MONSTER_RADIUS)
          ) {
            m.row = nextMR;
          } else {
            m.vx = -m.vx;
          }

          // Enemy Shooting Back!
          m.shootCooldownMs -= dtMs;
          if (m.shootCooldownMs <= 0 && distHero <= 11.5 && distHero > 0.7) {
            const strong = m.isBoss || m.shielded || m.level >= powerRef.current;
            m.shootCooldownMs = m.isBoss
              ? 1450
              : strong
                ? 1750 + Math.random() * 500
                : 2300 + Math.random() * 700;
            const baseAng = Math.atan2(drHero, dcHero);
            const orbSpeed = m.isBoss ? 7.4 : strong ? 6.8 : 5.6;
            const dmg = m.isBoss
              ? Math.max(2, Math.round(powerRef.current * 0.14))
              : strong
                ? Math.max(1, Math.round(powerRef.current * 0.11))
                : Math.max(1, Math.round(powerRef.current * 0.08));
            const spread = m.isBoss ? [-0.36, -0.18, 0, 0.18, 0.36] : strong ? [-0.14, 0.14] : [0];
            const orbColor = m.isBoss ? '#ec4899' : m.shielded ? '#fbbf24' : strong ? '#f97316' : '#c084fc';

            for (const off of spread) {
              const ang = baseAng + off;
              const orb: EnemyProjectile = {
                id: ++fxIdRef.current,
                row: m.row + Math.sin(ang) * 0.45,
                col: m.col + Math.cos(ang) * 0.45,
                vRow: Math.sin(ang) * orbSpeed,
                vCol: Math.cos(ang) * orbSpeed,
                damage: dmg,
                color: orbColor,
                radius: m.isBoss ? 0.32 : 0.25,
                ttlMs: 2400,
              };
              if (enemyProjectilesRef.current.length >= 40) enemyProjectilesRef.current.shift();
              enemyProjectilesRef.current.push(orb);
            }
            soundEngine.playEnemyShot();
          }

          // Contact check with hero
          if (distHero <= (m.isBoss ? 0.85 : 0.62)) {
            if (!m.isBoss && powerRef.current > m.level && !m.shielded) {
              stompKillMonster = m;
            } else if (!auraOn && now >= combatTouchCooldownUntilRef.current && !touchDuelMonster) {
              touchDuelMonster = m;
            }
          }
        }

        // 4. ENEMY PROJECTILES MOVEMENT & HERO DAMAGE / MATH OVERDRIVE IMMUNITY SHIELD!
        if (enemyProjectilesRef.current.length > 0) {
          const nextEnemyOrbs: EnemyProjectile[] = [];
          for (const orb of enemyProjectilesRef.current) {
            orb.ttlMs -= dtMs;
            if (orb.ttlMs <= 0) continue;
            orb.row += orb.vRow * dtSec;
            orb.col += orb.vCol * dtSec;

            const ogr = Math.round(orb.row);
            const ogc = Math.round(orb.col);
            if (ogr < 0 || ogr >= GRID_ROWS || ogc < 0 || ogc >= GRID_COLS) continue;
            const oCell = workingGrid[ogr][ogc];
            if (
              (oCell.type === 'WALL' || oCell.type === 'FOG') &&
              Math.abs(orb.row - ogr) < 0.44 &&
              Math.abs(orb.col - ogc) < 0.44
            ) {
              spawnWorldBurst(orb.row, orb.col, orb.color, 4);
              continue;
            }

            if (Math.hypot(orb.row - hero.row, orb.col - hero.col) <= orb.radius + HERO_RADIUS) {
              const isImmuneNow = auraOn || now < dashUntilRef.current || now < heroInvulnUntilRef.current;
              if (isImmuneNow) {
                soundEngine.playShieldAbsorb();
                spawnWorldBurst(orb.row, orb.col, '#fde047', 6);
                if (auraOn && now - lastShieldMsgMsRef.current > 900) {
                  lastShieldMsgMsRef.current = now;
                  spawnFloatingText(hero.row, hero.col, '🛡️ IMUNE!', '#fde047');
                }
              } else {
                const nextPower = powerRef.current - orb.damage;
                heroInvulnUntilRef.current = now + 750;
                heroDamagedUntilRef.current = now + 260;
                setDamageVignette(true);
                registerTimeout(() => setDamageVignette(false), 240);
                soundEngine.playHeroHit();
                spawnWorldBurst(hero.row, hero.col, '#ef4444', 10);
                spawnFloatingText(hero.row, hero.col, `−${orb.damage} PODER`, '#f87171', 'USE [E] P/ ESCUDO IMUNE');

                if (nextPower <= 0) {
                  powerRef.current = 0;
                  setPlayerPower(0);
                  soundEngine.setMusicIntensity('menu');
                  setGamePhase('gameover');
                  setGameOverReason('Você caiu sob o fogo inimigo! Dica: aperte [E] para ativar Escudo Imune + Super Tiro!');
                  void transportRef.current?.send({
                    type: 'GAMEOVER',
                    power: 0,
                    mathCorrect: mathCorrectRef.current,
                    mathTotal: mathTotalRef.current,
                    durationMs: Math.round(now - runStartPerfMs),
                  });
                  rafId = requestAnimationFrame(tick);
                  return;
                } else {
                  powerRef.current = nextPower;
                  setPlayerPower(nextPower);
                }
              }
              continue;
            }

            nextEnemyOrbs.push(orb);
          }
          enemyProjectilesRef.current = nextEnemyOrbs;
        }

        // 5. PLAYER ARROWS COLLISION (Normal Arrows vs 🌟 Super Overdrive Piercing Bolts!)
        if (projectilesRef.current.length > 0) {
          const subSteps = 2;
          const subDt = dtSec / subSteps;
          const survivors: LiveProjectile[] = [];
          const killedIds = new Set<string>();

          for (const p of projectilesRef.current) {
            p.ttlMs -= dtMs;
            if (p.ttlMs <= 0) continue;

            let destroyed = false;
            for (let s = 0; s < subSteps && !destroyed; s++) {
              p.row += p.vRow * subDt;
              p.col += p.vCol * subDt;

              const gr = Math.round(p.row);
              const gc = Math.round(p.col);
              if (gr < 0 || gr >= GRID_ROWS || gc < 0 || gc >= GRID_COLS) {
                destroyed = true;
                break;
              }

              const cell = workingGrid[gr][gc];
              if (
                (cell.type === 'WALL' || cell.type === 'FOG') &&
                Math.abs(p.row - gr) < 0.42 &&
                Math.abs(p.col - gc) < 0.42
              ) {
                destroyed = true;
                soundEngine.playWallThud();
                spawnWorldBurst(p.row, p.col, '#94a3b8', 5);
                break;
              }

              for (const m of liveMonstersRef.current) {
                if (killedIds.has(m.id) || p.hitIds?.has(m.id)) continue;
                const hitRad = m.isBoss ? 0.95 : 0.65;
                if (Math.hypot(p.row - m.row, p.col - m.col) > hitRad) continue;

                const isStronger = m.level >= powerRef.current;
                const immuneToNormal = m.isBoss || isStronger || m.shielded;

                if (immuneToNormal && !p.isGolden) {
                  // STRICT RULE: Normal arrows bounce off Stronger enemies, Shielded Guardians, & Boss!
                  // Solve [E] Math Overdrive to charge Golden Super Piercing Bolts that damage EVERYONE!
                  destroyed = true;
                  soundEngine.playShieldRicochet();
                  spawnWorldBurst(m.row, m.col, isStronger ? '#fb7185' : '#fde047', 9);
                  spawnFloatingText(
                    m.row,
                    m.col,
                    m.isBoss ? '👑 IMUNE!' : isStronger ? `🛡️ IMUNE (Lv.${formatPower(m.level)})` : '🛡️ ESCUDO!',
                    isStronger ? '#fda4af' : '#fde047',
                    'APERTE [E] P/ SUPER TIRO!',
                  );
                  break;
                }

                // Damageable! (Either weak unshielded monster OR 🌟 Super Overdrive Golden Piercing Bolt!)
                p.hitIds?.add(m.id);
                const dmg = p.isGolden ? 2 : powerRef.current >= m.level * 2.5 ? 2 : 1;
                m.hp -= dmg;
                m.hitFlashUntil = now + 150;

                if (m.hp <= 0) {
                  killedIds.add(m.id);
                  killLiveMonster(m, p.isGolden ? '🌟 SUPER TIRO!' : '🏹 ABATE 3D!', p.isGolden);
                  workingGrid = gridRef.current; // in case boss spawned portal
                  monstersSnapshotDirty = false;
                } else {
                  monstersSnapshotDirty = true;
                  soundEngine.playMonsterHit();
                  spawnWorldBurst(m.row, m.col, p.isGolden ? '#fde047' : '#34d399', 7);
                  spawnFloatingText(
                    m.row,
                    m.col,
                    `${p.isGolden ? '⚡ ' : ''}−${dmg} HP (${m.hp}/${m.maxHp})`,
                    p.isGolden ? '#fde047' : '#6ee7b7',
                  );
                }

                p.pierceLeft -= 1;
                if (p.pierceLeft <= 0) {
                  destroyed = true;
                  break;
                }
              }
            }

            if (!destroyed) survivors.push(p);
          }

          projectilesRef.current = survivors;
        }

        // Apply any contact kills or voluntary touch duels
        if (stompKillMonster && liveMonstersRef.current.some((x) => x.id === stompKillMonster!.id)) {
          killLiveMonster(stompKillMonster, '⚔️ ATROPELOU!', auraOn);
          monstersSnapshotDirty = false;
        } else if (touchDuelMonster && liveMonstersRef.current.some((x) => x.id === touchDuelMonster!.id)) {
          combatTouchCooldownUntilRef.current = now + 1600;
          openCombatModal({
            kind: touchDuelMonster.isBoss ? 'boss' : 'monster',
            targetPos: { row: Math.round(touchDuelMonster.row), col: Math.round(touchDuelMonster.col) },
            monsterId: touchDuelMonster.id,
            monsterLevel: touchDuelMonster.level,
            powerSnapshot: powerRef.current,
          });
        }

        if (gridChanged) {
          gridRef.current = workingGrid;
          setGrid(workingGrid);
        }
        if (monstersSnapshotDirty) {
          setMonsters([...liveMonstersRef.current]);
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    addEntries,
    broadcastDuelState,
    clearPathQueue,
    gameState,
    killLiveMonster,
    openCombatModal,
    registerTimeout,
    runStartPerfMs,
    spawnFloatingText,
    spawnWorldBurst,
  ]);

  // ── Right-Click / Minimap Smooth Auto-Walk (Left-Click is 100% Free-Aim Shooting!) ──
  const handleTileClick = useCallback(
    (row: number, col: number) => {
      if (combatRef.current || pendingCurseRef.current || gamePhaseRef.current !== 'playing') return;
      const startTile = { row: Math.round(heroPosRef.current.row), col: Math.round(heroPosRef.current.col) };
      const path = findGridPath(gridRef.current, startTile, { row, col });
      if (path.length === 0) return;
      clearPathQueue();
      pathQueueRef.current = path;
    },
    [clearPathQueue],
  );

  // ── Continuous Held-Key WASD / Arrows + [Shift] Dash + [Space] Shoot + [E] Overdrive + [Q] Nova + [F] Fullscreen ──
  useEffect(() => {
    if (gameState !== 'PLAYING') return;
    const isTypingTarget = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      if (!el) return false;
      const tag = el.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
    };
    const isScrollKey = (e: KeyboardEvent) =>
      e.code === 'Space' ||
      e.key === ' ' ||
      e.key === 'ArrowUp' ||
      e.key === 'ArrowDown' ||
      e.key === 'ArrowLeft' ||
      e.key === 'ArrowRight' ||
      e.key === 'PageUp' ||
      e.key === 'PageDown';

    const mapDir = (key: string): Direction | null => {
      switch (key) {
        case 'ArrowUp': case 'w': case 'W': return 'UP';
        case 'ArrowDown': case 's': case 'S': return 'DOWN';
        case 'ArrowLeft': case 'a': case 'A': return 'LEFT';
        case 'ArrowRight': case 'd': case 'D': return 'RIGHT';
        default: return null;
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if (isScrollKey(e)) e.preventDefault();

      if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        toggleFullscreen();
        return;
      }

      if (combatRef.current || pendingCurseRef.current || gamePhaseRef.current !== 'playing') return;

      if (e.code === 'Space' || e.key === ' ') {
        if (document.activeElement instanceof HTMLButtonElement) {
          document.activeElement.blur();
        }
        fireWorldArrow();
        return;
      }
      if (e.key === 'e' || e.key === 'E') {
        e.preventDefault();
        triggerOverdriveMath();
        return;
      }
      if (e.key === 'q' || e.key === 'Q') {
        e.preventDefault();
        triggerSuperNova();
        return;
      }
      if (e.key === 'Shift') {
        e.preventDefault();
        triggerDash();
        return;
      }
      const dir = mapDir(e.key);
      if (dir) {
        e.preventDefault();
        keysDownRef.current.add(dir);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if (e.code === 'Space' || e.key === ' ') e.preventDefault();
      const dir = mapDir(e.key);
      if (dir) keysDownRef.current.delete(dir);
    };

    const onBlur = () => keysDownRef.current.clear();

    window.addEventListener('keydown', onKeyDown, { capture: true });
    window.addEventListener('keyup', onKeyUp, { capture: true });
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown, { capture: true });
      window.removeEventListener('keyup', onKeyUp, { capture: true });
      window.removeEventListener('blur', onBlur);
    };
  }, [gameState, fireWorldArrow, triggerDash, triggerOverdriveMath, triggerSuperNova, toggleFullscreen]);

  // ── Combat Result Handler ──────────────────────────────────────────────────
  const handleCombatResult = useCallback(
    (correct: boolean, survivedPower: number, speedBonusPct: number = 0) => {
      const c = combatRef.current;
      if (!c) return;
      setCombat(null);

      mathTotalRef.current += 1;
      if (correct) mathCorrectRef.current += 1;

      const streakBonusPct = Math.min(50, streakRef.current * 10);
      const totalBonusMult = 1 + (streakBonusPct + speedBonusPct) / 100;

      const nextStreak = correct ? streakRef.current + 1 : 0;
      setStreak(nextStreak);
      if (nextStreak > 0) setBestStreak((prev) => Math.max(prev, nextStreak));

      const kbEntry: KnowledgeEntry = {
        expression: c.question.expression,
        lensTitle: c.question.lensTitle,
        hint: c.question.hint,
        text: [c.question.hint ? `💡 ${c.question.hint}` : '', c.question.explanation].filter(Boolean).join('\n\n'),
        methods: c.question.methods,
        realLifeTip: c.question.realLifeTip,
        isCorrect: correct,
      };
      setLastExplanation(kbEntry);

      // In 1v1 Duel: fast correct kills cast a Math Hex on your rival!
      if (correct && speedBonusPct >= 20 && transportRef.current) {
        void transportRef.current.send({ type: 'HEX', hexBonusPct: 30, power: survivedPower });
        addEntries([mkLog('⚡ Super-Resposta (< 5s)! Você lançou um Selo Hex no rival!', 'duel')]);
      }

      // Special Case 1: Voluntary Math Overdrive (14s Bullet Invincibility + Super Piercing Shots + 3× Mega Nova!)
      if (c.kind === 'overdrive') {
        combatTouchCooldownUntilRef.current = performance.now() + 1400;
        if (correct) {
          const boost = Math.max(2, Math.round(survivedPower * 0.15));
          const nextPower = survivedPower + boost;
          setPlayerPower(nextPower);
          powerRef.current = nextPower;
          setQuiver(MAX_QUIVER);
          activateGoldenAura(AURA_DURATION_MS);
          spawnWorldBurst(heroPosRef.current.row, heroPosRef.current.col, '#fde047', 20);
          spawnFloatingText(
            heroPosRef.current.row,
            heroPosRef.current.col,
            `🛡️ IMUNE 14s · SUPER TIRO!`,
            '#fde047',
            `+${formatPower(boost)} PODER · 3× NOVA [Q]!`,
          );
          broadcastDuelState({ type: 'STATE', power: nextPower, streak: nextStreak, inCombat: false, banner: '🛡️ Ativou Escudo Imune + Super Tiro!' });
          addEntries([mkLog(`🌟 SUPER CONTA! 14s Imune a tiros + Super Tiro que fura TODOS os monstros + 3× Nova [Q]!`, 'combat', kbEntry)]);
        } else {
          setQuiver((q) => Math.max(q, 4));
          heroInvulnUntilRef.current = performance.now() + 2000;
          broadcastDuelState({ type: 'STATE', inCombat: false });
          addEntries([mkLog('⚠️ Sobrecarga falhou — recuperou 4 flechas e 2s de respiro. Tente de novo!', 'combat', kbEntry)]);
        }
        return;
      }

      // Special Case 2: Curse-Breaker (turn ×¼ curse into ×1.25 blessing!)
      if (c.kind === 'curse') {
        const clearedGrid = setTile(gridRef.current, c.targetPos.row, c.targetPos.col, { type: 'EMPTY' });
        setGrid(clearedGrid);
        if (correct) {
          const blessedPower = Math.max(2, Math.round(survivedPower * 1.25));
          setPlayerPower(blessedPower);
          setQuiver(MAX_QUIVER);
          activateGoldenAura(10_000);
          spawnWorldBurst(c.targetPos.row, c.targetPos.col, '#34d399', 18);
          spawnFloatingText(c.targetPos.row, c.targetPos.col, `×1.25 → ${formatPower(blessedPower)}`, '#34d399', '✨ MALDIÇÃO QUEBRADA!');
          broadcastDuelState({ type: 'STATE', power: blessedPower, streak: nextStreak, inCombat: false, grid: clearedGrid, banner: '✨ Quebrou a Maldição!' });
          addEntries([mkLog(`✨ Contra-Maldição! ${c.curseLabel} virou bênção ×1.25 (${formatPower(blessedPower)}) + Aura Dourada!`, 'combat', kbEntry)]);
        } else {
          const cursedPower = Math.max(1, Math.round(survivedPower * (c.curseMultiplier ?? 0.5)));
          setPlayerPower(cursedPower);
          spawnFloatingText(c.targetPos.row, c.targetPos.col, `${c.curseLabel} → ${formatPower(cursedPower)}`, '#fb7185', '⚠️ MALDIÇÃO APLICADA');
          broadcastDuelState({ type: 'STATE', power: cursedPower, inCombat: false, grid: clearedGrid });
          addEntries([mkLog(`⚠️ Maldição ${c.curseLabel} aplicada → ${formatPower(cursedPower)} poder.`, 'combat', kbEntry)]);
        }
        return;
      }

      const highRisk = c.isDesperationMode || c.isImpossibleMode;

      const finalizeVictoryTile = (newPower: number, gained: number, msg: string, isBossKill: boolean) => {
        const targetMonster = c.monsterId
          ? liveMonstersRef.current.find((m) => m.id === c.monsterId)
          : undefined;
        const wasShielded = Boolean(targetMonster?.shielded);
        if (c.monsterId) {
          liveMonstersRef.current = liveMonstersRef.current.filter((m) => m.id !== c.monsterId);
          setMonsters([...liveMonstersRef.current]);
        }
        let updatedGrid = gridRef.current;
        if (isBossKill) {
          updatedGrid = setTile(updatedGrid, PORTAL_SPAWN.row, PORTAL_SPAWN.col, { type: 'PORTAL' });
          gridRef.current = updatedGrid;
          setGrid(updatedGrid);
        }
        combatTouchCooldownUntilRef.current = performance.now() + 1400;
        powerRef.current = newPower;
        setPlayerPower(newPower);
        if (correct) {
          setQuiver(MAX_QUIVER);
          if (wasShielded || isBossKill) {
            activateGoldenAura(AURA_DURATION_MS);
          }
        }
        spawnWorldBurst(c.targetPos.row, c.targetPos.col, isBossKill ? '#ec4899' : '#fde047', 18);
        ghostRecorderRef.current?.record(Math.round(heroPosRef.current.row), Math.round(heroPosRef.current.col), newPower, isBossKill ? 3 : 2);
        broadcastDuelState({
          type: isBossKill ? 'BOSS_KILL' : 'STATE',
          row: Math.round(heroPosRef.current.row),
          col: Math.round(heroPosRef.current.col),
          power: newPower,
          streak: nextStreak,
          inCombat: false,
          grid: updatedGrid,
          banner: isBossKill
            ? '👑 Derrotou o Guardião! Portal Aberto!'
            : gained >= 0
              ? `⚡ +${formatPower(gained)} poder (🔥×${nextStreak})`
              : `💥 Sofreu ${formatPower(gained)}`,
        });
        spawnFloatingText(
          c.targetPos.row,
          c.targetPos.col,
          gained >= 0 ? `+${formatPower(gained)} PODER` : `${formatPower(gained)}`,
          isBossKill ? '#c084fc' : gained >= 0 ? '#4ade80' : '#f87171',
          isBossKill ? '🌀 PORTAL ABERTO!' : wasShielded && correct ? '🛡️ ESCUDO QUEBRADO + IMUNE!' : nextStreak >= 2 ? `🔥 STREAK ×${nextStreak}` : undefined,
        );
        addEntries([mkLog(msg, 'combat', kbEntry)]);
      };

      const triggerGameOver = (reason: string) => {
        soundEngine.setMusicIntensity('menu');
        setGamePhase('gameover');
        setGameOverReason(reason);
        void transportRef.current?.send({
          type: 'GAMEOVER',
          power: survivedPower,
          mathCorrect: mathCorrectRef.current,
          mathTotal: mathTotalRef.current,
          durationMs: Math.round(performance.now() - runStartPerfMs),
        });
      };

      if (highRisk) {
        if (correct) {
          const absorbed = Math.max(1, Math.round(c.monsterLevel * 0.55 * totalBonusMult));
          finalizeVictoryTile(
            survivedPower + absorbed,
            absorbed,
            `🔥 Superação Heroica! +${formatPower(absorbed)} poder + Aljava ${MAX_QUIVER}/${MAX_QUIVER}.`,
            c.isBoss,
          );
        } else {
          triggerGameOver(
            `Falhou no Modo Desespero (${c.question.expression} = ${c.question.answerLabels?.[c.question.correctAnswer] ?? c.question.correctAnswer}).`,
          );
        }
        return;
      }

      if (c.isBoss) {
        if (correct) {
          const gained = Math.round(c.monsterLevel * totalBonusMult);
          finalizeVictoryTile(
            survivedPower + gained,
            gained,
            `👑 Guardião derrotado! +${formatPower(gained)} poder. Entre no Portal em (7,1)!`,
            true,
          );
        } else {
          triggerGameOver(
            `Falhou contra o Guardião (${c.question.expression} = ${c.question.answerLabels?.[c.question.correctAnswer] ?? c.question.correctAnswer}).`,
          );
        }
        return;
      }

      const targetMonster = c.monsterId
        ? liveMonstersRef.current.find((m) => m.id === c.monsterId)
        : undefined;
      const shieldedMult = targetMonster?.shielded ? 1.2 : 1.0;
      const delta = correct
        ? Math.round(c.monsterLevel * shieldedMult * totalBonusMult)
        : -Math.round(c.monsterLevel * 0.5);
      const newPower = survivedPower + delta;
      if (newPower <= 0) {
        triggerGameOver(
          `Seu poder chegou a zero (${c.question.expression} = ${c.question.answerLabels?.[c.question.correctAnswer] ?? c.question.correctAnswer}).`,
        );
        return;
      }

      finalizeVictoryTile(
        newPower,
        delta,
        correct
          ? `✅ ${c.question.expression} → +${formatPower(delta)} poder + Aljava ${MAX_QUIVER}/${MAX_QUIVER} (🔥×${nextStreak})`
          : `❌ ${c.question.expression} → ${formatPower(delta)} poder`,
        false,
      );
    },
    [activateGoldenAura, addEntries, broadcastDuelState, runStartPerfMs, spawnFloatingText, spawnWorldBurst],
  );

  // ── Trigger Instant 1v1 Rematch on the Same Room ───────────────────────────
  const handleTriggerRematch = useCallback(() => {
    const nextSeed = `rematch-${Date.now().toString(36)}`;
    void transportRef.current?.send({ type: 'REMATCH', rematchSeed: nextSeed });
    setRivalScreen((prev) => ({
      ...makeInitialRivalState(prev.nickname, prev.connected),
      banner: '⚔️ Revanche iniciada!',
    }));
    void launchCitadelRun({
      mode: 'duel',
      seed: nextSeed,
      label: duelSession ? `Revanche · ${duelSession.shortCode}` : 'Revanche 1v1',
      keepDuelTransport: true,
    });
  }, [duelSession, launchCitadelRun]);

  // ── Advance to Next Stage (New Game+ with Next PBR Biome!) ─────────────────
  const advanceLevel = useCallback(() => {
    clearAllTimers();
    const nextStage = stageRef.current + 1;
    const rng = arcadeMode === 'classic' ? Math.random : createSeededRng(`${activeSeed}::map::${nextStage}`);
    const newMap = generateRandomMap(rng, customMapOptsRef.current);
    setCurrentStage(nextStage);
    setMapData(newMap);
    setGrid(newMap.grid);
    setPlayerPos(PLAYER_START);
    heroPosRef.current = { row: PLAYER_START.row, col: PLAYER_START.col };
    liveMonstersRef.current = [];
    setMonsters([]);
    setCombat(null);
    setPendingCurse(null);
    projectilesRef.current = [];
    enemyProjectilesRef.current = [];
    setQuiver(MAX_QUIVER);
    setNovaCharges(0);
    setCompletedRooms(new Set());
    setActiveRoomIdx({});
    setOracleChain({});
    setGamePhase('playing');
    setBossSpawned(false);
    setGameOverReason('');
    setScoreSavedMsg(null);
    soundEngine.playRoomReveal();
    soundEngine.setMusicIntensity('explore');
    const nextBiome = getBiomeForStage(nextStage, forcedBiome);
    addEntries([
      mkLog(`🆕 Nível ${nextStage} — ${nextBiome.name}! Poder herdado: ${formatPower(powerRef.current)}`, 'info'),
    ]);
  }, [activeSeed, addEntries, arcadeMode, clearAllTimers, forcedBiome]);

  // ── Save Score to LocalStorage + SQLite / Turso Cloud + Chrono-Ghost ───────
  const handleSaveScore = async () => {
    if (savingScore) return;
    setSavingScore(true);
    const nick = playerNameInput.trim() || loadLocalPassport()?.nickname || 'Arqueiro';
    const durationMs = Math.max(1000, Math.round(performance.now() - runStartPerfMs));

    // Always preserve legacy localStorage leaderboard
    saveHighScore({
      name: nick,
      power: playerPower,
      stage: currentStage,
      date: new Date().toLocaleDateString('pt-BR'),
    });

    const theoretical = Math.max(1, calculateTheoreticalMax(10));
    const oracleEfficiency = Math.min(1.25, Number((playerPower / theoretical).toFixed(2)));
    const ghostTimeline =
      arcadeMode === 'daily' || arcadeMode === 'raid'
        ? ghostRecorderRef.current?.exportTimeline()
        : undefined;

    const res = await submitArcadeScore('logic-ascension', {
      runId: runIdRef.current,
      mode: arcadeMode,
      seed: activeSeed,
      score: playerPower,
      waveOrFloor: currentStage,
      mathCorrect: mathCorrectRef.current,
      mathTotal: mathTotalRef.current,
      bestStreak,
      durationMs,
      nickname: nick,
      classroomCode: loadLocalPassport()?.classroomCode,
      meta: { oracleEfficiency, biome: getBiomeForStage(currentStage, forcedBiome).name },
      ghostTimeline,
    });

    setSavingScore(false);
    if (res.savedOnline) {
      setScoreSavedMsg(
        `🏆 Salvo na nuvem SQLite/Turso! Posição #${res.rank}${res.ghostSaved ? ' · 👻 Fantasma 3D publicado!' : ''}`,
      );
    } else {
      setScoreSavedMsg(
        res.error
          ? `💾 Salvo localmente (${res.error})`
          : '💾 Salvo no placar local (servidor offline).',
      );
    }
  };

  const returnToMenu = useCallback(() => {
    clearAllTimers();
    transportRef.current?.stop();
    transportRef.current = null;
    soundEngine.setMusicIntensity('menu');
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
    setGameState('MENU');
    onGoToMenu?.();
  }, [clearAllTimers, onGoToMenu]);

  // ── Derived View State ─────────────────────────────────────────────────────
  const biome = getBiomeForStage(currentStage, forcedBiome);
  const currentOracles: Partial<Record<PathId, { result: OracleResult; roomIdx: number }>> = {};
  for (const pid of ['buff', 'sacrifice'] as PathId[]) {
    const ch = oracleChain[pid];
    if (ch?.length) currentOracles[pid] = { result: ch[ch.length - 1], roomIdx: ch.length - 1 };
  }
  const bossEntity = monsters.find((m) => m.isBoss);
  const bossLevel = bossEntity?.level;
  const localLbRows = getHighScores().map((h) => ({
    nickname: h.name,
    score: h.power,
    waveOrFloor: h.stage,
    date: h.date,
  }));

  return (
    <div
      ref={wrapperRef}
      style={{
        width: '100%',
        height: isFullscreen ? '100vh' : undefined,
        minHeight: isFullscreen ? '100vh' : undefined,
        display: isFullscreen ? 'flex' : undefined,
        flexDirection: isFullscreen ? 'column' : undefined,
        overflow: isFullscreen ? 'hidden' : undefined,
        overscrollBehavior: 'contain',
        background: '#060714',
        color: '#f1f5f9',
        fontFamily: "'Inter', system-ui, sans-serif",
        userSelect: 'none',
      }}
    >
      {gameState === 'PVP' ? (
        <LogicAscensionPvP
          initialJoinCode={pvpDeepLinkCode}
          onExitToMenu={() => {
            setPvpDeepLinkCode(null);
            setGameState('MENU');
          }}
        />
      ) : gameState === 'MENU' ? (
        <MainMenu
          onPlayClassic={(fs) => void launchCitadelRun({ mode: 'classic', fullscreen: fs })}
          onPlayDaily={(daily: DailySeedPayload) =>
            void launchCitadelRun({
              mode: 'daily',
              seed: daily.seed,
              ghosts: daily.ghosts,
              label: `Oráculo Diário ${daily.dateBrt}`,
            })
          }
          onHostDuel={() => void handleHostDuel()}
          onJoinDuel={(code) => void handleJoinDuel(code)}
          onOpenPvPArena={() => setGameState('PVP')}
          onOpenForge={() => setShowForge(true)}
          onOpenLeaderboard={() => setShowLeaderboard(true)}
          duelBusy={duelBusy}
          duelError={duelError}
        />
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: splitScreen ? '1fr' : 'minmax(0, 1fr) minmax(280px, 340px)',
            gridTemplateRows: isFullscreen
              ? splitScreen
                ? 'minmax(0, 1fr) auto'
                : 'minmax(0, 1fr)'
              : undefined,
            gap: 14,
            padding: 14,
            flex: isFullscreen ? 1 : undefined,
            minHeight: isFullscreen ? 0 : 650,
            height: isFullscreen ? '100%' : undefined,
            overflow: isFullscreen ? 'hidden' : undefined,
            boxSizing: 'border-box',
            background: `radial-gradient(circle at 20% 20%, ${biome.fogColor} 0%, #050611 75%)`,
          }}
        >
          {/* MAIN VIEWPORT COLUMN (Single 3D OR Nintendo 64 Split-Screen P1 | P2!) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0, minHeight: 0, overflow: 'hidden' }}>
            {/* Top Obsidian-Gold HUD Bar */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 8,
                padding: '10px 14px',
                borderRadius: 12,
                background: 'rgba(10, 14, 28, 0.85)',
                border: `1px solid ${biome.wallTrim}44`,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <div>
                  <div style={{ fontSize: 9, letterSpacing: '0.2em', color: biome.wallTrim, fontWeight: 800, textTransform: 'uppercase' }}>
                    {customLabel ?? `CITADEL OF THE ORACLE · NV.${currentStage}`}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 2, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 18, fontWeight: 900, color: '#4ade80' }}>
                      ⚡ {formatPower(playerPower)}
                    </span>
                    <span style={{ fontSize: 12, color: '#fbbf24', fontWeight: 700 }}>
                      🔥 ×{streak}
                    </span>
                    <span
                      title="Mira Livre 360°: mova o mouse e clique (ou [Espaço]) para atirar! Com Escudo Imune [E], suas flechas furam TODOS os bichos!"
                      style={{
                        fontSize: 11,
                        padding: '2px 9px',
                        borderRadius: 99,
                        background: auraRemainingSec > 0 ? 'rgba(251,191,36,0.28)' : 'rgba(56,189,248,0.14)',
                        border: `1px solid ${auraRemainingSec > 0 ? '#fde047' : quiver > 0 ? '#38bdf8' : '#ef4444'}`,
                        color: auraRemainingSec > 0 ? '#fde047' : quiver > 0 ? '#7dd3fc' : '#fca5a5',
                        fontWeight: 800,
                      }}
                    >
                      {auraRemainingSec > 0 ? `🛡️ IMUNE+SUPER ${auraRemainingSec}s (∞🏹)` : `🎯 🏹 ${quiver}/${MAX_QUIVER}`}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        triggerOverdriveMath();
                      }}
                      title="Resolver 1 conta para ganhar 14s de ESCUDO IMUNE a tiros + SUPER TIRO que tira HP até dos monstros mais fortes e Boss + 3× Mega Nova [Q]!"
                      style={{
                        fontSize: 11,
                        padding: '3px 9px',
                        borderRadius: 8,
                        background: 'linear-gradient(135deg, rgba(251,191,36,0.25), rgba(234,88,12,0.25))',
                        border: '1px solid rgba(251,191,36,0.6)',
                        color: '#fde68a',
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      ⚡ Escudo+Super [E]
                    </button>
                    {novaCharges > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          triggerSuperNova();
                        }}
                        title="Disparar Mega Nova [Q]: onda dourada + 8 super flechas que tiram HP de TODOS os inimigos próximos!"
                        style={{
                          fontSize: 11,
                          padding: '3px 9px',
                          borderRadius: 8,
                          background: 'linear-gradient(135deg, #f59e0b, #ea580c)',
                          border: '1px solid #fde047',
                          color: '#020617',
                          fontWeight: 900,
                          cursor: 'pointer',
                        }}
                      >
                        ☄️ Nova [Q] ×{novaCharges}
                      </button>
                    )}
                    {bossLevel && (
                      <span style={{ fontSize: 12, color: '#f472b6', fontWeight: 800 }}>
                        👑 Boss Lv.{formatPower(bossLevel)}
                      </span>
                    )}
                    {duelSession && (
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(duelSession.shortCode).catch(() => {});
                          setCopiedCode(true);
                          setTimeout(() => setCopiedCode(false), 1800);
                        }}
                        title="Clique para copiar o código da sala"
                        style={{
                          fontSize: 11,
                          padding: '3px 10px',
                          borderRadius: 99,
                          background: rivalScreen.connected ? 'rgba(34,211,238,0.18)' : 'rgba(168,85,247,0.2)',
                          border: `1px solid ${rivalScreen.connected ? '#22d3ee' : '#c084fc'}`,
                          color: rivalScreen.connected ? '#a5f3fc' : '#e9d5ff',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        {copiedCode
                          ? `📋 Copiado: ${duelSession.shortCode}!`
                          : `⚔️ ${duelSession.shortCode} · ${
                              rivalScreen.connected || duelStatus === 'connected'
                                ? `AO VIVO vs ${rivalScreen.nickname}`
                                : 'Aguardando rival...'
                            }`}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                {(duelSession || activeGhosts.length > 0) && (
                  <button
                    type="button"
                    onClick={() => setSplitScreen((v) => !v)}
                    style={{
                      background: splitScreen ? 'rgba(34,211,238,0.22)' : 'rgba(148,163,184,0.12)',
                      border: `1px solid ${splitScreen ? '#22d3ee' : '#475569'}`,
                      color: splitScreen ? '#67e8f9' : '#cbd5e1',
                      borderRadius: 8,
                      padding: '6px 10px',
                      fontSize: 11,
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {splitScreen ? '📺 Split N64: ON' : '📺 Split N64: OFF'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    toggleFullscreen();
                  }}
                  title="Alternar Tela Cheia (atalho [F])"
                  style={{
                    background: isFullscreen ? 'rgba(52,211,153,0.2)' : 'rgba(148,163,184,0.14)',
                    border: `1px solid ${isFullscreen ? '#34d399' : '#475569'}`,
                    color: isFullscreen ? '#6ee7b7' : '#e2e8f0',
                    borderRadius: 8,
                    padding: '6px 10px',
                    fontSize: 11,
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  {isFullscreen ? '🗗 Sair Tela Cheia' : '⛶ Tela Cheia'}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setRenderMode((m) => (m === '3d' ? '2d' : '3d'));
                  }}
                  style={{
                    background: 'rgba(56,189,248,0.12)',
                    border: '1px solid rgba(56,189,248,0.4)',
                    color: '#7dd3fc',
                    borderRadius: 8,
                    padding: '6px 10px',
                    fontSize: 11,
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  {renderMode === '3d' ? '🧊 3D Ativo' : '🗺️ 2D Leve'}
                </button>
                {renderMode === '3d' && (() => {
                  const resolvedPreset = GRAPHICS_PRESETS[resolveGraphicsTier(graphicsPref)];
                  return (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        const next = cycleGraphicsPreference(graphicsPref);
                        setGraphicsPref(next);
                        saveGraphicsPreference(next);
                      }}
                      title="Qualidade Gráfica UE5 (Auto → Épico → Alto → Médio → Baixo)"
                      style={{
                        background: `${resolvedPreset.badgeColor}1c`,
                        border: `1px solid ${resolvedPreset.badgeColor}77`,
                        color: resolvedPreset.badgeColor,
                        borderRadius: 8,
                        padding: '6px 10px',
                        fontSize: 11,
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      ✨ {graphicsPref === 'auto' ? `Auto (${resolvedPreset.shortLabel})` : resolvedPreset.shortLabel}
                    </button>
                  );
                })()}
                <button
                  type="button"
                  onClick={() => setShowLeaderboard(true)}
                  style={{
                    background: 'rgba(251,191,36,0.12)',
                    border: '1px solid rgba(251,191,36,0.4)',
                    color: '#fde68a',
                    borderRadius: 8,
                    padding: '6px 10px',
                    fontSize: 11,
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  🏆 Placar
                </button>
                <button
                  type="button"
                  onClick={() => setIsMuted(soundEngine.toggleMuted())}
                  title={isMuted ? 'Ativar áudio' : 'Silenciar áudio'}
                  style={{
                    background: 'rgba(15,23,42,0.8)',
                    border: '1px solid #334155',
                    color: '#e2e8f0',
                    borderRadius: 8,
                    padding: '6px 10px',
                    fontSize: 13,
                    cursor: 'pointer',
                  }}
                >
                  {isMuted ? '🔇' : '🔊'}
                </button>
                <button
                  type="button"
                  onClick={returnToMenu}
                  style={{
                    background: 'rgba(239,68,68,0.14)',
                    border: '1px solid rgba(239,68,68,0.45)',
                    color: '#fca5a5',
                    borderRadius: 8,
                    padding: '6px 11px',
                    fontSize: 11,
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  🚪 Menu
                </button>
              </div>
            </div>

            {/* Nintendo 64 Live P1 vs P2 Power Tug-of-War Bar (only in Split-Screen) */}
            {splitScreen && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '6px 12px',
                  borderRadius: 10,
                  background: 'rgba(7, 11, 24, 0.9)',
                  border: '1px solid rgba(148,163,184,0.2)',
                  fontSize: 12,
                  fontWeight: 800,
                }}
              >
                <span style={{ color: '#fde047', whiteSpace: 'nowrap' }}>
                  P1 VOCÊ · ⚡ {formatPower(playerPower)}
                </span>
                <div
                  style={{
                    flex: 1,
                    height: 10,
                    borderRadius: 999,
                    background: '#0f172a',
                    overflow: 'hidden',
                    display: 'flex',
                    border: '1px solid rgba(255,255,255,0.12)',
                  }}
                >
                  <div
                    style={{
                      width: `${Math.max(12, Math.min(88, Math.round((playerPower / Math.max(1, playerPower + rivalScreen.power)) * 100)))}%`,
                      background: 'linear-gradient(90deg, #f59e0b, #fde047)',
                      transition: 'width 0.35s ease',
                    }}
                  />
                  <div
                    style={{
                      flex: 1,
                      background: 'linear-gradient(90deg, #06b6d4, #38bdf8)',
                    }}
                  />
                </div>
                <span style={{ color: '#67e8f9', whiteSpace: 'nowrap' }}>
                  ⚡ {formatPower(rivalScreen.power)} · P2 {rivalScreen.nickname}
                </span>
              </div>
            )}

            {/* Split-Screen Arena Container (Nintendo 64 P1 Left | P2 Right — strict height bounds prevent R3F ResizeObserver loop!) */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: splitScreen ? 'repeat(auto-fit, minmax(340px, 1fr))' : '1fr',
                gridTemplateRows: 'minmax(0, 1fr)',
                gap: 10,
                flex: 1,
                height: isFullscreen ? '100%' : 520,
                minHeight: isFullscreen ? 0 : 520,
                overflow: 'hidden',
              }}
            >
              {/* PLAYER 1 VIEWPORT (Your 3D / 2D Citadel) */}
              <div
                style={{
                  position: 'relative',
                  height: '100%',
                  minHeight: 0,
                  borderRadius: 14,
                  overflow: 'hidden',
                  border: splitScreen ? '2px solid rgba(251,191,36,0.7)' : `1.5px solid ${biome.wallTrim}44`,
                  boxShadow: '0 20px 60px rgba(0,0,0,0.75)',
                }}
              >
                {splitScreen && (
                  <div
                    style={{
                      position: 'absolute',
                      top: 10,
                      left: 10,
                      zIndex: 10,
                      pointerEvents: 'none',
                      background: 'rgba(12, 10, 4, 0.85)',
                      border: '1px solid rgba(251,191,36,0.6)',
                      borderRadius: 999,
                      padding: '4px 12px',
                      fontSize: 11,
                      fontWeight: 900,
                      color: '#fde047',
                    }}
                  >
                    🎮 P1 · VOCÊ ({renderMode === '3d' ? '3D' : '2D'})
                  </div>
                )}

                {damageVignette && (
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      zIndex: 18,
                      pointerEvents: 'none',
                      boxShadow: 'inset 0 0 68px rgba(239, 68, 68, 0.78)',
                      borderRadius: 14,
                    }}
                  />
                )}

                {renderMode === '3d' ? (
                  <CitadelScene3D
                    grid={grid}
                    playerPos={playerPos}
                    heroPosRef={heroPosRef}
                    heroDamagedUntilRef={heroDamagedUntilRef}
                    playerPower={playerPower}
                    biome={biome}
                    paused={combat !== null || gamePhase !== 'playing'}
                    auraActive={auraRemainingSec > 0}
                    graphicsPref={graphicsPref}
                    monsters={monsters}
                    liveMonstersRef={liveMonstersRef}
                    projectilesRef={projectilesRef}
                    enemyProjectilesRef={enemyProjectilesRef}
                    aimPointRef={aimPointRef}
                    worldBursts={worldBursts}
                    superNovas={superNovas}
                    ghosts={activeGhosts}
                    runStartPerfMs={runStartPerfMs}
                    liveRival={liveRival}
                    floatingTexts={floatingTexts}
                    onShootAt={(r, c) => fireWorldArrow({ row: r, col: c })}
                    onTileClick={handleTileClick}
                    onSceneReady={() => {
                      setSceneReady(true);
                      setRunStartPerfMs(performance.now());
                    }}
                    onWebGLFailed={() => {
                      setRenderMode('2d');
                      setSceneReady(true);
                    }}
                  />
                ) : (
                  <CitadelCanvas2D
                    grid={grid}
                    playerPos={playerPos}
                    heroPosRef={heroPosRef}
                    playerPower={playerPower}
                    biome={biome}
                    paused={combat !== null || gamePhase !== 'playing'}
                    auraActive={auraRemainingSec > 0}
                    liveMonstersRef={liveMonstersRef}
                    projectilesRef={projectilesRef}
                    enemyProjectilesRef={enemyProjectilesRef}
                    aimPointRef={aimPointRef}
                    ghosts={activeGhosts}
                    runStartPerfMs={runStartPerfMs}
                    liveRival={liveRival}
                    floatingTexts={floatingTexts}
                    onShootAt={(r, c) => fireWorldArrow({ row: r, col: c })}
                    onTileClick={handleTileClick}
                  />
                )}

                {/* Compact On-Screen Touch Action Controls (Bow + Overdrive + D-Pad) */}
                <div
                  style={{
                    position: 'absolute',
                    right: 12,
                    bottom: 12,
                    display: 'flex',
                    alignItems: 'flex-end',
                    gap: 10,
                    opacity: 0.92,
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <button
                      type="button"
                      aria-label="Atirar flecha 3D"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        fireWorldArrow();
                      }}
                      style={{
                        background: auraRemainingSec > 0 ? 'linear-gradient(135deg, #fbbf24, #d97706)' : 'rgba(14, 165, 233, 0.88)',
                        border: '1.5px solid #fde047',
                        color: auraRemainingSec > 0 ? '#020617' : '#ffffff',
                        borderRadius: 12,
                        padding: '8px 12px',
                        fontSize: 12,
                        fontWeight: 900,
                        cursor: 'pointer',
                        boxShadow: '0 4px 16px rgba(0,0,0,0.6)',
                      }}
                    >
                      🏹 Atirar
                    </button>
                    <button
                      type="button"
                      aria-label="Sobrecarga matemática"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        triggerOverdriveMath();
                      }}
                      style={{
                        background: 'rgba(15, 23, 42, 0.9)',
                        border: '1px solid rgba(251,191,36,0.55)',
                        color: '#fde68a',
                        borderRadius: 10,
                        padding: '5px 10px',
                        fontSize: 10,
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      🛡️ +Super [E]
                    </button>
                    {novaCharges > 0 && (
                      <button
                        type="button"
                        aria-label="Mega Nova"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          triggerSuperNova();
                        }}
                        style={{
                          background: 'linear-gradient(135deg, #f59e0b, #ea580c)',
                          border: '1px solid #fde047',
                          color: '#020617',
                          borderRadius: 10,
                          padding: '5px 10px',
                          fontSize: 10,
                          fontWeight: 900,
                          cursor: 'pointer',
                        }}
                      >
                        ☄️ Nova ×{novaCharges}
                      </button>
                    )}
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(3, 36px)',
                      gridTemplateRows: 'repeat(3, 36px)',
                      gap: 4,
                    }}
                  >
                    <div />
                    <button
                      type="button"
                      aria-label="Mover cima"
                      onPointerDown={() => keysDownRef.current.add('UP')}
                      onPointerUp={() => keysDownRef.current.delete('UP')}
                      onPointerLeave={() => keysDownRef.current.delete('UP')}
                      style={dpadBtnStyle}
                    >▲</button>
                    <div />
                    <button
                      type="button"
                      aria-label="Mover esquerda"
                      onPointerDown={() => keysDownRef.current.add('LEFT')}
                      onPointerUp={() => keysDownRef.current.delete('LEFT')}
                      onPointerLeave={() => keysDownRef.current.delete('LEFT')}
                      style={dpadBtnStyle}
                    >◀</button>
                    <button
                      type="button"
                      aria-label="Dash rápido"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        triggerDash();
                      }}
                      title="Dash [Shift]"
                      style={{ ...dpadBtnStyle, fontSize: 11, color: '#7dd3fc' }}
                    >💨</button>
                    <button
                      type="button"
                      aria-label="Mover direita"
                      onPointerDown={() => keysDownRef.current.add('RIGHT')}
                      onPointerUp={() => keysDownRef.current.delete('RIGHT')}
                      onPointerLeave={() => keysDownRef.current.delete('RIGHT')}
                      style={dpadBtnStyle}
                    >▶</button>
                    <div />
                    <button
                      type="button"
                      aria-label="Mover baixo"
                      onPointerDown={() => keysDownRef.current.add('DOWN')}
                      onPointerUp={() => keysDownRef.current.delete('DOWN')}
                      onPointerLeave={() => keysDownRef.current.delete('DOWN')}
                      style={dpadBtnStyle}
                    >▼</button>
                    <div />
                  </div>
                </div>

                {/* Curse-Breaker Tactical Choice Overlay (on red ×¼ / ×½ crystals!) */}
                {pendingCurse && (
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      background: 'rgba(12, 4, 16, 0.78)',
                      backdropFilter: 'blur(6px)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: 16,
                      zIndex: 28,
                    }}
                  >
                    <div
                      style={{
                        width: '100%',
                        maxWidth: 400,
                        background: 'linear-gradient(160deg, #1b0b1e, #090714)',
                        border: '1.5px solid #fb7185',
                        borderRadius: 16,
                        padding: 20,
                        textAlign: 'center',
                        boxShadow: '0 20px 60px rgba(0,0,0,0.85)',
                      }}
                    >
                      <div style={{ fontSize: 10, letterSpacing: '0.2em', color: '#fda4af', fontWeight: 800 }}>
                        CRISTAL DE MALDIÇÃO DETECTADO
                      </div>
                      <h3 style={{ margin: '6px 0 8px', fontSize: 20, fontWeight: 900, color: '#fff' }}>
                        ⚠️ Maldição {pendingCurse.label}
                      </h3>
                      <p style={{ margin: '0 0 16px', fontSize: 12, color: '#cbd5e1', lineHeight: 1.55 }}>
                        Aceite a redução tática agora ou resolva <strong>1 conta matemática</strong> para <strong>QUEBRAR a maldição</strong> e transformá-la em bênção <strong style={{ color: '#34d399' }}>×1.25 + Aura Dourada</strong>!
                      </p>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          type="button"
                          onClick={() => {
                            const pc = pendingCurse;
                            setPendingCurse(null);
                            const nextPower = Math.max(1, Math.round(powerRef.current * pc.multiplier));
                            const updatedGrid = setTile(gridRef.current, pc.row, pc.col, { type: 'EMPTY' });
                            setGrid(updatedGrid);
                            setPlayerPower(nextPower);
                            soundEngine.playBuff(false);
                            spawnFloatingText(pc.row, pc.col, `${pc.label} → ${formatPower(nextPower)}`, '#fb7185', '⚠️ ACEITOU');
                            broadcastDuelState({ type: 'STATE', row: pc.row, col: pc.col, power: nextPower, grid: updatedGrid });
                          }}
                          style={{
                            flex: 1,
                            background: 'rgba(148,163,184,0.14)',
                            border: '1px solid #475569',
                            color: '#cbd5e1',
                            borderRadius: 10,
                            padding: '10px 12px',
                            fontWeight: 700,
                            fontSize: 12,
                            cursor: 'pointer',
                          }}
                        >
                          Aceitar {pendingCurse.label}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const pc = pendingCurse;
                            setPendingCurse(null);
                            openCombatModal({
                              kind: 'curse',
                              targetPos: { row: pc.row, col: pc.col },
                              monsterLevel: Math.max(6, Math.round(powerRef.current * 0.5)),
                              powerSnapshot: powerRef.current,
                              curseMultiplier: pc.multiplier,
                              curseLabel: pc.label,
                            });
                          }}
                          style={{
                            flex: 1.35,
                            background: 'linear-gradient(135deg, #10b981, #0ea5e9)',
                            border: 'none',
                            color: '#020617',
                            borderRadius: 10,
                            padding: '10px 12px',
                            fontWeight: 900,
                            fontSize: 12,
                            cursor: 'pointer',
                          }}
                        >
                          🔮 Quebrar Maldição!
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Victory / GameOver Overlay */}
                {gamePhase !== 'playing' && (
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      background: 'rgba(4, 7, 18, 0.88)',
                      backdropFilter: 'blur(8px)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: 20,
                      zIndex: 30,
                    }}
                  >
                    <div
                      style={{
                        width: '100%',
                        maxWidth: 460,
                        background: 'linear-gradient(160deg, #0d1329, #060914)',
                        border: `1.5px solid ${gamePhase === 'victory' ? '#fbbf24' : '#ef4444'}`,
                        borderRadius: 16,
                        padding: 22,
                        textAlign: 'center',
                      }}
                    >
                      <div style={{ fontSize: 38, marginBottom: 6 }}>
                        {gamePhase === 'victory' ? '👑' : '💀'}
                      </div>
                      <h3 style={{ margin: 0, fontSize: 22, fontWeight: 900, color: gamePhase === 'victory' ? '#fde68a' : '#fca5a5' }}>
                        {gamePhase === 'victory'
                          ? `Cidadela Nível ${currentStage} Conquistada!`
                          : 'Fim da Expedição'}
                      </h3>
                      {gameOverReason && (
                        <p style={{ fontSize: 12, color: '#cbd5e1', marginTop: 8, lineHeight: 1.5 }}>
                          {gameOverReason}
                        </p>
                      )}

                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(3, 1fr)',
                          gap: 8,
                          margin: '16px 0',
                          padding: 10,
                          borderRadius: 10,
                          background: 'rgba(15,23,42,0.75)',
                        }}
                      >
                        <div>
                          <div style={{ fontSize: 10, color: '#94a3b8' }}>PODER FINAL</div>
                          <div style={{ fontSize: 18, fontWeight: 900, color: '#4ade80' }}>{formatPower(playerPower)}</div>
                        </div>
                        <div>
                          <div style={{ fontSize: 10, color: '#94a3b8' }}>ACERTOS</div>
                          <div style={{ fontSize: 18, fontWeight: 900, color: '#38bdf8' }}>
                            {mathCorrectRef.current}/{mathTotalRef.current}
                          </div>
                        </div>
                        <div>
                          <div style={{ fontSize: 10, color: '#94a3b8' }}>MELHOR STREAK</div>
                          <div style={{ fontSize: 18, fontWeight: 900, color: '#fbbf24' }}>🔥 {bestStreak}</div>
                        </div>
                      </div>

                      {/* Save to SQLite / Turso Cloud */}
                      <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
                        <input
                          type="text"
                          value={playerNameInput}
                          onChange={(e) => setPlayerNameInput(e.target.value)}
                          maxLength={20}
                          placeholder="Seu apelido no placar"
                          style={{
                            flex: 1,
                            background: '#050814',
                            border: '1px solid #334155',
                            borderRadius: 8,
                            padding: '8px 10px',
                            color: '#f8fafc',
                            fontSize: 13,
                          }}
                        />
                        <button
                          type="button"
                          disabled={savingScore}
                          onClick={() => void handleSaveScore()}
                          style={{
                            background: 'linear-gradient(135deg, #0ea5e9, #2563eb)',
                            border: 'none',
                            borderRadius: 8,
                            padding: '8px 14px',
                            color: '#fff',
                            fontWeight: 800,
                            fontSize: 12,
                            cursor: 'pointer',
                          }}
                        >
                          {savingScore ? 'Salvando...' : '💾 Salvar'}
                        </button>
                      </div>
                      {scoreSavedMsg && (
                        <div style={{ fontSize: 12, color: '#86efac', fontWeight: 700, marginBottom: 12 }}>
                          {scoreSavedMsg}
                        </div>
                      )}

                      {/* 1v1 N64 Split-Screen Head-to-Head Comparison Card */}
                      {duelSession && (
                        <div
                          style={{
                            marginBottom: 14,
                            padding: 10,
                            borderRadius: 10,
                            background: 'rgba(56, 189, 248, 0.08)',
                            border: '1px solid rgba(56, 189, 248, 0.35)',
                            fontSize: 12,
                          }}
                        >
                          <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.18em', color: '#67e8f9', marginBottom: 6 }}>
                            🏆 PLACAR 1v1 · SALA {duelSession.shortCode}
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: 8 }}>
                            <div style={{ color: '#fde047', fontWeight: 800 }}>
                              P1 VOCÊ<br />⚡ {formatPower(playerPower)}
                            </div>
                            <div style={{ fontSize: 14, fontWeight: 900, color: '#94a3b8' }}>VS</div>
                            <div style={{ color: '#67e8f9', fontWeight: 800 }}>
                              P2 {rivalFinish?.nickname ?? rivalScreen.nickname}<br />
                              ⚡ {formatPower(rivalFinish?.power ?? rivalScreen.power)}
                            </div>
                          </div>
                          <div style={{ marginTop: 6, fontSize: 11, color: '#e2e8f0', fontWeight: 700 }}>
                            {playerPower >= (rivalFinish?.power ?? rivalScreen.power)
                              ? '👑 Você lidera em Poder no Duelo 1v1!'
                              : `⚡ ${rivalFinish?.nickname ?? rivalScreen.nickname} está na frente — peça Revanche!`}
                          </div>
                        </div>
                      )}

                      <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                        {duelSession && (
                          <button
                            type="button"
                            onClick={handleTriggerRematch}
                            style={{
                              flex: '1 1 100%',
                              background: 'linear-gradient(135deg, #06b6d4, #2563eb)',
                              color: '#ffffff',
                              border: 'none',
                              borderRadius: 10,
                              padding: '10px 14px',
                              fontWeight: 900,
                              cursor: 'pointer',
                            }}
                          >
                            🔄 REVANCHE INSTANTÂNEA NA SALA {duelSession.shortCode}
                          </button>
                        )}
                        {gamePhase === 'victory' ? (
                          <button
                            type="button"
                            onClick={advanceLevel}
                            style={{
                              flex: 1,
                              background: 'linear-gradient(135deg, #fbbf24, #d97706)',
                              color: '#020617',
                              border: 'none',
                              borderRadius: 10,
                              padding: '10px 14px',
                              fontWeight: 900,
                              cursor: 'pointer',
                            }}
                          >
                            🌀 Avançar p/ Nível {currentStage + 1} (Novo Bioma!)
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              void launchCitadelRun({
                                mode: arcadeMode,
                                seed: arcadeMode === 'classic' ? undefined : activeSeed,
                                ghosts: activeGhosts,
                                biomeId: forcedBiome,
                                customMap: customMapOptsRef.current,
                                label: customLabel,
                              })
                            }
                            style={{
                              flex: 1,
                              background: 'linear-gradient(135deg, #fbbf24, #d97706)',
                              color: '#020617',
                              border: 'none',
                              borderRadius: 10,
                              padding: '10px 14px',
                              fontWeight: 900,
                              cursor: 'pointer',
                            }}
                          >
                            🔄 Tentar Novamente
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={returnToMenu}
                          style={{
                            background: 'rgba(148,163,184,0.14)',
                            border: '1px solid #475569',
                            color: '#e2e8f0',
                            borderRadius: 10,
                            padding: '10px 14px',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          Menu
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* PLAYER 2 LIVE VIEWPORT (Nintendo 64 Split-Screen!) */}
              {splitScreen && (
                <div
                  style={{
                    position: 'relative',
                    height: '100%',
                    minHeight: 0,
                    borderRadius: 14,
                    overflow: 'hidden',
                    border: '2px solid rgba(34,211,238,0.72)',
                    boxShadow: '0 20px 60px rgba(0,0,0,0.75), 0 0 28px rgba(34,211,238,0.16)',
                  }}
                >
                  <RivalSplitScreen
                    baseGrid={mapData.grid}
                    rival={rivalScreen}
                    biome={biome}
                    roomCode={duelSession?.shortCode}
                    isGhostPreview={!duelSession && activeGhosts.length > 0}
                    onCopyCode={
                      duelSession
                        ? () => {
                            navigator.clipboard?.writeText(duelSession.shortCode).catch(() => {});
                            setCopiedCode(true);
                            setTimeout(() => setCopiedCode(false), 1800);
                          }
                        : undefined
                    }
                  />
                </div>
              )}
            </div>
          </div>

          {/* RIGHT (or BOTTOM in Split-Screen): Oracle Tactical Panel + Knowledge Box 2.0 + Combat Log */}
          <aside
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              background: 'rgba(9, 13, 27, 0.9)',
              border: '1px solid rgba(148,163,184,0.18)',
              borderRadius: 14,
              padding: 12,
              maxHeight: splitScreen ? 240 : isFullscreen ? 'calc(100vh - 28px)' : 640,
              overflowY: 'auto',
            }}
          >
            {/* Tactical 35×21 Grand Arena Minimap */}
            <CitadelMinimap
              grid={grid}
              playerPos={playerPos}
              playerPower={playerPower}
              monsters={monsters}
              liveRival={liveRival}
              onTileClick={handleTileClick}
            />

            {/* Wing Progress Pills */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {(['buff', 'sacrifice'] as PathId[]).map((pid) => {
                const done = completedRooms.has(pid);
                const idx = activeRoomIdx[pid];
                const isBuff = pid === 'buff';
                return (
                  <div
                    key={pid}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 10,
                      background: isBuff ? 'rgba(56,189,248,0.08)' : 'rgba(244,63,94,0.08)',
                      border: `1px solid ${done ? '#34d399' : isBuff ? 'rgba(56,189,248,0.3)' : 'rgba(244,63,94,0.3)'}`,
                      fontSize: 11,
                    }}
                  >
                    <div style={{ fontWeight: 800, color: isBuff ? '#7dd3fc' : '#fda4af' }}>
                      {isBuff ? '⚡ Ala Solar' : '💀 Ala Sacrifício'}
                    </div>
                    <div style={{ color: done ? '#34d399' : '#94a3b8', marginTop: 2 }}>
                      {done ? '✅ Concluída' : idx !== undefined ? `Sala ${idx + 1}/${NUM_ROOMS}` : 'Fechada (Névoa)'}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Sidebar Tabs */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
              {(
                [
                  ['oracle', '🔮 Oráculo'],
                  ['knowledge', '💡 3 Jeitos'],
                  ['log', '📜 Log'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSideTab(id)}
                  style={{
                    padding: '7px 6px',
                    borderRadius: 8,
                    fontSize: 11,
                    fontWeight: 800,
                    cursor: 'pointer',
                    border: sideTab === id ? `1px solid ${biome.wallTrim}` : '1px solid #1e293b',
                    background: sideTab === id ? `${biome.wallTrim}22` : 'rgba(15,23,42,0.55)',
                    color: sideTab === id ? '#f8fafc' : '#94a3b8',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Tab Content */}
            {sideTab === 'oracle' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {Object.keys(currentOracles).length === 0 ? (
                  <div style={{ fontSize: 12, color: '#94a3b8', lineHeight: 1.6, padding: 10, background: 'rgba(15,23,42,0.5)', borderRadius: 10 }}>
                    🔮 <strong>O Oráculo aguarda:</strong> pegue o cristal dourado <strong>×2</strong> na ponte e pise no portão da <strong>Ala Solar (⚡)</strong> ou da <strong>Ala Sacrifício (💀)</strong> para revelar a rota matemática ótima!
                  </div>
                ) : (
                  (['buff', 'sacrifice'] as PathId[]).map((pid) => {
                    const o = currentOracles[pid];
                    if (!o) return null;
                    return (
                      <div
                        key={pid}
                        style={{
                          padding: 10,
                          borderRadius: 10,
                          background: 'rgba(15,23,42,0.65)',
                          border: `1px solid ${pid === 'buff' ? 'rgba(56,189,248,0.35)' : 'rgba(244,63,94,0.35)'}`,
                          fontSize: 12,
                        }}
                      >
                        <div style={{ fontWeight: 800, color: pid === 'buff' ? '#7dd3fc' : '#fda4af' }}>
                          {pid === 'buff' ? '⚡ Oráculo — Ala Solar' : '💀 Oráculo — Ala Sacrifício'} (Sala {o.roomIdx + 1})
                        </div>
                        <div style={{ marginTop: 6, color: '#fde047', fontWeight: 800 }}>
                          Ordem Ótima: {o.result.optimalOrder.join(' → ')}
                        </div>
                        <div style={{ marginTop: 4, color: '#cbd5e1', fontSize: 11, lineHeight: 1.5 }}>
                          {o.result.rationale}
                        </div>
                        <div style={{ marginTop: 6, fontSize: 11, color: '#4ade80', fontWeight: 700 }}>
                          Poder projetado: {formatPower(o.result.projectedPowerAfterRoom)}
                        </div>
                      </div>
                    );
                  })
                )}

                {activeGhosts.length > 0 && (
                  <div style={{ padding: 10, borderRadius: 10, background: 'rgba(56,189,248,0.08)', border: '1px solid rgba(56,189,248,0.28)', fontSize: 11 }}>
                    <div style={{ fontWeight: 800, color: '#7dd3fc', marginBottom: 4 }}>👻 Fantasmas Holográficos na Sala</div>
                    {activeGhosts.map((g) => (
                      <div key={g.ghostId} style={{ display: 'flex', justifyContent: 'space-between', color: '#cbd5e1', padding: '2px 0' }}>
                        <span style={{ color: g.color, fontWeight: 700 }}>● {g.nickname}</span>
                        <span>Final: {formatPower(g.finalScore)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {sideTab === 'knowledge' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {!lastExplanation ? (
                  <div style={{ fontSize: 12, color: '#94a3b8', padding: 10, background: 'rgba(15,23,42,0.5)', borderRadius: 10, lineHeight: 1.6 }}>
                    💡 Enfrente seu primeiro monstro para desbloquear aqui os <strong>3 caminhos mentais</strong> e a aplicação no dia a dia!
                  </div>
                ) : (
                  <div
                    style={{
                      padding: 12,
                      borderRadius: 10,
                      background: 'rgba(15,23,42,0.72)',
                      border: `1px solid ${lastExplanation.isCorrect ? 'rgba(52,211,153,0.4)' : 'rgba(251,191,36,0.4)'}`,
                      fontSize: 12,
                    }}
                  >
                    <div style={{ fontWeight: 800, color: '#fde68a', fontSize: 13 }}>
                      {lastExplanation.lensTitle ?? 'Caminho Mental'} · {lastExplanation.expression}
                    </div>
                    {lastExplanation.methods?.map((m, i) => (
                      <div key={i} style={{ marginTop: 8, padding: 8, borderRadius: 8, background: 'rgba(2,6,23,0.55)' }}>
                        <div style={{ fontWeight: 800, color: '#7dd3fc', fontSize: 11 }}>{m.badge}</div>
                        <div style={{ color: '#e2e8f0', fontSize: 11, marginTop: 2, lineHeight: 1.5 }}>{m.summary}</div>
                      </div>
                    ))}
                    {lastExplanation.realLifeTip && (
                      <div style={{ marginTop: 8, fontSize: 11, color: '#86efac', lineHeight: 1.5 }}>
                        🌍 {lastExplanation.realLifeTip}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {sideTab === 'log' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {log.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (item.knowledge) {
                        setLastExplanation(item.knowledge);
                        setSideTab('knowledge');
                      }
                    }}
                    style={{
                      textAlign: 'left',
                      padding: '7px 9px',
                      borderRadius: 8,
                      border: '1px solid rgba(148,163,184,0.12)',
                      background:
                        item.kind === 'duel'
                          ? 'rgba(168,85,247,0.14)'
                          : item.kind === 'oracle'
                            ? 'rgba(251,191,36,0.08)'
                            : 'rgba(15,23,42,0.55)',
                      color: item.kind === 'oracle' ? '#fde68a' : item.kind === 'duel' ? '#e9d5ff' : '#cbd5e1',
                      fontSize: 11,
                      lineHeight: 1.45,
                      cursor: item.knowledge ? 'pointer' : 'default',
                    }}
                  >
                    {item.text}
                  </button>
                ))}
              </div>
            )}
          </aside>
        </div>
      )}

      {/* CombatArena 2.0 Modal */}
      {combat && (
        <CombatArena
          playerPower={combat.powerSnapshot}
          monsterLevel={combat.monsterLevel}
          question={combat.question}
          choices={combat.choices}
          onResult={handleCombatResult}
          isBoss={combat.isBoss}
          isDesperationMode={combat.isDesperationMode}
          isImpossibleMode={combat.isImpossibleMode}
          streak={streak}
          biomeAccent={biome.wallTrim}
          hexBonusPct={combat.hexBonusPct}
          duelTag={
            combat.kind === 'overdrive'
              ? `🛡️ Escudo Imune 14s + Super Tiro + 3× Nova [Q]`
              : combat.kind === 'curse'
                ? '✨ Quebrar Maldição → ×1.25'
                : undefined
          }
        />
      )}

      {/* Cloud SQLite/Turso Leaderboard & Passport Modal */}
      <ArcadeLeaderboardModal
        open={showLeaderboard}
        gameSlug="logic-ascension"
        gameTitle="Logic Ascension · Citadel of the Oracle"
        dailySeed={arcadeMode === 'daily' ? activeSeed : undefined}
        localRows={localLbRows}
        formatScore={formatPower}
        onClose={() => setShowLeaderboard(false)}
        onPassportUpdated={(nick) => setPlayerNameInput(nick)}
      />

      {/* Forge-a-Citadel Raid Builder Modal */}
      <ForgeCitadelModal
        open={showForge}
        nickname={playerNameInput || loadLocalPassport()?.nickname || 'Arquiteto'}
        onClose={() => setShowForge(false)}
        onPlayForged={(cfg: ForgedCitadelConfig) =>
          void launchCitadelRun({
            mode: 'raid',
            seed: cfg.seed,
            biomeId: cfg.biomeId,
            customMap: {
              startBuffMult: cfg.startBuffMult,
              buffWingMult: cfg.buffWingMult,
              sacWingMult: cfg.sacWingMult,
            },
            label: cfg.shortCode ? `${cfg.title} (#${cfg.shortCode})` : cfg.title,
          })
        }
      />
    </div>
  );
}

const dpadBtnStyle: React.CSSProperties = {
  background: 'rgba(10, 15, 32, 0.85)',
  border: '1px solid rgba(251, 191, 36, 0.45)',
  color: '#fde68a',
  borderRadius: 8,
  fontSize: 13,
  fontWeight: 900,
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
};
