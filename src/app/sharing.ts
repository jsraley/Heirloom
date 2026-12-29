/**
 * Sharing flows: placeholders for Task 2B (#21). The game calls these from the
 * UI; 2B replaces the bodies (and reads any #c= or #v= link at start-up,
 * showing a cutting through `setPendingCutting`).
 */
import type { Clock, CuttingPayload, PlantId, SaveFile } from '../core';

export interface SharingContext {
  clock: Clock;
  getSave(): SaveFile;
  /** Replace the save: it is written to storage and the UI is redrawn. */
  commit(save: SaveFile): void;
  toast(message: string): void;
  setPendingCutting(cutting: CuttingPayload | null): void;
}

export interface Sharing {
  shareCutting(plantId: PlantId): void;
  shareShowcase(plantId: PlantId): void;
  /** null means the whole windowsill. */
  exportPNG(plantId: PlantId | null): void;
  acceptCutting(slotIndex: number, name: string): void;
  declineCutting(): void;
}

export function createSharing(context: SharingContext): Sharing {
  return {
    shareCutting: () => context.toast('Sharing cuttings is coming soon.'),
    shareShowcase: () => context.toast('Sharing views is coming soon.'),
    exportPNG: () => context.toast('Pictures are coming soon.'),
    acceptCutting: () => {
      context.setPendingCutting(null);
      context.toast('Planting cuttings is coming soon.');
    },
    declineCutting: () => context.setPendingCutting(null),
  };
}
