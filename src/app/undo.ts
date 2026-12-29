/** Undo for the care actions that are hard to take back. */
import type { PlantId, PlantState } from '../core';

/** The actions that can be undone, with what the toast says after each. */
export const UNDOABLE = {
  repot: 'Repotted.',
  prune: 'Pruned.',
} as const;

export interface Undo {
  plantId: PlantId;
  /** The plant just before the action. */
  before: PlantState;
  /** Game time `before` was simulated to. */
  at: number;
}
