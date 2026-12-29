import { FORMAT_VERSION, type SpeciesDef } from '../core';

/**
 * SKETCH ONLY: not ready for players, and not balanced. It exists to show that
 * the species format covers an upright leafy plant. It is registered but left
 * out of PLAYABLE_SPECIES_IDS (see registry.ts).
 */
export const kitewood: SpeciesDef = {
  id: 'kitewood',
  formatVersion: FORMAT_VERSION,
  name: 'Kitewood',
  habit: 'upright',
  genes: {
    leafSize: { min: 6, max: 14 },
    leafShapes: ['oval', 'lobed', 'round'],
    leafHue: { min: 95, max: 160 },
    leafSaturation: { min: 0.3, max: 0.65 },
    leafLightness: { min: 0.22, max: 0.42 },
    internodeLength: { min: 1, max: 3 },
    branchChance: { min: 0.01, max: 0.08 },
    lightBend: { min: 0.02, max: 0.1 },
  },
  growth: {
    nodesPerDay: 1.2,
    leafUnfurlHours: 30,
    matureNodes: 14,
    maxNodes: 100,
    sag: 0.05,
  },
  needs: {
    water: { ideal: { min: 0.3, max: 0.6 }, dryPerDay: 0.2 },
    light: { ideal: { min: 0.45, max: 0.85 } },
    roots: { growthPerDay: 0.07 },
    dormancyAfterHours: 72,
  },
  flowering: { minAgeHours: 24 * 14, minVigor: 0.8, sustainHours: 72 },
  mutation: {
    drift: 0.04,
    rareChance: 0.03,
    rare: ['variegated-sport', 'golden-flush', 'giant-leaf'],
  },
};
