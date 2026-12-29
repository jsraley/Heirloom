import { describe, expect, it, vi } from 'vitest';
import {
  createClock,
  HOUR_MS,
  rng,
  type KeyValueStorage,
  type PlantState,
  type SaveFile,
} from '../core';
import { newSave } from '../save';
import { tick } from '../sim';
import { getSpecies } from '../species';
import { createMoments, newBlooms } from './moments';
import { MOMENTS_KEY } from './momentRecord';
import { revealMutation } from './mutationReveal';
import { EFFECT_SECONDS } from './petals';
import { addStarterPlant } from './saveOps';

const NOW = Date.UTC(2026, 5, 1);

function fresh(): SaveFile {
  const file = newSave(createClock({ realNow: () => NOW }), 'Sam');
  return addStarterPlant(file, { id: 'first', random: rng(1), now: NOW });
}

function memoryStorage(): KeyValueStorage {
  const data = new Map<string, string>();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

const bloomed = (file: SaveFile, count = 1): SaveFile => ({
  ...file,
  plants: file.plants.map((p) => ({ ...p, flowering: { progress: 1, bloomCount: count } })),
});

function moments(storage = memoryStorage(), still = false) {
  const announce = vi.fn();
  return { announce, ...createMoments({ storage, announce, reducedMotion: () => still }) };
}

describe('blooms', () => {
  it('detects a bloom across a long catch-up tick', () => {
    const file = fresh();
    const species = getSpecies(file.plants[0]!.speciesId)!;
    const ready = structuredClone(file.plants[0]!);
    // Grown, old enough and nearly there.
    const node = ready.structure.nodes[1]!;
    ready.structure.nodes.push(
      ...Array.from({ length: species.growth.matureNodes }, (_, i) => ({
        ...node,
        id: 100 + i,
        parent: node.id,
      })),
    );
    ready.structure.nextNodeId = 200;
    ready.ageHours = species.flowering.minAgeHours;
    ready.flowering.progress = 0.99;
    ready.condition.vigor = 1;
    const after = tick(ready, { light: 0.55, lightSide: 1 }, species, 6);
    expect(newBlooms([ready], {})).toEqual([]);
    expect(newBlooms([after], {})).toEqual([after]);
    expect(newBlooms([after], { [after.id]: after.flowering.bloomCount })).toEqual([]);
  });

  it('celebrates each bloom once, also after a reload', () => {
    const storage = memoryStorage();
    const file = bloomed(fresh());
    const first = moments(storage);
    first.check(file, true);
    first.check(file, false);
    expect(first.announce.mock.calls.filter(([m]) => /bloomed/.test(m))).toEqual([
      [`While you were away, ${file.plants[0]!.name} bloomed!`],
    ]);
    const reloaded = moments(storage);
    reloaded.check(file, true);
    expect(reloaded.announce).not.toHaveBeenCalled();
    reloaded.check(bloomed(file, 2), false);
    expect(reloaded.announce).toHaveBeenCalledWith(`${file.plants[0]!.name} is blooming!`);
  });

  it("ignores an earlier game's record", () => {
    const storage = memoryStorage();
    moments(storage).check(bloomed(fresh()), false);
    const next = moments(storage);
    // Same plant id, new player.
    next.check(bloomed(fresh()), false);
    expect(next.announce).toHaveBeenCalledTimes(1);
  });

  it('still celebrates only once when storage fails or holds junk', () => {
    const storage = memoryStorage();
    storage.setItem(MOMENTS_KEY, 'junk');
    storage.setItem = () => {
      throw new Error('quota');
    };
    const m = moments(storage);
    const file = bloomed(fresh());
    m.check(file, false);
    m.check(file, false);
    expect(m.announce).toHaveBeenCalledTimes(1);
  });

  it.each([false, true])('draws petals for a while, then stops (still: %s)', (still) => {
    const m = moments(memoryStorage(), still);
    const file = bloomed(fresh());
    m.check(file, false);
    const calls: string[] = [];
    const ctx = new Proxy({} as Record<string | symbol, unknown>, {
      get: (target, key) => (key in target ? target[key] : () => calls.push(String(key))),
    }) as unknown as CanvasRenderingContext2D;
    const size = { width: 600, height: 700 };
    m.paint(ctx, 'first', size, 100);
    expect(calls).toContain('ellipse');
    calls.length = 0;
    m.paint(ctx, 'first', size, 100 + EFFECT_SECONDS);
    m.paint(ctx, 'first', size, 101 + EFFECT_SECONDS);
    expect(calls).toEqual([]);
  });
});

describe('mutation reveal', () => {
  const cutting = (mutations: string[], generation = 1): PlantState => {
    const plant = fresh().plants[0]!;
    return {
      ...plant,
      id: 'child',
      generation,
      genes: { ...plant.genes, mutations },
      lineage: [{ plantId: 'first', plantName: 'Mum', growerId: 'g', growerName: 'Sam' }],
    };
  };

  it('reveals the traits of a planted cutting', () => {
    expect(revealMutation(cutting(['giant-leaf']))?.message).toMatch(/carries giant leaf!/);
    expect(revealMutation(cutting([]))).toBeNull();
    expect(revealMutation(cutting(['giant-leaf'], 0))).toBeNull();
  });

  it('skips traits the parent already had', () => {
    const parent = cutting(['giant-leaf']);
    expect(revealMutation(cutting(['giant-leaf']), parent)).toBeNull();
    expect(revealMutation(cutting(['giant-leaf', 'lance-leaf']), parent)?.tags).toEqual([
      'lance-leaf',
    ]);
  });

  it('is announced once', () => {
    const storage = memoryStorage();
    const file = fresh();
    const planted = { ...file, plants: [...file.plants, cutting(['golden-flush'])] };
    const m = moments(storage);
    m.check(planted, false);
    moments(storage).check(planted, false);
    m.check(planted, false);
    expect(m.announce).toHaveBeenCalledTimes(1);
  });
});

it('announces each newly unlocked pot once', () => {
  const file = fresh();
  const slots = file.windowsill.slots.map((s, i) => ({ ...s, unlocked: i <= 1 }));
  const m = moments();
  m.check({ ...file, windowsill: { slots } }, false);
  m.check({ ...file, windowsill: { slots }, lastSimulatedAt: NOW + HOUR_MS }, false);
  expect(m.announce.mock.calls).toEqual([
    ['A new pot is yours: spot 2. Your plant is all grown up.'],
  ]);
});
