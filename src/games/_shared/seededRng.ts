/**
 * Heiss-Lab Arcade SDK — Deterministic Seeded PRNG (xmur3 + Mulberry32)
 * Guarantees byte-for-byte identical worlds across browsers for Daily Seeds,
 * Chrono-Ghosts, 1v1 WebRTC Duels, and Forge-a-Citadel Raid Links.
 */

export type RngFn = () => number;

function xmur3(str: string): () => number {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return function nextHash() {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  };
}

export function createSeededRng(seed: string): RngFn {
  const hashFn = xmur3(seed || 'heiss-lab-default');
  let a = hashFn();
  return function mulberry32(): number {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rngInt(rng: RngFn, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

export function rngPick<T>(rng: RngFn, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)];
}

export function rngShuffle<T>(rng: RngFn, arr: readonly T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Offline-safe BRT calendar day fallback seed when API is unreachable. */
export function computeFallbackDailySeed(gameSlug: string): { seed: string; dateBrt: string } {
  const now = new Date();
  // Shift to UTC-3 (America/Sao_Paulo)
  const brtMs = now.getTime() - 3 * 60 * 60 * 1000;
  const brt = new Date(brtMs);
  const y = brt.getUTCFullYear();
  const m = String(brt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(brt.getUTCDate()).padStart(2, '0');
  const dateBrt = `${y}-${m}-${d}`;
  const hash = xmur3(`heiss-lab-daily::${gameSlug}::${dateBrt}`)().toString(16).padStart(8, '0');
  return { seed: `daily-${dateBrt}-${hash}`, dateBrt };
}
