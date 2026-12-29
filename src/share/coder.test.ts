import { describe, expect, it } from 'vitest';
import { rng } from '../core';
import { Decoder, Encoder, Model, type Coder } from './coder';

/** A long mixed stream of every kind of value, to exercise carries and renormalising. */
function script(c: Coder, seed: number): number[] {
  const r = rng(seed);
  const models = [new Model(), new Model(), new Model(), new Model()] as const;
  const out: number[] = [];
  for (let i = 0; i < 3000; i++) {
    // The generator is called identically when decoding; the decoder ignores the values.
    const skewed = r.chance(0.97) ? 1 : 0;
    out.push(c.bit(models[0], 0, skewed));
    out.push(c.raw(32, r.int(0, 0xffffffff)));
    out.push(c.tree(models[1], 8, r.int(0, 255)));
    out.push(c.uint(models[2], r.int(0, 2 ** r.int(0, 30))));
    out.push(c.int(models[3], r.int(-1000, 1000)));
  }
  return out;
}

describe('range coder', () => {
  it.each([1, 2, 3, 4, 5])('decodes exactly what was encoded (seed %i)', (seed) => {
    const encoder = new Encoder();
    const written = script(encoder, seed);
    expect(script(new Decoder(encoder.finish()), seed)).toEqual(written);
  });

  it('compresses predictable bits', () => {
    const encoder = new Encoder();
    const model = new Model();
    for (let i = 0; i < 8000; i++) encoder.bit(model, 0, 0);
    expect(encoder.finish().length).toBeLessThan(60);
  });
});
