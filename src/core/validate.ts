import { MAX_LINEAGE, type Genes, type PlantState, type SpeciesDef } from './types';

/**
 * Structural checks on a plant. Returns human-readable problems; empty means valid.
 * Use in tests for every module that produces or transforms a PlantState.
 * Pass the plant's species for the checks that depend on it.
 */
export function validatePlant(plant: PlantState, species?: SpeciesDef): string[] {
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
    if (!(n.length >= 0) || !Number.isFinite(n.length)) {
      problems.push(`node ${n.id} length must be a finite number ≥ 0`);
    }
    if (!(n.thickness > 0) || !Number.isFinite(n.thickness)) {
      problems.push(`node ${n.id} must have finite positive thickness`);
    }
    if (!Number.isFinite(n.angle)) problems.push(`node ${n.id} angle must be finite`);
    if (!Number.isFinite(n.bornAtHours)) problems.push(`node ${n.id} bornAtHours must be finite`);
    if (n.leaf && !Number.isFinite(n.leaf.angle)) {
      problems.push(`node ${n.id} leaf.angle must be finite`);
    }
    if (n.leaf) {
      unit(`node ${n.id} leaf.size`, n.leaf.size);
      unit(`node ${n.id} leaf.health`, n.leaf.health);
      unit(`node ${n.id} leaf.yellowing`, n.leaf.yellowing);
      unit(`node ${n.id} leaf.scorch`, n.leaf.scorch);
    }
    if (n.flower) unit(`node ${n.id} flower.openness`, n.flower.openness);
    if (!(n.budPressure >= 0) || !Number.isFinite(n.budPressure)) {
      problems.push(`node ${n.id} budPressure must be a finite number ≥ 0`);
    }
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
  const rf = plant.structure.rootFullness;
  if (!(rf >= 0) || !Number.isFinite(rf)) problems.push('rootFullness must be a finite number ≥ 0');

  const c = plant.condition;
  unit('soilMoisture', c.soilMoisture);
  unit('lightExposure', c.lightExposure);
  unit('turgor', c.turgor);
  unit('vigor', c.vigor);
  for (const [k, v] of Object.entries(c.stress)) unit(`stress.${k}`, v);
  if (!(c.hoursUnattended >= 0) || !Number.isFinite(c.hoursUnattended)) {
    problems.push('condition.hoursUnattended must be a finite number ≥ 0');
  }
  // A plant wakes exactly when hoursUnattended resets (see PlantCondition).
  if (c.dormant && c.hoursUnattended === 0) {
    problems.push('a dormant plant cannot have hoursUnattended 0 (waking resets both)');
  }
  if (species && c.dormant && c.hoursUnattended < species.needs.dormancyAfterHours) {
    problems.push(
      `dormant before dormancyAfterHours (${c.hoursUnattended} < ${species.needs.dormancyAfterHours})`,
    );
  }

  unit('flowering.progress', plant.flowering.progress);
  if (!(plant.pot.size >= 1) || !Number.isInteger(plant.pot.size)) {
    problems.push(`pot.size must be an integer ≥ 1, got ${plant.pot.size}`);
  }
  if (plant.lineage.length > MAX_LINEAGE) {
    problems.push(`lineage longer than ${MAX_LINEAGE}`);
  }
  if (!(plant.generation >= 0) || !Number.isInteger(plant.generation)) {
    problems.push(`generation must be an integer ≥ 0, got ${plant.generation}`);
  }
  if (!(plant.ageHours >= 0) || !Number.isFinite(plant.ageHours)) {
    problems.push(`ageHours must be a finite number ≥ 0, got ${plant.ageHours}`);
  }
  const bloomCount = plant.flowering.bloomCount;
  if (!(bloomCount >= 0) || !Number.isInteger(bloomCount)) {
    problems.push(`flowering.bloomCount must be an integer ≥ 0, got ${bloomCount}`);
  }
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
