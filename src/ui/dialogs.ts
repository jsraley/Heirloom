/** Contents of each dialog. They report choices through callbacks and hold no game state. */
import type { CuttingPayload } from '../core';
import { button, el } from './dom';
import type { ModalHost } from './modal';
import { cuttingQuestion, type Ancestry } from './text';
import type { SlotView } from './viewModel';

export const MAX_NAME_LENGTH = 40;

export interface CuttingDialog {
  /** Refreshes the free spots without losing what the player typed or picked. */
  setFreeSlots(slots: SlotView[]): void;
}

export function openCuttingDialog(
  modals: ModalHost,
  cutting: CuttingPayload,
  freeSlots: SlotView[],
  onAccept: (slotIndex: number, name: string) => void,
  onDecline: () => void,
): CuttingDialog {
  const name = el('input', {
    type: 'text',
    name: 'name',
    maxlength: String(MAX_NAME_LENGTH),
    autocomplete: 'off',
    class: 'hl-input',
  });
  name.value = (cutting.lineage[0]?.plantName ?? 'Little cutting').slice(0, MAX_NAME_LENGTH);
  const spots = el('fieldset', { class: 'hl-choices' });
  const full = el(
    'p',
    { class: 'hl-note' },
    'Every pot on your sill is taken, so there is no room. Open the link again when one is free.',
  );
  const accept = el('button', { type: 'submit', class: 'hl-button hl-primary' }, 'Plant it');
  const chosen = () => spots.querySelector<HTMLInputElement>('input:checked');
  const validate = () => accept.toggleAttribute('disabled', !chosen() || !name.value.trim());
  const form = el(
    'form',
    {
      input: validate,
      change: validate,
      submit: (e: Event) => {
        e.preventDefault();
        const spot = chosen();
        if (spot && name.value.trim()) onAccept(Number(spot.value), name.value.trim());
      },
    },
    spots,
    full,
    el('label', { class: 'hl-field' }, 'Name your plant', name),
    el('div', { class: 'hl-row' }, button('No thank you', onDecline), accept),
  );

  let shown: string | null = null;
  const setFreeSlots = (slots: SlotView[]) => {
    const key = slots.map((s) => `${s.index}:${s.lightWord}`).join(',');
    if (key === shown) return;
    shown = key;
    const previous = chosen()?.value;
    const keep = slots.find((s) => String(s.index) === previous) ?? slots[0];
    // Rebuilding removes the focused radio; put focus back so keyboard and
    // screen-reader users stay inside the dialog.
    const hadFocus = spots.contains(document.activeElement);
    spots.replaceChildren(
      el('legend', {}, 'Choose a pot'),
      ...slots.map((s) => {
        const radio = el('input', { type: 'radio', name: 'spot', value: String(s.index) });
        radio.checked = s === keep;
        return el('label', { class: 'hl-choice' }, radio, `Spot ${s.index + 1}, ${s.lightWord}`);
      }),
    );
    spots.toggleAttribute('hidden', slots.length === 0);
    full.toggleAttribute('hidden', slots.length > 0);
    validate();
    if (hadFocus) {
      const radio = spots.querySelector<HTMLInputElement>('input[name="spot"]:checked');
      (radio ?? name).focus();
    }
  };

  setFreeSlots(freeSlots);
  modals.open({
    kind: 'cutting',
    title: cuttingQuestion(cutting),
    content: [form],
    dismissible: false,
  });
  return { setFreeSlots };
}

export function openMoveDialog(
  modals: ModalHost,
  plantName: string,
  slots: SlotView[],
  onPick: (slotIndex: number) => void,
): void {
  const choices = slots.map((s) =>
    button(
      `Spot ${s.index + 1}, ${s.lightWord}`,
      () => {
        modals.close();
        onPick(s.index);
      },
      { 'data-slot': String(s.index) },
    ),
  );
  modals.open({
    kind: 'move',
    title: `Where should ${plantName} go?`,
    content: [
      ...(choices.length
        ? choices
        : [el('p', { class: 'hl-note' }, 'There are no empty pots right now.')]),
      button('Cancel', () => modals.close(), { class: 'hl-button hl-quiet' }),
    ],
    dismissible: true,
  });
}

export function openShareSheet(
  modals: ModalHost,
  plantName: string,
  actions: { cutting(): void; view(): void; png(): void },
): void {
  modals.open({
    kind: 'share',
    title: `Share ${plantName}`,
    content: [
      button('Share a cutting link', actions.cutting, { 'data-share': 'cutting' }),
      el('p', { class: 'hl-note' }, 'A friend can plant it and grow their own.'),
      button('Share a view link', actions.view, { 'data-share': 'view' }),
      el('p', { class: 'hl-note' }, 'A friend can look at your plant as it is today.'),
      button('Download a picture (PNG)', actions.png, { 'data-share': 'png' }),
      button('Close', () => modals.close(), { class: 'hl-button hl-quiet' }),
    ],
    dismissible: true,
  });
}

export function openAncestryPanel(modals: ModalHost, plantName: string, ancestry: Ancestry): void {
  modals.open({
    kind: 'ancestry',
    title: `${plantName}'s family`,
    content: [
      el('p', { class: 'hl-headline' }, ancestry.headline),
      el(
        'ol',
        { class: 'hl-lineage' },
        ...ancestry.ancestors.map((a) =>
          el('li', {}, el('span', { class: 'hl-relation' }, a.relation), a.name),
        ),
      ),
      ...(ancestry.note ? [el('p', { class: 'hl-note' }, ancestry.note)] : []),
      button('Close', () => modals.close(), { class: 'hl-button hl-quiet' }),
    ],
    dismissible: true,
  });
}
