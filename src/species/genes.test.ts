import { describe, expect, it } from 'vitest';
import {
  FORMAT_VERSION,
  MAX_LINEAGE,
  rng,
  validateGenes,
  type Genes,
  type PlantState,
  type SpeciesDef,
} from '../core';
import { allFixtures, fixtureGenes } from '../core/fixtures';
import { getSpecies, listSpecies, randomGenes, takeCutting } from './index';
import { MIN_VISIBLE_CHANGE, RARE_MUTATIONS, VARIEGATION_PATTERNS } from './mutations';

const vine = getSpecies('tumbleheart')!;

const NUMERIC = [
  'leafShape',
  'leafSize',
  'leafHue',
  'leafSaturation',
  'leafLightness',
  'bushiness',
  'branching',
  'phototropism',
] as const;

const parentPlant = (genes: Partial<Genes> = {}): PlantState => ({
  ...structuredClone(allFixtures.healthy),
  speciesId: vine.id,
  genes: { ...structuredClone(fixtureGenes), ...genes },
});

const withMutation = (mutation: Partial<SpeciesDef['mutation']>): SpeciesDef => ({
  ...vine,
  mutation: { ...vine.mutation, ...mutation },
});

describe('randomGenes', () => {
  const sample = Array.from({ length: 5000 }, (_, seed) => randomGenes(vine, rng(seed)));

  it('always passes validateGenes, for every species', () => {
    for (const species of listSpecies()) {
      for (let seed = 0; seed < 2000; seed++) {
        expect(validateGenes(randomGenes(species, rng(seed)))).toEqual([]);
      }
    }
  });

  it('starts with no mutations', () => {
    expect(sample.every((g) => g.mutations.length === 0)).toBe(true);
  });

  it('is rarely variegated, and then only moderately', () => {
    const variegated = sample.filter((g) => g.variegation.pattern !== 'none');
    expect(variegated.length / sample.length).toBeGreaterThan(0.04);
    expect(variegated.length / sample.length).toBeLessThan(0.08);
    for (const g of variegated) {
      expect(g.variegation.amount).toBeGreaterThanOrEqual(0.15);
      expect(g.variegation.amount).toBeLessThanOrEqual(0.5);
    }
    const plain = sample.filter((g) => g.variegation.pattern === 'none');
    expect(plain.every((g) => g.variegation.amount === 0)).toBe(true);
    expect(new Set(variegated.map((g) => g.variegation.pattern)).size).toBe(4);
  });

  it('varies between plants', () => {
    expect(new Set(sample.map((g) => g.seed)).size).toBeGreaterThan(4990);
    for (const k of NUMERIC) {
      const values = sample.map((g) => g[k]);
      expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(0.7);
    }
  });

  it('is deterministic for the same seed', () => {
    expect(randomGenes(vine, rng(99))).toEqual(randomGenes(vine, rng(99)));
    expect(randomGenes(vine, rng(99))).not.toEqual(randomGenes(vine, rng(100)));
  });
});

describe('takeCutting', () => {
  const noRare = withMutation({ rareChance: 0 });

  it('drifts every numeric gene, within bounds', () => {
    const parent = parentPlant({ variegation: { pattern: 'edged', amount: 0.5 } });
    const moved = new Set<string>();
    for (let seed = 0; seed < 2000; seed++) {
      const { genes } = takeCutting(parent, noRare, rng(seed));
      for (const k of NUMERIC) {
        const delta = Math.abs(genes[k] - parent.genes[k]);
        expect(delta).toBeLessThanOrEqual(vine.mutation.drift + 1e-12);
        if (delta > 0) moved.add(k);
      }
      expect(genes.variegation.pattern).toBe('edged');
      const delta = Math.abs(genes.variegation.amount - 0.5);
      expect(delta).toBeLessThanOrEqual(vine.mutation.drift + 1e-12);
      if (delta > 0) moved.add('amount');
      expect(genes.mutations).toEqual([]);
    }
    expect(moved.size).toBe(NUMERIC.length + 1);
  });

  it.each([0, 1])('stays valid when every gene is %d', (end) => {
    const genes = Object.fromEntries(NUMERIC.map((k) => [k, end]));
    const parent = parentPlant({ ...genes, variegation: { pattern: 'marbled', amount: end } });
    for (let seed = 0; seed < 1000; seed++) {
      expect(validateGenes(takeCutting(parent, vine, rng(seed)).genes)).toEqual([]);
      expect(validateGenes(takeCutting(parent, noRare, rng(seed)).genes)).toEqual([]);
    }
  });

  it('keeps a plain plant plain without a rare mutation', () => {
    for (let seed = 0; seed < 500; seed++) {
      const { genes } = takeCutting(parentPlant(), noRare, rng(seed));
      expect(genes.variegation).toEqual({ pattern: 'none', amount: 0 });
    }
  });

  it('gives a new seed', () => {
    const parent = parentPlant();
    const seeds = new Set<number>();
    for (let s = 0; s < 1000; s++) seeds.add(takeCutting(parent, vine, rng(s)).genes.seed);
    expect(seeds.has(parent.genes.seed)).toBe(false);
    expect(seeds.size).toBeGreaterThan(995);
  });

  it('rolls rare mutations at about rareChance', () => {
    const parent = parentPlant();
    const random = rng(2024);
    const trials = 50_000;
    const seen = new Map<string, number>();
    let rare = 0;
    for (let i = 0; i < trials; i++) {
      const { genes } = takeCutting(parent, vine, random);
      if (genes.mutations.length === 0) continue;
      expect(genes.mutations).toHaveLength(1);
      rare++;
      const tag = genes.mutations[0]!;
      seen.set(tag, (seen.get(tag) ?? 0) + 1);
    }
    expect(rare / trials).toBeGreaterThan(vine.mutation.rareChance * 0.9);
    expect(rare / trials).toBeLessThan(vine.mutation.rareChance * 1.1);
    expect([...seen.keys()].sort()).toEqual([...vine.mutation.rare].sort());
  });

  describe.each(vine.mutation.rare)('rare mutation %s', (tag) => {
    const only = withMutation({ rareChance: 1, rare: [tag] });
    // Middle-of-the-road genes, so every mutation has room to be seen.
    const parent = parentPlant({ leafShape: 0.4, leafHue: 0.5 });

    it('adds the tag and changes the plant visibly', () => {
      for (let seed = 0; seed < 300; seed++) {
        const { genes } = takeCutting(parent, only, rng(seed));
        expect(genes.mutations).toEqual([tag]);
        expect(validateGenes(genes)).toEqual([]);
        const biggest = Math.max(
          ...NUMERIC.map((k) => Math.abs(genes[k] - parent.genes[k])),
          genes.variegation.amount - parent.genes.variegation.amount,
        );
        expect(biggest).toBeGreaterThanOrEqual(MIN_VISIBLE_CHANGE);
      }
    });
  });

  it('gives variegated-sport a pattern, and switches an existing one', () => {
    const only = withMutation({ rareChance: 1, rare: ['variegated-sport'] });
    for (const pattern of ['none', ...VARIEGATION_PATTERNS] as const) {
      const amount = pattern === 'none' ? 0 : 0.6;
      const parent = parentPlant({ variegation: { pattern, amount } });
      for (let seed = 0; seed < 100; seed++) {
        const { genes } = takeCutting(parent, only, rng(seed));
        expect(genes.variegation.pattern).not.toBe('none');
        expect(genes.variegation.pattern).not.toBe(pattern);
        expect(genes.variegation.amount).toBeGreaterThanOrEqual(0.45);
      }
    }
  });

  it('skips a mutation that would not be seen', () => {
    const only = withMutation({ rareChance: 1, rare: ['giant-leaf'] });
    const { genes } = takeCutting(parentPlant({ leafSize: 1 }), only, rng(1));
    expect(genes.mutations).toEqual([]);
  });

  it('only pushes a gene that can move visibly away from the parent', () => {
    const only = withMutation({ rareChance: 1, rare: ['giant-leaf'] });
    for (let seed = 0; seed < 500; seed++) {
      const tooClose = takeCutting(parentPlant({ leafSize: 0.65 }), only, rng(seed)).genes;
      expect(tooClose.mutations).toEqual([]);
      const roomy = takeCutting(parentPlant({ leafSize: 0.6 }), only, rng(seed)).genes;
      expect(roomy.leafSize - 0.6).toBeGreaterThanOrEqual(MIN_VISIBLE_CHANGE - 1e-12);
    }
  });

  it('prefers a tag the parent lacks, and never repeats one', () => {
    const two = withMutation({ rareChance: 1, rare: ['giant-leaf', 'compact-form'] });
    const parent = parentPlant({ mutations: ['giant-leaf'] });
    expect(takeCutting(parent, two, rng(1)).genes.mutations).toEqual([
      'giant-leaf',
      'compact-form',
    ]);
    const one = withMutation({ rareChance: 1, rare: ['giant-leaf'] });
    const { genes } = takeCutting(parent, one, rng(1));
    expect(genes.mutations).toEqual(['giant-leaf']);
    expect(genes.leafSize).toBeGreaterThanOrEqual(0.9);
  });

  it('inherits tags, including ones this species no longer rolls', () => {
    const parent = parentPlant({ mutations: ['curly-leaf'] });
    expect(takeCutting(parent, noRare, rng(1)).genes.mutations).toEqual(['curly-leaf']);
  });

  it('has a gene change for every tag a registered species can roll', () => {
    for (const species of listSpecies()) {
      for (const tag of species.mutation.rare) expect(RARE_MUTATIONS.has(tag)).toBe(true);
    }
  });

  it('puts the parent first and counts the generation', () => {
    const grandparent = { plantId: 'gp', plantName: 'Gran', growerId: 'p9', growerName: 'Lee' };
    const parent = { ...parentPlant(), generation: 3, lineage: [grandparent] };
    const cutting = takeCutting(parent, vine, rng(5));
    expect(cutting.formatVersion).toBe(FORMAT_VERSION);
    expect(cutting.speciesId).toBe(vine.id);
    expect(cutting.generation).toBe(4);
    expect(cutting.lineage).toEqual([
      {
        plantId: parent.id,
        plantName: parent.name,
        growerId: parent.growerId,
        growerName: parent.growerName,
      },
      grandparent,
    ]);
  });

  it('caps the lineage, dropping the oldest', () => {
    const lineage = Array.from({ length: MAX_LINEAGE }, (_, i) => ({
      plantId: `a${i}`,
      plantName: `Ancestor ${i}`,
      growerId: 'p',
      growerName: 'Ana',
    }));
    const parent = { ...parentPlant(), generation: 20, lineage };
    const cutting = takeCutting(parent, vine, rng(5));
    expect(cutting.lineage).toHaveLength(MAX_LINEAGE);
    expect(cutting.lineage.map((e) => e.plantId)).toEqual([
      parent.id,
      ...lineage.slice(0, -1).map((e) => e.plantId),
    ]);
    expect(cutting.generation).toBe(21);
  });

  it('does not mutate or share anything with the parent or species', () => {
    const parent = parentPlant({
      variegation: { pattern: 'edged', amount: 0.5 },
      mutations: ['lance-leaf'],
    });
    parent.lineage = [{ plantId: 'a', plantName: 'A', growerId: 'p', growerName: 'Ana' }];
    const before = structuredClone(parent);
    const species = structuredClone(vine);
    for (let seed = 0; seed < 500; seed++) {
      const cutting = takeCutting(parent, vine, rng(seed));
      cutting.genes.variegation.amount = 0;
      cutting.genes.mutations.push('x');
      cutting.lineage[1]!.plantName = 'changed';
    }
    expect(parent).toEqual(before);
    expect(vine).toEqual(species);
  });

  it('is deterministic for the same seed', () => {
    const parent = parentPlant();
    for (let seed = 0; seed < 200; seed++) {
      expect(takeCutting(parent, vine, rng(seed))).toEqual(takeCutting(parent, vine, rng(seed)));
    }
    expect(takeCutting(parent, vine, rng(1))).not.toEqual(takeCutting(parent, vine, rng(2)));
  });

  it('refuses a species that is not the parent’s', () => {
    expect(() => takeCutting(allFixtures.healthy, vine, rng(1))).toThrow(/fixture-vine/);
  });
});
