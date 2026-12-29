import {
  clamp,
  clamp01,
  mapRange,
  randomFor,
  rngFor,
  type Environment,
  type PlantState,
  type SpeciesDef,
  type StemNode,
} from '../core';
import { BRANCH, DECISION, LEAF, LIGHT, STEM } from './tuning';

/** Nodes by id, plus the absolute direction of each node's segment. */
export interface Tree {
  byId: Map<number, StemNode>;
  direction: Map<number, number>;
}

export function buildTree(nodes: readonly StemNode[]): Tree {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const direction = new Map<number, number>();
  // Walk up to a node with a known direction, then fill in on the way down.
  // Iterative, and independent of the order of `nodes`.
  for (const node of nodes) {
    const path: StemNode[] = [];
    let cur: StemNode | undefined = node;
    while (cur && !direction.has(cur.id)) {
      path.push(cur);
      cur = cur.parent === null ? undefined : byId.get(cur.parent);
    }
    let dir = cur ? (direction.get(cur.id) as number) : 0;
    for (let i = path.length - 1; i >= 0; i--) {
      const n = path[i] as StemNode;
      dir += n.angle;
      direction.set(n.id, dir);
    }
  }
  return { byId, direction };
}

/** The pressure at which this tip puts out its next node (about 1). */
export const tipThreshold = (seed: number, nodeId: number): number =>
  0.8 + 0.4 * randomFor(seed, nodeId, DECISION.tip);

/** The fixed pressure at which this dormant bud breaks into a branch. */
export const branchThreshold = (seed: number, nodeId: number): number =>
  -Math.log(1 - randomFor(seed, nodeId, DECISION.branch));

/**
 * The most pressure a dormant bud builds on its own. Because the threshold is
 * exponential, capping here makes `branchChance` the share of nodes that branch.
 */
export const branchPressureCap = (plant: PlantState, species: SpeciesDef): number =>
  -Math.log(1 - clamp(mapRange(species.genes.branchChance, plant.genes.branching), 0, 0.99));

/** The length this node's segment grows to if it extends in current conditions. */
export function segmentLength(plant: PlantState, species: SpeciesDef, nodeId: number): number {
  const range = species.genes.internodeLength;
  // Bushier plants have shorter internodes.
  const base = mapRange({ min: range.max, max: range.min }, plant.genes.bushiness);
  const jitter = 0.85 + 0.3 * randomFor(plant.genes.seed, nodeId, DECISION.shape);
  return base * jitter * (1 + LEAF.legginess * plant.condition.stress.lowLight);
}

/**
 * Add a new growing tip after `parent`. `branchSide` is set for side branches.
 * The new node's shape depends on the light at this moment.
 */
export function addNode(
  plant: PlantState,
  species: SpeciesDef,
  env: Environment,
  tree: Tree,
  parent: StemNode,
  bornAtHours: number,
  branchSide?: -1 | 1,
): StemNode {
  const id = plant.structure.nextNodeId++;
  const r = rngFor(plant.genes.seed, id, DECISION.shape, DECISION.side);
  const from = tree.direction.get(parent.id) as number;

  let dir = from;
  if (branchSide !== undefined) dir += branchSide * r.range(BRANCH.minAngle, BRANCH.maxAngle);
  const maxBend = mapRange(species.genes.lightBend, plant.genes.phototropism);
  dir += clamp(env.lightSide * LIGHT.windowAngle - dir, -maxBend, maxBend);
  // Weight pulls stems over and down, further to whichever side they already lean.
  dir += Math.sign(dir || env.lightSide) * species.growth.sag * STEM.sagPerNode;
  dir += r.range(-STEM.jitter, STEM.jitter);
  dir = clamp(dir, -STEM.maxDirection, STEM.maxDirection);

  // Leaves alternate along a stem.
  const side: -1 | 1 = parent.leaf ? (parent.leaf.side === 1 ? -1 : 1) : r.pick([-1, 1] as const);
  const node: StemNode = {
    id,
    parent: parent.id,
    angle: dir - from,
    length: LEAF.startSize * segmentLength(plant, species, id),
    thickness: STEM.startThickness,
    bornAtHours,
    leaf: {
      size: LEAF.startSize,
      side,
      angle: r.range(0.75, 1.05),
      health: 1,
      yellowing: 0,
      scorch: 0,
    },
    flower: null,
    bud: 'tip',
    budPressure: 0,
  };
  plant.structure.nodes.push(node);
  tree.byId.set(id, node);
  tree.direction.set(id, dir);

  // Older stems thicken as more grows from them.
  let cur: StemNode | undefined = parent;
  while (cur) {
    cur.thickness = Math.max(
      cur.thickness,
      Math.min(STEM.maxThickness, cur.thickness + STEM.thickenPerNode),
    );
    cur = cur.parent === null ? undefined : tree.byId.get(cur.parent);
  }
  return node;
}

/** Grow the whole plant for `hours`. Mutates `plant`, which must be a private copy. */
export function grow(
  plant: PlantState,
  species: SpeciesDef,
  env: Environment,
  tree: Tree,
  now: number,
  hours: number,
): void {
  const { vigor, stress } = plant.condition;
  const { nodes } = plant.structure;
  const seed = plant.genes.seed;

  // Unfurl leaves, extending their segments with them.
  const unfurl = (hours / species.growth.leafUnfurlHours) * (0.3 + 0.7 * vigor);
  const fullSize = 1 - LEAF.lowLightShrink * stress.lowLight;
  for (const n of nodes) {
    if (!n.leaf || n.leaf.size >= fullSize) continue;
    n.leaf.size = clamp01(Math.min(fullSize, n.leaf.size + unfurl));
    if (n.parent !== null) {
      n.length = Math.max(n.length, n.leaf.size * segmentLength(plant, species, n.id));
    }
  }

  const tipRate = (species.growth.nodesPerDay / 24) * vigor;
  const cap = branchPressureCap(plant, species);
  const build = (hours / BRANCH.buildHours) * vigor;
  // By id, not array order, so a reordered (e.g. decoded) plant grows the same.
  for (const n of [...nodes].sort((a, b) => a.id - b.id)) {
    if (nodes.length >= species.growth.maxNodes) return;
    if (n.bud === 'tip') {
      n.budPressure += tipRate * hours;
      if (n.budPressure >= tipThreshold(seed, n.id)) {
        addNode(plant, species, env, tree, n, now);
        n.bud = n.parent === null ? 'spent' : 'dormant';
        n.budPressure = 0;
      }
    } else if (n.bud === 'dormant') {
      n.budPressure += Math.max(0, cap - n.budPressure) * build;
      if (n.budPressure >= branchThreshold(seed, n.id)) {
        const side = n.leaf?.side ?? (randomFor(seed, n.id, DECISION.side) < 0.5 ? -1 : 1);
        addNode(plant, species, env, tree, n, now, side);
        n.bud = 'spent';
        n.budPressure = 0;
      }
    }
  }
}
