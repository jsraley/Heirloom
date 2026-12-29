/**
 * Pure geometry: where stems, leaves, flowers and the pot are. No canvas here.
 *
 * Everything is in the plant's own frame (cm, +y up, see src/core/types.ts).
 * `toCanvas` applies the pot's facing, the scale and the canvas y flip.
 */
import {
  clamp,
  clamp01,
  mapRange,
  rngFor,
  type NodeId,
  type PlantState,
  type RenderOptions,
  type SpeciesDef,
  type StemNode,
} from '../core';

export interface Point {
  x: number;
  y: number;
}

/** Keys that keep each kind of visual jitter independent of the others. */
export const JITTER = { sway: 101, leaf: 102, flower: 103, roots: 104, soil: 105 } as const;

/** One stem segment as a cubic bezier from the parent node to this node. */
export interface Segment {
  nodeId: NodeId;
  /** Distance from the root in nodes; the first segment is 1. */
  depth: number;
  p0: Point;
  c1: Point;
  c2: Point;
  p1: Point;
  /** Thickness, cm. */
  width: number;
}

export interface LeafPlacement {
  nodeId: NodeId;
  /** The stem node the petiole starts at. */
  stem: Point;
  /** Where the blade starts (end of the petiole). */
  base: Point;
  /** Direction of the blade, radians, 0 = up, positive toward +x. */
  dir: number;
  /** Blade length, cm. */
  length: number;
}

export interface FlowerPlacement {
  nodeId: NodeId;
  stem: Point;
  head: Point;
  openness: number;
}

export interface Layout {
  segments: Segment[];
  leaves: LeafPlacement[];
  flowers: FlowerPlacement[];
}

export interface PotShape {
  /** Width at the rim and at the bottom, cm. */
  topWidth: number;
  bottomWidth: number;
  /** Soil surface (y = 0) to the pot's bottom, cm. */
  height: number;
}

export function potShape(size: number): PotShape {
  const topWidth = 9 + 2.5 * (Math.max(1, size) - 1);
  return { topWidth, bottomWidth: topWidth * 0.72, height: topWidth * 0.8 };
}

export const direction = (angle: number): Point => ({ x: Math.sin(angle), y: Math.cos(angle) });

/** Wraps an angle into [-π, π). */
export const wrapAngle = (a: number): number =>
  a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));

/**
 * Turns a direction toward straight down by the fraction `amount`, going the
 * short way round. A perfectly upright direction falls toward `fallSide`.
 */
export function bendDown(angle: number, amount: number, fallSide: -1 | 1): number {
  const a = wrapAngle(angle);
  const side = Math.abs(a) < 0.15 ? fallSide : Math.sign(a);
  return a + (side * Math.PI - a) * clamp01(amount);
}

/** How limp the plant looks, 0 (crisp) to 1. */
export const droopOf = (plant: PlantState): number => clamp01(1 - plant.condition.turgor);

/** Idle sway angle. Zero at time 0, so still images show the rest pose. */
function sway(time: number, phase: number, dormant: boolean): number {
  const amplitude = dormant ? 0.003 : 0.014;
  return amplitude * (Math.sin(time * 1.3 + phase) - Math.sin(phase));
}

const along = (p: Point, dir: Point, distance: number): Point => ({
  x: p.x + dir.x * distance,
  y: p.y + dir.y * distance,
});

export function layoutPlant(plant: PlantState, species: SpeciesDef, time: number): Layout {
  const children = new Map<NodeId, StemNode[]>();
  let root: StemNode | undefined;
  for (const n of plant.structure.nodes) {
    if (n.parent === null) root = n;
    else {
      const list = children.get(n.parent);
      if (list) list.push(n);
      else children.set(n.parent, [n]);
    }
  }
  const layout: Layout = { segments: [], leaves: [], flowers: [] };
  if (!root) return layout;

  const droop = droopOf(plant);
  const { seed } = plant.genes;
  const { dormant } = plant.condition;
  const plantPhase = rngFor(seed, JITTER.sway).range(0, 2 * Math.PI);
  const matureLeaf = mapRange(species.genes.leafSize, plant.genes.leafSize);
  const pot = potShape(plant.pot.size);
  // Stems that hang past the pot come to rest on the sill.
  const floor = -pot.height - 0.4;

  interface Visit {
    node: StemNode;
    /** Position after droop and sway. */
    at: Point;
    /** Sum of relative angles: the direction the sim intended. */
    rest: number;
    /** Direction actually drawn. */
    shown: number;
    depth: number;
  }
  const queue: Visit[] = [
    { node: root, at: { x: 0, y: 0 }, rest: root.angle, shown: root.angle, depth: 0 },
  ];
  for (let i = 0; i < queue.length; i++) {
    const { node, at, rest, shown, depth } = queue[i] as Visit;

    if (node.leaf) {
      const jitter = rngFor(seed, node.id, JITTER.leaf);
      const length = matureLeaf * (0.2 + 0.8 * clamp01(node.leaf.size)) * jitter.range(0.9, 1.08);
      const grown = rest + node.leaf.side * (node.leaf.angle + jitter.range(-0.2, 0.2));
      const limp = bendDown(grown, droop * 0.85, node.leaf.side);
      const dir = limp + sway(time, plantPhase + jitter.range(0, 6), dormant) * 3;
      const petiole = direction(bendDown(grown, droop * 0.4, node.leaf.side));
      const base = along(at, petiole, length * 0.22);
      base.y = Math.max(base.y, floor);
      layout.leaves.push({ nodeId: node.id, stem: at, base, dir, length });
    }

    if (node.flower) {
      const lean = rngFor(seed, node.id, JITTER.flower).range(-0.5, 0.5);
      const dir = bendDown(lean, droop * 0.7, 1) + sway(time, plantPhase + node.id, dormant) * 2;
      const head = along(at, direction(dir), 1.6 + 1.2 * node.flower.openness);
      head.y = Math.max(head.y, floor);
      layout.flowers.push({
        nodeId: node.id,
        stem: at,
        head,
        openness: clamp01(node.flower.openness),
      });
    }

    for (const child of children.get(node.id) ?? []) {
      const childRest = rest + child.angle;
      const childDepth = depth + 1;
      // Droop grows toward the soft young ends of a stem.
      const reach = clamp01(childDepth / 14);
      const limp = bendDown(childRest, droop * (0.1 + 0.6 * reach), childRest < 0 ? -1 : 1);
      const childShown =
        limp + sway(time, plantPhase + childDepth * 0.18, dormant) * clamp(childDepth / 8, 0, 1);
      const p1 = along(at, direction(childShown), child.length);
      p1.y = Math.max(p1.y, floor);
      const handle = child.length / 3;
      const c1 = along(at, direction(node.parent === null ? childShown : shown), handle);
      const c2 = along(p1, direction(childShown), -handle);
      c1.y = Math.max(c1.y, floor);
      c2.y = Math.max(c2.y, floor);
      layout.segments.push({
        nodeId: child.id,
        depth: childDepth,
        p0: at,
        c1,
        c2,
        p1,
        width: child.thickness,
      });
      queue.push({ node: child, at: p1, rest: childRest, shown: childShown, depth: childDepth });
    }
  }
  return layout;
}

export function bezierPoint(s: Segment, t: number): Point {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return {
    x: a * s.p0.x + b * s.c1.x + c * s.c2.x + d * s.p1.x,
    y: a * s.p0.y + b * s.c1.y + c * s.c2.y + d * s.p1.y,
  };
}

function distanceToLine(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : clamp01(((p.x - a.x) * dx + (p.y - a.y) * dy) / len2);
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
}

export function toCanvas(p: Point, options: RenderOptions, facing: -1 | 1): Point {
  return {
    x: options.originX + p.x * facing * options.scale,
    y: options.originY - p.y * options.scale,
  };
}

export function toPlant(p: Point, options: RenderOptions, facing: -1 | 1): Point {
  return {
    x: ((p.x - options.originX) / options.scale) * facing,
    y: (options.originY - p.y) / options.scale,
  };
}

/** Half the width, in canvas pixels, of the easiest target to tap. */
export const TOUCH_SLOP_PX = 10;

/**
 * The node whose stem segment is nearest canvas point (x, y), if near enough.
 * Where segments meet, the one further from the root wins, so an imprecise tap
 * prunes less rather than more.
 */
export function hitTest(
  layout: Layout,
  options: RenderOptions,
  facing: -1 | 1,
  x: number,
  y: number,
): NodeId | null {
  const target = toPlant({ x, y }, options, facing);
  const slop = TOUCH_SLOP_PX / options.scale;
  const tie = 0.05;
  let best: { nodeId: NodeId; distance: number; depth: number } | null = null;
  for (const s of layout.segments) {
    let distance = Infinity;
    let prev = s.p0;
    for (let i = 1; i <= 6; i++) {
      const next = bezierPoint(s, i / 6);
      distance = Math.min(distance, distanceToLine(target, prev, next));
      prev = next;
    }
    if (distance > Math.max(s.width / 2, slop)) continue;
    if (
      !best ||
      distance < best.distance - tie ||
      (distance < best.distance + tie && s.depth > best.depth)
    ) {
      best = { nodeId: s.nodeId, distance, depth: s.depth };
    }
  }
  return best?.nodeId ?? null;
}

export interface Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/** A box, in the plant frame, holding the whole drawing including pot and roots. */
/**
 * How escaping roots are drawn (drawRoots in draw.ts), in cm. Shared so
 * plantBounds can make room for them.
 */
export const ROOTS = {
  steps: 5,
  /** Random wobble per step. */
  jitterX: 0.35,
  jitterY: 0.2,
  /** Roots curling over the soil: start up to 0.6, reach 0.5 of the pot's top half-width. */
  soilStart: 0.6,
  soilReach: 0.5,
  soilStartY: 0.8,
  /** Roots spilling over the rim: start at up to 0.98 of the half-width, 0.6 cm out. */
  rimStart: 0.98,
  rimReach: 0.6,
  rimStartY: 0.2,
  /** Rim roots hang 2–5 cm down (times how much root shows, at most 1). */
  rimDropMax: 5,
  /** Roots from the drainage hole: start within ±1.2 cm, reach 1–4 cm out, 0.6–2 cm down. */
  holeStart: 1.2,
  holeReachMax: 4,
  holeDropMax: 2,
  /** Room for the stroke (width plus outline). */
  strokeMargin: 0.5,
} as const;

/** How far escaping roots can reach, so snapshots don't crop them. */
function rootReach(topHalf: number, potHeight: number) {
  const wobbleX = ROOTS.steps * ROOTS.jitterX + ROOTS.strokeMargin;
  const wobbleY = ROOTS.steps * ROOTS.jitterY + ROOTS.strokeMargin;
  const x = Math.max(
    topHalf * (ROOTS.soilStart + ROOTS.soilReach),
    topHalf * ROOTS.rimStart + ROOTS.rimReach,
    ROOTS.holeStart + ROOTS.holeReachMax,
  );
  return {
    x: x + wobbleX,
    top: ROOTS.soilStartY + wobbleY,
    bottom: Math.min(-potHeight - ROOTS.holeDropMax, ROOTS.rimStartY - ROOTS.rimDropMax) - wobbleY,
  };
}

export function plantBounds(plant: PlantState, layout: Layout): Bounds {
  const pot = potShape(plant.pot.size);
  const half = pot.topWidth / 2 + 1.5;
  const b: Bounds = { minX: -half, maxX: half, minY: -pot.height - 3, maxY: 1.5 };
  // Roots show once the pot is full (visibleRoots in appearance.ts).
  if (plant.structure.rootFullness >= 1) {
    const reach = rootReach(pot.topWidth / 2, pot.height);
    b.minX = Math.min(b.minX, -reach.x);
    b.maxX = Math.max(b.maxX, reach.x);
    b.minY = Math.min(b.minY, reach.bottom);
    b.maxY = Math.max(b.maxY, reach.top);
  }
  const include = (p: Point, margin: number) => {
    b.minX = Math.min(b.minX, p.x - margin);
    b.maxX = Math.max(b.maxX, p.x + margin);
    b.minY = Math.min(b.minY, p.y - margin);
    b.maxY = Math.max(b.maxY, p.y + margin);
  };
  for (const s of layout.segments) {
    include(s.c1, s.width);
    include(s.c2, s.width);
    include(s.p1, s.width);
  }
  for (const l of layout.leaves) {
    include(l.base, l.length * 0.3);
    include(along(l.base, direction(l.dir), l.length), l.length * 0.2);
  }
  for (const f of layout.flowers) include(f.head, 1.5);
  return b;
}
