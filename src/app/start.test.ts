// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createClock,
  FORMAT_VERSION,
  HOUR_MS,
  rng,
  validatePlant,
  type KeyValueStorage,
  type CuttingPayload,
  type PlantState,
  type SaveFile,
} from '../core';
import * as render from '../render';
import { bezierPoint, layoutPlant, toCanvas } from '../render/geometry';
import { CORRUPT_BACKUP_KEY, SAVE_KEY } from '../save';
import { buildShareUrl, parseShareHash } from '../share';
import * as sim from '../sim';
import { getSpecies } from '../species';
import { fitPlant } from './fit';
import { REVISION_KEY } from './game';
import { MOMENTS_KEY } from './momentRecord';
import { start, type StartOptions } from './index';
import { NAME_ASKED_KEY } from './sharing';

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
  window.history.replaceState(null, '', '/');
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

  describe('undo', () => {
    const undo = () => click('[data-action="toast-action"]');

    it('puts a repotted plant back in its old pot', () => {
      const storage = memoryStorage();
      boot(storage);
      const before = plantIn(storage);
      openPlant();
      click('[data-action="repot"]');
      expect(plantIn(storage).pot.size).toBe(before.pot.size + 1);
      expect(toast()).toContain('Repotted.');
      undo();
      expect(plantIn(storage).pot.size).toBe(before.pot.size);
      expect(plantIn(storage).structure.rootFullness).toBe(before.structure.rootFullness);
      expect(root.querySelector('[data-action="toast-action"]')).toBeNull();
    });

    it('puts a pruned stem back', () => {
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
      const tip = layoutPlant(plant, species, timestamp / 1000).segments.reduce((a, b) =>
        b.depth > a.depth ? b : a,
      );
      const at = toCanvas(bezierPoint(tip, 0.7), options, plant.pot.facing);
      click('[data-action="prune"]');
      canvas.dispatchEvent(
        new MouseEvent('click', { clientX: at.x, clientY: at.y, bubbles: true }),
      );
      expect(plantIn(storage).structure.nodes.map((n) => n.id)).not.toContain(tip.nodeId);
      expect(toast()).toContain('Pruned.');
      undo();
      expect(plantIn(storage).structure.nodes.map((n) => n.id)).toContain(tip.nodeId);
      expect(validatePlant(plantIn(storage))).toEqual([]);
    });

    it('keeps the time that passed before the undo', () => {
      const storage = memoryStorage();
      boot(storage, { dev: true });
      const select = $<HTMLSelectElement>('.hl-dev select');
      select.value = '3600';
      select.dispatchEvent(new Event('change'));
      openPlant();
      const size = plantIn(storage).pot.size;
      click('[data-action="repot"]');
      const repottedAt = plantIn(storage).ageHours;
      // Five real seconds at 3600x: five game hours.
      frame(5000);
      undo();
      const after = plantIn(storage);
      expect(after.pot.size).toBe(size);
      expect(after.ageHours - repottedAt).toBeGreaterThan(4.9);
    });

    it('does nothing once something else has changed the plant', () => {
      const storage = memoryStorage();
      boot(storage);
      const size = plantIn(storage).pot.size;
      openPlant();
      click('[data-action="repot"]');
      click('[data-action="water"]');
      const watered = plantIn(storage).condition.soilMoisture;
      undo();
      expect(plantIn(storage).pot.size).toBe(size + 1);
      expect(plantIn(storage).condition.soilMoisture).toBe(watered);
    });

    it('still says saving failed when that happened on the repot', () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const storage = memoryStorage();
      boot(storage);
      openPlant();
      storage.setItem = () => {
        throw new Error('quota');
      };
      click('[data-action="repot"]');
      expect(toast()).toContain('Repotted.');
      expect(toast()).toMatch(/can’t be saved/);
      expect(root.querySelector('[data-action="toast-action"]')).not.toBeNull();
    });

    it('refuses, rather than leave the plant behind in time, if it can’t be simulated', () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const storage = memoryStorage();
      boot(storage);
      openPlant();
      const size = plantIn(storage).pot.size;
      click('[data-action="repot"]');
      vi.spyOn(sim, 'tick').mockImplementation(() => {
        throw new Error('boom');
      });
      real += HOUR_MS;
      undo();
      expect(plantIn(storage).pot.size).toBe(size + 1);
      expect(toast()).toContain('That couldn’t be undone.');
    });

    it('keeps the Undo button when another message comes up', () => {
      const storage = memoryStorage();
      boot(storage);
      openPlant();
      const size = plantIn(storage).pot.size;
      click('[data-action="repot"]');
      // Any other message: here, an unknown share link.
      window.history.replaceState(null, '', '/#c=AWNub3QtYS1yZWFsLWxpbms');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      expect(toast()).not.toContain('Repotted.');
      undo();
      expect(plantIn(storage).pot.size).toBe(size);
    });

    it('is not offered for watering', () => {
      const storage = memoryStorage();
      boot(storage);
      openPlant();
      click('[data-action="water"]');
      expect(root.querySelector('[data-action="toast-action"]')).toBeNull();
    });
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
  describe('progression', () => {
    const news = () => $('.hl-news').textContent ?? '';
    const dismiss = () => click('[data-action="dismiss-news"]');
    const matureNodes = (file: SaveFile) =>
      getSpecies(file.plants[0]!.speciesId)!.growth.matureNodes;

    function matureSave(storage: KeyValueStorage): void {
      boot(storage)();
      edit(storage, (file) => {
        const { nodes } = file.plants[0]!.structure;
        const tip = nodes.at(-1)!;
        for (let i = nodes.length; i < matureNodes(file); i++) {
          nodes.push({ ...tip, id: i, parent: tip.id, leaf: null, bud: 'spent' });
        }
        file.plants[0]!.structure.nextNodeId = nodes.length;
      });
    }

    it('unlocks the second pot when the plant matures, and says so once', () => {
      const storage = memoryStorage();
      matureSave(storage);
      boot(storage);
      expect(stored(storage).windowsill.slots[1]!.unlocked).toBe(true);
      expect(news()).toContain('spot 2');
      dismiss();
      expect(news()).not.toContain('spot 2');
      stops.pop()!();
      boot(storage);
      expect(news()).not.toContain('spot 2');
    });

    it('moves a plant into a newly unlocked pot', () => {
      const storage = memoryStorage();
      matureSave(storage);
      boot(storage);
      openPlant();
      click('[data-action="move"]');
      click('[data-slot="1"]');
      const file = stored(storage);
      expect(file.windowsill.slots[1]!.plantId).toBe(file.plants[0]!.id);
    });

    it('announces a bloom from while it was closed, and not again after a reload', () => {
      const storage = memoryStorage();
      boot(storage)();
      edit(storage, (file) => (file.plants[0]!.flowering.bloomCount = 1));
      real += HOUR_MS;
      boot(storage);
      expect(news()).toMatch(/While you were away, .+ bloomed!/);
      openPlant();
      frame();
      stops.pop()!();
      boot(storage);
      expect(news()).not.toContain('bloomed');
    });

    it('treats blooms already in a save from before moments as old news', () => {
      const storage = memoryStorage();
      boot(storage)();
      edit(storage, (file) => (file.plants[0]!.flowering.bloomCount = 3));
      storage.removeItem(MOMENTS_KEY);
      boot(storage);
      expect(news()).not.toContain('bloom');
    });

    it('tells a bloom that happened while the page was hidden as "while you were away"', () => {
      const storage = memoryStorage();
      boot(storage);
      const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
      const tick = sim.tick;
      vi.spyOn(sim, 'tick').mockImplementation((plant, env, species, dt) => {
        const next = tick(plant, env, species, dt);
        return { ...next, flowering: { ...next.flowering, bloomCount: 1 } };
      });
      real += 6 * HOUR_MS;
      state.mockReturnValue('visible');
      document.dispatchEvent(new Event('visibilitychange'));
      frame();
      expect(news()).toMatch(/While you were away, .+ bloomed!/);
    });

    it('keeps an unlock when another tab saved just before the redraw', () => {
      const storage = memoryStorage();
      matureSave(storage);
      boot(storage);
      expect(stored(storage).windowsill.slots[1]!.unlocked).toBe(true);
      // Another tab, which hasn't unlocked it yet, saves.
      edit(storage, (file) => (file.windowsill.slots[1]!.unlocked = false));
      storage.setItem(REVISION_KEY, String(Number(storage.getItem(REVISION_KEY)) + 1));
      openPlant();
      window.dispatchEvent(new Event('pagehide'));
      expect(stored(storage).windowsill.slots[1]!.unlocked).toBe(true);
    });

    it('holds news while the page is hidden', () => {
      const storage = memoryStorage();
      boot(storage);
      const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
      edit(storage, (file) => (file.plants[0]!.flowering.bloomCount = 1));
      window.dispatchEvent(new StorageEvent('storage', { key: SAVE_KEY }));
      expect(news()).not.toContain('bloomed');
      state.mockReturnValue('visible');
      document.dispatchEvent(new Event('visibilitychange'));
      expect(news()).toContain('While you were away');
    });
  });
});

describe('sharing', () => {
  const friendGenes: CuttingPayload = {
    formatVersion: FORMAT_VERSION,
    speciesId: 'unset',
    genes: {
      seed: 42,
      leafShape: 0.2,
      leafSize: 0.5,
      leafHue: 0.5,
      leafSaturation: 0.5,
      leafLightness: 0.5,
      variegation: { pattern: 'none', amount: 0 },
      bushiness: 0.5,
      branching: 0.5,
      phototropism: 0.5,
      mutations: [],
    },
    lineage: [
      { plantId: 'friendPlant1', plantName: 'Moss', growerId: 'friend000001', growerName: 'Ada' },
    ],
    generation: 1,
  };

  let share: ReturnType<typeof vi.fn>;
  let writeText: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    share = vi.fn(async () => {});
    writeText = vi.fn(async () => {});
    stubNavigator({ share, clipboard: { writeText } });
  });

  function stubNavigator(value: object): void {
    vi.stubGlobal('navigator', value);
  }

  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
  const dialog = (kind: string) => root.querySelector(`[data-dialog="${kind}"]`);

  /** A save with one plant and a second, free pot. */
  function twoPots(): ReturnType<typeof memoryStorage> {
    const storage = memoryStorage();
    boot(storage);
    stops.pop()!();
    edit(storage, (file) => (file.windowsill.slots[1]!.unlocked = true));
    return storage;
  }

  function cuttingHash(storage: KeyValueStorage, change: Partial<CuttingPayload> = {}): string {
    const payload = { ...friendGenes, speciesId: plantIn(storage).speciesId, ...change };
    const url = buildShareUrl('https://x.test/', { kind: 'cutting', payload });
    return url.slice(url.indexOf('#'));
  }

  function showcaseHash(change: (plant: PlantState) => void = () => {}): string {
    const other = memoryStorage();
    const el = document.createElement('div');
    start(el, { storage: other, clock: createClock({ realNow: () => real }), random: rng(99) })();
    const plant = { ...plantIn(other), name: 'Fern', growerId: 'friend000001', growerName: 'Ada' };
    change(plant);
    const url = buildShareUrl('https://x.test/', {
      kind: 'showcase',
      payload: { formatVersion: FORMAT_VERSION, plant },
    });
    return url.slice(url.indexOf('#'));
  }

  const visit = (hash: string) => window.history.replaceState(null, '', `/${hash}`);
  const navigate = (hash: string) => {
    visit(hash);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  };

  const shareFromPlant = (kind: 'cutting' | 'view' | 'png') => {
    openPlant();
    click('[data-action="share"]');
    click(`[data-share="${kind}"]`);
  };

  const answerName = (name: string) => {
    $<HTMLInputElement>('input[name="player"]').value = name;
    click('[data-dialog="name"] button[type="submit"]');
  };

  const sharedUrl = () => (share.mock.calls.at(-1)![0] as ShareData).url!;
  const decoded = (url: string) => parseShareHash(url.slice(url.indexOf('#')))!;

  const accept = () => click('[data-dialog="cutting"] button[type="submit"]');

  it('unlocks the third pot once a cutting is shared, but not a view link', async () => {
    const storage = memoryStorage();
    boot(storage);
    shareFromPlant('view');
    answerName('Robin');
    await settle();
    expect(stored(storage).windowsill.slots[2]!.unlocked).toBe(false);
    shareFromPlant('cutting');
    await settle();
    expect(stored(storage).windowsill.slots[2]!.unlocked).toBe(true);
    expect($('.hl-news').textContent).toContain('spot 3');
  });

  it('keeps the third pot locked if sharing a cutting is cancelled', async () => {
    share.mockRejectedValueOnce(Object.assign(new Error('no'), { name: 'AbortError' }));
    const storage = memoryStorage();
    boot(storage);
    shareFromPlant('cutting');
    answerName('Robin');
    await settle();
    expect(stored(storage).windowsill.slots[2]!.unlocked).toBe(false);
  });

  it('asks for a name once, stores it, and shares a cutting link with it', async () => {
    const storage = memoryStorage();
    boot(storage);
    const parent = plantIn(storage);
    shareFromPlant('cutting');
    expect(share).not.toHaveBeenCalled();
    answerName('  Robin   the Gardener of very long names  ');
    await settle();
    const name = stored(storage).player.displayName;
    expect(name).toBe('Robin the Gardener of ve');
    expect(sharedUrl()).toMatch(`${window.location.origin}${import.meta.env.BASE_URL}#c=`);
    const link = decoded(sharedUrl());
    if (link.kind !== 'cutting' || !link.result.ok) throw new Error('not a cutting');
    expect(link.result.value.lineage[0]).toMatchObject({ plantId: parent.id, growerName: name });
    expect(link.result.value.generation).toBe(1);
    // Taking a cutting leaves the parent alone.
    expect(plantIn(storage).structure).toEqual(parent.structure);
    expect(toast()).toBe('Link shared.');

    click('[data-action="share"]');
    click('[data-share="view"]');
    expect(dialog('name')).toBeNull();
    await settle();
    const view = decoded(sharedUrl());
    if (view.kind !== 'showcase' || !view.result.ok) throw new Error('not a view');
    expect(view.result.value.plant.growerName).toBe(name);
  });

  it('does not ask again after the player keeps the default name', async () => {
    const storage = memoryStorage();
    boot(storage);
    shareFromPlant('cutting');
    answerName('');
    expect(stored(storage).player.displayName).toBe('Gardener');
    expect(storage.getItem(NAME_ASKED_KEY)).toBe(stored(storage).player.id);
    click('[data-action="share"]');
    click('[data-share="cutting"]');
    expect(dialog('name')).toBeNull();
    await settle();
    expect(share).toHaveBeenCalledTimes(2);
  });

  it('shares nothing when the name dialog is cancelled', () => {
    const storage = memoryStorage();
    boot(storage);
    shareFromPlant('cutting');
    click('[data-dialog="name"] .hl-quiet');
    expect(share).not.toHaveBeenCalled();
    expect(storage.getItem(NAME_ASKED_KEY)).toBeNull();
  });

  it('copies the link without a share sheet, and shows it when copying fails too', async () => {
    stubNavigator({ clipboard: { writeText } });
    boot(memoryStorage());
    shareFromPlant('cutting');
    answerName('Robin');
    await settle();
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('#c='));
    expect(toast()).toBe('Link copied.');

    writeText.mockRejectedValue(new Error('NotAllowedError'));
    click('[data-action="share"]');
    click('[data-share="cutting"]');
    await settle();
    expect($<HTMLInputElement>('input[name="link"]').value).toContain('#c=');
  });

  it('starts nothing, links included, if the game stops while starting', () => {
    const storage = twoPots();
    const hash = cuttingHash(storage);
    // Another tab upgrades the save while this one catches up at start-up.
    real += HOUR_MS;
    const tick = sim.tick;
    let once = true;
    vi.spyOn(sim, 'tick').mockImplementation((...args) => {
      if (once) {
        once = false;
        storage.setItem(
          SAVE_KEY,
          JSON.stringify({ formatVersion: FORMAT_VERSION + 1, player: { id: 'p' }, plants: [] }),
        );
        storage.setItem(REVISION_KEY, '999');
      }
      return tick(...args);
    });
    boot(storage);
    expect(root.textContent).toContain('Please reload');
    expect(frames.size).toBe(0);
    visit(hash);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(dialog('cutting')).toBeNull();
  });

  describe('arriving with a cutting', () => {
    // A friend's link, for a species the game knows.
    const arrivalHash = () => cuttingHash(twoPots());
    const decline = () => click('[data-dialog="cutting"] .hl-row button[type="button"]');

    it('makes the cutting the first plant, with no starter', () => {
      const hash = arrivalHash();
      const storage = memoryStorage();
      visit(hash);
      boot(storage);
      expect(stored(storage).plants).toHaveLength(0);
      expect(dialog('cutting')).not.toBeNull();
      accept();
      const file = stored(storage);
      expect(file.plants).toHaveLength(1);
      expect(file.plants[0]).toMatchObject({ generation: 1, name: 'Moss' });
      expect(file.windowsill.slots[0]!.plantId).toBe(file.plants[0]!.id);
    });

    it('gives the starter if the cutting is declined', () => {
      const hash = arrivalHash();
      const storage = memoryStorage();
      visit(hash);
      boot(storage);
      decline();
      const file = stored(storage);
      expect(file.plants).toHaveLength(1);
      expect(file.plants[0]!.generation).toBe(0);
      expect(file.windowsill.slots[0]!.plantId).toBe(file.plants[0]!.id);
    });

    it('gives the starter if the link is broken', () => {
      const storage = memoryStorage();
      visit('#c=AWNub3QtYS1yZWFsLWxpbms');
      boot(storage);
      expect(stored(storage).plants).toHaveLength(1);
    });

    it('lets a view link arrival plant a cutting of the friend’s plant first', () => {
      const storage = memoryStorage();
      visit(showcaseHash());
      boot(storage);
      expect(stored(storage).plants).toHaveLength(0);
      expect(root.querySelector('.hl-friend')).not.toBeNull();
      click('[data-action="take-cutting"]');
      accept();
      const file = stored(storage);
      expect(file.plants).toHaveLength(1);
      expect(file.plants[0]!.generation).toBe(1);
      expect(file.windowsill.slots[0]!.plantId).toBe(file.plants[0]!.id);
    });

    it('gives a view link arrival the starter when they leave the view', () => {
      const storage = memoryStorage();
      visit(showcaseHash());
      boot(storage);
      // Declining a cutting goes back to the view: still no starter.
      click('[data-action="take-cutting"]');
      decline();
      expect(stored(storage).plants).toHaveLength(0);
      click('[data-action="leave-view"]');
      const file = stored(storage);
      expect(file.plants).toHaveLength(1);
      expect(file.plants[0]!.generation).toBe(0);
    });

    it('keeps the pot free if the page closes first, and offers the cutting again', () => {
      const hash = arrivalHash();
      const storage = memoryStorage();
      visit(hash);
      boot(storage)();
      boot(storage);
      expect(stored(storage).plants).toHaveLength(0);
      expect(dialog('cutting')).not.toBeNull();
    });
  });

  it('plants a cutting link in the free pot and clears the hash', () => {
    const storage = twoPots();
    visit(cuttingHash(storage));
    boot(storage);
    expect(root.textContent).toContain("Plant this cutting from Ada's Moss?");
    accept();
    const file = stored(storage);
    expect(file.plants).toHaveLength(2);
    const planted = file.plants[1]!;
    expect(file.windowsill.slots[1]!.plantId).toBe(planted.id);
    expect(planted).toMatchObject({ name: 'Moss', growerId: file.player.id, generation: 1 });
    expect(planted.genes.seed).toBe(42);
    expect(planted.lineage).toEqual(friendGenes.lineage);
    expect(validatePlant(planted)).toEqual([]);
    expect(window.location.hash).toBe('');
    expect(dialog('cutting')).toBeNull();

    click(`button[data-plant="${planted.id}"]`);
    click('[data-action="ancestry"]');
    expect(dialog('ancestry')!.textContent).toContain("Ada's Moss");
  });

  it('opens a link that arrives while the game is running, and forgets a declined one', () => {
    const storage = twoPots();
    boot(storage);
    navigate(cuttingHash(storage));
    click('[data-dialog="cutting"] .hl-row button[type="button"]');
    expect(dialog('cutting')).toBeNull();
    expect(window.location.hash).toBe('');
    expect(stored(storage).plants).toHaveLength(1);
  });

  it('explains when no pot is free', () => {
    const storage = memoryStorage();
    boot(storage);
    navigate(cuttingHash(storage));
    expect(dialog('cutting')!.textContent).toContain('Every pot on your sill is taken');
    expect($('[data-dialog="cutting"] button[type="submit"]').hasAttribute('disabled')).toBe(true);
  });

  it('never shows a name from a link as HTML, and cuts it short', () => {
    const storage = twoPots();
    boot(storage);
    const lineage = [
      {
        ...friendGenes.lineage[0]!,
        growerName: '<img src=x onerror=alert(1)>\u202E' + 'a'.repeat(99),
      },
    ];
    navigate(cuttingHash(storage, { lineage }));
    expect(root.querySelector('img')).toBeNull();
    expect(dialog('cutting')!.textContent).toContain('<img src=x');
    accept();
    expect(stored(storage).plants[1]!.lineage[0]!.growerName).toHaveLength(24);
  });

  it.each([
    ['a corrupt cutting', '#c=AWNub3QtYS1yZWFsLWxpbms'],
    ['a garbled view', '#v=!!!'],
  ])('leaves the save unchanged for %s', (_, hash) => {
    const storage = twoPots();
    visit(hash);
    boot(storage);
    const before = storage.getItem(SAVE_KEY);
    expect(toast()).toMatch(/broken|damaged/);
    expect(dialog('cutting')).toBeNull();
    expect(root.querySelector('.hl-friend')).toBeNull();
    expect(window.location.hash).toBe('');
    navigate(hash);
    expect(storage.getItem(SAVE_KEY)).toBe(before);
  });

  it('rejects a species it does not know', () => {
    const storage = twoPots();
    boot(storage);
    navigate(cuttingHash(storage, { speciesId: 'triffid' }));
    expect(toast()).toMatch(/doesn’t know/);
    expect(dialog('cutting')).toBeNull();
  });

  it('shows a view link read-only, without changing the save', () => {
    const storage = twoPots();
    boot(storage);
    const before = storage.getItem(SAVE_KEY);
    const drawn = vi.spyOn(render, 'drawPlant');
    navigate(showcaseHash());
    const view = $('.hl-friend');
    expect(view.textContent).toContain('Fern');
    expect(view.textContent).toContain('Grown by Ada');
    expect($('.hl-page:not(.hl-friend)').hidden).toBe(true);
    expect(view.querySelector('[data-action="water"]')).toBeNull();
    frame();
    expect(drawn).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ name: 'Fern' }),
      expect.anything(),
      expect.anything(),
    );
    expect(storage.getItem(SAVE_KEY)).toBe(before);

    click('[data-action="leave-view"]');
    expect(root.querySelector('.hl-friend')).toBeNull();
    expect($('.hl-home').hidden).toBe(false);
    expect(window.location.hash).toBe('');
    expect(storage.getItem(SAVE_KEY)).toBe(before);
  });

  it('closes the view when the browser goes back', () => {
    boot(memoryStorage());
    navigate(showcaseHash());
    navigate('');
    expect(root.querySelector('.hl-friend')).toBeNull();
  });

  it('takes a cutting from a view', () => {
    const storage = twoPots();
    const hash = showcaseHash();
    visit(hash);
    boot(storage);
    click('[data-action="take-cutting"]');
    click('[data-dialog="cutting"] .hl-row button[type="button"]');
    // Declining goes back to the view, and a reload would show it again.
    expect(root.querySelector('.hl-friend')).not.toBeNull();
    expect(window.location.hash).toBe(hash);

    click('[data-action="take-cutting"]');
    accept();
    const planted = stored(storage).plants[1]!;
    expect(planted.lineage[0]).toMatchObject({ plantName: 'Fern', growerName: 'Ada' });
    expect(validatePlant(planted)).toEqual([]);
    expect(root.querySelector('.hl-friend')).toBeNull();
    expect(window.location.hash).toBe('');
  });

  describe('pictures', () => {
    const png = new Blob(['png'], { type: 'image/png' });
    let download: ReturnType<typeof vi.fn<(name: string) => void>>;

    beforeEach(() => {
      download = vi.fn();
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
        this: HTMLAnchorElement,
      ) {
        download(this.download);
      });
      URL.createObjectURL = vi.fn(() => 'blob:x');
      URL.revokeObjectURL = vi.fn();
    });

    it('downloads a picture of one plant', async () => {
      const toPNG = vi.spyOn(render, 'renderToPNG').mockResolvedValue(png);
      boot(memoryStorage());
      shareFromPlant('png');
      await settle();
      expect(toPNG).toHaveBeenCalledTimes(1);
      expect(download).toHaveBeenCalledWith(expect.stringMatching(/^heirloom-.+\.png$/));
      expect(toast()).toBe('Picture saved.');
    });

    it('hands the file to the share sheet where it takes files', async () => {
      stubNavigator({ share, canShare: () => true });
      vi.spyOn(render, 'renderToPNG').mockResolvedValue(png);
      boot(memoryStorage());
      shareFromPlant('png');
      await settle();
      const data = share.mock.calls[0]![0] as ShareData;
      expect(data.files![0]!.type).toBe('image/png');
      expect(download).not.toHaveBeenCalled();
    });

    it('offers a second tap when the browser refuses a share that came too late', async () => {
      const refused = Object.assign(new Error('no gesture'), { name: 'NotAllowedError' });
      share.mockRejectedValueOnce(refused);
      stubNavigator({ share, canShare: () => true });
      vi.spyOn(render, 'renderToPNG').mockResolvedValue(png);
      boot(memoryStorage());
      shareFromPlant('png');
      await settle();
      expect(download).not.toHaveBeenCalled();
      expect(dialog('picture')).not.toBeNull();
      click('[data-dialog="picture"] .hl-primary');
      await settle();
      expect(share).toHaveBeenCalledTimes(2);
      expect(dialog('picture')).toBeNull();
      expect(download).not.toHaveBeenCalled();
    });

    it('draws the whole windowsill', async () => {
      vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(png));
      boot(memoryStorage());
      click('[data-action="sill-png"]');
      await settle();
      expect(download).toHaveBeenCalledWith('heirloom-windowsill.png');
    });
  });
});
