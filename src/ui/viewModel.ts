/** Turns a ViewState into what the screens need. Pure functions. */
import type { PlantState, SaveFile } from '../core';
import { lightWord, slotLabel, type SlotKind } from './text';
import type { ViewState } from './index';

export interface SlotView {
  index: number;
  kind: SlotKind;
  plantId: string | null;
  name: string;
  label: string;
  lightWord: string;
  light: number;
}

export interface SillView {
  /** The side the window is on; the sill gets brighter toward it. */
  windowSide: -1 | 1;
  slots: SlotView[];
}

export function sillView(save: SaveFile): SillView {
  const plants = new Map(save.plants.map((p) => [p.id, p]));
  const slots = save.windowsill.slots.map((slot, index): SlotView => {
    const plant = slot.plantId === null ? undefined : plants.get(slot.plantId);
    const kind: SlotKind = !slot.unlocked ? 'locked' : plant ? 'plant' : 'empty';
    const name = kind === 'plant' && plant ? plant.name : '';
    return {
      index,
      kind,
      plantId: kind === 'plant' && plant ? plant.id : null,
      name,
      label: slotLabel(index, kind, slot.light, name),
      lightWord: lightWord(slot.light),
      light: slot.light,
    };
  });
  const lean = save.windowsill.slots.reduce((sum, s) => sum + s.lightSide, 0);
  return { windowSide: lean < 0 ? -1 : 1, slots };
}

/** Spots a plant can be moved or planted into. */
export function freeSlots(save: SaveFile): SlotView[] {
  return sillView(save).slots.filter(
    (s) => s.kind === 'empty' && save.windowsill.slots[s.index]?.plantId === null,
  );
}

export function selectedPlant(state: ViewState): PlantState | null {
  return state.save.plants.find((p) => p.id === state.selectedPlantId) ?? null;
}
