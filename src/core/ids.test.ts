import { describe, expect, it } from 'vitest';
import { newId } from './ids';
import { rng } from './rng';

describe('newId', () => {
  it('is URL-safe and the requested length', () => {
    const id = newId(12);
    expect(id).toMatch(/^[A-Za-z0-9_-]{12}$/);
  });

  it('is deterministic with an Rng', () => {
    expect(newId(10, rng(4))).toEqual(newId(10, rng(4)));
  });
});
