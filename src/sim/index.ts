/**
 * Growth simulation. Task 1A (#14).
 * Pure and deterministic: same inputs and Rng state give the same output.
 * Never mutate the input plant; return a new one.
 */
import {
  notImplemented,
  type Environment,
  type Genes,
  type LineageEntry,
  type PlantAction,
  type PlantId,
  type Player,
  type PlantState,
  type Rng,
  type SpeciesDef,
} from '../core';

/**
 * Advance a plant by `dtHours` of game time.
 * One tick of N hours must match N ticks of 1 hour within a small tolerance:
 * offline catch-up relies on it.
 */
export function tick(
  plant: PlantState,
  env: Environment,
  species: SpeciesDef,
  dtHours: number,
  random: Rng,
): PlantState {
  void [plant, env, species, dtHours, random];
  return notImplemented('sim.tick');
}

/** Apply a care action. Prune removes the node's whole subtree and wakes buds nearby. */
export function applyAction(
  plant: PlantState,
  action: PlantAction,
  species: SpeciesDef,
  random: Rng,
): PlantState {
  void [plant, action, species, random];
  return notImplemented('sim.applyAction');
}

export interface SeedlingInfo {
  id: PlantId;
  name: string;
  grower: Player;
  /** Wall-clock time of planting. */
  plantedAt: number;
  generation: number;
  lineage: LineageEntry[];
}

/** A new, small plant from genes: used for starter plants and planted cuttings. */
export function createSeedling(species: SpeciesDef, genes: Genes, info: SeedlingInfo): PlantState {
  void [species, genes, info];
  return notImplemented('sim.createSeedling');
}
