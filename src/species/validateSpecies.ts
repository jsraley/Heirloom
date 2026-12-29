import { FORMAT_VERSION, isLeafShape, type Range, type SpeciesDef } from '../core';
import { RARE_MUTATIONS } from './mutations';

const HABITS: readonly string[] = ['trailing', 'upright', 'rosette'];

/** Problems with a species definition; empty means valid. */
export function validateSpecies(species: SpeciesDef): string[] {
  const problems: string[] = [];
  const check = (ok: boolean, message: string) => {
    if (!ok) problems.push(message);
  };
  // NaN fails every comparison, so each check is written as what must be true.
  const range = (label: string, r: Range, lowest: number, highest = Infinity) => {
    check(Number.isFinite(r.min) && Number.isFinite(r.max), `${label} must be finite`);
    check(r.min <= r.max, `${label} must have min ≤ max`);
    check(
      r.min >= lowest && r.max <= highest,
      highest === Infinity
        ? `${label} must be ≥ ${lowest}`
        : `${label} must be within ${lowest}..${highest}`,
    );
  };
  const positive = (label: string, v: number) =>
    check(Number.isFinite(v) && v > 0, `${label} must be a finite number > 0, got ${v}`);
  const nonNegative = (label: string, v: number) =>
    check(Number.isFinite(v) && v >= 0, `${label} must be a finite number ≥ 0, got ${v}`);
  const unit = (label: string, v: number) =>
    check(v >= 0 && v <= 1, `${label} must be 0..1, got ${v}`);
  const count = (label: string, v: number) =>
    check(Number.isInteger(v) && v > 0, `${label} must be a positive integer, got ${v}`);

  check(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(species.id), `id must be kebab-case, got '${species.id}'`);
  check(species.name.trim() !== '', 'name must not be empty');
  check(species.formatVersion === FORMAT_VERSION, `formatVersion must be ${FORMAT_VERSION}`);
  check(HABITS.includes(species.habit), `unknown habit '${species.habit}'`);

  const g = species.genes;
  range('genes.leafSize', g.leafSize, 0);
  positive('genes.leafSize.min', g.leafSize.min);
  check(g.leafShapes.length > 0, 'genes.leafShapes must not be empty');
  for (const shape of g.leafShapes) {
    check(isLeafShape(shape), `genes.leafShapes has unknown shape '${shape}'`);
  }
  range('genes.leafHue', g.leafHue, 0, 360);
  range('genes.leafSaturation', g.leafSaturation, 0, 1);
  range('genes.leafLightness', g.leafLightness, 0, 1);
  range('genes.internodeLength', g.internodeLength, 0);
  positive('genes.internodeLength.min', g.internodeLength.min);
  range('genes.branchChance', g.branchChance, 0, 1);
  range('genes.lightBend', g.lightBend, 0);

  const growth = species.growth;
  positive('growth.nodesPerDay', growth.nodesPerDay);
  positive('growth.leafUnfurlHours', growth.leafUnfurlHours);
  count('growth.matureNodes', growth.matureNodes);
  count('growth.maxNodes', growth.maxNodes);
  check(growth.matureNodes <= growth.maxNodes, 'growth.matureNodes must be ≤ growth.maxNodes');
  nonNegative('growth.sag', growth.sag);

  const needs = species.needs;
  range('needs.water.ideal', needs.water.ideal, 0, 1);
  positive('needs.water.dryPerDay', needs.water.dryPerDay);
  range('needs.light.ideal', needs.light.ideal, 0, 1);
  positive('needs.roots.growthPerDay', needs.roots.growthPerDay);
  positive('needs.dormancyAfterHours', needs.dormancyAfterHours);

  nonNegative('flowering.minAgeHours', species.flowering.minAgeHours);
  unit('flowering.minVigor', species.flowering.minVigor);
  positive('flowering.sustainHours', species.flowering.sustainHours);

  const { drift, rareChance, rare } = species.mutation;
  unit('mutation.drift', drift);
  unit('mutation.rareChance', rareChance);
  check(!(rareChance > 0) || rare.length > 0, 'mutation.rare must not be empty if rareChance > 0');
  check(new Set(rare).size === rare.length, 'mutation.rare must not repeat a tag');
  for (const tag of rare) {
    check(RARE_MUTATIONS.has(tag), `mutation.rare has tag '${tag}' with no gene change defined`);
  }
  return problems;
}
