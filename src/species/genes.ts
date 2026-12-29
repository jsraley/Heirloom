import {
  clamp01,
  FORMAT_VERSION,
  MAX_LINEAGE,
  type CuttingPayload,
  type Genes,
  type LineageEntry,
  type PlantState,
  type Rng,
  type SpeciesDef,
} from '../core';
import { RARE_MUTATIONS, type PatternedVariegation } from './mutations';

/** Chance that a brand-new starter plant is variegated at all. */
export const STARTER_VARIEGATION_CHANCE = 0.06;

/** Starter patterns; repeats weight the pick toward the plainer ones. */
const STARTER_PATTERNS: readonly PatternedVariegation[] = [
  'speckled',
  'speckled',
  'speckled',
  'marbled',
  'marbled',
  'edged',
  'edged',
  'sectoral',
];

const randomSeed = (random: Rng): number => random.int(0, 0xffffffff);

/** A value in 0..1 that favours the middle, so extremes feel special. */
const middling = (random: Rng): number => (random.next() + random.next()) / 2;

/** Genes for a brand-new starter plant. */
export function randomGenes(species: SpeciesDef, random: Rng): Genes {
  // Starters share one gene distribution: the species' ranges give them its look.
  void species;
  const seed = randomSeed(random);
  // Squared, so most starters sit near the first (signature) leaf shape.
  const leafShape = random.next() ** 2 * 0.8;
  const variegation: Genes['variegation'] = random.chance(STARTER_VARIEGATION_CHANCE)
    ? { pattern: random.pick(STARTER_PATTERNS), amount: random.range(0.15, 0.5) }
    : { pattern: 'none', amount: 0 };
  return {
    seed,
    leafShape,
    leafSize: middling(random),
    leafHue: middling(random),
    leafSaturation: middling(random),
    leafLightness: middling(random),
    variegation,
    bushiness: middling(random),
    branching: middling(random),
    phototropism: middling(random),
    mutations: [],
  };
}

/** The parent's genes with a little drift on every numeric gene, and a new seed. */
function driftGenes(parent: Genes, drift: number, random: Rng): Genes {
  const nudge = (v: number) => clamp01(v + random.range(-drift, drift));
  let seed = randomSeed(random);
  if (seed === parent.seed) seed = (seed + 1) >>> 0;
  const { pattern, amount } = parent.variegation;
  return {
    seed,
    leafShape: nudge(parent.leafShape),
    leafSize: nudge(parent.leafSize),
    leafHue: nudge(parent.leafHue),
    leafSaturation: nudge(parent.leafSaturation),
    leafLightness: nudge(parent.leafLightness),
    // A plain plant has no amount to drift: it must stay 0.
    variegation: { pattern, amount: pattern === 'none' ? 0 : nudge(amount) },
    bushiness: nudge(parent.bushiness),
    branching: nudge(parent.branching),
    phototropism: nudge(parent.phototropism),
    mutations: [...parent.mutations],
  };
}

/**
 * Rolls one of the species' rare mutations and applies it to the drifted genes.
 * Only mutations that would look different from the parent are considered.
 * Tags the plant doesn't carry yet are preferred; a tag is never listed twice.
 */
function rareMutation(parent: Genes, genes: Genes, species: SpeciesDef, random: Rng): Genes {
  const visible = species.mutation.rare.filter((tag) => RARE_MUTATIONS.get(tag)?.visibleOn(parent));
  if (visible.length === 0) return genes;
  const fresh = visible.filter((tag) => !genes.mutations.includes(tag));
  const tag = random.pick(fresh.length > 0 ? fresh : visible);
  const mutation = RARE_MUTATIONS.get(tag);
  if (!mutation) return genes;
  const changed = mutation.apply(genes, random);
  return {
    ...changed,
    mutations: genes.mutations.includes(tag) ? genes.mutations : [...genes.mutations, tag],
  };
}

/**
 * Take a cutting: parent's genes with small drift on every gene, plus a rare
 * bigger mutation. The parent goes first in the lineage (capped at MAX_LINEAGE).
 */
export function takeCutting(parent: PlantState, species: SpeciesDef, random: Rng): CuttingPayload {
  if (parent.speciesId !== species.id) {
    throw new Error(`takeCutting: plant is '${parent.speciesId}', not '${species.id}'`);
  }
  let genes = driftGenes(parent.genes, species.mutation.drift, random);
  if (random.chance(species.mutation.rareChance)) {
    genes = rareMutation(parent.genes, genes, species, random);
  }
  const self: LineageEntry = {
    plantId: parent.id,
    plantName: parent.name,
    growerId: parent.growerId,
    growerName: parent.growerName,
  };
  return {
    formatVersion: FORMAT_VERSION,
    speciesId: species.id,
    genes,
    lineage: [self, ...parent.lineage.map((entry) => ({ ...entry }))].slice(0, MAX_LINEAGE),
    generation: parent.generation + 1,
  };
}
