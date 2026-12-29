import { describe, expect, it } from 'vitest';
import { isLeafShape } from '../core';
import { getSpecies, listSpecies, PLAYABLE_SPECIES_IDS, validateSpecies } from './index';

describe('registry', () => {
  it('lists the vine and the upright sketch', () => {
    expect(listSpecies().map((s) => s.habit)).toEqual(['trailing', 'upright']);
  });

  it('has unique ids, all resolvable', () => {
    const all = listSpecies();
    expect(new Set(all.map((s) => s.id)).size).toBe(all.length);
    for (const s of all) expect(getSpecies(s.id)).toBe(s);
  });

  it('returns undefined for unknown ids', () => {
    expect(getSpecies('no-such-plant')).toBeUndefined();
    expect(getSpecies('')).toBeUndefined();
  });

  it('cannot be changed through the returned list', () => {
    listSpecies().pop();
    expect(listSpecies()).toHaveLength(2);
  });

  it('offers only the vine to players, not the sketch', () => {
    expect(PLAYABLE_SPECIES_IDS).toEqual(['tumbleheart']);
    for (const id of PLAYABLE_SPECIES_IDS) expect(getSpecies(id)).toBeDefined();
  });

  it.each(listSpecies().map((s) => [s.id, s] as const))('%s is valid', (_id, species) => {
    expect(validateSpecies(species)).toEqual([]);
    expect(species.genes.leafShapes.every(isLeafShape)).toBe(true);
  });
});
