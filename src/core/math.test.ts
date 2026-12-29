import { describe, expect, it } from 'vitest';
import { clamp01, mapRange, outside } from './math';

describe('math', () => {
  it('maps genes onto ranges', () => {
    expect(mapRange({ min: 2, max: 6 }, 0)).toBe(2);
    expect(mapRange({ min: 2, max: 6 }, 0.5)).toBe(4);
    expect(mapRange({ min: 2, max: 6 }, 1)).toBe(6);
  });

  it('measures distance outside a range', () => {
    const r = { min: 0.3, max: 0.7 };
    expect(outside(r, 0.5)).toBe(0);
    expect(outside(r, 0.1)).toBeCloseTo(0.2);
    expect(outside(r, 0.9)).toBeCloseTo(0.2);
  });

  it('clamps', () => {
    expect(clamp01(-1)).toBe(0);
    expect(clamp01(2)).toBe(1);
  });
});
