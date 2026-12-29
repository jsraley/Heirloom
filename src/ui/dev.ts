/**
 * Preview of the UI with fixture plants: /src/ui/dev.html under `npm run dev`.
 * This file stands in for src/app: it logs every binding and fakes just enough
 * state changes to click through the screens.
 *
 * Query options: ?plant=<fixture id>, ?cutting, ?nodev
 */
import { FORMAT_VERSION, type CuttingPayload, type SaveFile } from '../core';
import { allFixtures } from '../core/fixtures';
import { mountUI, registerPWA, type UIBindings, type ViewState } from './index';

const plants = [
  allFixtures.healthy,
  allFixtures.flowering,
  allFixtures.thirsty,
  allFixtures.largest,
].map((p) => structuredClone(p));

const save: SaveFile = {
  formatVersion: FORMAT_VERSION,
  player: { id: 'fixturePlayer', displayName: 'Sam' },
  windowsill: {
    slots: [0.25, 0.4, 0.55, 0.7, 0.85].map((light, i) => ({
      light,
      lightSide: 1,
      unlocked: i < 4,
      plantId: [plants[0]?.id, plants[1]?.id, plants[2]?.id][i] ?? null,
    })),
  },
  plants,
  lastSimulatedAt: Date.UTC(2026, 11, 20),
  createdAt: Date.UTC(2026, 11, 1),
};

const sampleCutting: CuttingPayload = {
  formatVersion: FORMAT_VERSION,
  speciesId: allFixtures.healthy.speciesId,
  genes: allFixtures.healthy.genes,
  lineage: [{ plantId: 'fxFriend0001', plantName: 'Pothos', growerId: 'p9', growerName: 'Sam R' }],
  generation: 1,
};

const query = new URLSearchParams(location.search);
let state: ViewState = {
  save,
  selectedPlantId: query.get('plant'),
  pendingCutting: query.has('cutting') ? sampleCutting : null,
  dev: !query.has('nodev'),
};

let canvas: HTMLCanvasElement | null = null;

const log = (name: string, ...args: unknown[]) => {
  console.log(name, ...args);
  ui?.toast(`${name}(${args.map((a) => JSON.stringify(a)).join(', ')})`);
};

const set = (change: Partial<ViewState>) => {
  state = { ...state, ...change };
  ui?.update(state);
};

const bindings: UIBindings = {
  onPlantAction: (id, action) => log('onPlantAction', id, action),
  onWindowsillAction: (action) => {
    log('onWindowsillAction', action);
    const next = structuredClone(state.save);
    for (const slot of next.windowsill.slots) {
      if (slot.plantId === action.plantId) slot.plantId = null;
    }
    const target = next.windowsill.slots[action.toSlot];
    if (target) target.plantId = action.plantId;
    set({ save: next });
  },
  onSelectPlant: (selectedPlantId) => {
    log('onSelectPlant', selectedPlantId);
    set({ selectedPlantId });
  },
  onAcceptCutting: (slotIndex, name) => {
    set({ pendingCutting: null });
    log('onAcceptCutting', slotIndex, name);
  },
  onDeclineCutting: () => {
    set({ pendingCutting: null });
    log('onDeclineCutting');
  },
  onShareCutting: (id) => log('onShareCutting', id),
  onShareShowcase: (id) => log('onShareShowcase', id),
  onExportPNG: (id) => log('onExportPNG', id),
  onCanvasReady: (element) => {
    canvas = element;
  },
  onCanvasClick: (x, y) => log('onCanvasClick', Math.round(x), Math.round(y)),
  dev: {
    setTimeMultiplier: (m) => log('dev.setTimeMultiplier', m),
    skipHours: (h) => log('dev.skipHours', h),
    resetSave: () => log('dev.resetSave'),
  },
};

const root = document.querySelector<HTMLElement>('#app');
if (!root) throw new Error('Missing #app');
registerPWA();
const ui = mountUI(root, bindings);
ui.update(state);

/** Stands in for the renderer until integration: a pot and the selected plant's name. */
function drawPlaceholder(): void {
  const ctx = canvas?.getContext('2d');
  if (canvas && ctx) {
    const { width: w, height: h } = canvas;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#c9785a';
    ctx.fillRect(w * 0.38, h * 0.72, w * 0.24, h * 0.18);
    ctx.fillStyle = '#52604f';
    ctx.textAlign = 'center';
    ctx.font = `${Math.round(w / 22)}px system-ui, sans-serif`;
    const name = state.save.plants.find((p) => p.id === state.selectedPlantId)?.name ?? '';
    ctx.fillText(`${name} will be drawn here`, w / 2, h * 0.45);
  }
  requestAnimationFrame(drawPlaceholder);
}
drawPlaceholder();
