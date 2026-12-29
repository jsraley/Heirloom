import { describe, expect, it } from 'vitest';
import { hashString, rng } from './rng';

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
