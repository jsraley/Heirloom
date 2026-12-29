/**
 * Colours and other looks derived from genes and condition. This is how the
 * player reads the plant's needs: there are no meters.
 */
import {
  clamp,
  clamp01,
  lerp,
  mapRange,
  type Leaf,
  type PlantState,
  type SpeciesDef,
} from '../core';

export interface Hsl {
  h: number;
  /** 0..1 */
  s: number;
  /** 0..1 */
  l: number;
}

export const css = ({ h, s, l }: Hsl): string =>
  `hsl(${h.toFixed(0)}, ${(clamp01(s) * 100).toFixed(0)}%, ${(clamp01(l) * 100).toFixed(0)}%)`;

export const mixHsl = (a: Hsl, b: Hsl, t: number): Hsl => ({
  h: lerp(a.h, b.h, clamp01(t)),
  s: lerp(a.s, b.s, clamp01(t)),
  l: lerp(a.l, b.l, clamp01(t)),
});

export const shade = (c: Hsl, by: number): Hsl => ({ ...c, l: clamp01(c.l + by) });

const YELLOW: Hsl = { h: 50, s: 0.8, l: 0.56 };
/** Pale, washed-out growth from too little light. */
const ETIOLATED: Hsl = { h: 76, s: 0.38, l: 0.66 };
/** Faded, papery green-brown of a plant that has stopped to wait. */
const DORMANT: Hsl = { h: 52, s: 0.16, l: 0.46 };
const DAMAGED: Hsl = { h: 38, s: 0.4, l: 0.38 };

export function baseLeafColor(plant: PlantState, species: SpeciesDef): Hsl {
  const { genes } = plant;
  return {
    h: mapRange(species.genes.leafHue, genes.leafHue),
    s: mapRange(species.genes.leafSaturation, genes.leafSaturation),
    l: mapRange(species.genes.leafLightness, genes.leafLightness),
  };
}

/** Applies the whole-plant condition to any green part. */
export function stressTint(color: Hsl, plant: PlantState): Hsl {
  const { stress, dormant } = plant.condition;
  let c = mixHsl(color, ETIOLATED, stress.lowLight * 0.75);
  // Thirsty leaves turn dull and grey-green.
  c = { h: c.h - stress.drought * 8, s: c.s * (1 - stress.drought * 0.4), l: c.l };
  // Waterlogged plants go a sickly olive.
  c = { ...c, h: c.h - stress.overwater * 16 };
  // Harsh light bleaches.
  c = shade(c, stress.highLight * 0.12);
  return dormant ? mixHsl(c, DORMANT, 0.65) : c;
}

export function leafColor(color: Hsl, plant: PlantState, leaf: Leaf): Hsl {
  let c = stressTint(color, plant);
  c = mixHsl(c, YELLOW, leaf.yellowing);
  return mixHsl(c, DAMAGED, (1 - leaf.health) * 0.55);
}

export function variegationColor(base: Hsl, plant: PlantState, leaf: Leaf): Hsl {
  const cream = { h: base.h - 28, s: 0.55, l: 0.83 };
  return leafColor(cream, plant, leaf);
}

export function stemColor(plant: PlantState, species: SpeciesDef): Hsl {
  const base = baseLeafColor(plant, species);
  return stressTint({ h: base.h - 12, s: base.s * 0.8, l: base.l + 0.04 }, plant);
}

export const SCORCH_COLOR: Hsl = { h: 27, s: 0.6, l: 0.3 };
export const SCORCH_HALO: Hsl = { h: 42, s: 0.7, l: 0.55 };
export const SPOT_COLOR: Hsl = { h: 30, s: 0.45, l: 0.26 };

export function flowerColors(plant: PlantState): { petal: Hsl; heart: Hsl } {
  // Cream, blush, coral or lilac, fixed per plant.
  const hues = [45, 345, 14, 280];
  const h = hues[plant.genes.seed % hues.length] as number;
  const petal = { h, s: 0.7, l: 0.82 };
  const heart = { h: 44, s: 0.85, l: 0.55 };
  return plant.condition.dormant
    ? { petal: mixHsl(petal, DORMANT, 0.5), heart: mixHsl(heart, DORMANT, 0.5) }
    : { petal, heart };
}

export interface SoilLook {
  color: Hsl;
  /** 0..1: pale cracks in bone-dry soil. */
  cracks: number;
  /** 0..1: standing water on the soil and in the saucer. */
  puddle: number;
}

export function soilLook(moisture: number): SoilLook {
  const m = clamp01(moisture);
  return {
    color: { h: lerp(32, 22, m), s: lerp(0.3, 0.38, m), l: lerp(0.56, 0.16, m) },
    cracks: clamp01((0.22 - m) / 0.2),
    puddle: clamp01((m - 0.8) / 0.18),
  };
}

/** How much root shows: nothing until the pot is full. */
export const visibleRoots = (rootFullness: number): number =>
  rootFullness < 1 ? 0 : clamp(0.4 + (rootFullness - 1) * 2, 0, 1);

/** Leaf width factor: limp and dormant leaves fold up. */
export function leafFold(plant: PlantState): number {
  const { turgor, dormant } = plant.condition;
  return (1 - (1 - clamp01(turgor)) * 0.4) * (dormant ? 0.8 : 1);
}
