import { describe, expect, it } from 'vitest';
import { rng } from '../core';
import { crc32, fromBase64Url, toBase64Url } from './bytes';

describe('base64url', () => {
  it('matches known encodings', () => {
    expect(toBase64Url(new TextEncoder().encode('hello?>'))).toBe('aGVsbG8_Pg');
    expect(toBase64Url(Uint8Array.of(0xfb, 0xff))).toBe('-_8');
  });

  it('round-trips every length', () => {
    const r = rng(1);
    for (let length = 0; length < 70; length++) {
      const bytes = Uint8Array.from({ length }, () => r.int(0, 255));
      const text = toBase64Url(bytes);
      expect(text).toMatch(/^[A-Za-z0-9_-]*$/);
      expect(fromBase64Url(text)).toEqual(bytes);
    }
  });

  it.each(['A', 'AB+/', 'AAA=', 'AA A', 'AAé', 'AB'])('rejects %j', (text) => {
    expect(fromBase64Url(text)).toBeNull();
  });
});

describe('crc32', () => {
  it('matches the standard check value', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });
});
