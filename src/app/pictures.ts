/** PNG pictures of a plant or of the whole windowsill, and saving them to a file. */
import type { PlantState, SaveFile, SpeciesDef } from '../core';
import { drawPlant, renderToPNG } from '../render';
import { layoutPlant, plantBounds } from '../render/geometry';
import { fitOptions, PNG_BACKGROUND } from '../render/png';
import { getSpecies } from '../species';
import { padBounds } from './fit';

export const PLANT_PICTURE = { width: 1200, height: 1400 };
/** One pot's share of the windowsill picture. */
export const SILL_CELL = { width: 500, height: 800 };

/** The plants on the sill, left to right. */
export const sillPlants = (save: SaveFile): PlantState[] =>
  save.windowsill.slots.flatMap((slot) => save.plants.filter((p) => p.id === slot.plantId));

/** A file name from a plant's name, safe on any system. */
export function pictureName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  return `heirloom-${slug || 'plant'}.png`;
}

export function plantPicture(plant: PlantState): Promise<Blob> {
  const species = getSpecies(plant.speciesId);
  if (!species) return Promise.reject(new Error(`Unknown species ${plant.speciesId}`));
  return renderToPNG(plant, species, PLANT_PICTURE);
}

/** Every plant side by side at one scale, so their sizes compare truly. */
export function sillPicture(plants: PlantState[]): Promise<Blob> {
  const drawable = plants.flatMap((plant) => {
    const species: SpeciesDef | undefined = getSpecies(plant.speciesId);
    if (!species) return [];
    const bounds = padBounds(plantBounds(plant, layoutPlant(plant, species, 0)));
    return [{ plant, species, options: fitOptions(bounds, plant.pot.facing, SILL_CELL) }];
  });
  if (drawable.length === 0) return Promise.reject(new Error('No plants to draw'));
  const canvas = document.createElement('canvas');
  canvas.width = SILL_CELL.width * drawable.length;
  canvas.height = SILL_CELL.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.reject(new Error('No 2D canvas context'));
  ctx.fillStyle = PNG_BACKGROUND;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const scale = Math.min(...drawable.map((d) => d.options.scale));
  // Pots stand on one line, as low as the lowest any plant needs.
  const originY = Math.max(...drawable.map((d) => d.options.originY));
  drawable.forEach(({ plant, species, options }, i) => {
    // Keep each plant centred in its cell at the shared scale.
    const offset = (options.originX - SILL_CELL.width / 2) * (scale / options.scale);
    drawPlant(ctx, plant, species, {
      ...options,
      scale,
      originX: SILL_CELL.width * (i + 0.5) + offset,
      originY,
    });
  });
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('PNG encoding failed'))),
      'image/png',
    );
  });
}

export function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  // Some browsers read the file after click() returns.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
