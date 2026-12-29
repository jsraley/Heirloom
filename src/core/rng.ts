/**
 * Seeded, deterministic random numbers (mulberry32).
 * The sim, species and fixtures must use this, never Math.random, so the same
 * inputs always produce the same plant.
 */
export interface Rng {
  /** Float in [0, 1). */
  next(): number;
  /** Float in [min, max). */
  range(min: number, max: number): number;
  /** Integer in [min, max] inclusive. */
  int(min: number, max: number): number;
  /** True with probability p. */
  chance(p: number): boolean;
  /** Uniform pick from a non-empty array. */
  pick<T>(items: readonly T[]): T;
  /** An independent generator derived from this one (for sub-systems). */
  fork(): Rng;
  /** Current internal state, to save and resume exactly. */
  state(): number;
}

export function rng(seed: number): Rng {
  let s = seed >>> 0;
  const next = (): number => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const self: Rng = {
    next,
    range: (min, max) => min + next() * (max - min),
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    chance: (p) => next() < p,
    pick: (items) => {
      if (items.length === 0) throw new Error('rng.pick: empty array');
      return items[Math.floor(next() * items.length)] as (typeof items)[number];
    },
    fork: () => rng(Math.floor(next() * 4294967296)),
    state: () => s,
  };
  return self;
}

/**
 * Keyed randomness for the simulation.
 *
 * The sim must never draw from a shared random stream: one 6-hour tick and six
 * 1-hour ticks would draw in a different order and grow different plants.
 * Instead, each decision gets one fixed value from fixed keys.
 *
 * That fixed value must be compared against something CUMULATIVE, never a
 * per-tick chance. `randomFor(...) < rate * dtHours` is wrong: a 6-hour tick
 * and six 1-hour ticks give different answers. Instead, accumulate and compare
 * once to a fixed threshold:
 *
 *   node.budPressure += branchRate * vigor * dtHours;
 *   const threshold = -Math.log(1 - randomFor(plant.genes.seed, node.id, DECISION.branch));
 *   if (node.budPressure >= threshold) breakBud(node);
 *
 * (An exponential threshold makes this behave like a constant hazard rate.)
 * Key decisions by things that don't depend on tick size (seed, node id, a
 * decision tag, an event count), never by tick number.
 */
export function randomFor(...keys: number[]): number {
  return rngFor(...keys).next();
}

/** A generator seeded from fixed keys, for decisions needing several values. */
export function rngFor(...keys: number[]): Rng {
  let h = 0x9e3779b9;
  for (const k of keys) {
    // Mix each key in (murmur3 finaliser steps), so nearby keys diverge.
    h ^= Math.imul((k >>> 0) ^ Math.floor(k / 4294967296), 0xcc9e2d51);
    h = Math.imul((h << 13) | (h >>> 19), 5) + 0xe6546b64;
    h ^= h >>> 16;
    h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13;
  }
  return rng(h >>> 0);
}

/** Stable 32-bit hash of a string (FNV-1a), for deriving seeds from ids. */
export function hashString(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
