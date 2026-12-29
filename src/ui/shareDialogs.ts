/** Dialogs used while sharing. */
import { button, el } from './dom';
import type { ModalHost } from './modal';

/** Asks what to call the player on their links. `maxLength` also limits typing. */
export function openNameDialog(
  modals: ModalHost,
  current: string,
  maxLength: number,
  onSubmit: (name: string) => void,
): void {
  const name = el('input', {
    type: 'text',
    name: 'player',
    maxlength: String(maxLength),
    autocomplete: 'nickname',
    class: 'hl-input',
  });
  name.value = current;
  const form = el(
    'form',
    {
      submit: (e: Event) => {
        e.preventDefault();
        modals.close();
        onSubmit(name.value);
      },
    },
    el('label', { class: 'hl-field' }, 'Your name', name),
    el('p', { class: 'hl-note' }, 'Anyone who gets your links can see it.'),
    el(
      'div',
      { class: 'hl-row' },
      button('Cancel', () => modals.close(), { class: 'hl-button hl-quiet' }),
      el('button', { type: 'submit', class: 'hl-button hl-primary' }, 'Share'),
    ),
  );
  modals.open({
    kind: 'name',
    title: 'What should friends call you?',
    content: [form],
    dismissible: true,
  });
  name.focus();
  name.select();
}

/** A picture is ready but needs a fresh tap to share (Safari). */
export function openPictureDialog(
  modals: ModalHost,
  onShare: () => void,
  onSave: () => void,
): void {
  const choose = (action: () => void) => () => {
    modals.close();
    action();
  };
  modals.open({
    kind: 'picture',
    title: 'Your picture is ready',
    content: [
      el(
        'div',
        { class: 'hl-row' },
        button('Save', choose(onSave), { class: 'hl-button hl-quiet' }),
        button('Share', choose(onShare), { class: 'hl-button hl-primary' }),
      ),
    ],
    dismissible: true,
  });
}

/** For when the link can be neither shared nor copied: show it, selected. */
export function openLinkDialog(modals: ModalHost, url: string): void {
  const field = el('input', {
    type: 'text',
    name: 'link',
    readonly: true,
    'aria-label': 'Link',
    class: 'hl-input',
    focus: () => field.select(),
  });
  field.value = url;
  modals.open({
    kind: 'link',
    title: 'Copy this link',
    content: [field, button('Close', () => modals.close(), { class: 'hl-button hl-quiet' })],
    dismissible: true,
  });
  field.focus();
  field.select();
}
