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
 * - Unreadable data (bad JSON, wrong shape, unknown old version) is copied to
 *   CORRUPT_BACKUP_KEY (latest one wins) and gives null, so the game can start fresh.
 * - A save with some bad parts (a broken plant, a slot pointing at a missing
 *   plant) is repaired instead of discarded; the original is backed up first.
 * - Storage that can't be read at all (Safari private mode, blocked site data)
 *   gives null, so the game still starts.
 * - A plausible save from a *newer* game version throws UnsupportedVersionError
 *   and is left alone: the app must not overwrite it (a cached older copy of the
 *   app may be running). The app should show "please reload", and may offer
 *   `backupAndReset` as a way out. A "newer" version that isn't plausible (far
 *   ahead, or without a save's basic shape) is treated as corrupt instead.
 */
export function load(storage: KeyValueStorage): SaveFile | null {
  let text: string | null;
  try {
    text = storage.getItem(SAVE_KEY);
  } catch {
    return null;
  }
  if (text === null) return null;
  try {
    const { file, repaired } = migrateAndRepair(JSON.parse(text));
    if (repaired) backup(storage, text);
    return file;
  } catch (error) {
    if (error instanceof UnsupportedVersionError) throw error;
    backup(storage, text);
    return null;
  }
}

function backup(storage: KeyValueStorage, text: string): void {
  try {
    storage.setItem(CORRUPT_BACKUP_KEY, text);
  } catch {
    // Storage is full or read-only. Starting fresh still beats crashing.
  }
}

/**
 * Way out of an UnsupportedVersionError the player can't fix by reloading:
 * backs the save up to CORRUPT_BACKUP_KEY, then deletes it. Never throws.
 */
export function backupAndReset(storage: KeyValueStorage): void {
  try {
    const text = storage.getItem(SAVE_KEY);
    if (text !== null) backup(storage, text);
    storage.removeItem(SAVE_KEY);
  } catch {
    // Nothing more we can do; the app will start fresh in memory.
  }
}

/** Throws if the storage refuses the write (for example, quota exceeded). */
export function save(storage: KeyValueStorage, file: SaveFile): void {
  storage.setItem(SAVE_KEY, JSON.stringify(file));
}

/**
 * How far ahead a save's version may be and still count as written by a newer
 * game. Beyond this it is treated as corrupt rather than locking the player out.
 */
export const MAX_PLAUSIBLE_VERSION_AHEAD = 5;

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
  if (version > target) {
    const plausible =
      version - target <= MAX_PLAUSIBLE_VERSION_AHEAD &&
      isObject(raw.player) &&
      typeof raw.player.id === 'string' &&
      Array.isArray(raw.plants);
    if (plausible) throw new UnsupportedVersionError(version);
    throw new Error(`Save version ${version} is not plausible; treating as corrupt`);
  }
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
  return migrateAndRepair(raw).file;
}

/**
 * migrate, plus whether anything had to be repaired:
 * - plants that would crash the game are dropped (and their slots emptied)
 * - repeated plant ids keep only the first plant
 * - slots pointing at a missing plant, or at a plant another slot already
 *   holds, are emptied
 */
export function migrateAndRepair(raw: unknown): { file: SaveFile; repaired: boolean } {
  const data = applyMigrations(raw, MIGRATIONS, FORMAT_VERSION);
  if (!isSaveSkeleton(data)) throw new Error('Save does not have the expected shape');
  let repaired = false;

  // Saves from before PlantCondition.hoursUnattended existed. There are no
  // released saves yet, so this is filled in rather than versioned; once the
  // game ships, a change like this must bump FORMAT_VERSION with a migration.
  const upgraded = (data.plants as unknown[]).map(fillHoursUnattended);

  const seen = new Set<string>();
  const plants = upgraded.filter((p): p is PlantState => {
    const ok = isPlant(p) && !seen.has(p.id);
    if (ok) seen.add(p.id);
    else repaired = true;
    return ok;
  });

  const placed = new Set<string>();
  const slots = (data.windowsill.slots as Slot[]).map((slot) => {
    if (slot.plantId === null) return slot;
    if (!seen.has(slot.plantId) || placed.has(slot.plantId)) {
      repaired = true;
      return { ...slot, plantId: null };
    }
    placed.add(slot.plantId);
    return slot;
  });

  const file = { ...data, plants, windowsill: { slots } } as unknown as SaveFile;
  return { file, repaired };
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
 * Pre-release saves have no hoursUnattended. A dormant plant gets a value past
 * any species' dormancy threshold (so it stays dormant until helped); an awake
 * plant starts counting from 0.
 */
export const FILLED_DORMANT_HOURS = 24 * 7;

function fillHoursUnattended(p: unknown): unknown {
  if (!isObject(p) || !isObject(p.condition) || 'hoursUnattended' in p.condition) return p;
  const hours = p.condition.dormant === true ? FILLED_DORMANT_HOURS : 0;
  return { ...p, condition: { ...p.condition, hoursUnattended: hours } };
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const allFinite = (o: Record<string, unknown>, keys: readonly string[]) =>
  keys.every((k) => finite(o[k]));

/**
 * Everything the sim and app read without checking. Deliberately lighter than
 * validatePlant (no tree walk, no 0..1 ranges): a plant failing this is dropped
 * on load rather than discarding the whole save. Note JSON turns NaN into null,
 * so "finite" also catches values that were NaN when saved.
 */
function isPlant(v: unknown): v is PlantState {
  if (!isObject(v)) return false;
  const { genes, structure, condition, pot, flowering } = v;
  return (
    typeof v.id === 'string' &&
    typeof v.speciesId === 'string' &&
    typeof v.name === 'string' &&
    allFinite(v, ['ageHours', 'plantedAt', 'generation']) &&
    isObject(genes) &&
    allFinite(genes, [
      'seed',
      'leafShape',
      'leafSize',
      'leafHue',
      'leafSaturation',
      'leafLightness',
      'bushiness',
      'branching',
      'phototropism',
    ]) &&
    isObject(genes.variegation) &&
    Array.isArray(genes.mutations) &&
    isObject(structure) &&
    Array.isArray(structure.nodes) &&
    structure.nodes.every((n) => isObject(n) && allFinite(n, ['id', 'angle', 'length'])) &&
    allFinite(structure, ['nextNodeId', 'rootFullness']) &&
    isObject(condition) &&
    allFinite(condition, ['soilMoisture', 'lightExposure', 'turgor', 'vigor', 'hoursUnattended']) &&
    isObject(condition.stress) &&
    typeof condition.dormant === 'boolean' &&
    isObject(pot) &&
    finite(pot.size) &&
    isSide(pot.facing) &&
    isObject(flowering) &&
    allFinite(flowering, ['progress', 'bloomCount']) &&
    Array.isArray(v.lineage)
  );
}

/** Number of slots on the windowsill in this format version. */
export const SLOT_COUNT = 5;

/** The parts of a save that can't be repaired. Plants and slot contents are checked after. */
function isSaveSkeleton(v: unknown): v is Record<string, unknown> & {
  plants: unknown[];
  windowsill: { slots: Slot[] };
} {
  return (
    isObject(v) &&
    v.formatVersion === FORMAT_VERSION &&
    isObject(v.player) &&
    typeof v.player.id === 'string' &&
    typeof v.player.displayName === 'string' &&
    isObject(v.windowsill) &&
    Array.isArray(v.windowsill.slots) &&
    v.windowsill.slots.length === SLOT_COUNT &&
    v.windowsill.slots.every(isSlot) &&
    Array.isArray(v.plants) &&
    finite(v.lastSimulatedAt) &&
    finite(v.createdAt)
  );
}

/** A fresh save for a first-time player: new player id, empty windowsill. */
export function newSave(clock: Clock, displayName: string): SaveFile {
  if (SLOT_LAYOUT.length !== SLOT_COUNT) throw new Error('SLOT_LAYOUT must have SLOT_COUNT slots');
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
  /** Called when tick throws for a plant; that plant is left unchanged. */
  onPlantError?: (plant: PlantState, error: unknown) => void;
}

const defaultPlantError = (plant: PlantState, error: unknown) =>
  console.error(`Catch-up failed for plant ${plant.id}; keeping it unchanged`, error);

/**
 * Simulate from file.lastSimulatedAt to `now` in bounded chunks.
 * If the clock went backwards, returns the file unchanged.
 *
 * At most MAX_CATCH_UP_HOURS are simulated; lastSimulatedAt becomes `now`
 * either way. Plants of an unknown species, or in no slot, are kept as they are.
 * If tick throws for a plant, that plant is kept as it was before catch-up and
 * the error goes to `onPlantError` (default: console.error), so one bad plant
 * can never stop the game from starting.
 */
export function catchUp(file: SaveFile, now: number, deps: CatchUpDeps): SaveFile {
  if (!Number.isFinite(now) || now < file.lastSimulatedAt) return file;
  const hours = Math.min((now - file.lastSimulatedAt) / HOUR_MS, MAX_CATCH_UP_HOURS);
  const plants = file.plants.map((plant) => {
    const slot = file.windowsill.slots.find((s) => s.plantId === plant.id);
    const species = deps.getSpecies(plant.speciesId);
    if (!slot || !species) return plant;
    const env = environmentFor(slot, plant);
    try {
      let current = plant;
      for (let left = hours; left > 0; left -= CHUNK_HOURS) {
        current = deps.tick(current, env, species, Math.min(left, CHUNK_HOURS));
      }
      return current;
    } catch (error) {
      (deps.onPlantError ?? defaultPlantError)(plant, error);
      return plant;
    }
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
