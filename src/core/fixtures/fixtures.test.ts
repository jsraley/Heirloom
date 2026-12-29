import { describe, expect, it } from 'vitest';
import { validatePlant } from '../validate';
import { allFixtures, buildVine, fixtureGenes, healthy } from './plants';
import { fixtureSpecies } from './species';

describe('fixtures', () => {
  it.each(Object.entries(allFixtures))('%s is a valid plant', (_name, plant) => {
    expect(validatePlant(plant)).toEqual([]);
  });

  it('use the fixture species', () => {
    for (const p of Object.values(allFixtures)) expect(p.speciesId).toBe(fixtureSpecies.id);
  });

  it('cover every stress signal and special state', () => {
    const f = allFixtures;
    expect(f.thirsty.condition.stress.drought).toBeGreaterThan(0.5);
    expect(f.overwatered.condition.stress.overwater).toBeGreaterThan(0.5);
    expect(f.leggy.condition.stress.lowLight).toBeGreaterThan(0.5);
    expect(f.scorched.condition.stress.highLight).toBeGreaterThan(0.5);
    expect(f.rootBound.structure.rootFullness).toBeGreaterThanOrEqual(1);
    expect(f.dormant.condition.dormant).toBe(true);
    expect(f.flowering.structure.nodes.some((n) => n.flower)).toBe(true);
    expect(f.seedling.structure.nodes.length).toBeLessThan(10);
  });

  it('are deterministic', () => {
    const a = buildVine({ mainNodes: 20, branch: { at: 6, nodes: 8 }, internode: 2.6 });
    const b = buildVine({ mainNodes: 20, branch: { at: 6, nodes: 8 }, internode: 2.6 });
    expect(a).toEqual(b);
    expect(healthy.structure).toEqual(a.structure);
  });

  it('have tips to grow from', () => {
    for (const p of Object.values(allFixtures)) {
      expect(p.structure.nodes.some((n) => n.bud === 'tip')).toBe(true);
    }
  });

  it('share sensible base genes', () => {
    expect(healthy.genes).toEqual(fixtureGenes);
  });

  it('leaves every leaf full size when unfurling is 0', () => {
    const vine = buildVine({ mainNodes: 10, internode: 2, unfurling: 0 });
    const sizes = vine.structure.nodes.flatMap((n) => (n.leaf ? [n.leaf.size] : []));
    expect(sizes).toHaveLength(10);
    expect(sizes.every((s) => s === 1)).toBe(true);
  });
});
