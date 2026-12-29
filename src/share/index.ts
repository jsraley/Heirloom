/**
 * Share codec. Task 1D (#17).
 * Packs payloads into URL-fragment text: `#c=` for a cutting, `#v=` for a view.
 * Every payload carries a format version and a checksum.
 */
import {
  notImplemented,
  type CuttingPayload,
  type DecodeResult,
  type ShareLink,
  type ShowcasePayload,
} from '../core';

export function encodeCutting(payload: CuttingPayload): string {
  void payload;
  return notImplemented('share.encodeCutting');
}

export function decodeCutting(text: string): DecodeResult<CuttingPayload> {
  void text;
  return notImplemented('share.decodeCutting');
}

export function encodeShowcase(payload: ShowcasePayload): string {
  void payload;
  return notImplemented('share.encodeShowcase');
}

export function decodeShowcase(text: string): DecodeResult<ShowcasePayload> {
  void text;
  return notImplemented('share.decodeShowcase');
}

/** Build the full link for a payload, given the page's base URL. */
export function buildShareUrl(
  baseUrl: string,
  link:
    { kind: 'cutting'; payload: CuttingPayload } | { kind: 'showcase'; payload: ShowcasePayload },
): string {
  void [baseUrl, link];
  return notImplemented('share.buildShareUrl');
}

/** Read a URL fragment (location.hash). null when it holds no share link. */
export function parseShareHash(hash: string): ShareLink | null {
  void hash;
  return notImplemented('share.parseShareHash');
}
