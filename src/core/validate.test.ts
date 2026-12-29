import { describe, expect, it } from 'vitest';
import { healthy } from './fixtures/plants';
import { validatePlant } from './validate';

const broken = (f: (p: typeof healthy) => void) => {
  const p = structuredClone(healthy);
  f(p);
  return validatePlant(p);
};

describe('validatePlant', () => {
  it('accepts a healthy plant', () => {
    expect(validatePlant(healthy)).toEqual([]);
  });

  it('catches a missing parent', () => {
    expect(broken((p) => (p.structure.nodes[3]!.parent = 9999)).join()).toMatch(/missing parent/);
  });

  it('catches two roots', () => {
    expect(broken((p) => (p.structure.nodes[3]!.parent = null)).join()).toMatch(/exactly 1 root/);
  });

  it('catches duplicate ids', () => {
    expect(broken((p) => (p.structure.nodes[3]!.id = 2)).join()).toMatch(/duplicate/);
  });

  it('catches cycles', () => {
    const problems = broken((p) => {
      p.structure.nodes[1]!.parent = p.structure.nodes[2]!.id;
    });
    expect(problems.join()).toMatch(/cycle/);
  });

  it('catches out-of-range values', () => {
    expect(broken((p) => (p.condition.turgor = 1.5)).join()).toMatch(/turgor/);
    expect(broken((p) => (p.genes.leafSize = -0.1)).join()).toMatch(/leafSize/);
  });

  it('catches ids at or above nextNodeId', () => {
    expect(broken((p) => (p.structure.nextNodeId = 1)).join()).toMatch(/nextNodeId/);
  });
});
