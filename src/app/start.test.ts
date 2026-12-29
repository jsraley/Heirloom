// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createClock,
  FORMAT_VERSION,
  HOUR_MS,
  rng,
  validatePlant,
  type KeyValueStorage,
  type PlantState,
  type SaveFile,
} from '../core';
import { bezierPoint, layoutPlant, toCanvas } from '../render/geometry';
import { CORRUPT_BACKUP_KEY, SAVE_KEY } from '../save';
import * as sim from '../sim';
import { getSpecies } from '../species';
import { fitPlant } from './fit';
import { start, type StartOptions } from './index';

const WIDTH = 600;
const HEIGHT = 700;

let real: number;
let frames: Map<number, FrameRequestCallback>;
let timestamp: number;
let strokes: number;
let root: HTMLElement;
let stops: (() => void)[];

function memoryStorage(): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

/** Accepts every drawing call; jsdom has no canvas. */
const context = new Proxy({} as Record<string | symbol, unknown>, {
  get: (target, key) =>
    key in target
      ? target[key]
      : () => {
          if (key === 'stroke') strokes++;
        },
});

beforeEach(() => {
  real = Date.UTC(2026, 5, 1);
  frames = new Map();
  timestamp = 0;
  strokes = 0;
  stops = [];
  let nextFrame = 1;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    frames.set(nextFrame, cb);
    return nextFrame++;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => void frames.delete(id));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    top: 0,
    width: WIDTH,
    height: HEIGHT,
  } as DOMRect);
  document.body.innerHTML = '<div id="app"></div>';
  root = document.querySelector<HTMLElement>('#app')!;
});

afterEach(() => {
  stops.forEach((stop) => stop());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function boot(storage: KeyValueStorage, options: StartOptions = {}, into: HTMLElement = root) {
  const stop = start(into, {
    storage,
    clock: createClock({ realNow: () => real }),
    random: rng(7),
    reload: vi.fn(),
    ...options,
  });
  stops.push(stop);
  return stop;
}

/** Let `ms` of real time pass, then run one animation frame. */
function frame(ms = 16): void {
  real += ms;
  timestamp += ms;
  const pending = [...frames.values()];
  frames.clear();
  pending.forEach((cb) => cb(timestamp));
}

const $ = <T extends HTMLElement = HTMLElement>(selector: string): T => {
  const found = root.querySelector<T>(selector);
  if (!found) throw new Error(`Nothing matches ${selector}`);
  return found;
};
const click = (selector: string) => $(selector).click();
const stored = (storage: KeyValueStorage) => JSON.parse(storage.getItem(SAVE_KEY)!) as SaveFile;
const plantIn = (storage: KeyValueStorage): PlantState => stored(storage).plants[0]!;
const openPlant = () => click('button[data-plant]');
const toast = () => $('.hl-toast').textContent;

function edit(storage: KeyValueStorage, change: (file: SaveFile) => void): void {
  const file = stored(storage);
  change(file);
  storage.setItem(SAVE_KEY, JSON.stringify(file));
}

describe('start', () => {
  it('creates a save with one plant on first launch', () => {
    const storage = memoryStorage();
    boot(storage);
    const file = stored(storage);
    expect(file.plants).toHaveLength(1);
    expect(file.windowsill.slots[0]!.plantId).toBe(file.plants[0]!.id);
    expect(file.player.displayName).toBe('Gardener');
    expect(validatePlant(file.plants[0]!)).toEqual([]);
    expect(root.querySelectorAll('button[data-plant]')).toHaveLength(1);
  });

  it('resumes the same plant after a reload', () => {
    const storage = memoryStorage();
    boot(storage)();
    const first = plantIn(storage);
    boot(storage);
    expect(stored(storage).plants).toHaveLength(1);
    expect(plantIn(storage)).toEqual(first);
  });

  it('catches up the time that passed while closed', () => {
    const storage = memoryStorage();
    boot(storage)();
    const before = plantIn(storage);
    real += 10 * HOUR_MS;
    boot(storage);
    const after = plantIn(storage);
    expect(after.ageHours).toBeCloseTo(10);
    expect(after.condition.soilMoisture).toBeLessThan(before.condition.soilMoisture);
    expect(stored(storage).lastSimulatedAt).toBe(real);
  });

  it('keeps growing and autosaves while open', () => {
    const storage = memoryStorage();
    boot(storage);
    frame();
    frame(HOUR_MS);
    expect(plantIn(storage).ageHours).toBeCloseTo(1, 3);
  });

  it('draws the selected plant every frame', () => {
    boot(memoryStorage());
    openPlant();
    frame();
    const first = strokes;
    expect(first).toBeGreaterThan(0);
    frame();
    expect(strokes).toBeGreaterThan(first);
  });

  it('moves the clock forward to a save that is ahead, without simulating it twice', () => {
    const storage = memoryStorage();
    boot(storage)();
    edit(storage, (file) => (file.lastSimulatedAt = real + 100 * HOUR_MS));
    const age = plantIn(storage).ageHours;
    boot(storage);
    frame(1000);
    window.dispatchEvent(new Event('pagehide'));
    expect(stored(storage).lastSimulatedAt).toBeGreaterThanOrEqual(real + 100 * HOUR_MS);
    expect(plantIn(storage).ageHours - age).toBeLessThan(0.01);
  });

  it('does not age a starter added to an old, empty save', () => {
    const storage = memoryStorage();
    boot(storage)();
    edit(storage, (file) => {
      file.plants = [];
      file.windowsill.slots[0]!.plantId = null;
      file.lastSimulatedAt = real - 10 * 24 * HOUR_MS;
    });
    boot(storage);
    expect(stored(storage).plants).toHaveLength(1);
    expect(plantIn(storage).ageHours).toBeLessThan(0.01);
  });

  it('waters the plant and saves at once', () => {
    const storage = memoryStorage();
    boot(storage);
    edit(storage, (file) => (file.plants[0]!.condition.soilMoisture = 0.1));
    stops.pop()!();
    boot(storage);
    openPlant();
    click('[data-action="water"]');
    expect(plantIn(storage).condition.soilMoisture).toBeGreaterThan(0.4);
  });

  it('prunes the stem that was clicked', () => {
    const storage = memoryStorage();
    boot(storage);
    openPlant();
    const canvas = $<HTMLCanvasElement>('canvas');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    frame();
    const plant = plantIn(storage);
    const species = getSpecies(plant.speciesId)!;
    const options = fitPlant(plant, species, { width: WIDTH, height: HEIGHT });
    const segments = layoutPlant(plant, species, timestamp / 1000).segments;
    const tip = segments.reduce((a, b) => (b.depth > a.depth ? b : a));
    const at = toCanvas(bezierPoint(tip, 0.7), options, plant.pot.facing);

    click('[data-action="prune"]');
    canvas.dispatchEvent(new MouseEvent('click', { clientX: at.x, clientY: at.y, bubbles: true }));
    const after = plantIn(storage);
    expect(after.structure.nodes.map((n) => n.id)).not.toContain(tip.nodeId);
    expect(after.structure.nodes).toHaveLength(plant.structure.nodes.length - 1);
  });

  it('caps the canvas at 2x on a dense screen', () => {
    vi.stubGlobal('devicePixelRatio', 3);
    boot(memoryStorage());
    openPlant();
    const canvas = $<HTMLCanvasElement>('canvas');
    Object.defineProperty(canvas, 'clientWidth', { value: 300 });
    Object.defineProperty(canvas, 'clientHeight', { value: 350 });
    canvas.width = 900;
    canvas.height = 1050;
    frame();
    expect([canvas.width, canvas.height]).toEqual([600, 700]);
  });

  it("sends 'moved' when a plant is moved", () => {
    const storage = memoryStorage();
    boot(storage)();
    edit(storage, (file) => (file.windowsill.slots[2]!.unlocked = true));
    const spy = vi.spyOn(sim, 'applyAction');
    boot(storage);
    openPlant();
    click('[data-action="move"]');
    click('[data-slot="2"]');
    expect(spy).toHaveBeenCalledWith(expect.anything(), { type: 'moved' }, expect.anything());
    const file = stored(storage);
    expect(file.windowsill.slots[2]!.plantId).toBe(file.plants[0]!.id);
    expect(file.windowsill.slots[0]!.plantId).toBeNull();
  });

  it('saves when the page is hidden', () => {
    const storage = memoryStorage();
    boot(storage);
    real += 2 * HOUR_MS;
    window.dispatchEvent(new Event('pagehide'));
    expect(plantIn(storage).ageHours).toBeCloseTo(2);
  });

  it('keeps running, and says so once, when storage fails', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const storage = memoryStorage();
    storage.setItem = () => {
      throw new Error('quota');
    };
    boot(storage);
    expect(toast()).toMatch(/can’t be saved/);
    openPlant();
    click('[data-action="water"]');
    frame(10_000);
    frame();
    expect(console.warn).toHaveBeenCalledTimes(1);
    expect(strokes).toBeGreaterThan(0);
  });

  it('runs when localStorage is blocked altogether', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    stops.push(start(root, { clock: createClock({ realNow: () => real }) }));
    expect(root.querySelectorAll('button[data-plant]')).toHaveLength(1);
  });

  it('asks for a reload, and never overwrites, a save from a newer version', () => {
    const storage = memoryStorage();
    const newer = JSON.stringify({
      formatVersion: FORMAT_VERSION + 1,
      player: { id: 'p' },
      plants: [],
    });
    storage.setItem(SAVE_KEY, newer);
    const reload = vi.fn();
    boot(storage, { reload });
    expect(root.textContent).toContain('Please reload');
    window.dispatchEvent(new Event('pagehide'));
    frame(10_000);
    expect(storage.getItem(SAVE_KEY)).toBe(newer);

    click('[data-action="start-over"]');
    expect(reload).not.toHaveBeenCalled();
    click('[data-action="start-over"]');
    expect(reload).toHaveBeenCalled();
    expect(storage.getItem(SAVE_KEY)).toBeNull();
    expect(storage.getItem(CORRUPT_BACKUP_KEY)).toBe(newer);
  });

  it('says when an unreadable save was set aside', () => {
    const storage = memoryStorage();
    storage.setItem(SAVE_KEY, 'not json');
    boot(storage);
    expect(toast()).toMatch(/couldn’t be read/);
    expect(stored(storage).plants).toHaveLength(1);
  });

  it('leaves a failing plant as it was and reports it once', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const storage = memoryStorage();
    boot(storage)();
    vi.spyOn(sim, 'tick').mockImplementation(() => {
      throw new Error('boom');
    });
    real += HOUR_MS;
    boot(storage);
    frame(HOUR_MS);
    frame(HOUR_MS);
    expect(toast()).toMatch(/Something is wrong/);
    expect(console.error).toHaveBeenCalledTimes(1);
  });

  it('takes over a save written by another tab', () => {
    const storage = memoryStorage();
    boot(storage);
    edit(storage, (file) => (file.plants[0]!.name = 'From elsewhere'));
    window.dispatchEvent(new StorageEvent('storage', { key: SAVE_KEY }));
    window.dispatchEvent(new Event('pagehide'));
    expect(plantIn(storage).name).toBe('From elsewhere');
    expect(root.textContent).toContain('From elsewhere');
  });

  describe('two tabs', () => {
    const secondTab = () => {
      const el = document.createElement('div');
      document.body.append(el);
      return el;
    };

    it("never lets a stale tab's autosave undo the other tab's action", () => {
      const storage = memoryStorage();
      boot(storage)();
      edit(storage, (file) => (file.plants[0]!.condition.soilMoisture = 0.1));
      boot(storage);
      boot(storage, {}, secondTab());
      openPlant();
      click('[data-action="water"]');
      // Tab B autosaves before it hears about tab A's write.
      window.dispatchEvent(new Event('pagehide'));
      expect(plantIn(storage).condition.soilMoisture).toBeGreaterThan(0.4);
      window.dispatchEvent(new StorageEvent('storage', { key: SAVE_KEY }));
      window.dispatchEvent(new Event('pagehide'));
      expect(plantIn(storage).condition.soilMoisture).toBeGreaterThan(0.4);
    });

    // The cause of double simulation: a tab that takes a save from the future
    // pulled its time back, so the tab that was ahead simulated those hours again.
    it('never pulls back the time of a save taken from a tab that is ahead', () => {
      const storage = memoryStorage();
      boot(storage);
      const before = plantIn(storage).ageHours;
      edit(storage, (file) => {
        file.lastSimulatedAt = real + 6 * HOUR_MS;
        file.plants[0]!.ageHours = before + 6;
      });
      window.dispatchEvent(new StorageEvent('storage', { key: SAVE_KEY }));
      frame(16);
      window.dispatchEvent(new Event('pagehide'));
      expect(stored(storage).lastSimulatedAt).toBeGreaterThanOrEqual(real + 6 * HOUR_MS - 1000);
      expect(plantIn(storage).ageHours - (before + 6)).toBeLessThan(0.01);
    });
  });

  it('shows dev tools only when asked', () => {
    boot(memoryStorage());
    expect($('.hl-dev').hidden).toBe(true);
    stops.pop()!();
    window.history.replaceState(null, '', '?dev');
    boot(memoryStorage());
    expect($('.hl-dev').hidden).toBe(false);
    window.history.replaceState(null, '', '/');
  });

  it('skips and speeds up time from the dev tools', () => {
    const storage = memoryStorage();
    boot(storage, { dev: true });
    click('[data-skip="6"]');
    expect(plantIn(storage).ageHours).toBeCloseTo(6);
    const speed = $<HTMLSelectElement>('.hl-dev select');
    speed.value = '3600';
    speed.dispatchEvent(new Event('change'));
    frame(1000);
    window.dispatchEvent(new Event('pagehide'));
    expect(plantIn(storage).ageHours).toBeCloseTo(7);
  });

  it('resets the save without writing the old game back', () => {
    const storage = memoryStorage();
    const reload = vi.fn();
    boot(storage, { dev: true, reload });
    click('[data-action="reset"]');
    click('[data-action="reset"]');
    expect(reload).toHaveBeenCalled();
    window.dispatchEvent(new Event('pagehide'));
    frame(10_000);
    expect(storage.getItem(SAVE_KEY)).toBeNull();
  });
});
