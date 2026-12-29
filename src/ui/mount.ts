/** Builds the screens once, then patches them on each update so focus and typing survive. */
import type { PlantState } from '../core';
import { emptyPotArt, lockArt, sprigArt } from './art';
import {
  openAncestryPanel,
  openCuttingDialog,
  openMoveDialog,
  openShareSheet,
  type CuttingDialog,
} from './dialogs';
import { button, el, setAttr, setText } from './dom';
import { createFriendScreen } from './friendView';
import type { ToastAction, UIBindings, UIHandle, ViewState } from './index';
import { createModalHost } from './modal';
import { promptInstall, watchInstall } from './pwa';
import { openLinkDialog, openNameDialog, openPictureDialog } from './shareDialogs';
import { describeAncestry, describeLook } from './text';
import { freeSlots, selectedPlant, sillView, type SlotView } from './viewModel';
import './styles.css';

export const TOAST_MS = 3500;
/** Long enough to notice a mistake and reach for the button. */
export const ACTION_TOAST_MS = 8000;
const TIME_MULTIPLIERS = [1, 10, 60, 600, 3600];
const SKIP_HOURS = [1, 6, 24];
/** How far the keyboard pruning cursor moves per arrow press, as a fraction of the canvas. */
const CURSOR_STEP = 0.02;

export function createUI(root: HTMLElement, bindings: UIBindings): UIHandle {
  let state: ViewState | null = null;
  let plant: PlantState | null = null;
  let pruning = false;
  let cursor = { x: 0.5, y: 0.5 };
  let cutting: { key: string; dialog: CuttingDialog } | null = null;

  // ── Windowsill screen ──────────────────────────────────────────────────────
  const sill = el('ul', { class: 'hl-sill' });
  const installButton = button('Install Heirloom', () => void promptInstall(), {
    'data-action': 'install',
    hidden: true,
  });
  const sillScreen = el(
    'main',
    { class: 'hl-screen hl-home', 'aria-label': 'Windowsill', hidden: true },
    el('h1', {}, 'Heirloom'),
    el('div', { class: 'hl-window' }, sill),
    el(
      'div',
      { class: 'hl-row' },
      button('Picture of the sill', () => bindings.onExportPNG(null), {
        'data-action': 'sill-png',
      }),
      installButton,
    ),
  );

  // ── Close-up screen ────────────────────────────────────────────────────────
  const title = el('h1', { tabindex: '-1' });
  const family = button('', () => openFamily(), {
    class: 'hl-link',
    'data-action': 'ancestry',
  });
  const canvas = el('canvas', {
    class: 'hl-canvas',
    width: '600',
    height: '700',
    role: 'img',
    click: (e: Event) => {
      if (!pruning) return;
      const { clientX, clientY } = e as MouseEvent;
      const box = canvas.getBoundingClientRect();
      if (!box.width || !box.height) return;
      bindings.onCanvasClick(
        ((clientX - box.left) * canvas.width) / box.width,
        ((clientY - box.top) * canvas.height) / box.height,
      );
    },
    keydown: (e: Event) => moveCursor(e as KeyboardEvent),
  });
  const crosshair = el('div', { class: 'hl-crosshair', 'aria-hidden': 'true', hidden: true });
  const stage = el('div', { class: 'hl-stage' }, canvas, crosshair);
  const hint = el('p', { class: 'hl-note hl-hint', role: 'status' });

  const act = (action: 'water' | 'rotate' | 'repot') => () => {
    if (plant) bindings.onPlantAction(plant.id, { type: action });
  };
  const pruneButton = button('Prune', () => setPruning(!pruning), {
    'data-action': 'prune',
    'aria-pressed': 'false',
  });
  const controls = el(
    'div',
    { class: 'hl-controls', role: 'group', 'aria-label': 'Care' },
    button('Water', act('water'), { 'data-action': 'water' }),
    button('Rotate', act('rotate'), { 'data-action': 'rotate' }),
    button('Move', () => openMove(), { 'data-action': 'move' }),
    button('Repot', act('repot'), { 'data-action': 'repot' }),
    pruneButton,
    button('Share', () => openShare(), { 'data-action': 'share' }),
  );
  const plantScreen = el(
    'main',
    { class: 'hl-screen hl-closeup', hidden: true },
    el(
      'header',
      {},
      button('Back to the sill', () => bindings.onSelectPlant(null), {
        class: 'hl-button hl-quiet',
        'data-action': 'back',
      }),
      title,
      family,
    ),
    stage,
    hint,
    controls,
  );

  // ── Dev panel ──────────────────────────────────────────────────────────────
  const speed = el('select', {
    class: 'hl-input',
    change: () => bindings.dev.setTimeMultiplier(Number(speed.value)),
  });
  speed.append(...TIME_MULTIPLIERS.map((m) => el('option', { value: String(m) }, `${m}×`)));
  let resetArmed = false;
  const reset = button(
    'Reset save',
    () => {
      if (resetArmed) bindings.dev.resetSave();
      armReset(!resetArmed);
    },
    { 'data-action': 'reset', blur: () => armReset(false) },
  );
  const devPanel = el(
    'details',
    { class: 'hl-dev', hidden: true },
    el('summary', {}, 'Dev tools'),
    el('label', { class: 'hl-field' }, 'Time speed', speed),
    el(
      'div',
      { class: 'hl-row' },
      ...SKIP_HOURS.map((h) =>
        button(`Skip ${h}h`, () => bindings.dev.skipHours(h), { 'data-skip': String(h) }),
      ),
      reset,
    ),
  );

  // ── Shell ──────────────────────────────────────────────────────────────────
  const page = el('div', { class: 'hl-page' }, sillScreen, plantScreen, devPanel);
  const toastBox = el('div', { class: 'hl-toast', role: 'status', 'aria-live': 'polite' });
  const app = el('div', { class: 'hl-app' }, page);
  const modals = createModalHost(app, page);
  app.append(toastBox);
  root.append(app);

  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  /** The button on the toast showing now, if any. */
  let toastAction: ToastAction | null = null;
  let friend: HTMLElement | null = null;
  const unwatchInstall = watchInstall((available) => {
    installButton.hidden = !available;
  });

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || e.defaultPrevented || modals.current || !plant) return;
    if (pruning) {
      setPruning(false);
      pruneButton.focus();
    } else bindings.onSelectPlant(null);
  };
  document.addEventListener('keydown', onKeyDown);

  // Keep the canvas sharp: its pixel size follows its on-screen size.
  const fitCanvas = () => {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(canvas.clientWidth * ratio);
    const height = Math.round(canvas.clientHeight * ratio);
    // Assigning a size clears the canvas, so only do it on a real change.
    if (width && height && (canvas.width !== width || canvas.height !== height)) {
      canvas.width = width;
      canvas.height = height;
    }
  };
  const resizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fitCanvas);
  resizes?.observe(canvas);

  function armReset(armed: boolean): void {
    resetArmed = armed;
    setText(reset, armed ? 'Tap again to erase everything' : 'Reset save');
  }

  function setPruning(on: boolean): void {
    pruning = on;
    cursor = { x: 0.5, y: 0.5 };
    pruneButton.setAttribute('aria-pressed', String(on));
    setText(pruneButton, on ? 'Done pruning' : 'Prune');
    stage.classList.toggle('hl-pruning', on);
    canvas.setAttribute('role', on ? 'application' : 'img');
    if (on) canvas.setAttribute('tabindex', '0');
    else canvas.removeAttribute('tabindex');
    crosshair.hidden = true;
    setText(hint, on ? 'Tap a stem to snip it. Or use the arrow keys, then Enter.' : '');
    if (plant) labelCanvas(plant);
  }

  function labelCanvas(current: PlantState): void {
    const look = describeLook(current);
    setAttr(
      canvas,
      'aria-label',
      pruning ? `Pruning. Arrow keys move, Enter snips. ${look}` : look,
    );
  }

  function moveCursor(e: KeyboardEvent): void {
    if (!pruning) return;
    const step = e.shiftKey ? CURSOR_STEP * 5 : CURSOR_STEP;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const move = moves[e.key];
    if (move) {
      const clamp = (v: number) => Math.min(1, Math.max(0, v));
      cursor = { x: clamp(cursor.x + move[0]), y: clamp(cursor.y + move[1]) };
      crosshair.style.left = `${cursor.x * 100}%`;
      crosshair.style.top = `${cursor.y * 100}%`;
      crosshair.hidden = false;
    } else if ((e.key === 'Enter' || e.key === ' ') && !crosshair.hidden) {
      bindings.onCanvasClick(cursor.x * canvas.width, cursor.y * canvas.height);
    } else if (e.key === 'Enter' || e.key === ' ') {
      // First press only reveals the cursor, so nothing is cut unseen.
      crosshair.style.left = '50%';
      crosshair.style.top = '50%';
      crosshair.hidden = false;
    } else return;
    e.preventDefault();
  }

  function openMove(): void {
    const current = plant;
    if (!current || !state) return;
    openMoveDialog(modals, current.name, freeSlots(state.save), (toSlot) =>
      bindings.onWindowsillAction({ type: 'move', plantId: current.id, toSlot }),
    );
  }

  function openShare(): void {
    const current = plant;
    if (!current) return;
    openShareSheet(modals, current.name, {
      cutting: () => bindings.onShareCutting(current.id),
      view: () => bindings.onShareShowcase(current.id),
      png: () => bindings.onExportPNG(current.id),
    });
  }

  function openFamily(): void {
    if (!plant || !state) return;
    openAncestryPanel(modals, plant.name, describeAncestry(plant, state.save.player.id));
  }

  // ── Sill slots ─────────────────────────────────────────────────────────────
  const slotKeys: string[] = [];

  function renderSlot(view: SlotView): void {
    let item = sill.children[view.index] as HTMLLIElement | undefined;
    if (!item) {
      item = el('li', { class: 'hl-slot' });
      sill.append(item);
    }
    const key = JSON.stringify(view);
    if (slotKeys[view.index] === key) return;
    slotKeys[view.index] = key;

    const hadFocus = item.contains(document.activeElement);
    const art = el('span', { class: 'hl-art' });
    art.innerHTML =
      view.kind === 'plant' ? sprigArt : view.kind === 'empty' ? emptyPotArt : lockArt;
    const caption = el(
      'span',
      { class: 'hl-name', 'aria-hidden': 'true' },
      view.kind === 'plant' ? view.name : view.kind === 'empty' ? 'Empty' : 'Locked',
    );
    item.style.setProperty('--light', String(view.light));
    item.dataset.kind = view.kind;
    const id = view.plantId;
    item.replaceChildren(
      id === null
        ? el(
            'div',
            { class: 'hl-pot' },
            art,
            caption,
            el('span', { class: 'hl-hidden' }, view.label),
          )
        : el(
            'button',
            {
              type: 'button',
              class: 'hl-pot',
              'aria-label': view.label,
              'data-plant': id,
              click: () => bindings.onSelectPlant(id),
            },
            art,
            caption,
          ),
    );
    if (hadFocus) item.querySelector('button')?.focus();
  }

  // ── Update ─────────────────────────────────────────────────────────────────
  function updateScreens(next: ViewState): void {
    const view = sillView(next.save);
    view.slots.forEach(renderSlot);
    while (sill.children.length > view.slots.length) sill.lastElementChild?.remove();
    slotKeys.length = view.slots.length;
    sillScreen.classList.toggle('hl-window-left', view.windowSide < 0);

    const previous = plant;
    plant = selectedPlant(next);
    const changed = previous?.id !== plant?.id;
    // Move focus with the screen, but never pull it in from elsewhere on the page.
    const focused = document.activeElement;
    const ownsFocus = focused === document.body || app.contains(focused);
    const first = sillScreen.hidden && plantScreen.hidden;
    if (changed) {
      if (modals.current && modals.current.kind !== 'cutting') modals.close();
      setPruning(false);
    }
    sillScreen.hidden = plant !== null;
    plantScreen.hidden = plant === null;

    if (plant) {
      setText(title, plant.name);
      setText(family, describeAncestry(plant, next.save.player.id).headline);
      labelCanvas(plant);
    }
    if (!changed || first) return;
    if (plant) fitCanvas();
    if (!ownsFocus || modals.current) return;
    if (plant) title.focus();
    else {
      sill.querySelector<HTMLElement>(`[data-plant="${previous?.id ?? ''}"]`)?.focus();
    }
  }

  function updateCutting(next: ViewState): void {
    const pending = next.pendingCutting;
    if (!pending) {
      if (cutting) {
        cutting = null;
        modals.close();
      }
      return;
    }
    const key = JSON.stringify(pending);
    if (cutting?.key === key) {
      cutting.dialog.setFreeSlots(freeSlots(next.save));
      return;
    }
    cutting = {
      key,
      dialog: openCuttingDialog(
        modals,
        pending,
        freeSlots(next.save),
        (slot, name) => bindings.onAcceptCutting(slot, name),
        () => bindings.onDeclineCutting(),
      ),
    };
  }

  bindings.onCanvasReady(canvas);

  return {
    update(next) {
      state = next;
      // A finished cutting dialog closes before the screens move focus;
      // a new one opens after, so it sits on top of them.
      if (!next.pendingCutting) updateCutting(next);
      updateScreens(next);
      if (next.pendingCutting) updateCutting(next);
      devPanel.hidden = !next.dev;
    },
    toast(message, action) {
      const clear = () => {
        clearTimeout(toastTimer);
        toastAction = null;
        toastBox.replaceChildren();
      };
      if (!action && toastAction) {
        // A plain message mustn't take away a button still in use (Undo): show
        // it beside the button, which keeps the time it has left.
        const text = toastBox.querySelector('span');
        if (text) text.textContent = message;
        return;
      }
      clearTimeout(toastTimer);
      toastAction = action ?? null;
      if (action) {
        const run = button(
          action.label,
          () => {
            clear();
            action.run();
          },
          { class: 'hl-toast-action', 'data-action': 'toast-action' },
        );
        toastBox.replaceChildren(el('span', {}, message), run);
      } else {
        toastBox.textContent = message;
      }
      toastTimer = setTimeout(clear, action ? ACTION_TOAST_MS : TOAST_MS);
    },
    askName: (current, maxLength, onSubmit) => openNameDialog(modals, current, maxLength, onSubmit),
    showLink: (url) => openLinkDialog(modals, url),
    offerPicture: (onShare, onSave) => openPictureDialog(modals, onShare, onSave),
    showFriend(view) {
      friend?.remove();
      friend = null;
      page.hidden = view !== null;
      if (!view) return null;
      const screen = createFriendScreen(view);
      friend = screen.node;
      app.insertBefore(friend, toastBox);
      screen.focus();
      return screen.canvas;
    },
    destroy() {
      clearTimeout(toastTimer);
      unwatchInstall();
      resizes?.disconnect();
      document.removeEventListener('keydown', onKeyDown);
      app.remove();
    },
  };
}
