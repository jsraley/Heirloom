/** Still snapshots. */
import type { PlantState, RenderOptions, SpeciesDef } from '../core';
import { paintPlant } from './draw';
import { layoutPlant, plantBounds, type Bounds } from './geometry';

export const PNG_BACKGROUND = '#f6f0e4';

/** Options that fit a box in the plant frame, centred, into a canvas. */
export function fitOptions(
  bounds: Bounds,
  facing: -1 | 1,
  size: { width: number; height: number },
): RenderOptions {
  const margin = 0.05 * Math.min(size.width, size.height);
  const w = bounds.maxX - bounds.minX;
  const h = bounds.maxY - bounds.minY;
  const scale = Math.min((size.width - 2 * margin) / w, (size.height - 2 * margin) / h);
  return {
    scale,
    originX: size.width / 2 - ((bounds.minX + bounds.maxX) / 2) * facing * scale,
    originY: size.height / 2 + ((bounds.minY + bounds.maxY) / 2) * scale,
    time: 0,
    drawPot: true,
  };
}

function paintSnapshot(
  ctx: CanvasRenderingContext2D,
  plant: PlantState,
  species: SpeciesDef,
  size: { width: number; height: number },
): void {
  const bounds = plantBounds(plant, layoutPlant(plant, species, 0));
  ctx.fillStyle = PNG_BACKGROUND;
  ctx.fillRect(0, 0, size.width, size.height);
  paintPlant(ctx, plant, species, fitOptions(bounds, plant.pot.facing, size));
}

export async function toPNG(
  plant: PlantState,
  species: SpeciesDef,
  size: { width: number; height: number },
): Promise<Blob> {
  const noContext = () => new Error('render.renderToPNG: no 2D canvas context');
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(size.width, size.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw noContext();
    // The offscreen context has every drawing method the painter uses.
    paintSnapshot(ctx as unknown as CanvasRenderingContext2D, plant, species, size);
    return canvas.convertToBlob({ type: 'image/png' });
  }
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw noContext();
  paintSnapshot(ctx, plant, species, size);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('render.renderToPNG: encoding failed'))),
      'image/png',
    );
  });
}
