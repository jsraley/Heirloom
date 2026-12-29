/** When to do the periodic work of the game loop. Pure. */

/** Real time between autosaves while the game is on screen. Actions save at once. */
export const AUTOSAVE_MS = 5000;

/**
 * Game time between simulation updates. Plants only change every quarter of a
 * game hour, and each tick makes new plant objects, which costs the renderer its
 * cache; so there is no point ticking every frame at normal speed.
 */
export const SIM_INTERVAL_MS = 1000;

/** `lastSavedAt` is null before the first save. Both are real-time ms. */
export const shouldAutosave = (lastSavedAt: number | null, now: number): boolean =>
  lastSavedAt === null || now - lastSavedAt >= AUTOSAVE_MS;

/** Both are game-time ms. False if the clock is behind the save. */
export const shouldSimulate = (lastSimulatedAt: number, now: number): boolean =>
  now - lastSimulatedAt >= SIM_INTERVAL_MS;
