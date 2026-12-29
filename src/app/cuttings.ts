/** Planting a cutting into a save. Pure: the save is not changed. */
import type { CuttingPayload, PlantId, SaveFile } from '../core';
import { createSeedling } from '../sim';
import { getSpecies } from '../species';
import { cleanPlantName } from './names';

export interface PlantingOptions {
  slotIndex: number;
  name: string;
  id: PlantId;
  /** Game time of planting. */
  now: number;
}

/** The save with the cutting growing in that pot, or null if it can't go there. */
export function plantCutting(
  save: SaveFile,
  cutting: CuttingPayload,
  { slotIndex, name, id, now }: PlantingOptions,
): SaveFile | null {
  const slot = save.windowsill.slots[slotIndex];
  const species = getSpecies(cutting.speciesId);
  if (!slot?.unlocked || slot.plantId !== null || !species) return null;
  const plant = createSeedling(species, cutting.genes, {
    id,
    name: cleanPlantName(name),
    grower: save.player,
    plantedAt: now,
    generation: cutting.generation,
    lineage: cutting.lineage,
  });
  const slots = save.windowsill.slots.map((s, i) => (i === slotIndex ? { ...s, plantId: id } : s));
  return { ...save, plants: [...save.plants, plant], windowsill: { slots } };
}
