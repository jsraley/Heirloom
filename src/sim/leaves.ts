import { clamp01, randomFor, type PlantState } from '../core';
import { DECISION, LEAF } from './tuning';

/**
 * Yellowing, scorch, health and leaf drop. Mutates `plant`, which must be a
 * private copy.
 */
export function updateLeaves(plant: PlantState, now: number, hours: number): void {
  const { stress } = plant.condition;
  const leafy = plant.structure.nodes.filter((n) => n.leaf).sort((a, b) => a.id - b.id);
  let count = leafy.length;

  for (const n of leafy) {
    const leaf = n.leaf as NonNullable<typeof n.leaf>;
    // Some leaves are tougher than others, so they don't all go at once.
    const frailty = 0.5 + 1.5 * randomFor(plant.genes.seed, n.id, DECISION.frailty);
    const age = now - n.bornAtHours > LEAF.oldAfterHours ? 1.5 : 0.5;

    leaf.yellowing = clamp01(
      stress.overwater > 0.2
        ? leaf.yellowing + (stress.overwater * age * frailty * hours) / LEAF.yellowingHours
        : leaf.yellowing - hours / LEAF.yellowingFadeHours,
    );
    leaf.scorch = clamp01(
      stress.highLight > 0.2
        ? leaf.scorch + (stress.highLight * frailty * hours) / LEAF.scorchHours
        : leaf.scorch - hours / LEAF.scorchFadeHours,
    );

    const drought = Math.max(0, stress.drought - LEAF.droughtDamageFrom) * age;
    const burn = Math.max(0, leaf.yellowing - 0.7) + Math.max(0, leaf.scorch - 0.7);
    const damage = drought / LEAF.droughtDamageHours + burn / LEAF.burnDamageHours;
    leaf.health = clamp01(
      damage > 0 ? leaf.health - damage * frailty * hours : leaf.health + hours / LEAF.healHours,
    );

    if (leaf.health < LEAF.dropHealth) {
      if (count > LEAF.minLeaves) {
        n.leaf = null;
        count--;
      } else {
        leaf.health = LEAF.dropHealth;
      }
    }
  }
}
