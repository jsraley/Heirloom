import { describe, expect, it } from 'vitest';
import { allFixtures } from '../core/fixtures';
import { dark, good, run, tend } from './testing';

const flowers = (p: typeof allFixtures.healthy) =>
  p.structure.nodes.flatMap((n) => (n.flower ? [n.flower] : []));

describe('flowering', () => {
  const mature = allFixtures.healthy;

  it('blooms when a mature plant stays well long enough', () => {
    const early = tend(mature, good, 6);
    expect(early.flowering.progress).toBeGreaterThan(0.3);
    expect(flowers(early)).toHaveLength(0);
    const bloomed = tend(mature, good, 48);
    expect(bloomed.flowering).toEqual({ progress: 1, bloomCount: 1 });
    expect(flowers(bloomed).length).toBeGreaterThan(0);
    expect(flowers(bloomed).every((f) => f.openness === 1)).toBe(true);
  });

  it('fades, then can bloom again', () => {
    const after = tend(mature, good, 24 * 5);
    expect(after.flowering.bloomCount).toBeGreaterThanOrEqual(1);
    const again = tend(mature, good, 24 * 9);
    expect(again.flowering.bloomCount).toBeGreaterThanOrEqual(2);
  });

  it('does not progress in poor conditions', () => {
    const p = tend(mature, dark, 72);
    expect(p.flowering.bloomCount).toBe(0);
    expect(p.flowering.progress).toBeLessThan(mature.flowering.progress);
  });

  it('does not happen to a young plant', () => {
    expect(run(allFixtures.seedling, good, 24).flowering.progress).toBe(0);
  });
});
