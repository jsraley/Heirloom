/** Pot unlocks. Pure: the unlocked flags in the save are the only record needed. */
import { HOUR_MS, type PlantState, type SaveFile } from '../core';
import { SLOT_COUNT } from '../save';
import { getSpecies } from '../species';

/** How long a save has to exist for the last pot, if no second generation comes first. */
export const SEASONED_HOURS = 14 * 24;

/** Things that happen but leave nothing in the save to derive them from. */
export interface ProgressEvents {
  /** The player took a cutting (shared one of their plants). */
  cuttingTaken?: boolean;
}

export interface Progress {
  /** The same object as the input when nothing was unlocked. */
  save: SaveFile;
  /** Indexes of the slots unlocked just now. */
  unlocked: number[];
}

const isMature = (plant: PlantState): boolean => {
  const species = getSpecies(plant.speciesId);
  return species !== undefined && plant.structure.nodes.length >= species.growth.matureNodes;
};

/**
 * One milestone per slot, by index. Slot 0 is unlocked from the start. Each is
 * independent of the others, so they can be reached in any order.
 */
const MILESTONES: readonly ((save: SaveFile, now: number, events: ProgressEvents) => boolean)[] = [
  () => true,
  // A plant has grown up.
  (save) => save.plants.some(isMature),
  // The first cutting, taken or planted.
  (save, _now, events) =>
    events.cuttingTaken === true || save.plants.some((p) => p.generation >= 1),
  // The first flower.
  (save) => save.plants.some((p) => p.flowering.bloomCount > 0),
  // Two weeks of play, or a second generation of cuttings.
  (save, now) =>
    now - save.createdAt >= SEASONED_HOURS * HOUR_MS || save.plants.some((p) => p.generation >= 2),
];

/** Unlocks every slot whose milestone has been reached. Never locks one again. */
export function unlockSlots(save: SaveFile, now: number, events: ProgressEvents = {}): Progress {
  const unlocked: number[] = [];
  const slots = save.windowsill.slots.map((slot, i) => {
    if (slot.unlocked || i >= SLOT_COUNT || !MILESTONES[i]?.(save, now, events)) return slot;
    unlocked.push(i);
    return { ...slot, unlocked: true };
  });
  return { save: unlocked.length ? { ...save, windowsill: { slots } } : save, unlocked };
}
