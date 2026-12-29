import { FORMAT_VERSION, type SpeciesDef } from '../types';

/**
 * Test-only species, so modules can be built before Task 1C lands the real one.
 * Values are plausible, not balanced. Do not ship this.
 */
export const fixtureSpecies: SpeciesDef = {
  id: 'fixture-vine',
  formatVersion: FORMAT_VERSION,
  name: 'Fixture Vine',
  habit: 'trailing',
  genes: {
    leafSize: { min: 4, max: 9 },
    leafShapes: ['heart', 'oval', 'lance'],
    leafHue: { min: 85, max: 135 },
    leafSaturation: { min: 0.35, max: 0.7 },
    leafLightness: { min: 0.28, max: 0.45 },
    internodeLength: { min: 1.5, max: 4 },
    branchChance: { min: 0.02, max: 0.15 },
    lightBend: { min: 0.01, max: 0.08 },
  },
  growth: {
    nodesPerDay: 1.5,
    leafUnfurlHours: 18,
    matureNodes: 24,
    maxNodes: 200,
    sag: 0.6,
  },
  needs: {
    water: { ideal: { min: 0.35, max: 0.7 }, dryPerDay: 0.25 },
    light: { ideal: { min: 0.35, max: 0.75 } },
    roots: { growthPerDay: 0.06 },
    dormancyAfterHours: 48,
  },
  flowering: { minAgeHours: 24 * 6, minVigor: 0.75, sustainHours: 36 },
  mutation: { drift: 0.05, rareChance: 0.03, rare: ['variegated-sport', 'curly-leaf'] },
};
