import { describe, expect, it } from 'vitest';
import type { LeafShapeId, SpeciesDef } from '../core';
import { getSpecies, validateSpecies } from './index';

const broken = (change: (s: SpeciesDef) => void): string[] => {
  const copy = structuredClone(getSpecies('tumbleheart')!);
  change(copy);
  return validateSpecies(copy);
};

describe('validateSpecies', () => {
  const cases: [string, (s: SpeciesDef) => void, string][] = [
    ['empty id', (s) => (s.id = ''), 'id'],
    ['id with spaces', (s) => (s.id = 'Tumble Heart'), 'id'],
    ['blank name', (s) => (s.name = '  '), 'name'],
    ['wrong version', (s) => (s.formatVersion = 99), 'formatVersion'],
    ['unknown habit', (s) => (s.habit = 'floating' as never), 'habit'],
    ['inverted range', (s) => (s.genes.leafSize = { min: 9, max: 4 }), 'genes.leafSize'],
    ['NaN range', (s) => (s.genes.lightBend.max = NaN), 'genes.lightBend'],
    ['infinite range', (s) => (s.genes.leafSize.max = Infinity), 'genes.leafSize'],
    ['zero leaf size', (s) => (s.genes.leafSize.min = 0), 'genes.leafSize.min'],
    ['zero internode', (s) => (s.genes.internodeLength.min = 0), 'genes.internodeLength.min'],
    ['hue past 360', (s) => (s.genes.leafHue.max = 400), 'genes.leafHue'],
    ['saturation > 1', (s) => (s.genes.leafSaturation.max = 1.2), 'genes.leafSaturation'],
    ['lightness < 0', (s) => (s.genes.leafLightness.min = -0.1), 'genes.leafLightness'],
    ['branch chance > 1', (s) => (s.genes.branchChance.max = 2), 'genes.branchChance'],
    ['negative bend', (s) => (s.genes.lightBend.min = -0.1), 'genes.lightBend'],
    ['no leaf shapes', (s) => (s.genes.leafShapes = []), 'leafShapes'],
    ['unknown leaf shape', (s) => (s.genes.leafShapes = ['star' as LeafShapeId]), 'star'],
    ['zero growth', (s) => (s.growth.nodesPerDay = 0), 'nodesPerDay'],
    ['negative unfurl', (s) => (s.growth.leafUnfurlHours = -1), 'leafUnfurlHours'],
    ['fractional nodes', (s) => (s.growth.matureNodes = 2.5), 'matureNodes'],
    ['zero maxNodes', (s) => (s.growth.maxNodes = 0), 'maxNodes'],
    ['mature past cap', (s) => (s.growth.matureNodes = 999), 'matureNodes'],
    ['negative sag', (s) => (s.growth.sag = -1), 'sag'],
    ['water band > 1', (s) => (s.needs.water.ideal.max = 1.5), 'needs.water.ideal'],
    ['no drying', (s) => (s.needs.water.dryPerDay = 0), 'dryPerDay'],
    ['inverted light', (s) => (s.needs.light.ideal = { min: 0.8, max: 0.2 }), 'needs.light'],
    ['no root growth', (s) => (s.needs.roots.growthPerDay = 0), 'growthPerDay'],
    ['no dormancy time', (s) => (s.needs.dormancyAfterHours = 0), 'dormancy'],
    ['negative min age', (s) => (s.flowering.minAgeHours = -1), 'minAgeHours'],
    ['vigor > 1', (s) => (s.flowering.minVigor = 1.5), 'minVigor'],
    ['zero sustain', (s) => (s.flowering.sustainHours = 0), 'sustainHours'],
    ['drift > 1', (s) => (s.mutation.drift = 2), 'drift'],
    ['negative rare chance', (s) => (s.mutation.rareChance = -0.1), 'rareChance'],
    ['rare chance, no tags', (s) => (s.mutation.rare = []), 'mutation.rare'],
    ['repeated tag', (s) => s.mutation.rare.push('giant-leaf'), 'repeat'],
    ['tag with no effect', (s) => s.mutation.rare.push('curly-leaf'), 'curly-leaf'],
  ];

  it.each(cases)('reports %s', (_label, change, mention) => {
    const problems = broken(change);
    expect(problems.join('\n')).toContain(mention);
  });

  it('allows a species with no rare mutations at all', () => {
    expect(
      broken((s) => {
        s.mutation.rareChance = 0;
        s.mutation.rare = [];
      }),
    ).toEqual([]);
  });
});
