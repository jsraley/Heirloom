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
import { createUI } from './mount';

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

export interface UIHandle {
  update(state: ViewState): void;
  /** A short, non-blocking message ("Link copied"). */
  toast(message: string): void;
  destroy(): void;
}

export function mountUI(root: HTMLElement, bindings: UIBindings): UIHandle {
  return createUI(root, bindings);
}
