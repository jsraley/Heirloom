/**
 * Share codec. Task 1D (#17).
 * Packs payloads into URL-fragment text: `#c=` for a cutting, `#v=` for a view.
 * Every payload carries a format version and a checksum.
 *
 * Wire layout, then base64url without padding:
 *
 *   byte 0       wire version (WIRE_VERSION)
 *   byte 1       kind: 0x63 'c' cutting, 0x76 'v' showcase
 *   bytes 2..-5  range-coded body (layout in schema.ts)
 *   last 4       CRC32 of everything before it, big-endian
 *
 * Later wire versions must keep byte 0 and the trailing CRC32, so this code
 * can tell a newer link from a damaged one.
 *
 * Precision: ids, parents, bud states, counts, strings and the gene seed are
 * exact. Continuous values are rounded to the steps in SCALE (schema.ts).
 *
 * Decoding checks the payload's shape, not whether the species exists:
 * 'unknown-species' is for the caller, which has the species registry.
 */
import {
  FORMAT_VERSION,
  validateGenes,
  validatePlant,
  type CuttingPayload,
  type DecodeError,
  type DecodeResult,
  type ShareLink,
  type ShowcasePayload,
} from '../core';
import { crc32, fromBase64Url, toBase64Url } from './bytes';
import { Decoder, Encoder, type Coder } from './coder';
import { cuttingLayout, showcaseLayout } from './schema';

/** Version of the byte layout. Separate from FORMAT_VERSION, the version of the data. */
const WIRE_VERSION = 1;
const KIND = { cutting: 0x63, showcase: 0x76 } as const;
/** Far above any real link; stops a hostile one from costing much time. */
const MAX_TEXT = 32_768;

type Layout<T> = (c: Coder, payload: T | undefined) => T;

function encode<T>(kind: number, layout: Layout<T>, payload: T): string {
  const coder = new Encoder();
  layout(coder, payload);
  const body = coder.finish();
  const bytes = new Uint8Array(body.length + 6);
  bytes.set([WIRE_VERSION, kind]);
  bytes.set(body, 2);
  new DataView(bytes.buffer).setUint32(body.length + 2, crc32(bytes.subarray(0, -4)));
  const text = toBase64Url(bytes);
  if (text.length > MAX_TEXT) throw new RangeError('share: payload too large for a link');
  return text;
}

function decode<T>(
  kind: number,
  layout: Layout<T>,
  text: string,
  check: (value: T) => DecodeError | null,
): DecodeResult<T> {
  const fail = (error: DecodeError): DecodeResult<T> => ({ ok: false, error });
  try {
    if (text.length > MAX_TEXT) return fail('malformed');
    const bytes = fromBase64Url(text);
    if (!bytes || bytes.length < 6) return fail('malformed');
    const stored = new DataView(bytes.buffer).getUint32(bytes.length - 4);
    if (stored !== crc32(bytes.subarray(0, -4))) return fail('corrupt');
    if (bytes[0] !== WIRE_VERSION) return fail('unsupported-version');
    if (bytes[1] !== kind) return fail('malformed');
    const value = layout(new Decoder(bytes.subarray(2, -4)), undefined);
    const error = check(value);
    return error ? fail(error) : { ok: true, value };
  } catch {
    return fail('malformed');
  }
}

export function encodeCutting(payload: CuttingPayload): string {
  return encode(KIND.cutting, cuttingLayout, payload);
}

export function decodeCutting(text: string): DecodeResult<CuttingPayload> {
  return decode(KIND.cutting, cuttingLayout, text, (p) => {
    if (p.formatVersion > FORMAT_VERSION) return 'unsupported-version';
    return validateGenes(p.genes).length > 0 ? 'malformed' : null;
  });
}

export function encodeShowcase(payload: ShowcasePayload): string {
  return encode(KIND.showcase, showcaseLayout, payload);
}

export function decodeShowcase(text: string): DecodeResult<ShowcasePayload> {
  return decode(KIND.showcase, showcaseLayout, text, (p) => {
    if (Math.max(p.formatVersion, p.plant.formatVersion) > FORMAT_VERSION) {
      return 'unsupported-version';
    }
    return validatePlant(p.plant).length > 0 ? 'malformed' : null;
  });
}

/** Build the full link for a payload, given the page's base URL. */
export function buildShareUrl(
  baseUrl: string,
  link:
    { kind: 'cutting'; payload: CuttingPayload } | { kind: 'showcase'; payload: ShowcasePayload },
): string {
  const base = baseUrl.split('#', 1)[0] ?? '';
  return link.kind === 'cutting'
    ? `${base}#c=${encodeCutting(link.payload)}`
    : `${base}#v=${encodeShowcase(link.payload)}`;
}

/** Read a URL fragment (location.hash). null when it holds no share link. */
export function parseShareHash(hash: string): ShareLink | null {
  const match = /^#?([cv])=([\s\S]*)$/.exec(hash);
  if (!match) return null;
  const text = match[2] ?? '';
  return match[1] === 'c'
    ? { kind: 'cutting', result: decodeCutting(text) }
    : { kind: 'showcase', result: decodeShowcase(text) };
}
