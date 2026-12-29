import { describe, expect, it } from 'vitest';
import { validatePlant } from '../validate';
import { MAX_LINEAGE, isLeafShape } from '../types';
import { allFixtures, buildVine, fixtureGenes, healthy, largest } from './plants';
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
    expect(f.dormant.condition.hoursUnattended).toBeGreaterThan(
      fixtureSpecies.needs.dormancyAfterHours,
    );
    expect(f.flowering.structure.nodes.some((n) => n.flower)).toBe(true);
    expect(f.seedling.structure.nodes.length).toBeLessThan(10);
  });

  it('are deterministic', () => {
    const a = buildVine({ mainNodes: 20, branches: [{ at: 6, nodes: 8 }], internode: 2.6 });
    const b = buildVine({ mainNodes: 20, branches: [{ at: 6, nodes: 8 }], internode: 2.6 });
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

  it('largest hits every size limit', () => {
    expect(largest.structure.nodes).toHaveLength(fixtureSpecies.growth.maxNodes);
    expect(largest.lineage).toHaveLength(MAX_LINEAGE);
    expect(largest.structure.nodes.filter((n) => n.bud === 'tip').length).toBeGreaterThan(5);
    expect(largest.structure.nodes.filter((n) => n.flower).length).toBeGreaterThan(5);
    expect(largest.genes.variegation.pattern).not.toBe('none');
  });

  it('largest is not artificially easy to compress', () => {
    const leaves = largest.structure.nodes.flatMap((n) => (n.leaf ? [n.leaf] : []));
    const distinct = (f: (l: (typeof leaves)[number]) => number) =>
      new Set(leaves.map((l) => f(l).toFixed(2))).size;
    expect(distinct((l) => l.health)).toBeGreaterThan(30);
    expect(distinct((l) => l.size)).toBeGreaterThan(30);
    expect(leaves.some((l) => l.yellowing > 0)).toBe(true);
    expect(leaves.some((l) => l.scorch > 0)).toBe(true);
    const names = largest.lineage.map((a) => a.plantName);
    expect(new Set(names).size).toBe(names.length);
  });

  it('fixture species uses only known leaf shapes', () => {
    expect(fixtureSpecies.genes.leafShapes.every(isLeafShape)).toBe(true);
  });
});
