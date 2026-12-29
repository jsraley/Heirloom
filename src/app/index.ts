/**
 * Game loop integration. Task 2A (#20).
 * The only module allowed to import other modules: wires sim, render,
 * species, share, save and ui together.
 */
import { createClock, rng, type Clock, type KeyValueStorage, type Rng } from '../core';
import { backupAndReset, UnsupportedVersionError } from '../save';
import { registerPWA } from '../ui';
import { runGame } from './game';
import { showReloadScreen } from './reloadScreen';
import { openStorage } from './storage';

/** Everything the game takes from the browser, so tests can replace it. */
export interface StartOptions {
  storage?: KeyValueStorage;
  clock?: Clock;
  random?: Rng;
  /** Defaults to whether the URL has `?dev`. */
  dev?: boolean;
  reload?: () => void;
}

/** Runs the game in `root`. Returns a function that stops it and removes its screens. */
export function start(root: HTMLElement, options: StartOptions = {}): () => void {
  registerPWA();
  root.replaceChildren();
  const storage = options.storage ?? openStorage(() => window.localStorage);
  const reload = options.reload ?? (() => window.location.reload());
  let stopGame: (() => void) | null = null;

  const outdated = () => {
    stopGame?.();
    stopGame = null;
    showReloadScreen(root, {
      reload,
      startOver: () => {
        backupAndReset(storage);
        reload();
      },
    });
  };

  try {
    stopGame = runGame(root, {
      storage,
      clock: options.clock ?? createClock(),
      random: options.random ?? rng(randomSeed()),
      dev: options.dev ?? new URLSearchParams(window.location.search).has('dev'),
      reload,
      onOutdated: outdated,
    });
  } catch (error) {
    if (!(error instanceof UnsupportedVersionError)) throw error;
    outdated();
  }

  return () => {
    stopGame?.();
    stopGame = null;
    root.replaceChildren();
  };
}

function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] ?? 0;
}
