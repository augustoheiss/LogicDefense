/**
 * Heiss-Lab Arcade SDK — Chrono-Ghost Recorder & Smooth Interpolator
 * Keyframe tuple: [elapsedMs, row, col, power, eventCode?]
 * eventCode: 0 = step, 1 = buff, 2 = kill, 3 = boss, 4 = portal
 */

export type GhostKeyframe = [number, number, number, number, number?];

export interface ChronoGhost {
  ghostId: string;
  nickname: string;
  finalScore: number;
  timeline: GhostKeyframe[];
  color: string;
}

export interface SampledGhostPose {
  ghostId: string;
  nickname: string;
  row: number;
  col: number;
  power: number;
  finished: boolean;
  color: string;
}

const MAX_KEYFRAMES = 220;

export class GhostRecorder {
  private startMs: number;
  private frames: GhostKeyframe[] = [];

  constructor(startRow: number, startCol: number, startPower: number) {
    this.startMs = performance.now();
    this.frames.push([0, startRow, startCol, Math.round(startPower), 0]);
  }

  public record(row: number, col: number, power: number, eventCode: number = 0): void {
    const dt = Math.max(0, Math.round(performance.now() - this.startMs));
    const prev = this.frames[this.frames.length - 1];
    if (prev && prev[1] === row && prev[2] === col && prev[3] === Math.round(power) && eventCode === 0) {
      return;
    }
    this.frames.push([dt, row, col, Math.round(power), eventCode]);
    if (this.frames.length > MAX_KEYFRAMES) {
      // Keep start, decimate middle evenly, preserve latest
      const decimated: GhostKeyframe[] = [this.frames[0]];
      for (let i = 1; i < this.frames.length - 1; i += 2) {
        decimated.push(this.frames[i]);
      }
      decimated.push(this.frames[this.frames.length - 1]);
      this.frames = decimated;
    }
  }

  public exportTimeline(): GhostKeyframe[] {
    return this.frames.slice();
  }
}

export function sampleGhostAt(ghost: ChronoGhost, elapsedMs: number): SampledGhostPose | null {
  const tl = ghost.timeline;
  if (!tl || tl.length === 0) return null;

  if (elapsedMs <= tl[0][0]) {
    return {
      ghostId: ghost.ghostId,
      nickname: ghost.nickname,
      row: tl[0][1],
      col: tl[0][2],
      power: tl[0][3],
      finished: false,
      color: ghost.color,
    };
  }

  const last = tl[tl.length - 1];
  if (elapsedMs >= last[0]) {
    return {
      ghostId: ghost.ghostId,
      nickname: ghost.nickname,
      row: last[1],
      col: last[2],
      power: last[3],
      finished: true,
      color: ghost.color,
    };
  }

  // Binary search bracket
  let lo = 0;
  let hi = tl.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (tl[mid][0] <= elapsedMs) lo = mid;
    else hi = mid;
  }

  const a = tl[lo];
  const b = tl[hi];
  const span = Math.max(1, b[0] - a[0]);
  // Quick crisp step glide over last 240ms of the interval so ghosts move tile-by-tile naturally
  const moveWindow = Math.min(span, 260);
  const localT = Math.max(0, Math.min(1, (elapsedMs - (b[0] - moveWindow)) / moveWindow));
  const smooth = localT * localT * (3 - 2 * localT);

  return {
    ghostId: ghost.ghostId,
    nickname: ghost.nickname,
    row: a[1] + (b[1] - a[1]) * smooth,
    col: a[2] + (b[2] - a[2]) * smooth,
    power: localT > 0.5 ? b[3] : a[3],
    finished: false,
    color: ghost.color,
  };
}

export const GHOST_PALETTE = ['#38bdf8', '#fbbf24', '#c084fc'] as const;
