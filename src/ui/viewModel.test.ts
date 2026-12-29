import { describe, expect, it } from 'vitest';
import { testSave } from './testSave';
import { freeSlots, selectedPlant, sillView } from './viewModel';

describe('view model', () => {
  it('maps slots to plants, empty pots and locks', () => {
    const view = sillView(testSave());
    expect(view.slots.map((s) => s.kind)).toEqual(['plant', 'plant', 'empty', 'locked']);
    expect(view.slots[0]?.name).toBe('Fern Gully');
    expect(view.windowSide).toBe(1);
  });

  it('puts the window on the side the light comes from', () => {
    const save = testSave();
    save.windowsill.slots.forEach((s) => (s.lightSide = -1));
    expect(sillView(save).windowSide).toBe(-1);
  });

  it('treats a slot pointing at a missing plant as empty, but not free', () => {
    const save = testSave();
    save.plants = [];
    expect(sillView(save).slots[0]?.kind).toBe('empty');
    expect(freeSlots(save).map((s) => s.index)).toEqual([2]);
  });

  it('offers only unlocked empty slots and finds the selected plant', () => {
    const save = testSave();
    expect(freeSlots(save).map((s) => s.index)).toEqual([2]);
    const state = { save, selectedPlantId: 'fxFlowering1', pendingCutting: null, dev: false };
    expect(selectedPlant(state)?.name).toBe('Bloom');
    expect(selectedPlant({ ...state, selectedPlantId: 'gone' })).toBeNull();
  });
});
