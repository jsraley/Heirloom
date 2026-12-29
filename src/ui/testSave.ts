/** A small windowsill for tests: two plants, one empty spot, one locked. */
import { FORMAT_VERSION, type CuttingPayload, type SaveFile } from '../core';
import { allFixtures } from '../core/fixtures';

export function testSave(): SaveFile {
  const plants = [structuredClone(allFixtures.healthy), structuredClone(allFixtures.flowering)];
  const ids = [plants[0]?.id ?? null, plants[1]?.id ?? null, null, null];
  return {
    formatVersion: FORMAT_VERSION,
    player: { id: 'fixturePlayer', displayName: 'Sam' },
    windowsill: {
      slots: ids.map((plantId, i) => ({
        light: 0.2 + i * 0.2,
        lightSide: 1,
        unlocked: i < 3,
        plantId,
      })),
    },
    plants,
    lastSimulatedAt: 0,
    createdAt: 0,
  };
}

export const testCutting: CuttingPayload = {
  formatVersion: FORMAT_VERSION,
  speciesId: allFixtures.healthy.speciesId,
  genes: allFixtures.healthy.genes,
  lineage: [{ plantId: 'fxFriend0001', plantName: 'Pothos', growerId: 'p9', growerName: 'Sam' }],
  generation: 1,
};
