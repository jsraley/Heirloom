import { describe, expect, it } from 'vitest';
import {
  FORMAT_VERSION,
  HOUR_MS,
  createClock,
  validatePlant,
  type Environment,
  type KeyValueStorage,
  type PlantState,
  type SaveFile,
  type SpeciesDef,
} from '../core';
import { allFixtures, fixtureSpecies, healthy } from '../core/fixtures';
import {
  CHUNK_HOURS,
  CORRUPT_BACKUP_KEY,
  MAX_CATCH_UP_HOURS,
  SAVE_KEY,
  MAX_PLAUSIBLE_VERSION_AHEAD,
  SLOT_COUNT,
  UnsupportedVersionError,
  applyMigrations,
  backupAndReset,
  migrateAndRepair,
  catchUp,
  environmentFor,
  load,
  migrate,
  newSave,
  resetSave,
  resyncClock,
  save,
  type CatchUpDeps,
} from './index';

const T0 = Date.UTC(2026, 11, 1);

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const storage: KeyValueStorage = {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
  return { ...storage, data };
}

const clockAt = (ms: number) => createClock({ realNow: () => ms });

/** A save with the given plants in the first slots. */
function saveWith(...plants: PlantState[]): SaveFile {
  const file = newSave(clockAt(T0), 'Sam');
  plants.forEach((p, i) => {
    const slot = file.windowsill.slots[i]!;
    slot.plantId = p.id;
    slot.unlocked = true;
  });
  file.plants = structuredClone(plants);
  return file;
}

function fakeDeps() {
  const calls: { plant: PlantState; env: Environment; species: SpeciesDef; dt: number }[] = [];
  const deps: CatchUpDeps = {
    tick: (plant, env, species, dt) => {
      calls.push({ plant, env, species, dt });
      return { ...plant, ageHours: plant.ageHours + dt };
    },
    getSpecies: (id) => (id === fixtureSpecies.id ? fixtureSpecies : undefined),
  };
  return { deps, calls };
}

const after = (hours: number) => T0 + hours * HOUR_MS;

describe('load and save', () => {
  it('returns null when nothing is saved', () => {
    expect(load(memoryStorage())).toBeNull();
  });

  it('round-trips a save with every fixture plant', () => {
    const storage = memoryStorage();
    for (const plant of Object.values(allFixtures)) {
      const file = saveWith(plant);
      save(storage, file);
      expect(storage.data.has(SAVE_KEY)).toBe(true);
      expect(load(storage)).toEqual(file);
    }
  });

  const good = () => saveWith(healthy);
  const corrupt: [string, string][] = [
    ['truncated JSON', JSON.stringify(good()).slice(0, 40)],
    ['empty string', ''],
    ['null', 'null'],
    ['an array', '[]'],
    ['no version', '{}'],
    ['unknown old version', JSON.stringify({ ...good(), formatVersion: 0 })],
    ['text version', JSON.stringify({ ...good(), formatVersion: '1' })],
    ['only a version', `{"formatVersion":${FORMAT_VERSION}}`],
    ['bad player', JSON.stringify({ ...good(), player: null })],
    ['bad slot', JSON.stringify({ ...good(), windowsill: { slots: [null] } })],
    ['wrong slot count', JSON.stringify({ ...good(), windowsill: { slots: [] } })],
    ['bad timestamp', JSON.stringify({ ...good(), lastSimulatedAt: null })],
  ];

  it.each(corrupt)('backs up and returns null for %s', (_name, text) => {
    const storage = memoryStorage({ [SAVE_KEY]: text });
    expect(load(storage)).toBeNull();
    expect(storage.data.get(CORRUPT_BACKUP_KEY)).toBe(text);
  });

  it('still returns null when the backup cannot be written', () => {
    const storage: KeyValueStorage = {
      getItem: () => '{oops',
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: () => {},
    };
    expect(load(storage)).toBeNull();
  });

  it('throws for a newer save and leaves storage alone', () => {
    const text = JSON.stringify({ ...saveWith(healthy), formatVersion: FORMAT_VERSION + 1 });
    const storage = memoryStorage({ [SAVE_KEY]: text });
    expect(() => load(storage)).toThrow(UnsupportedVersionError);
    expect([...storage.data]).toEqual([[SAVE_KEY, text]]);
  });
});

describe('migrate', () => {
  it('accepts a current save', () => {
    const file = saveWith(healthy);
    expect(migrate(structuredClone(file))).toEqual(file);
  });

  it('throws on newer, unknown or missing versions', () => {
    const file = saveWith();
    expect(() => migrate({ ...file, formatVersion: FORMAT_VERSION + 1 })).toThrow(
      UnsupportedVersionError,
    );
    for (const formatVersion of [0, -1, 1.5, '1', undefined]) {
      expect(() => migrate({ ...file, formatVersion })).toThrow();
    }
    expect(() => migrate(undefined)).toThrow();
  });

  it('runs migrations in order without mutating the input', () => {
    const raw = { formatVersion: 1, trail: 'a' };
    const out = applyMigrations(
      raw,
      {
        1: (o) => ({ ...o, trail: `${String(o.trail)}b` }),
        2: (o) => ({ ...o, trail: `${String(o.trail)}c` }),
      },
      3,
    );
    expect(out).toEqual({ formatVersion: 3, trail: 'abc' });
    expect(raw).toEqual({ formatVersion: 1, trail: 'a' });
  });

  it('throws when a step is missing', () => {
    expect(() => applyMigrations({ formatVersion: 1 }, {}, 2)).toThrow(/No migration/);
  });
});

describe('newSave', () => {
  const file = newSave(clockAt(T0), 'Sam');

  it('creates an empty save stamped with the clock time', () => {
    expect(file.formatVersion).toBe(FORMAT_VERSION);
    expect(file.player.displayName).toBe('Sam');
    expect(file.player.id).toMatch(/^[A-Za-z0-9_-]{12}$/);
    expect(file.plants).toEqual([]);
    expect(file.createdAt).toBe(T0);
    expect(file.lastSimulatedAt).toBe(T0);
    expect(migrate(file)).toEqual(file);
  });

  it('has 5 empty slots, only the first unlocked, with varied light', () => {
    const { slots } = file.windowsill;
    expect(slots).toHaveLength(5);
    expect(slots.map((s) => s.unlocked)).toEqual([true, false, false, false, false]);
    expect(slots.every((s) => s.plantId === null)).toBe(true);
    expect(new Set(slots.map((s) => s.light)).size).toBe(5);
    expect(slots.every((s) => s.light >= 0 && s.light <= 1)).toBe(true);
    // Light comes from the right for slots left of the window, and vice versa.
    expect(slots.map((s) => s.lightSide)).toEqual([1, 1, 1, -1, -1]);
  });

  it('gives each player a different id and each save its own slots', () => {
    const other = newSave(clockAt(T0), 'Sam');
    expect(other.player.id).not.toBe(file.player.id);
    expect(other.windowsill.slots[0]).not.toBe(file.windowsill.slots[0]);
  });
});

describe('catchUp', () => {
  it.each([0.001, 1, CHUNK_HOURS, CHUNK_HOURS + 0.5, 47, 500])(
    'ticks a total of %s hours in bounded chunks',
    (hours) => {
      const { deps, calls } = fakeDeps();
      const out = catchUp(saveWith(healthy), after(hours), deps);
      expect(calls.reduce((sum, c) => sum + c.dt, 0)).toBeCloseTo(hours, 6);
      expect(calls.every((c) => c.dt > 0 && c.dt <= CHUNK_HOURS)).toBe(true);
      expect(calls).toHaveLength(Math.ceil(hours / CHUNK_HOURS - 1e-9));
      expect(out.lastSimulatedAt).toBe(after(hours));
      expect(out.plants[0]!.ageHours).toBeCloseTo(healthy.ageHours + hours, 6);
      expect(validatePlant(out.plants[0]!)).toEqual([]);
    },
  );

  it('feeds each tick the result of the one before', () => {
    const { deps, calls } = fakeDeps();
    catchUp(saveWith(healthy), after(CHUNK_HOURS * 3), deps);
    expect(calls.map((c) => c.plant.ageHours - healthy.ageHours)).toEqual([0, 6, 12]);
  });

  it('simulates every plant for the whole gap', () => {
    const { deps, calls } = fakeDeps();
    const out = catchUp(saveWith(healthy, allFixtures.seedling), after(20), deps);
    expect(out.plants.map((p) => p.id)).toEqual([healthy.id, allFixtures.seedling.id]);
    expect(out.plants[1]!.ageHours).toBeCloseTo(allFixtures.seedling.ageHours + 20);
    expect(calls).toHaveLength(8);
  });

  it.each([
    [1, 1, 1],
    [1, -1, -1],
    [-1, 1, -1],
    [-1, -1, 1],
  ] as const)('slot side %i with pot facing %i lights side %i', (side, facing, expected) => {
    const { deps, calls } = fakeDeps();
    const file = saveWith({ ...healthy, pot: { size: 2, facing } });
    file.windowsill.slots[0]!.lightSide = side;
    file.windowsill.slots[0]!.light = 0.42;
    catchUp(file, after(1), deps);
    expect(calls[0]!.env).toEqual({ light: 0.42, lightSide: expected });
    expect(calls[0]!.species).toBe(fixtureSpecies);
    expect(environmentFor(file.windowsill.slots[0]!, file.plants[0]!)).toEqual(calls[0]!.env);
  });

  it('uses the slot that holds the plant', () => {
    const { deps, calls } = fakeDeps();
    const file = saveWith(healthy);
    file.windowsill.slots[0]!.plantId = null;
    file.windowsill.slots[4]!.plantId = healthy.id;
    catchUp(file, after(1), deps);
    expect(calls[0]!.env).toEqual({ light: file.windowsill.slots[4]!.light, lightSide: -1 });
  });

  it('keeps plants of unknown species, or in no slot, as they are', () => {
    const { deps, calls } = fakeDeps();
    const stranger = { ...healthy, id: 'stranger0001', speciesId: 'no-such-species' };
    const homeless = { ...healthy, id: 'homeless0001' };
    const file = saveWith(stranger, healthy);
    file.plants.push(homeless);
    const out = catchUp(file, after(3), deps);
    expect(out.plants[0]).toEqual(stranger);
    expect(out.plants[2]).toEqual(homeless);
    expect(out.plants[1]!.ageHours).toBeCloseTo(healthy.ageHours + 3);
    expect(calls).toHaveLength(1);
  });

  it('returns the file unchanged when the clock went backwards', () => {
    const { deps, calls } = fakeDeps();
    const file = saveWith(healthy);
    expect(catchUp(file, T0 - 1, deps)).toBe(file);
    expect(catchUp(file, Number.NaN, deps)).toBe(file);
    expect(calls).toEqual([]);
  });

  it('does not tick when no time has passed', () => {
    const { deps, calls } = fakeDeps();
    const file = saveWith(healthy);
    expect(catchUp(file, T0, deps)).toEqual(file);
    expect(calls).toEqual([]);
  });

  it('caps an absurd gap but still moves lastSimulatedAt to now', () => {
    const { deps, calls } = fakeDeps();
    const now = after(24 * 365 * 50);
    const out = catchUp(saveWith(healthy), now, deps);
    expect(calls.reduce((sum, c) => sum + c.dt, 0)).toBe(MAX_CATCH_UP_HOURS);
    expect(calls).toHaveLength(MAX_CATCH_UP_HOURS / CHUNK_HOURS);
    expect(out.lastSimulatedAt).toBe(now);
  });

  it('never mutates the input', () => {
    const { deps } = fakeDeps();
    const file = saveWith(healthy);
    const before = structuredClone(file);
    const out = catchUp(file, after(30), deps);
    expect(file).toEqual(before);
    expect(out).not.toBe(file);
    expect(out.plants).not.toBe(file.plants);
  });
});

describe('dev helpers', () => {
  it('resetSave removes the save', () => {
    const storage = memoryStorage({ [CORRUPT_BACKUP_KEY]: 'keep' });
    save(storage, saveWith(healthy));
    resetSave(storage);
    expect(load(storage)).toBeNull();
    expect(storage.data.get(CORRUPT_BACKUP_KEY)).toBe('keep');
  });

  it('resyncClock pulls back only a save that is ahead', () => {
    const file = saveWith(healthy);
    expect(resyncClock(file, after(1))).toBe(file);
    expect(resyncClock(file, T0 - HOUR_MS).lastSimulatedAt).toBe(T0 - HOUR_MS);
    expect(file.lastSimulatedAt).toBe(T0);
  });

  it('a skipped clock catches up by the skipped time', () => {
    const { deps, calls } = fakeDeps();
    const clock = clockAt(T0);
    const file = saveWith(healthy);
    clock.skip(6 * HOUR_MS);
    catchUp(file, clock.now(), deps);
    expect(calls.map((c) => c.dt)).toEqual([6]);
  });
});

/** A plant as loose JSON, for breaking fields on purpose. */
type Loose = { [key: string]: Loose | null } & (Loose | null)[];

describe('review fixes', () => {
  it('treats an implausibly newer version as corrupt instead of locking the player out', () => {
    const far = JSON.stringify({
      ...saveWith(healthy),
      formatVersion: FORMAT_VERSION + MAX_PLAUSIBLE_VERSION_AHEAD + 1,
    });
    const shapeless = JSON.stringify({ formatVersion: FORMAT_VERSION + 1 });
    for (const text of [far, shapeless]) {
      const storage = memoryStorage({ [SAVE_KEY]: text });
      expect(load(storage)).toBeNull();
      expect(storage.data.get(CORRUPT_BACKUP_KEY)).toBe(text);
    }
  });

  it('backupAndReset gives a way out of a newer-version save', () => {
    const text = JSON.stringify({ ...saveWith(healthy), formatVersion: FORMAT_VERSION + 1 });
    const storage = memoryStorage({ [SAVE_KEY]: text });
    backupAndReset(storage);
    expect(storage.data.get(SAVE_KEY)).toBeUndefined();
    expect(storage.data.get(CORRUPT_BACKUP_KEY)).toBe(text);
    expect(load(storage)).toBeNull();
  });

  it('returns null when storage cannot be read at all', () => {
    const storage: KeyValueStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => undefined,
      removeItem: () => undefined,
    };
    expect(load(storage)).toBeNull();
    expect(() => backupAndReset(storage)).not.toThrow();
  });

  it('drops a broken plant, empties its slot, keeps the rest, and backs up', () => {
    const file = saveWith(healthy, allFixtures.thirsty);
    const broken = { ...structuredClone(allFixtures.thirsty), ageHours: null };
    const text = JSON.stringify({ ...file, plants: [file.plants[0], broken] });
    const storage = memoryStorage({ [SAVE_KEY]: text });
    const loaded = load(storage)!;
    expect(loaded.plants.map((p) => p.id)).toEqual([healthy.id]);
    expect(loaded.windowsill.slots[0]!.plantId).toBe(healthy.id);
    expect(loaded.windowsill.slots[1]!.plantId).toBeNull();
    expect(storage.data.get(CORRUPT_BACKUP_KEY)).toBe(text);
  });

  it.each([
    ['missing stress', (p: Loose) => delete p.condition!.stress],
    ['missing lineage', (p: Loose) => delete p.lineage],
    ['missing flowering', (p: Loose) => delete p.flowering],
    ['NaN pot size (saved as null)', (p: Loose) => (p.pot!.size = null)],
    ['node without id', (p: Loose) => delete p.structure!.nodes![1]!.id],
  ])('drops a plant with %s', (_name, breakIt) => {
    const plant = structuredClone(healthy) as unknown as Loose;
    breakIt(plant);
    const { file, repaired } = migrateAndRepair({ ...saveWith(), plants: [plant] });
    expect(repaired).toBe(true);
    expect(file.plants).toEqual([]);
  });

  it('keeps only the first of two plants with the same id', () => {
    const file = saveWith(healthy);
    const twin = { ...structuredClone(allFixtures.thirsty), id: healthy.id };
    const { file: out, repaired } = migrateAndRepair({ ...file, plants: [file.plants[0], twin] });
    expect(repaired).toBe(true);
    expect(out.plants).toHaveLength(1);
    expect(out.plants[0]!.name).toBe(healthy.name);
  });

  it('empties slots that point at a missing plant or a plant already placed', () => {
    const file = saveWith(healthy);
    file.windowsill.slots[1]!.plantId = healthy.id;
    file.windowsill.slots[2]!.plantId = 'ghost';
    const { file: out, repaired } = migrateAndRepair(file);
    expect(repaired).toBe(true);
    expect(out.windowsill.slots.map((s) => s.plantId)).toEqual([
      healthy.id,
      null,
      null,
      null,
      null,
    ]);
  });

  it('reports no repair for a clean save, and load does not back it up', () => {
    const file = saveWith(healthy, allFixtures.thirsty);
    expect(migrateAndRepair(structuredClone(file)).repaired).toBe(false);
    const storage = memoryStorage({ [SAVE_KEY]: JSON.stringify(file) });
    expect(load(storage)).toEqual(file);
    expect(storage.data.has(CORRUPT_BACKUP_KEY)).toBe(false);
  });

  it('requires exactly SLOT_COUNT slots', () => {
    expect(newSave(clockAt(T0), 'Sam').windowsill.slots).toHaveLength(SLOT_COUNT);
    const file = saveWith();
    expect(() =>
      migrate({ ...file, windowsill: { slots: file.windowsill.slots.slice(1) } }),
    ).toThrow();
  });

  it('keeps a plant unchanged when tick throws, and still advances the others', () => {
    const file = saveWith(healthy, allFixtures.thirsty);
    const errors: string[] = [];
    const deps: CatchUpDeps = {
      tick: (plant, _env, _species, dt) => {
        if (plant.id === healthy.id) throw new Error('boom');
        return { ...plant, ageHours: plant.ageHours + dt };
      },
      getSpecies: () => fixtureSpecies,
      onPlantError: (plant) => errors.push(plant.id),
    };
    const out = catchUp(file, after(12), deps);
    expect(out.plants[0]).toEqual(file.plants[0]);
    expect(out.plants[1]!.ageHours).toBeCloseTo(file.plants[1]!.ageHours + 12);
    expect(errors).toEqual([healthy.id]);
    expect(out.lastSimulatedAt).toBe(after(12));
  });

  it('fills in hoursUnattended for saves from before the field existed', () => {
    const file = saveWith(healthy, allFixtures.dormant);
    const old = structuredClone(file) as unknown as {
      plants: { condition: Record<string, unknown> }[];
    };
    for (const p of old.plants) delete p.condition.hoursUnattended;
    const { file: out, repaired } = migrateAndRepair(old);
    expect(repaired).toBe(false);
    expect(out.plants[0]!.condition.hoursUnattended).toBe(0);
    expect(out.plants[1]!.condition.hoursUnattended).toBeGreaterThan(
      fixtureSpecies.needs.dormancyAfterHours,
    );
  });

  it('drops a plant whose hoursUnattended is not a number', () => {
    const plant = structuredClone(healthy) as unknown as { condition: Record<string, unknown> };
    plant.condition.hoursUnattended = null;
    expect(migrateAndRepair({ ...saveWith(), plants: [plant] }).file.plants).toEqual([]);
  });
});
