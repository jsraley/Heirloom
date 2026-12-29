/**
 * What the player has already been told, so each moment happens once. Kept next
 * to the save under its own key, because SaveFile has no field for it.
 */
import type { KeyValueStorage, PlantId, PlayerId } from '../core';

export const MOMENTS_KEY = 'heirloom:moments';

export interface MomentRecord {
  /** Ignored if it belongs to an earlier game (the save was reset). */
  player: PlayerId;
  /** The bloom count celebrated so far, per plant. */
  blooms: Record<PlantId, number>;
  /** Plants whose rare trait has been revealed. */
  revealed: PlantId[];
  /** Unlocked slots that have been announced. */
  slots: number[];
}

export const emptyRecord = (player: PlayerId): MomentRecord => ({
  player,
  blooms: {},
  revealed: [],
  slots: [],
});

/** Everything in either record. */
function merge(a: MomentRecord, b: MomentRecord): MomentRecord {
  const blooms = { ...a.blooms };
  for (const [id, count] of Object.entries(b.blooms)) {
    blooms[id] = Math.max(blooms[id] ?? 0, count);
  }
  return {
    player: a.player,
    blooms,
    revealed: [...new Set([...a.revealed, ...b.revealed])],
    slots: [...new Set([...a.slots, ...b.slots])],
  };
}

function read(storage: KeyValueStorage, player: PlayerId): MomentRecord {
  try {
    const raw = JSON.parse(storage.getItem(MOMENTS_KEY) ?? 'null') as Partial<MomentRecord> | null;
    if (raw?.player !== player) return emptyRecord(player);
    return {
      player,
      blooms: typeof raw.blooms === 'object' && raw.blooms !== null ? raw.blooms : {},
      revealed: Array.isArray(raw.revealed) ? raw.revealed : [],
      slots: Array.isArray(raw.slots) ? raw.slots : [],
    };
  } catch {
    return emptyRecord(player);
  }
}

function stored(storage: KeyValueStorage, player: PlayerId): boolean {
  try {
    const raw = JSON.parse(storage.getItem(MOMENTS_KEY) ?? 'null') as { player?: unknown } | null;
    return raw?.player === player;
  } catch {
    return false;
  }
}

/** Remembers in storage, and in memory in case storage refuses. */
export function createMomentMemory(storage: KeyValueStorage) {
  let memory: MomentRecord | null = null;
  return {
    /** Whether anything has been remembered for this player yet. */
    has(player: PlayerId): boolean {
      return memory?.player === player || stored(storage, player);
    },
    /** Read afresh each time, so another tab's celebrations are not repeated. */
    read(player: PlayerId): MomentRecord {
      const stored = read(storage, player);
      return memory?.player === player ? merge(stored, memory) : stored;
    },
    write(record: MomentRecord): void {
      memory = record;
      try {
        storage.setItem(MOMENTS_KEY, JSON.stringify(record));
      } catch {
        // The game already says when storage fails; memory covers this session.
      }
    },
  };
}
