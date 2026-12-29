/**
 * Renderer. Task 1B (#15).
 * Draws a PlantState in a soft, stylized vector style. Reads state; never changes it.
 */
import type { NodeId, PlantState, RenderOptions, SpeciesDef } from '../core';
import { paintPlant } from './draw';
import { hitTest, layoutPlant } from './geometry';
import { toPNG } from './png';

export function drawPlant(
  ctx: CanvasRenderingContext2D,
  plant: PlantState,
  species: SpeciesDef,
  options: RenderOptions,
): void {
  paintPlant(ctx, plant, species, options);
}

/** The node whose stem segment is under canvas point (x, y), for pruning. */
export function nodeAt(
  plant: PlantState,
  species: SpeciesDef,
  options: RenderOptions,
  x: number,
  y: number,
): NodeId | null {
  return hitTest(layoutPlant(plant, species, options.time), options, plant.pot.facing, x, y);
}

/** A still PNG of the plant, for snapshot sharing. */
export function renderToPNG(
  plant: PlantState,
  species: SpeciesDef,
  size: { width: number; height: number },
): Promise<Blob> {
  return toPNG(plant, species, size);
}
