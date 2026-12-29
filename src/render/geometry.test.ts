import { describe, expect, it } from 'vitest';
import type { PlantState, RenderOptions } from '../core';
import { allFixtures, fixtureSpecies, healthy, largest, thirsty } from '../core/fixtures';
import {
  bendDown,
  bezierPoint,
  hitTest,
  layoutPlant,
  plantBounds,
  potShape,
  toCanvas,
  toPlant,
  wrapAngle,
} from './geometry';
import { nodeAt } from './index';

const options: RenderOptions = { scale: 10, originX: 400, originY: 500, time: 0, drawPot: true };
const fixtures = Object.entries(allFixtures);
const layout = (p: PlantState, time = 0) => layoutPlant(p, fixtureSpecies, time);

/** Canvas position of the middle of the segment leading to a node. */
function middleOf(p: PlantState, nodeId: number, o = options) {
  const segment = layout(p, o.time).segments.find((s) => s.nodeId === nodeId)!;
  return toCanvas(bezierPoint(segment, 0.5), o, p.pot.facing);
}

describe('layoutPlant', () => {
  it.each(fixtures)('%s: places every segment, leaf and flower', (_name, plant) => {
    const l = layout(plant);
    const { nodes } = plant.structure;
    expect(l.segments).toHaveLength(nodes.length - 1);
    expect(l.leaves).toHaveLength(nodes.filter((n) => n.leaf).length);
    expect(l.flowers).toHaveLength(nodes.filter((n) => n.flower).length);
    const numbers = [
      ...l.segments.flatMap((s) => [s.p0, s.c1, s.c2, s.p1].flatMap((p) => [p.x, p.y])),
      ...l.leaves.flatMap((f) => [f.base.x, f.base.y, f.dir, f.length]),
      ...l.flowers.flatMap((f) => [f.head.x, f.head.y]),
    ];
    expect(numbers.every(Number.isFinite)).toBe(true);
  });

  it('starts at the origin, joins segments end to start and does not mutate', () => {
    const before = structuredClone(largest);
    const l = layout(largest, 3.7);
    expect(largest).toEqual(before);
    const ends = new Map(l.segments.map((s) => [s.nodeId, s.p1]));
    for (const s of l.segments) {
      const parent = largest.structure.nodes.find((n) => n.id === s.nodeId)!.parent!;
      expect(s.p0).toEqual(ends.get(parent) ?? { x: 0, y: 0 });
    }
  });

  it('does not depend on the order of the node list', () => {
    const shuffled = structuredClone(healthy);
    shuffled.structure.nodes.reverse();
    const byId = (p: PlantState) => layout(p).segments.sort((a, b) => a.nodeId - b.nodeId);
    expect(byId(shuffled)).toEqual(byId(healthy));
  });

  it('is the same every frame, and sways only with time', () => {
    expect(layout(healthy, 2)).toEqual(layout(healthy, 2));
    expect(layout(healthy, 2)).not.toEqual(layout(healthy, 0));
  });

  it('sways subtly', () => {
    const rest = layout(largest, 0).segments;
    for (let time = 0.5; time < 12; time += 0.5) {
      layout(largest, time).segments.forEach((s, i) => {
        expect(Math.hypot(s.p1.x - rest[i]!.p1.x, s.p1.y - rest[i]!.p1.y)).toBeLessThan(4);
      });
    }
  });

  it('droops a thirsty plant: the same structure hangs lower', () => {
    expect(thirsty.structure).toEqual(healthy.structure);
    const height = (p: PlantState) => {
      const ys = layout(p).segments.map((s) => s.p1.y);
      return ys.reduce((a, b) => a + b, 0) / ys.length;
    };
    expect(height(thirsty)).toBeLessThan(height(healthy) * 0.7);
    const leafLift = (p: PlantState) =>
      layout(p).leaves.reduce((sum, l) => sum + Math.cos(l.dir), 0);
    expect(leafLift(thirsty)).toBeLessThan(leafLift(healthy));
  });

  it('rests hanging stems on the sill, not below it', () => {
    const limp = structuredClone(largest);
    limp.condition.turgor = 0;
    const floor = -potShape(limp.pot.size).height - 0.4;
    for (const s of layout(limp).segments) expect(s.p1.y).toBeGreaterThanOrEqual(floor);
  });

  it('computes the largest fixture quickly', () => {
    layout(largest);
    const runs = 200;
    const start = performance.now();
    for (let i = 0; i < runs; i++) layout(largest, i / 60);
    const perFrame = (performance.now() - start) / runs;
    console.info(`layoutPlant(largest): ${perFrame.toFixed(3)} ms per frame`);
    // Generous, so a slow CI machine doesn't flake.
    expect(perFrame).toBeLessThan(20);
  });
});

describe('angles', () => {
  it('wraps into [-π, π)', () => {
    expect(wrapAngle(3 * Math.PI)).toBeCloseTo(-Math.PI);
    expect(wrapAngle(-2.5 * Math.PI)).toBeCloseTo(-0.5 * Math.PI);
  });

  it('bends toward straight down the short way', () => {
    expect(bendDown(1, 0.5, 1)).toBeCloseTo((1 + Math.PI) / 2);
    expect(bendDown(-1, 0.5, 1)).toBeCloseTo((-1 - Math.PI) / 2);
    expect(bendDown(0, 1, -1)).toBeCloseTo(-Math.PI);
    expect(bendDown(1, 0, 1)).toBeCloseTo(1);
  });
});

describe('canvas transform', () => {
  it('flips y, scales, and mirrors by the pot facing', () => {
    expect(toCanvas({ x: 2, y: 3 }, options, 1)).toEqual({ x: 420, y: 470 });
    expect(toCanvas({ x: 2, y: 3 }, options, -1)).toEqual({ x: 380, y: 470 });
    expect(toPlant({ x: 380, y: 470 }, options, -1)).toEqual({ x: 2, y: 3 });
  });
});

describe('plantBounds', () => {
  it.each(fixtures)('%s: holds the stems and the pot', (_name, plant) => {
    const l = layout(plant);
    const b = plantBounds(plant, l);
    expect(b.minY).toBeLessThan(-potShape(plant.pot.size).height);
    for (const { p1 } of l.segments) {
      expect(p1.x).toBeGreaterThanOrEqual(b.minX);
      expect(p1.x).toBeLessThanOrEqual(b.maxX);
      expect(p1.y).toBeLessThanOrEqual(b.maxY);
    }
  });
});

describe('nodeAt', () => {
  const at = (p: PlantState, x: number, y: number, o = options) =>
    nodeAt(p, fixtureSpecies, o, x, y);
  const zoomed = { ...options, scale: 40 };

  it.each(fixtures)('%s: finds the stem under its own middle', (_name, plant) => {
    const l = layout(plant);
    for (const s of l.segments) {
      const q = toCanvas(bezierPoint(s, 0.5), zoomed, plant.pot.facing);
      const hit = at(plant, q.x, q.y, zoomed);
      const found = l.segments.find((other) => other.nodeId === hit);
      expect(found).toBeDefined();
      // Where stems cross, another one may be equally under the point.
      if (hit !== s.nodeId) {
        const near = Math.min(
          ...Array.from({ length: 61 }, (_, i) => {
            const p = toCanvas(bezierPoint(found!, i / 60), zoomed, plant.pot.facing);
            return Math.hypot(p.x - q.x, p.y - q.y);
          }),
        );
        expect(near).toBeLessThan(10);
      }
    }
  });

  it('returns null away from any stem', () => {
    expect(at(healthy, 5, 5)).toBeNull();
    expect(at(healthy, options.originX - 300, options.originY)).toBeNull();
  });

  it('forgives a tap a few pixels off', () => {
    const q = middleOf(healthy, 1);
    expect(at(healthy, q.x + 6, q.y)).toBe(1);
  });

  it('follows the pot facing', () => {
    const turned: PlantState = { ...healthy, pot: { size: 2, facing: -1 } };
    const q = middleOf(healthy, 15);
    expect(at(healthy, q.x, q.y)).toBe(15);
    expect(at(turned, 2 * options.originX - q.x, q.y)).toBe(15);
    expect(at(turned, q.x, q.y)).not.toBe(15);
  });

  it('follows droop and sway', () => {
    const swaying = { ...options, time: 2.2 };
    const q = middleOf(thirsty, 18, swaying);
    expect(at(thirsty, q.x, q.y, swaying)).toBe(18);
  });

  it('prefers the outer segment at a joint, so a sloppy tap prunes less', () => {
    const l = layout(healthy);
    const first = l.segments.find((s) => s.nodeId === 1)!;
    const q = toCanvas(first.p1, options, 1);
    expect(at(healthy, q.x, q.y)).toBe(2);
  });

  it('never returns the root, which cannot be pruned', () => {
    expect(at(healthy, options.originX, options.originY)).not.toBe(0);
    expect(hitTest({ segments: [], leaves: [], flowers: [] }, options, 1, 400, 500)).toBeNull();
  });
});
