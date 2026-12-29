/**
 * App shell, UI and PWA. Task 1F (#19).
 * The UI shows state and reports what the player did; src/app decides what happens.
 */
import {
  type CuttingPayload,
  type PlantAction,
  type PlantId,
  type SaveFile,
  type WindowsillAction,
} from '../core';
import type { FriendView } from './friendView';
import { createUI } from './mount';

export type { FriendView } from './friendView';
export { createAnnouncer, type Announcer } from './announce';
export { registerPWA, type RegisterPWAOptions } from './pwa';

/** Everything the UI needs to draw a frame. */
export interface ViewState {
  save: SaveFile;
  selectedPlantId: PlantId | null;
  /** A cutting from a link, waiting for the player to accept or decline. */
  pendingCutting: CuttingPayload | null;
  /** Show dev controls (time speed, skip, reset). */
  dev: boolean;
}

/** Callbacks the UI calls when the player does something. */
export interface UIBindings {
  onPlantAction(plantId: PlantId, action: PlantAction): void;
  onWindowsillAction(action: WindowsillAction): void;
  onSelectPlant(plantId: PlantId | null): void;
  onAcceptCutting(slotIndex: number, name: string): void;
  onDeclineCutting(): void;
  onShareCutting(plantId: PlantId): void;
  onShareShowcase(plantId: PlantId): void;
  onExportPNG(plantId: PlantId | null): void;
  /** Canvas where src/app draws the selected plant or the sill. */
  onCanvasReady(canvas: HTMLCanvasElement): void;
  /** Click on the plant canvas, in canvas pixels; used for pruning. */
  onCanvasClick(x: number, y: number): void;
  dev: {
    setTimeMultiplier(multiplier: number): void;
    skipHours(hours: number): void;
    resetSave(): void;
  };
}

export interface ToastAction {
  label: string;
  run(): void;
}

export interface UIHandle {
  update(state: ViewState): void;
  /**
   * A short, non-blocking message ("Link copied"). With `action`, it carries a
   * button (such as Undo) and stays a little longer. A new toast replaces it.
   */
  toast(message: string, action?: ToastAction): void;
  /** Ask for the player's display name. Cancelling calls nothing. */
  askName(current: string, maxLength: number, onSubmit: (name: string) => void): void;
  /** Show a link for the player to copy by hand. */
  showLink(url: string): void;
  /** A picture is ready: offer a button to share it, and one to save it. */
  offerPicture(onShare: () => void, onSave: () => void): void;
  /**
   * Show a friend's plant in place of the game, or go back with null. Returns
   * the canvas to draw it on.
   */
  showFriend(view: FriendView | null): HTMLCanvasElement | null;
  destroy(): void;
}

export function mountUI(root: HTMLElement, bindings: UIBindings): UIHandle {
  return createUI(root, bindings);
}
