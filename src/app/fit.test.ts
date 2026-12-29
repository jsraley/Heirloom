import { describe, expect, it } from 'vitest';
import { allFixtures, fixtureSpecies } from '../core/fixtures';
import { layoutPlant, plantBounds, toCanvas } from '../render/geometry';
import { capResolution, fitPlant, MIN_VIEW_CM, padBounds } from './fit';

describe('padBounds', () => {
  it('gives a small plant room, keeping the bottom where it is', () => {
    const b = padBounds({ minX: -5, maxX: 5, minY: -8, maxY: 4 });
    expect(b.maxX - b.minX).toBe(MIN_VIEW_CM.width);
    expect(b.minY).toBe(-8);
    expect(b.maxY - b.minY).toBe(MIN_VIEW_CM.height);
  });

  it('leaves a big plant alone', () => {
    const big = { minX: -40, maxX: 30, minY: -10, maxY: 60 };
    expect(padBounds(big)).toEqual(big);
  });
});

describe('fitPlant', () => {
  const sizes = [
    { width: 600, height: 700 },
    { width: 900, height: 300 },
  ];

  it.each(Object.entries(allFixtures))('keeps all of %s on the canvas', (_name, plant) => {
    for (const facing of [1, -1] as const) {
      const turned = { ...plant, pot: { ...plant.pot, facing } };
      const b = plantBounds(turned, layoutPlant(turned, fixtureSpecies, 0));
      for (const size of sizes) {
        const options = fitPlant(turned, fixtureSpecies, size);
        for (const p of [
          { x: b.minX, y: b.minY },
          { x: b.maxX, y: b.maxY },
        ]) {
          const c = toCanvas(p, options, facing);
          expect(c.x).toBeGreaterThanOrEqual(0);
          expect(c.x).toBeLessThanOrEqual(size.width);
          expect(c.y).toBeGreaterThanOrEqual(0);
          expect(c.y).toBeLessThanOrEqual(size.height);
        }
      }
    }
  });
});

describe('capResolution', () => {
  const canvas = (width: number) =>
    ({ width, height: width, clientWidth: 100, clientHeight: 100 }) as HTMLCanvasElement;

  it('brings a 3x canvas down to 2x', () => {
    const c = canvas(300);
    capResolution(c, 3);
    expect([c.width, c.height]).toEqual([200, 200]);
  });

  it('leaves 2x and below alone', () => {
    const c = canvas(200);
    capResolution(c, 2);
    expect(c.width).toBe(200);
  });
});
