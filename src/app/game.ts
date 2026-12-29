/** The running game: one save, one clock, the UI, and the frame loop. */
import {
  HOUR_MS,
  newId,
  type Clock,
  type CuttingPayload,
  type KeyValueStorage,
  type PlantId,
  type PlantState,
  type RenderOptions,
  type Rng,
  type SaveFile,
  type SpeciesDef,
} from '../core';
import { drawPlant, nodeAt } from '../render';
import {
  catchUp,
  CORRUPT_BACKUP_KEY,
  load,
  newSave,
  resetSave,
  save as writeSave,
  SAVE_KEY,
} from '../save';
import { tick } from '../sim';
import { getSpecies } from '../species';
import { createAnnouncer, mountUI, type UIHandle } from '../ui';
import { shouldAutosave, shouldSimulate } from './autosave';
import { capResolution, fitPlant } from './fit';
import { DEFAULT_PLAYER_NAME } from './names';
import { createMoments } from './moments';
import { unlockSlots, type ProgressEvents } from './progression';
import { addStarterPlant, applyPlantAction, findPlant, movePlant, replacePlant } from './saveOps';
import { UNDOABLE, type Undo } from './undo';
import { openedLink } from './links';
import { createSharing } from './sharing';

/**
 * Bumped by every tab on every write, next to the save. A tab only writes when
 * the revision is still the one it last saw; otherwise another tab wrote first,
 * and it takes that save instead, so a stale copy never replaces a newer one.
 */
export const REVISION_KEY = 'heirloom:save:rev';

const SAVE_FAILED = 'Your progress can’t be saved on this device.';

export interface GameOptions {
  storage: KeyValueStorage;
  clock: Clock;
  /** For the starter plant's genes. */
  random: Rng;
  dev: boolean;
  reload(): void;
  /** Another tab wrote a save this version can't read. */
  onOutdated(): void;
}

interface Drawn {
  plant: PlantState;
  species: SpeciesDef;
  width: number;
  height: number;
  options: RenderOptions;
}

/**
 * Loads or creates the save and runs the game in `root`. Returns a function that
 * stops it. Throws UnsupportedVersionError (from load) without touching storage.
 */
export function runGame(root: HTMLElement, options: GameOptions): () => void {
  const { storage, clock, dev } = options;

  const stored = readText(storage);
  const loaded = load(storage);
  if (loaded) alignClock(loaded);
  let file: SaveFile = loaded ?? newSave(clock, DEFAULT_PLAYER_NAME);
  let revision = readRevision(storage);

  /**
   * A save can be ahead of this tab's clock: another tab skipped or sped up
   * time, or the device clock went back. Its plants are already simulated to
   * lastSimulatedAt, so move the clock forward to match. (Pulling the save's
   * time back instead would simulate those hours a second time.)
   */
  function alignClock(save: SaveFile): void {
    const ahead = save.lastSimulatedAt - clock.now();
    if (ahead > 0) clock.skip(ahead);
  }

  let selectedPlantId: PlantId | null = null;
  let pendingCutting: CuttingPayload | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let drawn: Drawn | null = null;
  let stopped = false;
  let frameId = 0;
  let frameTime = 0;
  let lastSavedAt: number | null = null;
  let saveFailing = false;
  const brokenPlants = new Set<PlantId>();
  let drawFailed = false;

  const ui: UIHandle = mountUI(root, {
    onPlantAction: (plantId, action) => {
      const done = action.type in UNDOABLE ? UNDOABLE[action.type as keyof typeof UNDOABLE] : null;
      const change = () => applyPlantAction(file, plantId, action);
      if (done) undoable(plantId, change, done);
      else act(change, 'That didn’t work. Please try again.');
    },
    onWindowsillAction: (action) =>
      act(() => movePlant(file, action.plantId, action.toSlot), 'That spot isn’t free.'),
    onSelectPlant: (plantId) => {
      selectedPlantId = plantId;
      drawn = null;
      refresh();
    },
    onCanvasReady: (element) => {
      canvas = element;
    },
    onCanvasClick: (x, y) => {
      // Hit-test against exactly what is on screen.
      const shown = drawn;
      if (!shown || shown.plant.id !== selectedPlantId) return;
      const nodeId = nodeAt(shown.plant, shown.species, shown.options, x, y);
      if (nodeId === null) return;
      undoable(
        shown.plant.id,
        () => applyPlantAction(file, shown.plant.id, { type: 'prune', nodeId }),
        UNDOABLE.prune,
      );
      drawn = null;
    },
    onAcceptCutting: (slotIndex, name) => sharing.acceptCutting(slotIndex, name),
    onDeclineCutting: () => sharing.declineCutting(),
    onShareCutting: (plantId) => sharing.shareCutting(plantId),
    onShareShowcase: (plantId) => sharing.shareShowcase(plantId),
    onExportPNG: (plantId) => sharing.exportPNG(plantId),
    dev: {
      setTimeMultiplier: (multiplier) => {
        advance();
        clock.setMultiplier(multiplier);
      },
      skipHours: (hours) => {
        clock.skip(hours * HOUR_MS);
        advance();
        persist();
        refresh();
      },
      resetSave: () => {
        try {
          resetSave(storage);
        } catch {
          ui.toast('The save couldn’t be erased.');
          return;
        }
        // Stop first, so leaving the page can't write the old game back.
        stop();
        options.reload();
      },
    },
  });

  const announcer = createAnnouncer(root);
  const moments = createMoments({
    storage,
    announce: (message) => announcer.announce(message),
    reducedMotion: () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
  });
  // Before the start-up catch-up below, so blooms during it are still news.
  moments.begin(file, !loaded);
  /** True until the player has seen the first update after opening or returning. */
  let away = true;

  const sharing = createSharing({
    clock,
    random: options.random,
    storage,
    ui,
    getSave: () => file,
    change: (change, failure) => act(() => change(file), failure),
    showSill: () => {
      selectedPlantId = null;
      drawn = null;
      refresh();
    },
    cuttingTaken: () => progress({ cuttingTaken: true }),
    setPendingCutting: (cutting) => {
      pendingCutting = cutting;
      refresh();
    },
    linkEnded: () => {
      // Nothing from the link was planted: an empty sill gets its starter now.
      if (!sharing.busy() && file.plants.length === 0) giveStarter();
    },
  });

  function giveStarter(): void {
    act(
      () => addStarterPlant(file, { id: newId(), random: options.random, now: clock.now() }),
      'That didn’t work. Please try again.',
    );
  }

  function refresh(): void {
    // Unlocks are derived from the save, so showing one before it is written is
    // safe: persist() derives it again after taking any newer save.
    file = unlockSlots(file, clock.now()).save;
    ui.update({ save: file, selectedPlantId, pendingCutting, dev });
    // News waits until the page can be seen.
    if (stopped || document.visibilityState === 'hidden') return;
    moments.check(file, away);
    away = false;
  }

  /** Something happened that can unlock a pot but leaves no trace in the save. */
  function progress(events: ProgressEvents): void {
    if (stopped || !syncFromStorage()) return;
    const { save, unlocked } = unlockSlots(file, clock.now(), events);
    if (unlocked.length === 0) return;
    file = save;
    persist();
    refresh();
  }

  /** Simulate up to the clock's now. */
  const simulation = {
    // Looked up at each call, not captured, like the import it stands for.
    tick: (...args: Parameters<typeof tick>) => tick(...args),
    getSpecies,
    onPlantError: (plant: PlantState, error: unknown) => {
      // Once per plant: this would otherwise repeat on every update.
      if (brokenPlants.has(plant.id)) return;
      brokenPlants.add(plant.id);
      console.error(`Simulating plant ${plant.id} failed`, error);
      ui.toast(`Something is wrong with ${plant.name}. It has been left as it was.`);
    },
  };

  function advance(): void {
    file = catchUp(file, clock.now(), simulation);
  }

  /** The last repot or prune, until it is undone or anything else changes the save. */
  let lastUndo: Undo | null = null;

  /** Run a repot or prune, then offer to undo it. */
  function undoable(plantId: PlantId, change: () => SaveFile | null, done: string): void {
    let undo: Undo | null = null;
    act(() => {
      const before = findPlant(file, plantId);
      const next = change();
      if (before && next) undo = { plantId, before, at: file.lastSimulatedAt };
      return next;
    }, 'That didn’t work. Please try again.');
    if (!undo || stopped) return;
    const offered: Undo = undo;
    lastUndo = offered;
    // If saving just failed, say so here too: this toast replaces that warning.
    const message = saveFailing ? `${done} ${SAVE_FAILED}` : done;
    ui.toast(message, {
      label: 'Undo',
      run: () => {
        if (lastUndo === offered) restore(offered);
      },
    });
  }

  /**
   * Put the plant back as it was, then simulate it up to now, so undoing
   * doesn't also take away the time that has passed since.
   */
  function restore(undo: Undo): void {
    act(() => {
      if (!findPlant(file, undo.plantId)) return null;
      const alone = { ...file, plants: [undo.before], lastSimulatedAt: undo.at };
      // A plant that can't be simulated would come back stuck at `at`, behind
      // the save's time for good: then refuse the undo instead.
      let failed = false;
      const caughtUp = catchUp(alone, file.lastSimulatedAt, {
        ...simulation,
        onPlantError: () => {
          failed = true;
        },
      }).plants[0];
      return caughtUp && !failed ? replacePlant(file, caughtUp) : null;
    }, 'That couldn’t be undone.');
  }

  /**
   * If another tab saved since this one last read or wrote, take its save.
   * Returns false if this tab must stop (the save is gone or from a newer version).
   */
  function syncFromStorage(): boolean {
    const current = readRevision(storage);
    if (current === revision) return true;
    return adoptStored();
  }

  function adoptStored(): boolean {
    // Another tab's save: the plant to undo may no longer be as it was.
    lastUndo = null;
    if (readText(storage) === null) {
      // Reset elsewhere.
      stop();
      options.reload();
      return false;
    }
    try {
      const other = load(storage);
      revision = readRevision(storage);
      if (!other) return true;
      alignClock(other);
      file = other;
      drawn = null;
      return true;
    } catch {
      stop();
      options.onOutdated();
      return false;
    }
  }

  function persist(): void {
    if (stopped) return;
    lastSavedAt = frameTime;
    if (!syncFromStorage()) return;
    advance();
    file = unlockSlots(file, clock.now()).save;
    try {
      writeSave(storage, file);
      revision = readRevision(storage) + 1;
      storage.setItem(REVISION_KEY, String(revision));
      saveFailing = false;
    } catch (error) {
      if (saveFailing) return;
      saveFailing = true;
      console.warn('Saving failed', error);
      ui.toast(SAVE_FAILED);
    }
  }

  /** Run a player's change against an up-to-date save, then save and redraw. */
  function act(change: () => SaveFile | null, failure: string): void {
    // Any change, an undo included, ends the chance to undo the last one.
    lastUndo = null;
    // Start from the newest save, so another tab's change isn't undone.
    if (!syncFromStorage()) return;
    try {
      advance();
      const next = change();
      if (next) file = next;
      else ui.toast(failure);
    } catch (error) {
      console.error(error);
      ui.toast(failure);
    }
    persist();
    refresh();
  }

  function draw(time: number): void {
    const plant = selectedPlantId === null ? undefined : findPlant(file, selectedPlantId);
    const species = plant && getSpecies(plant.speciesId);
    if (!canvas || !plant || !species) return;
    capResolution(canvas, window.devicePixelRatio || 1);
    const { width, height } = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx || !width || !height) return;
    const same = drawn?.plant === plant && drawn.width === width && drawn.height === height;
    const fitted = same && drawn ? drawn.options : fitPlant(plant, species, { width, height });
    drawn = { plant, species, width, height, options: { ...fitted, time } };
    ctx.clearRect(0, 0, width, height);
    drawPlant(ctx, plant, species, drawn.options);
    moments.paint(ctx, plant.id, { width, height }, time);
  }

  function frame(timestamp: number): void {
    if (stopped) return;
    // Scheduled first, so an error below can't end the loop.
    frameId = requestAnimationFrame(frame);
    frameTime = timestamp;
    if (shouldSimulate(file.lastSimulatedAt, clock.now())) {
      advance();
      refresh();
    }
    if (shouldAutosave(lastSavedAt, timestamp)) persist();
    try {
      // Real time for the sway, so the dev speed controls don't shake the plant.
      draw(timestamp / 1000);
      sharing.draw(timestamp / 1000);
    } catch (error) {
      if (!drawFailed) console.error('Drawing failed', error);
      drawFailed = true;
    }
  }

  function saveNow(): void {
    if (stopped) return;
    advance();
    persist();
  }

  const onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      saveNow();
      away = true;
    } else if (!stopped) {
      // Catch up first, so what happened while hidden is told as "while you were away".
      advance();
      refresh();
    }
  };

  // Another tab saved: take its game, so this one doesn't overwrite it later.
  const onStorage = (event: StorageEvent) => {
    if (stopped) return;
    if (event.key !== null && event.key !== SAVE_KEY && event.key !== REVISION_KEY) return;
    if (adoptStored()) refresh();
  };

  function stop(): void {
    if (stopped) return;
    stopped = true;
    sharing.destroy();
    cancelAnimationFrame(frameId);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pagehide', saveNow);
    window.removeEventListener('storage', onStorage);
  }

  if (!loaded && stored !== null && readText(storage, CORRUPT_BACKUP_KEY) === stored) {
    ui.toast('Your old save couldn’t be read. A copy was kept, and a new game started.');
  }
  // Catch up first: a starter added to an old, empty save must not be aged
  // through the time the game was closed.
  advance();
  // Someone arriving with a friend's link (a cutting, or a plant to view and
  // take a cutting from) can make that cutting their first plant, in the first
  // pot. The starter waits until the link is done with (see linkEnded).
  const arrival = openedLink(window.location.hash)?.kind;
  if (arrival !== 'cutting' && arrival !== 'showcase') {
    file = addStarterPlant(file, { id: newId(), random: options.random, now: clock.now() });
  }
  persist();
  refresh();
  // Saving can stop the game (reset or upgraded elsewhere): then start nothing,
  // since stop() has already run and wouldn't remove it.
  if (!stopped) {
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', saveNow);
    window.addEventListener('storage', onStorage);
    frameId = requestAnimationFrame(frame);
    sharing.start();
  }

  return () => {
    stop();
    ui.destroy();
  };
}

function readRevision(storage: KeyValueStorage): number {
  const n = Number(readText(storage, REVISION_KEY));
  return Number.isSafeInteger(n) && n >= 0 ? n : 0;
}

function readText(storage: KeyValueStorage, key: string = SAVE_KEY): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}
