import { describe, expect, it } from 'vitest';
import { LEAF_SHAPES, rng, type VariegationPattern } from '../core';
import {
  blendShape,
  damageSpots,
  halfWidthAt,
  leafOutline,
  outlinePolygon,
  scorchPatch,
  variegationPatches,
} from './leafShapes';

const outlineOf = (i: number) => leafOutline(blendShape([LEAF_SHAPES[i]!], 0), 0.05);
const indices = LEAF_SHAPES.map((_, i) => i);
const patterns: VariegationPattern[] = ['speckled', 'marbled', 'edged', 'sectoral'];

describe('leaf shapes', () => {
  it('draws every shape in LEAF_SHAPES, each different, from base to tip', () => {
    const drawn = indices.map((i) => outlinePolygon(outlineOf(i)));
    expect(new Set(drawn.map((p) => JSON.stringify(p))).size).toBe(LEAF_SHAPES.length);
    for (const i of indices) {
      const { right } = outlineOf(i);
      expect(right[0]).toEqual({ x: 0, y: 0 });
      expect(right[right.length - 1]!.x).toBeCloseTo(1);
      expect(halfWidthAt(right, 0.5)).toBeGreaterThan(0.1);
    }
  });

  it('blends between neighbours in the species list', () => {
    const shapes = ['heart', 'oval', 'lance'] as const;
    expect(blendShape(shapes, 0)).toEqual(blendShape(['heart'], 0));
    expect(blendShape(shapes, 0.5)).toEqual(blendShape(['oval'], 0));
    expect(blendShape(shapes, 1)).toEqual(blendShape(['lance'], 0));
    const mid = blendShape(shapes, 0.75);
    const [oval, lance] = [blendShape(['oval'], 0), blendShape(['lance'], 0)];
    expect(mid[6]!.y).toBeCloseTo((oval[6]!.y + lance[6]!.y) / 2);
  });
});

describe('patches', () => {
  const inside = (i: number, points: { x: number; y: number }[]) => {
    const o = outlineOf(i);
    for (const p of points) {
      expect(p.x).toBeGreaterThanOrEqual(-0.1);
      expect(p.x).toBeLessThanOrEqual(1.001);
      // Heart lobes reach behind the petiole; only check the blade proper.
      if (p.x > 0.05 && p.x < 0.95) {
        expect(p.y).toBeLessThanOrEqual(halfWidthAt(o.right, p.x) + 0.03);
        expect(p.y).toBeGreaterThanOrEqual(-halfWidthAt(o.left, p.x) - 0.03);
      }
    }
  };

  it.each(patterns)('%s variegation stays on every leaf shape', (pattern) => {
    for (const i of indices) {
      for (let seed = 0; seed < 20; seed++) {
        const patches = variegationPatches(outlineOf(i), pattern, 0.6, rng(seed));
        expect(patches.length).toBeGreaterThan(0);
        inside(i, patches.flat());
      }
    }
  });

  it('has no patches without variegation', () => {
    expect(variegationPatches(outlineOf(0), 'none', 0.6, rng(1))).toEqual([]);
    expect(variegationPatches(outlineOf(0), 'marbled', 0, rng(1))).toEqual([]);
  });

  it('scorches from the tip, more when worse', () => {
    for (const i of indices) {
      const reach = (s: number) =>
        Math.min(...scorchPatch(outlineOf(i), s, rng(3)).map((p) => p.x));
      expect(scorchPatch(outlineOf(i), 0, rng(3))).toEqual([]);
      expect(reach(0.9)).toBeLessThan(reach(0.3));
      inside(i, scorchPatch(outlineOf(i), 0.6, rng(3)));
    }
  });

  it('spots only damaged leaves', () => {
    expect(damageSpots(outlineOf(1), 1, rng(1))).toEqual([]);
    expect(damageSpots(outlineOf(1), 0.3, rng(1)).length).toBeGreaterThan(0);
  });
});
