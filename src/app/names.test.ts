import { describe, expect, it } from 'vitest';
import { cleanName, cleanPlantName, cleanPlayerName, nameFor } from './names';

describe('names', () => {
  it('makes one plain line, without invisible or direction-changing characters', () => {
    expect(cleanName(' a\n\tb\u0000\u202Ec\u200B ', 40)).toBe('a bc');
  });

  it('cuts by character, never through an emoji', () => {
    expect(cleanName('🌱🌿🍃', 2)).toBe('🌱🌿');
  });

  it('falls back when nothing is left', () => {
    expect(cleanPlayerName(' \u200B ')).toBe('Gardener');
    expect(cleanPlantName('')).toBe('Plant');
  });

  it("uses the player's current name only for what they grew", () => {
    const player = { id: 'me', displayName: 'Robin' };
    expect(nameFor(player, 'me', 'Gardener')).toBe('Robin');
    expect(nameFor(player, 'them', 'Gardener')).toBe('Gardener');
  });
});
