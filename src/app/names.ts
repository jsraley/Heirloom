/**
 * Names that travel in links. Pure. A name from a link is untrusted text: it is
 * cleaned and cut short here, and only ever shown with textContent.
 */
import type { LineageEntry, Player, PlayerId } from '../core';

export const DEFAULT_PLAYER_NAME = 'Gardener';
export const MAX_PLAYER_NAME_LENGTH = 24;
/** Matches the longest name the cutting dialog lets a player type. */
export const MAX_PLANT_NAME_LENGTH = 40;

/** Controls, invisible characters, text-direction overrides and lone surrogates. */
const UNWANTED = /[\p{Cc}\p{Cs}\u200B\u200E\u200F\u2028-\u202E\u2060-\u2069\uFEFF]/gu;

/** One line of plain text, at most `max` characters. May be empty. */
export function cleanName(text: string, max: number): string {
  const line = text.replace(/\s+/g, ' ').replace(UNWANTED, '').trim();
  // By code point, so an emoji is never cut in half.
  return [...line].slice(0, max).join('').trim();
}

export const cleanPlayerName = (text: string): string =>
  cleanName(text, MAX_PLAYER_NAME_LENGTH) || DEFAULT_PLAYER_NAME;

export const cleanPlantName = (text: string): string =>
  cleanName(text, MAX_PLANT_NAME_LENGTH) || 'Plant';

export const cleanLineage = (lineage: readonly LineageEntry[]): LineageEntry[] =>
  lineage.map((entry) => ({
    ...entry,
    plantName: cleanPlantName(entry.plantName),
    // Empty stays empty: the UI then says "a friend's".
    growerName: cleanName(entry.growerName, MAX_PLAYER_NAME_LENGTH),
  }));

/** The player's current name, on everything they grew (it may have been set since). */
export const nameFor = (player: Player, growerId: PlayerId, growerName: string): string =>
  growerId === player.id ? player.displayName : growerName;
