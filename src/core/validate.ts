import { MAX_LINEAGE, type Genes, type PlantState } from './types';

/**
 * Structural checks on a plant. Returns human-readable problems; empty means valid.
 * Use in tests for every module that produces or transforms a PlantState.
 */
export function validatePlant(plant: PlantState): string[] {
  const problems: string[] = [];
  const unit = (label: string, v: number) => {
    if (!(v >= 0 && v <= 1)) problems.push(`${label} must be 0..1, got ${v}`);
  };

  validateGenes(plant.genes).forEach((p) => problems.push(p));

  // Structure: a tree rooted at exactly one node.
  const { nodes, nextNodeId } = plant.structure;
  const byId = new Map<number, (typeof nodes)[number]>();
  for (const n of nodes) {
    if (byId.has(n.id)) problems.push(`duplicate node id ${n.id}`);
    byId.set(n.id, n);
    if (n.id >= nextNodeId) problems.push(`node id ${n.id} is not below nextNodeId ${nextNodeId}`);
    if (!(n.length >= 0)) problems.push(`node ${n.id} has negative length`);
    if (!(n.thickness > 0)) problems.push(`node ${n.id} must have positive thickness`);
    if (n.leaf) {
      unit(`node ${n.id} leaf.size`, n.leaf.size);
      unit(`node ${n.id} leaf.health`, n.leaf.health);
      unit(`node ${n.id} leaf.yellowing`, n.leaf.yellowing);
      unit(`node ${n.id} leaf.scorch`, n.leaf.scorch);
    }
    if (n.flower) unit(`node ${n.id} flower.openness`, n.flower.openness);
  }
  const roots = nodes.filter((n) => n.parent === null);
  if (roots.length !== 1) problems.push(`expected exactly 1 root node, found ${roots.length}`);
  for (const n of nodes) {
    if (n.parent !== null && !byId.has(n.parent)) {
      problems.push(`node ${n.id} has missing parent ${n.parent}`);
    }
    // Walk to the root to catch cycles.
    let cur = n;
    let steps = 0;
    while (cur.parent !== null && steps <= nodes.length) {
      const p = byId.get(cur.parent);
      if (!p) break;
      cur = p;
      steps++;
    }
    if (steps > nodes.length) problems.push(`cycle detected at node ${n.id}`);
  }
  if (!(plant.structure.rootFullness >= 0)) problems.push('rootFullness must be ≥ 0');

  const c = plant.condition;
  unit('soilMoisture', c.soilMoisture);
  unit('lightExposure', c.lightExposure);
  unit('turgor', c.turgor);
  unit('vigor', c.vigor);
  for (const [k, v] of Object.entries(c.stress)) unit(`stress.${k}`, v);

  unit('flowering.progress', plant.flowering.progress);
  if (plant.pot.size < 1) problems.push('pot.size must be ≥ 1');
  if (plant.lineage.length > MAX_LINEAGE) {
    problems.push(`lineage longer than ${MAX_LINEAGE}`);
  }
  if (plant.generation < 0) problems.push('generation must be ≥ 0');
  if (plant.ageHours < 0) problems.push('ageHours must be ≥ 0');
  return problems;
}

export function validateGenes(genes: Genes): string[] {
  const problems: string[] = [];
  const numeric = [
    'leafShape',
    'leafSize',
    'leafHue',
    'leafSaturation',
    'leafLightness',
    'bushiness',
    'branching',
    'phototropism',
  ] as const;
  for (const k of numeric) {
    const v = genes[k];
    if (!(v >= 0 && v <= 1)) problems.push(`genes.${k} must be 0..1, got ${v}`);
  }
  const va = genes.variegation;
  if (!(va.amount >= 0 && va.amount <= 1)) problems.push('genes.variegation.amount must be 0..1');
  if (va.pattern === 'none' && va.amount !== 0) {
    problems.push("genes.variegation.amount must be 0 when pattern is 'none'");
  }
  if (!Number.isInteger(genes.seed) || genes.seed < 0 || genes.seed > 0xffffffff) {
    problems.push('genes.seed must be a uint32');
  }
  return problems;
}
