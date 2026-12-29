import { afterEach, describe, expect, it, vi } from 'vitest';
import { LEAF_SHAPES, type PlantState, type RenderOptions, type SpeciesDef } from '../core';
import { allFixtures, fixtureSpecies, healthy, thirsty } from '../core/fixtures';
import { baseLeafColor, leafColor, soilLook, visibleRoots } from './appearance';
import { drawPlant, renderToPNG } from './index';

/** A 2D context that records every call and property write. */
function fakeContext() {
  const calls: string[] = [];
  const target: Record<string, unknown> = {};
  const ctx = new Proxy(target, {
    get: (_t, key: string) =>
      (target[key] ??= (...args: unknown[]) => {
        calls.push(`${key}(${args.join(',')})`);
      }),
    set: (_t, key: string, value: unknown) => {
      calls.push(`${key}=${String(value)}`);
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

const options: RenderOptions = { scale: 8, originX: 300, originY: 400, time: 0, drawPot: true };
const record = (plant: PlantState, o = options, species: SpeciesDef = fixtureSpecies) => {
  const { ctx, calls } = fakeContext();
  drawPlant(ctx, plant, species, o);
  return calls;
};
const count = (calls: string[], name: string) =>
  calls.filter((c) => c.startsWith(`${name}(`)).length;

afterEach(() => vi.unstubAllGlobals());

describe('drawPlant', () => {
  it.each(Object.entries(allFixtures))('draws %s without bad numbers', (_name, plant) => {
    const before = structuredClone(plant);
    const calls = record(plant, { ...options, time: 1.5 });
    expect(count(calls, 'fill')).toBeGreaterThan(plant.structure.nodes.length - 1);
    expect(calls.filter((c) => /NaN|Infinity|undefined/.test(c))).toEqual([]);
    expect(count(calls, 'save')).toBe(count(calls, 'restore'));
    expect(plant).toEqual(before);
  });

  it('draws the same frame every time', () => {
    expect(record(structuredClone(healthy))).toEqual(record(healthy));
  });

  it('leaves out the pot when asked', () => {
    expect(record(healthy, { ...options, drawPot: false }).length).toBeLessThan(
      record(healthy).length,
    );
  });

  it('draws every leaf shape and variegation pattern', () => {
    for (const shape of LEAF_SHAPES) {
      const species = {
        ...fixtureSpecies,
        genes: { ...fixtureSpecies.genes, leafShapes: [shape] },
      };
      for (const pattern of ['none', 'speckled', 'marbled', 'edged', 'sectoral'] as const) {
        const plant = {
          ...healthy,
          genes: { ...healthy.genes, variegation: { pattern, amount: 0.5 } },
        };
        expect(record(plant, options, species).join()).not.toMatch(/NaN|undefined/);
      }
    }
  });
});

describe('stress signals', () => {
  const leaf = healthy.structure.nodes.find((n) => n.leaf)!.leaf!;
  const color = (p: PlantState, l = leaf) => leafColor(baseLeafColor(p, fixtureSpecies), p, l);
  const normal = color(healthy);

  it('turns yellow leaves toward yellow', () => {
    expect(color(healthy, { ...leaf, yellowing: 0.8 }).h).toBeLessThan(normal.h - 30);
  });

  it('pales a plant short of light', () => {
    expect(color(allFixtures.leggy).l).toBeGreaterThan(normal.l + 0.1);
  });

  it('dulls thirsty and dormant plants', () => {
    expect(color(thirsty).s).toBeLessThan(normal.s - 0.1);
    expect(color(allFixtures.dormant).s).toBeLessThan(normal.s - 0.15);
  });

  it('shows the soil dry, wet or waterlogged', () => {
    expect(soilLook(0.04).cracks).toBeGreaterThan(0.5);
    expect(soilLook(0.55)).toMatchObject({ cracks: 0, puddle: 0 });
    expect(soilLook(0.97).puddle).toBeGreaterThan(0.5);
    expect(soilLook(0.9).color.l).toBeLessThan(soilLook(0.3).color.l);
  });

  it('shows roots only once the pot is full', () => {
    expect(visibleRoots(0.99)).toBe(0);
    expect(visibleRoots(1)).toBeGreaterThan(0);
    expect(visibleRoots(1.3)).toBeGreaterThan(visibleRoots(1));
  });
});

describe('renderToPNG', () => {
  it('returns a PNG at the requested size, with the plant inside it', async () => {
    const { ctx, calls } = fakeContext();
    const sizes: number[][] = [];
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        constructor(w: number, h: number) {
          sizes.push([w, h]);
        }
        getContext() {
          return ctx;
        }
        convertToBlob(o: { type: string }) {
          return Promise.resolve(new Blob([], { type: o.type }));
        }
      },
    );
    const blob = await renderToPNG(healthy, fixtureSpecies, { width: 640, height: 480 });
    expect(blob.type).toBe('image/png');
    expect(sizes).toEqual([[640, 480]]);
    expect(calls).toContain('fillRect(0,0,640,480)');
  });

  it('falls back to a canvas element', async () => {
    const { ctx } = fakeContext();
    vi.stubGlobal('OffscreenCanvas', undefined);
    vi.stubGlobal('document', {
      createElement: () => ({
        getContext: () => ctx,
        toBlob: (done: (b: Blob) => void, type: string) => done(new Blob([], { type })),
      }),
    });
    const blob = await renderToPNG(healthy, fixtureSpecies, { width: 100, height: 100 });
    expect(blob.type).toBe('image/png');
  });
});
