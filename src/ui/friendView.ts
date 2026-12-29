/** A friend's plant, from a view link: to look at, not to care for. */
import type { PlantState, PlayerId } from '../core';
import { button, el } from './dom';
import { describeAncestry, describeLook } from './text';

export interface FriendView {
  plant: PlantState;
  /** The viewer, so their own plants read as "your …". */
  selfId: PlayerId;
  onTakeCutting(): void;
  onLeave(): void;
}

export interface FriendScreen {
  node: HTMLElement;
  /** src/app draws the plant here. */
  canvas: HTMLCanvasElement;
  focus(): void;
}

export function createFriendScreen(view: FriendView): FriendScreen {
  const { plant } = view;
  const ancestry = describeAncestry(plant, view.selfId);
  const title = el('h1', { tabindex: '-1' }, plant.name);
  const canvas = el('canvas', {
    class: 'hl-canvas',
    width: '600',
    height: '700',
    role: 'img',
    'aria-label': describeLook(plant),
  });
  const node = el(
    'main',
    { class: 'hl-page hl-screen hl-friend', 'aria-label': 'A friend’s plant' },
    el(
      'header',
      {},
      button('Back to my sill', view.onLeave, {
        class: 'hl-button hl-quiet',
        'data-action': 'leave-view',
      }),
      title,
      el(
        'p',
        { class: 'hl-note hl-grower' },
        `Grown by ${plant.growerName || 'a friend'}. You’re just looking.`,
      ),
    ),
    el('div', { class: 'hl-stage' }, canvas),
    button('Take a cutting', view.onTakeCutting, {
      class: 'hl-button hl-primary',
      'data-action': 'take-cutting',
    }),
    el('p', { class: 'hl-headline' }, ancestry.headline),
    el(
      'ol',
      { class: 'hl-lineage' },
      ...ancestry.ancestors.map((a) =>
        el('li', {}, el('span', { class: 'hl-relation' }, a.relation), a.name),
      ),
    ),
    ...(ancestry.note ? [el('p', { class: 'hl-note' }, ancestry.note)] : []),
  );
  return { node, canvas, focus: () => title.focus() };
}
