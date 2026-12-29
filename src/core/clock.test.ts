import { describe, expect, it } from 'vitest';
import { createClock, HOUR_MS } from './clock';

const fakeTime = (start = 1_000_000) => {
  let t = start;
  return { realNow: () => t, advance: (ms: number) => (t += ms) };
};

describe('clock', () => {
  it('follows real time at multiplier 1', () => {
    const time = fakeTime();
    const clock = createClock({ realNow: time.realNow });
    const start = clock.now();
    time.advance(5000);
    expect(clock.now() - start).toBe(5000);
  });

  it('speeds up with a multiplier, without jumping when changed', () => {
    const time = fakeTime();
    const clock = createClock({ realNow: time.realNow });
    time.advance(1000);
    const before = clock.now();
    clock.setMultiplier(60);
    expect(clock.now()).toBe(before);
    time.advance(1000);
    expect(clock.now() - before).toBe(60_000);
  });

  it('skips forward', () => {
    const clock = createClock({ realNow: fakeTime().realNow });
    const before = clock.now();
    clock.skip(6 * HOUR_MS);
    expect(clock.now() - before).toBe(6 * HOUR_MS);
  });

  it('rejects invalid use', () => {
    const clock = createClock({ realNow: fakeTime().realNow });
    expect(() => clock.skip(-1)).toThrow();
    expect(() => clock.setMultiplier(0)).toThrow();
  });
});

describe('clock input checks', () => {
  it('rejects NaN and infinite skips without breaking the clock', () => {
    const clock = createClock({ realNow: fakeTime().realNow });
    const before = clock.now();
    expect(() => clock.skip(NaN)).toThrow();
    expect(() => clock.skip(Infinity)).toThrow();
    expect(clock.now()).toBe(before);
  });

  it('rejects bad multipliers, including at creation', () => {
    expect(() => createClock({ multiplier: 0 })).toThrow();
    expect(() => createClock({ multiplier: -1 })).toThrow();
    expect(() => createClock({ multiplier: NaN })).toThrow();
    const clock = createClock({ realNow: fakeTime().realNow });
    expect(() => clock.setMultiplier(Infinity)).toThrow();
    expect(() => clock.setMultiplier(NaN)).toThrow();
  });
});
