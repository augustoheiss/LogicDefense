/**
 * Heiss-Lab Arcade SDK — Offline-First SQLite / Turso API Client
 * Connects all 6 games to `/api/v1/games/*` with seamless fallback when offline.
 */

import { computeFallbackDailySeed } from './seededRng';
import type { ChronoGhost, GhostKeyframe } from './ghostEngine';
import { GHOST_PALETTE } from './ghostEngine';

const PASSPORT_STORAGE_KEY = 'heiss_arcade_passport_v1';

export type ArcadeGameSlug =
  | 'logic-ascension'
  | 'logic-defense'
  | 'logic-friction'
  | 'logic-invaders'
  | 'logic-tetris'
  | 'logic-battle';

export type ArcadeMode = 'classic' | 'daily' | 'raid' | 'coop' | 'duel' | 'pvp';

export interface ArcadePassport {
  playerId: string;
  playerToken: string;
  nickname: string;
  classroomCode: string | null;
  avatarSigil: string;
}

export interface DailySeedPayload {
  gameSlug: ArcadeGameSlug;
  dateBrt: string;
  seed: string;
  dailyRunsCount: number;
  dailyTopScore: number;
  ghosts: ChronoGhost[];
  isOfflineFallback: boolean;
}

export interface ArcadeLeaderboardRow {
  rank: number;
  id: number;
  nickname: string;
  classroomCode: string | null;
  mode: string;
  seed: string;
  score: number;
  waveOrFloor: number;
  mathCorrect: number;
  mathTotal: number;
  bestStreak: number;
  durationMs: number;
  meta: Record<string, unknown>;
  createdAt: string;
}

export interface SharedChallengeRecord {
  shortCode: string;
  gameSlug: string;
  authorNickname: string;
  title: string;
  payload: Record<string, unknown>;
  parScore: number;
  parDurationMs: number;
  playsCount: number;
  clearsCount: number;
}

function getApiBase(): string {
  const envBase = (import.meta.env?.VITE_ARCADE_API_BASE as string | undefined) ?? '';
  return envBase.replace(/\/+$/, '');
}

export function isArcadeOnlineEnabled(): boolean {
  return (import.meta.env?.VITE_ARCADE_ONLINE_ENABLED as string | undefined) !== 'false';
}

export function loadLocalPassport(): ArcadePassport | null {
  try {
    const raw = window.localStorage.getItem(PASSPORT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ArcadePassport>;
    if (!parsed.nickname) return null;
    return {
      playerId: parsed.playerId ?? '',
      playerToken: parsed.playerToken ?? '',
      nickname: parsed.nickname,
      classroomCode: parsed.classroomCode ?? null,
      avatarSigil: parsed.avatarSigil ?? 'archer',
    };
  } catch {
    return null;
  }
}

export function saveLocalPassport(passport: ArcadePassport): void {
  try {
    window.localStorage.setItem(PASSPORT_STORAGE_KEY, JSON.stringify(passport));
  } catch {
    // ignore quota errors
  }
}

export async function syncPassport(input: {
  nickname: string;
  classroomCode?: string | null;
  avatarSigil?: string;
}): Promise<{ passport: ArcadePassport; online: boolean; error?: string }> {
  const current = loadLocalPassport();
  const localDraft: ArcadePassport = {
    playerId: current?.playerId ?? '',
    playerToken: current?.playerToken ?? '',
    nickname: input.nickname.trim() || 'Viajante',
    classroomCode: input.classroomCode?.trim() ? input.classroomCode.trim().toUpperCase() : null,
    avatarSigil: input.avatarSigil ?? current?.avatarSigil ?? 'archer',
  };
  saveLocalPassport(localDraft);

  if (!isArcadeOnlineEnabled()) {
    return { passport: localDraft, online: false };
  }

  try {
    const res = await fetch(`${getApiBase()}/api/v1/games/passport`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(localDraft.playerToken ? { 'X-Arcade-Token': localDraft.playerToken } : {}),
      },
      body: JSON.stringify({
        nickname: localDraft.nickname,
        classroom_code: localDraft.classroomCode,
        avatar_sigil: localDraft.avatarSigil,
      }),
    });
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({ detail: 'Erro ao salvar perfil.' }));
      return { passport: localDraft, online: false, error: String(errBody.detail ?? 'Erro') };
    }
    const data = await res.json();
    const updated: ArcadePassport = {
      playerId: String(data.player_id ?? localDraft.playerId),
      playerToken: String(data.player_token ?? localDraft.playerToken),
      nickname: String(data.nickname ?? localDraft.nickname),
      classroomCode: data.classroom_code ? String(data.classroom_code) : null,
      avatarSigil: String(data.avatar_sigil ?? localDraft.avatarSigil),
    };
    saveLocalPassport(updated);
    return { passport: updated, online: true };
  } catch {
    return { passport: localDraft, online: false };
  }
}

export async function fetchDailySeed(
  gameSlug: ArcadeGameSlug,
  classroomCode?: string | null,
): Promise<DailySeedPayload> {
  const fallback = computeFallbackDailySeed(gameSlug);
  if (!isArcadeOnlineEnabled()) {
    return {
      gameSlug,
      dateBrt: fallback.dateBrt,
      seed: fallback.seed,
      dailyRunsCount: 0,
      dailyTopScore: 0,
      ghosts: [],
      isOfflineFallback: true,
    };
  }

  try {
    const qs = classroomCode ? `?classroom_code=${encodeURIComponent(classroomCode)}` : '';
    const res = await fetch(`${getApiBase()}/api/v1/games/${gameSlug}/daily-seed${qs}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const rawGhosts = Array.isArray(data.ghosts) ? data.ghosts : [];
    const ghosts: ChronoGhost[] = rawGhosts.map(
      (g: { ghost_id: string; nickname: string; final_score: number; timeline: GhostKeyframe[] }, i: number) => ({
        ghostId: String(g.ghost_id ?? `gh_${i}`),
        nickname: String(g.nickname ?? 'Fantasma'),
        finalScore: Number(g.final_score ?? 0),
        timeline: Array.isArray(g.timeline) ? g.timeline : [],
        color: GHOST_PALETTE[i % GHOST_PALETTE.length],
      }),
    );

    return {
      gameSlug,
      dateBrt: String(data.date_brt ?? fallback.dateBrt),
      seed: String(data.seed ?? fallback.seed),
      dailyRunsCount: Number(data.daily_runs_count ?? 0),
      dailyTopScore: Number(data.daily_top_score ?? 0),
      ghosts,
      isOfflineFallback: false,
    };
  } catch {
    return {
      gameSlug,
      dateBrt: fallback.dateBrt,
      seed: fallback.seed,
      dailyRunsCount: 0,
      dailyTopScore: 0,
      ghosts: [],
      isOfflineFallback: true,
    };
  }
}

export async function startArcadeRun(
  gameSlug: ArcadeGameSlug,
  mode: ArcadeMode,
  seed?: string,
): Promise<{ runId: string | null; seed: string }> {
  const localSeed = seed || `${mode}-${Date.now().toString(36)}`;
  if (!isArcadeOnlineEnabled()) return { runId: null, seed: localSeed };

  const passport = loadLocalPassport();
  try {
    const res = await fetch(`${getApiBase()}/api/v1/games/${gameSlug}/runs/start`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(passport?.playerToken ? { 'X-Arcade-Token': passport.playerToken } : {}),
      },
      body: JSON.stringify({ mode, seed }),
    });
    if (!res.ok) return { runId: null, seed: localSeed };
    const data = await res.json();
    if (data.player_token && (!passport || !passport.playerToken)) {
      saveLocalPassport({
        playerId: passport?.playerId ?? '',
        playerToken: String(data.player_token),
        nickname: passport?.nickname ?? 'Viajante',
        classroomCode: passport?.classroomCode ?? null,
        avatarSigil: passport?.avatarSigil ?? 'archer',
      });
    }
    return { runId: String(data.run_id), seed: String(data.seed ?? localSeed) };
  } catch {
    return { runId: null, seed: localSeed };
  }
}

export async function submitArcadeScore(
  gameSlug: ArcadeGameSlug,
  payload: {
    runId?: string | null;
    mode: ArcadeMode;
    seed: string;
    score: number;
    waveOrFloor: number;
    mathCorrect: number;
    mathTotal: number;
    bestStreak: number;
    durationMs: number;
    nickname: string;
    classroomCode?: string | null;
    meta?: Record<string, unknown>;
    ghostTimeline?: GhostKeyframe[];
  },
): Promise<{ savedOnline: boolean; rank?: number; ghostSaved?: boolean; error?: string }> {
  if (!isArcadeOnlineEnabled()) return { savedOnline: false };

  const passport = loadLocalPassport();
  try {
    const res = await fetch(`${getApiBase()}/api/v1/games/${gameSlug}/scores`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(passport?.playerToken ? { 'X-Arcade-Token': passport.playerToken } : {}),
      },
      body: JSON.stringify({
        run_id: payload.runId || undefined,
        mode: payload.mode,
        seed: payload.seed,
        score: Math.round(payload.score),
        wave_or_floor: Math.max(1, Math.round(payload.waveOrFloor)),
        math_correct: Math.max(0, Math.round(payload.mathCorrect)),
        math_total: Math.max(Math.round(payload.mathCorrect), Math.round(payload.mathTotal)),
        best_streak: Math.max(0, Math.round(payload.bestStreak)),
        duration_ms: Math.max(0, Math.round(payload.durationMs)),
        nickname: payload.nickname,
        classroom_code: payload.classroomCode || undefined,
        meta: payload.meta ?? {},
        ghost_timeline: payload.ghostTimeline,
      }),
    });
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
      return { savedOnline: false, error: String(errBody.detail ?? 'Erro ao salvar') };
    }
    const data = await res.json();
    if (data.player_token) {
      saveLocalPassport({
        playerId: passport?.playerId ?? '',
        playerToken: String(data.player_token),
        nickname: payload.nickname,
        classroomCode: payload.classroomCode ?? passport?.classroomCode ?? null,
        avatarSigil: passport?.avatarSigil ?? 'archer',
      });
    }
    return {
      savedOnline: true,
      rank: Number(data.rank ?? 1),
      ghostSaved: Boolean(data.ghost_saved),
    };
  } catch {
    return { savedOnline: false };
  }
}

export async function fetchArcadeLeaderboard(
  gameSlug: ArcadeGameSlug,
  options: {
    mode?: ArcadeMode | 'all';
    seed?: string;
    classroomCode?: string | null;
    limit?: number;
  } = {},
): Promise<{ entries: ArcadeLeaderboardRow[]; online: boolean }> {
  if (!isArcadeOnlineEnabled()) return { entries: [], online: false };

  const params = new URLSearchParams();
  if (options.mode) params.set('mode', options.mode);
  if (options.seed) params.set('seed', options.seed);
  if (options.classroomCode) params.set('classroom_code', options.classroomCode);
  if (options.limit) params.set('limit', String(options.limit));

  try {
    const res = await fetch(`${getApiBase()}/api/v1/games/${gameSlug}/leaderboard?${params.toString()}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const raw = Array.isArray(data.entries) ? data.entries : [];
    const entries: ArcadeLeaderboardRow[] = raw.map((r: Record<string, unknown>) => ({
      rank: Number(r.rank ?? 0),
      id: Number(r.id ?? 0),
      nickname: String(r.nickname ?? 'Viajante'),
      classroomCode: r.classroom_code ? String(r.classroom_code) : null,
      mode: String(r.mode ?? 'classic'),
      seed: String(r.seed ?? ''),
      score: Number(r.score ?? 0),
      waveOrFloor: Number(r.wave_or_floor ?? 1),
      mathCorrect: Number(r.math_correct ?? 0),
      mathTotal: Number(r.math_total ?? 0),
      bestStreak: Number(r.best_streak ?? 0),
      durationMs: Number(r.duration_ms ?? 0),
      meta: (r.meta as Record<string, unknown>) ?? {},
      createdAt: String(r.created_at ?? ''),
    }));
    return { entries, online: true };
  } catch {
    return { entries: [], online: false };
  }
}

export async function publishSharedChallenge(
  gameSlug: ArcadeGameSlug,
  input: {
    title: string;
    payload: Record<string, unknown>;
    parScore: number;
    parDurationMs: number;
    nickname: string;
  },
): Promise<{ shortCode: string; shareUrl: string } | { error: string }> {
  const passport = loadLocalPassport();
  try {
    const res = await fetch(`${getApiBase()}/api/v1/games/${gameSlug}/challenges`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(passport?.playerToken ? { 'X-Arcade-Token': passport.playerToken } : {}),
      },
      body: JSON.stringify({
        title: input.title,
        payload: input.payload,
        par_score: Math.round(input.parScore),
        par_duration_ms: Math.round(input.parDurationMs),
        nickname: input.nickname,
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Servidor indisponível.' }));
      return { error: String(err.detail ?? 'Erro ao publicar desafio.') };
    }
    const data = await res.json();
    return {
      shortCode: String(data.short_code),
      shareUrl: String(data.share_url),
    };
  } catch {
    return { error: 'Servidor offline — não foi possível publicar a Cidadela.' };
  }
}

export async function fetchSharedChallenge(
  gameSlug: ArcadeGameSlug,
  shortCode: string,
): Promise<SharedChallengeRecord | null> {
  try {
    const res = await fetch(
      `${getApiBase()}/api/v1/games/${gameSlug}/challenges/${encodeURIComponent(shortCode.trim().toUpperCase())}`,
    );
    if (!res.ok) return null;
    const d = await res.json();
    return {
      shortCode: String(d.short_code),
      gameSlug: String(d.game_slug),
      authorNickname: String(d.author_nickname ?? 'Arquiteto'),
      title: String(d.title ?? 'Cidadela'),
      payload: (d.payload as Record<string, unknown>) ?? {},
      parScore: Number(d.par_score ?? 0),
      parDurationMs: Number(d.par_duration_ms ?? 0),
      playsCount: Number(d.plays_count ?? 1),
      clearsCount: Number(d.clears_count ?? 0),
    };
  } catch {
    return null;
  }
}
