/**
 * Dev page: every fixture side by side. Run `npm run dev`, then open
 * /Heirloom/src/render/dev.html. Not part of the production build.
 *
 * Query parameters: ?only=<fixture> shows one, ?variants shows every leaf shape
 * and variegation pattern instead of the fixtures, ?bench times drawPlant on the
 * first card (use ?only=largest&bench, on a phone too).
 */
import { LEAF_SHAPES, type PlantState, type SpeciesDef } from '../core';
import { allFixtures, fixtureSpecies } from '../core/fixtures';
import { drawPlant, nodeAt, renderToPNG } from './index';
import { layoutPlant, plantBounds } from './geometry';
import { fitOptions } from './png';

interface Card {
  name: string;
  plant: PlantState;
  species: SpeciesDef;
}

function variants(): Card[] {
  const { healthy } = allFixtures;
  const shapes = LEAF_SHAPES.map((shape) => ({
    name: shape,
    plant: structuredClone(healthy),
    species: {
      ...fixtureSpecies,
      genes: { ...fixtureSpecies.genes, leafShapes: [shape], leafSize: { min: 7, max: 7 } },
    },
  }));
  const patterns = (['speckled', 'marbled', 'edged', 'sectoral'] as const).map((pattern) => ({
    name: pattern,
    plant: {
      ...structuredClone(healthy),
      genes: { ...healthy.genes, variegation: { pattern, amount: 0.5 } },
    },
    species: fixtureSpecies,
  }));
  return [...shapes, ...patterns];
}

const query = new URLSearchParams(location.search);
const only = query.get('only');
const all: Card[] = query.has('variants')
  ? variants()
  : Object.entries(allFixtures).map(([name, plant]) => ({ name, plant, species: fixtureSpecies }));
const cards = all.filter((c) => !only || c.name === only);

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const swayBox = element<HTMLInputElement>('sway');
const potBox = element<HTMLInputElement>('pot');

const views = cards.map(({ name, plant, species }) => {
  const figure = document.createElement('figure');
  const canvas = document.createElement('canvas');
  const caption = document.createElement('figcaption');
  const label = document.createElement('span');
  label.textContent = `${name} `;
  const png = document.createElement('button');
  png.textContent = 'PNG';
  png.onclick = async () => {
    const blob = await renderToPNG(plant, species, { width: 1024, height: 1024 });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${name}.png`;
    link.click();
    URL.revokeObjectURL(link.href);
  };
  caption.append(label, png);
  figure.append(canvas, caption);
  element('grid').append(figure);

  const bounds = plantBounds(plant, layoutPlant(plant, species, 0));
  const options = () => {
    const side = Math.round(canvas.clientWidth * devicePixelRatio);
    if (canvas.width !== side) canvas.width = canvas.height = side;
    return {
      ...fitOptions(bounds, plant.pot.facing, { width: side, height: side }),
      drawPot: potBox.checked,
    };
  };
  let time = 0;
  canvas.onclick = (e) => {
    const k = canvas.width / canvas.clientWidth;
    const id = nodeAt(plant, species, { ...options(), time }, e.offsetX * k, e.offsetY * k);
    label.textContent = `${name} — ${id === null ? 'no stem there' : `node ${id}`} `;
  };
  const draw = (t: number) => {
    time = t;
    const ctx = canvas.getContext('2d');
    if (!ctx) return 0;
    const o = { ...options(), time: t };
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const start = performance.now();
    drawPlant(ctx, plant, species, o);
    return performance.now() - start;
  };
  return { name, draw };
});

/** Draws many frames back to back, then reads a pixel so queued drawing finishes. */
function bench(): void {
  const view = views[0];
  const canvas = document.querySelector('canvas');
  const ctx = canvas?.getContext('2d');
  if (!view || !ctx) return;
  view.draw(0);
  ctx.getImageData(0, 0, 1, 1);
  const runs = 120;
  let issued = 0;
  const start = performance.now();
  for (let i = 1; i <= runs; i++) issued += view.draw(i / 60);
  ctx.getImageData(0, 0, 1, 1);
  const total = performance.now() - start;
  element('timing').textContent =
    `bench ${view.name}: drawPlant ${(issued / runs).toFixed(2)} ms per frame, ` +
    `including rasterising ${(total / runs).toFixed(2)} ms per frame (${canvas?.width}px canvas)`;
}

const totals = new Map<string, number>();
let frames = 0;
function frame(ms: number): void {
  for (const view of views) {
    const took = view.draw(swayBox.checked ? ms / 1000 : 0);
    totals.set(view.name, (totals.get(view.name) ?? 0) + took);
  }
  if (++frames === 30) {
    element('timing').textContent =
      'ms per frame: ' + [...totals].map(([n, t]) => `${n} ${(t / frames).toFixed(2)}`).join(' · ');
    totals.clear();
    frames = 0;
  }
  requestAnimationFrame(frame);
}
if (query.has('bench')) bench();
else requestAnimationFrame(frame);
