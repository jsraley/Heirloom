/**
 * Save, time and offline catch-up. Task 1E (#18).
 * Depends on the sim only through the injected `tick` function, so it can be
 * tested with a fake.
 *
 * ── How src/app should use this ────────────────────────────────────────────
 * - Start-up: `load(storage) ?? newSave(clock, name)`, then
 *   `catchUp(file, clock.now(), deps)`, then `save`. A new save has no plants;
 *   the app adds the starter plant and puts its id in the first slot.
 * - Always take "now" from the game Clock, never Date.now, so the dev controls
 *   work. The live loop can call `catchUp` too: a small gap is one small tick.
 * - Time multiplier: `clock.setMultiplier(n)`.
 *   "Skip 6 hours": `clock.skip(6 * HOUR_MS)`, then `catchUp` straight away.
 * - The Clock is not persisted. A save made after skipping or speeding up is
 *   ahead of real time after a reload, and `catchUp` does nothing until real
 *   time passes it. `resyncClock` fixes that.
 * - "Reset save": `resetSave(storage)`, then reload the page without autosaving
 *   the old state on the way out.
 */
import {
  FORMAT_VERSION,
  HOUR_MS,
  newId,
  type Clock,
  type Environment,
  type KeyValueStorage,
  type PlantState,
  type SaveFile,
  type Slot,
  type SpeciesDef,
  type SpeciesId,
  type Unit,
} from '../core';

export const SAVE_KEY = 'heirloom:save';

/** Where `load` copies a save it can't read, before the game overwrites it. */
export const CORRUPT_BACKUP_KEY = 'heirloom:save:corrupt';

/** Longest single tick during catch-up. Only bounds the work per call to tick. */
export const CHUNK_HOURS = 6;

/**
 * Most game time one catch-up simulates (30 days). Far longer than it takes a
 * plant to go dormant, so a longer gap (or a wildly wrong clock) would only
 * cost time. The rest of the gap is discarded.
 */
export const MAX_CATCH_UP_HOURS = 30 * 24;

/**
 * Light on each windowsill slot, left to right. The window is behind the sill
 * between the third and fourth slots: the third is very bright, the far right
 * is dim, and the first (the starter's) is comfortably in between.
 */
const SLOT_LAYOUT: readonly { light: Unit; lightSide: -1 | 1 }[] = [
  { light: 0.55, lightSide: 1 },
  { light: 0.7, lightSide: 1 },
  { light: 0.9, lightSide: 1 },
  { light: 0.65, lightSide: -1 },
  { light: 0.3, lightSide: -1 },
];

/** The save was written by a newer version of the game. It is not corrupt. */
export class UnsupportedVersionError extends Error {
  constructor(readonly version: number) {
    super(`Save has version ${version}; this game only reads up to ${FORMAT_VERSION}`);
    this.name = 'UnsupportedVersionError';
  }
}

/**
 * The stored save, or null if there is none.
 *
 * Unreadable data (bad JSON, wrong shape, unknown old version) is copied to
 * CORRUPT_BACKUP_KEY (latest one wins) and gives null, so the game can start
 * fresh. A save from a *newer* game version instead throws
 * UnsupportedVersionError and is left alone: the app must not replace it with a
 * new one (this can happen when a cached older copy of the app runs).
 */
export function load(storage: KeyValueStorage): SaveFile | null {
  const text = storage.getItem(SAVE_KEY);
  if (text === null) return null;
  try {
    return migrate(JSON.parse(text));
  } catch (error) {
    if (error instanceof UnsupportedVersionError) throw error;
    try {
      storage.setItem(CORRUPT_BACKUP_KEY, text);
    } catch {
      // Storage is full or read-only. Starting fresh still beats crashing.
    }
    return null;
  }
}

/** Throws if the storage refuses the write (for example, quota exceeded). */
export function save(storage: KeyValueStorage, file: SaveFile): void {
  storage.setItem(SAVE_KEY, JSON.stringify(file));
}

/** Upgrades a save by one version: MIGRATIONS[n] turns version n into n + 1. */
export type Migration = (old: Record<string, unknown>) => Record<string, unknown>;

/**
 * When FORMAT_VERSION goes from n to n + 1, add `n: (old) => ({ ...old, ... })`
 * here. Return a new object; formatVersion is set for you.
 */
const MIGRATIONS: Readonly<Record<number, Migration>> = {};

/** Runs the migrations from raw's version up to `target`. Exported for tests. */
export function applyMigrations(
  raw: unknown,
  migrations: Readonly<Record<number, Migration>>,
  target: number,
): Record<string, unknown> {
  if (!isObject(raw)) throw new Error('Save is not an object');
  const version = raw.formatVersion;
  if (typeof version !== 'number' || !Number.isInteger(version)) {
    throw new Error(`Save has no valid formatVersion: ${String(version)}`);
  }
  if (version > target) throw new UnsupportedVersionError(version);
  let data = raw;
  for (let v = version; v < target; v++) {
    const step = migrations[v];
    if (!step) throw new Error(`No migration from save version ${v}`);
    data = { ...step(data), formatVersion: v + 1 };
  }
  return data;
}

/** Upgrade any older save shape to the current FORMAT_VERSION. Throws if impossible. */
export function migrate(raw: unknown): SaveFile {
  const data = applyMigrations(raw, MIGRATIONS, FORMAT_VERSION);
  if (!isSaveFile(data)) throw new Error('Save does not have the expected shape');
  return data;
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isSide = (v: unknown) => v === 1 || v === -1;

function isSlot(v: unknown): boolean {
  return (
    isObject(v) &&
    Number.isFinite(v.light) &&
    isSide(v.lightSide) &&
    typeof v.unlocked === 'boolean' &&
    (v.plantId === null || typeof v.plantId === 'string')
  );
}

/**
 * Only what would make the game crash if it were wrong. Deliberately not
 * validatePlant: one slightly-off plant must not throw away the whole save.
 */
function isPlant(v: unknown): boolean {
  return (
    isObject(v) &&
    typeof v.id === 'string' &&
    typeof v.speciesId === 'string' &&
    isObject(v.genes) &&
    isObject(v.structure) &&
    Array.isArray(v.structure.nodes) &&
    isObject(v.condition) &&
    isObject(v.pot) &&
    isSide(v.pot.facing)
  );
}

function isSaveFile(v: unknown): v is SaveFile {
  return (
    isObject(v) &&
    v.formatVersion === FORMAT_VERSION &&
    isObject(v.player) &&
    typeof v.player.id === 'string' &&
    typeof v.player.displayName === 'string' &&
    isObject(v.windowsill) &&
    Array.isArray(v.windowsill.slots) &&
    v.windowsill.slots.every(isSlot) &&
    Array.isArray(v.plants) &&
    v.plants.every(isPlant) &&
    Number.isFinite(v.lastSimulatedAt) &&
    Number.isFinite(v.createdAt)
  );
}

/** A fresh save for a first-time player: new player id, empty windowsill. */
export function newSave(clock: Clock, displayName: string): SaveFile {
  const now = clock.now();
  const slots: Slot[] = SLOT_LAYOUT.map((layout, i) => ({
    ...layout,
    unlocked: i === 0,
    plantId: null,
  }));
  return {
    formatVersion: FORMAT_VERSION,
    player: { id: newId(), displayName },
    windowsill: { slots },
    plants: [],
    lastSimulatedAt: now,
    createdAt: now,
  };
}

export interface CatchUpDeps {
  tick: (plant: PlantState, env: Environment, species: SpeciesDef, dtHours: number) => PlantState;
  getSpecies: (id: SpeciesId) => SpeciesDef | undefined;
}

/**
 * Simulate from file.lastSimulatedAt to `now` in bounded chunks.
 * If the clock went backwards, returns the file unchanged.
 *
 * At most MAX_CATCH_UP_HOURS are simulated; lastSimulatedAt becomes `now`
 * either way. Plants of an unknown species, or in no slot, are kept as they are.
 */
export function catchUp(file: SaveFile, now: number, deps: CatchUpDeps): SaveFile {
  if (!Number.isFinite(now) || now < file.lastSimulatedAt) return file;
  const hours = Math.min((now - file.lastSimulatedAt) / HOUR_MS, MAX_CATCH_UP_HOURS);
  const plants = file.plants.map((plant) => {
    const slot = file.windowsill.slots.find((s) => s.plantId === plant.id);
    const species = deps.getSpecies(plant.speciesId);
    if (!slot || !species) return plant;
    const env = environmentFor(slot, plant);
    let current = plant;
    for (let left = hours; left > 0; left -= CHUNK_HOURS) {
      current = deps.tick(current, env, species, Math.min(left, CHUNK_HOURS));
    }
    return current;
  });
  return { ...file, plants, lastSimulatedAt: now };
}

/** What the sim sees for a plant in a slot: light side is in the plant's own frame. */
export function environmentFor(slot: Slot, plant: PlantState): Environment {
  return { light: slot.light, lightSide: slot.lightSide === plant.pot.facing ? 1 : -1 };
}

// ── Dev helpers ──────────────────────────────────────────────────────────────

/** Deletes the save (not the corrupt-data backup). The next `load` returns null. */
export function resetSave(storage: KeyValueStorage): void {
  storage.removeItem(SAVE_KEY);
}

/**
 * If the save is ahead of `now` (see the notes at the top), pulls it back to
 * `now` without simulating anything, so time starts moving again.
 */
export function resyncClock(file: SaveFile, now: number): SaveFile {
  return file.lastSimulatedAt > now ? { ...file, lastSimulatedAt: now } : file;
}
