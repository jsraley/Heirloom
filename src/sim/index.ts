/**
 * Growth simulation. Task 1A (#14).
 * Pure and deterministic: same inputs give the same output. There is no Rng
 * parameter on purpose: use randomFor/rngFor from core, keyed by the plant's
 * genes.seed and node ids, so results don't depend on how time is split.
 * Never mutate the input plant; return a new one.
 */
import {
  clamp01,
  FORMAT_VERSION,
  MAX_LINEAGE,
  type Environment,
  type Genes,
  type LineageEntry,
  type PlantAction,
  type PlantId,
  type Player,
  type PlantState,
  type SpeciesDef,
  type StemNode,
} from '../core';
import { updateCondition } from './condition';
import { updateFlowering } from './flowering';
import { addNode, buildTree, grow, segmentLength } from './growth';
import { updateLeaves } from './leaves';
import { prune } from './prune';
import { CARE, POT_MAX_SIZE, ROOT_TRIM, STEM, STEP_HOURS, WATER } from './tuning';

/** Guards the step count against floating-point error in summed ages. */
const EPSILON = 1e-6;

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
  const next = structuredClone(plant);
  if (!(dtHours > 0) || !Number.isFinite(dtHours)) return next;
  next.ageHours = plant.ageHours + dtHours;
  const unattended = plant.condition.hoursUnattended;
  next.condition.hoursUnattended = unattended + dtHours;

  // Simulate every step boundary passed, in full steps. Time short of the next
  // boundary is already recorded in ageHours, so it is never lost.
  const first = Math.floor(plant.ageHours / STEP_HOURS + EPSILON) + 1;
  const last = Math.floor(next.ageHours / STEP_HOURS + EPSILON);
  const tree = buildTree(next.structure.nodes);
  for (let step = first; step <= last; step++) {
    const now = step * STEP_HOURS;
    // Judged at each step, not once per tick, so chunking makes no difference.
    const neglected =
      unattended + (now - plant.ageHours) > species.needs.dormancyAfterHours + EPSILON;
    if (neglected) next.condition.dormant = true;
    // Nothing changes while dormant, however long the player is away.
    if (next.condition.dormant) break;
    updateCondition(next, species, env, STEP_HOURS);
    updateLeaves(next, now, STEP_HOURS);
    grow(next, species, env, tree, now, STEP_HOURS);
    updateFlowering(next, species, now, STEP_HOURS);
  }
  return next;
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
  const next = structuredClone(plant);
  // Any care restarts the neglect clock, so caring never lets a plant fall
  // dormant. A dormant plant only wakes when the care helps (owner decision).
  next.condition.hoursUnattended = 0;
  if (helps(plant, action)) next.condition.dormant = false;
  switch (action.type) {
    case 'water': {
      next.condition.soilMoisture = clamp01(
        Math.max(
          next.condition.soilMoisture + WATER.amount,
          species.needs.water.ideal.max - WATER.fillBelowMax,
        ),
      );
      break;
    }
    case 'rotate':
      next.pot.facing = next.pot.facing === 1 ? -1 : 1;
      break;
    case 'prune':
      prune(next, action.nodeId);
      break;
    case 'repot': {
      const size = next.pot.size;
      const bigger = Math.max(size, Math.min(POT_MAX_SIZE, size + 1));
      next.structure.rootFullness *= bigger > size ? size / bigger : ROOT_TRIM;
      next.pot.size = bigger;
      break;
    }
    case 'moved':
      // Only care: the new light reaches the plant through the next Environment.
      break;
  }
  return next;
}

type StressKind = keyof PlantState['condition']['stress'];

/**
 * Which stresses each action addresses, for waking a dormant plant. Every
 * stress has at least one fix. Overwatering is fixed by waiting, which a
 * dormant plant can't do, so any care except more water wakes it to dry out.
 */
export const ADDRESSES: Readonly<Record<PlantAction['type'], readonly StressKind[]>> = {
  water: ['drought'],
  moved: ['lowLight', 'highLight', 'overwater'],
  repot: ['rootBound', 'overwater'],
  rotate: ['overwater'],
  prune: ['overwater'],
};

/**
 * Whether care wakes a dormant plant: it addresses the plant's biggest stress,
 * or the plant has no notable stress (then any care counts).
 */
export function helps(plant: PlantState, action: PlantAction): boolean {
  const stress = plant.condition.stress;
  const kinds = Object.keys(stress) as StressKind[];
  const worst = kinds.reduce((a, b) => (stress[b] > stress[a] ? b : a));
  if (stress[worst] < CARE.notableStress) return true;
  return ADDRESSES[action.type].includes(worst);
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
  const root: StemNode = {
    id: 0,
    parent: null,
    angle: 0,
    length: 0,
    thickness: STEM.startThickness,
    bornAtHours: 0,
    leaf: null,
    flower: null,
    bud: 'spent',
    budPressure: 0,
  };
  const plant: PlantState = {
    formatVersion: FORMAT_VERSION,
    id: info.id,
    name: info.name,
    speciesId: species.id,
    genes: structuredClone(genes),
    plantedAt: info.plantedAt,
    ageHours: 0,
    structure: { nodes: [root], nextNodeId: 1, rootFullness: 0.1 },
    condition: {
      soilMoisture: midpoint(species.needs.water.ideal),
      lightExposure: midpoint(species.needs.light.ideal),
      turgor: 1,
      vigor: 0.85,
      stress: { drought: 0, overwater: 0, lowLight: 0, highLight: 0, rootBound: 0 },
      hoursUnattended: 0,
      dormant: false,
    },
    pot: { size: 1, facing: 1 },
    flowering: { progress: 0, bloomCount: 0 },
    growerId: info.grower.id,
    growerName: info.grower.displayName,
    generation: info.generation,
    lineage: structuredClone(info.lineage.slice(0, MAX_LINEAGE)),
  };

  // A short shoot: an open leaf, then one still unfurling at the growing tip.
  const env: Environment = { light: plant.condition.lightExposure, lightSide: 1 };
  const tree = buildTree(plant.structure.nodes);
  let tip = root;
  for (const size of [1, 0.5]) {
    const node = addNode(plant, species, env, tree, tip, 0);
    node.length = segmentLength(plant, species, node.id) * size;
    if (node.leaf) node.leaf.size = size;
    if (tip !== root) tip.bud = 'dormant';
    tip = node;
  }
  return plant;
}

const midpoint = (range: { min: number; max: number }): number => (range.min + range.max) / 2;
