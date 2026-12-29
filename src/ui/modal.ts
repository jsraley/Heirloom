import { el } from './dom';

export interface Modal {
  readonly kind: string;
  close(): void;
}

export interface ModalOptions {
  kind: string;
  title: string;
  content: Node[];
  /** Whether Escape or a tap outside closes it. */
  dismissible: boolean;
}

export interface ModalHost {
  readonly current: Modal | null;
  open(options: ModalOptions): Modal;
  close(): void;
}

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled])';
let titles = 0;

/**
 * One dialog at a time. Built from plain elements rather than <dialog> so the
 * toast can stay visible above it. `background` is made inert while it's open.
 */
export function createModalHost(parent: HTMLElement, background: HTMLElement): ModalHost {
  let current: (Modal & { options: ModalOptions; node: HTMLElement }) | null = null;
  let returnFocus: HTMLElement | null = null;

  const close = () => {
    if (!current) return;
    current.node.remove();
    current = null;
    background.removeAttribute('inert');
    if (returnFocus?.isConnected) returnFocus.focus();
    returnFocus = null;
  };

  const open = (options: ModalOptions): Modal => {
    close();
    returnFocus = document.activeElement as HTMLElement | null;
    const titleId = `hl-dialog-title-${++titles}`;
    const sheet = el(
      'div',
      {
        class: 'hl-sheet',
        role: 'dialog',
        tabindex: '-1',
        'aria-modal': 'true',
        'aria-labelledby': titleId,
      },
      el('h2', { id: titleId }, options.title),
      ...options.content,
    );
    const node = el('div', { class: 'hl-backdrop', 'data-dialog': options.kind }, sheet);
    node.addEventListener('click', (e) => {
      if (e.target === node && options.dismissible) close();
    });
    node.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (options.dismissible) close();
      } else if (e.key === 'Tab') {
        const items = [...sheet.querySelectorAll<HTMLElement>(FOCUSABLE)];
        const first = items[0];
        const last = items[items.length - 1];
        const edge = e.shiftKey ? first : last;
        if (document.activeElement === edge) {
          e.preventDefault();
          (e.shiftKey ? last : first)?.focus();
        }
      }
    });
    background.setAttribute('inert', '');
    parent.append(node);
    current = { kind: options.kind, options, node, close };
    sheet.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    return current;
  };

  return {
    get current() {
      return current;
    },
    open,
    close,
  };
}
