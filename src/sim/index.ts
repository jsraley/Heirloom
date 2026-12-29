/**
 * Growth simulation. Task 1A (#14).
 * Pure and deterministic: same inputs give the same output. There is no Rng
 * parameter on purpose: use randomFor/rngFor from core, keyed by the plant's
 * genes.seed and node ids, so results don't depend on how time is split.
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
): PlantState {
  void [plant, env, species, dtHours];
  return notImplemented('sim.tick');
}

/**
 * Apply a care action. Prune removes the node's whole subtree and wakes buds nearby.
 * Any care resets condition.hoursUnattended; a dormant plant only wakes when the care
 * addresses its biggest stress (see PlantCondition in core). `moved` is sent by src/app
 * after a move.
 */
export function applyAction(
  plant: PlantState,
  action: PlantAction,
  species: SpeciesDef,
): PlantState {
  void [plant, action, species];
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
