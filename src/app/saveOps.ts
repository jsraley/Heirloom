/** Changes to a SaveFile. Pure: inputs are never mutated (the renderer caches by identity). */
import type {
  PlantAction,
  PlantId,
  PlantState,
  Rng,
  SaveFile,
  SpeciesDef,
  SpeciesId,
} from '../core';
import { applyAction, createSeedling } from '../sim';
import { getSpecies, PLAYABLE_SPECIES_IDS, randomGenes } from '../species';

export const findPlant = (save: SaveFile, id: PlantId): PlantState | undefined =>
  save.plants.find((plant) => plant.id === id);

export const replacePlant = (save: SaveFile, next: PlantState): SaveFile => ({
  ...save,
  plants: save.plants.map((plant) => (plant.id === next.id ? next : plant)),
});

/** The save after a care action, or null if the plant or its species is unknown. */
export function applyPlantAction(
  save: SaveFile,
  plantId: PlantId,
  action: PlantAction,
): SaveFile | null {
  const plant = findPlant(save, plantId);
  const species = plant && getSpecies(plant.speciesId);
  if (!plant || !species) return null;
  return replacePlant(save, applyAction(plant, action, species));
}

/**
 * Move a plant to an empty, unlocked spot. Moving counts as care, so the plant
 * also gets a 'moved' action. null if the move isn't allowed.
 */
export function movePlant(save: SaveFile, plantId: PlantId, toSlot: number): SaveFile | null {
  const target = save.windowsill.slots[toSlot];
  if (!target?.unlocked || target.plantId !== null) return null;
  if (!save.windowsill.slots.some((slot) => slot.plantId === plantId)) return null;
  const slots = save.windowsill.slots.map((slot, i) => {
    if (i === toSlot) return { ...slot, plantId };
    return slot.plantId === plantId ? { ...slot, plantId: null } : slot;
  });
  return applyPlantAction({ ...save, windowsill: { slots } }, plantId, { type: 'moved' });
}

export interface StarterOptions {
  id: PlantId;
  random: Rng;
  /** Game time of planting. */
  now: number;
  speciesId?: SpeciesId;
}

/**
 * Gives a player with no plants their first one, in the first slot. A save that
 * already has a plant is returned unchanged.
 */
export function addStarterPlant(save: SaveFile, options: StarterOptions): SaveFile {
  if (save.plants.length > 0) return save;
  const speciesId = options.speciesId ?? PLAYABLE_SPECIES_IDS[0];
  const species: SpeciesDef | undefined =
    speciesId === undefined ? undefined : getSpecies(speciesId);
  if (!species) throw new Error(`No playable starter species: ${String(speciesId)}`);
  const plant = createSeedling(species, randomGenes(species, options.random), {
    id: options.id,
    name: species.name,
    grower: save.player,
    plantedAt: options.now,
    generation: 0,
    lineage: [],
  });
  const slots = save.windowsill.slots.map((slot, i) =>
    i === 0 ? { ...slot, plantId: plant.id } : slot,
  );
  return { ...save, plants: [plant], windowsill: { slots } };
}
