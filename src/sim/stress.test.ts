import { describe, expect, it } from 'vitest';
import { allFixtures, seedling } from '../core/fixtures';
import { applyAction } from './index';
import { blazing, dark, good, leaves, mean, run, species, tend, valid, water } from './testing';

const healthy = water(allFixtures.healthy);

describe('drought', () => {
  const dry = run(allFixtures.healthy, good, 42);

  it('droops the plant and slows it', () => {
    expect(dry.condition.stress.drought).toBeGreaterThan(0.6);
    expect(dry.condition.turgor).toBeLessThan(0.5);
    expect(dry.condition.vigor).toBeLessThan(0.6);
    expect(dry.condition.dormant).toBe(false);
  });

  it('recovers after watering', () => {
    const better = tend(water(dry), good, 48);
    expect(better.condition.stress.drought).toBe(0);
    expect(better.condition.turgor).toBeGreaterThan(0.95);
    expect(better.condition.vigor).toBeGreaterThan(0.85);
  });
});

describe('dormancy', () => {
  const asleep = run(allFixtures.healthy, good, 24 * 5);
  /** Leaves still on the nodes the plant had before it was neglected. */
  const oldLeaves = leaves({
    ...asleep,
    structure: {
      ...asleep.structure,
      nodes: asleep.structure.nodes.filter((n) => n.id < healthy.structure.nextNodeId),
    },
  });

  it('starts after about two days without care', () => {
    // The fixture was last cared for 3 hours ago.
    expect(run(allFixtures.healthy, good, 45).condition.dormant).toBe(false);
    expect(run(allFixtures.healthy, good, 46).condition.dormant).toBe(true);
    expect(asleep.condition.hoursUnattended).toBe(3 + 24 * 5);
  });

  it('happens when a three-day gap arrives in 6-hour chunks', () => {
    let p = water(allFixtures.healthy);
    for (let i = 0; i < 12; i++) p = run(p, good, 6);
    expect(p.condition.dormant).toBe(true);
    expect(p.condition.hoursUnattended).toBe(72);
  });

  it('counts the same hours however the ticks are split', () => {
    let p = water(allFixtures.healthy);
    for (let i = 0; i < 6; i++) p = run(p, good, 1);
    expect(p.condition.hoursUnattended).toBe(6);
    expect(p).toEqual(run(water(allFixtures.healthy), good, 6));
  });

  it('stops everything getting worse, however long the absence', () => {
    const muchLater = run(asleep, blazing, 24 * 365);
    expect(muchLater).toEqual({
      ...asleep,
      ageHours: asleep.ageHours + 24 * 365,
      condition: {
        ...asleep.condition,
        hoursUnattended: asleep.condition.hoursUnattended + 24 * 365,
      },
    });
  });

  it('costs some leaves but never all of them', () => {
    expect(oldLeaves.length).toBeLessThan(leaves(healthy).length);
    expect(oldLeaves.length).toBeGreaterThan(leaves(healthy).length / 2);
  });

  it('ends with watering, and the plant recovers and grows', () => {
    const woken = water(asleep);
    expect(woken.condition.dormant).toBe(false);
    const later = tend(woken, good, 72);
    expect(later.condition.dormant).toBe(false);
    expect(later.condition.turgor).toBeGreaterThan(0.95);
    expect(later.structure.nodes.length).toBeGreaterThan(asleep.structure.nodes.length);
  });

  it('does not return straight away after a single watering', () => {
    expect(run(water(asleep), good, 47).condition.dormant).toBe(false);
  });

  it.each([
    { type: 'water' },
    { type: 'rotate' },
    { type: 'repot' },
    { type: 'prune', nodeId: 20 },
  ] as const)('is ended by any care: $type', (action) => {
    const cared = valid(applyAction(asleep, action, species));
    expect(cared.condition.dormant).toBe(false);
    expect(cared.condition.hoursUnattended).toBe(0);
  });

  it('survives repeated neglect without dying', () => {
    let p = healthy;
    for (let i = 0; i < 12; i++) p = run(water(p), good, 24 * 7);
    expect(leaves(p).length).toBeGreaterThanOrEqual(3);
  });
});

describe('overwatering', () => {
  let soggy = healthy;
  for (let i = 0; i < 6; i++) soggy = run(water(water(soggy)), good, 12);

  it('yellows leaves', () => {
    expect(soggy.condition.stress.overwater).toBeGreaterThan(0.6);
    expect(mean(leaves(soggy).map((l) => l.yellowing))).toBeGreaterThan(0.2);
  });

  it('recovers once the soil dries', () => {
    const better = tend(soggy, good, 24 * 8);
    expect(better.condition.stress.overwater).toBeLessThan(0.1);
    expect(mean(leaves(better).map((l) => l.yellowing))).toBeLessThan(0.1);
  });
});

describe('low light', () => {
  const dim = tend(healthy, dark, 24 * 5);
  const lit = tend(healthy, good, 24 * 5);
  const newLengths = (p: typeof dim) =>
    p.structure.nodes
      .filter((n) => n.id >= healthy.structure.nextNodeId && n.bornAtHours > p.ageHours - 72)
      .map((n) => n.length);

  it('makes new growth leggy and slow', () => {
    expect(dim.condition.stress.lowLight).toBeGreaterThan(0.8);
    expect(mean(newLengths(dim))).toBeGreaterThan(1.4 * mean(newLengths(lit)));
    expect(dim.structure.nextNodeId).toBeLessThan(lit.structure.nextNodeId);
  });

  it('recovers in better light', () => {
    const better = tend(dim, good, 24 * 4);
    expect(better.condition.stress.lowLight).toBe(0);
    expect(better.condition.vigor).toBeGreaterThan(0.85);
  });
});

describe('high light', () => {
  const burnt = tend(healthy, blazing, 24 * 5);

  it('scorches leaves', () => {
    expect(burnt.condition.stress.highLight).toBeGreaterThan(0.8);
    expect(mean(leaves(burnt).map((l) => l.scorch))).toBeGreaterThan(0.5);
    expect(leaves(burnt).length).toBeGreaterThanOrEqual(3);
  });

  it('recovers in gentler light', () => {
    const better = tend(burnt, good, 24 * 14);
    expect(better.condition.stress.highLight).toBe(0);
    expect(mean(leaves(better).map((l) => l.scorch))).toBeLessThan(0.2);
  });
});

describe('root-bound', () => {
  // A seedling in its small pot, left long enough for the roots to fill it.
  const cramped = tend(seedling, good, 24 * 30);

  it('fills the pot, shows roots and slows growth', () => {
    expect(cramped.structure.rootFullness).toBeGreaterThan(1);
    expect(cramped.condition.stress.rootBound).toBeGreaterThan(0.3);
    expect(cramped.condition.vigor).toBeLessThan(0.85);
  });

  it('recovers after repotting', () => {
    const repotted = valid(applyAction(cramped, { type: 'repot' }, species));
    expect(repotted.pot.size).toBe(2);
    expect(repotted.structure.rootFullness).toBeLessThan(0.9);
    const better = tend(repotted, good, 48);
    expect(better.condition.stress.rootBound).toBe(0);
    expect(better.condition.vigor).toBeGreaterThan(cramped.condition.vigor);
  });

  it('trims the roots once the pot cannot get bigger', () => {
    const big = { ...structuredClone(cramped), pot: { size: 5, facing: 1 as const } };
    const repotted = valid(applyAction(big, { type: 'repot' }, species));
    expect(repotted.pot.size).toBe(5);
    expect(repotted.structure.rootFullness).toBeCloseTo(0.6 * big.structure.rootFullness);
  });
});
