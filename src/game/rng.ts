/**
 * Random numbers as a pure function of a seed kept in the game state, so a
 * state and an action always give the same next state (mulberry32).
 */
export interface Roll {
  /** Uniform in [0, 1). */
  readonly value: number;
  /** Seed to store for the next roll. */
  readonly seed: number;
}

export function nextRandom(seed: number): Roll {
  const next = (seed + 0x6d2b79f5) >>> 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { value: ((t ^ (t >>> 14)) >>> 0) / 4294967296, seed: next };
}

/** A whole number from 0 to `count - 1`. */
export function randomIndex(seed: number, count: number): { index: number; seed: number } {
  const roll = nextRandom(seed);
  return { index: Math.floor(roll.value * count), seed: roll.seed };
}
