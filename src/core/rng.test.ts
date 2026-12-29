import { describe, expect, it } from 'vitest';
import { hashString, randomFor, rng, rngFor } from './rng';

describe('rng', () => {
  it('is deterministic for a seed', () => {
    const a = rng(99);
    const b = rng(99);
    const seqA = Array.from({ length: 20 }, () => a.next());
    const seqB = Array.from({ length: 20 }, () => b.next());
    expect(seqA).toEqual(seqB);
  });

  it('differs across seeds', () => {
    expect(rng(1).next()).not.toEqual(rng(2).next());
  });

  it('stays within bounds', () => {
    const r = rng(5);
    for (let i = 0; i < 1000; i++) {
      const f = r.next();
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(1);
      const n = r.int(3, 7);
      expect(n).toBeGreaterThanOrEqual(3);
      expect(n).toBeLessThanOrEqual(7);
      expect(Number.isInteger(n)).toBe(true);
    }
  });

  it('resumes exactly from saved state', () => {
    const a = rng(7);
    a.next();
    a.next();
    const resumed = rng(a.state());
    expect(resumed.next()).toEqual(a.next());
  });

  it('forks into a deterministic independent stream', () => {
    const f1 = rng(3).fork();
    const f2 = rng(3).fork();
    expect(f1.next()).toEqual(f2.next());
  });

  it('pick throws on empty arrays', () => {
    expect(() => rng(1).pick([])).toThrow();
  });
});

describe('hashString', () => {
  it('is stable and unsigned', () => {
    expect(hashString('heirloom')).toEqual(hashString('heirloom'));
    expect(hashString('a')).not.toEqual(hashString('b'));
    expect(hashString('x')).toBeGreaterThanOrEqual(0);
  });
});

describe('randomFor / rngFor', () => {
  it('gives the same value for the same keys, however often it is asked', () => {
    expect(randomFor(1234, 7, 2)).toEqual(randomFor(1234, 7, 2));
    expect(rngFor(5, 6).next()).toEqual(rngFor(5, 6).next());
  });

  it('differs when any key changes, including key order', () => {
    const base = randomFor(1234, 7, 2);
    expect(randomFor(1235, 7, 2)).not.toEqual(base);
    expect(randomFor(1234, 8, 2)).not.toEqual(base);
    expect(randomFor(1234, 7, 3)).not.toEqual(base);
    expect(randomFor(7, 1234, 2)).not.toEqual(base);
  });

  it('is roughly uniform across neighbouring node ids', () => {
    const values = Array.from({ length: 2000 }, (_, id) => randomFor(42, id, 1));
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    expect(mean).toBeGreaterThan(0.45);
    expect(mean).toBeLessThan(0.55);
    expect(values.every((v) => v >= 0 && v < 1)).toBe(true);
    const below = values.filter((v) => v < 0.1).length / values.length;
    expect(below).toBeGreaterThan(0.07);
    expect(below).toBeLessThan(0.13);
  });

  it('does not depend on the order decisions are asked in', () => {
    const forward = [1, 2, 3].map((id) => randomFor(9, id));
    const backward = [3, 2, 1].map((id) => randomFor(9, id)).reverse();
    expect(forward).toEqual(backward);
  });
});

describe('the documented cumulative pattern', () => {
  // Mirrors the example in rng.ts: accumulate pressure, compare once to a fixed threshold.
  const breaksWithin = (hours: number, step: number, rate: number, nodeId: number) => {
    const threshold = -Math.log(1 - randomFor(42, nodeId, 1));
    let pressure = 0;
    for (let t = 0; t < hours; t += step) {
      pressure += rate * step;
      if (pressure >= threshold) return true;
    }
    return false;
  };

  it('gives the same outcome for one long tick and many short ones', () => {
    for (let id = 0; id < 200; id++) {
      expect(breaksWithin(6, 6, 0.1, id)).toBe(breaksWithin(6, 1, 0.1, id));
    }
  });
});
