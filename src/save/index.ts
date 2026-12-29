/**
 * Save, time and offline catch-up. Task 1E (#18).
 * Depends on the sim only through the injected `tick` function, so it can be
 * tested with a fake.
 */
import {
  notImplemented,
  type Clock,
  type Environment,
  type KeyValueStorage,
  type PlantState,
  type Rng,
  type SaveFile,
  type SpeciesDef,
  type SpeciesId,
} from '../core';

export const SAVE_KEY = 'heirloom:save';

export function load(storage: KeyValueStorage): SaveFile | null {
  void storage;
  return notImplemented('save.load');
}

export function save(storage: KeyValueStorage, file: SaveFile): void {
  void [storage, file];
  notImplemented('save.save');
}

/** Upgrade any older save shape to the current FORMAT_VERSION. Throws if impossible. */
export function migrate(raw: unknown): SaveFile {
  void raw;
  return notImplemented('save.migrate');
}

/** A fresh save for a first-time player: new player id, empty windowsill. */
export function newSave(clock: Clock, displayName: string): SaveFile {
  void [clock, displayName];
  return notImplemented('save.newSave');
}

export interface CatchUpDeps {
  tick: (
    plant: PlantState,
    env: Environment,
    species: SpeciesDef,
    dtHours: number,
    random: Rng,
  ) => PlantState;
  getSpecies: (id: SpeciesId) => SpeciesDef | undefined;
  random: Rng;
}

/**
 * Simulate from file.lastSimulatedAt to `now` in bounded chunks.
 * If the clock went backwards, returns the file unchanged.
 */
export function catchUp(file: SaveFile, now: number, deps: CatchUpDeps): SaveFile {
  void [file, now, deps];
  return notImplemented('save.catchUp');
}
