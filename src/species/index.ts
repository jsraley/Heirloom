/**
 * Species and genes. Task 1C (#16).
 * Species are data (SpeciesDef); this module holds the registry and gene logic.
 */
import {
  notImplemented,
  type CuttingPayload,
  type Genes,
  type PlantState,
  type Rng,
  type SpeciesDef,
  type SpeciesId,
} from '../core';

export function getSpecies(id: SpeciesId): SpeciesDef | undefined {
  void id;
  return notImplemented('species.getSpecies');
}

export function listSpecies(): SpeciesDef[] {
  return notImplemented('species.listSpecies');
}

/** Problems with a species definition; empty means valid. */
export function validateSpecies(species: SpeciesDef): string[] {
  void species;
  return notImplemented('species.validateSpecies');
}

/** Genes for a brand-new starter plant. */
export function randomGenes(species: SpeciesDef, random: Rng): Genes {
  void [species, random];
  return notImplemented('species.randomGenes');
}

/**
 * Take a cutting: parent's genes with small drift on every gene, plus a rare
 * bigger mutation. The parent goes first in the lineage (capped at MAX_LINEAGE).
 */
export function takeCutting(parent: PlantState, species: SpeciesDef, random: Rng): CuttingPayload {
  void [parent, species, random];
  return notImplemented('species.takeCutting');
}
