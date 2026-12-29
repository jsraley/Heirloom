/**
 * Leaf outlines and the patches painted on them, in unit leaf coordinates:
 * u runs from the petiole (0) to the tip (1), v is across the blade.
 * Every patch is built to lie inside the outline, so drawing needs no clipping.
 */
import { clamp, clamp01, lerp, type LeafShapeId, type Rng, type VariegationPattern } from '../core';
import type { Point } from './geometry';

/** Control points per half outline, base to tip. All shapes match, so any two blend. */
const CONTROLS = 13;

const fromWidth = (width: (t: number) => number): Point[] =>
  Array.from({ length: CONTROLS }, (_, i) => {
    const t = i / (CONTROLS - 1);
    return { x: t, y: i === 0 || i === CONTROLS - 1 ? 0 : width(t) };
  });

const fromList = (list: [number, number][]): Point[] => list.map(([x, y]) => ({ x, y }));

/** Right-hand half of each shape (v ≥ 0); the left half mirrors it. */
const SHAPES: Record<LeafShapeId, Point[]> = {
  heart: fromList([
    [0, 0],
    [-0.08, 0.11],
    [-0.09, 0.25],
    [-0.01, 0.37],
    [0.13, 0.44],
    [0.27, 0.45],
    [0.41, 0.42],
    [0.54, 0.36],
    [0.66, 0.28],
    [0.77, 0.19],
    [0.86, 0.11],
    [0.94, 0.045],
    [1, 0],
  ]),
  oval: fromWidth((t) => 0.33 * Math.sin(Math.PI * t) ** 0.7),
  lance: fromWidth((t) => 0.17 * Math.sin(Math.PI * t ** 0.75) ** 1.1),
  round: fromWidth((t) => 0.98 * Math.sqrt(t * (1 - t))),
  lobed: fromList([
    [0, 0],
    [0.02, 0.2],
    [0.1, 0.39],
    [0.22, 0.43],
    [0.29, 0.21],
    [0.38, 0.37],
    [0.5, 0.41],
    [0.55, 0.19],
    [0.65, 0.28],
    [0.76, 0.26],
    [0.8, 0.11],
    [0.91, 0.11],
    [1, 0],
  ]),
};

/** Half outline for a leafShape gene, blending neighbours in the species' list. */
export function blendShape(shapes: readonly LeafShapeId[], gene: number): Point[] {
  const at = clamp01(gene) * Math.max(0, shapes.length - 1);
  const i = Math.floor(at);
  const from = SHAPES[shapes[i] ?? 'oval'];
  const to = SHAPES[shapes[Math.min(i + 1, shapes.length - 1)] ?? 'oval'];
  return from.map((p, k) => {
    const q = to[k] as Point;
    return { x: lerp(p.x, q.x, at - i), y: lerp(p.y, q.y, at - i) };
  });
}

/** Catmull-Rom through the control points: `steps` samples per gap. */
function smooth(points: Point[], steps: number): Point[] {
  const at = (i: number) => points[clamp(i, 0, points.length - 1)] as Point;
  const out: Point[] = [at(0)];
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const f = (p0: number, p1: number, p2: number, p3: number) =>
        0.5 *
        (2 * p1 +
          (p2 - p0) * t +
          (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t +
          (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
      out.push({ x: f(a.x, b.x, c.x, d.x), y: f(a.y, b.y, c.y, d.y) });
    }
  }
  return out;
}

export interface LeafOutline {
  /** Right half, base to tip. */
  right: Point[];
  /** Left half, base to tip. */
  left: Point[];
}

/** `skew` widens one half and narrows the other, so leaves aren't perfect mirrors. */
export function leafOutline(half: Point[], skew: number): LeafOutline {
  const right = smooth(half, 2).map((p) => ({ x: p.x, y: Math.max(0, p.y) }));
  return {
    right: right.map((p) => ({ x: p.x, y: p.y * (1 + skew) })),
    left: right.map((p) => ({ x: p.x, y: -p.y * (1 - skew) })),
  };
}

/** The closed outline: base → right side → tip → left side → base. */
export const outlinePolygon = (o: LeafOutline): Point[] => [
  ...o.right,
  ...o.left.slice(1, -1).reverse(),
];

/** Widest reach of one half at position u. */
export function halfWidthAt(side: Point[], u: number): number {
  let widest = 0;
  for (let i = 1; i < side.length; i++) {
    const a = side[i - 1] as Point;
    const b = side[i] as Point;
    if (u < Math.min(a.x, b.x) || u > Math.max(a.x, b.x) || a.x === b.x) continue;
    widest = Math.max(widest, Math.abs(lerp(a.y, b.y, (u - a.x) / (b.x - a.x))));
  }
  return widest;
}

/** An irregular blob around (u, v), with every vertex held inside the outline. */
function blob(o: LeafOutline, u: number, v: number, radius: number, r: Rng, sides: number) {
  return Array.from({ length: sides }, (_, i) => {
    const a = (i / sides) * 2 * Math.PI;
    const d = radius * r.range(0.6, 1.3);
    const x = clamp(u + Math.cos(a) * d * 1.3, 0.03, 0.96);
    const y = v + Math.sin(a) * d;
    return {
      x,
      y: clamp(y, -0.94 * halfWidthAt(o.left, x), 0.94 * halfWidthAt(o.right, x)),
    };
  });
}

function scatter(o: LeafOutline, r: Rng, count: number, radius: () => number, sides: number) {
  return Array.from({ length: count }, () => {
    const u = r.range(0.1, 0.9);
    const v = r.range(-0.8 * halfWidthAt(o.left, u), 0.8 * halfWidthAt(o.right, u));
    return blob(o, u, v, radius(), r, sides);
  });
}

/**
 * Pale patches for a variegation pattern. Each entry is one closed polygon,
 * except 'edged', which returns two (outer, inner) to fill with 'evenodd'.
 */
export function variegationPatches(
  o: LeafOutline,
  pattern: VariegationPattern,
  amount: number,
  r: Rng,
): Point[][] {
  const a = clamp01(amount);
  if (a === 0) return [];
  switch (pattern) {
    case 'none':
      return [];
    case 'speckled':
      return scatter(o, r, 4 + Math.round(a * 16), () => r.range(0.015, 0.04), 5);
    case 'marbled':
      return scatter(o, r, 2 + Math.round(a * 5), () => r.range(0.05, 0.08 + a * 0.08), 8);
    case 'edged': {
      const outer = outlinePolygon(o);
      const keep = 1 - (0.12 + a * 0.45);
      const inner = outer.map((p) => {
        const x = 0.42 + (p.x - 0.42) * keep;
        const y = p.y * keep * r.range(0.92, 1.08);
        // Lobed leaves are notched, so hold the inner edge inside them too.
        return {
          x,
          y: clamp(y, -0.94 * halfWidthAt(o.left, x), 0.94 * halfWidthAt(o.right, x)),
        };
      });
      return [outer, inner];
    }
    case 'sectoral': {
      const side = r.chance(0.5) ? o.right : o.left;
      const last = side.length - 1;
      const span = Math.max(3, Math.round(last * clamp(a * 1.4, 0.2, 1)));
      const start = r.int(0, last - span);
      const edge = side.slice(start, start + span + 1);
      const spine = [edge[edge.length - 1] as Point, edge[0] as Point].map((p) => ({
        x: clamp(p.x, 0, 1),
        y: 0,
      }));
      return [[...edge, ...spine]];
    }
  }
}

/** The crisp, burnt part of a leaf, creeping down from the tip. */
export function scorchPatch(o: LeafOutline, scorch: number, r: Rng): Point[] {
  const s = clamp01(scorch);
  if (s < 0.05) return [];
  const from = 1 - (0.1 + s * 0.55);
  const tipPart = (side: Point[]) => side.filter((p) => p.x >= from);
  const right = tipPart(o.right);
  const left = tipPart(o.left);
  // A jagged front across the blade, from the left edge back to the right.
  const front = [-0.55, -0.15, 0.2, 0.6].map((k) => {
    const u = clamp(from + r.range(-0.02, 0.14), from, 0.97);
    const side = k < 0 ? o.left : o.right;
    return { x: u, y: Math.sign(k) * Math.abs(k) * halfWidthAt(side, u) };
  });
  return [...right, ...left.slice(0, -1).reverse(), ...front];
}

/** Small brown marks on a damaged leaf. */
export function damageSpots(o: LeafOutline, health: number, r: Rng): Point[][] {
  const damage = 1 - clamp01(health);
  if (damage < 0.2) return [];
  return scatter(o, r, Math.round(damage * 6), () => r.range(0.02, 0.05), 5);
}
