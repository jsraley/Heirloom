/** Canvas drawing. All positions come from geometry.ts and leafShapes.ts. */
import { rngFor, type PlantState, type RenderOptions, type SpeciesDef } from '../core';
import {
  baseLeafColor,
  css,
  flowerColors,
  leafColor,
  leafFold,
  SCORCH_COLOR,
  SCORCH_HALO,
  shade,
  soilLook,
  SPOT_COLOR,
  stemColor,
  variegationColor,
  visibleRoots,
  type Hsl,
} from './appearance';
import {
  JITTER,
  layoutPlant,
  ROOTS,
  potShape,
  toCanvas,
  type FlowerPlacement,
  type LeafPlacement,
  type Point,
  type Segment,
} from './geometry';
import {
  blendShape,
  damageSpots,
  leafOutline,
  outlinePolygon,
  scorchPatch,
  variegationPatches,
} from './leafShapes';

interface LeafPaint {
  outline: Point[];
  patches: Point[][];
  evenOdd: boolean;
  scorch: Point[];
  /** A tan margin running ahead of the scorch, so it doesn't read as shadow. */
  halo: Point[];
  spots: Point[][];
  fill: string;
  line: string;
  patchFill: string;
  behind: boolean;
}

/**
 * A leaf's shape and colours don't change while it sways, so they are built once
 * per plant object. Plants are never mutated (CONTRIBUTING rule 6): a change
 * arrives as a new object.
 */
const cache = new WeakMap<PlantState, { species: SpeciesDef; leaves: Map<number, LeafPaint> }>();

function leafPaints(plant: PlantState, species: SpeciesDef): Map<number, LeafPaint> {
  const cached = cache.get(plant);
  if (cached && cached.species === species) return cached.leaves;

  const { genes } = plant;
  const half = blendShape(species.genes.leafShapes, genes.leafShape);
  const base = baseLeafColor(plant, species);
  const leaves = new Map<number, LeafPaint>();
  for (const node of plant.structure.nodes) {
    const leaf = node.leaf;
    if (!leaf) continue;
    const r = rngFor(genes.seed, node.id, JITTER.leaf, 1);
    const outline = leafOutline(half, r.range(-0.08, 0.08));
    const behind = leaf.side === -1;
    const depth = (behind ? -0.05 : 0) + r.range(-0.025, 0.025);
    const color = shade(leafColor(base, plant, leaf), depth);
    const { pattern, amount } = genes.variegation;
    leaves.set(node.id, {
      outline: outlinePolygon(outline),
      patches: variegationPatches(outline, pattern, amount, r),
      evenOdd: pattern === 'edged',
      halo: leaf.scorch < 0.05 ? [] : scorchPatch(outline, leaf.scorch * 1.45, r),
      scorch: scorchPatch(outline, leaf.scorch, r),
      spots: damageSpots(outline, leaf.health, r),
      fill: css(color),
      line: css(shade(color, -0.13)),
      patchFill: css(shade(variegationColor(base, plant, leaf), depth)),
      behind,
    });
  }
  cache.set(plant, { species, leaves });
  return leaves;
}

interface View {
  ctx: CanvasRenderingContext2D;
  options: RenderOptions;
  facing: -1 | 1;
  /** Outline width, canvas px. */
  line: number;
}

function trace(ctx: CanvasRenderingContext2D, points: Point[]): void {
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
}

function fillPolygons(ctx: CanvasRenderingContext2D, polygons: Point[][], fill: string): void {
  ctx.beginPath();
  for (const p of polygons) trace(ctx, p);
  ctx.fillStyle = fill;
  ctx.fill();
}

/** A path through points given in the plant frame. */
function path(v: View, points: Point[], close: boolean): void {
  const { ctx } = v;
  ctx.beginPath();
  points.forEach((p, i) => {
    const q = toCanvas(p, v.options, v.facing);
    if (i === 0) ctx.moveTo(q.x, q.y);
    else ctx.lineTo(q.x, q.y);
  });
  if (close) ctx.closePath();
}

function shape(v: View, points: Point[], fill: Hsl, outline = true): void {
  path(v, points, true);
  v.ctx.fillStyle = css(fill);
  v.ctx.fill();
  if (!outline) return;
  v.ctx.strokeStyle = css(shade(fill, -0.14));
  v.ctx.lineWidth = v.line;
  v.ctx.stroke();
}

function stroke(v: View, points: Point[], color: Hsl, width: number): void {
  path(v, points, false);
  v.ctx.strokeStyle = css(color);
  v.ctx.lineWidth = width;
  v.ctx.stroke();
}

const ellipse = (cx: number, cy: number, rx: number, ry: number, from = 0, to = 2 * Math.PI) =>
  Array.from({ length: 25 }, (_, i) => {
    const a = from + ((to - from) * i) / 24;
    return { x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry };
  });

const TERRACOTTA: Hsl = { h: 17, s: 0.52, l: 0.56 };
const ROOT: Hsl = { h: 36, s: 0.45, l: 0.76 };

function drawPot(v: View, plant: PlantState): void {
  const pot = potShape(plant.pot.size);
  const top = pot.topWidth / 2;
  const bottom = pot.bottomWidth / 2;
  const h = pot.height;
  const soil = soilLook(plant.condition.soilMoisture);

  shape(v, ellipse(0, -h - 0.15, bottom * 1.35, 0.7), shade(TERRACOTTA, -0.06));
  if (soil.puddle > 0) {
    const water = { h: 205, s: 0.55, l: 0.68 };
    shape(v, ellipse(0, -h + 0.1, bottom * 1.2 * (0.6 + 0.4 * soil.puddle), 0.35), water);
  }
  shape(
    v,
    [
      { x: -top * 0.95, y: -0.4 },
      { x: top * 0.95, y: -0.4 },
      { x: bottom, y: -h },
      { x: -bottom, y: -h },
    ],
    TERRACOTTA,
  );
  // A soft highlight on the window side of the pot (plant-frame +x is mirrored by facing).
  shape(
    v,
    [
      { x: -top * 0.72, y: -1.9 },
      { x: -top * 0.55, y: -1.9 },
      { x: -bottom * 0.62, y: -h + 0.8 },
      { x: -bottom * 0.76, y: -h + 0.8 },
    ],
    shade(TERRACOTTA, 0.07),
    false,
  );
  shape(
    v,
    [
      { x: -top, y: 0.1 },
      { x: top, y: 0.1 },
      { x: top * 0.97, y: -1.4 },
      { x: -top * 0.97, y: -1.4 },
    ],
    shade(TERRACOTTA, 0.04),
  );

  shape(v, ellipse(0, 0.1, top * 0.93, 0.8, 0, Math.PI), soil.color);
  const r = rngFor(plant.genes.seed, JITTER.soil);
  for (let i = 0; i < 9; i++) {
    const x = r.range(-0.75, 0.75) * top;
    const y = r.range(0.15, 0.55);
    shape(v, ellipse(x, y, r.range(0.15, 0.3), 0.12), shade(soil.color, 0.08), false);
  }
  if (soil.cracks > 0) {
    for (let i = 0; i < 4; i++) {
      const x = (-0.6 + i * 0.4) * top + r.range(-0.4, 0.4);
      const crack = [
        { x, y: 0.75 },
        { x: x + r.range(-0.4, 0.4), y: 0.4 },
        { x: x + r.range(-0.4, 0.4), y: 0.05 },
      ];
      stroke(v, crack, shade(soil.color, -0.25), v.line * (0.6 + soil.cracks));
    }
    // Dry soil shrinks from the rim, leaving pale gaps.
    stroke(
      v,
      [
        { x: -top * 0.93, y: 0.15 },
        { x: -top * 0.8, y: 0.4 },
      ],
      shade(soil.color, 0.2),
      v.line * 2 * soil.cracks,
    );
  }
  if (soil.puddle > 0) {
    const sheen = { h: 205, s: 0.4, l: 0.72 };
    shape(v, ellipse(-top * 0.35, 0.5, top * 0.3 * soil.puddle, 0.18), sheen, false);
    shape(v, ellipse(top * 0.4, 0.4, top * 0.22 * soil.puddle, 0.14), sheen, false);
  }
}

/** Roots escaping over the rim and out of the drainage hole. */
function drawRoots(v: View, plant: PlantState): void {
  const amount = visibleRoots(plant.structure.rootFullness);
  if (amount === 0) return;
  const pot = potShape(plant.pot.size);
  const top = pot.topWidth / 2;
  const r = rngFor(plant.genes.seed, JITTER.roots);
  const width = Math.max(v.line, 0.28 * v.options.scale);
  const root = (start: Point, dx: number, dy: number) => {
    const points = [start];
    let p = start;
    for (let i = 1; i <= ROOTS.steps; i++) {
      p = {
        x: p.x + dx / ROOTS.steps + r.range(-ROOTS.jitterX, ROOTS.jitterX),
        y: p.y + dy / ROOTS.steps + r.range(-ROOTS.jitterY, ROOTS.jitterY),
      };
      points.push(p);
    }
    stroke(v, points, shade(ROOT, -0.3), width + v.line);
    stroke(v, points, ROOT, width);
  };
  const count = 3 + Math.round(amount * 4);
  for (let i = 0; i < count; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    // Curling over the soil, then spilling down the outside of the pot.
    root(
      { x: side * r.range(0.15, ROOTS.soilStart) * top, y: r.range(0.4, ROOTS.soilStartY) },
      side * top * ROOTS.soilReach,
      -0.3,
    );
    if (i < count - 1) {
      root(
        { x: side * top * r.range(0.85, ROOTS.rimStart), y: ROOTS.rimStartY },
        side * ROOTS.rimReach,
        -r.range(2, ROOTS.rimDropMax) * amount,
      );
    }
    root(
      { x: r.range(-ROOTS.holeStart, ROOTS.holeStart), y: -pot.height },
      side * r.range(1, ROOTS.holeReachMax),
      -r.range(0.6, ROOTS.holeDropMax),
    );
  }
}

function drawStems(v: View, segments: Segment[], color: Hsl): void {
  const { ctx } = v;
  const pass = (style: string, extra: number) => {
    ctx.strokeStyle = style;
    for (const s of segments) {
      const [p0, c1, c2, p1] = [s.p0, s.c1, s.c2, s.p1].map((p) =>
        toCanvas(p, v.options, v.facing),
      ) as [Point, Point, Point, Point];
      ctx.lineWidth = Math.max(1, s.width * v.options.scale) + extra;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, p1.x, p1.y);
      ctx.stroke();
    }
  };
  pass(css(shade(color, -0.15)), v.line * 1.6);
  pass(css(color), 0);
}

function drawLeaf(
  v: View,
  placement: LeafPlacement,
  paint: LeafPaint,
  petiole: string,
  fold: number,
): void {
  const { ctx } = v;
  const stem = toCanvas(placement.stem, v.options, v.facing);
  const base = toCanvas(placement.base, v.options, v.facing);
  ctx.beginPath();
  ctx.moveTo(stem.x, stem.y);
  ctx.lineTo(base.x, base.y);
  ctx.strokeStyle = petiole;
  ctx.lineWidth = Math.max(1, 0.14 * v.options.scale);
  ctx.stroke();

  const size = placement.length * v.options.scale;
  ctx.save();
  ctx.translate(base.x, base.y);
  ctx.rotate(Math.atan2(-Math.cos(placement.dir), v.facing * Math.sin(placement.dir)));
  ctx.scale(size, size * v.facing * fold);

  ctx.beginPath();
  trace(ctx, paint.outline);
  ctx.fillStyle = paint.fill;
  ctx.fill();

  if (paint.patches.length > 0) {
    ctx.beginPath();
    for (const p of paint.patches) trace(ctx, p);
    ctx.fillStyle = paint.patchFill;
    ctx.fill(paint.evenOdd ? 'evenodd' : 'nonzero');
  }
  if (paint.spots.length > 0) fillPolygons(ctx, paint.spots, css(SPOT_COLOR));
  if (paint.halo.length > 0) fillPolygons(ctx, [paint.halo], css(SCORCH_HALO));
  if (paint.scorch.length > 0) fillPolygons(ctx, [paint.scorch], css(SCORCH_COLOR));

  // Outline and midrib. Line widths are in leaf units here.
  ctx.strokeStyle = paint.line;
  ctx.lineWidth = v.line / size;
  ctx.beginPath();
  trace(ctx, paint.outline);
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(0.45, 0.04, 0.82, 0);
  ctx.stroke();
  ctx.restore();
}

function drawFlower(v: View, f: FlowerPlacement, plant: PlantState, stalk: Hsl): void {
  const { petal, heart } = flowerColors(plant);
  stroke(v, [f.stem, f.head], stalk, Math.max(1, 0.16 * v.options.scale));
  const { x, y } = f.head;
  if (f.openness < 0.25) {
    shape(v, ellipse(x, y, 0.45, 0.65), shade(petal, -0.12));
    return;
  }
  const reach = 0.5 + f.openness * 0.9;
  const spread = 0.35 + f.openness * 0.65;
  for (let i = 0; i < 5; i++) {
    const a = Math.PI / 2 + ((i - 2) / 2.5) * Math.PI * spread;
    const cx = x + Math.cos(a) * reach * 0.6;
    const cy = y + Math.sin(a) * reach * 0.6;
    const turned = ellipse(0, 0, reach * 0.65, reach * 0.4).map((p) => ({
      x: cx + p.x * Math.cos(a) - p.y * Math.sin(a),
      y: cy + p.x * Math.sin(a) + p.y * Math.cos(a),
    }));
    shape(v, turned, petal);
  }
  shape(v, ellipse(x, y, 0.35, 0.35), heart);
}

export function paintPlant(
  ctx: CanvasRenderingContext2D,
  plant: PlantState,
  species: SpeciesDef,
  options: RenderOptions,
): void {
  const v: View = {
    ctx,
    options,
    facing: plant.pot.facing,
    line: Math.min(2.5, Math.max(0.6, options.scale * 0.09)),
  };
  const layout = layoutPlant(plant, species, options.time);
  const paints = leafPaints(plant, species);
  const stem = stemColor(plant, species);
  const petiole = css(stem);
  const fold = leafFold(plant);
  const leaves = (behind: boolean) => {
    for (const leaf of layout.leaves) {
      const paint = paints.get(leaf.nodeId);
      if (paint && paint.behind === behind) drawLeaf(v, leaf, paint, petiole, fold);
    }
  };

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (options.drawPot) drawPot(v, plant);
  leaves(true);
  drawStems(v, layout.segments, stem);
  if (options.drawPot) drawRoots(v, plant);
  leaves(false);
  for (const f of layout.flowers) drawFlower(v, f, plant, stem);
  ctx.restore();
}
