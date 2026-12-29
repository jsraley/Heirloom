/** The reveal for a cutting that rolled something rare. Pure. */
import type { PlantState } from '../core';

export interface MutationReveal {
  /** The rare tags that are new to this plant. */
  tags: string[];
  message: string;
}

/**
 * What to reveal about a planted cutting, or null if it has nothing rare.
 * With the parent at hand, traits it already had are not news; without it (a
 * friend's cutting) every trait the plant carries is.
 */
export function revealMutation(plant: PlantState, parent?: PlantState): MutationReveal | null {
  if (plant.generation < 1) return null;
  const known = new Set(parent?.genes.mutations);
  const tags = plant.genes.mutations.filter((tag) => !known.has(tag));
  if (tags.length === 0) return null;
  const names = tags.map((tag) => tag.replace(/-/g, ' ')).join(' and ');
  return { tags, message: `Something rare: ${plant.name} carries ${names}!` };
}
