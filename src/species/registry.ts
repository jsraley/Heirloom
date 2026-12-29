import type { SpeciesDef, SpeciesId } from '../core';
import { kitewood } from './kitewood';
import { tumbleheart } from './tumbleheart';

/** Every species. Adding one means adding a data file and listing it here. */
export const SPECIES: readonly SpeciesDef[] = [tumbleheart, kitewood];

/**
 * Species ready to be given to players. A registered species that is missing
 * here is a sketch: it can be looked up (so tools and tests can use it), but the
 * game must not offer it as a starter. The first entry is the default starter.
 */
export const PLAYABLE_SPECIES_IDS: readonly SpeciesId[] = [tumbleheart.id];
