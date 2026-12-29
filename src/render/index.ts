/**
 * Renderer. Task 1B (#15).
 * Draws a PlantState in a soft, stylized vector style. Reads state; never changes it.
 */
import {
  notImplemented,
  type NodeId,
  type PlantState,
  type RenderOptions,
  type SpeciesDef,
} from '../core';

export function drawPlant(
  ctx: CanvasRenderingContext2D,
  plant: PlantState,
  species: SpeciesDef,
  options: RenderOptions,
): void {
  void [ctx, plant, species, options];
  notImplemented('render.drawPlant');
}

/** The node whose stem segment is under canvas point (x, y), for pruning. */
export function nodeAt(
  plant: PlantState,
  species: SpeciesDef,
  options: RenderOptions,
  x: number,
  y: number,
): NodeId | null {
  void [plant, species, options, x, y];
  return notImplemented('render.nodeAt');
}

/** A still PNG of the plant, for snapshot sharing. */
export function renderToPNG(
  plant: PlantState,
  species: SpeciesDef,
  size: { width: number; height: number },
): Promise<Blob> {
  void [plant, species, size];
  return notImplemented('render.renderToPNG');
}
