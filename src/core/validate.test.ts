import { describe, expect, it } from 'vitest';
import { allFixtures, healthy } from './fixtures/plants';
import { fixtureSpecies } from './fixtures/species';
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

  it('catches NaN and non-finite numbers', () => {
    expect(broken((p) => (p.ageHours = NaN)).join()).toMatch(/ageHours/);
    expect(broken((p) => (p.condition.hoursUnattended = -1)).join()).toMatch(/hoursUnattended/);
    expect(broken((p) => (p.generation = NaN)).join()).toMatch(/generation/);
    expect(broken((p) => (p.generation = 1.5)).join()).toMatch(/generation/);
    expect(broken((p) => (p.pot.size = NaN)).join()).toMatch(/pot.size/);
    expect(broken((p) => (p.flowering.bloomCount = NaN)).join()).toMatch(/bloomCount/);
    expect(broken((p) => (p.structure.rootFullness = Infinity)).join()).toMatch(/rootFullness/);
    expect(broken((p) => (p.structure.nodes[2]!.angle = NaN)).join()).toMatch(/angle/);
    expect(broken((p) => (p.structure.nodes[2]!.bornAtHours = NaN)).join()).toMatch(/bornAtHours/);
    expect(broken((p) => (p.structure.nodes[2]!.length = NaN)).join()).toMatch(/length/);
  });

  it('catches dormancy that contradicts hoursUnattended', () => {
    expect(
      broken((p) => {
        p.condition.dormant = true;
        p.condition.hoursUnattended = 0;
      }).join(),
    ).toMatch(/dormant/);
    const early = structuredClone(healthy);
    early.condition.dormant = true;
    early.condition.hoursUnattended = 10;
    expect(validatePlant(early)).toEqual([]);
    expect(validatePlant(early, fixtureSpecies).join()).toMatch(/dormancyAfterHours/);
  });

  it('accepts every fixture with its species', () => {
    for (const p of Object.values(allFixtures))
      expect(validatePlant(p, fixtureSpecies)).toEqual([]);
  });
});
