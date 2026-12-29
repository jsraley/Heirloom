/**
 * Species and genes. Task 1C (#16).
 * Species are data (SpeciesDef); this module holds the registry and gene logic.
 */
import type { SpeciesDef, SpeciesId } from '../core';
import { SPECIES } from './registry';

export { randomGenes, takeCutting } from './genes';
export { PLAYABLE_SPECIES_IDS } from './registry';
export { validateSpecies } from './validateSpecies';

export function getSpecies(id: SpeciesId): SpeciesDef | undefined {
  return SPECIES.find((species) => species.id === id);
}

/** Every registered species, including sketches; see PLAYABLE_SPECIES_IDS. */
export function listSpecies(): SpeciesDef[] {
  return [...SPECIES];
}
