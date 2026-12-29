/**
 * Sharing flows. Task 2B (#21): share links out, open `#c=` and `#v=` links,
 * and export pictures. Nothing here changes the save except asking the player's
 * name and planting a cutting.
 */
import {
  newId,
  type Clock,
  type CuttingPayload,
  type KeyValueStorage,
  type PlantId,
  type PlantState,
  type Rng,
  type SaveFile,
} from '../core';
import { drawPlant } from '../render';
import { getSpecies } from '../species';
import type { UIHandle } from '../ui';
import { plantCutting } from './cuttings';
import { fitPlant, MAX_PIXEL_RATIO } from './fit';
import { cuttingOf, cuttingUrl, openedLink, showcaseUrl } from './links';
import { cleanPlayerName, DEFAULT_PLAYER_NAME, MAX_PLAYER_NAME_LENGTH } from './names';
import { downloadFile, pictureName, plantPicture, sillPicture, sillPlants } from './pictures';
import { findPlant } from './saveOps';
import { shareFile, shareLink } from './shareMethod';

/** Holds the player id once they have been asked for a name, so it happens once. */
export const NAME_ASKED_KEY = 'heirloom:name-asked';

export interface SharingContext {
  clock: Clock;
  /** For the genes of new cuttings. */
  random: Rng;
  storage: KeyValueStorage;
  ui: UIHandle;
  getSave(): SaveFile;
  /**
   * Change the newest save, then write and redraw it. `failure` is shown if the
   * change returns null.
   */
  change(change: (save: SaveFile) => SaveFile | null, failure: string): void;
  /** Call once a cutting has been taken: it can unlock a pot. */
  cuttingTaken(): void;
  setPendingCutting(cutting: CuttingPayload | null): void;
  /**
   * A link's offer or view may have just ended (see `Sharing.busy`). The game
   * gives an empty windowsill its starter then.
   */
  linkEnded(): void;
  /** Go back from a plant to the windowsill. */
  showSill(): void;
}

export interface Sharing {
  shareCutting(plantId: PlantId): void;
  shareShowcase(plantId: PlantId): void;
  /** null means the whole windowsill. */
  exportPNG(plantId: PlantId | null): void;
  acceptCutting(slotIndex: number, name: string): void;
  declineCutting(): void;
  /** Open any link in the address bar, now and whenever it changes. */
  start(): void;
  /** A cutting is on offer or a friend's plant is on screen. */
  busy(): boolean;
  /** Draw a friend's plant, if one is on screen. `time` is in seconds. */
  draw(time: number): void;
  destroy(): void;
}

/** The address of the game itself, which share links point at. */
const gameUrl = (): string => window.location.origin + import.meta.env.BASE_URL;

/** Drop the link from the address bar, so a reload doesn't open it again. */
function clearHash(): void {
  const { pathname, search } = window.location;
  window.history.replaceState(window.history.state, '', pathname + search);
}

export function createSharing(context: SharingContext): Sharing {
  const { ui } = context;
  let pending: CuttingPayload | null = null;
  let friend: { plant: PlantState; canvas: HTMLCanvasElement } | null = null;

  function offer(cutting: CuttingPayload | null): void {
    pending = cutting;
    context.setPendingCutting(cutting);
  }

  function leaveView(): void {
    friend = null;
    ui.showFriend(null);
  }

  function view(plant: PlantState): void {
    context.showSill();
    const canvas = ui.showFriend({
      plant,
      selfId: context.getSave().player.id,
      onTakeCutting: () => {
        const cutting = cuttingOf(plant, context.random);
        if (cutting) offer(cutting);
      },
      onLeave: () => {
        clearHash();
        leaveView();
        context.linkEnded();
      },
    });
    if (canvas) friend = { plant, canvas };
  }

  function open(hash: string): void {
    openLink(hash);
    context.linkEnded();
  }

  function openLink(hash: string): void {
    const link = openedLink(hash);
    if (link?.kind === 'error') {
      // Whatever is on screen stays; only the bad link goes.
      clearHash();
      ui.toast(link.message);
      return;
    }
    // Also reached with no link, when the player goes back in their browser.
    if (pending) offer(null);
    if (friend) leaveView();
    if (link?.kind === 'cutting') offer(link.cutting);
    else if (link?.kind === 'showcase') view(link.plant);
  }

  const onHashChange = () => open(window.location.hash);

  function needsName(): boolean {
    const { player } = context.getSave();
    if (player.displayName !== DEFAULT_PLAYER_NAME) return false;
    try {
      return context.storage.getItem(NAME_ASKED_KEY) !== player.id;
    } catch {
      return true;
    }
  }

  /** Run `share` once the player has a name to put on the link. */
  function named(share: () => void): void {
    if (!needsName()) return share();
    ui.askName(context.getSave().player.displayName, MAX_PLAYER_NAME_LENGTH, (typed) => {
      const displayName = cleanPlayerName(typed);
      context.change(
        (save) => ({ ...save, player: { ...save.player, displayName } }),
        'Your name couldn’t be saved.',
      );
      try {
        context.storage.setItem(NAME_ASKED_KEY, context.getSave().player.id);
      } catch {
        // The game already says when it can't save.
      }
      share();
    });
  }

  async function send(url: string, text: string): Promise<boolean> {
    const outcome = await shareLink(navigator, { title: 'Heirloom', text, url });
    if (outcome === 'shared') ui.toast('Link shared.');
    else if (outcome === 'copied') ui.toast('Link copied.');
    else if (outcome === 'manual') ui.showLink(url);
    return outcome !== 'cancelled';
  }

  function shareUrl(
    plantId: PlantId,
    build: (plant: PlantState) => string | null,
    text: (plant: PlantState) => string,
    sent: () => void = () => {},
  ): void {
    named(() => {
      const plant = findPlant(context.getSave(), plantId);
      let url: string | null = null;
      try {
        url = plant ? build(plant) : null;
      } catch (error) {
        console.error('Making a share link failed', error);
      }
      if (!plant || url === null) ui.toast('That plant can’t be shared.');
      else
        void send(url, text(plant)).then((done) => {
          if (done) sent();
        });
    });
  }

  function said(outcome: string): void {
    if (outcome === 'downloaded') ui.toast('Picture saved.');
  }

  async function exportPicture(plantId: PlantId | null): Promise<void> {
    const save = context.getSave();
    const plant = plantId === null ? undefined : findPlant(save, plantId);
    try {
      if (plantId !== null && !plant) throw new Error(`No plant ${plantId}`);
      const blob = await (plant ? plantPicture(plant) : sillPicture(sillPlants(save)));
      const file = new File([blob], pictureName(plant ? plant.name : 'windowsill'), {
        type: 'image/png',
      });
      const outcome = await shareFile(navigator, file, downloadFile);
      if (outcome === 'downloaded') ui.toast('Picture saved.');
      else if (outcome === 'needs-tap') {
        // Each button is a fresh tap, so sharing from it is allowed.
        ui.offerPicture(
          () => void shareFile(navigator, file, downloadFile).then(said),
          () => {
            downloadFile(file);
            said('downloaded');
          },
        );
      }
    } catch (error) {
      console.error('Making a picture failed', error);
      ui.toast('The picture couldn’t be made.');
    }
  }

  return {
    shareCutting: (plantId) =>
      shareUrl(
        plantId,
        (plant) => cuttingUrl(gameUrl(), plant, context.getSave().player, context.random),
        (plant) => `Grow a cutting of my ${plant.name}.`,
        () => context.cuttingTaken(),
      ),
    shareShowcase: (plantId) =>
      shareUrl(
        plantId,
        (plant) => showcaseUrl(gameUrl(), plant, context.getSave().player),
        (plant) => `Come and see my ${plant.name}.`,
      ),
    exportPNG: (plantId) => void exportPicture(plantId),

    acceptCutting(slotIndex, name) {
      const cutting = pending;
      if (!cutting) return;
      const id = newId();
      context.change(
        (save) => plantCutting(save, cutting, { slotIndex, name, id, now: context.clock.now() }),
        'That spot isn’t free.',
      );
      const planted = findPlant(context.getSave(), id);
      // Not planted: the dialog stays, with the spots that are still free.
      if (!planted) return;
      offer(null);
      clearHash();
      if (friend) leaveView();
      ui.toast(`${planted.name} is planted.`);
      context.linkEnded();
    },

    declineCutting() {
      offer(null);
      // Declining a cutting taken from a view goes back to the view.
      if (!friend) clearHash();
      context.linkEnded();
    },

    busy: () => pending !== null || friend !== null,

    start() {
      window.addEventListener('hashchange', onHashChange);
      open(window.location.hash);
    },

    draw(time) {
      if (!friend) return;
      const { plant, canvas } = friend;
      const species = getSpecies(plant.speciesId);
      const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
      const width = Math.round(canvas.clientWidth * ratio) || canvas.width;
      const height = Math.round(canvas.clientHeight * ratio) || canvas.height;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const ctx = canvas.getContext('2d');
      if (!species || !ctx) return;
      ctx.clearRect(0, 0, width, height);
      drawPlant(ctx, plant, species, { ...fitPlant(plant, species, { width, height }), time });
    },

    destroy: () => window.removeEventListener('hashchange', onHashChange),
  };
}
