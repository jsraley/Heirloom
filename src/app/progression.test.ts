import { describe, expect, it } from 'vitest';
import { createClock, HOUR_MS, rng, type PlantState, type SaveFile } from '../core';
import { newSave, SLOT_COUNT } from '../save';
import { getSpecies } from '../species';
import { SEASONED_HOURS, unlockSlots } from './progression';
import { addStarterPlant } from './saveOps';

const NOW = Date.UTC(2026, 5, 1);

function fresh(): SaveFile {
  const file = newSave(createClock({ realNow: () => NOW }), 'Sam');
  return addStarterPlant(file, { id: 'first', random: rng(1), now: NOW });
}

const withPlant = (change: (plant: PlantState) => void): SaveFile => {
  const file = structuredClone(fresh());
  change(file.plants[0]!);
  return file;
};

const grow = (plant: PlantState, count: number) => {
  const node = plant.structure.nodes[0]!;
  plant.structure.nodes = Array.from({ length: count }, (_, id) => ({ ...node, id }));
};

const open = (file: SaveFile) => file.windowsill.slots.map((s) => s.unlocked);
const mature = () => getSpecies(fresh().plants[0]!.speciesId)!.growth.matureNodes;

describe('unlockSlots', () => {
  it('unlocks nothing for a new player, and returns the same save', () => {
    const file = fresh();
    const result = unlockSlots(file, NOW);
    expect(result.unlocked).toEqual([]);
    expect(result.save).toBe(file);
  });

  it('unlocks the second pot when a plant matures, not before', () => {
    const nearly = withPlant((p) => grow(p, mature() - 1));
    expect(unlockSlots(nearly, NOW).unlocked).toEqual([]);
    const grown = withPlant((p) => grow(p, mature()));
    expect(unlockSlots(grown, NOW).unlocked).toEqual([1]);
    expect(grown.windowsill.slots[1]!.unlocked).toBe(false);
  });

  it('unlocks the third pot for a cutting taken or planted', () => {
    expect(unlockSlots(fresh(), NOW, { cuttingTaken: true }).unlocked).toEqual([2]);
    const planted = withPlant((p) => (p.generation = 1));
    expect(unlockSlots(planted, NOW).unlocked).toEqual([2]);
  });

  it('unlocks the fourth pot at the first flower', () => {
    const flowered = withPlant((p) => (p.flowering.bloomCount = 1));
    expect(unlockSlots(flowered, NOW).unlocked).toEqual([3]);
  });

  it('unlocks the fifth pot after two weeks, or at a second generation', () => {
    const file = fresh();
    const end = NOW + SEASONED_HOURS * HOUR_MS;
    expect(unlockSlots(file, end - 1).unlocked).toEqual([]);
    expect(unlockSlots(file, end).unlocked).toEqual([4]);
    const second = withPlant((p) => (p.generation = 2));
    expect(unlockSlots(second, NOW).unlocked).toEqual([2, 4]);
  });

  it('never locks a pot again, and reports each only once', () => {
    const grown = withPlant((p) => grow(p, mature()));
    const once = unlockSlots(grown, NOW).save;
    const pruned = { ...once, plants: fresh().plants };
    const again = unlockSlots(pruned, NOW);
    expect(again.unlocked).toEqual([]);
    expect(open(again.save)).toEqual([true, true, false, false, false]);
  });

  it('never has more than SLOT_COUNT pots', () => {
    const all = withPlant((p) => {
      grow(p, mature());
      p.generation = 3;
      p.flowering.bloomCount = 4;
    });
    const { save } = unlockSlots(all, NOW + 999 * HOUR_MS, { cuttingTaken: true });
    expect(open(save)).toEqual(Array(SLOT_COUNT).fill(true));
    expect(unlockSlots(save, NOW).unlocked).toEqual([]);
  });
});
