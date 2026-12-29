import { describe, expect, it } from 'vitest';
import { type Environment, type PlantState } from '../core';
import { allFixtures } from '../core/fixtures';
import { tick } from './index';
import { blazing, dark, good, species, valid, water } from './testing';

const environments: Record<string, Environment> = {
  good,
  dark,
  blazing,
  leftWindow: { light: 0.6, lightSide: -1 },
};

/** Watered first, so most cases actually grow and don't just dry out. */
const start = (p: PlantState) => water(p);

function split(plant: PlantState, env: Environment, dt: number, count: number): PlantState {
  let p = plant;
  for (let i = 0; i < count; i++) p = tick(p, env, species, dt);
  return valid(p);
}

/** Same structure and state, with numbers equal within a small tolerance. */
function expectClose(actual: unknown, expected: unknown, path = 'plant'): void {
  if (typeof expected === 'number') {
    expect(Math.abs((actual as number) - expected), path).toBeLessThan(1e-6);
  } else if (expected !== null && typeof expected === 'object') {
    expect(Object.keys(actual as object), path).toEqual(Object.keys(expected));
    for (const [k, v] of Object.entries(expected)) {
      expectClose((actual as Record<string, unknown>)[k], v, `${path}.${k}`);
    }
  } else {
    expect(actual, path).toEqual(expected);
  }
}

describe.each(Object.entries(allFixtures))('%s', (_name, fixture) => {
  it.each(Object.entries(environments))('is deterministic in %s light', (_env, env) => {
    const plant = start(fixture);
    expect(tick(plant, env, species, 72)).toEqual(tick(plant, env, species, 72));
  });

  it.each(Object.entries(environments))('splits ticks evenly in %s light', (_env, env) => {
    const plant = start(fixture);
    expectClose(split(plant, env, 1, 6), valid(tick(plant, env, species, 6)));
    expectClose(split(plant, env, 1, 48), valid(tick(plant, env, species, 48)));
  });

  it('splits ticks that do not line up with the step size', () => {
    const plant = start(fixture);
    const whole = valid(tick(plant, good, species, 30));
    expectClose(split(plant, good, 0.1, 300), whole);
    expectClose(split(plant, good, 30 / 7, 7), whole);
  });

  it('never mutates its input', () => {
    const before = structuredClone(fixture);
    tick(fixture, good, species, 100);
    expect(fixture).toEqual(before);
  });
});

describe('tick', () => {
  it('splits a week of tending, with growth and branching, identically', () => {
    let a = allFixtures.seedling;
    let b = allFixtures.seedling;
    for (let day = 0; day < 7; day++) {
      a = tick(water(a), good, species, 24);
      b = split(water(b), good, 1, 24);
    }
    expect(a.structure.nodes.length).toBeGreaterThan(allFixtures.seedling.structure.nodes.length);
    expectClose(b, valid(a));
  });

  it('does not depend on the order of the node list', () => {
    const plant = start(allFixtures.healthy);
    const shuffled = structuredClone(plant);
    shuffled.structure.nodes.reverse();
    const byId = (p: PlantState) => [...p.structure.nodes].sort((x, y) => x.id - y.id);
    expect(byId(tick(shuffled, good, species, 48))).toEqual(byId(tick(plant, good, species, 48)));
  });

  it.each([0, -5, Number.NaN, Number.POSITIVE_INFINITY])('ignores a dt of %s', (dt) => {
    expect(tick(allFixtures.healthy, good, species, dt)).toEqual(allFixtures.healthy);
  });

  it('gives different seeds different plants', () => {
    const other = structuredClone(allFixtures.healthy);
    other.genes.seed = 99;
    const a = tick(water(allFixtures.healthy), good, species, 48);
    const b = tick(water(other), good, species, 48);
    expect(a.structure.nodes).not.toEqual(b.structure.nodes);
  });
});
