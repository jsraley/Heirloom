/** Fits the selected plant to the canvas, and keeps the canvas at a sensible resolution. */
import type { PlantState, RenderOptions, SpeciesDef } from '../core';
// Not in render's public API yet. These are the same pure functions renderToPNG
// uses, so the live view and snapshots are framed alike.
import { layoutPlant, plantBounds, type Bounds } from '../render/geometry';
import { fitOptions } from '../render/png';

/**
 * The smallest area shown, cm. Without it a seedling would be blown up to fill
 * the screen and growth would be invisible.
 */
export const MIN_VIEW_CM = { width: 24, height: 28 };

/** The renderer measured about 22 ms a frame at 3x, so don't go past 2x. */
export const MAX_PIXEL_RATIO = 2;

/** Grows a box to the minimum view: sideways evenly, and upward (the pot stays low). */
export function padBounds(b: Bounds): Bounds {
  const extra = Math.max(0, MIN_VIEW_CM.width - (b.maxX - b.minX)) / 2;
  return {
    minX: b.minX - extra,
    maxX: b.maxX + extra,
    minY: b.minY,
    maxY: Math.max(b.maxY, b.minY + MIN_VIEW_CM.height),
  };
}

/** Render options that show the whole plant and pot. `time` is left at 0 (no sway). */
export function fitPlant(
  plant: PlantState,
  species: SpeciesDef,
  size: { width: number; height: number },
): RenderOptions {
  const bounds = padBounds(plantBounds(plant, layoutPlant(plant, species, 0)));
  return fitOptions(bounds, plant.pot.facing, size);
}

/**
 * The UI sizes the canvas at the full devicePixelRatio; scale it back down when
 * that is above the cap. Clears the canvas, so call it before drawing.
 */
export function capResolution(canvas: HTMLCanvasElement, pixelRatio: number): void {
  if (!(pixelRatio > MAX_PIXEL_RATIO)) return;
  const width = Math.round(canvas.clientWidth * MAX_PIXEL_RATIO);
  const height = Math.round(canvas.clientHeight * MAX_PIXEL_RATIO);
  if (width && height && (canvas.width !== width || canvas.height !== height)) {
    canvas.width = width;
    canvas.height = height;
  }
}
