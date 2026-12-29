/**
 * A card for news worth keeping on screen (a bloom, a new pot). Unlike a toast
 * it stays until dismissed, and messages add up instead of replacing each other.
 */
import { button, el } from './dom';
import './announce.css';

export interface Announcer {
  announce(message: string): void;
}

/** Call after mountUI, on the same root; the card is removed along with the app. */
export function createAnnouncer(root: HTMLElement): Announcer {
  const list = el('ul');
  const dismiss = button(
    'Lovely',
    () => {
      list.replaceChildren();
      card.classList.add('hl-news-empty');
    },
    { 'data-action': 'dismiss-news' },
  );
  const card = el(
    'div',
    { class: 'hl-news hl-news-empty' },
    // The live region exists before any news, so the first item is announced.
    el('div', { role: 'status', 'aria-live': 'polite' }, list),
    dismiss,
  );
  // First, so it sits above the page and pushes it down rather than covering it.
  (root.querySelector('.hl-app') ?? root).prepend(card);
  return {
    announce(message) {
      list.append(el('li', {}, message));
      card.classList.remove('hl-news-empty');
    },
  };
}
