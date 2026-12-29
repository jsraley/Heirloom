import type { Rng } from './rng';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/**
 * A random URL-safe id. Pass an Rng for deterministic ids (tests, fixtures);
 * otherwise uses crypto.getRandomValues.
 */
export function newId(length = 12, random?: Rng): string {
  let out = '';
  if (random) {
    for (let i = 0; i < length; i++) out += ALPHABET[random.int(0, 63)];
    return out;
  }
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  for (const b of bytes) out += ALPHABET[b & 63];
  return out;
}
