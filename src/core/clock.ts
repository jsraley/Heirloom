/**
 * Game clock. Everything that needs "now" takes a Clock, so dev tools can
 * speed time up and tests can control it.
 */
export interface Clock {
  /** Game time now, epoch ms. Runs `multiplier` times faster than real time. */
  now(): number;
  readonly multiplier: number;
  /** Change speed from this moment on, without jumping. */
  setMultiplier(multiplier: number): void;
  /** Jump forward by `ms` of game time (dev "skip 6 hours"). */
  skip(ms: number): void;
}

export interface ClockOptions {
  /** Real time source, epoch ms. Defaults to Date.now. */
  realNow?: () => number;
  multiplier?: number;
}

export function createClock(options: ClockOptions = {}): Clock {
  const realNow = options.realNow ?? Date.now;
  let multiplier = options.multiplier ?? 1;
  // Game time = anchorGame + (real - anchorReal) * multiplier
  let anchorReal = realNow();
  let anchorGame = anchorReal;
  const now = () => anchorGame + (realNow() - anchorReal) * multiplier;
  return {
    now,
    get multiplier() {
      return multiplier;
    },
    setMultiplier(m) {
      if (!(m > 0)) throw new Error('Clock multiplier must be positive');
      anchorGame = now();
      anchorReal = realNow();
      multiplier = m;
    },
    skip(ms) {
      if (ms < 0) throw new Error('Clock cannot skip backwards');
      anchorGame += ms;
    },
  };
}

export const HOUR_MS = 60 * 60 * 1000;
