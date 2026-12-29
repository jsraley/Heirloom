/** Small static illustrations. Constant markup only; never put player data in here. */

const svg = (viewBox: string, body: string): string =>
  `<svg viewBox="${viewBox}" aria-hidden="true" focusable="false">${body}</svg>`;

const POT =
  '<path d="M14 62h36l-4 26a4 4 0 0 1-4 3H22a4 4 0 0 1-4-3z" fill="#c9785a"/>' +
  '<rect x="11" y="56" width="42" height="9" rx="3" fill="#d98a6a"/>';

/** A generic potted sprig: the sill marker for a plant. The close-up shows the real one. */
export const sprigArt = svg(
  '0 0 64 96',
  '<g fill="none" stroke="#4f7a4a" stroke-width="3" stroke-linecap="round">' +
    '<path d="M32 58C31 44 34 32 30 18"/><path d="M32 46c8-2 14-8 16-14"/></g>' +
    '<g fill="#6a9a5b"><ellipse cx="25" cy="18" rx="9" ry="6" transform="rotate(30 25 18)"/>' +
    '<ellipse cx="40" cy="28" rx="9" ry="6" transform="rotate(-25 40 28)"/>' +
    '<ellipse cx="50" cy="32" rx="8" ry="5" transform="rotate(-50 50 32)"/>' +
    '<ellipse cx="22" cy="40" rx="10" ry="6" transform="rotate(20 22 40)"/></g>' +
    POT,
);

export const emptyPotArt = svg('0 0 64 96', `<g opacity="0.45">${POT}</g>`);

export const lockArt = svg(
  '0 0 64 96',
  '<path d="M23 70v-8a9 9 0 0 1 18 0v8" fill="none" stroke="#6d5f4e" stroke-width="5"/>' +
    '<rect x="17" y="68" width="30" height="23" rx="5" fill="#6d5f4e"/>',
);
