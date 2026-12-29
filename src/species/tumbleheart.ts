import { FORMAT_VERSION, type SpeciesDef } from '../core';

/**
 * Tumbleheart: the first playable species, a trailing heart-leaved vine.
 *
 * Paced so that a well kept plant matures in about a week with 2-4 check-ins a
 * day. The numbers are first estimates; Task 3A balances them against the sim.
 */
export const tumbleheart: SpeciesDef = {
  id: 'tumbleheart',
  formatVersion: FORMAT_VERSION,
  name: 'Tumbleheart',
  habit: 'trailing',
  genes: {
    leafSize: { min: 3.5, max: 8 },
    // Heart is the signature shape; the lance end is rare in starter plants.
    leafShapes: ['heart', 'oval', 'lance'],
    leafHue: { min: 80, max: 140 },
    leafSaturation: { min: 0.35, max: 0.75 },
    leafLightness: { min: 0.26, max: 0.48 },
    internodeLength: { min: 1.4, max: 3.8 },
    branchChance: { min: 0.03, max: 0.14 },
    lightBend: { min: 0.01, max: 0.09 },
  },
  growth: {
    // One node every ~10 h per tip, so most visits show something new.
    nodesPerDay: 2.5,
    leafUnfurlHours: 14,
    // A middling plant reaches this in about 7 days at slightly less than ideal care.
    matureNodes: 28,
    // Below the 200-node worst case that share links and rendering are tested on.
    maxNodes: 160,
    sag: 0.65,
  },
  needs: {
    // From the top of the band to the bottom takes a bit over a day.
    water: { ideal: { min: 0.35, max: 0.7 }, dryPerDay: 0.3 },
    light: { ideal: { min: 0.35, max: 0.75 } },
    // Pot size 1 fills after ~9 days: the first repot comes just after maturity.
    roots: { growthPerDay: 0.11 },
    dormancyAfterHours: 48,
  },
  flowering: { minAgeHours: 24 * 7, minVigor: 0.8, sustainHours: 48 },
  mutation: {
    drift: 0.05,
    rareChance: 0.04,
    rare: ['variegated-sport', 'lance-leaf', 'golden-flush', 'giant-leaf', 'compact-form'],
  },
};
