import type { Range } from './types';

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const clamp01 = (value: number): number => clamp(value, 0, 1);

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Map a normalised gene (0..1) onto a species range. */
export const mapRange = (range: Range, t: number): number => lerp(range.min, range.max, t);

/** How far `value` sits outside `range`, 0 when inside. */
export const outside = (range: Range, value: number): number =>
  value < range.min ? range.min - value : value > range.max ? value - range.max : 0;
