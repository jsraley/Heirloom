import {
  clamp,
  clamp01,
  outside,
  type Environment,
  type PlantState,
  type SpeciesDef,
} from '../core';
import { HOURS, LIGHT, ROOTS, WATER } from './tuning';

/** Move `value` toward `target`, at most `up` or `down` this step. */
const approach = (value: number, target: number, up: number, down = up): number =>
  value + clamp(target - value, -down, up);

/**
 * Soil, light, roots and the stresses they cause. Mutates `plant`, which must be
 * a private copy.
 */
export function updateCondition(
  plant: PlantState,
  species: SpeciesDef,
  env: Environment,
  hours: number,
): void {
  const c = plant.condition;
  const { water, light, roots } = species.needs;

  // Brighter spots dry the soil faster; light 0.5 is the species' quoted rate.
  const dryRate =
    (water.dryPerDay / 24) *
    (0.5 + clamp01(env.light)) *
    (1 / (1 + WATER.potSlowdown * (plant.pot.size - 1)));
  c.soilMoisture = clamp01(c.soilMoisture - dryRate * hours);

  const blend = 1 - Math.exp(-hours / LIGHT.averageHours);
  c.lightExposure = clamp01(c.lightExposure + (clamp01(env.light) - c.lightExposure) * blend);

  plant.structure.rootFullness = Math.max(
    plant.structure.rootFullness,
    Math.min(
      ROOTS.max,
      plant.structure.rootFullness + (roots.growthPerDay / plant.pot.size / 24) * c.vigor * hours,
    ),
  );

  const s = c.stress;
  s.drought = clamp01(
    c.soilMoisture < water.ideal.min
      ? s.drought + hours / HOURS.droughtRise
      : s.drought - hours / HOURS.droughtRecovery,
  );
  const tooWet = c.soilMoisture - water.ideal.max - WATER.grace;
  s.overwater = approach(
    s.overwater,
    clamp01(tooWet / WATER.span),
    hours / HOURS.overwaterRise,
    hours / HOURS.overwaterFall,
  );
  const dim = c.lightExposure < light.ideal.min ? outside(light.ideal, c.lightExposure) : 0;
  const glare = c.lightExposure > light.ideal.max ? outside(light.ideal, c.lightExposure) : 0;
  s.lowLight = approach(s.lowLight, clamp01(dim / LIGHT.lowSpan), hours / HOURS.lightStress);
  s.highLight = approach(s.highLight, clamp01(glare / LIGHT.highSpan), hours / HOURS.lightStress);
  s.rootBound = approach(
    s.rootBound,
    clamp01((plant.structure.rootFullness - ROOTS.stressFrom) / ROOTS.stressSpan),
    hours / HOURS.rootStress,
  );

  const turgor = clamp01(1 - 0.85 * s.drought - 0.35 * s.overwater);
  c.turgor = approach(c.turgor, turgor, hours / HOURS.turgor);

  const vigor =
    (1 - 0.8 * s.drought) *
    (1 - 0.6 * s.overwater) *
    (1 - 0.5 * s.lowLight) *
    (1 - 0.5 * s.highLight) *
    (1 - 0.6 * s.rootBound);
  c.vigor = approach(c.vigor, clamp01(vigor), hours / HOURS.vigor);
}
