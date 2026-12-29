import { describe, expect, it } from 'vitest';
import { createClock, rng, validatePlant } from '../core';
import { newSave } from '../save';
import { getSpecies, PLAYABLE_SPECIES_IDS } from '../species';
import { addStarterPlant, applyPlantAction, movePlant } from './saveOps';

const empty = () => newSave(createClock({ realNow: () => 0 }), 'Sam');
const planted = () => addStarterPlant(empty(), { id: 'starter00001', random: rng(1), now: 0 });
const unlocked = (save = planted()) => ({
  ...save,
  windowsill: { slots: save.windowsill.slots.map((s) => ({ ...s, unlocked: true })) },
});

describe('addStarterPlant', () => {
  it('puts one valid, playable plant in the first slot', () => {
    const save = planted();
    expect(save.plants).toHaveLength(1);
    const plant = save.plants[0]!;
    expect(PLAYABLE_SPECIES_IDS).toContain(plant.speciesId);
    expect(plant.name).toBe(getSpecies(plant.speciesId)!.name);
    expect(plant.growerId).toBe(save.player.id);
    expect(save.windowsill.slots[0]!.plantId).toBe(plant.id);
    expect(validatePlant(plant)).toEqual([]);
  });

  it('leaves a save with plants alone', () => {
    const save = planted();
    expect(addStarterPlant(save, { id: 'other', random: rng(2), now: 0 })).toBe(save);
  });
});

describe('applyPlantAction', () => {
  it('returns a new save and plant without mutating', () => {
    const save = planted();
    const before = structuredClone(save);
    const next = applyPlantAction(save, 'starter00001', { type: 'water' })!;
    expect(save).toEqual(before);
    expect(next.plants[0]).not.toBe(save.plants[0]);
    expect(next.plants[0]!.condition.soilMoisture).toBeGreaterThan(
      save.plants[0]!.condition.soilMoisture,
    );
  });

  it('is null for an unknown plant', () => {
    expect(applyPlantAction(planted(), 'nobody', { type: 'water' })).toBeNull();
  });
});

describe('movePlant', () => {
  it('changes slot and counts as care', () => {
    const save = unlocked();
    save.plants[0]!.condition.hoursUnattended = 20;
    const next = movePlant(save, 'starter00001', 2)!;
    expect(next.windowsill.slots.map((s) => s.plantId)).toEqual([
      null,
      null,
      'starter00001',
      null,
      null,
    ]);
    expect(next.plants[0]!.condition.hoursUnattended).toBe(0);
    expect(save.windowsill.slots[0]!.plantId).toBe('starter00001');
  });

  it('refuses locked, occupied and missing spots, and unknown plants', () => {
    expect(movePlant(planted(), 'starter00001', 1)).toBeNull();
    expect(movePlant(unlocked(), 'starter00001', 0)).toBeNull();
    expect(movePlant(unlocked(), 'starter00001', 9)).toBeNull();
    expect(movePlant(unlocked(), 'nobody', 2)).toBeNull();
  });
});
