import { describe, expect, it } from 'vitest';
import { MAX_LINEAGE, type PlantState, type StemNode } from '../core';
import { allFixtures } from '../core/fixtures';
import { createSeedling, applyAction, tick } from './index';
import { buildTree } from './growth';
import { good, leaves, run, species, tend, valid, water } from './testing';

const info = {
  id: 'seedlingTest',
  name: 'Pip',
  grower: { id: 'player1', displayName: 'Sam' },
  plantedAt: Date.UTC(2026, 11, 28),
  generation: 0,
  lineage: [],
};
const genes = allFixtures.healthy.genes;
const sprout = () => valid(createSeedling(species, genes, info));

describe('createSeedling', () => {
  it('makes a small, growing plant', () => {
    const p = sprout();
    expect(p.structure.nodes).toHaveLength(3);
    expect(p.structure.nodes.filter((n) => n.bud === 'tip')).toHaveLength(1);
    expect(p.condition.hoursUnattended).toBe(0);
    expect(p).toMatchObject({ ageHours: 0, growerId: 'player1', speciesId: species.id });
  });

  it('is deterministic and copies its inputs', () => {
    const lineage = Array.from({ length: MAX_LINEAGE + 2 }, (_, i) => ({
      plantId: `p${i}`,
      plantName: `P${i}`,
      growerId: 'g',
      growerName: 'G',
    }));
    const a = valid(createSeedling(species, genes, { ...info, lineage }));
    expect(a).toEqual(createSeedling(species, genes, { ...info, lineage }));
    expect(a.lineage).toHaveLength(MAX_LINEAGE);
    expect(a.genes).not.toBe(genes);
    expect(a.lineage[0]).not.toBe(lineage[0]);
  });
});

describe('growth', () => {
  const week = tend(sprout(), good, 24 * 8);

  it('adds nodes, unfurls leaves and lengthens stems', () => {
    expect(week.structure.nodes.length).toBeGreaterThan(8);
    expect(leaves(week).filter((l) => l.size === 1).length).toBeGreaterThan(5);
    expect(week.structure.nodes.every((n) => n.parent === null || n.length > 0)).toBe(true);
  });

  it('shows something new every day', () => {
    let p = sprout();
    for (let day = 0; day < 5; day++) {
      const next = tend(p, good, 24);
      expect(next.structure.nextNodeId).toBeGreaterThan(p.structure.nextNodeId);
      p = next;
    }
  });

  it('branches more with a higher branching gene', () => {
    const tips = (branching: number) => {
      let total = 0;
      for (let seed = 1; seed <= 8; seed++) {
        const p = createSeedling(species, { ...genes, seed, branching }, info);
        total += tend(p, good, 24 * 12).structure.nodes.filter((n) => n.bud === 'tip').length;
      }
      return total;
    };
    expect(tips(1)).toBeGreaterThan(tips(0));
  });

  it('never exceeds the species node limit', () => {
    const full = tend(allFixtures.largest, good, 24 * 4);
    expect(full.structure.nodes).toHaveLength(species.growth.maxNodes);
    const nearly = structuredClone(allFixtures.largest);
    nearly.structure.nodes.pop();
    expect(tend(nearly, good, 24 * 4).structure.nodes.length).toBeLessThanOrEqual(200);
  });

  it('bends new growth toward the light', () => {
    const tipX = (lightSide: -1 | 1) => {
      let p = createSeedling(species, { ...genes, phototropism: 1 }, info);
      for (let day = 0; day < 6; day++) {
        p = tick(water(p), { light: 0.55, lightSide }, species, 24);
      }
      return meanNewX(valid(p));
    };
    expect(tipX(1)).toBeGreaterThan(tipX(-1));
  });

  it('turns to the other side when the pot is rotated', () => {
    const rotated = valid(applyAction(week, { type: 'rotate' }, species));
    expect(rotated.pot.facing).toBe(-1);
    expect(rotated.structure).toEqual(week.structure);
    const back = valid(applyAction(rotated, { type: 'rotate' }, species));
    expect(back.pot.facing).toBe(1);
    expect(back.structure).toEqual(week.structure);
  });
});

/** Average horizontal position of nodes grown after the seedling. */
function meanNewX(plant: PlantState): number {
  const { byId, direction } = buildTree(plant.structure.nodes);
  const x = (n: StemNode): number =>
    n.parent === null
      ? 0
      : x(byId.get(n.parent) as StemNode) + n.length * Math.sin(direction.get(n.id) as number);
  const grown = plant.structure.nodes.filter((n) => n.id > 2);
  return grown.reduce((sum, n) => sum + x(n), 0) / grown.length;
}

describe('light', () => {
  it('follows the position gradually', () => {
    const start = water(allFixtures.healthy);
    const moved = run(start, { light: 0.95, lightSide: 1 }, 3);
    expect(moved.condition.lightExposure).toBeGreaterThan(start.condition.lightExposure);
    expect(moved.condition.lightExposure).toBeLessThan(0.95);
  });
});
