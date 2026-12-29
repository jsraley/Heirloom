// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountUI, registerPWA, type UIBindings, type UIHandle, type ViewState } from './index';
import { ACTION_TOAST_MS, TOAST_MS } from './mount';
import { testCutting, testSave } from './testSave';

function fakeBindings() {
  return {
    onPlantAction: vi.fn(),
    onWindowsillAction: vi.fn(),
    onSelectPlant: vi.fn(),
    onAcceptCutting: vi.fn(),
    onDeclineCutting: vi.fn(),
    onShareCutting: vi.fn(),
    onShareShowcase: vi.fn(),
    onExportPNG: vi.fn(),
    onCanvasReady: vi.fn(),
    onCanvasClick: vi.fn(),
    dev: { setTimeMultiplier: vi.fn(), skipHours: vi.fn(), resetSave: vi.fn() },
  } satisfies UIBindings;
}

let root: HTMLElement;
let ui: UIHandle;
let b: ReturnType<typeof fakeBindings>;

const state = (change: Partial<ViewState> = {}): ViewState => ({
  save: testSave(),
  selectedPlantId: null,
  pendingCutting: null,
  dev: false,
  ...change,
});
const selected = (change: Partial<ViewState> = {}) =>
  state({ selectedPlantId: 'fxHealthy001', ...change });

const $ = <T extends Element = HTMLElement>(selector: string): T => {
  const found = root.querySelector<T>(selector);
  if (!found) throw new Error(`Nothing matches ${selector}`);
  return found;
};
const click = (selector: string) => $<HTMLElement>(selector).click();
const press = (target: Element, key: string) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
const dialog = () => root.querySelector('[role="dialog"]');

beforeEach(() => {
  document.body.innerHTML = '<div id="app"></div>';
  root = document.querySelector<HTMLElement>('#app')!;
  b = fakeBindings();
  ui = mountUI(root, b);
});

afterEach(() => {
  ui.destroy();
  vi.useRealTimers();
});

describe('windowsill', () => {
  it('renders each slot, with buttons only for plants', () => {
    ui.update(state());
    expect(root.querySelectorAll('.hl-slot')).toHaveLength(4);
    const plants = [...root.querySelectorAll('[data-plant]')];
    expect(plants.map((p) => p.getAttribute('aria-label'))).toEqual([
      'Fern Gully, spot 1, shady',
      'Bloom, spot 2, shady',
    ]);
    expect(root.textContent).toContain('Spot 3, empty, soft light');
    expect(root.textContent).toContain('Spot 4, locked');
  });

  it('selects a plant and exports the whole sill', () => {
    ui.update(state());
    click('[data-plant="fxFlowering1"]');
    expect(b.onSelectPlant).toHaveBeenCalledWith('fxFlowering1');
    click('[data-action="sill-png"]');
    expect(b.onExportPNG).toHaveBeenCalledWith(null);
  });

  it('keeps the same button, and its focus, across updates', () => {
    ui.update(state());
    const button = $('[data-plant="fxHealthy001"]');
    button.focus();
    ui.update(state());
    expect($('[data-plant="fxHealthy001"]')).toBe(button);
    expect(document.activeElement).toBe(button);
  });

  it('never renders player names as HTML', () => {
    const next = state();
    next.save.plants[0]!.name = '<img src=x onerror=alert(1)>';
    ui.update(next);
    expect(root.querySelector('img')).toBeNull();
  });
});

describe('close-up', () => {
  it('hands over the canvas once', () => {
    ui.update(selected());
    ui.update(selected());
    expect(b.onCanvasReady).toHaveBeenCalledTimes(1);
    expect(b.onCanvasReady.mock.calls[0]?.[0]).toBe($('canvas'));
  });

  it('moves focus to the plant and back to its pot', () => {
    ui.update(state());
    ui.update(selected());
    expect(document.activeElement?.textContent).toBe('Fern Gully');
    ui.update(state());
    expect(document.activeElement).toBe($('[data-plant="fxHealthy001"]'));
  });

  it.each(['water', 'rotate', 'repot'] as const)('reports %s', (type) => {
    ui.update(selected());
    click(`[data-action="${type}"]`);
    expect(b.onPlantAction).toHaveBeenCalledWith('fxHealthy001', { type });
  });

  it('goes back by button or Escape', () => {
    ui.update(selected());
    click('[data-action="back"]');
    press(document.body, 'Escape');
    expect(b.onSelectPlant.mock.calls).toEqual([[null], [null]]);
  });

  it('moves a plant to a picked empty slot', () => {
    ui.update(selected());
    click('[data-action="move"]');
    expect(dialog()?.querySelectorAll('[data-slot]')).toHaveLength(1);
    click('[data-slot="2"]');
    expect(b.onWindowsillAction).toHaveBeenCalledWith({
      type: 'move',
      plantId: 'fxHealthy001',
      toSlot: 2,
    });
    expect(dialog()).toBeNull();
  });

  it('passes canvas taps on only while pruning, in canvas pixels', () => {
    ui.update(selected());
    const canvas = $<HTMLCanvasElement>('canvas');
    canvas.getBoundingClientRect = () =>
      ({ left: 10, top: 20, width: 300, height: 350 }) as DOMRect;
    const tap = () =>
      canvas.dispatchEvent(new MouseEvent('click', { clientX: 160, clientY: 195, bubbles: true }));
    tap();
    expect(b.onCanvasClick).not.toHaveBeenCalled();
    click('[data-action="prune"]');
    tap();
    expect(b.onCanvasClick).toHaveBeenCalledWith(300, 350);
    expect($('[data-action="prune"]').getAttribute('aria-pressed')).toBe('true');
    press(canvas, 'Escape');
    expect($('[data-action="prune"]').getAttribute('aria-pressed')).toBe('false');
    expect(b.onSelectPlant).not.toHaveBeenCalled();
  });

  it('prunes from the keyboard with a cursor', () => {
    ui.update(selected());
    click('[data-action="prune"]');
    const canvas = $<HTMLCanvasElement>('canvas');
    press(canvas, 'Enter');
    expect(b.onCanvasClick).not.toHaveBeenCalled();
    press(canvas, 'ArrowRight');
    press(canvas, 'Enter');
    expect(b.onCanvasClick).toHaveBeenCalledTimes(1);
    const [x, y] = b.onCanvasClick.mock.calls[0]!;
    expect(x).toBeCloseTo(0.52 * 600);
    expect(y).toBeCloseTo(0.5 * 700);
  });

  it('shares and exports the selected plant', () => {
    ui.update(selected());
    click('[data-action="share"]');
    click('[data-share="cutting"]');
    click('[data-share="view"]');
    click('[data-share="png"]');
    expect(b.onShareCutting).toHaveBeenCalledWith('fxHealthy001');
    expect(b.onShareShowcase).toHaveBeenCalledWith('fxHealthy001');
    expect(b.onExportPNG).toHaveBeenCalledWith('fxHealthy001');
  });

  it('shows the family and closes on Escape, returning focus', () => {
    ui.update(state({ selectedPlantId: 'fxFlowering1' }));
    const opener = $('[data-action="ancestry"]');
    expect(opener.textContent).toBe("Grandchild of Lee's Matriarch");
    opener.focus();
    opener.click();
    expect(dialog()?.textContent).toContain("Ana's Old Faithful");
    expect($('.hl-page').hasAttribute('inert')).toBe(true);
    press(document.activeElement!, 'Escape');
    expect(dialog()).toBeNull();
    expect($('.hl-page').hasAttribute('inert')).toBe(false);
    expect(document.activeElement).toBe(opener);
    expect(b.onSelectPlant).not.toHaveBeenCalled();
  });

  it('closes a plant dialog when the selection changes', () => {
    ui.update(selected());
    click('[data-action="share"]');
    ui.update(state({ selectedPlantId: 'fxFlowering1' }));
    expect(dialog()).toBeNull();
  });

  it('shows no meters or need values', () => {
    ui.update(selected());
    expect(root.querySelector('meter, progress')).toBeNull();
    expect($('.hl-closeup').textContent).not.toMatch(/\d/);
  });
});

describe('cutting dialog', () => {
  const nameInput = () => $<HTMLInputElement>('input[name="name"]');
  const submit = () => click('[data-dialog="cutting"] button[type="submit"]');

  it('asks, and accepts with the chosen slot and name', () => {
    ui.update(state({ pendingCutting: testCutting }));
    expect(dialog()?.textContent).toContain("Plant this cutting from Sam's Pothos?");
    expect(nameInput().value).toBe('Pothos');
    nameInput().value = '  Junior ';
    submit();
    expect(b.onAcceptCutting).toHaveBeenCalledWith(2, 'Junior');
  });

  it('keeps what was typed across updates and closes when the state clears', () => {
    ui.update(state({ pendingCutting: testCutting }));
    nameInput().value = 'Junior';
    ui.update(state({ pendingCutting: structuredClone(testCutting) }));
    expect(nameInput().value).toBe('Junior');
    ui.update(state());
    expect(dialog()).toBeNull();
  });

  it('declines only by the button, not Escape', () => {
    ui.update(state({ pendingCutting: testCutting }));
    press(document.activeElement!, 'Escape');
    expect(dialog()).not.toBeNull();
    const decline = [...root.querySelectorAll('button')].find(
      (x) => x.textContent === 'No thank you',
    )!;
    decline.click();
    expect(b.onDeclineCutting).toHaveBeenCalledTimes(1);
  });

  it('keeps focus inside the dialog when the free spots change', () => {
    ui.update(state({ pendingCutting: testCutting }));
    const radio = $<HTMLInputElement>('input[name="spot"]:checked');
    radio.focus();
    const more = state({ pendingCutting: testCutting });
    more.save.windowsill.slots[3]!.unlocked = true;
    more.save.windowsill.slots[3]!.plantId = null;
    ui.update(more);
    expect(root.querySelectorAll('input[name="spot"]').length).toBeGreaterThan(1);
    const focused = document.activeElement as HTMLInputElement;
    expect(focused.name).toBe('spot');
    expect(focused.checked).toBe(true);
    expect(focused.value).toBe(radio.value);
    expect(dialog()?.contains(focused)).toBe(true);
  });

  it('does not steal focus when it was elsewhere in the dialog', () => {
    ui.update(state({ pendingCutting: testCutting }));
    nameInput().focus();
    const more = state({ pendingCutting: testCutting });
    more.save.windowsill.slots[3]!.unlocked = true;
    more.save.windowsill.slots[3]!.plantId = null;
    ui.update(more);
    expect(document.activeElement).toBe(nameInput());
  });

  it('cannot accept without a name or a free pot', () => {
    ui.update(state({ pendingCutting: testCutting }));
    nameInput().value = ' ';
    submit();
    const full = state({ pendingCutting: testCutting });
    full.save.windowsill.slots[2]!.plantId = 'fxHealthy001';
    ui.update(full);
    nameInput().value = 'Junior';
    submit();
    expect(b.onAcceptCutting).not.toHaveBeenCalled();
    expect(dialog()?.textContent).toContain('no room');
  });
});

describe('dev panel, toast, install and destroy', () => {
  it('shows dev controls only in dev mode', () => {
    ui.update(state());
    expect($<HTMLElement>('.hl-dev').hidden).toBe(true);
    ui.update(state({ dev: true }));
    expect($<HTMLElement>('.hl-dev').hidden).toBe(false);
  });

  it('reports dev controls, and asks twice before reset', () => {
    ui.update(state({ dev: true }));
    const speed = $<HTMLSelectElement>('.hl-dev select');
    speed.value = '60';
    speed.dispatchEvent(new Event('change'));
    expect(b.dev.setTimeMultiplier).toHaveBeenCalledWith(60);
    click('[data-skip="6"]');
    expect(b.dev.skipHours).toHaveBeenCalledWith(6);
    click('[data-action="reset"]');
    expect(b.dev.resetSave).not.toHaveBeenCalled();
    click('[data-action="reset"]');
    expect(b.dev.resetSave).toHaveBeenCalledTimes(1);
  });

  it('toasts, then clears', () => {
    vi.useFakeTimers();
    ui.toast('Link copied');
    expect($('.hl-toast').textContent).toBe('Link copied');
    vi.advanceTimersByTime(TOAST_MS);
    expect($('.hl-toast').textContent).toBe('');
  });

  it('toasts with a button, which runs once and clears it', () => {
    vi.useFakeTimers();
    const run = vi.fn();
    ui.toast('Repotted.', { label: 'Undo', run });
    expect($('.hl-toast').textContent).toContain('Repotted.');
    click('[data-action="toast-action"]');
    expect(run).toHaveBeenCalledTimes(1);
    expect($('.hl-toast').textContent).toBe('');
    ui.toast('Pruned.', { label: 'Undo', run });
    vi.advanceTimersByTime(TOAST_MS);
    expect($('.hl-toast').textContent).toContain('Pruned.');
    vi.advanceTimersByTime(ACTION_TOAST_MS - TOAST_MS);
    expect($('.hl-toast').textContent).toBe('');
  });

  it('keeps a toast’s button, and its time, when a plain message comes', () => {
    vi.useFakeTimers();
    ui.toast('Pruned.', { label: 'Undo', run: vi.fn() });
    vi.advanceTimersByTime(TOAST_MS);
    ui.toast('Link copied');
    expect($('.hl-toast').textContent).toContain('Link copied');
    expect(root.querySelector('[data-action="toast-action"]')).not.toBeNull();
    vi.advanceTimersByTime(ACTION_TOAST_MS - TOAST_MS);
    expect($('.hl-toast').textContent).toBe('');
    ui.toast('Link copied');
    expect(root.querySelector('[data-action="toast-action"]')).toBeNull();
  });

  it('offers to install once the browser allows it', () => {
    registerPWA({ serviceWorker: false });
    expect(document.head.querySelector('link[rel="manifest"]')?.getAttribute('href')).toMatch(
      /manifest\.webmanifest$/,
    );
    const install = $<HTMLButtonElement>('[data-action="install"]');
    expect(install.hidden).toBe(true);
    const prompt = vi.fn(() => Promise.resolve());
    window.dispatchEvent(Object.assign(new Event('beforeinstallprompt'), { prompt }));
    expect(install.hidden).toBe(false);
    install.click();
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(install.hidden).toBe(true);
  });

  it('destroy removes the UI and its listeners', () => {
    ui.update(selected());
    ui.destroy();
    expect(root.innerHTML).toBe('');
    press(document.body, 'Escape');
    expect(b.onSelectPlant).not.toHaveBeenCalled();
  });
});
