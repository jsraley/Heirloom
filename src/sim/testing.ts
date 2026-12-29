/** Helpers for the sim tests. */
import { expect } from 'vitest';
import { validatePlant, type Environment, type PlantState, type SpeciesDef } from '../core';
import { fixtureSpecies } from '../core/fixtures';
import { applyAction, tick } from './index';

export const species: SpeciesDef = fixtureSpecies;
export const good: Environment = { light: 0.55, lightSide: 1 };
export const dark: Environment = { light: 0.03, lightSide: 1 };
export const blazing: Environment = { light: 1, lightSide: 1 };

export function valid(plant: PlantState): PlantState {
  expect(validatePlant(plant)).toEqual([]);
  return plant;
}

export const run = (plant: PlantState, env: Environment, hours: number): PlantState =>
  valid(tick(plant, env, species, hours));

export const water = (plant: PlantState): PlantState =>
  valid(applyAction(plant, { type: 'water' }, species));

/** A visit that changes nothing but the neglect clock (rotate there and back). */
export function visit(plant: PlantState): PlantState {
  const rotate = (p: PlantState) => applyAction(p, { type: 'rotate' }, species);
  return valid(rotate(rotate(plant)));
}

/** Run for `hours`, visiting daily and keeping the soil in the ideal band. */
export function tend(plant: PlantState, env: Environment, hours: number): PlantState {
  let p = plant;
  for (let done = 0; done < hours; done += 6) {
    if (p.condition.soilMoisture < 0.38) p = water(p);
    else if (p.condition.hoursUnattended >= 24) p = visit(p);
    p = tick(p, env, species, Math.min(6, hours - done));
  }
  return valid(p);
}

export const leaves = (plant: PlantState) =>
  plant.structure.nodes.flatMap((n) => (n.leaf ? [n.leaf] : []));

export const mean = (values: number[]): number => values.reduce((a, b) => a + b, 0) / values.length;
