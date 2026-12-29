import { clamp01, randomFor, type PlantState, type SpeciesDef } from '../core';
import { DECISION, FLOWER } from './tuning';

/** Progress toward a bloom, and open flowers. Mutates `plant`, a private copy. */
export function updateFlowering(
  plant: PlantState,
  species: SpeciesDef,
  now: number,
  hours: number,
): void {
  const f = plant.flowering;
  const { nodes } = plant.structure;

  let blooming = false;
  let faded = false;
  for (const n of nodes) {
    if (!n.flower) continue;
    if (now - n.flower.bornAtHours >= FLOWER.lifeHours) {
      n.flower = null;
      faded = true;
    } else {
      n.flower.openness = clamp01(n.flower.openness + hours / FLOWER.openHours);
      blooming = true;
    }
  }
  if (blooming) {
    f.progress = 1;
    return;
  }
  if (faded) {
    f.progress = 0;
    return;
  }

  const { minAgeHours, minVigor, sustainHours } = species.flowering;
  const good =
    now >= minAgeHours &&
    nodes.length >= species.growth.matureNodes &&
    plant.condition.vigor >= minVigor;
  f.progress = clamp01(
    good ? f.progress + hours / sustainHours : f.progress - hours / (2 * sustainHours),
  );
  if (f.progress < 1) return;

  const chosen = nodes
    .filter((n) => n.leaf)
    .map((n) => ({
      n,
      rank: randomFor(plant.genes.seed, n.id, DECISION.bloom, f.bloomCount),
    }))
    .sort((a, b) => a.rank - b.rank || a.n.id - b.n.id)
    .slice(0, FLOWER.perBloom);
  if (chosen.length === 0) return;
  for (const { n } of chosen) n.flower = { openness: 0, bornAtHours: now };
  f.bloomCount++;
}
